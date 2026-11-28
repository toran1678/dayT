package com.dayt.domain.place.service;

import java.util.List;
import java.util.Optional;

import com.dayt.domain.place.cache.PlaceSearchCacheStore;
import com.dayt.domain.place.client.GooglePlacesPriceClient;
import com.dayt.domain.place.client.GooglePlacesPriceClient.GooglePriceResult;
import com.dayt.domain.place.client.KakaoLocalClient;
import com.dayt.domain.place.client.NaverBlogQualityClient;
import com.dayt.domain.place.entity.ExternalPlaceProvider;
import com.dayt.domain.place.entity.Place;
import com.dayt.domain.place.entity.PlaceCategoryGroup;
import com.dayt.domain.place.repository.PlaceQueryRepository;
import com.dayt.domain.place.repository.PlaceRepository;
import com.dayt.domain.place.repository.SearchRegionRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyDouble;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class PlaceGooglePricePersistenceTest {

	@Test
	@DisplayName("Google Places 가격 조회 결과가 없더라도 DB googlePriceCheckedAt 기록 후 Redis 만료 시 재호출하지 않는다")
	void doesNotRequeryGooglePlacesOnceCheckedAtPersisted() {
		PlaceRepository placeRepository = mock(PlaceRepository.class);
		PlaceQueryRepository placeQueryRepository = mock(PlaceQueryRepository.class);
		KakaoLocalClient kakaoLocalClient = mock(KakaoLocalClient.class);
		GooglePlacesPriceClient googlePlacesPriceClient = mock(GooglePlacesPriceClient.class);
		NaverBlogQualityClient naverBlogQualityClient = mock(NaverBlogQualityClient.class);
		PlaceSearchCacheStore cacheStore = mock(PlaceSearchCacheStore.class);
		SearchRegionRepository searchRegionRepository = mock(SearchRegionRepository.class);

		PlaceService placeService = new PlaceService(
				placeRepository,
				placeQueryRepository,
				kakaoLocalClient,
				googlePlacesPriceClient,
				naverBlogQualityClient,
				cacheStore,
				searchRegionRepository
		);

		Place emptyPricePlace = Place.builder()
				.externalProvider(ExternalPlaceProvider.KAKAO)
				.externalPlaceId("kakao_empty_price_1")
				.name("길리")
				.categoryGroup(PlaceCategoryGroup.CAFE)
				.address("인천 연수구 선학로 90")
				.latitude(37.4239)
				.longitude(126.7010)
				.hashtags(List.of())
				.recommendedMenus(List.of())
				.build();
		ReflectionTestUtils.setField(emptyPricePlace, "id", 101L);

		Place pricedPlace = Place.builder()
				.externalProvider(ExternalPlaceProvider.KAKAO)
				.externalPlaceId("kakao_priced_2")
				.name("꼬치꼬치맛꼬치 1호점")
				.categoryGroup(PlaceCategoryGroup.RESTAURANT)
				.address("인천 연수구 학나래로6번길 20")
				.latitude(37.4220)
				.longitude(126.6980)
				.hashtags(List.of())
				.recommendedMenus(List.of())
				.build();
		ReflectionTestUtils.setField(pricedPlace, "id", 102L);

		when(placeRepository.findById(101L)).thenReturn(Optional.of(emptyPricePlace));
		when(placeRepository.findById(102L)).thenReturn(Optional.of(pricedPlace));
		when(placeRepository.save(emptyPricePlace)).thenReturn(emptyPricePlace);
		when(placeRepository.save(pricedPlace)).thenReturn(pricedPlace);

		when(googlePlacesPriceClient.isConfigured()).thenReturn(true);
		// Simulate Redis cache misses/expiry on every call to prove DB guard blocks re-queries
		when(cacheStore.isGooglePriceChecked(101L)).thenReturn(false);
		when(cacheStore.isGooglePriceChecked(102L)).thenReturn(false);

		when(googlePlacesPriceClient.lookupPrice(
				eq("길리"), anyString(), anyDouble(), anyDouble(), eq(PlaceCategoryGroup.CAFE)
		)).thenReturn(Optional.empty());
		when(googlePlacesPriceClient.lookupPrice(
				eq("꼬치꼬치맛꼬치 1호점"), anyString(), anyDouble(), anyDouble(), eq(PlaceCategoryGroup.RESTAURANT)
		)).thenReturn(Optional.of(new GooglePriceResult(35000, "#구글맵_3만~4만")));

		// First lookup: hits Google once per place and persists checked timestamp (and price if found)
		placeService.getPlaceDetail(101L);
		placeService.getPlaceDetail(102L);

		assertThat(emptyPricePlace.getGooglePriceCheckedAt()).isNotNull();
		assertThat(emptyPricePlace.getAvgPricePerPerson()).isNull();
		assertThat(pricedPlace.getGooglePriceCheckedAt()).isNotNull();
		assertThat(pricedPlace.getAvgPricePerPerson()).isEqualTo(35000);

		// Second lookup (even with Redis returning false): Google MUST NOT be called again
		placeService.getPlaceDetail(101L);
		placeService.getPlaceDetail(102L);

		verify(googlePlacesPriceClient, times(1)).lookupPrice(
				eq("길리"), anyString(), anyDouble(), anyDouble(), eq(PlaceCategoryGroup.CAFE)
		);
		verify(googlePlacesPriceClient, times(1)).lookupPrice(
				eq("꼬치꼬치맛꼬치 1호점"), anyString(), anyDouble(), anyDouble(), eq(PlaceCategoryGroup.RESTAURANT)
		);
	}
}

