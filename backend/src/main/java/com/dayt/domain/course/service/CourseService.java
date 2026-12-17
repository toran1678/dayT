package com.dayt.domain.course.service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.dayt.domain.ai.client.AiServiceClient;
import com.dayt.domain.ai.dto.InternalAiCourseGenerateRequest;
import com.dayt.domain.course.collab.CollabBroadcastEvent;
import com.dayt.domain.course.dto.CourseDetailResponse;
import com.dayt.domain.course.dto.CourseListItem;
import com.dayt.domain.course.dto.CoursePlaceDetailItem;
import com.dayt.domain.course.dto.CoursePlaceRequestItem;
import com.dayt.domain.course.dto.CourseRecommendRequest;
import com.dayt.domain.course.dto.CourseRecommendationPreviewResponse;
import com.dayt.domain.course.dto.CourseUpsertRequest;
import com.dayt.domain.course.dto.GoogleMapsLinkResponse;
import com.dayt.domain.course.dto.LatLngPoint;
import com.dayt.domain.course.entity.Course;
import com.dayt.domain.course.entity.CoursePlace;
import com.dayt.domain.course.entity.DateTheme;
import com.dayt.domain.course.entity.DateTimeSlot;
import com.dayt.domain.course.repository.CourseRepository;
import com.dayt.domain.diary.entity.DiaryVisibility;
import com.dayt.domain.diary.repository.DiaryRepository;
import com.dayt.domain.pet.service.PetMissionService;
import com.dayt.domain.place.client.KakaoLocalClient;
import com.dayt.domain.place.dto.PlaceDetailResponse;
import com.dayt.domain.place.entity.FoodCategory;
import com.dayt.domain.place.entity.Place;
import com.dayt.domain.place.entity.PlaceCategoryGroup;
import com.dayt.domain.place.repository.PlaceQueryRepository;
import com.dayt.domain.place.repository.PlaceRepository;
import com.dayt.domain.place.service.PlaceService;
import com.dayt.domain.user.entity.User;
import com.dayt.domain.user.repository.UserRepository;
import com.dayt.global.error.BusinessException;
import com.dayt.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class CourseService {

	private static final double EARTH_RADIUS_METERS = 6_371_000.0;
	private static final double URBAN_DETOUR_FACTOR = 1.25;
	private static final double WALKING_METERS_PER_MINUTE = 67.0;

	private final CourseRepository courseRepository;
	private final DiaryRepository diaryRepository;
	private final PetMissionService petMissionService;
	private final PlaceRepository placeRepository;
	private final PlaceQueryRepository placeQueryRepository;
	private final PlaceService placeService;
	private final KakaoLocalClient kakaoLocalClient;
	private final AiServiceClient aiServiceClient;
	private final UserRepository userRepository;
	private final ObjectProvider<SimpMessagingTemplate> messagingTemplateProvider;

	@Transactional(readOnly = true)
	public List<CourseListItem> getMyCourses(Long userId) {
		User user = getRequiredUser(userId);
		return courseRepository.findAccessibleCoursesWithPlaces(user.getId(), user.getCoupleId())
				.stream()
				.map(CourseListItem::from)
				.toList();
	}

	@Transactional
	public CourseDetailResponse createCourse(Long userId, CourseUpsertRequest request) {
		User user = getRequiredUser(userId);
		PreparedStops prepared = prepareStops(request.places());

		Long coupleId = Boolean.TRUE.equals(request.shareWithCouple()) ? user.getCoupleId() : null;
		List<String> themeLabels = extractThemeLabels(request.themeTags());

		Course course = Course.builder()
				.creatorId(user.getId())
				.coupleId(coupleId)
				.title(request.title().trim())
				.description(trimOrNull(request.description()))
				.themeTags(themeLabels)
				.timeSlot(request.timeSlot())
				.datePlanDate(request.datePlanDate())
				.totalEstimatedCost(prepared.totalEstimatedCost())
				.totalDurationMinutes(prepared.totalDurationMinutes())
				.sourceType(request.sourceType())
				.shareToken(generateShareToken())
				.isCollabOpen(coupleId != null)
				.build();

		course.replacePlaces(
				prepared.coursePlaces(),
				prepared.totalEstimatedCost(),
				prepared.totalDurationMinutes());

		Course saved = courseRepository.saveAndFlush(course);
		if (saved.getCoupleId() != null) {
			petMissionService.syncTodayMissionsForCouple(saved.getCoupleId());
		}
		return CourseDetailResponse.from(saved);
	}

	@Transactional
	public CourseRecommendationPreviewResponse recommendCourse(Long userId, CourseRecommendRequest request) {
		getRequiredUser(userId);

		// 위경도가 없을 경우 지역 키워드로 Kakao 중심 좌표 자동 조회
		Double centerLat = request.latitude();
		Double centerLng = request.longitude();
		if ((centerLat == null || centerLng == null) && kakaoLocalClient.isConfigured()) {
			Optional<KakaoLocalClient.GeoPoint> geoOpt = kakaoLocalClient
					.resolveLocationByKeyword(request.regionKeyword().trim());
			if (geoOpt.isPresent()) {
				centerLat = geoOpt.get().latitude();
				centerLng = geoOpt.get().longitude();
			}
		}

		// 탐색 반경 결정 (기본값 2.5km, 최소 500m ~ 최대 10,000m)
		int searchRadius = (request.radiusKm() != null && request.radiusKm() > 0)
				? (int) Math.min(10000, Math.max(500, request.radiusKm() * 1000))
				: 2500;

		Boolean rainyFilter = isIndoorMoodRequested(request.moodKeywords()) ? Boolean.TRUE : null;
		Set<DateTheme> themeSet = (request.themeTags() == null) ? Set.of() : Set.copyOf(request.themeTags());
		boolean hasAnywhere = themeSet.isEmpty() || themeSet.contains(DateTheme.ANYWHERE);
		boolean allowFestival = themeSet.contains(DateTheme.FESTIVAL);
		boolean singlePrimaryTheme = isSinglePrimaryTheme(themeSet);
		boolean allowFood = hasAnywhere || themeSet.contains(DateTheme.FOOD_TOUR) || singlePrimaryTheme;
		boolean allowCafe = hasAnywhere || themeSet.contains(DateTheme.CAFE) || singlePrimaryTheme;
		boolean allowExhibition = hasAnywhere || themeSet.contains(DateTheme.EXHIBITION);
		boolean allowActivity = hasAnywhere || themeSet.contains(DateTheme.ACTIVITY);
		boolean allowPark = hasAnywhere || themeSet.contains(DateTheme.WALK_OUTDOOR)
				|| (singlePrimaryTheme && (themeSet.contains(DateTheme.CAFE) || themeSet.contains(DateTheme.FOOD_TOUR)));

		List<PlaceDetailResponse> candidates = new ArrayList<>();
		Set<Long> seenCandidateIds = new HashSet<>();

		// 0. 오직 '행사·축제' 테마가 명시적으로 선택된 경우에만 해당 날짜/위치 기준 축제·행사 스팟 수집
		if (allowFestival) {
			List<Place> activeFestivals = placeQueryRepository.findActiveFestivalsNear(
					centerLat,
					centerLng,
					Math.max(searchRadius * 1.5, 6000),
					request.targetDate(),
					8);
			for (Place f : activeFestivals) {
				if (seenCandidateIds.add(f.getId())) {
					candidates.add(PlaceDetailResponse.from(f));
				}
			}
		}

		// 1. '맛집 투어' 또는 '어디든' 선택 시 식당 수집
		if (allowFood) {
			if (request.foodCategories() != null && !request.foodCategories().isEmpty()) {
				for (FoodCategory fc : request.foodCategories()) {
					List<PlaceDetailResponse> matchedRestaurants = new ArrayList<>();

					String foodQuery = request.regionKeyword().trim() + " " + fc.getLabel();
					matchedRestaurants.addAll(placeService.searchPlaces(
							foodQuery,
							centerLat,
							centerLng,
							Math.min(searchRadius + 1000, 10000),
							PlaceCategoryGroup.RESTAURANT,
							fc,
							null,
							rainyFilter,
							0,
							12).items());

					List<PlaceDetailResponse> byCategory = placeService.searchPlaces(
							request.regionKeyword().trim(),
							centerLat,
							centerLng,
							searchRadius,
							PlaceCategoryGroup.RESTAURANT,
							fc,
							null,
							rainyFilter,
							0,
							12).items();
					for (PlaceDetailResponse r : byCategory) {
						if (matchedRestaurants.stream().noneMatch(existing -> existing.id().equals(r.id()))) {
							matchedRestaurants.add(r);
						}
					}

					Collections.shuffle(matchedRestaurants);
					for (PlaceDetailResponse r : matchedRestaurants) {
						if (seenCandidateIds.add(r.id())) {
							candidates.add(r);
						}
					}
				}
			} else {
				List<PlaceDetailResponse> restaurants = new ArrayList<>(placeService.searchPlaces(
						request.regionKeyword().trim(),
						centerLat,
						centerLng,
						searchRadius,
						PlaceCategoryGroup.RESTAURANT,
						null,
						null,
						rainyFilter,
						0,
						15).items());
				Collections.shuffle(restaurants);
				for (PlaceDetailResponse r : restaurants) {
					if (seenCandidateIds.add(r.id())) {
						candidates.add(r);
					}
				}
			}
		}

		// 2. '감성 카페' 또는 '어디든' 선택 시 카페 수집
		if (allowCafe) {
			List<PlaceDetailResponse> cafes = new ArrayList<>(placeService.searchPlaces(
					request.regionKeyword().trim(),
					centerLat,
					centerLng,
					searchRadius,
					PlaceCategoryGroup.CAFE,
					null,
					null,
					rainyFilter,
					0,
					15).items());
			Collections.shuffle(cafes);
			for (PlaceDetailResponse c : cafes) {
				if (seenCandidateIds.add(c.id())) {
					candidates.add(c);
				}
			}
		}

		// 3. '전시·문화' / '액티비티' 선택 시 각각 해당 카테고리 수집
		if (allowExhibition || allowActivity) {
			List<PlaceDetailResponse> culturalSpots = new ArrayList<>();
			if (allowExhibition) {
				culturalSpots.addAll(placeService.searchPlaces(
						request.regionKeyword().trim(),
						centerLat,
						centerLng,
						Math.min(searchRadius + 1000, 10000),
						PlaceCategoryGroup.EXHIBITION,
						null,
						null,
						rainyFilter,
						0,
						15,
						!allowFestival
				).items());
			}
			if (allowActivity) {
				culturalSpots.addAll(placeService.searchPlaces(
						request.regionKeyword().trim(),
						centerLat,
						centerLng,
						Math.min(searchRadius + 1000, 10000),
						PlaceCategoryGroup.ACTIVITY,
						null,
						null,
						rainyFilter,
						0,
						15).items());
			}
			Collections.shuffle(culturalSpots);
			for (PlaceDetailResponse a : culturalSpots) {
				if (seenCandidateIds.add(a.id())) {
					candidates.add(a);
				}
			}
		}

		// 4. '산책·야외' 또는 '어디든' 선택 시 공원 수집
		if (allowPark) {
			List<PlaceDetailResponse> parks = new ArrayList<>(placeService.searchPlaces(
					request.regionKeyword().trim(),
					centerLat,
					centerLng,
					searchRadius,
					PlaceCategoryGroup.PARK,
					null,
					null,
					rainyFilter,
					0,
					12).items());
			Collections.shuffle(parks);
			for (PlaceDetailResponse p : parks) {
				if (seenCandidateIds.add(p.id())) {
					candidates.add(p);
				}
			}
		}

		// 5. '어디든' 선택 시에만 일반 주변 장소 보강
		if (hasAnywhere) {
			List<PlaceDetailResponse> generalPlaces = new ArrayList<>(placeService.searchPlaces(
					request.regionKeyword().trim(),
					centerLat,
					centerLng,
					searchRadius,
					null,
					null,
					null,
					rainyFilter,
					0,
					15).items());
			Collections.shuffle(generalPlaces);
			for (PlaceDetailResponse p : generalPlaces) {
				if (seenCandidateIds.add(p.id())) {
					candidates.add(p);
				}
			}
		}

		// 엄격한 테마 필터링: 다중 테마는 선택 테마만 유지, 단일 테마(행사 제외)는 주 테마 + 보조 동선(식사/카페) 허용
		candidates = candidates.stream()
				.filter(c -> matchesAllowedCandidatePool(c, themeSet))
				.collect(Collectors.toCollection(ArrayList::new));
		seenCandidateIds.clear();
		candidates.forEach(c -> seenCandidateIds.add(c.id()));

		// 후보가 부족할 경우 허용된 범위 내에서만 최대 반경(10km)으로 보강
		if (candidates.size() < 2) {
			List<PlaceCategoryGroup> wideGroups = allowedGroupsForThemes(themeSet);
			for (PlaceCategoryGroup group : wideGroups) {
				List<PlaceDetailResponse> widePlaces = placeService.searchPlaces(
						request.regionKeyword().trim(),
						centerLat,
						centerLng,
						10000,
						group,
						null,
						null,
						null,
						0,
						15,
						group == PlaceCategoryGroup.EXHIBITION && !allowFestival
				).items();
				for (PlaceDetailResponse p : widePlaces) {
					if (matchesAllowedCandidatePool(p, themeSet) && seenCandidateIds.add(p.id())) {
						candidates.add(p);
					}
				}
			}
			if (allowFestival && candidates.size() < 2) {
				List<Place> wideFestivals = placeQueryRepository.findActiveFestivalsNear(
						centerLat,
						centerLng,
						10000,
						request.targetDate(),
						8);
				for (Place f : wideFestivals) {
					PlaceDetailResponse dto = PlaceDetailResponse.from(f);
					if (matchesRequestedThemes(dto, themeSet) && seenCandidateIds.add(dto.id())) {
						candidates.add(dto);
					}
				}
			}
		}

		if (candidates.isEmpty()) {
			throw new BusinessException(
					ErrorCode.INVALID_INPUT,
					"선택하신 지역과 테마에 해당하는 주변 장소가 아직 부족합니다. 반경을 넓히거나 다른 테마를 함께 선택해보세요.");
		}

		// 네이버 블로그 리뷰 규모 및 협찬/체험단 필터 점수를 반영해 검증된 상위 풀 우선 배치
		candidates = prioritizeVerifiedCandidatesByNaverQuality(candidates);

		// 좌표 및 반경이 보정된 요청 객체로 AI 서비스 호출
		CourseRecommendRequest enrichedRequest = new CourseRecommendRequest(
				request.regionKeyword(),
				centerLat,
				centerLng,
				request.radiusKm() != null ? request.radiusKm() : (double) searchRadius / 1000.0,
				request.targetDate(),
				request.themeTags(),
				request.foodCategories(),
				request.budgetPerPerson(),
				request.timeSlot(),
				request.moodKeywords());

		Optional<CourseRecommendationPreviewResponse> aiResult = aiServiceClient.generateCourse(
				new InternalAiCourseGenerateRequest(enrichedRequest, candidates));
		if (aiResult.isPresent()) {
			return aiResult.get();
		}

		return buildBackendFallbackPreview(enrichedRequest, candidates);
	}

	@Transactional(readOnly = true)
	public CourseDetailResponse getCourseDetail(Long userId, Long courseId) {
		User user = getRequiredUser(userId);
		Course course = courseRepository.findWithPlacesById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "코스를 찾을 수 없습니다."));

		if (!canViewCourse(course, user)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 코스를 조회할 권한이 없습니다.");
		}
		return CourseDetailResponse.from(course);
	}

	@Transactional(readOnly = true)
	public CourseDetailResponse getSharedCourse(String shareToken) {
		Course course = courseRepository.findWithPlacesByShareToken(shareToken)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "공유된 코스를 찾을 수 없습니다."));
		return CourseDetailResponse.from(course);
	}

	@Transactional(readOnly = true)
	public GoogleMapsLinkResponse getGoogleMapsLink(Long userId, Long courseId) {
		User user = getRequiredUser(userId);
		Course course = courseRepository.findWithPlacesById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "코스를 찾을 수 없습니다."));

		if (!canViewCourse(course, user)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 코스의 길안내 링크를 조회할 권한이 없습니다.");
		}

		List<CoursePlace> sorted = course.getCoursePlaces().stream()
				.sorted(Comparator.comparingInt(CoursePlace::getVisitOrder))
				.toList();

		if (sorted.isEmpty()) {
			throw new BusinessException(ErrorCode.INVALID_INPUT, "코스에 경유지가 없습니다.");
		}

		if (sorted.size() == 1) {
			Place only = sorted.getFirst().getPlace();
			String placeQuery = formatGoogleMapsPlaceQuery(only);
			String webUrl = "https://www.google.com/maps/search/?api=1&query="
					+ URLEncoder.encode(placeQuery, StandardCharsets.UTF_8);
			String deepUrl = "comgooglemaps://?q=" + URLEncoder.encode(placeQuery, StandardCharsets.UTF_8);
			return new GoogleMapsLinkResponse(deepUrl, webUrl);
		}

		Place first = sorted.getFirst().getPlace();
		Place last = sorted.getLast().getPlace();
		String origin = formatGoogleMapsPlaceQuery(first);
		String destination = formatGoogleMapsPlaceQuery(last);

		boolean allInSouthKorea = sorted.stream()
				.map(CoursePlace::getPlace)
				.allMatch(p -> isWithinSouthKorea(p.getLatitude(), p.getLongitude()));
		// Google Maps blocks turn-by-turn walking routes inside South Korea; default to transit there.
		String travelMode = allInSouthKorea ? "transit" : "walking";

		String waypoints = sorted.subList(1, sorted.size() - 1).stream()
				.map(cp -> formatGoogleMapsPlaceQuery(cp.getPlace()))
				.collect(Collectors.joining("|"));

		StringBuilder webBuilder = new StringBuilder("https://www.google.com/maps/dir/?api=1")
				.append("&origin=").append(URLEncoder.encode(origin, StandardCharsets.UTF_8))
				.append("&destination=").append(URLEncoder.encode(destination, StandardCharsets.UTF_8));
		if (!waypoints.isEmpty()) {
			webBuilder.append("&waypoints=").append(URLEncoder.encode(waypoints, StandardCharsets.UTF_8));
		}
		webBuilder.append("&travelmode=").append(travelMode);
		String webUrl = webBuilder.toString();

		String daddrChain = sorted.subList(1, sorted.size()).stream()
				.map(cp -> URLEncoder.encode(formatGoogleMapsPlaceQuery(cp.getPlace()), StandardCharsets.UTF_8))
				.collect(Collectors.joining("+to:"));
		String deepUrl = "comgooglemaps://?saddr=%s&daddr=%s&directionsmode=%s".formatted(
				URLEncoder.encode(origin, StandardCharsets.UTF_8),
				daddrChain,
				travelMode);

		return new GoogleMapsLinkResponse(deepUrl, webUrl);
	}

	private static boolean isWithinSouthKorea(double latitude, double longitude) {
		return latitude >= 33.0 && latitude <= 38.7 && longitude >= 124.5 && longitude <= 132.0;
	}

	private static String formatGoogleMapsPlaceQuery(Place place) {
		String name = place.getName() != null ? place.getName().trim() : "";
		String address = place.getAddress() != null ? place.getAddress().trim() : "";
		if (!name.isEmpty() && !address.isEmpty()) {
			return address.contains(name) ? address : name + " " + address;
		}
		if (!name.isEmpty()) {
			return name;
		}
		if (!address.isEmpty()) {
			return address;
		}
		return "%s,%s".formatted(place.getLatitude(), place.getLongitude());
	}

	@Transactional
	public CourseDetailResponse updateCourse(Long userId, Long courseId, CourseUpsertRequest request) {
		CourseDetailResponse saved = applyCourseUpdate(userId, courseId, request);
		User editor = getRequiredUser(userId);
		broadcastCourseChange("SYNC_COURSE", courseId, editor, saved);
		return saved;
	}

	@Transactional
	public CourseDetailResponse updateCourseFromCollab(Long userId, Long courseId, CourseUpsertRequest request) {
		return applyCourseUpdate(userId, courseId, request);
	}

	private CourseDetailResponse applyCourseUpdate(Long userId, Long courseId, CourseUpsertRequest request) {
		User user = getRequiredUser(userId);
		Course course = courseRepository.findWithPlacesById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "수정할 코스를 찾을 수 없습니다."));

		if (!canModifyCourse(course, user)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 코스를 수정할 권한이 없습니다.");
		}

		PreparedStops prepared = prepareStops(request.places());
		Long nextCoupleId = course.getCoupleId();
		if (request.shareWithCouple() != null) {
			if (Boolean.TRUE.equals(request.shareWithCouple())) {
				if (course.getCoupleId() == null && user.getCoupleId() == null) {
					throw new BusinessException(ErrorCode.INVALID_INPUT, "커플 연결이 완료된 상태에서만 공유 코스로 설정할 수 있습니다.");
				}
				nextCoupleId = course.getCoupleId() != null ? course.getCoupleId() : user.getCoupleId();
			} else {
				if (course.getCoupleId() != null && !Objects.equals(course.getCreatorId(), user.getId())) {
					throw new BusinessException(ErrorCode.FORBIDDEN, "원작성자만 공유 코스를 개인 코스로 전환할 수 있습니다.");
				}
				nextCoupleId = null;
				course.updateCollaboration(false);
			}
		} else if (Boolean.TRUE.equals(course.getIsCollabOpen()) && nextCoupleId == null) {
			nextCoupleId = user.getCoupleId();
		}

		course.updateHeader(
				nextCoupleId,
				request.title().trim(),
				trimOrNull(request.description()),
				extractThemeLabels(request.themeTags()),
				request.timeSlot(),
				request.datePlanDate(),
				request.sourceType());
		if (nextCoupleId != null) {
			course.updateCollaboration(true);
		}

		course.getCoursePlaces().clear();
		courseRepository.flush();

		course.replacePlaces(
				prepared.coursePlaces(),
				prepared.totalEstimatedCost(),
				prepared.totalDurationMinutes());

		Course saved = courseRepository.saveAndFlush(course);
		if (saved.getCoupleId() != null) {
			petMissionService.syncTodayMissionsForCouple(saved.getCoupleId());
		}
		return CourseDetailResponse.from(saved);
	}

	@Transactional
	public CourseDetailResponse updateCollaboration(Long userId, Long courseId, boolean isCollabOpen) {
		User user = getRequiredUser(userId);
		Course course = courseRepository.findWithPlacesById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "코스를 찾을 수 없습니다."));

		if (!isOwnerOrPartner(course, user)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "공동 편집 설정을 변경할 권한이 없습니다.");
		}

		course.updateCollaboration(isCollabOpen);
		if (isCollabOpen && user.getCoupleId() != null) {
			course.linkCoupleIfAbsent(user.getCoupleId());
		}

		Course saved = courseRepository.saveAndFlush(course);
		CourseDetailResponse detail = CourseDetailResponse.from(saved);
		broadcastCourseChange("COLLAB_STATUS", courseId, user, detail);
		return detail;
	}

	@Transactional(readOnly = true)
	public byte[] exportCourseKml(Long userId, Long courseId) {
		User user = getRequiredUser(userId);
		Course course = courseRepository.findWithPlacesById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "코스를 찾을 수 없습니다."));

		if (!canViewCourse(course, user)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 코스의 KML 파일을 내보낼 권한이 없습니다.");
		}

		List<CoursePlace> sorted = course.getCoursePlaces().stream()
				.sorted(Comparator.comparingInt(CoursePlace::getVisitOrder))
				.toList();

		StringBuilder xml = new StringBuilder(2048);
		xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
		xml.append("<kml xmlns=\"http://www.opengis.net/kml/2.2\">\n");
		xml.append("  <Document>\n");
		xml.append("    <name>").append(escapeXml(course.getTitle())).append("</name>\n");

		String docDesc = (course.getDescription() != null && !course.getDescription().isBlank()
				? course.getDescription() + " | "
				: "")
				+ "총 예상 비용: " + String.format("%,d원", course.getTotalEstimatedCost())
				+ " · 총 소요 시간: " + course.getTotalDurationMinutes() + "분";
		xml.append("    <description>").append(escapeXml(docDesc)).append("</description>\n");

		xml.append("    <Style id=\"daytRouteStyle\">\n");
		xml.append("      <LineStyle>\n");
		xml.append("        <color>ff3f5de8</color>\n");
		xml.append("        <width>5</width>\n");
		xml.append("      </LineStyle>\n");
		xml.append("    </Style>\n");

		for (CoursePlace cp : sorted) {
			Place place = cp.getPlace();
			String placemarkName = cp.getVisitOrder() + ". " + place.getName();
			StringBuilder placeDesc = new StringBuilder()
					.append(place.getAddress())
					.append(" · 체류 ").append(cp.getStayMinutes()).append("분")
					.append(" · 2인 ").append(String.format("%,d원", cp.getEstimatedCost()));
			if (cp.getMemo() != null && !cp.getMemo().isBlank()) {
				placeDesc.append(" | 메모: ").append(cp.getMemo());
			}

			xml.append("    <Placemark>\n");
			xml.append("      <name>").append(escapeXml(placemarkName)).append("</name>\n");
			xml.append("      <description>").append(escapeXml(placeDesc.toString())).append("</description>\n");
			xml.append("      <Point>\n");
			xml.append("        <coordinates>")
					.append(place.getLongitude()).append(",")
					.append(place.getLatitude()).append(",0</coordinates>\n");
			xml.append("      </Point>\n");
			xml.append("    </Placemark>\n");
		}

		if (sorted.size() >= 2) {
			String coordLine = sorted.stream()
					.map(cp -> cp.getPlace().getLongitude() + "," + cp.getPlace().getLatitude() + ",0")
					.collect(Collectors.joining(" "));

			xml.append("    <Placemark>\n");
			xml.append("      <name>").append(escapeXml(course.getTitle() + " 이동 동선")).append("</name>\n");
			xml.append("      <styleUrl>#daytRouteStyle</styleUrl>\n");
			xml.append("      <LineString>\n");
			xml.append("        <tessellate>1</tessellate>\n");
			xml.append("        <coordinates>").append(coordLine).append("</coordinates>\n");
			xml.append("      </LineString>\n");
			xml.append("    </Placemark>\n");
		}

		xml.append("  </Document>\n");
		xml.append("</kml>\n");
		return xml.toString().getBytes(StandardCharsets.UTF_8);
	}

	@Transactional
	public void deleteCourse(Long userId, Long courseId) {
		User user = getRequiredUser(userId);
		Course course = courseRepository.findById(courseId)
				.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "삭제할 코스를 찾을 수 없습니다."));

		if (!isOwnerOrPartner(course, user)) {
			throw new BusinessException(ErrorCode.FORBIDDEN, "해당 코스를 삭제할 권한이 없습니다.");
		}
		courseRepository.delete(course);
	}

	private void broadcastCourseChange(
			String action,
			Long courseId,
			User editor,
			CourseDetailResponse detail) {
		SimpMessagingTemplate template = messagingTemplateProvider.getIfAvailable();
		if (template == null) {
			return;
		}
		CollabBroadcastEvent event = new CollabBroadcastEvent(
				action,
				courseId,
				editor.getId(),
				editor.getNickname(),
				null,
				detail,
				Instant.now());
		template.convertAndSend("/topic/courses/" + courseId, event);
	}

	private static String escapeXml(String input) {
		if (input == null) {
			return "";
		}
		return input
				.replace("&", "&amp;")
				.replace("<", "&lt;")
				.replace(">", "&gt;")
				.replace("\"", "&quot;")
				.replace("'", "&apos;");
	}

	private CourseRecommendationPreviewResponse buildBackendFallbackPreview(
			CourseRecommendRequest req,
			List<PlaceDetailResponse> candidates) {
		int desiredCount = (req.timeSlot() == DateTimeSlot.ALL_DAY)
				? (candidates.size() >= 5 ? 5 : 4)
				: (req.timeSlot() == DateTimeSlot.HALF_DAY ? 3 : (candidates.size() >= 3 ? 3 : 2));
		int targetCount = Math.min(desiredCount, candidates.size());

		int maxCafeCount = (req.timeSlot() == DateTimeSlot.ALL_DAY) ? 2 : 1;
		int maxRestaurantCount = (req.timeSlot() == DateTimeSlot.ALL_DAY) ? 2 : 1;

		List<PlaceDetailResponse> chosen = new ArrayList<>();
		Set<Long> usedIds = new HashSet<>();
		Set<String> usedActivityBuckets = new HashSet<>();
		int cafeCount = 0;
		int restaurantCount = 0;

		Set<DateTheme> themeSet = (req.themeTags() == null) ? Set.of() : Set.copyOf(req.themeTags());
		boolean hasAnywhere = themeSet.isEmpty() || themeSet.contains(DateTheme.ANYWHERE);
		boolean singlePrimaryTheme = isSinglePrimaryTheme(themeSet);

		List<java.util.function.Predicate<PlaceDetailResponse>> themeMatchers = new ArrayList<>();
		if (hasAnywhere || themeSet.contains(DateTheme.FOOD_TOUR)) {
			themeMatchers.add(c -> !isFestivalPlace(c) && c.categoryGroup() == PlaceCategoryGroup.RESTAURANT);
		}
		if (themeSet.contains(DateTheme.FESTIVAL)) {
			themeMatchers.add(CourseService::isFestivalPlace);
		}
		if (hasAnywhere || themeSet.contains(DateTheme.EXHIBITION)) {
			themeMatchers.add(c -> !isFestivalPlace(c) && c.categoryGroup() == PlaceCategoryGroup.EXHIBITION);
		}
		if (hasAnywhere || themeSet.contains(DateTheme.ACTIVITY)) {
			themeMatchers.add(c -> !isFestivalPlace(c) && c.categoryGroup() == PlaceCategoryGroup.ACTIVITY);
		}
		if (hasAnywhere || themeSet.contains(DateTheme.WALK_OUTDOOR)) {
			themeMatchers.add(c -> !isFestivalPlace(c) && c.categoryGroup() == PlaceCategoryGroup.PARK);
		}
		if (hasAnywhere || themeSet.contains(DateTheme.CAFE)) {
			themeMatchers.add(c -> !isFestivalPlace(c) && c.categoryGroup() == PlaceCategoryGroup.CAFE);
		}

		// 1. 주 테마별 최소 1곳씩 우선 배치 (단, 단일 비-카페/식당 테마는 다른 세부유형 2곳까지 우선 고려 가능)
		int primaryTargetPass = singlePrimaryTheme && (themeSet.contains(DateTheme.ACTIVITY)
				|| themeSet.contains(DateTheme.EXHIBITION)
				|| themeSet.contains(DateTheme.WALK_OUTDOOR)) ? 2 : 1;

		for (int pass = 0; pass < primaryTargetPass; pass++) {
			for (var matcher : themeMatchers) {
				if (chosen.size() >= targetCount) {
					break;
				}
				for (PlaceDetailResponse candidate : candidates) {
					if (usedIds.contains(candidate.id()) || !matcher.test(candidate)) {
						continue;
					}
					if (!matchesFoodPreference(req, candidate)) {
						continue;
					}
					if (candidate.categoryGroup() == PlaceCategoryGroup.CAFE && cafeCount >= maxCafeCount) {
						continue;
					}
					if (candidate.categoryGroup() == PlaceCategoryGroup.RESTAURANT && restaurantCount >= maxRestaurantCount) {
						continue;
					}
					if (candidate.categoryGroup() == PlaceCategoryGroup.ACTIVITY
							&& !usedActivityBuckets.add(classifyActivityBucket(candidate))) {
						continue;
					}
					chosen.add(candidate);
					usedIds.add(candidate.id());
					if (candidate.categoryGroup() == PlaceCategoryGroup.CAFE) {
						cafeCount++;
					} else if (candidate.categoryGroup() == PlaceCategoryGroup.RESTAURANT) {
						restaurantCount++;
					}
					break;
				}
			}
		}

		// 2. 남은 슬롯 채우기 (단일 테마일 때는 카페/식당/산책 등 보조 동선 포함, 다중 테마는 선택 테마 내 다양성 유지)
		List<PlaceDetailResponse> remainingPool = new ArrayList<>();
		for (PlaceDetailResponse candidate : candidates) {
			if (!usedIds.contains(candidate.id()) && matchesAllowedCandidatePool(candidate, themeSet)) {
				remainingPool.add(candidate);
			}
		}

		// ALL_DAY라도 1차 패스에서는 카페 1곳을 우선 유지하고, 자리가 남을 때만 2번째 카페 허용
		int[] cafeAllowancePasses = (maxCafeCount > 1) ? new int[] { 1, maxCafeCount } : new int[] { maxCafeCount };
		for (int passCafeCap : cafeAllowancePasses) {
			for (PlaceDetailResponse candidate : remainingPool) {
				if (chosen.size() >= targetCount) {
					break;
				}
				if (usedIds.contains(candidate.id()) || !matchesFoodPreference(req, candidate)) {
					continue;
				}
				if (candidate.categoryGroup() == PlaceCategoryGroup.CAFE && cafeCount >= passCafeCap) {
					continue;
				}
				if (candidate.categoryGroup() == PlaceCategoryGroup.RESTAURANT && restaurantCount >= maxRestaurantCount) {
					continue;
				}
				if (candidate.categoryGroup() == PlaceCategoryGroup.ACTIVITY
						&& usedActivityBuckets.contains(classifyActivityBucket(candidate))) {
					continue;
				}
				chosen.add(candidate);
				usedIds.add(candidate.id());
				if (candidate.categoryGroup() == PlaceCategoryGroup.CAFE) {
					cafeCount++;
				} else if (candidate.categoryGroup() == PlaceCategoryGroup.RESTAURANT) {
					restaurantCount++;
				} else if (candidate.categoryGroup() == PlaceCategoryGroup.ACTIVITY) {
					usedActivityBuckets.add(classifyActivityBucket(candidate));
				}
			}
		}

		// 3. Nearest-neighbor 동선 정렬
		if (chosen.size() > 2) {
			List<PlaceDetailResponse> ordered = new ArrayList<>(chosen.size());
			List<PlaceDetailResponse> rest = new ArrayList<>(chosen);
			ordered.add(rest.removeFirst());
			while (!rest.isEmpty()) {
				PlaceDetailResponse last = ordered.getLast();
				PlaceDetailResponse nearest = rest.stream()
						.min(Comparator.comparingInt(nxt -> estimateWalkingMinutesFromCoords(
								last.latitude(), last.longitude(), nxt.latitude(), nxt.longitude())))
						.orElse(rest.getFirst());
				ordered.add(nearest);
				rest.remove(nearest);
			}
			chosen = ordered;
		}

		List<CoursePlaceDetailItem> items = new ArrayList<>(chosen.size());
		List<LatLngPoint> polyline = new ArrayList<>(chosen.size());
		int totalCost = 0;
		int totalMinutes = 0;

		int targetTwoPersonBudget = (req.budgetPerPerson() != null && req.budgetPerPerson() > 0)
				? req.budgetPerPerson() * 2
				: 0;

		for (int i = 0; i < chosen.size(); i++) {
			PlaceDetailResponse p = chosen.get(i);
			boolean isLast = (i == chosen.size() - 1);
			int cost;
			if (p.avgPricePerPerson() != null && p.avgPricePerPerson() > 0) {
				cost = Math.max(0, p.avgPricePerPerson() * 2);
			} else if (targetTwoPersonBudget > 0) {
				// 예산 설정 시 현실적인 메뉴/세트/디저트 지출 수준을 반영하여 총 예산에 부합하도록 산출
				if (p.categoryGroup() == PlaceCategoryGroup.RESTAURANT) {
					cost = Math.max(30000, (int) Math.round(targetTwoPersonBudget * 0.55 / 1000) * 1000);
				} else if (p.categoryGroup() == PlaceCategoryGroup.CAFE) {
					cost = Math.max(16000, (int) Math.round(targetTwoPersonBudget * 0.22 / 1000) * 1000);
				} else if (p.categoryGroup() == PlaceCategoryGroup.PARK) {
					cost = 0;
				} else {
					cost = Math.max(20000, (int) Math.round(targetTwoPersonBudget * 0.23 / 1000) * 1000);
				}
			} else {
				cost = (p.categoryGroup() == PlaceCategoryGroup.CAFE ? 18000
						: (p.categoryGroup() == PlaceCategoryGroup.PARK ? 0 : 32000));
			}
			int stay;
			if (req.timeSlot() == DateTimeSlot.ALL_DAY) {
				stay = (p.categoryGroup() == PlaceCategoryGroup.RESTAURANT) ? 90
						: (p.categoryGroup() == PlaceCategoryGroup.CAFE ? 75 : 105);
			} else if (req.timeSlot() == DateTimeSlot.EVENING) {
				stay = (p.categoryGroup() == PlaceCategoryGroup.RESTAURANT) ? 80 : 70;
			} else {
				stay = (p.categoryGroup() == PlaceCategoryGroup.RESTAURANT) ? 70
						: (p.categoryGroup() == PlaceCategoryGroup.CAFE ? 60 : 85);
			}
			int travel = isLast ? 0
					: estimateWalkingMinutesFromCoords(
							p.latitude(),
							p.longitude(),
							chosen.get(i + 1).latitude(),
							chosen.get(i + 1).longitude());

			totalCost += cost;
			totalMinutes += stay + travel;

			String memo = (p.aiSummary() != null && !p.aiSummary().isBlank())
					? p.aiSummary()
					: (p.name() + " 시그니처 포인트 즐기기");

			items.add(new CoursePlaceDetailItem(i + 1, cost, stay, travel, memo, p));
			polyline.add(new LatLngPoint(p.latitude(), p.longitude()));
		}

		int minTarget = (req.timeSlot() == DateTimeSlot.ALL_DAY) ? 360
				: (req.timeSlot() == DateTimeSlot.HALF_DAY ? 180 : 120);
		if (totalMinutes < minTarget && !items.isEmpty()) {
			int deficit = minTarget - totalMinutes;
			int addPerStop = (int) Math.ceil((double) deficit / items.size());
			totalMinutes = 0;
			List<CoursePlaceDetailItem> adjustedItems = new ArrayList<>(items.size());
			for (CoursePlaceDetailItem it : items) {
				int adjustedStay = it.stayMinutes() + addPerStop;
				adjustedItems.add(new CoursePlaceDetailItem(
						it.visitOrder(),
						it.estimatedCost(),
						adjustedStay,
						it.travelMinutesToNext(),
						it.memo(),
						it.place()));
				totalMinutes += adjustedStay + it.travelMinutesToNext();
			}
			items = adjustedItems;
		}

		String themeLabel = req.themeTags().isEmpty() ? "맞춤 감성" : req.themeTags().getFirst().getLabel();
		String title = "%s %s 추천 데이트 코스".formatted(req.regionKeyword().trim(), themeLabel);
		String reason = "'%s' 주변 실존 스팟 중 예산(1인 %,d원)과 테마(%s)에 맞춰 도보 동선이 가장 자연스러운 %d곳을 조합했습니다."
				.formatted(req.regionKeyword().trim(), req.budgetPerPerson(), themeLabel, items.size());

		return new CourseRecommendationPreviewResponse(
				title,
				reason,
				totalCost,
				totalMinutes,
				items,
				polyline);
	}

	private static final List<String> LOW_COST_TAKEOUT_FRANCHISE_KEYWORDS = List.of(
			"메가커피", "메가mgc", "컴포즈", "빽다방", "더벤티", "매머드",
			"바나프레소", "하삼동", "우지커피", "텐퍼센트", "백억커피", "카페인중독",
			"만랩커피", "감성커피", "테이크아웃커피"
	);

	private static final List<String> MAINSTREAM_CAFE_FRANCHISE_KEYWORDS = List.of(
			"스타벅스", "투썸플레이스", "투썸", "이디야", "할리스", "엔제리너스",
			"파스쿠찌", "탐앤탐스", "카페베네", "공차", "커피빈", "폴바셋",
			"드롭탑", "달콤커피", "셀렉토커피"
	);

	public static int cafeFranchisePenaltyTier(PlaceDetailResponse p) {
		if (p == null || p.categoryGroup() != PlaceCategoryGroup.CAFE) {
			return 0;
		}
		String normalized = ((p.name() != null ? p.name() : "") + " " + (p.subCategory() != null ? p.subCategory() : ""))
				.toLowerCase(Locale.ROOT)
				.replaceAll("\\s+", "");
		for (String kw : LOW_COST_TAKEOUT_FRANCHISE_KEYWORDS) {
			if (normalized.contains(kw)) {
				return 2;
			}
		}
		for (String kw : MAINSTREAM_CAFE_FRANCHISE_KEYWORDS) {
			if (normalized.contains(kw)) {
				return 1;
			}
		}
		return 0;
	}

	public static String classifyActivityBucket(PlaceDetailResponse p) {
		if (p == null) {
			return "OTHER";
		}
		String combined = ((p.name() != null ? p.name() : "") + " " + (p.subCategory() != null ? p.subCategory() : ""))
				.toLowerCase(Locale.ROOT)
				.replaceAll("\\s+", "");
		if (combined.contains("볼링")) return "BOWLING";
		if (combined.contains("방탈출")) return "ESCAPE";
		if (combined.contains("보드게임")) return "BOARD_GAME";
		if (combined.contains("클라이밍") || combined.contains("볼더링")) return "CLIMBING";
		if (combined.contains("사진관") || combined.contains("포토") || combined.contains("네컷") || combined.contains("스튜디오")) {
			return "PHOTO";
		}
		if (combined.contains("오락") || combined.contains("스크린") || combined.contains("다트")
				|| combined.contains("당구") || combined.contains("포켓볼") || combined.contains("사격")
				|| combined.contains("vr")) {
			return "ARCADE";
		}
		if (combined.contains("공방") || combined.contains("원데이") || combined.contains("클래스")
				|| combined.contains("도예") || combined.contains("향수") || combined.contains("조향")
				|| combined.contains("가죽") || combined.contains("목공") || combined.contains("비누")
				|| combined.contains("베이킹") || combined.contains("플라워") || combined.contains("터프팅")
				|| combined.contains("반지") || combined.contains("공예")) {
			return "WORKSHOP";
		}
		return "OTHER_" + p.id();
	}

	private static boolean matchesFoodPreference(CourseRecommendRequest req, PlaceDetailResponse candidate) {
		if (req.foodCategories() == null || req.foodCategories().isEmpty()) {
			return true;
		}
		if (candidate.categoryGroup() != PlaceCategoryGroup.RESTAURANT) {
			return true;
		}
		return candidate.foodCategory() != null && req.foodCategories().contains(candidate.foodCategory());
	}

	private List<PlaceDetailResponse> prioritizeVerifiedCandidatesByNaverQuality(List<PlaceDetailResponse> candidates) {
		if (candidates.size() <= 1) {
			return candidates;
		}
		List<Long> ids = candidates.stream().map(PlaceDetailResponse::id).toList();
		Map<Long, Double> scoreById = placeRepository.findAllById(ids).stream()
				.filter(p -> p.getNaverQualityScore() != null || p.isNaverCommentTop())
				.collect(Collectors.toMap(
						Place::getId,
						p -> p.getNaverQualityScore() != null ? p.getNaverQualityScore() : 55.0,
						(a, b) -> a
				));

		// Group per category so top-scored verified spots lead, indie cafes outrank chains, and activity types interleave
		Map<PlaceCategoryGroup, List<PlaceDetailResponse>> byGroup = candidates.stream()
				.collect(Collectors.groupingBy(PlaceDetailResponse::categoryGroup, LinkedHashMap::new, Collectors.toList()));

		List<PlaceDetailResponse> prioritized = new ArrayList<>(candidates.size());
		for (Map.Entry<PlaceCategoryGroup, List<PlaceDetailResponse>> entry : byGroup.entrySet()) {
			PlaceCategoryGroup group = entry.getKey();
			List<PlaceDetailResponse> groupItems = entry.getValue();

			if (group == PlaceCategoryGroup.CAFE) {
				List<PlaceDetailResponse> indieCafes = new ArrayList<>();
				List<PlaceDetailResponse> mainstreamChains = new ArrayList<>();
				List<PlaceDetailResponse> lowCostChains = new ArrayList<>();
				for (PlaceDetailResponse cafe : groupItems) {
					int tier = cafeFranchisePenaltyTier(cafe);
					if (tier == 2) {
						lowCostChains.add(cafe);
					} else if (tier == 1) {
						mainstreamChains.add(cafe);
					} else {
						indieCafes.add(cafe);
					}
				}
				Comparator<PlaceDetailResponse> scoreDesc = Comparator.comparingDouble(
						(PlaceDetailResponse p) -> scoreById.getOrDefault(p.id(), 25.0)
				).reversed();
				indieCafes.sort(scoreDesc);
				mainstreamChains.sort(scoreDesc);
				lowCostChains.sort(scoreDesc);

				addWithTopShuffle(prioritized, indieCafes);
				prioritized.addAll(mainstreamChains);
				prioritized.addAll(lowCostChains);
				continue;
			}

			if (group == PlaceCategoryGroup.ACTIVITY) {
				Map<String, List<PlaceDetailResponse>> byBucket = new LinkedHashMap<>();
				for (PlaceDetailResponse act : groupItems) {
					byBucket.computeIfAbsent(classifyActivityBucket(act), k -> new ArrayList<>()).add(act);
				}
				Comparator<PlaceDetailResponse> scoreDesc = Comparator.comparingDouble(
						(PlaceDetailResponse p) -> scoreById.getOrDefault(p.id(), 25.0)
				).reversed();
				List<List<PlaceDetailResponse>> bucketLists = new ArrayList<>(byBucket.values());
				for (List<PlaceDetailResponse> bucket : bucketLists) {
					bucket.sort(scoreDesc);
					if (bucket.size() > 1) {
						int topN = Math.min(bucket.size(), 3);
						List<PlaceDetailResponse> topSlice = new ArrayList<>(bucket.subList(0, topN));
						Collections.shuffle(topSlice);
						for (int i = 0; i < topN; i++) {
							bucket.set(i, topSlice.get(i));
						}
					}
				}
				Collections.shuffle(bucketLists);
				int idx = 0;
				while (true) {
					boolean added = false;
					for (List<PlaceDetailResponse> bucket : bucketLists) {
						if (idx < bucket.size()) {
							prioritized.add(bucket.get(idx));
							added = true;
						}
					}
					if (!added) {
						break;
					}
					idx++;
				}
				continue;
			}

			List<PlaceDetailResponse> sorted = new ArrayList<>(groupItems);
			sorted.sort(Comparator.comparingDouble(
					(PlaceDetailResponse p) -> scoreById.getOrDefault(p.id(), 25.0)
			).reversed());
			addWithTopShuffle(prioritized, sorted);
		}
		return prioritized;
	}

	private static void addWithTopShuffle(List<PlaceDetailResponse> target, List<PlaceDetailResponse> sorted) {
		if (sorted.isEmpty()) {
			return;
		}
		int topPoolSize = Math.min(sorted.size(), Math.max(4, (int) Math.ceil(sorted.size() * 0.5)));
		List<PlaceDetailResponse> topPool = new ArrayList<>(sorted.subList(0, topPoolSize));
		Collections.shuffle(topPool);
		target.addAll(topPool);
		if (topPoolSize < sorted.size()) {
			target.addAll(sorted.subList(topPoolSize, sorted.size()));
		}
	}

	private static boolean isSinglePrimaryTheme(Set<DateTheme> themes) {
		return themes != null
				&& themes.size() == 1
				&& !themes.contains(DateTheme.ANYWHERE)
				&& !themes.contains(DateTheme.FESTIVAL);
	}

	private static boolean matchesAllowedCandidatePool(PlaceDetailResponse p, Set<DateTheme> themes) {
		if (matchesRequestedThemes(p, themes)) {
			return true;
		}
		if (p == null || isFestivalPlace(p) || !isSinglePrimaryTheme(themes)) {
			return false;
		}
		if (p.categoryGroup() == PlaceCategoryGroup.CAFE || p.categoryGroup() == PlaceCategoryGroup.RESTAURANT) {
			return true;
		}
		return (themes.contains(DateTheme.CAFE) || themes.contains(DateTheme.FOOD_TOUR))
				&& p.categoryGroup() == PlaceCategoryGroup.PARK;
	}

	private static boolean isFestivalPlace(PlaceDetailResponse p) {
		if (p == null) {
			return false;
		}
		return p.eventStartDate() != null
				|| p.eventEndDate() != null
				|| "축제·행사".equals(p.subCategory());
	}

	private static boolean matchesRequestedThemes(PlaceDetailResponse p, Set<DateTheme> themes) {
		if (p == null) {
			return false;
		}
		if (isFestivalPlace(p)) {
			return themes.contains(DateTheme.FESTIVAL);
		}
		if (themes.isEmpty() || themes.contains(DateTheme.ANYWHERE)) {
			return true;
		}
		return switch (p.categoryGroup()) {
			case RESTAURANT -> themes.contains(DateTheme.FOOD_TOUR);
			case CAFE -> themes.contains(DateTheme.CAFE);
			case EXHIBITION -> themes.contains(DateTheme.EXHIBITION);
			case ACTIVITY -> themes.contains(DateTheme.ACTIVITY);
			case PARK -> themes.contains(DateTheme.WALK_OUTDOOR);
			case ETC -> false;
		};
	}

	private static List<PlaceCategoryGroup> allowedGroupsForThemes(Set<DateTheme> themes) {
		if (themes.isEmpty() || themes.contains(DateTheme.ANYWHERE)) {
			return List.of(
					PlaceCategoryGroup.RESTAURANT,
					PlaceCategoryGroup.CAFE,
					PlaceCategoryGroup.EXHIBITION,
					PlaceCategoryGroup.ACTIVITY,
					PlaceCategoryGroup.PARK);
		}
		List<PlaceCategoryGroup> groups = new ArrayList<>();
		if (themes.contains(DateTheme.FOOD_TOUR)) {
			groups.add(PlaceCategoryGroup.RESTAURANT);
		}
		if (themes.contains(DateTheme.CAFE)) {
			groups.add(PlaceCategoryGroup.CAFE);
		}
		if (themes.contains(DateTheme.EXHIBITION)) {
			groups.add(PlaceCategoryGroup.EXHIBITION);
		}
		if (themes.contains(DateTheme.ACTIVITY)) {
			groups.add(PlaceCategoryGroup.ACTIVITY);
		}
		if (themes.contains(DateTheme.WALK_OUTDOOR)) {
			groups.add(PlaceCategoryGroup.PARK);
		}
		if (isSinglePrimaryTheme(themes)) {
			if (!groups.contains(PlaceCategoryGroup.CAFE)) {
				groups.add(PlaceCategoryGroup.CAFE);
			}
			if (!groups.contains(PlaceCategoryGroup.RESTAURANT)) {
				groups.add(PlaceCategoryGroup.RESTAURANT);
			}
		}
		return groups;
	}

	private static boolean isIndoorMoodRequested(List<String> moodKeywords) {
		if (moodKeywords == null || moodKeywords.isEmpty()) {
			return false;
		}
		for (String kw : moodKeywords) {
			if (kw != null && (kw.contains("비") || kw.contains("실내") || kw.contains("우천") || kw.contains("눈"))) {
				return true;
			}
		}
		return false;
	}

	private User getRequiredUser(Long userId) {
		return userRepository.findById(userId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
	}

	private static boolean isOwnerOrPartner(Course course, User user) {
		if (Objects.equals(course.getCreatorId(), user.getId())) {
			return true;
		}
		return course.getCoupleId() != null && Objects.equals(course.getCoupleId(), user.getCoupleId());
	}

	private boolean canViewCourse(Course course, User user) {
		if (isOwnerOrPartner(course, user)) {
			return true;
		}
		if (Boolean.TRUE.equals(course.getIsCollabOpen())) {
			return true;
		}
		return user.getCoupleId() != null
				&& diaryRepository.existsByCoupleIdAndVisibilityAndCourseId(
						user.getCoupleId(),
						DiaryVisibility.SHARED,
						course.getId());
	}

	private static boolean canModifyCourse(Course course, User user) {
		if (isOwnerOrPartner(course, user)) {
			return true;
		}
		return Boolean.TRUE.equals(course.getIsCollabOpen());
	}

	private PreparedStops prepareStops(List<CoursePlaceRequestItem> rawItems) {
		List<CoursePlaceRequestItem> sortedItems = rawItems.stream()
				.sorted(Comparator.comparingInt(CoursePlaceRequestItem::visitOrder))
				.toList();

		Set<Long> placeIds = sortedItems.stream()
				.map(CoursePlaceRequestItem::placeId)
				.collect(Collectors.toSet());

		Map<Long, Place> placeMap = placeRepository.findAllById(placeIds).stream()
				.collect(Collectors.toMap(Place::getId, Function.identity()));

		for (CoursePlaceRequestItem item : sortedItems) {
			if (!placeMap.containsKey(item.placeId())) {
				throw new BusinessException(
						ErrorCode.NOT_FOUND,
						"존재하지 않는 장소 ID가 포함되어 있습니다: " + item.placeId());
			}
		}

		List<CoursePlace> builtPlaces = new ArrayList<>(sortedItems.size());
		int totalCost = 0;
		int totalMinutes = 0;

		for (int i = 0; i < sortedItems.size(); i++) {
			CoursePlaceRequestItem reqItem = sortedItems.get(i);
			Place currentPlace = placeMap.get(reqItem.placeId());
			boolean isLast = (i == sortedItems.size() - 1);

			int cost = Math.max(0, reqItem.estimatedCost());
			int stay = Math.max(0, reqItem.stayMinutes());
			int travel = 0;

			if (!isLast) {
				Place nextPlace = placeMap.get(sortedItems.get(i + 1).placeId());
				if (reqItem.travelMinutesToNext() != null && reqItem.travelMinutesToNext() > 0) {
					travel = reqItem.travelMinutesToNext();
				} else {
					travel = estimateWalkingMinutes(currentPlace, nextPlace);
				}
			}

			totalCost += cost;
			totalMinutes += stay + travel;

			builtPlaces.add(CoursePlace.builder()
					.place(currentPlace)
					.visitOrder(i + 1)
					.estimatedCost(cost)
					.stayMinutes(stay)
					.travelMinutesToNext(travel)
					.memo(trimOrNull(reqItem.memo()))
					.build());
		}

		return new PreparedStops(builtPlaces, totalCost, totalMinutes);
	}

	private static int estimateWalkingMinutes(Place from, Place to) {
		if (Objects.equals(from.getId(), to.getId())) {
			return 0;
		}
		return estimateWalkingMinutesFromCoords(
				from.getLatitude(),
				from.getLongitude(),
				to.getLatitude(),
				to.getLongitude());
	}

	private static int estimateWalkingMinutesFromCoords(double lat1Deg, double lon1Deg, double lat2Deg,
			double lon2Deg) {
		double dLat = Math.toRadians(lat2Deg - lat1Deg);
		double dLon = Math.toRadians(lon2Deg - lon1Deg);
		double lat1 = Math.toRadians(lat1Deg);
		double lat2 = Math.toRadians(lat2Deg);

		double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
				+ Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
		double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
		double straightMeters = EARTH_RADIUS_METERS * c;
		if (straightMeters < 15.0) {
			return 1;
		}
		return (int) Math.max(1L, Math.round((straightMeters * URBAN_DETOUR_FACTOR) / WALKING_METERS_PER_MINUTE));
	}

	private static List<String> extractThemeLabels(List<DateTheme> themes) {
		if (themes == null) {
			return List.of();
		}
		return themes.stream()
				.filter(Objects::nonNull)
				.map(DateTheme::getLabel)
				.distinct()
				.toList();
	}

	private static String generateShareToken() {
		return UUID.randomUUID().toString().replace("-", "");
	}

	private static String trimOrNull(String value) {
		if (value == null) {
			return null;
		}
		String trimmed = value.trim();
		return trimmed.isEmpty() ? null : trimmed;
	}

	private record PreparedStops(
			List<CoursePlace> coursePlaces,
			int totalEstimatedCost,
			int totalDurationMinutes) {
	}
}
