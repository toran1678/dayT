package com.dayt.domain.place.client;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.dayt.domain.place.entity.FoodCategory;
import com.dayt.domain.place.entity.PlaceCategoryGroup;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Evaluates Korean local popularity, ad/sponsored-post ratio, and post recency via
 * Naver Blog Search API (/v1/search/blog.json, display=60) and fetches comment-ranked
 * core neighborhood spots via Naver Local Search API (/v1/search/local.json, sort=comment).
 */
@Slf4j
@Component
public class DefaultNaverBlogQualityClient implements NaverBlogQualityClient {

	private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE =
			new ParameterizedTypeReference<>() {};

	private static final ZoneId SEOUL_ZONE = ZoneId.of("Asia/Seoul");
	private static final DateTimeFormatter POSTDATE_FORMATTER = DateTimeFormatter.BASIC_ISO_DATE;
	private static final Pattern HTML_TAG_PATTERN = Pattern.compile("<[^>]+>");
	private static final Pattern NON_ALNUM_KO_PATTERN = Pattern.compile("[^0-9a-zA-Z가-힣]");
	private static final Pattern DONG_PATTERN = Pattern.compile("^([가-힣]{2,}동)(?:\\d+가)?$");
	private static final Pattern ROAD_PATTERN = Pattern.compile("^([가-힣]{2,}(?:대로|길|로))(?:\\d+)?$");

	private static final int BLOG_SAMPLE_DISPLAY_SIZE = 60;
	private static final int LOCAL_SEARCH_DISPLAY_SIZE = 5;
	private static final int RECENCY_WINDOW_DAYS = 180;
	private static final double WGS84_SCALE = 10_000_000.0;

	private static final Set<String> TOP_LEVEL_REGIONS = Set.of(
			"서울", "서울특별시", "서울시",
			"부산", "부산광역시", "부산시",
			"인천", "인천광역시", "인천시",
			"대구", "대구광역시", "대구시",
			"대전", "대전광역시", "대전시",
			"광주", "광주광역시", "광주시",
			"울산", "울산광역시", "울산시",
			"세종", "세종특별자치시", "세종시",
			"경기도", "강원도", "강원특별자치도", "충청북도", "충청남도",
			"전라북도", "전북특별자치도", "전라남도", "경상북도", "경상남도", "제주특별자치도"
	);

	private static final List<String> SPONSORED_MARKERS = List.of(
			"협찬",
			"제공받",
			"제공 받",
			"무료제공",
			"무료 제공",
			"무료로 제공",
			"서비스를 제공",
			"식사권",
			"원고료",
			"소정의",
			"초대받아",
			"초대를 받아",
			"지원받아",
			"대가를",
			"체험단",
			"서포터즈",
			"기자단",
			"유료광고",
			"#광고",
			"[광고]",
			"리뷰노트",
			"미블",
			"레뷰",
			"디너의여왕",
			"서울오빠",
			"강남맛집",
			"체리뷰",
			"파블로",
			"놀러와체험단",
			"제품만을"
	);

	private final RestClient restClient;
	private final String clientId;
	private final String clientSecret;
	private final boolean enabled;

	public DefaultNaverBlogQualityClient(
			@Value("${dayt.naver.client-id:}") String clientId,
			@Value("${dayt.naver.client-secret:}") String clientSecret,
			@Value("${dayt.naver.enabled:true}") boolean enabled
	) {
		this.clientId = clientId != null ? clientId.trim() : "";
		this.clientSecret = clientSecret != null ? clientSecret.trim() : "";
		this.enabled = enabled;

		SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
		factory.setConnectTimeout(1500);
		factory.setReadTimeout(2500);

		this.restClient = RestClient.builder()
				.baseUrl("https://openapi.naver.com")
				.requestFactory(factory)
				.build();
	}

	@Override
	public boolean isConfigured() {
		return enabled
				&& !clientId.isBlank()
				&& !clientSecret.isBlank()
				&& !clientId.startsWith("your_")
				&& !clientSecret.startsWith("your_");
	}

