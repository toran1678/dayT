export interface UserGeoCoords {
  lat: number;
  lng: number;
}

const STORAGE_KEY = "dayt-user-coords";
const CACHE_TTL_MS = 10 * 60 * 1000;

let memoryCoords: { coords: UserGeoCoords; ts: number } | null = null;
let pendingRequest: Promise<UserGeoCoords | null> | null = null;

export function getCachedUserCoords(): UserGeoCoords | null {
  const now = Date.now();
  if (memoryCoords && now - memoryCoords.ts < CACHE_TTL_MS) {
    return memoryCoords.coords;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat?: number; lng?: number; ts?: number };
    if (
      typeof parsed.lat === "number" &&
      typeof parsed.lng === "number" &&
      typeof parsed.ts === "number" &&
      now - parsed.ts < CACHE_TTL_MS
    ) {
      const coords = { lat: parsed.lat, lng: parsed.lng };
      memoryCoords = { coords, ts: parsed.ts };
      return coords;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function saveCachedUserCoords(coords: UserGeoCoords): void {
  const entry = { coords, ts: Date.now() };
  memoryCoords = entry;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ lat: coords.lat, lng: coords.lng, ts: entry.ts }),
    );
  } catch {
    // Ignore storage write errors
  }
}

export function requestUserLocation(options?: {
  forceRefresh?: boolean;
  timeoutMs?: number;
}): Promise<UserGeoCoords | null> {
  if (typeof window === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve(null);
  }

  if (!options?.forceRefresh) {
    const cached = getCachedUserCoords();
    if (cached) {
      return Promise.resolve(cached);
    }
  }

  if (pendingRequest && !options?.forceRefresh) {
    return pendingRequest;
  }

  const timeoutMs = options?.timeoutMs ?? 6000;

  const promise = new Promise<UserGeoCoords | null>((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords: UserGeoCoords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          saveCachedUserCoords(coords);
          pendingRequest = null;
          resolve(coords);
        },
        () => {
          pendingRequest = null;
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: timeoutMs,
          maximumAge: 5 * 60 * 1000,
        },
      );
    } catch {
      pendingRequest = null;
      resolve(null);
    }
  });

  pendingRequest = promise;
  return promise;
}

