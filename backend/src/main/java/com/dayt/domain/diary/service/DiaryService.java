package com.dayt.domain.diary.service;

import java.util.List;
import java.util.Locale;
import java.util.Objects;

import com.dayt.domain.couple.entity.Couple;
import com.dayt.domain.couple.entity.CoupleStatus;
import com.dayt.domain.couple.repository.CoupleRepository;
import com.dayt.domain.course.entity.Course;
import com.dayt.domain.course.repository.CourseRepository;
import com.dayt.domain.diary.dto.DiaryDetailResponse;
import com.dayt.domain.diary.dto.DiaryUpsertRequest;
import com.dayt.domain.diary.entity.Diary;
import com.dayt.domain.diary.entity.DiaryVisibility;
import com.dayt.domain.diary.repository.DiaryRepository;
import com.dayt.domain.pet.service.PetMissionService;
import com.dayt.domain.user.entity.User;
import com.dayt.domain.user.repository.UserRepository;
import com.dayt.global.error.BusinessException;
import com.dayt.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class DiaryService {

	private final DiaryRepository diaryRepository;
	private final CourseRepository courseRepository;
	private final UserRepository userRepository;
	private final CoupleRepository coupleRepository;
	private final PetMissionService petMissionService;

	@Transactional(readOnly = true)
	public List<DiaryDetailResponse> getDiaries(Long userId, String rawScope, int page, int size) {
		User user = getRequiredUser(userId);
		int safePage = Math.max(0, page);
		int safeSize = Math.min(50, Math.max(1, size));
		String scope = normalizeScope(rawScope);
		Long activeCoupleId = resolveActiveCoupleId(user);

		return diaryRepository.findAccessibleDiaries(
						user.getId(),
						activeCoupleId,
						scope,
						PageRequest.of(safePage, safeSize)
				)
				.stream()
				.map(DiaryDetailResponse::from)
				.toList();
	}

	@Transactional
	public DiaryDetailResponse createDiary(Long userId, DiaryUpsertRequest request) {
		User user = getRequiredUser(userId);
		Long activeCoupleId = resolveActiveCoupleId(user);

		DiaryVisibility targetVisibility = resolveCreateVisibility(request.visibility(), activeCoupleId);
		Long targetCoupleId = targetVisibility == DiaryVisibility.SHARED ? activeCoupleId : null;
		handleLinkedCourse(request.courseId(), targetVisibility, activeCoupleId, user);

		Diary diary = Diary.builder()
				.authorId(user.getId())
				.coupleId(targetCoupleId)
				.courseId(request.courseId())
				.visibility(targetVisibility)
				.dateAt(request.dateAt())
				.title(request.title().trim())
				.content(request.content().trim())
				.build();

		diary.replaceImages(request.imageUrls());
		Diary saved = diaryRepository.saveAndFlush(diary);
		if (targetVisibility == DiaryVisibility.SHARED && activeCoupleId != null) {
			petMissionService.syncTodayMissionsForCouple(activeCoupleId);
		}
		return DiaryDetailResponse.from(saved);
	}

	@Transactional(readOnly = true)
	public DiaryDetailResponse getDiaryDetail(Long userId, Long diaryId) {
		User user = getRequiredUser(userId);
		Diary diary = diaryRepository.findWithImagesById(diaryId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "일기를 찾을 수 없습니다."));

		Long activeCoupleId = resolveActiveCoupleId(user);
		if (!canAccessDiary(diary, user, activeCoupleId)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 일기를 조회할 권한이 없습니다.");
		}
		return DiaryDetailResponse.from(diary);
	}

	@Transactional
	public DiaryDetailResponse updateDiary(Long userId, Long diaryId, DiaryUpsertRequest request) {
		User user = getRequiredUser(userId);
		Diary diary = diaryRepository.findWithImagesById(diaryId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "수정할 일기를 찾을 수 없습니다."));

		Long activeCoupleId = resolveActiveCoupleId(user);
		if (!canAccessDiary(diary, user, activeCoupleId)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 일기를 수정할 권한이 없습니다.");
		}

		DiaryVisibility currentVisibility = diary.getVisibility() != null
				? diary.getVisibility()
				: (diary.getCoupleId() != null ? DiaryVisibility.SHARED : DiaryVisibility.PERSONAL);
		DiaryVisibility targetVisibility = request.visibility() != null
				? request.visibility()
				: currentVisibility;

		if (targetVisibility == DiaryVisibility.PERSONAL && currentVisibility == DiaryVisibility.SHARED
				&& !Objects.equals(diary.getAuthorId(), user.getId())) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "원작성자만 공유 일기를 개인 일기로 전환할 수 있습니다.");
		}
		if (targetVisibility == DiaryVisibility.SHARED && activeCoupleId == null) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "커플 연결이 완료된 상태에서만 공유 일기로 설정할 수 있습니다.");
		}

		handleLinkedCourse(request.courseId(), targetVisibility, activeCoupleId, user);

		Long nextCoupleId = targetVisibility == DiaryVisibility.SHARED ? activeCoupleId : null;
		diary.updateContent(
				nextCoupleId,
				request.courseId(),
				targetVisibility,
				request.dateAt(),
				request.title().trim(),
				request.content().trim()
		);
		diary.getImages().clear();
		diaryRepository.flush();
		diary.replaceImages(request.imageUrls());

		Diary saved = diaryRepository.saveAndFlush(diary);
		if (targetVisibility == DiaryVisibility.SHARED && activeCoupleId != null) {
			petMissionService.syncTodayMissionsForCouple(activeCoupleId);
		}
		return DiaryDetailResponse.from(saved);
	}

	@Transactional
	public void deleteDiary(Long userId, Long diaryId) {
		User user = getRequiredUser(userId);
		Diary diary = diaryRepository.findById(diaryId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "삭제할 일기를 찾을 수 없습니다."));

		Long activeCoupleId = resolveActiveCoupleId(user);
		if (!canAccessDiary(diary, user, activeCoupleId)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 일기를 삭제할 권한이 없습니다.");
		}
		diaryRepository.delete(diary);
	}

	private void handleLinkedCourse(
			Long courseId,
			DiaryVisibility targetVisibility,
			Long activeCoupleId,
			User user
	) {
		if (courseId == null) {
			return;
		}
		Course course = courseRepository.findById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "연결하려는 코스를 찾을 수 없습니다."));

		boolean canAccessCourse = Objects.equals(course.getCreatorId(), user.getId())
				|| (activeCoupleId != null && Objects.equals(course.getCoupleId(), activeCoupleId))
				|| Boolean.TRUE.equals(course.getIsCollabOpen())
				|| (activeCoupleId != null && diaryRepository.existsByCoupleIdAndVisibilityAndCourseId(
						activeCoupleId, DiaryVisibility.SHARED, courseId));

		if (!canAccessCourse) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "연결하려는 코스에 접근할 권한이 없습니다.");
		}

		if (targetVisibility == DiaryVisibility.SHARED && activeCoupleId != null) {
			course.linkCoupleIfAbsent(activeCoupleId);
			course.updateCollaboration(true);
			courseRepository.save(course);
		}
	}

	private Long resolveActiveCoupleId(User user) {
		if (user.getCoupleId() == null) {
			return null;
		}
		Couple couple = coupleRepository.findById(user.getCoupleId()).orElse(null);
		if (couple != null && couple.getStatus() == CoupleStatus.CONNECTED) {
			return couple.getId();
		}
		return null;
	}

	private static DiaryVisibility resolveCreateVisibility(DiaryVisibility requested, Long activeCoupleId) {
		if (requested == null) {
			return activeCoupleId != null ? DiaryVisibility.SHARED : DiaryVisibility.PERSONAL;
		}
		if (requested == DiaryVisibility.SHARED && activeCoupleId == null) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "커플 연결이 완료된 상태에서만 공유 일기를 작성할 수 있습니다.");
		}
		return requested;
	}

	private static String normalizeScope(String rawScope) {
		if (rawScope == null || rawScope.isBlank()) {
			return "ALL";
		}
		String upper = rawScope.trim().toUpperCase(Locale.ROOT);
		if ("PERSONAL".equals(upper) || "SHARED".equals(upper) || "ALL".equals(upper)) {
			return upper;
		}
		throw new BusinessException(ErrorCode.INVALID_INPUT, "올바르지 않은 일기 조회 영역(scope)입니다.");
	}

	private static boolean canAccessDiary(Diary diary, User user, Long activeCoupleId) {
		DiaryVisibility vis = diary.getVisibility() != null
				? diary.getVisibility()
				: (diary.getCoupleId() != null ? DiaryVisibility.SHARED : DiaryVisibility.PERSONAL);
		if (vis == DiaryVisibility.PERSONAL) {
			return Objects.equals(diary.getAuthorId(), user.getId());
		}
		return activeCoupleId != null
				&& diary.getCoupleId() != null
				&& Objects.equals(diary.getCoupleId(), activeCoupleId);
	}

	private User getRequiredUser(Long userId) {
		return userRepository.findById(userId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
	}
}

