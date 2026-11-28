package com.dayt.domain.place;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;

import com.dayt.domain.place.entity.ExternalPlaceProvider;
import com.dayt.domain.place.entity.Place;
import com.dayt.domain.place.entity.PlaceCategoryGroup;
import com.dayt.domain.place.repository.PlaceRepository;
import com.dayt.domain.place.service.TourApiFestivalSyncService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
		"dayt.kakao-local.enabled=false",
		"dayt.ai-service.enabled=false",
		"dayt.google-places.enabled=false",
		"dayt.naver.enabled=false"
})
@Transactional
class PlaceIntegrationTest {

	@Autowired
	private WebApplicationContext webApplicationContext;

	@Autowired
	private StringRedisTemplate redisTemplate;

	@Autowired
	private PlaceRepository placeRepository;

	@Autowired
	private TourApiFestivalSyncService tourApiFestivalSyncService;

	private final ObjectMapper objectMapper = new ObjectMapper();
	private MockMvc mockMvc;

	@BeforeEach
	void setUp() {
		this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
				.apply(springSecurity())
				.build();
		var keys = redisTemplate.keys("dayt:places:*");
		if (keys != null && !keys.isEmpty()) {
			redisTemplate.delete(keys);
		}
	}

	@Test
	@DisplayName("[F-02] 역 키워드 기반 PostGIS 반경 장소 탐색 및 상세 조회 검증")
	void searchSeongsuPlacesAndGetDetail() throws Exception {
		MvcResult searchResult = mockMvc.perform(get("/api/v1/places/search")
						.param("keyword", "성수역")
						.param("radiusMeters", "2000")
						.param("page", "0")
						.param("size", "20"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items").isArray())
				.andExpect(jsonPath("$.items.length()").isNumber())
				.andExpect(jsonPath("$.page").value(0))
				.andReturn();

		JsonNode json = objectMapper.readTree(searchResult.getResponse().getContentAsString(StandardCharsets.UTF_8));
		JsonNode items = json.get("items");
		assertThat(items.size()).isGreaterThanOrEqualTo(4);

		// 성수역 반경 2km 내 결과에는 연남동/강남역 시드가 포함되지 않아야 함
		for (JsonNode item : items) {
			assertThat(item.get("address").asText()).contains("성동구");
		}

		long firstPlaceId = items.get(0).get("id").asLong();

		// 상세 조회 (GET /api/v1/places/{placeId})
		mockMvc.perform(get("/api/v1/places/{placeId}", firstPlaceId))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.id").value(firstPlaceId))
				.andExpect(jsonPath("$.hashtags").isArray())
				.andExpect(jsonPath("$.recommendedMenus").isArray());
	}

	@Test
	@DisplayName("[F-02] 한글 음식 카테고리·예산·실내 필터 조합 검색 검증")
	void searchWithKoreanFoodCategoryAndBudget() throws Exception {
		mockMvc.perform(get("/api/v1/places/search")
						.param("keyword", "연남동")
						.param("categoryGroup", "RESTAURANT")
						.param("foodCategory", "일식")
						.param("maxPricePerPerson", "18000")
						.param("isIndoor", "true"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.items[0].name").value("연남 카미나리 텐동"))
				.andExpect(jsonPath("$.items[0].foodCategory").value("일식"));
	}

	@Test
	@DisplayName("[F-03] 취향 및 예산 기반 음식 메뉴 & 주변 식당 추천 검증")
	void recommendFoodsByCategoryAndBudget() throws Exception {
		MvcResult recResult = mockMvc.perform(get("/api/v1/places/foods/recommend")
						.param("foodCategory", "양식")
						.param("latitude", "37.54458")
						.param("longitude", "127.05597")
						.param("budgetPerPerson", "30000"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.recommendedFoodCategory").value("양식"))
				.andExpect(jsonPath("$.recommendedSubMenu").isNotEmpty())
				.andExpect(jsonPath("$.reason").isNotEmpty())
				.andExpect(jsonPath("$.places").isNotEmpty())
				.andReturn();

		JsonNode placesNode = objectMapper
				.readTree(recResult.getResponse().getContentAsString(StandardCharsets.UTF_8))
				.get("places");
		for (JsonNode placeNode : placesNode) {
			assertThat(placeNode.get("categoryGroup").asText()).isEqualTo("RESTAURANT");
			assertThat(placeNode.get("foodCategory").asText()).isEqualTo("양식");
			assertThat(placeNode.get("address").asText()).contains("서울");
			JsonNode priceNode = placeNode.get("avgPricePerPerson");
			if (priceNode != null && !priceNode.isNull()) {
				assertThat(priceNode.asInt()).isLessThanOrEqualTo(30000);
			}
		}
	}

	@Test
	@DisplayName("[F-02] 존재하지 않는 장소 ID 조회 시 404, 허용 반경 이탈 시 400 반환")
	void errorHandlingForNotFoundAndInvalidRadius() throws Exception {
		mockMvc.perform(get("/api/v1/places/{placeId}", 999999L))
				.andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value("NOT_FOUND"));

		mockMvc.perform(get("/api/v1/places/search")
						.param("radiusMeters", "50"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value("INVALID_INPUT"));
	}

	@Test
	@DisplayName("[F-07+] 기간이 지난 공공데이터 행사·축제는 자동 정리 시 DB에서 삭제되고 진행 중인 행사는 유지된다")
	void cleanupExpiredFestivalsRemovesPastEventsOnly() {
		LocalDate today = LocalDate.now();
		Place expiredFestival = Place.builder()
				.externalProvider(ExternalPlaceProvider.TOUR_API)
				.externalPlaceId("tour_expired_999")
				.name("종료된 테스트 축제")
				.categoryGroup(PlaceCategoryGroup.EXHIBITION)
				.subCategory("축제·행사")
				.address("서울 성동구 성수동2가 1")
				.regionKeyword("성수동")
				.latitude(37.5445)
				.longitude(127.0559)
				.avgPricePerPerson(0)
				.isIndoor(false)
				.hashtags(List.of("#축제"))
				.recommendedMenus(List.of())
				.eventStartDate(today.minusDays(10))
				.eventEndDate(today.minusDays(1))
				.build();

		Place activeFestival = Place.builder()
				.externalProvider(ExternalPlaceProvider.TOUR_API)
				.externalPlaceId("tour_active_999")
				.name("진행 중인 테스트 축제")
				.categoryGroup(PlaceCategoryGroup.EXHIBITION)
				.subCategory("축제·행사")
				.address("서울 성동구 성수동2가 2")
				.regionKeyword("성수동")
				.latitude(37.5446)
				.longitude(127.0560)
				.avgPricePerPerson(0)
				.isIndoor(false)
				.hashtags(List.of("#축제"))
				.recommendedMenus(List.of())
				.eventStartDate(today.minusDays(1))
				.eventEndDate(today.plusDays(5))
				.build();

		placeRepository.saveAndFlush(expiredFestival);
		placeRepository.saveAndFlush(activeFestival);

		int deleted = tourApiFestivalSyncService.cleanupExpiredFestivals();
		assertThat(deleted).isGreaterThanOrEqualTo(1);

		assertThat(placeRepository.findByExternalProviderAndExternalPlaceId(
				ExternalPlaceProvider.TOUR_API, "tour_expired_999")).isEmpty();
		assertThat(placeRepository.findByExternalProviderAndExternalPlaceId(
				ExternalPlaceProvider.TOUR_API, "tour_active_999")).isPresent();
	}

	@Test
	@DisplayName("[F-02+] 전국 1~3단계 행정구역 및 도시철도역 사전 시딩 자동완성 검증")
	void suggestSeededRegionsAndStations() throws Exception {
		// 1. 중복 기초자치단체('고성군') 조회 시 강원·경남 모두 반환 및 좌표 포함 검증
		mockMvc.perform(get("/api/v1/places/regions/suggest")
						.param("query", "고성군")
						.param("limit", "10"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)))
				.andExpect(jsonPath("$[*].fullName").value(org.hamcrest.Matchers.hasItems("강원특별자치도 고성군", "경상남도 고성군")))
				.andExpect(jsonPath("$[0].latitude").isNumber())
				.andExpect(jsonPath("$[0].longitude").isNumber());

		// 2. 전국 도시철도역('강남역') 조회 시 환승 노선 배지 포함 검증
		mockMvc.perform(get("/api/v1/places/regions/suggest")
						.param("query", "강남역")
						.param("limit", "5"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].kind").value("STATION"))
				.andExpect(jsonPath("$[0].name").value("강남역"))
				.andExpect(jsonPath("$[0].lines.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)));

		// 3. 3단계 읍/면/동('청운동') 조회 검증
		mockMvc.perform(get("/api/v1/places/regions/suggest")
						.param("query", "청운동")
						.param("limit", "5"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].kind").value("REGION"))
				.andExpect(jsonPath("$[0].depth").value(3))
				.andExpect(jsonPath("$[0].fullName").value("서울특별시 종로구 청운동"));
	}
}