	@Override
	public Optional<NaverQualityResult> evaluatePlaceQuality(
			String name,
			String address,
			PlaceCategoryGroup categoryGroup
	) {
		if (!isConfigured() || name == null || name.isBlank()) {
			return Optional.empty();
		}
		if (categoryGroup == PlaceCategoryGroup.PARK) {
			return Optional.empty();
		}

		String query = buildSearchQuery(name, address, categoryGroup);
		try {
			Map<String, Object> body = restClient.get()
					.uri(uriBuilder -> uriBuilder
							.path("/v1/search/blog.json")
							.queryParam("query", query)
							.queryParam("display", BLOG_SAMPLE_DISPLAY_SIZE)
							.queryParam("start", 1)
							.queryParam("sort", "sim")
							.build())
					.header("X-Naver-Client-Id", clientId)
					.header("X-Naver-Client-Secret", clientSecret)
					.retrieve()
					.body(MAP_TYPE);

			return evaluateBlogResponse(name, address, body, LocalDate.now(SEOUL_ZONE));
		}
		catch (RestClientException ex) {
			log.debug("Naver blog quality lookup skipped/failed (name={}): {}", name, ex.getMessage());
			return Optional.empty();
		}
	}

	@Override
	public List<NaverLocalSpot> searchPopularSpots(
			String areaKeyword,
			PlaceCategoryGroup categoryGroup,
			FoodCategory foodCategory
	) {
		if (!isConfigured() || areaKeyword == null || areaKeyword.isBlank()) {
			return List.of();
		}
		String query = buildLocalSearchQuery(areaKeyword, categoryGroup, foodCategory);
		if (query.isBlank()) {
			return List.of();
		}
		List<NaverLocalSpot> primary = executeLocalSearch(query, categoryGroup, foodCategory);
		if (categoryGroup == PlaceCategoryGroup.CAFE && primary.size() < 3) {
			List<NaverLocalSpot> fallback = executeLocalSearch(areaKeyword.trim() + " 카페", categoryGroup, foodCategory);
			if (!fallback.isEmpty()) {
				Map<String, NaverLocalSpot> merged = new java.util.LinkedHashMap<>();
				primary.forEach(spot -> merged.putIfAbsent(spot.externalPlaceId(), spot));
				fallback.forEach(spot -> merged.putIfAbsent(spot.externalPlaceId(), spot));
				return new ArrayList<>(merged.values());
			}
		}
		return primary;
	}

	private List<NaverLocalSpot> executeLocalSearch(
			String query,
			PlaceCategoryGroup categoryGroup,
			FoodCategory foodCategory
	) {
		try {
			Map<String, Object> body = restClient.get()
					.uri(uriBuilder -> uriBuilder
							.path("/v1/search/local.json")
							.queryParam("query", query)
							.queryParam("display", LOCAL_SEARCH_DISPLAY_SIZE)
							.queryParam("start", 1)
							.queryParam("sort", "comment")
							.build())
					.header("X-Naver-Client-Id", clientId)
					.header("X-Naver-Client-Secret", clientSecret)
					.retrieve()
					.body(MAP_TYPE);

			return parseLocalResponse(body, categoryGroup, foodCategory);
		}
		catch (RestClientException ex) {
			log.debug("Naver local popular search skipped/failed (query={}): {}", query, ex.getMessage());
			return List.of();
		}
	}

	static String buildSearchQuery(String name, String address) {
		return buildSearchQuery(name, address, null);
	}

	static String buildSearchQuery(String name, String address, PlaceCategoryGroup categoryGroup) {
		String cleanName = name != null ? name.trim() : "";
		String localAnchor = extractLocalAnchorToken(address);
		String compactName = normalizeCompact(cleanName);

		List<String> tokens = new ArrayList<>();
		if (!localAnchor.isBlank() && !cleanName.contains(localAnchor)) {
			tokens.add(localAnchor);
		}
		if (!cleanName.isBlank()) {
			tokens.add(cleanName);
		}
		if (compactName.length() <= 3 && categoryGroup != null) {
			String hint = switch (categoryGroup) {
				case RESTAURANT -> "맛집";
				case CAFE -> "카페";
				case EXHIBITION -> "전시";
				case ACTIVITY -> "공방";
				default -> "";
			};
			if (!hint.isEmpty() && !cleanName.contains(hint)) {
				tokens.add(hint);
			}
		}
		return String.join(" ", tokens);
	}

	static String buildLocalSearchQuery(
			String areaKeyword,
			PlaceCategoryGroup categoryGroup,
			FoodCategory foodCategory
	) {
		String baseArea = areaKeyword != null ? areaKeyword.trim() : "";
		if (baseArea.isBlank()) {
			return "";
		}
		if (categoryGroup == null) {
			return baseArea + " 데이트";
		}
		String suffix = switch (categoryGroup) {
			case RESTAURANT -> (foodCategory != null && foodCategory != FoodCategory.ETC)
					? foodCategory.getLabel() + " 맛집"
					: "맛집";
			case CAFE -> "감성카페";
			case EXHIBITION -> "전시 미술관";
			case ACTIVITY -> "공방 체험";
			case PARK -> "공원";
			case ETC -> "명소";
		};
		return baseArea + " " + suffix;
	}

