import { readServerSecret } from "@/shared/server/root-env";

interface CachedTileEntry {
  bytes: ArrayBuffer;
  contentType: string;
  expiresAt: number;
}

const TILE_CACHE_MAX_ENTRIES = 600;
const TILE_CACHE_TTL_MS = 60 * 60 * 1000;

const globalTileState = globalThis as typeof globalThis & {
  __daytTileCache?: Map<string, CachedTileEntry>;
  __daytTileInFlight?: Map<string, Promise<CachedTileEntry | null>>;
};

const tileCache = (globalTileState.__daytTileCache ??= new Map());
const tileInFlight = (globalTileState.__daytTileInFlight ??= new Map());

function readCachedTile(cacheKey: string): CachedTileEntry | null {
  const hit = tileCache.get(cacheKey);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    tileCache.delete(cacheKey);
    return null;
  }
  // Refresh LRU order on read
  tileCache.delete(cacheKey);
  tileCache.set(cacheKey, hit);
  return hit;
}

function writeCachedTile(cacheKey: string, entry: CachedTileEntry): void {
  if (tileCache.size >= TILE_CACHE_MAX_ENTRIES) {
    const oldestKey = tileCache.keys().next().value;
    if (oldestKey) tileCache.delete(oldestKey);
  }
  tileCache.set(cacheKey, entry);
}

function buildTileResponse(entry: CachedTileEntry): Response {
  return new Response(entry.bytes, {
    status: 200,
    headers: {
      "Content-Type": entry.contentType,
      "Cache-Control": "public, max-age=604800, s-maxage=604800, immutable",
    },
  });
}

async function fetchUpstreamTile(
  z: string,
  x: string,
  cleanY: string,
): Promise<{ ok: true; entry: CachedTileEntry } | { ok: false; status: number }> {
  const cartoApiKey = readServerSecret(
    "CARTO_API_KEY",
    "NEXT_PUBLIC_CARTO_API_KEY",
  );

  const headers: Record<string, string> = {
    "User-Agent": "DayT-App/1.0 (contact: dayt-app@local; web-map-renderer)",
    Accept: "image/png,image/webp,image/*",
  };

  let tileUrl: string;
  if (cartoApiKey) {
    const sub = ["a", "b", "c", "d"][Math.abs(Number(x) + Number(cleanY)) % 4];
    tileUrl = `https://${sub}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${cleanY}.png?api_key=${encodeURIComponent(cartoApiKey)}`;
  } else {
    // OpenStreetMap 공식 사용 정책(식별 가능한 User-Agent 명시)을 준수하는 서버 프록시
    tileUrl = `https://tile.openstreetmap.org/${z}/${x}/${cleanY}.png`;
  }

  const res = await fetch(tileUrl, {
    headers,
    signal: AbortSignal.timeout(4500),
  });

  if (res.ok) {
    const bytes = await res.arrayBuffer();
    return {
      ok: true,
      entry: {
        bytes,
        contentType: res.headers.get("Content-Type") || "image/png",
        expiresAt: Date.now() + TILE_CACHE_TTL_MS,
      },
    };
  }

  // 1차 실패 시 Carto Voyager 폴백
  const fallbackUrl = `https://basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${cleanY}.png`;
  const fallbackRes = await fetch(fallbackUrl, {
    headers,
    signal: AbortSignal.timeout(4500),
  });
  if (fallbackRes.ok) {
    const bytes = await fallbackRes.arrayBuffer();
    return {
      ok: true,
      entry: {
        bytes,
        contentType: fallbackRes.headers.get("Content-Type") || "image/png",
        expiresAt: Date.now() + TILE_CACHE_TTL_MS,
      },
    };
  }

  return { ok: false, status: res.status };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ z: string; x: string; y: string }> },
) {
  const { z, x, y } = await context.params;
  const cleanY = y.replace(/\.png$/, "");
  const cacheKey = `${z}/${x}/${cleanY}`;

  const cached = readCachedTile(cacheKey);
  if (cached) {
    return buildTileResponse(cached);
  }

  try {
    let pending = tileInFlight.get(cacheKey);
    if (!pending) {
      pending = fetchUpstreamTile(z, x, cleanY)
        .then((result) => {
          if (!result.ok) return null;
          writeCachedTile(cacheKey, result.entry);
          return result.entry;
        })
        .finally(() => {
          tileInFlight.delete(cacheKey);
        });
      tileInFlight.set(cacheKey, pending);
    }

    const entry = await pending;
    if (!entry) {
      return new Response(null, { status: 502 });
    }
    return buildTileResponse(entry);
  } catch {
    return new Response(null, { status: 502 });
  }
}

