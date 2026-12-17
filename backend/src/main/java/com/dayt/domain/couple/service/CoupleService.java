package com.dayt.domain.couple.service;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

import com.dayt.domain.couple.dto.CoupleConnectRequest;
import com.dayt.domain.couple.dto.CoupleInviteResponse;
import com.dayt.domain.couple.dto.CoupleSummaryResponse;
import com.dayt.domain.couple.entity.Couple;
import com.dayt.domain.couple.entity.CoupleStatus;
import com.dayt.domain.couple.repository.CoupleRepository;
import com.dayt.domain.course.entity.Course;
import com.dayt.domain.course.repository.CourseRepository;
import com.dayt.domain.diary.entity.Diary;
import com.dayt.domain.diary.entity.DiaryVisibility;
import com.dayt.domain.diary.repository.DiaryRepository;
import com.dayt.domain.pet.entity.CouplePet;
import com.dayt.domain.pet.repository.CouplePetRepository;
import com.dayt.domain.user.entity.User;
import com.dayt.domain.user.repository.UserRepository;
import com.dayt.global.error.BusinessException;
import com.dayt.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CoupleService {

	private static final String INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	private static final int INVITE_CODE_LENGTH = 6;
	private static final int RECONNECT_GRACE_DAYS = 30;
	private static final SecureRandom RANDOM = new SecureRandom();

	private final CoupleRepository coupleRepository;
	private final CouplePetRepository couplePetRepository;
	private final UserRepository userRepository;
	private final CourseRepository courseRepository;
	private final DiaryRepository diaryRepository;

	@Transactional
	public CoupleInviteResponse createOrGetInvite(Long userId) {
		User user = getRequiredUser(userId);

		if (user.getCoupleId() != null) {
			Couple existing = coupleRepository.findById(user.getCoupleId()).orElse(null);
			if (existing != null && existing.getStatus() != CoupleStatus.DISCONNECTED) {
				ensurePetExists(existing.getId());
				return CoupleInviteResponse.from(existing);
			}
		}

		String inviteCode = generateUniqueInviteCode();
		Couple created = coupleRepository.save(
				Couple.builder()
						.inviteCode(inviteCode)
						.memberAId(user.getId())
						.status(CoupleStatus.PENDING)
						.build()
		);
		user.linkCouple(created.getId());
		ensurePetExists(created.getId());

		return CoupleInviteResponse.from(created);
	}

	@Transactional(readOnly = true)
	public CoupleSummaryResponse getMyCoupleSummary(Long userId) {
		User caller = getRequiredUser(userId);
		Couple current = caller.getCoupleId() != null
				? coupleRepository.findById(caller.getCoupleId()).orElse(null)
				: null;

		if (current != null && current.getStatus() == CoupleStatus.CONNECTED) {
			User partner = resolvePartner(current, caller.getId());
			return CoupleSummaryResponse.connected(current, partner);
		}

		List<Couple> pendingDisconnected = coupleRepository.findActiveDisconnectedForUser(
				caller.getId(),
				Instant.now()
		);
		if (!pendingDisconnected.isEmpty()) {
			Couple dc = pendingDisconnected.get(0);
			Long partnerId = dc.findPartnerIdFor(caller.getId());
			String partnerNickname = partnerId != null
					? userRepository.findById(partnerId).map(User::getNickname).orElse(null)
					: null;
			return CoupleSummaryResponse.solo(current, partnerNickname, dc.getPurgeScheduledAt());
		}

		return CoupleSummaryResponse.solo(current, null, null);
	}

	@Transactional
	public CoupleSummaryResponse connectCouple(Long userId, CoupleConnectRequest request) {
		User caller = getRequiredUser(userId);
		String normalizedCode = request.inviteCode().trim().toUpperCase(Locale.ROOT);
		Instant now = Instant.now();

		Couple targetCouple = coupleRepository.findByInviteCode(normalizedCode)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "유효한 초대 코드를 찾을 수 없습니다."));

		ensureCallerNotConnectedElsewhere(caller, targetCouple.getId());

		if (targetCouple.getStatus() == CoupleStatus.DISCONNECTED) {
			return reconnectViaDisconnectedCouple(caller, targetCouple, request, now);
		}

		List<User> targetMembers = userRepository.findAllByCoupleId(targetCouple.getId());

		boolean callerAlreadyInTarget = targetMembers.stream()
				.anyMatch(member -> Objects.equals(member.getId(), caller.getId()));

		if (callerAlreadyInTarget && targetMembers.size() == 1) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "본인의 초대 코드로는 연결할 수 없습니다.");
		}

		long otherMemberCount = targetMembers.stream()
				.filter(member -> !Objects.equals(member.getId(), caller.getId()))
				.count();
		if (otherMemberCount >= 2 || targetCouple.getStatus() == CoupleStatus.CONNECTED) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "이미 두 명의 연인이 연결된 초대 코드입니다.");
		}

		User owner = targetMembers.stream()
				.filter(member -> !Objects.equals(member.getId(), caller.getId()))
				.findFirst()
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "유효한 초대 코드를 찾을 수 없습니다."));

		List<Couple> previousPair = coupleRepository.findActiveDisconnectedPair(caller.getId(), owner.getId(), now);
		if (!previousPair.isEmpty()) {
			Couple restored = previousPair.get(0);
			restored.reconnect(request.startedDate());
			caller.linkCouple(restored.getId());
			owner.linkCouple(restored.getId());
			userRepository.flush();

			if (!Objects.equals(targetCouple.getId(), restored.getId())
					&& targetCouple.getStatus() == CoupleStatus.PENDING) {
				coupleRepository.delete(targetCouple);
			}
			ensurePetExists(restored.getId());
			return CoupleSummaryResponse.connected(restored, owner);
		}

		caller.linkCouple(targetCouple.getId());
		targetCouple.connect(owner.getId(), caller.getId(), request.startedDate());
		userRepository.flush();

		CouplePet pet = ensurePetExists(targetCouple.getId());
		if (pet.getExp() == 0 && pet.getLevel() == 1 && pet.getTotalMeetDays() == 0) {
			pet.gainExp(20);
		}

		return CoupleSummaryResponse.connected(targetCouple, owner);
	}

	@Transactional
	public CoupleSummaryResponse disconnectCouple(Long userId) {
		User caller = getRequiredUser(userId);
		if (caller.getCoupleId() == null) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "현재 연결된 커플 정보가 없습니다.");
		}

		Couple couple = coupleRepository.findById(caller.getCoupleId())
				.orElseThrow(() -> new BusinessException(ErrorCode.INVALID_INPUT, "현재 연결된 커플 정보가 없습니다."));

		if (couple.getStatus() != CoupleStatus.CONNECTED) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "현재 연결된 커플 상태가 아닙니다.");
		}

		List<User> members = userRepository.findAllByCoupleId(couple.getId());
		User partner = members.stream()
				.filter(member -> !Objects.equals(member.getId(), caller.getId()))
				.findFirst()
				.orElse(null);
		if (partner == null) {
			Long fallbackPartnerId = couple.findPartnerIdFor(caller.getId());
			if (fallbackPartnerId != null) {
				partner = userRepository.findById(fallbackPartnerId).orElse(null);
			}
		}

		Long memberAId = caller.getId();
		Long memberBId = partner != null ? partner.getId() : couple.findPartnerIdFor(caller.getId());

		for (User member : members) {
			member.linkCouple(null);
		}
		userRepository.flush();

		List<Course> coupleCourses = courseRepository.findAllByCoupleId(couple.getId());
		for (Course course : coupleCourses) {
			course.unlinkCouple();
			course.updateCollaboration(false);
		}

		Instant now = Instant.now();
		Instant purgeAt = now.plus(RECONNECT_GRACE_DAYS, ChronoUnit.DAYS);
		couple.disconnect(memberAId, memberBId, now, purgeAt);
		coupleRepository.flush();

		return CoupleSummaryResponse.disconnected(couple, partner);
	}

	@Transactional
	public int purgeExpiredDisconnectedCouples() {
		Instant now = Instant.now();
		List<Couple> expiredCouples = coupleRepository.findAllByStatusAndPurgeScheduledAtLessThanEqual(
				CoupleStatus.DISCONNECTED,
				now
		);
		if (expiredCouples.isEmpty()) {
			return 0;
		}

		for (Couple couple : expiredCouples) {
			List<User> linkedUsers = userRepository.findAllByCoupleId(couple.getId());
			for (User user : linkedUsers) {
				user.linkCouple(null);
			}
			List<Course> linkedCourses = courseRepository.findAllByCoupleId(couple.getId());
			for (Course course : linkedCourses) {
				course.unlinkCouple();
				course.updateCollaboration(false);
			}
			List<Diary> sharedDiaries = diaryRepository.findAllByCoupleIdAndVisibility(
					couple.getId(),
					DiaryVisibility.SHARED
			);
			if (!sharedDiaries.isEmpty()) {
				diaryRepository.deleteAll(sharedDiaries);
			}
			coupleRepository.delete(couple);
		}
		return expiredCouples.size();
	}

	private CoupleSummaryResponse reconnectViaDisconnectedCouple(
			User caller,
			Couple disconnectedCouple,
			CoupleConnectRequest request,
			Instant now
	) {
		if (disconnectedCouple.getPurgeScheduledAt() == null
				|| !disconnectedCouple.getPurgeScheduledAt().isAfter(now)) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "만료된 커플 초대 코드입니다.");
		}
		Long partnerId = disconnectedCouple.findPartnerIdFor(caller.getId());
		if (partnerId == null) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "이전에 연결된 커플만 다시 연결할 수 있습니다.");
		}
		User partner = userRepository.findById(partnerId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "상대방 정보를 찾을 수 없습니다."));

		if (partner.getCoupleId() != null && !Objects.equals(partner.getCoupleId(), disconnectedCouple.getId())) {
			Couple partnerCurrent = coupleRepository.findById(partner.getCoupleId()).orElse(null);
			if (partnerCurrent != null && partnerCurrent.getStatus() == CoupleStatus.CONNECTED) {
				throw new BusinessException(ErrorCode.INVALID_INPUT, "상대방이 이미 다른 커플과 연결되어 있습니다.");
			}
		}

		disconnectedCouple.reconnect(request.startedDate());
		caller.linkCouple(disconnectedCouple.getId());
		partner.linkCouple(disconnectedCouple.getId());
		userRepository.flush();

		ensurePetExists(disconnectedCouple.getId());
		return CoupleSummaryResponse.connected(disconnectedCouple, partner);
	}

	private void ensureCallerNotConnectedElsewhere(User caller, Long targetCoupleId) {
		if (caller.getCoupleId() == null || Objects.equals(caller.getCoupleId(), targetCoupleId)) {
			return;
		}
		Couple previousCouple = coupleRepository.findById(caller.getCoupleId()).orElse(null);
		if (previousCouple != null && previousCouple.getStatus() == CoupleStatus.CONNECTED) {
			long prevMembers = userRepository.findAllByCoupleId(previousCouple.getId()).size();
			if (prevMembers >= 2) {
				throw new BusinessException(ErrorCode.INVALID_INPUT, "이미 다른 연인과 커플로 연결되어 있습니다.");
			}
		}
	}

	private User resolvePartner(Couple couple, Long callerId) {
		User partner = userRepository.findAllByCoupleId(couple.getId()).stream()
				.filter(member -> !Objects.equals(member.getId(), callerId))
				.findFirst()
				.orElse(null);
		if (partner == null) {
			Long fallbackId = couple.findPartnerIdFor(callerId);
			if (fallbackId != null) {
				partner = userRepository.findById(fallbackId).orElse(null);
			}
		}
		return partner;
	}

	private CouplePet ensurePetExists(Long coupleId) {
		return couplePetRepository.findByCoupleId(coupleId)
				.orElseGet(() -> couplePetRepository.save(CouplePet.createInitial(coupleId)));
	}

	private String generateUniqueInviteCode() {
		for (int attempt = 0; attempt < 20; attempt++) {
			StringBuilder sb = new StringBuilder(INVITE_CODE_LENGTH);
			for (int i = 0; i < INVITE_CODE_LENGTH; i++) {
				sb.append(INVITE_ALPHABET.charAt(RANDOM.nextInt(INVITE_ALPHABET.length())));
			}
			String candidate = sb.toString();
			if (!coupleRepository.existsByInviteCode(candidate)) {
				return candidate;
			}
		}
		throw new BusinessException(ErrorCode.INTERNAL_SERVER_ERROR, "초대 코드 생성에 실패했습니다.");
	}

	private User getRequiredUser(Long userId) {
		return userRepository.findById(userId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
	}
}

