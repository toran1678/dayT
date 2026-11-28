package com.dayt.domain.place.client;

import java.util.List;
import java.util.Optional;

import com.dayt.domain.place.entity.FoodCategory;
import com.dayt.domain.place.entity.PlaceCategoryGroup;

public interface NaverBlogQualityClient {

	record NaverQualityResult(
			int blogTotal,
			int effectiveReviewCount,
			double sponsoredRatio,
			double recentRatio,
			double qualityScore
	) {
	}

	record NaverLocalSpot(
			String externalPlaceId,
			String name,
			PlaceCategoryGroup categoryGroup,
			FoodCategory foodCategory,
			String subCategory,
			String address,
			Double latitude,
			Double longitude,
			String phone,
			String placeUrl,
			String summary
	) {
	}

	boolean isConfigured();

	Optional<NaverQualityResult> evaluatePlaceQuality(
			String name,
			String address,
			PlaceCategoryGroup categoryGroup
	);

	List<NaverLocalSpot> searchPopularSpots(
			String areaKeyword,
			PlaceCategoryGroup categoryGroup,
			FoodCategory foodCategory
	);
}
