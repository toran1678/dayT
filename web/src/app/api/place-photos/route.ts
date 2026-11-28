import { cacheLife } from "next/cache";
import { readServerSecret } from "@/shared/server/root-env";
import {
  buildPlaceNameSearchVariants,
  cleanPlaceName,
  containsStandaloneShortName,
  extractPlaceArea,
  hasConflictingRegionOrBranch,
  hasNarrowRegionMatch,
  isOffTopicNoise,
  isSponsoredText,
  isStrictRelevantText,
  normalizeAlnumKo,
  resolveLocalDongs,
  stripHtmlAndEntities,
  type PlaceAreaInfo,
} from "@/app/api/_shared/place-relevance";

export interface PlacePhotoItem {
  url: string;
  thumbnailUrl: string;
  source: "KAKAO" | "NAVER" | "TOUR_API";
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
  "shop-phinf.pstatic.net",
  "shop1.phinf.naver.net",
  "shop2.phinf.naver.net",
  "shopping-phinf.pstatic.net",
  "feelway.com",
  "artbox.co.kr",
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
  queries: string[],
  placeName: string,
  address: string,
  categoryGroup: string,
  foodCategory?: string,
  subCategory?: string,
  extraDongs: string[] = [],
): Promise<Set<string>> {
  const keys = new Set<string>();
  const responses = await Promise.all(
    queries.map(async (query) => {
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
            signal: AbortSignal.timeout(3000),
          },
        );
        if (!res.ok) return [] as NaverBlogSearchItem[];
        const data = (await res.json()) as NaverBlogSearchResponse;
        return Array.isArray(data.items) ? data.items : [];
      } catch {
        return [] as NaverBlogSearchItem[];
      }
    }),
  );

  for (const items of responses) {
    for (const item of items) {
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
          extraDongs,
        })
      ) {
        continue;
      }
      const key = extractNaverBlogKey(item.link ?? "");
      if (key) keys.add(key);
    }
  }
  return keys;
}

async function fetchNaverVerifiedPhotos({
  clientId,
  clientSecret,
  queries,
  placeName,
  cleanName,
  cleanNameNorm,
  address,
  area,
}: {
  clientId: string;
  clientSecret: string;
  queries: string[];
  placeName: string;
  cleanName: string;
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
      if (
        cleanNameNorm.length >= 2 &&
        cleanNameNorm.length <= 3 &&
        !containsStandaloneShortName(title, cleanName)
      ) {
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
          source: "NAVER",
          caption: title || undefined,
        },
      });
    }
  }

  return results;
}

async function fetchKakaoVerifiedPhotos(
  apiKey: string,
  queries: string[],
  verifiedBlogKeys: Set<string>,
): Promise<ScoredPhoto[]> {
  if (verifiedBlogKeys.size === 0) {
    return [];
  }
  const results: ScoredPhoto[] = [];

  const docLists = await Promise.all(
    queries.map(async (query) => {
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
        if (!res.ok) return [] as KakaoImageDocument[];
        const data = (await res.json()) as KakaoImageSearchResponse;
        return Array.isArray(data.documents) ? data.documents : [];
      } catch {
        return [] as KakaoImageDocument[];
      }
    }),
  );

  for (const docs of docLists) {
    for (const doc of docs) {
      const imgUrl = (doc.image_url ?? "").trim();
      const docUrl = (doc.doc_url ?? "").trim();
      const width = Number(doc.width ?? 0);
      const height = Number(doc.height ?? 0);

      if (isBlockedUrl(imgUrl) || isBlockedUrl(docUrl)) continue;
      if (doc.collection === "news" || doc.collection === "cafe") continue;
      if (width < 360 || height < 270) continue;
      if (Math.max(width / height, height / width) > 2.0) continue;

      const blogKey = extractNaverBlogKey(docUrl);
      const verifiedBlog = Boolean(blogKey && verifiedBlogKeys.has(blogKey));

      // Kakao Image API omits image titles, so only accept images whose doc_url
      // matches a strictly verified Naver blog review of this exact place.
      if (!verifiedBlog) continue;

      results.push({
        score: 4,
        item: {
          url: imgUrl,
          thumbnailUrl: doc.thumbnail_url || imgUrl,
          source: "KAKAO",
          caption: doc.display_sitename,
        },
      });
    }
  }
  return results;
}