	static Optional<NaverQualityResult> evaluateBlogResponse(String placeName, Map<String, Object> body) {
		return evaluateBlogResponse(placeName, null, body, LocalDate.now(SEOUL_ZONE));
	}

	@SuppressWarnings("unchecked")
	static Optional<NaverQualityResult> evaluateBlogResponse(
			String placeName,
			String address,
			Map<String, Object> body,
			LocalDate today
	) {
		if (body == null) {
			return Optional.empty();
		}

		int rawTotal = parseNonNegativeInt(body.get("total"));
		Object rawItemsObj = body.get("items");
		if (!(rawItemsObj instanceof List<?> rawItems) || rawItems.isEmpty()) {
			return Optional.of(new NaverQualityResult(rawTotal, 0, 0.0, 0.0, 0.0));
		}

		List<String> nameTokens = extractNameMatchTokens(placeName);
		boolean shortAmbiguousName = !nameTokens.isEmpty() && nameTokens.getFirst().length() <= 3;
		List<String> addressAnchors = shortAmbiguousName
				? extractAddressMatchAnchors(address)
				: List.of();
		LocalDate recencyCutoff = today.minusDays(RECENCY_WINDOW_DAYS);

		int sampleCount = 0;
		int relevantCount = 0;
		int sponsoredCount = 0;
		int datedRelevantCount = 0;
		int recentCount = 0;

		for (Object rawItem : rawItems) {
			if (!(rawItem instanceof Map<?, ?> rawMap)) {
				continue;
			}
			Map<String, Object> item = (Map<String, Object>) rawMap;
			String title = cleanText(item.get("title"));
			String desc = cleanText(item.get("description"));
			String combined = title + " " + desc;
			if (combined.isBlank()) {
				continue;
			}
			sampleCount++;

			String compactCombined = normalizeCompact(combined);
			boolean nameMatched = nameTokens.isEmpty() || matchesPlaceName(compactCombined, nameTokens);
			boolean anchorMatched = addressAnchors.isEmpty() || matchesAnyAnchor(compactCombined, addressAnchors);
			if (nameMatched && anchorMatched) {
				relevantCount++;
				if (containsSponsoredMarker(combined)) {
					sponsoredCount++;
				}
				LocalDate postDate = parsePostDate(item.get("postdate"));
				if (postDate != null) {
					datedRelevantCount++;
					if (!postDate.isBefore(recencyCutoff)) {
						recentCount++;
					}
				}
			}
		}

		if (sampleCount == 0 || relevantCount == 0) {
			return Optional.of(new NaverQualityResult(rawTotal, 0, 0.0, 0.0, 0.0));
		}

		double relevanceRatio = (double) relevantCount / sampleCount;
		int effectiveCount = (int) Math.round(rawTotal * relevanceRatio);
		double sponsoredRatio = (double) sponsoredCount / relevantCount;
		double recentRatio = datedRelevantCount > 0 ? (double) recentCount / datedRelevantCount : 0.0;

		double purityMultiplier = Math.max(0.25, 1.0 - (sponsoredRatio * 0.75));
		double recencyMultiplier = datedRelevantCount > 0
				? 0.60 + Math.min(1.0, recentRatio / 0.35) * 0.45
				: 1.0;

		double adjustedCount = effectiveCount * purityMultiplier;
		double rawScore = Math.log10(adjustedCount + 1.0) * 22.0 * purityMultiplier * recencyMultiplier;
		double qualityScore = Math.min(100.0, Math.round(rawScore * 10.0) / 10.0);

		return Optional.of(new NaverQualityResult(
				rawTotal,
				effectiveCount,
				Math.round(sponsoredRatio * 1000.0) / 1000.0,
				Math.round(recentRatio * 1000.0) / 1000.0,
				qualityScore
		));
	}

