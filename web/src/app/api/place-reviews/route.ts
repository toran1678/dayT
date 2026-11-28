import { cacheLife } from "next/cache";
import { readServerSecret } from "@/shared/server/root-env";

export interface PlaceReviewItem {
  title: string;
  excerpt: string;
  link: string;
  bloggerName: string;
  postDate: string;
}

interface NaverBlogSearchItem {
  title?: string;
  link?: string;
  description?: string;
  bloggername?: string;
  postdate?: string;
}

interface NaverBlogSearchResponse {
  items?: NaverBlogSearchItem[];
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
  "강남맛집",
  "체리뷰",
  "파블로",
  "놀러와체험단",
  "제품만을",
];

const VIBE_HIGHLIGHT_RULES: ReadonlyArray<{
  label: string;
  patterns: readonly string[];
}> = [
  { label: "분위기 좋음", patterns: ["분위기", "감성", "인테리어", "무드", "아늑"] },
  { label: "디저트 추천", patterns: ["디저트", "케이크", "타르트", "베이커리", "구움과자"] },
  { label: "웨이팅 참고", patterns: ["웨이팅", "대기", "줄 서", "오픈런"] },
  { label: "주차 가능", patterns: ["주차", "발렛", "주차장"] },
  { label: "대화·조용함", patterns: ["조용", "대화하기", "쾌적", "좌석 간격"] },
  { label: "가성비", patterns: ["가성비", "푸짐", "합리적", "양도 많"] },
  { label: "친절함", patterns: ["친절", "사장님", "응대"] },
  { label: "뷰·야외석", patterns: ["테라스", "루프탑", "통창", "채광", "야외석", "뷰"] },
];

function stripHtmlAndEntities(raw: string): string {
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

function isSponsored(text: string): boolean {
  const lowered = text.toLowerCase();
  return SPONSORED_MARKERS.some((marker) => lowered.includes(marker));
}

function isRelevantToPlace(placeName: string, combinedText: string): boolean {
  const cleanedName = placeName.replace(/[^0-9a-zA-Z가-힣\s]/g, " ").trim();
  const compactName = cleanedName.replace(/\s+/g, "");
  const compactText = combinedText.replace(/[^0-9a-zA-Z가-힣]/g, "");
  if (compactName.length >= 2 && compactText.includes(compactName)) {
    return true;
  }
  const tokens = cleanedName.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return true;
  return tokens.some((token) => compactText.includes(token));
}

function formatNaverDate(raw?: string): string {
  if (!raw || !/^\d{8}$/.test(raw)) return "";
  return `${raw.slice(0, 4)}.${raw.slice(4, 6)}.${raw.slice(6, 8)}`;
}

function extractRuleHighlights(reviews: PlaceReviewItem[]): string[] {
  const corpus = reviews.map((r) => `${r.title} ${r.excerpt}`).join(" ");
  const matched: string[] = [];
  for (const rule of VIBE_HIGHLIGHT_RULES) {
    if (rule.patterns.some((pat) => corpus.includes(pat))) {
      matched.push(rule.label);
    }
    if (matched.length >= 4) break;
  }
  return matched;
}

async function getCachedPlaceReviews(
  placeName: string,
  address: string,
): Promise<{ reviews: PlaceReviewItem[]; highlights: string[] }> {
  "use cache";
  cacheLife("hours");

  const clientId = readServerSecret("NAVER_CLIENT_ID");
  const clientSecret = readServerSecret("NAVER_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return { reviews: [], highlights: [] };
  }

  const addressTokens = address.split(/\s+/).filter(Boolean);
  const district = addressTokens.length >= 2 ? addressTokens[1] : "";
  const query = district ? `${district} ${placeName} 후기` : `${placeName} 후기`;

  try {
    const params = new URLSearchParams({
      query,
      display: "10",
      sort: "sim",
    });

    const res = await fetch(
      `https://openapi.naver.com/v1/search/blog.json?${params.toString()}`,
      {
        headers: {
          "X-Naver-Client-Id": clientId,
          "X-Naver-Client-Secret": clientSecret,
        },
        signal: AbortSignal.timeout(3500),
      },
    );

    if (!res.ok) {
      return { reviews: [], highlights: [] };
    }

    const data = (await res.json()) as NaverBlogSearchResponse;
    const rawItems = Array.isArray(data.items) ? data.items : [];

    const organic: PlaceReviewItem[] = [];
    for (const item of rawItems) {
      const title = stripHtmlAndEntities(item.title ?? "");
      const excerpt = stripHtmlAndEntities(item.description ?? "");
      const link = (item.link ?? "").trim();
      const combined = `${title} ${excerpt}`.trim();

      if (!title || !excerpt || !link.startsWith("http")) continue;
      if (isSponsored(combined)) continue;
      if (!isRelevantToPlace(placeName, combined)) continue;

      organic.push({
        title,
        excerpt,
        link,
        bloggerName: stripHtmlAndEntities(item.bloggername ?? "네이버 블로그"),
        postDate: formatNaverDate(item.postdate),
      });

      if (organic.length >= 3) break;
    }

    return {
      reviews: organic,
      highlights: extractRuleHighlights(organic),
    };
  } catch {
    return { reviews: [], highlights: [] };
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name")?.trim();
  const address = searchParams.get("address")?.trim() || "";

  if (!name) {
    return Response.json({ reviews: [], highlights: [] }, { status: 400 });
  }

  const data = await getCachedPlaceReviews(name, address);
  return Response.json(data);
}

