import { cacheLife } from "next/cache";
import { readServerSecret } from "@/shared/server/root-env";
import {
  cleanPlaceName,
  extractPlaceArea,
  hasConflictingRegionOrBranch,
  hasNarrowRegionMatch,
  isOffTopicNoise,
  isSponsoredText,
  isStrictRelevantText,
  normalizeAlnumKo,
  stripHtmlAndEntities,
  type PlaceAreaInfo,
} from "@/app/api/_shared/place-relevance";

export interface PlacePhotoItem {
  url: string;
  thumbnailUrl: string;
  source: "KAKAO" | "CURATED" | "TOUR_API";
  caption?: string;
}

interface KakaoImageDocument {
  collection?: string;
  thumbnail_url?: string;
  image_url?: string;
  width?: number;
  height?: number;
  display_sitename?: string;
  doc_url?: string;
}

interface KakaoImageSearchResponse {
  documents?: KakaoImageDocument[];
}

interface NaverImageItem {
  title?: string;
  link?: string;
  thumbnail?: string;
  sizewidth?: string;
  sizeheight?: string;
}

interface NaverImageSearchResponse {
  items?: NaverImageItem[];
}

interface NaverBlogSearchItem {
  title?: string;
  link?: string;
  description?: string;
}

interface NaverBlogSearchResponse {
  items?: NaverBlogSearchItem[];
}

interface ScoredPhoto {
  score: number;
  item: PlacePhotoItem;
}

const CATEGORY_CURATED_PHOTOS: Record<string, string[]> = {
  RESTAURANT: [
    "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80",
  ],
  CAFE: [
    "https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1559925393-8be0ec4767c8?auto=format&fit=crop&w=800&q=80",
  ],
  EXHIBITION: [
    "https://images.unsplash.com/photo-1561214115-f2f134cc4912?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1518998053901-5348d3961a04?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1536924940846-227afb31e2a5?auto=format&fit=crop&w=800&q=80",
  ],
  ACTIVITY: [
    "https://images.unsplash.com/photo-1528722828814-77b9b83aafb2?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=800&q=80",
  ],
  PARK: [
    "https://images.unsplash.com/photo-1519331379826-f10be5486c6f?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80",
  ],
  FOOD_일식: [
    "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1611143669185-af224c5e3252?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=800&q=80",
  ],
  FOOD_양식: [
    "https://images.unsplash.com/photo-1551183053-bf91a1d81141?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80",
  ],
  FOOD_한식: [
    "https://images.unsplash.com/photo-1590301157890-4810ed352733?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1498654896293-37aacf113fd9?auto=format&fit=crop&w=800&q=80",
  ],
  FOOD_고기: [
    "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=800&q=80",
    "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=800&q=80",
  ],
};

const BLOCKED_URL_PATTERNS = [
  "alba.kr",
  "albamon.com",
  "saramin.co.kr",
  "jobkorea.co.kr",
  "storep-phinf.pstatic.net",
  "gfmarket.phinf",
  "dthumb-phinf.pstatic.net",
  "map.pstatic.net",
  "simg.pstatic.net",
  "ssl.pstatic.net/static",
  "musinsa.com",
  "coupangcdn.com",
  "gmarket.co.kr",
  "11st.co.kr",
  "smartstore",
  "dq-files.gcdn.ntruss.com",
  "ucloudbiz.olleh.com",
  "zumst.com",
  "imgnews.naver.net",
  "cafe.daum.net",
  "trvl-media.com",
  "withstatic.com",
  "wishbeen",
  "inven.co.kr",
  "emoticon",
  "sticker",
  "ogq_",
  "favicon",
];

const TRUSTED_PLACE_DOMAINS = [
  "ldb-phinf.pstatic.net",
  "d12zq4w4guyljn.cloudfront.net",
  "img.siksinhot.com",
  "pup-post-phinf.pstatic.net",
  "catchtable",
  "mangoplate",
  "bluer.co.kr",
];

function isBlockedUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (!lower.startsWith("http")) return true;
  if (/\.(gif|svg)(\?|$)/i.test(lower)) return true;
  return BLOCKED_URL_PATTERNS.some((pat) => lower.includes(pat));
}

function isTrustedPlaceUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return TRUSTED_PLACE_DOMAINS.some((dom) => lower.includes(dom));
}

