export interface PlaceAreaInfo {
  district: string;
  roadOrDong: string;
  primaryDong: string;
  narrowHints: string[];
}

const SPONSORED_MARKERS = [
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
  "체리뷰",
  "파블로",
  "놀러와체험단",
  "제품만을",
];

const OFF_TOPIC_NOISE_KEYWORDS = [
  // Jobs / shopping / ads
  "알바",
  "구인",
  "구직",
  "채용",
  "캠페인",
  "쇼핑",
  "쿠팡",
  "할인코드",
  "중고",
  // Finance / stock / directory dumps / encyclopedias
  "주식",
  "주식토론",
  "주주",
  "대량거래",
  "코스닥",
  "시노펙스",
  "일반음식점",
  "요식업 중앙회",
  "업소현황",
  "신규 음식점",
  "가맹점",
  "입점현황",
  "사용처",
  "전체 리스트",
  "등록현황",
  "현황 리스트",
  "추천 리스트",
  "뉴스몰아보기",
  "체육쿠폰",
  "환급대상",
  "최근 수정 시각",
  "고구려",
  "특수전전단",
  // Overseas travel / resort homonyms (e.g. Gili Islands in Indonesia)
  "발리",
  "인도네시아",
  "롬복",
  "트라왕안",
  "메노",
  "방갈로",
  "해외여행",
  "동남아",
  "스노클링",
  "다이빙",
  "배편",
  // Pet / military homonyms (e.g. ghillie suit)
  "길리슈트",
  "강아지 미용",
  "강아지미용",
  "애견미용",
  "애견샵",
  "동물병원",
];

const COMPOUND_FALSE_POSITIVE_SUFFIXES = [
  "자동차",
  "슈트",
  "대학",
  "섬",
  "메노",
  "트라왕안",
  "비치",
];

const OTHER_REGION_MARKERS = [
  "서울",
  "부산",
  "대구",
  "대전",
  "광주",
  "울산",
  "세종",
  "제주",
  "수원",
  "성남",
  "용인",
  "원주",
  "춘천",
  "강릉",
  "청주",
  "천안",
  "전주",
  "포항",
  "창원",
  "영덕",
  "홍대",
  "종로",
  "강남",
  "서초",
  "마포",
  "성수",
  "해운대",
  "서면",
  "동성로",
];

const CATEGORY_CONTEXT_KEYWORDS: Record<string, string[]> = {
  CAFE: [
    "카페",
    "커피",
    "디저트",
    "케이크",
    "베이커리",
    "아메리카노",
    "라떼",
    "음료",
    "마카롱",
    "구움과자",
    "브런치",
    "매장",
    "사장님",
    "메뉴",
    "분위기",
  ],
  RESTAURANT: [
    "맛집",
    "식당",
    "음식",
    "메뉴",
    "주문",
    "식사",
    "점심",
    "저녁",
    "고기",
    "요리",
    "사장님",
    "매장",
    "가게",
    "웨이팅",
  ],
  EXHIBITION: ["전시", "미술관", "박물관", "갤러리", "공연", "작품", "관람", "티켓"],
  ACTIVITY: ["체험", "공방", "클래스", "방탈출", "보드게임", "볼링", "예약", "이용"],
  PARK: ["공원", "산책", "산책로", "풍경", "주차", "나들이", "야외"],
  ETC: ["방문", "후기", "추천", "위치", "영업시간", "주차"],
};

export function stripHtmlAndEntities(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanPlaceName(name: string): string {
  const stripped = name
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+\d+호점$/g, "")
    .replace(/\s+(본점|직영점|지점|매점)$/g, "")
    .trim();
  return stripped || name.trim();
}

export function normalizeAlnumKo(text: string): string {
  return text.replace(/[^0-9a-zA-Z가-힣]/g, "").toLowerCase();
}

/**
 * Resolves legal/administrative dong names (e.g. "선학동") from coordinates using
 * Kakao's free coord2regioncode API when road-name addresses omit the dong.
 */
