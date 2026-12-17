package com.dayt.domain.couple.dto;

import java.time.Instant;
import java.time.LocalDate;

import com.dayt.domain.couple.entity.Couple;
import com.dayt.domain.couple.entity.CoupleStatus;
import com.dayt.domain.user.entity.User;
import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.ALWAYS)
public record CoupleSummaryResponse(
		Long id,
		CoupleStatus status,
		LocalDate startedDate,
		String partnerNickname,
		String partnerProfileImageUrl,
		Instant disconnectedAt,
		Instant purgeScheduledAt,
		String pendingReconnectPartnerNickname,
		Instant pendingReconnectPurgeAt
) {
	public static CoupleSummaryResponse connected(Couple couple, User partner) {
		return new CoupleSummaryResponse(
				couple.getId(),
				couple.getStatus(),
				couple.getStartedDate(),
				partner != null ? partner.getNickname() : null,
				partner != null ? partner.getProfileImageUrl() : null,
				couple.getDisconnectedAt(),
				couple.getPurgeScheduledAt(),
				null,
				null
		);
	}

	public static CoupleSummaryResponse disconnected(Couple couple, User partner) {
		return new CoupleSummaryResponse(
				couple.getId(),
				couple.getStatus(),
				couple.getStartedDate(),
				partner != null ? partner.getNickname() : null,
				partner != null ? partner.getProfileImageUrl() : null,
				couple.getDisconnectedAt(),
				couple.getPurgeScheduledAt(),
				partner != null ? partner.getNickname() : null,
				couple.getPurgeScheduledAt()
		);
	}

	public static CoupleSummaryResponse solo(
			Couple activeCouple,
			String pendingReconnectPartnerNickname,
			Instant pendingReconnectPurgeAt
	) {
		return new CoupleSummaryResponse(
				activeCouple != null ? activeCouple.getId() : null,
				activeCouple != null ? activeCouple.getStatus() : CoupleStatus.PENDING,
				activeCouple != null ? activeCouple.getStartedDate() : null,
				null,
				null,
				activeCouple != null ? activeCouple.getDisconnectedAt() : null,
				activeCouple != null ? activeCouple.getPurgeScheduledAt() : null,
				pendingReconnectPartnerNickname,
				pendingReconnectPurgeAt
		);
	}
}

