import { cacheLife } from "next/cache";
import { readServerSecret } from "@/shared/server/root-env";
import {
  cleanPlaceName,
  extractPlaceArea,
  isSponsoredText,
  isStrictRelevantText,
  stripHtmlAndEntities,
} from "@/app/api/_shared/place-relevance";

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
  categoryGroup?: string,
  foodCategory?: string,
  subCategory?: string,
): Promise<{ reviews: PlaceReviewItem[]; highlights: string[] }> {
  "use cache";
  cacheLife("hours");

  const clientId = readServerSecret("NAVER_CLIENT_ID");
  const clientSecret = readServerSecret("NAVER_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    return { reviews: [], highlights: [] };
  }

  const cleanName = cleanPlaceName(placeName);
  const area = extractPlaceArea(address);
  const hint = subCategory || foodCategory || (categoryGroup === "CAFE" ? "카페" : "");
  const primaryQuery = area.district
    ? `${area.district} ${cleanName} 후기`
    : `${cleanName} 후기`;
  const secondaryQuery =
    hint && area.district
      ? `${area.district} ${cleanName} ${hint} 후기`
      : null;

  try {
    const queries = secondaryQuery
      ? [primaryQuery, secondaryQuery]
      : [primaryQuery];

    const responses = await Promise.all(
      queries.map(async (query) => {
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
        if (!res.ok) return [] as NaverBlogSearchItem[];
        const data = (await res.json()) as NaverBlogSearchResponse;
        return Array.isArray(data.items) ? data.items : [];
      }),
    );

    const organic: PlaceReviewItem[] = [];
    const seenLinks = new Set<string>();

    for (const rawItems of responses) {
      for (const item of rawItems) {
        const title = stripHtmlAndEntities(item.title ?? "");
        const excerpt = stripHtmlAndEntities(item.description ?? "");
        const link = (item.link ?? "").trim();
        const combined = `${title} ${excerpt}`.trim();

        if (!title || !excerpt || !link.startsWith("http")) continue;
        if (seenLinks.has(link)) continue;
        if (isSponsoredText(combined)) continue;
        if (
          !isStrictRelevantText({
            placeName,
            address,
            text: combined,
            categoryGroup,
            foodCategory,
            subCategory,
          })
        ) {
          continue;
        }

        seenLinks.add(link);
        organic.push({
          title,
          excerpt,
          link,
          bloggerName: stripHtmlAndEntities(item.bloggername ?? "네이버 블로그"),
          postDate: formatNaverDate(item.postdate),
        });

        if (organic.length >= 3) break;
      }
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
  const category = searchParams.get("category")?.trim() || undefined;
  const foodCategory = searchParams.get("foodCategory")?.trim() || undefined;
  const subCategory = searchParams.get("subCategory")?.trim() || undefined;

  if (!name) {
    return Response.json({ reviews: [], highlights: [] }, { status: 400 });
  }

  try {
    const result = await getCachedPlaceReviews(
      name,
      address,
      category,
      foodCategory,
      subCategory,
    );
    return Response.json(result);
  } catch {
    return Response.json({ reviews: [], highlights: [] });
  }
}
