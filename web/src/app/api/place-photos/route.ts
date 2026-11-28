import { cacheLife } from "next/cache";
import { readServerSecret } from "@/shared/server/root-env";
import {
  buildNormalizedNameAliases,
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

interface KakaoBlogDocument {
  title?: string;
  contents?: string;
  url?: string;
}

interface KakaoBlogSearchResponse {
  documents?: KakaoBlogDocument[];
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
  "staticmap.kakao.com",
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
  "play-lh.googleusercontent.com",
  "emoticon",
  "sticker",
  "ogq_",
  "favicon",
];

const TRUSTED_CULTURAL_CDNS = [
  "tong.visitkorea.or.kr",
  "kfescdn.visitkorea.or.kr",
  "d2uja84sd90jmv.cloudfront.net",
  "storage.doopedia.co.kr",
  "much.go.kr",
  "incheon.go.kr",
  "seoul.go.kr",
];

const TRUSTED_PLACE_DOMAINS = [
  "ldb-phinf.pstatic.net",
  "d12zq4w4guyljn.cloudfront.net",
  "img.siksinhot.com",
  "pup-post-phinf.pstatic.net",
  "catchtable",
  "mangoplate",
  "bluer.co.kr",
  ...TRUSTED_CULTURAL_CDNS,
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

function isTrustedCulturalUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return TRUSTED_CULTURAL_CDNS.some((dom) => lower.includes(dom));
}

function canonicalBlogDocKey(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  const naverPathMatch = trimmed.match(/blog\.naver\.com\/([^/?#]+)\/(\d+)/i);
  if (naverPathMatch) {
    return `naver:${naverPathMatch[1].toLowerCase()}/${naverPathMatch[2]}`;
  }

  const naverParamMatch = trimmed.match(
    /blog\.naver\.com\/PostView\.naver\?[^#]*blogId=([^&#]+)[^#]*logNo=(\d+)/i,
  );
  if (naverParamMatch) {
    return `naver:${naverParamMatch[1].toLowerCase()}/${naverParamMatch[2]}`;
  }

  const cleaned = trimmed
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^m\./, "")
    .split("?")[0]
    .split("#")[0]
    .replace(/\/+$/, "");

  return cleaned ? `url:${cleaned}` : null;
}

function extractKakaoPlaceId(placeUrl?: string): string | null {
  if (!placeUrl) return null;
  const match = placeUrl
    .trim()
    .match(/^https?:\/\/place\.map\.kakao\.com\/(\d+)/i);
  return match ? match[1] : null;
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function resolveKakaoPlaceId({
  placeUrl,
  kakaoKey,
  query,
  nameAliases,
  lat,
  lng,
}: {
  placeUrl?: string;
  kakaoKey: string | null;
  query: string;
  nameAliases: string[];
  lat?: number;
  lng?: number;
}): Promise<string | null> {
  const directId = extractKakaoPlaceId(placeUrl);
  if (directId) return directId;
  if (!kakaoKey) return null;

  try {
    const params = new URLSearchParams({ query, size: "3" });
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      params.set("y", String(lat));
      params.set("x", String(lng));
      params.set("radius", "400");
    }
    const res = await fetch(
      `https://dapi.kakao.com/v2/local/search/keyword.json?${params.toString()}`,
      {
        headers: { Authorization: `KakaoAK ${kakaoKey}` },
        signal: AbortSignal.timeout(2200),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      documents?: Array<{
        place_name?: string;
        place_url?: string;
        x?: string;
        y?: string;
      }>;
    };

    for (const doc of data.documents ?? []) {
      const candidateId = extractKakaoPlaceId(doc.place_url);
      if (!candidateId) continue;

      const docNameNorm = normalizeAlnumKo(doc.place_name ?? "");
      const nameMatched = nameAliases.some(
        (alias) => docNameNorm.includes(alias) || alias.includes(docNameNorm),
      );
      if (!nameMatched) continue;

      if (Number.isFinite(lat) && Number.isFinite(lng) && doc.y && doc.x) {
        const dist = haversineMeters(lat!, lng!, Number(doc.y), Number(doc.x));
        if (dist > 250) continue;
      }
      return candidateId;
    }
  } catch {
    // Ignore Kakao Local fallback lookup failure
  }
  return null;
}

/**
 * Reads the official representative photo from KakaoMap's public OpenGraph meta tag.
 * Rejects Kakao's staticmap fallback so only real store/venue photos are returned.
 */
async function fetchKakaoMapOgPhoto(
  placeId: string | null,
  placeName: string,
): Promise<ScoredPhoto | null> {
  if (!placeId) return null;
  try {
    const res = await fetch(`https://place.map.kakao.com/${placeId}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(2600),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const ogMatch =
      html.match(
        /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      ) ??
      html.match(
        /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
      );
    const rawUrl = ogMatch?.[1]?.replace(/&amp;/g, "&").trim();
    if (!rawUrl) return null;

    const normalizedUrl = rawUrl.startsWith("//")
      ? `https:${rawUrl}`
      : rawUrl.replace(/^http:\/\//i, "https://");

    if (
      isBlockedUrl(normalizedUrl) ||
      normalizedUrl.toLowerCase().includes("staticmap")
    ) {
      return null;
    }

    return {
      score: 12,
      item: {
        url: normalizedUrl,
        thumbnailUrl: normalizedUrl,
        source: "KAKAO",
        caption: `${placeName} · 카카오맵`,
      },
    };
  } catch {
    return null;
  }
}

async function fetchVerifiedBlogDocKeys({
  naverId,
  naverSecret,
  kakaoKey,
  queries,
  placeName,
  address,
  categoryGroup,
  foodCategory,
  subCategory,
  extraDongs,
}: {
  naverId: string | null;
  naverSecret: string | null;
  kakaoKey: string | null;
  queries: string[];
  placeName: string;
  address: string;
  categoryGroup: string;
  foodCategory?: string;
  subCategory?: string;
  extraDongs: string[];
}): Promise<Set<string>> {
  const keys = new Set<string>();

  const naverPromise =
    naverId && naverSecret
      ? Promise.all(
          queries.map(async (query) => {
            try {
              const params = new URLSearchParams({
                query,
                display: "25",
                sort: "sim",
              });
              const res = await fetch(
                `https://openapi.naver.com/v1/search/blog.json?${params.toString()}`,
                {
                  headers: {
                    "X-Naver-Client-Id": naverId,
                    "X-Naver-Client-Secret": naverSecret,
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
        )
      : Promise.resolve([] as NaverBlogSearchItem[][]);

  const kakaoPromise = kakaoKey
    ? Promise.all(
        queries.map(async (query) => {
          try {
            const params = new URLSearchParams({
              query,
              size: "25",
              sort: "accuracy",
            });
            const res = await fetch(
              `https://dapi.kakao.com/v2/search/blog?${params.toString()}`,
              {
                headers: { Authorization: `KakaoAK ${kakaoKey}` },
                signal: AbortSignal.timeout(3000),
              },
            );
            if (!res.ok) return [] as KakaoBlogDocument[];
            const data = (await res.json()) as KakaoBlogSearchResponse;
            return Array.isArray(data.documents) ? data.documents : [];
          } catch {
            return [] as KakaoBlogDocument[];
          }
        }),
      )
    : Promise.resolve([] as KakaoBlogDocument[][]);

  const [naverBatches, kakaoBatches] = await Promise.all([
    naverPromise,
    kakaoPromise,
  ]);

  for (const items of naverBatches) {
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
      const key = canonicalBlogDocKey(item.link ?? "");
      if (key) keys.add(key);
    }
  }

  for (const docs of kakaoBatches) {
    for (const doc of docs) {
      const combined = stripHtmlAndEntities(
        `${doc.title ?? ""} ${doc.contents ?? ""}`,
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
      const key = canonicalBlogDocKey(doc.url ?? "");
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
  nameAliases,
  address,
  area,
  extraDongs,
}: {
  clientId: string;
  clientSecret: string;
  queries: string[];
  placeName: string;
  cleanName: string;
  cleanNameNorm: string;
  nameAliases: string[];
  address: string;
  area: PlaceAreaInfo;
  extraDongs: string[];
}): Promise<ScoredPhoto[]> {
  const results: ScoredPhoto[] = [];

  const responses = await Promise.all(
    queries.map(async (query) => {
      try {
        const params = new URLSearchParams({
          query,
          sort: "sim",
          display: "20",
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
      if (hasConflictingRegionOrBranch(title, address, placeName, extraDongs)) {
        continue;
      }
      if (width < 360 || height < 270) continue;
      if (Math.max(width / height, height / width) > 2.2) continue;

      const titleNorm = normalizeAlnumKo(title);
      if (
        nameAliases.length > 0 &&
        !nameAliases.some((alias) => titleNorm.includes(alias))
      ) {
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

      // Short/common names (<= 4 chars like "길리", "소운") require a local area token
      // so homonyms/other-city spots never leak in. Distinctive names >= 5 chars may pass.
      if (cleanNameNorm.length <= 4 && !narrowRegionMatch) {
        continue;
      }

      const score =
        (trusted ? 6 : 2) +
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
  const results: ScoredPhoto[] = [];

  const docLists = await Promise.all(
    queries.map(async (query) => {
      try {
        const params = new URLSearchParams({
          query,
          sort: "accuracy",
          page: "1",
          size: "20",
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
      if (Math.max(width / height, height / width) > 2.2) continue;

      const docKey = canonicalBlogDocKey(docUrl);
      const verifiedBlog = Boolean(docKey && verifiedBlogKeys.has(docKey));
      const trustedCultural = isTrustedCulturalUrl(imgUrl);

      if (!verifiedBlog && !trustedCultural) continue;

      results.push({
        score: verifiedBlog ? 5 : 4,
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

async function getCachedPlacePhotosV5(
  placeName: string,
  address: string,
  categoryGroup: string,
  foodCategory?: string,
  subCategory?: string,
  lat?: number,
  lng?: number,
  placeUrl?: string,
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
  const nameAliases = buildNormalizedNameAliases(cleanName);
  const area = extractPlaceArea(address, extraDongs);
  const localArea = area.primaryDong || area.district;
  const subHint =
    subCategory || foodCategory || (categoryGroup === "CAFE" ? "카페" : "");

  const blogQueries = Array.from(
    new Set(
      [
        localArea ? `${localArea} ${cleanName}` : cleanName,
        area.district && area.district !== localArea
          ? `${area.district} ${cleanName}`
          : "",
        cleanNameNorm.length >= 5 ? cleanName : "",
        nameVariants[1] && localArea ? `${localArea} ${nameVariants[1]}` : "",
        nameVariants[2] && localArea ? `${localArea} ${nameVariants[2]}` : "",
      ].filter(Boolean),
    ),
  ).slice(0, 3);

  const naverImgQueries = Array.from(
    new Set(
      [
        localArea ? `${localArea} ${cleanName}` : cleanName,
        cleanNameNorm.length >= 5
          ? cleanName
          : subHint && localArea && !cleanName.includes(subHint)
            ? `${localArea} ${cleanName} ${subHint}`
            : "",
        area.district && area.district !== localArea
          ? `${area.district} ${cleanName}`
          : "",
        nameVariants[1] ? `${localArea ? `${localArea} ` : ""}${nameVariants[1]}` : "",
      ].filter(Boolean),
    ),
  ).slice(0, 3);

  const kakaoImgQueries = Array.from(
    new Set(
      [
        localArea ? `${localArea} ${cleanName}` : cleanName,
        cleanNameNorm.length >= 5
          ? cleanName
          : area.district && area.district !== localArea
            ? `${area.district} ${cleanName}`
            : "",
      ].filter(Boolean),
    ),
  ).slice(0, 2);

  const kakaoQuery = area.district
    ? `${area.district} ${cleanName}`
    : cleanName;

  const [kakaoPlaceId, verifiedBlogKeys] = await Promise.all([
    resolveKakaoPlaceId({
      placeUrl,
      kakaoKey,
      query: kakaoQuery,
      nameAliases,
      lat,
      lng,
    }),
    fetchVerifiedBlogDocKeys({
      naverId,
      naverSecret,
      kakaoKey,
      queries: blogQueries,
      placeName,
      address,
      categoryGroup,
      foodCategory,
      subCategory,
      extraDongs,
    }),
  ]);

  const [ogPhoto, naverScored, kakaoScored] = await Promise.all([
    fetchKakaoMapOgPhoto(kakaoPlaceId, placeName),
    naverId && naverSecret
      ? fetchNaverVerifiedPhotos({
          clientId: naverId,
          clientSecret: naverSecret,
          queries: naverImgQueries,
          placeName,
          cleanName,
          cleanNameNorm,
          nameAliases,
          address,
          area,
          extraDongs,
        })
      : Promise.resolve([]),
    kakaoKey
      ? fetchKakaoVerifiedPhotos(kakaoKey, kakaoImgQueries, verifiedBlogKeys)
      : Promise.resolve([]),
  ]);

  const allScored: ScoredPhoto[] = [
    ...(ogPhoto ? [ogPhoto] : []),
    ...naverScored,
    ...kakaoScored,
  ].sort((a, b) => b.score - a.score);

  const uniqueVerified: PlacePhotoItem[] = [];
  const seenUrls = new Set<string>();
  for (const entry of allScored) {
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
  const placeUrl = searchParams.get("placeUrl")?.trim() || undefined;
  const latRaw = searchParams.get("lat");
  const lngRaw = searchParams.get("lng");
  const lat = latRaw ? Number(latRaw) : undefined;
  const lng = lngRaw ? Number(lngRaw) : undefined;

  if (!name) {
    return Response.json({ photos: [] }, { status: 400 });
  }

  try {
    const photos = await getCachedPlacePhotosV5(
      name,
      address,
      category,
      foodCategory,
      subCategory,
      Number.isFinite(lat) ? lat : undefined,
      Number.isFinite(lng) ? lng : undefined,
      placeUrl,
    );
    return Response.json({ photos });
  } catch {
    return Response.json({ photos: [] });
  }
}
