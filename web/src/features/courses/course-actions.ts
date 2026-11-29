import type { CourseDetail, GoogleMapsLinkResponse } from "@/shared/api/types";
import {
  fetchGoogleMapsLink,
  type AuthenticatedFetchFn,
} from "./courses-api";

function isWithinSouthKorea(latitude: number, longitude: number): boolean {
  return latitude >= 33.0 && latitude <= 38.7 && longitude >= 124.5 && longitude <= 132.0;
}

function formatStopForGoogleMaps(item: CourseDetail["places"][number]): string {
  const name = item.place.name.trim();
  const address = item.place.address?.trim() ?? "";
  if (name && address) {
    return address.includes(name) ? address : `${name} ${address}`;
  }
  if (name) return name;
  if (address) return address;
  return `${item.place.latitude},${item.place.longitude}`;
}

function sanitizeKakaoStopName(name: string): string {
  return name.replace(/[,/]/g, " ").replace(/\s+/g, " ").trim() || "장소";
}

export function buildKakaoMapWalkLinkFromCourse(
  course: CourseDetail,
): string | null {
  if (course.places.length === 0) {
    return null;
  }

  if (course.places.length === 1) {
    const only = course.places[0].place;
    const label = encodeURIComponent(sanitizeKakaoStopName(only.name));
    return `https://map.kakao.com/link/map/${label},${only.latitude},${only.longitude}`;
  }

  // KakaoMap multi-stop walking supports start + up to 5 waypoints + destination (max 7 stops)
  const stops =
    course.places.length <= 7
      ? course.places
      : [course.places[0], ...course.places.slice(1, 6), course.places[course.places.length - 1]];

  const segments = stops.map((item) => {
    const label = encodeURIComponent(sanitizeKakaoStopName(item.place.name));
    return `${label},${item.place.latitude},${item.place.longitude}`;
  });

  return `https://map.kakao.com/link/by/walk/${segments.join("/")}`;
}

export function openCourseKakaoWalkNavigation(course: CourseDetail): void {
  if (typeof window === "undefined") return;
  const url = buildKakaoMapWalkLinkFromCourse(course);
  if (!url) return;
  window.open(url, "_blank", "noopener,noreferrer");
}

export function buildGoogleMapsLinksFromCourse(
  course: CourseDetail,
): GoogleMapsLinkResponse | null {
  if (course.places.length === 0) {
    return null;
  }

  const queries = course.places.map(formatStopForGoogleMaps);
  const first = queries[0];
  const last = queries[queries.length - 1];

  if (queries.length === 1) {
    const query = encodeURIComponent(first);
    return {
      deepLinkUrl: `comgooglemaps://?q=${query}`,
      webFallbackUrl: `https://www.google.com/maps/search/?api=1&query=${query}`,
    };
  }

  const allInKorea = course.places.every((item) =>
    isWithinSouthKorea(item.place.latitude, item.place.longitude),
  );
  // Google Maps blocks turn-by-turn walking routing in South Korea; use transit so routes resolve cleanly
  const travelMode = allInKorea ? "transit" : "walking";

  const waypoints = queries.slice(1, -1).join("|");
  const webParams = new URLSearchParams({
    api: "1",
    origin: first,
    destination: last,
    travelmode: travelMode,
  });
  if (waypoints) {
    webParams.set("waypoints", waypoints);
  }

  const daddr = queries
    .slice(1)
    .map((q) => encodeURIComponent(q))
    .join("+to:");

  return {
    deepLinkUrl: `comgooglemaps://?saddr=${encodeURIComponent(first)}&daddr=${daddr}&directionsmode=${travelMode}`,
    webFallbackUrl: `https://www.google.com/maps/dir/?${webParams.toString()}`,
  };
}

export function launchGoogleMapsNavigation(links: GoogleMapsLinkResponse): void {
  if (typeof window === "undefined") return;

  const isMobile = /Android|iPhone|iPad|iPod/i.test(
    window.navigator.userAgent ?? "",
  );

  if (!isMobile) {
    window.open(links.webFallbackUrl, "_blank", "noopener,noreferrer");
    return;
  }

  const startedAt = Date.now();
  window.location.href = links.deepLinkUrl;

  window.setTimeout(() => {
    if (
      document.visibilityState === "visible" &&
      Date.now() - startedAt < 2200
    ) {
      window.open(links.webFallbackUrl, "_blank", "noopener,noreferrer");
    }
  }, 900);
}

export async function openCourseGoogleMapsNavigation(params: {
  authenticatedFetch: AuthenticatedFetchFn;
  courseId?: number;
  isAuthenticated: boolean;
  fallbackCourse?: CourseDetail | null;
}): Promise<void> {
  const { authenticatedFetch, courseId, isAuthenticated, fallbackCourse } =
    params;

  if (isAuthenticated && courseId) {
    try {
      const links = await fetchGoogleMapsLink(authenticatedFetch, courseId);
      launchGoogleMapsNavigation(links);
      return;
    } catch {
      // Fallback to client-computed link if available
    }
  }

  if (fallbackCourse) {
    const fallbackLinks = buildGoogleMapsLinksFromCourse(fallbackCourse);
    if (fallbackLinks) {
      launchGoogleMapsNavigation(fallbackLinks);
    }
  }
}

export async function shareCoursePass(params: {
  title: string;
  description?: string | null;
  shareToken: string;
}): Promise<"shared" | "copied" | "prompted"> {
  if (typeof window === "undefined") {
    return "copied";
  }

  const shareUrl = `${window.location.origin}/courses/shared/${params.shareToken}`;
  const shareTitle = `[DayT] ${params.title}`;
  const shareText =
    params.description?.trim() ||
    "오늘 우리 데이트 코스 동선 패스 확인해봐!";

  const isMobile = /Android|iPhone|iPad|iPod/i.test(
    window.navigator.userAgent ?? "",
  );

  if (isMobile && typeof window.navigator.share === "function") {
    try {
      await window.navigator.share({
        title: shareTitle,
        text: shareText,
        url: shareUrl,
      });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "shared";
      }
    }
  }

  try {
    await window.navigator.clipboard.writeText(shareUrl);
    return "copied";
  } catch {
    window.prompt("아래 코스 공유 링크를 복사해 카카오톡에 전달해보세요:", shareUrl);
    return "prompted";
  }
}
