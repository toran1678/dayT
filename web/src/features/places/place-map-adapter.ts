import type { RouteMapStop } from "@/features/map/CourseRouteMap";
import type { PlaceDetail } from "@/shared/api/types";

/**
 * Converts a map marker or surrounding POI stop into a PlaceDetail object
 * for the spotlight modal or draft course list when not already in DB results.
 */
export function buildPlaceDetailFromMapStop(stop: RouteMapStop): PlaceDetail {
  const isFestival = Boolean(stop.eventStartDate && stop.eventEndDate);
  return {
    id: stop.id,
    externalProvider: isFestival ? "TOUR_API" : "KAKAO",
    externalPlaceId: `${isFestival ? "tour" : "poi"}_${stop.id}`,
    name: stop.name,
    categoryGroup: stop.categoryGroup ?? "EXHIBITION",
    foodCategory: null,
    subCategory: stop.categoryLabel,
    address: stop.address,
    latitude: stop.latitude,
    longitude: stop.longitude,
    placeUrl: stop.placeUrl ?? null,
    eventStartDate: stop.eventStartDate ?? null,
    eventEndDate: stop.eventEndDate ?? null,
    hashtags: isFestival ? ["#전국축제", "#데이트"] : ["#주변명소", "#데이트"],
    avgPricePerPerson: 0,
    isIndoor: false,
    phone: null,
    thumbnailUrl: null,
    recommendedMenus: [],
    aiSummary: `${stop.name} (${stop.categoryLabel})`,
  };
}

