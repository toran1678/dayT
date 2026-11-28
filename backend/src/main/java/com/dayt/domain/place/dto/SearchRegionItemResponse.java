package com.dayt.domain.place.dto;

import java.util.List;

import com.dayt.domain.place.entity.SearchRegion;
import com.dayt.domain.place.entity.SearchRegionKind;

public record SearchRegionItemResponse(
		Long id,
		SearchRegionKind kind,
		String code,
		int depth,
		String name,
		String fullName,
		String subLabel,
		List<LineBadgeDto> lines,
		double latitude,
		double longitude,
		int recommendedRadiusMeters
) {

	public record LineBadgeDto(String label, String color) {
	}

	public static SearchRegionItemResponse from(SearchRegion region) {
		List<LineBadgeDto> badgeDtos = region.getLines() == null
				? List.of()
				: region.getLines().stream()
						.map(b -> new LineBadgeDto(b.label(), b.color()))
						.toList();

		return new SearchRegionItemResponse(
				region.getId(),
				region.getKind(),
				region.getCode(),
				region.getDepth() != null ? region.getDepth() : 0,
				region.getName(),
				region.getFullName(),
				region.getSubLabel(),
				badgeDtos,
				region.getLatitude(),
				region.getLongitude(),
				resolveRecommendedRadiusMeters(region)
		);
	}

	private static int resolveRecommendedRadiusMeters(SearchRegion region) {
		if (region.getKind() == SearchRegionKind.STATION) {
			return 2000;
		}
		int depth = region.getDepth() != null ? region.getDepth() : 3;
		if (depth == 1) {
			return 10000;
		}
		if (depth == 2) {
			String name = region.getName() != null ? region.getName() : "";
			return (name.endsWith("구")) ? 3000 : 8000;
		}
		String name = region.getName() != null ? region.getName() : "";
		return (name.endsWith("읍") || name.endsWith("면")) ? 5000 : 2000;
	}
}