function extractNaverBlogKey(url: string): string | null {
  const m = url.match(/blog\.naver\.com\/([^/?#]+)\/(\d+)/i);
  return m ? `${m[1].toLowerCase()}/${m[2]}` : null;
}

async function fetchVerifiedNaverBlogKeys(
  clientId: string,
  clientSecret: string,
  query: string,
  placeName: string,
  address: string,
  categoryGroup: string,
  foodCategory?: string,
  subCategory?: string,
): Promise<Set<string>> {
  const keys = new Set<string>();
  try {
    const params = new URLSearchParams({
      query: `${query} 후기`,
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
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!res.ok) return keys;
    const data = (await res.json()) as NaverBlogSearchResponse;
    for (const item of data.items ?? []) {
      const combined = stripHtmlAndEntities(
        `${item.title ?? ""} ${item.description ?? ""}`,
      );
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
      const key = extractNaverBlogKey(item.link ?? "");
      if (key) keys.add(key);
    }
  } catch {
    // Ignore blog cross-check failure
  }
  return keys;
}

async function fetchNaverVerifiedPhotos({
  clientId,
  clientSecret,
  queries,
  placeName,
  cleanNameNorm,
  address,
  area,
}: {
  clientId: string;
  clientSecret: string;
  queries: string[];
  placeName: string;
  cleanNameNorm: string;
  address: string;
  area: PlaceAreaInfo;
}): Promise<ScoredPhoto[]> {
  const results: ScoredPhoto[] = [];

  const responses = await Promise.all(
    queries.map(async (query) => {
      try {
        const params = new URLSearchParams({
          query,
          sort: "sim",
          display: "15",
        });
        const res = await fetch(
          `https://openapi.naver.com/v1/search/image?${params.toString()}`,
          {
            headers: {
              "X-Naver-Client-Id": clientId,
              "X-Naver-Client-Secret": clientSecret,
            },
            signal: AbortSignal.timeout(3200),
          },
        );
        if (!res.ok) return [] as NaverImageItem[];
        const data = (await res.json()) as NaverImageSearchResponse;
        return Array.isArray(data.items) ? data.items : [];
      } catch {
        return [] as NaverImageItem[];
      }
    }),
  );

  for (const items of responses) {
    for (const item of items) {
      const link = (item.link ?? "").trim();
      const thumb = (item.thumbnail ?? "").trim() || link;
      const title = stripHtmlAndEntities(item.title ?? "");
      const width = Number(item.sizewidth ?? 0);
      const height = Number(item.sizeheight ?? 0);

      if (isBlockedUrl(link)) continue;
      if (isSponsoredText(title) || isOffTopicNoise(title, cleanNameNorm)) {
        continue;
      }
      if (hasConflictingRegionOrBranch(title, address, placeName)) continue;
      if (width < 360 || height < 270) continue;
      if (Math.max(width / height, height / width) > 2.2) continue;

      const titleNorm = normalizeAlnumKo(title);
      if (cleanNameNorm.length >= 2 && !titleNorm.includes(cleanNameNorm)) {
        continue;
      }

      const trusted = isTrustedPlaceUrl(link);
      const narrowRegionMatch = hasNarrowRegionMatch(titleNorm, area);

      // Short/common names (<= 4 chars like "길리", "소운") MUST carry a narrow local area token
      // even on trusted domains so overseas/other-city spots ("길리섬", "길리 무실본점") are rejected.
      if (cleanNameNorm.length <= 4 && !narrowRegionMatch) {
        continue;
      }
      if (!trusted && !narrowRegionMatch && cleanNameNorm.length <= 6) {
        continue;
      }

      const score =
        (trusted ? 5 : 1) +
        (narrowRegionMatch ? 3 : 0) +
        (width >= 600 ? 1 : 0);

      results.push({
        score,
        item: {
          url: link,
          thumbnailUrl: thumb,
          source: "KAKAO",
          caption: title || undefined,
        },
      });
    }
  }

  return results;
}

async function fetchKakaoVerifiedPhotos(
  apiKey: string,
  query: string,
  verifiedBlogKeys: Set<string>,
  requireVerifiedBlogOnly: boolean,
): Promise<ScoredPhoto[]> {
  const results: ScoredPhoto[] = [];
  try {
    const params = new URLSearchParams({
      query,
      sort: "accuracy",
      page: "1",
      size: "15",
    });

    const res = await fetch(
      `https://dapi.kakao.com/v2/search/image?${params.toString()}`,
      {
        headers: { Authorization: `KakaoAK ${apiKey}` },
        signal: AbortSignal.timeout(3500),
      },
    );

    if (!res.ok) return results;

    const data = (await res.json()) as KakaoImageSearchResponse;
    const docs = Array.isArray(data.documents) ? data.documents : [];

    for (const doc of docs) {
      const imgUrl = (doc.image_url ?? "").trim();
      const docUrl = (doc.doc_url ?? "").trim();
      const width = Number(doc.width ?? 0);
      const height = Number(doc.height ?? 0);

      if (isBlockedUrl(imgUrl) || isBlockedUrl(docUrl)) continue;
      if (doc.collection === "news" || doc.collection === "cafe") continue;
      if (width < 360 || height < 270) continue;
      if (Math.max(width / height, height / width) > 2.0) continue;

      const trusted = isTrustedPlaceUrl(imgUrl) || isTrustedPlaceUrl(docUrl);
      const blogKey = extractNaverBlogKey(docUrl);
      const verifiedBlog = Boolean(blogKey && verifiedBlogKeys.has(blogKey));

      if (requireVerifiedBlogOnly && !verifiedBlog) continue;
      if (!trusted && !verifiedBlog) continue;

      results.push({
        score: trusted ? 5 : 4,
        item: {
          url: imgUrl,
          thumbnailUrl: doc.thumbnail_url || imgUrl,
          source: "KAKAO",
          caption: doc.display_sitename,
        },
      });
    }
  } catch {
    // Ignore Kakao image fetch failure
  }
  return results;
}

async function getCachedPlacePhotos(
  placeName: string,
  address: string,
  categoryGroup: string,
  foodCategory?: string,
  subCategory?: string,
): Promise<PlacePhotoItem[]> {
  "use cache";
  cacheLife("hours");

  const kakaoKey = readServerSecret(
    "KAKAO_REST_API_KEY",
    "KAKAO_CLIENT_ID",
    "NEXT_PUBLIC_KAKAO_CLIENT_ID",
  );
  const naverId = readServerSecret("NAVER_CLIENT_ID");
  const naverSecret = readServerSecret("NAVER_CLIENT_SECRET");

  const cleanName = cleanPlaceName(placeName);
  const cleanNameNorm = normalizeAlnumKo(cleanName);
  const area = extractPlaceArea(address);
  const primaryQuery = area.district
    ? `${area.district} ${cleanName}`
    : cleanName;
  const subHint = subCategory || foodCategory || "";
  const secondaryQuery = subHint ? `${primaryQuery} ${subHint}` : primaryQuery;
  const naverQueries = Array.from(new Set([primaryQuery, secondaryQuery]));

  const verifiedBlogKeys =
    naverId && naverSecret
      ? await fetchVerifiedNaverBlogKeys(
          naverId,
          naverSecret,
          primaryQuery,
          placeName,
          address,
          categoryGroup,
          foodCategory,
          subCategory,
        )
      : new Set<string>();

  const [naverScored, kakaoScored] = await Promise.all([
    naverId && naverSecret
      ? fetchNaverVerifiedPhotos({
          clientId: naverId,
          clientSecret: naverSecret,
          queries: naverQueries,
          placeName,
          cleanNameNorm,
          address,
          area,
        })
      : Promise.resolve([]),
    kakaoKey
      ? fetchKakaoVerifiedPhotos(
          kakaoKey,
          primaryQuery,
          verifiedBlogKeys,
          cleanNameNorm.length <= 4,
        )
      : Promise.resolve([]),
  ]);

  const combinedScored = [...naverScored, ...kakaoScored].sort(
    (a, b) => b.score - a.score,
  );

  const uniqueVerified: PlacePhotoItem[] = [];
  const seenUrls = new Set<string>();
  for (const entry of combinedScored) {
    if (seenUrls.has(entry.item.url)) continue;
    seenUrls.add(entry.item.url);
    uniqueVerified.push(entry.item);
    if (uniqueVerified.length >= 6) break;
  }

  if (uniqueVerified.length > 0) {
    return uniqueVerified;
  }

  const curatedKey = foodCategory
    ? `FOOD_${foodCategory}`
    : categoryGroup || "RESTAURANT";
  const curatedList =
    CATEGORY_CURATED_PHOTOS[curatedKey] ?? CATEGORY_CURATED_PHOTOS.RESTAURANT;

  return curatedList.slice(0, 3).map((url) => ({
    url,
    thumbnailUrl: url,
    source: "CURATED" as const,
    caption: foodCategory ? `${foodCategory} 추천` : placeName,
  }));
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name")?.trim();
  const address = searchParams.get("address")?.trim() || "";
  const category = searchParams.get("category")?.trim() || "RESTAURANT";
  const foodCategory = searchParams.get("foodCategory")?.trim() || undefined;
  const subCategory = searchParams.get("subCategory")?.trim() || undefined;

  if (!name) {
    return Response.json({ photos: [] }, { status: 400 });
  }

  try {
    const photos = await getCachedPlacePhotos(
      name,
      address,
      category,
      foodCategory,
      subCategory,
    );
    return Response.json({ photos });
  } catch {
    return Response.json({ photos: [] });
  }
}
