package com.dayt.domain.pet.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

import com.dayt.domain.couple.entity.Couple;
import com.dayt.domain.couple.entity.CoupleStatus;
import com.dayt.domain.couple.repository.CoupleRepository;
import com.dayt.domain.course.repository.CourseRepository;
import com.dayt.domain.diary.repository.DiaryRepository;
import com.dayt.domain.pet.cache.MeetProximityRedisStore;
import com.dayt.domain.pet.cache.MeetProximityRedisStore.ProximityEvaluation;
import com.dayt.domain.pet.dto.CouplePetResponse;
import com.dayt.domain.pet.dto.DailyMissionItemResponse;
import com.dayt.domain.pet.dto.MeetPingRequest;
import com.dayt.domain.pet.dto.MeetProximityStatusResponse;
import com.dayt.domain.pet.entity.CoupleMissionLog;
import com.dayt.domain.pet.entity.CouplePet;
import com.dayt.domain.pet.entity.DailyMission;
import com.dayt.domain.pet.repository.CoupleMissionLogRepository;
import com.dayt.domain.pet.repository.CouplePetRepository;
import com.dayt.domain.pet.repository.DailyMissionRepository;
import com.dayt.domain.user.entity.User;
import com.dayt.domain.user.repository.UserRepository;
import com.dayt.global.error.BusinessException;
import com.dayt.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class PetMissionService {

	private static final ZoneId SEOUL_ZONE = ZoneId.of("Asia/Seoul");
	private static final int DAILY_CHECK_IN_EXP = 20;
	private static final int DAILY_MISSION_COUNT = 3;
	private static final int PROXIMITY_WALK_TARGET_SECONDS = 180;

	public static final String MISSION_PROXIMITY_1MIN = "PROXIMITY_MEET_1MIN";
	public static final String MISSION_PROXIMITY_3MIN = "PROXIMITY_WALK_3MIN";
	public static final String MISSION_SHARED_COURSE = "SHARED_COURSE_TODAY";
	public static final String MISSION_SHARED_DIARY = "SHARED_DIARY_TODAY";
	public static final String MISSION_SHARED_DIARY_PHOTO = "SHARED_DIARY_PHOTO_TODAY";

	private final CouplePetRepository couplePetRepository;
	private final DailyMissionRepository dailyMissionRepository;
	private final CoupleMissionLogRepository coupleMissionLogRepository;
	private final CoupleRepository coupleRepository;
	private final CourseRepository courseRepository;
	private final DiaryRepository diaryRepository;
	private final UserRepository userRepository;
	private final MeetProximityRedisStore meetProximityRedisStore;

	@Transactional
	public CouplePetResponse getMyPet(Long userId) {
		User user = getRequiredUser(userId);
		if (user.getCoupleId() == null) {
			throw new BusinessException(ErrorCode.NOT_FOUND, "아직 커플 스페이스가 생성되지 않았습니다. 먼저 초대 코드를 발급하거나 연결해주세요.");
		}
		CouplePet pet = getOrCreatePet(user.getCoupleId());
		return CouplePetResponse.from(pet);
	}

	@Transactional
	public MeetProximityStatusResponse getMeetStatus(Long userId) {
		User user = getRequiredUser(userId);
		Couple connectedCouple = resolveConnectedCouple(user);
		LocalDate today = LocalDate.now(SEOUL_ZONE);
		if (connectedCouple == null) {
			return unlinkedMeetStatus();
		}

		User partner = resolvePartner(connectedCouple, user.getId());
		CouplePet pet = couplePetRepository.findByCoupleId(connectedCouple.getId()).orElse(null);
		boolean alreadyCheckedIn = pet != null && today.equals(pet.getLastMetDate());
		ProximityEvaluation eval = meetProximityRedisStore.readStatus(
				connectedCouple.getId(),
				user.getId(),
				partner != null ? partner.getId() : null,
				today
		);
		if (eval.verified()) {
			syncTodayMissionsInternal(connectedCouple.getId(), today);
		}
		return buildMeetStatusResponse(connectedCouple, partner, eval, alreadyCheckedIn);
	}

	@Transactional
	public MeetProximityStatusResponse pingMeet(Long userId, MeetPingRequest request) {
		User user = getRequiredUser(userId);
		Couple connectedCouple = resolveConnectedCouple(user);
		if (connectedCouple == null) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "연인과 커플 연결이 완료된 상태에서만 실시간 근접 만남 인증을 이용할 수 있습니다.");
		}

		LocalDate today = LocalDate.now(SEOUL_ZONE);
		User partner = resolvePartner(connectedCouple, user.getId());
		CouplePet pet = couplePetRepository.findByCoupleId(connectedCouple.getId()).orElse(null);
		boolean alreadyCheckedIn = pet != null && today.equals(pet.getLastMetDate());

		ProximityEvaluation eval = meetProximityRedisStore.recordPing(
				connectedCouple.getId(),
				user.getId(),
				partner != null ? partner.getId() : null,
				request.latitude(),
				request.longitude(),
				today,
				Instant.now()
		);
		if (eval.verified() || eval.elapsedSeconds() > 0) {
			syncTodayMissionsInternal(connectedCouple.getId(), today);
		}
		return buildMeetStatusResponse(connectedCouple, partner, eval, alreadyCheckedIn);
	}

	@Transactional
	public CouplePetResponse checkInToday(Long userId) {
		User user = getRequiredUser(userId);
		Couple connectedCouple = resolveConnectedCouple(user);
		if (connectedCouple == null) {
			throw new BusinessException(ErrorCode.NOT_FOUND, "연인과 커플 연결 완료 후 오늘의 만남 인증을 이용할 수 있습니다.");
		}

		CouplePet pet = getOrCreatePet(connectedCouple.getId());
		LocalDate today = LocalDate.now(SEOUL_ZONE);

		if (today.equals(pet.getLastMetDate())) {
			throw new BusinessException(ErrorCode.CONFLICT, "오늘 이미 만남 인증을 완료했습니다.");
		}

		if (!meetProximityRedisStore.isTodayProximityVerified(connectedCouple.getId(), today)) {
			throw new BusinessException(
					ErrorCode.INVALID_INPUT,
					"연인과 가까운 거리(300m 이내)임이 확인된 뒤에 오늘의 만남 인증을 할 수 있습니다."
			);
		}

		pet.checkIn(today, DAILY_CHECK_IN_EXP);
		return CouplePetResponse.from(pet);
	}

	@Transactional
	public List<DailyMissionItemResponse> getTodayMissions(Long userId) {
		User user = getRequiredUser(userId);
		Couple connectedCouple = resolveConnectedCouple(user);
		if (connectedCouple == null) {
			return List.of();
		}

		LocalDate today = LocalDate.now(SEOUL_ZONE);
		List<CoupleMissionLog> existing = syncTodayMissionsInternal(connectedCouple.getId(), today);
		MissionActivityStats stats = loadTodayActivityStats(connectedCouple.getId(), today);
		return existing.stream()
				.map(log -> toMissionItemResponse(log, stats))
				.toList();
	}

	@Transactional
	public void syncTodayMissionsForCouple(Long coupleId) {
		if (coupleId == null) {
			return;
		}
		Couple couple = coupleRepository.findById(coupleId).orElse(null);
		if (couple == null || couple.getStatus() != CoupleStatus.CONNECTED) {
			return;
		}
		syncTodayMissionsInternal(coupleId, LocalDate.now(SEOUL_ZONE));
	}

	private List<CoupleMissionLog> syncTodayMissionsInternal(Long coupleId, LocalDate today) {
		List<CoupleMissionLog> existing = coupleMissionLogRepository
				.findAllWithMissionByCoupleIdAndAssignedDate(coupleId, today);

		// Remove uncompleted legacy/inactive mission logs so verifiable missions take effect
		List<CoupleMissionLog> staleUncompleted = existing.stream()
				.filter(log -> !Boolean.TRUE.equals(log.getIsCompleted())
						&& (!Boolean.TRUE.equals(log.getMission().getIsActive())
								|| log.getMission().getMissionCode() == null))
				.toList();
		if (!staleUncompleted.isEmpty()) {
			coupleMissionLogRepository.deleteAll(staleUncompleted);
			coupleMissionLogRepository.flush();
			existing = coupleMissionLogRepository
					.findAllWithMissionByCoupleIdAndAssignedDate(coupleId, today);
		}

		List<DailyMission> activeMissions = ensureDefaultMissions();
		if (existing.size() < DAILY_MISSION_COUNT && !activeMissions.isEmpty()) {
			Set<Long> assignedIds = new HashSet<>();
			for (CoupleMissionLog log : existing) {
				assignedIds.add(log.getMission().getId());
			}
			List<CoupleMissionLog> toAssign = new ArrayList<>();

			// Always include 1-minute proximity verification mission when available
			for (DailyMission m : activeMissions) {
				if (MISSION_PROXIMITY_1MIN.equals(m.getMissionCode())
						&& existing.size() + toAssign.size() < DAILY_MISSION_COUNT
						&& assignedIds.add(m.getId())) {
					toAssign.add(CoupleMissionLog.builder()
							.coupleId(coupleId)
							.mission(m)
							.assignedDate(today)
							.isCompleted(false)
							.build());
				}
			}

			int total = activeMissions.size();
			int offset = Math.floorMod(today.getDayOfYear() + coupleId.intValue(), total);
			for (int i = 0; i < total && existing.size() + toAssign.size() < DAILY_MISSION_COUNT; i++) {
				DailyMission candidate = activeMissions.get((offset + i) % total);
				if (assignedIds.add(candidate.getId())) {
					toAssign.add(CoupleMissionLog.builder()
							.coupleId(coupleId)
							.mission(candidate)
							.assignedDate(today)
							.isCompleted(false)
							.build());
				}
			}
			if (!toAssign.isEmpty()) {
				coupleMissionLogRepository.saveAllAndFlush(toAssign);
				existing = coupleMissionLogRepository
						.findAllWithMissionByCoupleIdAndAssignedDate(coupleId, today);
			}
		}

		MissionActivityStats stats = loadTodayActivityStats(coupleId, today);
		CouplePet pet = null;
		Instant now = Instant.now();
		for (CoupleMissionLog log : existing) {
			if (Boolean.TRUE.equals(log.getIsCompleted())) {
				continue;
			}
			if (evaluateMission(log.getMission(), stats).eligible()) {
				if (log.markCompleted(now)) {
					if (pet == null) {
						pet = getOrCreatePet(coupleId);
					}
					pet.gainExp(log.getMission().getRewardExp());
				}
			}
		}
		return existing;
	}

	@Transactional
	public DailyMissionItemResponse completeMission(Long userId, Long missionLogId) {
		User user = getRequiredUser(userId);
		Couple connectedCouple = resolveConnectedCouple(user);
		if (connectedCouple == null) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "연인과 커플 연결 후 미션을 완료할 수 있습니다.");
		}

		CoupleMissionLog log = coupleMissionLogRepository.findWithMissionById(missionLogId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "해당 일일 미션을 찾을 수 없습니다."));

		if (!Objects.equals(log.getCoupleId(), connectedCouple.getId())) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 미션에 접근할 권한이 없습니다.");
		}

		LocalDate today = LocalDate.now(SEOUL_ZONE);
		MissionActivityStats stats = loadTodayActivityStats(connectedCouple.getId(), today);
		MissionVerification verification = evaluateMission(log.getMission(), stats);

		if (!Boolean.TRUE.equals(log.getIsCompleted()) && !verification.eligible()) {
			throw new BusinessException(
					ErrorCode.INVALID_INPUT,
					"아직 미션 조건이 충족되지 않았습니다 (" + verification.progressText() + ")."
			);
		}

		boolean newlyCompleted = log.markCompleted(Instant.now());
		if (newlyCompleted) {
			CouplePet pet = getOrCreatePet(connectedCouple.getId());
			pet.gainExp(log.getMission().getRewardExp());
		}

		return DailyMissionItemResponse.from(log, true, verification.progressText(), verification.actionHint());
	}

	private DailyMissionItemResponse toMissionItemResponse(CoupleMissionLog log, MissionActivityStats stats) {
		MissionVerification v = evaluateMission(log.getMission(), stats);
		boolean eligible = Boolean.TRUE.equals(log.getIsCompleted()) || v.eligible();
		return DailyMissionItemResponse.from(log, eligible, v.progressText(), v.actionHint());
	}

	private MissionActivityStats loadTodayActivityStats(Long coupleId, LocalDate today) {
		Instant startOfDay = today.atStartOfDay(SEOUL_ZONE).toInstant();
		Instant endOfDay = today.plusDays(1).atStartOfDay(SEOUL_ZONE).toInstant();
		boolean proximityVerified = meetProximityRedisStore.isTodayProximityVerified(coupleId, today);
		int verifiedSeconds = meetProximityRedisStore.readTodayVerifiedSeconds(coupleId, today);
		long sharedCourses = courseRepository.countTodaySharedCourses(coupleId, startOfDay, endOfDay);
		long sharedDiaries = diaryRepository.countTodaySharedDiaries(coupleId, today, startOfDay, endOfDay);
		long sharedPhotoDiaries = diaryRepository.countTodaySharedDiariesWithPhotos(
				coupleId, today, startOfDay, endOfDay
		);
		return new MissionActivityStats(proximityVerified, verifiedSeconds, sharedCourses, sharedDiaries, sharedPhotoDiaries);
	}

	private static MissionVerification evaluateMission(DailyMission mission, MissionActivityStats stats) {
		String code = mission.getMissionCode();
		if (MISSION_PROXIMITY_1MIN.equals(code)) {
			boolean eligible = stats.proximityVerified();
			return new MissionVerification(
					eligible,
					eligible ? "가까이 있음 확인 완료!" : "함께 '함께 있어요'를 켜면 바로 달성",
					eligible ? null : "함께 있어요 켜기"
			);
		}
		if (MISSION_PROXIMITY_3MIN.equals(code)) {
			boolean eligible = stats.proximitySeconds() >= PROXIMITY_WALK_TARGET_SECONDS;
			String progress = eligible
					? "3분 함께 데이트 완료!"
					: stats.proximitySeconds() > 0
							? stats.proximitySeconds() + "초 확인 중 · 3분 필요"
							: "가까이서 3분 함께 있기";
			return new MissionVerification(
					eligible,
					progress,
					eligible ? null : "만남 확인 유지하기"
			);
		}
		if (MISSION_SHARED_COURSE.equals(code)) {
			boolean eligible = stats.sharedCourses() > 0;
			return new MissionVerification(
					eligible,
					eligible ? "오늘 공유 코스 등록 완료!" : "아직 공유 코스 기록이 없어요",
					eligible ? null : "공유 코스 만들기"
			);
		}
		if (MISSION_SHARED_DIARY.equals(code)) {
			boolean eligible = stats.sharedDiaries() > 0;
			return new MissionVerification(
					eligible,
					eligible ? "오늘 공유 일기 작성 완료!" : "아직 오늘의 공유 일기가 없어요",
					eligible ? null : "공유 일기 쓰기"
			);
		}
		if (MISSION_SHARED_DIARY_PHOTO.equals(code)) {
			boolean eligible = stats.sharedPhotoDiaries() > 0;
			return new MissionVerification(
					eligible,
					eligible ? "사진 공유 일기 작성 완료!" : "사진이 담긴 오늘 일기가 없어요",
					eligible ? null : "사진 일기 남기기"
			);
		}
		boolean fallbackEligible = stats.proximityVerified();
		return new MissionVerification(
				fallbackEligible,
				fallbackEligible ? "함께 확인 완료!" : "함께 만나 위치 확인 필요",
				fallbackEligible ? null : "함께 있어요 켜기"
		);
	}

	private MeetProximityStatusResponse buildMeetStatusResponse(
			Couple couple,
			User partner,
			ProximityEvaluation eval,
			boolean alreadyCheckedInToday
	) {
		String partnerNick = partner != null ? partner.getNickname() : null;
		String message;
		if (alreadyCheckedInToday) {
			message = "오늘의 데이트 인증을 마쳤어요! 내일도 함께 만나면 보너스를 드려요.";
		} else if (eval.verified()) {
			message = "오늘 함께 있는 게 확인되었어요! 아래 버튼을 눌러 +20 XP를 선물해 보세요.";
		} else if (!eval.callerPingActive()) {
			message = "연인과 함께 있을 때 켜두면 가까이 있는지 확인하고 바로 만남을 인증할 수 있어요.";
		} else if (!eval.partnerPingActive()) {
			String name = partnerNick != null ? partnerNick + "님도" : "연인도";
			message = name + " 이 화면에서 '함께 있어요'를 켜면 바로 확인돼요.";
		} else if (!eval.withinRange()) {
			long dist = eval.distanceMeters() != null ? Math.round(eval.distanceMeters()) : 0;
			message = "지금은 약 " + dist + "m 떨어져 있어요. 300m 이내로 가까워지면 바로 열려요.";
		} else {
			message = "서로 가까운 거리에 있어요! 잠시 후 바로 인증이 열립니다.";
		}

		return new MeetProximityStatusResponse(
				couple.getStatus() == CoupleStatus.CONNECTED,
				eval.callerPingActive(),
				eval.partnerPingActive(),
				partnerNick,
				eval.distanceMeters(),
				eval.withinRange(),
				(int) MeetProximityRedisStore.MAX_ALLOWED_METERS,
				eval.elapsedSeconds(),
				MeetProximityRedisStore.REQUIRED_SECONDS,
				eval.verified(),
				alreadyCheckedInToday,
				eval.lastPingAt(),
				message
		);
	}

	private static MeetProximityStatusResponse unlinkedMeetStatus() {
		return new MeetProximityStatusResponse(
				false,
				false,
				false,
				null,
				null,
				false,
				(int) MeetProximityRedisStore.MAX_ALLOWED_METERS,
				0,
				MeetProximityRedisStore.REQUIRED_SECONDS,
				false,
				false,
				null,
				"커플 연결이 완료되면 1분 단위 근접 만남 인증을 시작할 수 있습니다."
		);
	}

	private Couple resolveConnectedCouple(User user) {
		if (user.getCoupleId() == null) {
			return null;
		}
		Couple couple = coupleRepository.findById(user.getCoupleId()).orElse(null);
		if (couple != null && couple.getStatus() == CoupleStatus.CONNECTED) {
			return couple;
		}
		return null;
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

	private CouplePet getOrCreatePet(Long coupleId) {
		return couplePetRepository.findByCoupleId(coupleId)
				.orElseGet(() -> couplePetRepository.save(CouplePet.createInitial(coupleId)));
	}

	private List<DailyMission> ensureDefaultMissions() {
		List<DailyMission> current = dailyMissionRepository.findAllByIsActiveTrueOrderByIdAsc()
				.stream()
				.filter(m -> m.getMissionCode() != null)
				.toList();
		if (!current.isEmpty()) {
			return current;
		}
		List<DailyMission> defaults = List.of(
				DailyMission.builder()
						.missionCode(MISSION_PROXIMITY_1MIN)
						.title("연인과 가까운 거리에서 만남 확인하기")
						.description("두 사람이 함께 '함께 있어요'를 켜고 가까이 있음이 확인되면 바로 달성할 수 있어요.")
						.rewardExp(20)
						.isActive(true)
						.build(),
				DailyMission.builder()
						.missionCode(MISSION_PROXIMITY_3MIN)
						.title("가까이서 3분 이상 함께 데이트 이어가기")
						.description("커플 근접 인증 상태를 3분(180초) 이상 유지하면 추가 성장 경험치를 받을 수 있어요.")
						.rewardExp(25)
						.isActive(true)
						.build(),
				DailyMission.builder()
						.missionCode(MISSION_SHARED_COURSE)
						.title("둘이 함께 볼 공유 데이트 코스 만들기")
						.description("코스 메이커에서 공유 코스로 새 코스를 저장하면 자동으로 달성 조건이 채워져요.")
						.rewardExp(20)
						.isActive(true)
						.build(),
				DailyMission.builder()
						.missionCode(MISSION_SHARED_DIARY)
						.title("오늘 함께 남긴 공유 데이트 일기 작성하기")
						.description("일기장의 공유 일기 영역에 오늘의 데이트 기록을 남기면 달성할 수 있어요.")
						.rewardExp(20)
						.isActive(true)
						.build(),
				DailyMission.builder()
						.missionCode(MISSION_SHARED_DIARY_PHOTO)
						.title("오늘 데이트 사진이 담긴 공유 일기 남기기")
						.description("오늘 작성한 공유 일기에 1장 이상의 사진을 첨부해 추억을 남겨보세요.")
						.rewardExp(25)
						.isActive(true)
						.build()
		);
		return dailyMissionRepository.saveAllAndFlush(defaults);
	}

	private User getRequiredUser(Long userId) {
		return userRepository.findById(userId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
	}

	private record MissionActivityStats(
			boolean proximityVerified,
			int proximitySeconds,
			long sharedCourses,
			long sharedDiaries,
			long sharedPhotoDiaries
	) {
	}

	private record MissionVerification(
			boolean eligible,
			String progressText,
			String actionHint
	) {
	}
}