	@SuppressWarnings("unchecked")
	static List<NaverLocalSpot> parseLocalResponse(
			Map<String, Object> body,
			PlaceCategoryGroup preferredGroup,
			FoodCategory requestedFoodCategory
	) {
		if (body == null) {
			return List.of();
		}
		Object rawItemsObj = body.get("items");
		if (!(rawItemsObj instanceof List<?> rawItems) || rawItems.isEmpty()) {
			return List.of();
		}

		List<NaverLocalSpot> spots = new ArrayList<>();
		for (Object rawItem : rawItems) {
			if (!(rawItem instanceof Map<?, ?> rawMap)) {
				continue;
			}
			Map<String, Object> item = (Map<String, Object>) rawMap;
			String name = cleanText(item.get("title"));
			if (name.isBlank()) {
				continue;
			}
			Double lng = parseNaverWgs84Coord(item.get("mapx"), 124.0, 132.0);
			Double lat = parseNaverWgs84Coord(item.get("mapy"), 33.0, 39.0);
			if (lat == null || lng == null) {
				continue;
			}

			String roadAddress = cleanText(item.get("roadAddress"));
			String jibunAddress = cleanText(item.get("address"));
			String address = !roadAddress.isBlank() ? roadAddress : jibunAddress;
			if (address.isBlank()) {
				continue;
			}

			String categoryRaw = cleanText(item.get("category"));
			PlaceCategoryGroup group = DefaultKakaoLocalClient.mapCategoryGroup(null, categoryRaw, preferredGroup);
			if (group == PlaceCategoryGroup.ETC && preferredGroup != null) {
				group = preferredGroup;
			}

			FoodCategory foodCategory = null;
			if (group == PlaceCategoryGroup.RESTAURANT) {
				foodCategory = DefaultKakaoLocalClient.inferFoodCategory(categoryRaw);
				if (foodCategory == FoodCategory.ETC && requestedFoodCategory != null) {
					foodCategory = requestedFoodCategory;
				}
			}

			String subCategory = DefaultKakaoLocalClient.extractLeafSubCategory(categoryRaw);
			String phone = cleanText(item.get("telephone"));
			String placeUrl = cleanText(item.get("link"));
			String desc = cleanText(item.get("description"));
			String summary = !desc.isBlank() ? desc : (subCategory != null ? subCategory : "네이버 지역 인기 장소");

			String signature = name + "|" + Math.round(lat * 10000) + "|" + Math.round(lng * 10000);
			String externalPlaceId = "naver-" + Integer.toUnsignedString(signature.hashCode());

			spots.add(new NaverLocalSpot(
					externalPlaceId,
					name,
					group,
					foodCategory,
					subCategory,
					address,
					lat,
					lng,
					phone.isBlank() ? null : phone,
					placeUrl.isBlank() ? null : placeUrl,
					summary
			));
		}
		return spots;
	}

	private static Double parseNaverWgs84Coord(Object value, double minValid, double maxValid) {
		if (value == null) {
			return null;
		}
		try {
			long raw = Long.parseLong(String.valueOf(value).trim());
			if (raw <= 0) {
				return null;
			}
			double coord = raw / WGS84_SCALE;
			if (coord < minValid || coord > maxValid) {
				return null;
			}
			return coord;
		}
		catch (NumberFormatException ex) {
			return null;
		}
	}

	private static LocalDate parsePostDate(Object value) {
		if (value == null) {
			return null;
		}
		String str = String.valueOf(value).trim();
		if (str.length() != 8) {
			return null;
		}
		try {
			return LocalDate.parse(str, POSTDATE_FORMATTER);
		}
		catch (DateTimeParseException ex) {
			return null;
		}
	}

	private static boolean containsSponsoredMarker(String text) {
		String lower = text.toLowerCase(Locale.ROOT);
		for (String marker : SPONSORED_MARKERS) {
			if (lower.contains(marker.toLowerCase(Locale.ROOT))) {
				return true;
			}
		}
		return false;
	}

	private static boolean matchesPlaceName(String compactCombined, List<String> tokens) {
		if (tokens.isEmpty()) {
			return true;
		}
		if (compactCombined.contains(tokens.getFirst())) {
			return true;
		}
		if (tokens.size() > 1) {
			int matched = 0;
			for (int i = 1; i < tokens.size(); i++) {
				if (compactCombined.contains(tokens.get(i))) {
					matched++;
				}
			}
			return matched >= Math.max(1, tokens.size() - 1);
		}
		return false;
	}

	private static boolean matchesAnyAnchor(String compactCombined, List<String> anchors) {
		for (String anchor : anchors) {
			if (compactCombined.contains(anchor)) {
				return true;
			}
		}
		return false;
	}