async function getCachedPlacePhotosV4(
  placeName: string,
  address: string,
  categoryGroup: string,
  foodCategory?: string,
  subCategory?: string,
  lat?: number,
  lng?: number,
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

  const extraDongs = await resolveLocalDongs(kakaoKey, lat, lng);
  const cleanName = cleanPlaceName(placeName);
  const cleanNameNorm = normalizeAlnumKo(cleanName);
  const nameVariants = buildPlaceNameSearchVariants(cleanName);
  const area = extractPlaceArea(address, extraDongs);
  const localArea = area.primaryDong || area.district;
  const subHint = subCategory || foodCategory || (categoryGroup === "CAFE" ? "카페" : "");

  const blogQueries = Array.from(
    new Set(
      [
        localArea ? `${localArea} ${cleanName} 후기` : `${cleanName} 후기`,
        localArea ? `${localArea} ${cleanName}` : cleanName,
        area.district && area.district !== localArea
          ? `${area.district} ${cleanName} 후기`
          : "",
        nameVariants[1] && localArea ? `${localArea} ${nameVariants[1]}` : "",
      ].filter(Boolean),
    ),
  ).slice(0, 3);

  const naverImgQueries = Array.from(
    new Set(
      [
        localArea ? `${localArea} ${cleanName}` : cleanName,
        subHint && localArea && !cleanName.includes(subHint)
          ? `${localArea} ${cleanName} ${subHint}`
          : "",
        nameVariants[1] && localArea ? `${localArea} ${nameVariants[1]}` : "",
        area.district && area.district !== localArea
          ? `${area.district} ${cleanName}`
          : "",
      ].filter(Boolean),
    ),
  ).slice(0, 3);

  const kakaoImgQueries = Array.from(
    new Set(
      [
        localArea ? `${localArea} ${cleanName}` : cleanName,
        area.district && area.district !== localArea
          ? `${area.district} ${cleanName}`
          : "",
      ].filter(Boolean),
    ),
  ).slice(0, 2);

  const verifiedBlogKeys =
    naverId && naverSecret
      ? await fetchVerifiedNaverBlogKeys(
          naverId,
          naverSecret,
          blogQueries,
          placeName,
          address,
          categoryGroup,
          foodCategory,
          subCategory,
          extraDongs,
        )
      : new Set<string>();

  const [naverScored, kakaoScored] = await Promise.all([
    naverId && naverSecret
      ? fetchNaverVerifiedPhotos({
          clientId: naverId,
          clientSecret: naverSecret,
          queries: naverImgQueries,
          placeName,
          cleanName,
          cleanNameNorm,
          address,
          area,
        })
      : Promise.resolve([]),
    kakaoKey
      ? fetchKakaoVerifiedPhotos(kakaoKey, kakaoImgQueries, verifiedBlogKeys)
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

  return uniqueVerified;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name")?.trim();
  const address = searchParams.get("address")?.trim() || "";
  const category = searchParams.get("category")?.trim() || "RESTAURANT";
  const foodCategory = searchParams.get("foodCategory")?.trim() || undefined;
  const subCategory = searchParams.get("subCategory")?.trim() || undefined;
  const latRaw = searchParams.get("lat");
  const lngRaw = searchParams.get("lng");
  const lat = latRaw ? Number(latRaw) : undefined;
  const lng = lngRaw ? Number(lngRaw) : undefined;

  if (!name) {
    return Response.json({ photos: [] }, { status: 400 });
  }

  try {
    const photos = await getCachedPlacePhotosV4(
      name,
      address,
      category,
      foodCategory,
      subCategory,
      Number.isFinite(lat) ? lat : undefined,
      Number.isFinite(lng) ? lng : undefined,
    );
    return Response.json({ photos });
  } catch {
    return Response.json({ photos: [] });
  }
}
