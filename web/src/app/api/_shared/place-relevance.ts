export interface PlaceAreaInfo {
  district: string;
  roadOrDong: string;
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
  "가맹점",
  "입점현황",
  "사용처",
  "전체 리스트",
  "등록현황",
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
 * Extracts narrow local area tokens (e.g. sigungu / dong / road name) while
 * deliberately excluding top-level metropolitan names ("인천", "서울") that
 * cause false positives like "인천공항에서 발리 길리...".
 */
export function extractPlaceArea(address: string): PlaceAreaInfo {
  const tokens = address.split(/\s+/).filter(Boolean);
  const district = tokens.length >= 2 ? tokens[1] : "";
  let roadOrDong = "";
  const narrowHints: string[] = [];

  for (const tok of tokens.slice(1, 4)) {
    if (/^\d+(-\d+)?$/.test(tok)) continue;
    const roadBase = tok.replace(/\d+번길$/, "").replace(/(로|길)$/, "").trim();
    const adminBase = tok
      .replace(/(시|구|군|동|읍|면|\d+가)$/, "")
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

  return {
    district,
    roadOrDong,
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
): boolean {
  const addrAndName = `${address} ${placeName}`;
  const cleanedText = stripHtmlAndEntities(text);

  // Reject explicit other branch suffixes like "무실본점", "강남점" not matching this place
  const branchMatches = cleanedText.match(/[가-힣]{2,6}(본점|지점|\d+호점)/g) ?? [];
  for (const b of branchMatches) {
    if (!addrAndName.includes(b)) {
      return true;
    }
  }

  for (const marker of OTHER_REGION_MARKERS) {
    if (cleanedText.includes(marker) && !addrAndName.includes(marker)) {
      return true;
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
}: {
  placeName: string;
  address: string;
  text: string;
  categoryGroup?: string;
  foodCategory?: string;
  subCategory?: string;
}): boolean {
  const cleanName = cleanPlaceName(placeName);
  const cleanNameNorm = normalizeAlnumKo(cleanName);
  const textNorm = normalizeAlnumKo(text);

  if (cleanNameNorm.length >= 2 && !textNorm.includes(cleanNameNorm)) {
    return false;
  }
  if (isOffTopicNoise(text, cleanNameNorm)) {
    return false;
  }
  if (hasConflictingRegionOrBranch(text, address, placeName)) {
    return false;
  }

  const area = extractPlaceArea(address);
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

