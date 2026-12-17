package com.dayt.domain.couple.entity;

import java.time.Instant;
import java.time.LocalDate;

import com.dayt.global.entity.BaseTimeEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "couples")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Couple extends BaseTimeEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "invite_code", length = 20, nullable = false, unique = true)
	private String inviteCode;

	@Column(name = "member_a_id")
	private Long memberAId;

	@Column(name = "member_b_id")
	private Long memberBId;

	@Column(name = "started_date")
	private LocalDate startedDate;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", length = 20, nullable = false)
	private CoupleStatus status;

	@Column(name = "disconnected_at")
	private Instant disconnectedAt;

	@Column(name = "purge_scheduled_at")
	private Instant purgeScheduledAt;

	@Builder
	private Couple(
			String inviteCode,
			Long memberAId,
			Long memberBId,
			LocalDate startedDate,
			CoupleStatus status,
			Instant disconnectedAt,
			Instant purgeScheduledAt
	) {
		this.inviteCode = inviteCode;
		this.memberAId = memberAId;
		this.memberBId = memberBId;
		this.startedDate = startedDate;
		this.status = status != null ? status : CoupleStatus.PENDING;
		this.disconnectedAt = disconnectedAt;
		this.purgeScheduledAt = purgeScheduledAt;
	}

	public void connect(Long memberAId, Long memberBId, LocalDate startedDate) {
		this.memberAId = memberAId;
		this.memberBId = memberBId;
		this.status = CoupleStatus.CONNECTED;
		this.disconnectedAt = null;
		this.purgeScheduledAt = null;
		if (startedDate != null) {
			this.startedDate = startedDate;
		}
	}

	public void reconnect(LocalDate startedDate) {
		this.status = CoupleStatus.CONNECTED;
		this.disconnectedAt = null;
		this.purgeScheduledAt = null;
		if (startedDate != null) {
			this.startedDate = startedDate;
		}
	}

	public void disconnect(Long memberAId, Long memberBId, Instant disconnectedAt, Instant purgeScheduledAt) {
		if (memberAId != null) {
			this.memberAId = memberAId;
		}
		if (memberBId != null) {
			this.memberBId = memberBId;
		}
		this.status = CoupleStatus.DISCONNECTED;
		this.disconnectedAt = disconnectedAt;
		this.purgeScheduledAt = purgeScheduledAt;
	}

	public boolean matchesMembers(Long userOneId, Long userTwoId) {
		if (userOneId == null || userTwoId == null || memberAId == null || memberBId == null) {
			return false;
		}
		return (memberAId.equals(userOneId) && memberBId.equals(userTwoId))
				|| (memberAId.equals(userTwoId) && memberBId.equals(userOneId));
	}

	public Long findPartnerIdFor(Long userId) {
		if (userId == null) {
			return null;
		}
		if (userId.equals(memberAId)) {
			return memberBId;
		}
		if (userId.equals(memberBId)) {
			return memberAId;
		}
		return null;
	}
}