export async function resolveLocalDongs(
  kakaoKey: string | null | undefined,
  lat?: number,
  lng?: number,
): Promise<string[]> {
  if (!kakaoKey || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return [];
  }
  try {
    const res = await fetch(
      `https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${lng}&y=${lat}`,
      {
        headers: { Authorization: `KakaoAK ${kakaoKey}` },
        signal: AbortSignal.timeout(2200),
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      documents?: Array<{ region_3depth_name?: string }>;
    };
    const dongs = new Set<string>();
    for (const doc of data.documents ?? []) {
      const dong = doc.region_3depth_name?.trim();
      if (dong && dong.length >= 2) {
        dongs.add(dong);
      }
    }
    return Array.from(dongs);
  } catch {
    return [];
  }
}

/**
 * Generates clean spacing & administrative-alias variants for matching names
 * (e.g. "카페D플라워" -> "카페 D플라워", "인천광역시립박물관" -> "인천시립박물관").
 */
export function buildPlaceNameSearchVariants(cleanName: string): string[] {
  const spaced = cleanName
    .replace(/([가-힣])([A-Za-z0-9])/g, "$1 $2")
    .replace(/([A-Za-z0-9])([가-힣])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  const metroShortened = cleanName
    .replace(/(광역시|특별시|특별자치시|특별자치도)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(new Set([cleanName, spaced, metroShortened].filter(Boolean)));
}

/**
 * Returns normalized name aliases used during text matching so official names
 * like "인천광역시립박물관" also match common usage "인천시립박물관".
 */
export function buildNormalizedNameAliases(cleanName: string): string[] {
  return Array.from(
    new Set(
      buildPlaceNameSearchVariants(cleanName)
        .map((v) => normalizeAlnumKo(v))
        .filter((v) => v.length >= 2),
    ),
  );
}

/**
 * Checks whether a short place name (<= 3 chars) appears as a standalone name rather
 * than a substring inside a different store/noun (e.g. "소운" inside "소운당").
 */
export function containsStandaloneShortName(
  text: string,
  cleanName: string,
): boolean {
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?:^|[^0-9a-zA-Z가-힣])${escaped}(?:$|[^0-9a-zA-Z가-힣]|(?:에서|으로|까지|부터|은|는|이|가|을|를|의|에|도|로|와|과|랑|만|야|아|점|카페|식당|집)(?:$|[^0-9a-zA-Z가-힣]))`,
    "i",
  );
  return pattern.test(text);
}

/**
 * Extracts narrow local area tokens (e.g. sigungu / dong / road name) while
 * deliberately excluding top-level metropolitan names ("인천", "서울") that
 * cause false positives like "인천공항에서 발리 길리...".
 */
export function extractPlaceArea(
  address: string,
  extraDongs: string[] = [],
): PlaceAreaInfo {
  const tokens = address.split(/\s+/).filter(Boolean);
  const district = tokens.length >= 2 ? tokens[1] : "";
  let roadOrDong = "";
  const narrowHints: string[] = [];

  const allLocalTokens = [...tokens.slice(1, 4), ...extraDongs];
  for (const tok of allLocalTokens) {
    if (/^\d+(-\d+)?$/.test(tok)) continue;
    const roadBase = tok.replace(/\d+번길$/, "").replace(/(로|길)$/, "").trim();
    const adminBase = tok
      .replace(/(시|구|군|동|읍|면|\d+가)$/, "")
      .replace(/\d+$/, "")
      .trim();

    for (const candidate of [tok, roadBase, adminBase]) {
      const norm = normalizeAlnumKo(candidate);
      if (norm.length >= 2) {
        narrowHints.push(norm);
        if (!roadOrDong && tok !== district) {
          roadOrDong = tok;
        }
      }
    }
  }

  const primaryDong =
    extraDongs[0] ??
    tokens.slice(2, 4).find((t) => /(동|읍|면|\d+가)$/.test(t)) ??
    "";

  return {
    district,
    roadOrDong,
    primaryDong,
    narrowHints: Array.from(new Set(narrowHints)),
  };
}

export function isSponsoredText(text: string): boolean {
  const lowered = text.toLowerCase();
  return SPONSORED_MARKERS.some((marker) => lowered.includes(marker));
}

export function isOffTopicNoise(text: string, cleanNameNorm: string): boolean {
  const lowered = text.toLowerCase();
  if (OFF_TOPIC_NOISE_KEYWORDS.some((kw) => lowered.includes(kw))) {
    return true;
  }
  if (cleanNameNorm.length >= 2 && cleanNameNorm.length <= 4) {
    const textNorm = normalizeAlnumKo(text);
    for (const suffix of COMPOUND_FALSE_POSITIVE_SUFFIXES) {
      if (textNorm.includes(`${cleanNameNorm}${suffix}`)) {
        return true;
      }
    }
  }
  return false;
}

export function hasConflictingRegionOrBranch(
  text: string,
  address: string,
  placeName: string,
  extraDongs: string[] = [],
): boolean {
  const addrAndName = `${address} ${placeName}`;
  const cleanedText = stripHtmlAndEntities(text);
  const textNorm = normalizeAlnumKo(cleanedText);
  const area = extractPlaceArea(address, extraDongs);
  const hasLocalAreaAnchor =
    area.narrowHints.length > 0 && hasNarrowRegionMatch(textNorm, area);

  // Reject explicit other branch suffixes like "무실본점", "강남점" not matching this place
  const branchMatches = cleanedText.match(/[가-힣]{2,6}(본점|지점|\d+호점)/g) ?? [];
  for (const b of branchMatches) {
    if (!addrAndName.includes(b)) {
      return true;
    }
  }

  // Only reject other-city keywords when the text lacks a matching local neighborhood anchor
  // (avoids dropping valid posts like "서울 근교 나들이 송도 트라이보울").
  if (!hasLocalAreaAnchor) {
    for (const marker of OTHER_REGION_MARKERS) {
      if (cleanedText.includes(marker) && !addrAndName.includes(marker)) {
        return true;
      }
    }
  }
  return false;
}

export function hasNarrowRegionMatch(
  textNorm: string,
  area: PlaceAreaInfo,
): boolean {
  if (area.narrowHints.length === 0) return true;
  return area.narrowHints.some((hint) => textNorm.includes(hint));
}

export function matchesCategoryContext(
  text: string,
  categoryGroup?: string,
  foodCategory?: string,
  subCategory?: string,
): boolean {
  const lowered = text.toLowerCase();
  if (subCategory && lowered.includes(subCategory.toLowerCase())) {
    return true;
  }
  if (foodCategory && lowered.includes(foodCategory.toLowerCase())) {
    return true;
  }
  const pool =
    CATEGORY_CONTEXT_KEYWORDS[categoryGroup ?? "ETC"] ??
    CATEGORY_CONTEXT_KEYWORDS.ETC;
  return pool.some((kw) => lowered.includes(kw));
}

export function isStrictRelevantText({
  placeName,
  address,
  text,
  categoryGroup,
  foodCategory,
  subCategory,
  extraDongs = [],
}: {
  placeName: string;
  address: string;
  text: string;
  categoryGroup?: string;
  foodCategory?: string;
  subCategory?: string;
  extraDongs?: string[];
}): boolean {
  const cleanName = cleanPlaceName(placeName);
  const cleanNameNorm = normalizeAlnumKo(cleanName);
  const nameAliases = buildNormalizedNameAliases(cleanName);
  const textNorm = normalizeAlnumKo(text);

  if (
    nameAliases.length > 0 &&
    !nameAliases.some((alias) => textNorm.includes(alias))
  ) {
    return false;
  }
  if (
    cleanNameNorm.length >= 2 &&
    cleanNameNorm.length <= 3 &&
    !containsStandaloneShortName(text, cleanName)
  ) {
    return false;
  }
  if (isOffTopicNoise(text, cleanNameNorm)) {
    return false;
  }
  if (hasConflictingRegionOrBranch(text, address, placeName, extraDongs)) {
    return false;
  }

  const area = extractPlaceArea(address, extraDongs);
  const narrowMatched = hasNarrowRegionMatch(textNorm, area);

  // Short/ambiguous names (<= 4 chars like "길리", "소운") require BOTH local area + category context
  if (cleanNameNorm.length <= 4) {
    if (!narrowMatched) return false;
    if (
      !matchesCategoryContext(text, categoryGroup, foodCategory, subCategory)
    ) {
      return false;
    }
  }

  return true;
}

