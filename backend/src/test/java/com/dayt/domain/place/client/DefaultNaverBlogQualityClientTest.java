package com.dayt.domain.place.client;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.dayt.domain.place.client.NaverBlogQualityClient.NaverLocalSpot;
import com.dayt.domain.place.client.NaverBlogQualityClient.NaverQualityResult;
import com.dayt.domain.place.entity.FoodCategory;
import com.dayt.domain.place.entity.PlaceCategoryGroup;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class DefaultNaverBlogQualityClientTest {

	@Test
	@DisplayName("주소에서 동·도로명·구를 추출하고 짧은 상호명은 업종 힌트를 더해 네이버 블로그 검색 쿼리를 생성한다")
	void buildsNeighborhoodAndCategoryQualifiedSearchQuery() {
		assertThat(DefaultNaverBlogQualityClient.buildSearchQuery(
				"온기",
				"서울 성동구 성수동2가 300-1",
				PlaceCategoryGroup.CAFE
		)).isEqualTo("성수동 온기 카페");

		assertThat(DefaultNaverBlogQualityClient.buildSearchQuery(
				"성수 햇살 로스터리",
				"서울 성동구 연무장5길 14"
		)).isEqualTo("성동구 성수 햇살 로스터리");

		assertThat(DefaultNaverBlogQualityClient.buildSearchQuery(
				"연무장 등심카츠",
				"인천 남동구 구월동 1456"
		)).isEqualTo("구월동 연무장 등심카츠");
	}

	@Test
	@DisplayName("순수 방문 후기가 많은 매장은 협찬·체험단 비율이 높은 매장보다 높은 품질 점수를 받는다")
	void organicReviewsOutscoreHeavySponsoredSpam() {
		Map<String, Object> organicBody = Map.of(
				"total", 220,
				"items", List.of(
						Map.of("title", "성수 <b>연무장 등심카츠</b> 점심 후기", "description", "내돈내산으로 다녀온 등심카츠 집", "postdate", "20261110"),
						Map.of("title", "<b>연무장 등심카츠</b> 재방문 기록", "description", "깔끔한 돈카츠 식사였습니다", "postdate", "20261022"),
						Map.of("title", "성동구 <b>연무장 등심카츠</b> 소바", "description", "소바와 같이 먹으니 좋네요", "postdate", "20261101"),
						Map.of("title", "<b>연무장 등심카츠</b> 성수동", "description", "주말 점심에 들렀어요", "postdate", "20260915")
				)
		);

		Map<String, Object> spamHeavyBody = Map.of(
				"total", 400,
				"items", List.of(
						Map.of("title", "성수 <b>모모다이닝</b> 체험단 후기", "description", "업체로부터 식사권을 제공받아 작성", "postdate", "20261112"),
						Map.of("title", "<b>모모다이닝</b> 솔직리뷰", "description", "소정의 원고료를 지원받아 작성했습니다", "postdate", "20261108"),
						Map.of("title", "<b>모모다이닝</b> 협찬 리뷰", "description", "리뷰노트 체험단으로 방문", "postdate", "20261103"),
						Map.of("title", "<b>모모다이닝</b> 방문기", "description", "무료로 제공받아 다녀온 후기", "postdate", "20261029")
				)
		);

		LocalDate today = LocalDate.of(2026, 11, 29);
		Optional<NaverQualityResult> organicRes = DefaultNaverBlogQualityClient.evaluateBlogResponse(
				"연무장 등심카츠",
				null,
				organicBody,
				today
		);
		Optional<NaverQualityResult> spamRes = DefaultNaverBlogQualityClient.evaluateBlogResponse(
				"모모다이닝",
				null,
				spamHeavyBody,
				today
		);

		assertThat(organicRes).isPresent();
		assertThat(spamRes).isPresent();
		assertThat(organicRes.get().sponsoredRatio()).isEqualTo(0.0);
		assertThat(spamRes.get().sponsoredRatio()).isEqualTo(1.0);
		assertThat(organicRes.get().recentRatio()).isEqualTo(1.0);
		assertThat(organicRes.get().qualityScore()).isGreaterThan(spamRes.get().qualityScore());
	}

	@Test
	@DisplayName("동명이인 등 상호와 무관하거나 타 지역 글이 섞여 있으면 관련도 비율로 실리뷰 수를 보정한다")
	void filtersOutUnrelatedAndOtherRegionPostsUsingRelevanceRatio() {
		Map<String, Object> noisyBody = Map.of(
				"total", 1000,
				"items", List.of(
						Map.of("title", "강남 <b>온기</b> 소품샵 방문", "description", "강남역 근처 쇼핑 후기"),
						Map.of("title", "부산 해운대 <b>온기</b> 브런치", "description", "해운대 바다 뷰"),
						Map.of("title", "성수 <b>온기</b> 카페 방문", "description", "성수동 골목 디저트 커피 한잔"),
						Map.of("title", "오늘도 화이팅", "description", "일상 기록")
				)
		);

		Optional<NaverQualityResult> res = DefaultNaverBlogQualityClient.evaluateBlogResponse(
				"온기",
				"서울 성동구 성수동2가 300-1",
				noisyBody,
				LocalDate.of(2026, 11, 29)
		);
		assertThat(res).isPresent();
		assertThat(res.get().blogTotal()).isEqualTo(1000);
		assertThat(res.get().effectiveReviewCount()).isEqualTo(250);
	}

	@Test
	@DisplayName("최근 180일 이내 블로그 후기 비중이 높은 장소가 수년 전 글만 남은 장소보다 높은 점수를 받는다")
	void recentReviewsOutscoreStaleOldReviews() {
		LocalDate today = LocalDate.of(2026, 11, 29);
		Map<String, Object> activeBody = Map.of(
				"total", 200,
				"items", List.of(
						Map.of("title", "<b>솔바람키친</b> 최근 방문", "description", "깔끔한 파스타", "postdate", "20261115"),
						Map.of("title", "<b>솔바람키친</b> 재방문", "description", "주말 데이트", "postdate", "20261010"),
						Map.of("title", "<b>솔바람키친</b> 런치", "description", "웨이팅 없이 입장", "postdate", "20260920"),
						Map.of("title", "<b>솔바람키친</b> 후기", "description", "디너 코스", "postdate", "20250105")
				)
		);
		Map<String, Object> staleBody = Map.of(
				"total", 200,
				"items", List.of(
						Map.of("title", "<b>옛골목식당</b> 2023년 후기", "description", "예전 방문 기록", "postdate", "20230410"),
						Map.of("title", "<b>옛골목식당</b> 방문", "description", "점심 식사", "postdate", "20240115"),
						Map.of("title", "<b>옛골목식당</b> 후기", "description", "가성비 좋음", "postdate", "20220820"),
						Map.of("title", "<b>옛골목식당</b> 저녁", "description", "무난함", "postdate", "20231102")
				)
		);

		Optional<NaverQualityResult> activeRes = DefaultNaverBlogQualityClient.evaluateBlogResponse("솔바람키친", null, activeBody, today);
		Optional<NaverQualityResult> staleRes = DefaultNaverBlogQualityClient.evaluateBlogResponse("옛골목식당", null, staleBody, today);

		assertThat(activeRes).isPresent();
		assertThat(staleRes).isPresent();
		assertThat(activeRes.get().recentRatio()).isEqualTo(0.75);
		assertThat(staleRes.get().recentRatio()).isEqualTo(0.0);
		assertThat(activeRes.get().qualityScore()).isGreaterThan(staleRes.get().qualityScore());
	}

	@Test
	@DisplayName("네이버 지역 검색(sort=comment) 응답의 WGS84 정수 좌표와 카테고리를 정상 파싱한다")
	void parsesNaverLocalSearchCommentTopSpotsWithWgs84Coords() {
		Map<String, Object> body = Map.of(
				"items", List.of(
						Map.of(
								"title", "<b>성수</b> 다락",
								"category", "음식점>일식>오므라이스,돈가스",
								"roadAddress", "서울특별시 성동구 연무장5길 10",
								"address", "서울특별시 성동구 성수동2가 315-55",
								"mapx", "1270559700",
								"mapy", "375445800",
								"link", "https://example.com/darak",
								"telephone", "02-1234-5678",
								"description", "오므라이스 인기 매장"
						),
						Map.of(
								"title", "좌표누락장소",
								"category", "카페,디저트",
								"roadAddress", "서울특별시 성동구 성수이로 10",
								"mapx", "0",
								"mapy", "0"
						)
				)
		);

		List<NaverLocalSpot> spots = DefaultNaverBlogQualityClient.parseLocalResponse(
				body,
				PlaceCategoryGroup.RESTAURANT,
				null
		);

		assertThat(spots).hasSize(1);
		NaverLocalSpot spot = spots.getFirst();
		assertThat(spot.name()).isEqualTo("성수 다락");
		assertThat(spot.categoryGroup()).isEqualTo(PlaceCategoryGroup.RESTAURANT);
		assertThat(spot.foodCategory()).isEqualTo(FoodCategory.JAPANESE);
		assertThat(spot.subCategory()).isEqualTo("오므라이스,돈가스");
		assertThat(spot.longitude()).isCloseTo(127.05597, within(0.00001));
		assertThat(spot.latitude()).isCloseTo(37.54458, within(0.00001));
		assertThat(spot.externalPlaceId()).startsWith("naver-");
	}
}