	private static List<String> extractNameMatchTokens(String rawName) {
		if (rawName == null || rawName.isBlank()) {
			return List.of();
		}
		String trimmed = rawName.trim();
		String compactFull = normalizeCompact(trimmed);
		List<String> tokens = new ArrayList<>();
		if (!compactFull.isEmpty()) {
			tokens.add(compactFull);
		}
		String[] parts = trimmed.split("\\s+");
		if (parts.length > 1) {
			for (String part : parts) {
				if (part.endsWith("점") && parts.length >= 2 && part.length() <= 5) {
					continue;
				}
				String norm = normalizeCompact(part);
				if (norm.length() >= 2 && !norm.equals(compactFull)) {
					tokens.add(norm);
				}
			}
		}
		return tokens;
	}

	private static String extractLocalAnchorToken(String address) {
		if (address == null || address.isBlank()) {
			return "";
		}
		String[] parts = address.trim().replaceAll("[(),]", " ").split("\\s+");
		// 1) Prefer narrow neighborhood (동/읍/면), e.g., 성수동2가 -> 성수동
		for (String part : parts) {
			if (TOP_LEVEL_REGIONS.contains(part)) {
				continue;
			}
			Matcher dongMatcher = DONG_PATTERN.matcher(part);
			if (dongMatcher.matches()) {
				return dongMatcher.group(1);
			}
			if ((part.endsWith("읍") || part.endsWith("면")) && part.length() >= 2) {
				return part;
			}
		}
		// 2) Fallback to road name (연무장길 / 압구정로)
		for (String part : parts) {
			if (TOP_LEVEL_REGIONS.contains(part)) {
				continue;
			}
			Matcher roadMatcher = ROAD_PATTERN.matcher(part);
			if (roadMatcher.matches()) {
				return roadMatcher.group(1);
			}
		}
		// 3) Fallback to broader 구/군/시
		for (String part : parts) {
			if (TOP_LEVEL_REGIONS.contains(part)) {
				continue;
			}
			if (part.endsWith("구") || part.endsWith("군") || part.endsWith("시")) {
				return part;
			}
		}
		return parts.length >= 2 ? parts[1] : parts[0];
	}

	private static List<String> extractAddressMatchAnchors(String address) {
		if (address == null || address.isBlank()) {
			return List.of();
		}
		Set<String> anchors = new LinkedHashSet<>();
		String[] parts = address.trim().replaceAll("[(),]", " ").split("\\s+");
		for (String part : parts) {
			if (TOP_LEVEL_REGIONS.contains(part)) {
				continue;
			}
			Matcher dongMatcher = DONG_PATTERN.matcher(part);
			if (dongMatcher.matches()) {
				String dong = dongMatcher.group(1);
				anchors.add(normalizeCompact(dong));
				if (dong.length() >= 3) {
					anchors.add(normalizeCompact(dong.substring(0, dong.length() - 1)));
				}
			}
			Matcher roadMatcher = ROAD_PATTERN.matcher(part);
			if (roadMatcher.matches()) {
				String road = roadMatcher.group(1);
				anchors.add(normalizeCompact(road));
				String root = road.replaceAll("(대로|길|로)$", "");
				if (root.length() >= 2) {
					anchors.add(normalizeCompact(root));
				}
			}
			if ((part.endsWith("구") || part.endsWith("군")) && part.length() >= 3) {
				anchors.add(normalizeCompact(part));
				anchors.add(normalizeCompact(part.substring(0, part.length() - 1)));
			}
		}
		return new ArrayList<>(anchors);
	}

	private static String cleanText(Object value) {
		if (value == null) {
			return "";
		}
		String stripped = HTML_TAG_PATTERN.matcher(String.valueOf(value)).replaceAll("");
		return stripped
				.replace("&quot;", "\"")
				.replace("&amp;", "&")
				.replace("&lt;", "<")
				.replace("&gt;", ">")
				.replace("&apos;", "'")
				.trim();
	}

	private static String normalizeCompact(String input) {
		return NON_ALNUM_KO_PATTERN.matcher(input).replaceAll("").toLowerCase(Locale.ROOT);
	}

	private static int parseNonNegativeInt(Object value) {
		if (value == null) {
			return 0;
		}
		try {
			return Math.max(0, Integer.parseInt(String.valueOf(value).trim()));
		}
		catch (NumberFormatException ex) {
			return 0;
		}
	}
}
