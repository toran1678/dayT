package com.dayt.domain.couple;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

import com.dayt.domain.couple.entity.Couple;
import com.dayt.domain.couple.repository.CoupleRepository;
import com.dayt.domain.couple.service.CoupleService;
import com.dayt.domain.diary.repository.DiaryRepository;
import com.dayt.domain.pet.cache.MeetProximityRedisStore;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
		"dayt.kakao-local.enabled=false",
		"dayt.ai-service.enabled=false",
		"dayt.google-places.enabled=false",
		"dayt.oauth.dev-mock-enabled=true"
})
@Transactional
class CouplePetDiaryIntegrationTest {

	@Autowired
	private WebApplicationContext webApplicationContext;

	@Autowired
	private CoupleService coupleService;

	@Autowired
	private CoupleRepository coupleRepository;

	@Autowired
	private DiaryRepository diaryRepository;

	@Autowired
	private MeetProximityRedisStore meetProximityRedisStore;

	private final ObjectMapper objectMapper = new ObjectMapper();
	private MockMvc mockMvc;

	@BeforeEach
	void setUp() {
		this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
				.apply(springSecurity())
				.build();
	}

	@Test
	@DisplayName("[F-14] 커플 초대·연결 → 커플 펫 조회·만남 인증(중복 409)·일일 미션 완료 → 데이트 일기장 공유 CRUD E2E")
	void fullCouplePetMissionAndDiaryFlow() throws Exception {
		AuthSession partnerA = loginDevUser("dev:couple_partner_a");
		AuthSession partnerB = loginDevUser("dev:couple_partner_b");
		AuthSession outsider = loginDevUser("dev:couple_outsider");
		String partnerAToken = partnerA.accessToken();
		String partnerBToken = partnerB.accessToken();
		String outsiderToken = outsider.accessToken();

		// 1. 연결 전 펫 조회 시 404 반환 검증
		mockMvc.perform(get("/api/v1/pets/me")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isNotFound());

		// 2. 파트너 A 초대 코드 발급 (POST /api/v1/couples/invite)
		MvcResult inviteRes = mockMvc.perform(post("/api/v1/couples/invite")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("PENDING"))
				.andExpect(jsonPath("$.inviteCode").isNotEmpty())
				.andReturn();

		JsonNode inviteJson = objectMapper.readTree(
				inviteRes.getResponse().getContentAsString(StandardCharsets.UTF_8)
		);
		long coupleId = inviteJson.get("coupleId").asLong();
		String inviteCode = inviteJson.get("inviteCode").asText();
		assertThat(inviteCode).hasSize(6);

		// 본인 코드로 연결 시도 시 400 방지 검증
		mockMvc.perform(post("/api/v1/couples/connect")
						.header("Authorization", "Bearer " + partnerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"inviteCode\":\"" + inviteCode + "\"}"))
				.andExpect(status().isBadRequest());

		// 3. 파트너 B가 초대 코드로 커플 연결 확정 (POST /api/v1/couples/connect)
		String connectBody = """
				{
				  "inviteCode": "%s",
				  "startedDate": "2025-05-10"
				}
				""".formatted(inviteCode);

		mockMvc.perform(post("/api/v1/couples/connect")
						.header("Authorization", "Bearer " + partnerBToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(connectBody))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(coupleId))
				.andExpect(jsonPath("$.status").value("CONNECTED"))
				.andExpect(jsonPath("$.startedDate").value("2025-05-10"))
				.andExpect(jsonPath("$.partnerNickname").value(partnerA.nickname()));

		// 내 프로필에 coupleId가 즉시 반영되었는지 검증
		mockMvc.perform(get("/api/v1/users/me")
						.header("Authorization", "Bearer " + partnerBToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.coupleId").value(coupleId));

		// 4. 커플 펫 상태 조회 & 1분 근접 거리 인증 기반 오늘의 만남 인증 (GET /pets/me, POST /pets/meet-ping, POST /pets/check-in)
		LocalDate todaySeoul = LocalDate.now(ZoneId.of("Asia/Seoul"));
		meetProximityRedisStore.clearCoupleProximityData(coupleId, partnerA.userId(), partnerB.userId(), todaySeoul);

		MvcResult petBeforeRes = mockMvc.perform(get("/api/v1/pets/me")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.coupleId").value(coupleId))
				.andExpect(jsonPath("$.level").value(1))
				.andReturn();
		int expBeforeCheckIn = objectMapper.readTree(
				petBeforeRes.getResponse().getContentAsString(StandardCharsets.UTF_8)
		).get("exp").asInt();

		// 1분 근접 인증 없이 check-in 시도 시 400 차단 검증
		mockMvc.perform(post("/api/v1/pets/check-in")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isBadRequest());

		// 300m 초과 거리(서울역 vs 강남역)에서는 withinRange=false 및 인증 미달
		mockMvc.perform(post("/api/v1/pets/meet-ping")
						.header("Authorization", "Bearer " + partnerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"latitude\": 37.5547, \"longitude\": 126.9707}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.callerPingActive").value(true));

		mockMvc.perform(post("/api/v1/pets/meet-ping")
						.header("Authorization", "Bearer " + partnerBToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"latitude\": 37.4979, \"longitude\": 127.0276}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.withinRange").value(false))
				.andExpect(jsonPath("$.isProximityVerified").value(false));

		// 300m 이내에서 두 사람 모두 핑 -> 즉시 withinRange=true & isProximityVerified=true -> 만남 인증 성공(+20 XP)
		mockMvc.perform(post("/api/v1/pets/meet-ping")
						.header("Authorization", "Bearer " + partnerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"latitude\": 37.5445, \"longitude\": 127.0560}"))
				.andExpect(status().isOk());

		mockMvc.perform(post("/api/v1/pets/meet-ping")
						.header("Authorization", "Bearer " + partnerBToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"latitude\": 37.5447, \"longitude\": 127.0562}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.withinRange").value(true))
				.andExpect(jsonPath("$.isProximityVerified").value(true));

		MvcResult petAfterPingRes = mockMvc.perform(get("/api/v1/pets/me")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isOk())
				.andReturn();
		int expAfterPing = objectMapper.readTree(
				petAfterPingRes.getResponse().getContentAsString(StandardCharsets.UTF_8)
		).get("exp").asInt();

		mockMvc.perform(post("/api/v1/pets/check-in")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.totalMeetDays").value(1))
				.andExpect(jsonPath("$.exp").value(expAfterPing + 20));

		// 같은 날 파트너 B가 중복 만남 인증 시 409 CONFLICT 검증
		mockMvc.perform(post("/api/v1/pets/check-in")
						.header("Authorization", "Bearer " + partnerBToken))
				.andExpect(status().isConflict());

		// 5. 오늘의 성장 미션 조회: 조건 충족된 미션은 자동 완료 및 경험치 적립, 미충족 미션은 400 차단
		MvcResult missionsRes = mockMvc.perform(get("/api/v1/missions/today")
						.header("Authorization", "Bearer " + partnerBToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(3))
				.andReturn();

		JsonNode missionsJson = objectMapper.readTree(
				missionsRes.getResponse().getContentAsString(StandardCharsets.UTF_8)
		);
		Long autoCompletedMissionId = null;
		int autoCompletedRewardExp = 0;
		Long uneligibleMissionId = null;
		for (JsonNode m : missionsJson) {
			if (m.get("isCompleted").asBoolean() && autoCompletedMissionId == null) {
				autoCompletedMissionId = m.get("missionLogId").asLong();
				autoCompletedRewardExp = m.get("rewardExp").asInt();
			} else if (!m.get("isEligible").asBoolean() && uneligibleMissionId == null) {
				uneligibleMissionId = m.get("missionLogId").asLong();
			}
		}
		assertThat(autoCompletedMissionId).isNotNull();
		assertThat(uneligibleMissionId).isNotNull();

		// 미충족 미션 클릭 시 400 차단 검증
		mockMvc.perform(post("/api/v1/missions/{missionLogId}/complete", uneligibleMissionId)
						.header("Authorization", "Bearer " + partnerBToken))
				.andExpect(status().isBadRequest());

		// 이미 자동 완료된 미션 재호출 시 멱등(200) 및 중복 경험치 미적립 검증
		mockMvc.perform(post("/api/v1/missions/{missionLogId}/complete", autoCompletedMissionId)
						.header("Authorization", "Bearer " + partnerBToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.isCompleted").value(true))
				.andExpect(jsonPath("$.completedAt").isNotEmpty());

		mockMvc.perform(get("/api/v1/pets/me")
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.exp").value(expBeforeCheckIn + 20 + autoCompletedRewardExp));

		meetProximityRedisStore.clearCoupleProximityData(coupleId, partnerA.userId(), partnerB.userId(), todaySeoul);

		// 6. 데이트 일기 작성(파트너 A) → 파트너 B 공유 조회·수정 → 외부인 차단(403) → 삭제(204)
		String createDiaryBody = """
				{
				  "dateAt": "2026-11-07",
				  "title": "성수동 전시 보고 노을 보며 커피 마신 날",
				  "content": "동선도 여유롭고 로스터리 필터 커피 향이 정말 좋았던 오후!",
				  "courseId": null,
				  "imageUrls": [
				    "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=600",
				    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600"
				  ]
				}
				""";

		MvcResult createdDiaryRes = mockMvc.perform(post("/api/v1/diaries")
						.header("Authorization", "Bearer " + partnerAToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(createDiaryBody))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.coupleId").value(coupleId))
				.andExpect(jsonPath("$.title").value("성수동 전시 보고 노을 보며 커피 마신 날"))
				.andExpect(jsonPath("$.imageUrls.length()").value(2))
				.andReturn();

		long diaryId = objectMapper.readTree(
				createdDiaryRes.getResponse().getContentAsString(StandardCharsets.UTF_8)
		).get("id").asLong();

		// 파트너 B가 일기 목록에서 함께 조회 가능한지 검증
		mockMvc.perform(get("/api/v1/diaries")
						.header("Authorization", "Bearer " + partnerBToken))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].id").value(diaryId));

		// 외부 유저는 조회 불가(403) 검증
		mockMvc.perform(get("/api/v1/diaries/{diaryId}", diaryId)
						.header("Authorization", "Bearer " + outsiderToken))
				.andExpect(status().isForbidden());

		// 파트너 B가 감상 덧붙여 수정 (PUT /api/v1/diaries/{diaryId})
		String updateDiaryBody = """
				{
				  "dateAt": "2026-11-07",
				  "title": "성수동 전시 보고 노을 보며 커피 마신 완벽한 하루",
				  "content": "동선도 여유롭고 저녁 산책까지 완벽했던 날!",
				  "courseId": null,
				  "imageUrls": [
				    "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=600"
				  ]
				}
				""";

		mockMvc.perform(put("/api/v1/diaries/{diaryId}", diaryId)
						.header("Authorization", "Bearer " + partnerBToken)
						.contentType(MediaType.APPLICATION_JSON)
						.content(updateDiaryBody))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.title").value("성수동 전시 보고 노을 보며 커피 마신 완벽한 하루"))
				.andExpect(jsonPath("$.imageUrls.length()").value(1));

		// 삭제 후 404 검증
		mockMvc.perform(delete("/api/v1/diaries/{diaryId}", diaryId)
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isNoContent());

		mockMvc.perform(get("/api/v1/diaries/{diaryId}", diaryId)
						.header("Authorization", "Bearer " + partnerAToken))
				.andExpect(status().isNotFound());
	}

	@Test
	@DisplayName("개인/공유 일기장 분리 · 커플 연결 해제 시 30일 유예 · 재연결 복구 및 만료 후 영구 삭제 검증")
	void diaryVisibilityAndDisconnectReconnectPurgeFlow() throws Exception {
		AuthSession partnerA = loginDevUser("dev:purge_partner_a");
		AuthSession partnerB = loginDevUser("dev:purge_partner_b");

		MvcResult inviteRes = mockMvc.perform(post("/api/v1/couples/invite")
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isOk())
				.andReturn();
		JsonNode inviteJson = objectMapper.readTree(inviteRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
		long coupleId = inviteJson.get("coupleId").asLong();
		String inviteCode = inviteJson.get("inviteCode").asText();

		mockMvc.perform(post("/api/v1/couples/connect")
						.header("Authorization", "Bearer " + partnerB.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"inviteCode\":\"" + inviteCode + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("CONNECTED"));

		// 1. 파트너 A가 개인 일기(PERSONAL)와 공유 일기(SHARED) 각 1건 작성
		MvcResult personalRes = mockMvc.perform(post("/api/v1/diaries")
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "dateAt": "2026-12-01",
								  "title": "혼자 기록하는 비밀 메모",
								  "content": "서프라이즈 선물 준비 메모",
								  "courseId": null,
								  "visibility": "PERSONAL",
								  "imageUrls": []
								}
								"""))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.visibility").value("PERSONAL"))
				.andExpect(jsonPath("$.coupleId").isEmpty())
				.andReturn();
		long personalDiaryId = objectMapper.readTree(personalRes.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();

		MvcResult sharedRes = mockMvc.perform(post("/api/v1/diaries")
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "dateAt": "2026-12-02",
								  "title": "함께 남기는 데이트 일기",
								  "content": "둘이 같이 본 전시회 기록",
								  "courseId": null,
								  "visibility": "SHARED",
								  "imageUrls": []
								}
								"""))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.visibility").value("SHARED"))
				.andExpect(jsonPath("$.coupleId").value(coupleId))
				.andReturn();
		long sharedDiaryId = objectMapper.readTree(sharedRes.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();

		// 파트너 B에게는 공유 일기만 보이고 개인 일기는 보이지 않으며 403 차단
		mockMvc.perform(get("/api/v1/diaries")
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].id").value(sharedDiaryId));

		mockMvc.perform(get("/api/v1/diaries/{diaryId}", personalDiaryId)
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isForbidden());

		// scope 파라미터 분리 조회 확인
		mockMvc.perform(get("/api/v1/diaries?scope=PERSONAL")
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].id").value(personalDiaryId));

		// 2. 커플 연결 해제 (POST /api/v1/couples/disconnect)
		mockMvc.perform(post("/api/v1/couples/disconnect")
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("DISCONNECTED"))
				.andExpect(jsonPath("$.purgeScheduledAt").isNotEmpty());

		// 해제 상태에서는 GET /couples/me 에 재연결 유예 정보 노출, 개인 일기만 조회, 공유 일기는 잠금(403)
		mockMvc.perform(get("/api/v1/couples/me")
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.pendingReconnectPartnerNickname").value(partnerA.nickname()))
				.andExpect(jsonPath("$.pendingReconnectPurgeAt").isNotEmpty());

		mockMvc.perform(get("/api/v1/diaries/{diaryId}", sharedDiaryId)
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isForbidden());

		mockMvc.perform(get("/api/v1/diaries/{diaryId}", personalDiaryId)
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isOk());

		// 3. 30일 이내 재연결 시 새 초대 코드로 연결해도 기존 커플·공유 일기 그대로 복구
		MvcResult newInviteRes = mockMvc.perform(post("/api/v1/couples/invite")
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isOk())
				.andReturn();
		String newCode = objectMapper.readTree(newInviteRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
				.get("inviteCode").asText();

		mockMvc.perform(post("/api/v1/couples/connect")
						.header("Authorization", "Bearer " + partnerB.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"inviteCode\":\"" + newCode + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(coupleId))
				.andExpect(jsonPath("$.status").value("CONNECTED"))
				.andExpect(jsonPath("$.purgeScheduledAt").isEmpty());

		mockMvc.perform(get("/api/v1/diaries?scope=SHARED")
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(1))
				.andExpect(jsonPath("$[0].id").value(sharedDiaryId));

		// 4. 다시 연결 해제 후 30일 경과 시 공유 일기만 영구 삭제되고 개인 일기는 보존
		mockMvc.perform(post("/api/v1/couples/disconnect")
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isOk());

		Couple disconnectedCouple = coupleRepository.findById(coupleId).orElseThrow();
		disconnectedCouple.disconnect(
				disconnectedCouple.getMemberAId(),
				disconnectedCouple.getMemberBId(),
				Instant.now().minus(31, ChronoUnit.DAYS),
				Instant.now().minus(1, ChronoUnit.DAYS)
		);
		coupleRepository.saveAndFlush(disconnectedCouple);

		int purgedCount = coupleService.purgeExpiredDisconnectedCouples();
		assertThat(purgedCount).isGreaterThanOrEqualTo(1);
		assertThat(diaryRepository.findById(sharedDiaryId)).isEmpty();
		assertThat(diaryRepository.findById(personalDiaryId)).isPresent();
	}

	@Test
	@DisplayName("공유 일기에 연결된 개인 코스는 자동으로 커플 공유 코스로 전환되고, 공동 편집 종료 후에도 공유가 유지된다")
	void sharedDiaryLinksCourseToCoupleAndPreservesSharingOnCollabOff() throws Exception {
		AuthSession partnerA = loginDevUser("dev:course_share_a:코스공유A");
		AuthSession partnerB = loginDevUser("dev:course_share_b:코스공유B");

		MvcResult inviteRes = mockMvc.perform(post("/api/v1/couples/invite")
						.header("Authorization", "Bearer " + partnerA.accessToken()))
				.andExpect(status().isOk())
				.andReturn();
		String inviteCode = objectMapper.readTree(inviteRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
				.get("inviteCode").asText();

		MvcResult connectRes = mockMvc.perform(post("/api/v1/couples/connect")
						.header("Authorization", "Bearer " + partnerB.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"inviteCode\":\"" + inviteCode + "\"}"))
				.andExpect(status().isOk())
				.andReturn();
		long coupleId = objectMapper.readTree(connectRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
				.get("id").asLong();

		MvcResult searchRes = mockMvc.perform(get("/api/v1/places/search")
						.param("keyword", "성수역")
						.param("radiusMeters", "2000"))
				.andExpect(status().isOk())
				.andReturn();
		long placeId = objectMapper.readTree(searchRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
				.get("items").get(0).get("id").asLong();

		// 1. 파트너 A가 개인 코스 생성 (shareWithCouple: false) -> 파트너 B 조회 403
		String createPersonalCourse = """
				{
				  "title": "나만 먼저 짜둔 데이트 코스",
				  "description": "일기 연결 시 공유 전환 테스트",
				  "themeTags": ["감성 카페"],
				  "timeSlot": "HALF_DAY",
				  "sourceType": "CUSTOM",
				  "shareWithCouple": false,
				  "places": [
				    {
				      "placeId": %d,
				      "visitOrder": 1,
				      "estimatedCost": 15000,
				      "stayMinutes": 60,
				      "travelMinutesToNext": 0,
				      "memo": "첫 장소"
				    }
				  ]
				}
				""".formatted(placeId);

		MvcResult courseRes = mockMvc.perform(post("/api/v1/courses")
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content(createPersonalCourse))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.coupleId").isEmpty())
				.andReturn();
		long courseId = objectMapper.readTree(courseRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
				.get("id").asLong();

		mockMvc.perform(get("/api/v1/courses/{courseId}", courseId)
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isForbidden());

		// 2. 파트너 A가 SHARED 일기에 해당 코스 연결 -> 코스 coupleId 자동 연동 & 파트너 B 조회·목록 노출 허용
		mockMvc.perform(post("/api/v1/diaries")
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{
								  "dateAt": "2026-12-10",
								  "title": "우리 같이 간 코스 기록",
								  "content": "코스와 함께 저장하는 공유 일기",
								  "courseId": %d,
								  "visibility": "SHARED",
								  "imageUrls": []
								}
								""".formatted(courseId)))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.courseId").value(courseId));

		mockMvc.perform(get("/api/v1/courses/{courseId}", courseId)
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.coupleId").value(coupleId));

		mockMvc.perform(get("/api/v1/courses")
						.header("Authorization", "Bearer " + partnerB.accessToken()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].id").value(courseId))
				.andExpect(jsonPath("$[0].coupleId").value(coupleId))
				.andExpect(jsonPath("$[0].isCollabOpen").value(true));

		// 3. 공동 편집 ON -> OFF 전환해도 공유 코스(coupleId)는 해제되지 않음
		mockMvc.perform(patch("/api/v1/courses/{courseId}/collaboration", courseId)
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"isCollabOpen\":true}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.isCollabOpen").value(true))
				.andExpect(jsonPath("$.coupleId").value(coupleId));

		mockMvc.perform(patch("/api/v1/courses/{courseId}/collaboration", courseId)
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"isCollabOpen\":false}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.isCollabOpen").value(false))
				.andExpect(jsonPath("$.coupleId").value(coupleId));

		// 4. 비작성자(파트너 B)는 공유 코스를 개인 코스로 전환할 수 없으며, 원작성자(파트너 A)만 가능
		mockMvc.perform(put("/api/v1/courses/{courseId}", courseId)
						.header("Authorization", "Bearer " + partnerB.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content(createPersonalCourse))
				.andExpect(status().isForbidden());

		mockMvc.perform(put("/api/v1/courses/{courseId}", courseId)
						.header("Authorization", "Bearer " + partnerA.accessToken())
						.contentType(MediaType.APPLICATION_JSON)
						.content(createPersonalCourse))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.coupleId").isEmpty());
	}

	private AuthSession loginDevUser(String devAuthCode) throws Exception {
		String body = """
				{
				  "authorizationCode": "%s"
				}
				""".formatted(devAuthCode);

		MvcResult res = mockMvc.perform(post("/api/v1/auth/oauth/KAKAO")
						.contentType(MediaType.APPLICATION_JSON)
						.content(body))
				.andExpect(status().isOk())
				.andReturn();

		JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
		return new AuthSession(
				json.get("user").get("id").asLong(),
				json.get("accessToken").asText(),
				json.get("user").get("nickname").asText()
		);
	}

	private record AuthSession(long userId, String accessToken, String nickname) {
	}
}
