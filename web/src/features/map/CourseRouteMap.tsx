"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  Coffee,
  Crosshair,
  ExternalLink,
  Landmark,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Palette,
  PartyPopper,
  Plus,
  RotateCw,
  SquareParking,
  Ticket,
  TrainFront,
  Trees,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useTheme } from "@/features/theme/ThemeContext";
import { fetchFestivalsInBoundsApi } from "@/features/places/places-api";
import type {
  LatLngPoint,
  PlaceCategoryGroup,
  PlaceDetail,
} from "@/shared/api/types";
import {
  calculateStraightMeters,
  estimateWalkingRoute,
  formatDistanceKo,
} from "./geo-utils";
import { requestUserLocation } from "./geolocation";
import {
  DAYT_MAP_THEMES,
  getConfiguredGoogleMapsApiKey,
  loadGoogleMapsApi,
  subscribeGoogleMapsAuthFailure,
  type DaytMapThemeId,
  type GoogleInfoWindowInstance,
  type GoogleMapInstance,
  type GoogleMarkerInstance,
  type GooglePolylineInstance,
  type GoogleTransitLayerInstance,
} from "./google-maps-loader";
import {
  buildFallbackMapContext,
  type MapSurroundingContext,
  type SubwayStationPoi,
  type SurroundingPoi,
} from "./map-context";
import {
  DEFAULT_MAP_CENTER,
  MAX_MAP_ZOOM,
  MIN_MAP_ZOOM,
  clampZoom,
  computeBestFitViewport,
  computeMetricScaleBar,
  containerPxToLatLng,
  getVisibleOsmTiles,
  latLngToContainerPx,
  panViewportByPixels,
  type MapViewportState,
} from "./slippy-tile-math";

export interface RouteMapStop {
  id: number;
  order: number;
  name: string;
  address: string;
  categoryLabel: string;
  categoryGroup?: PlaceCategoryGroup;
  latitude: number;
  longitude: number;
  stayMinutes?: number;
  estimatedCost?: number;
  memo?: string | null;
  placeUrl?: string | null;
  isDraft?: boolean;
  eventStartDate?: string | null;
  eventEndDate?: string | null;
}

export interface MapAreaSearchRequest {
  latitude: number;
  longitude: number;
  areaHint?: string;
  radiusMeters?: number;
  bounds?: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
}

interface CourseRouteMapProps {
  stops: RouteMapStop[];
  polyline?: LatLngPoint[];
  connectRoute?: boolean;
  activeOrder?: number | null;
  selectedStopId?: number | null;
  onSelectStop?: (stop: RouteMapStop) => void;
  onOpenStopDetail?: (stop: RouteMapStop) => void;
  searchAnchor?: { latitude: number; longitude: number } | null;
  searchedRadiusMeters?: number;
  onSearchInArea?: (area: MapAreaSearchRequest) => void;
  isSearchingArea?: boolean;
  headerTitle?: string;
  heightClassName?: string;
  footerNode?: ReactNode;
  onAddPlaceToCourse?: (place: RouteMapStop) => void;
  initialShowFestivals?: boolean;
  onVisibleFestivalsChange?: (festivals: PlaceDetail[]) => void;
}

type SelectedContextTarget =
  | { type: "STATION"; station: SubwayStationPoi }
  | { type: "POI"; poi: SurroundingPoi }
  | { type: "FESTIVAL"; stop: RouteMapStop }
  | null;

function stableSyntheticPoiId(rawId: string): number {
  let hash = 0;
  for (let i = 0; i < rawId.length; i++) {
    hash = (hash * 31 + rawId.charCodeAt(i)) | 0;
  }
  return 900_000_000 + (Math.abs(hash) % 99_999_999);
}

function buildStopFromSurroundingPoi(
  poi: SurroundingPoi,
  order: number,
): RouteMapStop {
  return {
    id: stableSyntheticPoiId(poi.id),
    order,
    name: poi.name,
    categoryGroup: poi.kind === "PARK" ? "PARK" : "EXHIBITION",
    categoryLabel:
      poi.categoryLabel ||
      (poi.kind === "PARK"
        ? "공원"
        : poi.kind === "PARKING"
          ? "주차장"
          : "명소"),
    latitude: poi.latitude,
    longitude: poi.longitude,
    address: poi.name,
    placeUrl: poi.placeUrl,
    stayMinutes: poi.kind === "PARK" ? 60 : poi.kind === "PARKING" ? 15 : 45,
    estimatedCost: 0,
  };
}

export function getStopCategoryVisual(
  categoryGroup?: PlaceCategoryGroup,
  categoryLabel = "",
) {
  if (categoryLabel.includes("축제") || categoryLabel.includes("행사")) {
    return { icon: PartyPopper, color: "#DB2777", bg: "bg-pink-600" };
  }
  if (categoryGroup === "CAFE" || categoryLabel.includes("카페")) {
    return { icon: Coffee, color: "#B45309", bg: "bg-amber-600" };
  }
  if (
    categoryGroup === "RESTAURANT" ||
    categoryLabel.includes("식당") ||
    categoryLabel.includes("음식점")
  ) {
    return { icon: UtensilsCrossed, color: "#E11D48", bg: "bg-rose-600" };
  }
  if (categoryGroup === "ACTIVITY" || categoryLabel.includes("액티비티")) {
    return { icon: Ticket, color: "#4F46E5", bg: "bg-indigo-600" };
  }
  if (
    categoryGroup === "EXHIBITION" ||
    categoryLabel.includes("전시") ||
    categoryLabel.includes("문화")
  ) {
    return { icon: Palette, color: "#9333EA", bg: "bg-purple-600" };
  }
  if (
    categoryGroup === "PARK" ||
    categoryLabel.includes("공원") ||
    categoryLabel.includes("산책")
  ) {
    return { icon: Trees, color: "#059669", bg: "bg-emerald-600" };
  }
  return { icon: MapPin, color: "#E85D3F", bg: "bg-primary" };
}

function buildCategoryMarkerSvgUrl(
  categoryGroup?: PlaceCategoryGroup,
  categoryLabel = "",
  isActive = false,
): string {
  const visual = getStopCategoryVisual(categoryGroup, categoryLabel);
  const fill = visual.color;
  const ring = isActive ? "#E85D3F" : "#FFFFFF";

  let iconPath = "";
  if (categoryLabel.includes("축제") || categoryLabel.includes("행사")) {
    iconPath = `<path d="M11 20L18 13L20 15L13 22L11 20ZM17 9L18 6L21 7L20 10L17 9ZM10 14L9 11L6 12L7 15L10 14ZM9 17L6 20L7 21L10 18L9 17Z" fill="#FFFFFF"/><circle cx="21" cy="9" r="1.3" fill="#FFFFFF"/><circle cx="15" cy="6" r="1.3" fill="#FFFFFF"/><circle cx="22" cy="17" r="1.3" fill="#FFFFFF"/>`;
  } else if (categoryGroup === "CAFE" || categoryLabel.includes("카페")) {
    iconPath = `<path d="M12 11V18C12 19.1 12.9 20 14 20H18C19.1 20 20 19.1 20 18V11H12ZM20 13H22C22.6 13 23 13.4 23 14V16C23 16.6 22.6 17 22 17H20V13ZM11 22H21V23H11V22Z" fill="#FFFFFF"/>`;
  } else if (
    categoryGroup === "RESTAURANT" ||
    categoryLabel.includes("식당") ||
    categoryLabel.includes("음식점")
  ) {
    iconPath = `<path d="M13 10V14C13 14.8 13.5 15.4 14.2 15.8V22H15.8V15.8C16.5 15.4 17 14.8 17 14V10H16V13H15V10H14V13H13V10ZM19 10C18.2 10 17.6 10.9 17.6 12.2V15H18.8V22H20.2V10H19Z" fill="#FFFFFF"/>`;
  } else if (
    categoryGroup === "PARK" ||
    categoryLabel.includes("공원") ||
    categoryLabel.includes("산책")
  ) {
    iconPath = `<path d="M16 9L12 14.5H14.2L12.5 17.5H19.5L17.8 14.5H20L16 9Z" fill="#FFFFFF"/><rect x="15.2" y="17.2" width="1.6" height="3" rx="0.4" fill="#FFFFFF"/>`;
  } else if (
    categoryGroup === "EXHIBITION" ||
    categoryLabel.includes("전시") ||
    categoryLabel.includes("문화")
  ) {
    iconPath = `<circle cx="16" cy="15" r="5.5" stroke="#FFFFFF" stroke-width="1.6" fill="none"/><circle cx="14" cy="13.5" r="1.1" fill="#FFFFFF"/><circle cx="18" cy="13.5" r="1.1" fill="#FFFFFF"/><circle cx="16" cy="17" r="1.1" fill="#FFFFFF"/>`;
  } else {
    iconPath = `<path d="M16 9C14 9 12.5 10.5 12.5 12.5C12.5 15.5 16 20.5 16 20.5C16 20.5 19.5 15.5 19.5 12.5C19.5 10.5 18 9 16 9ZM16 14C15.2 14 14.5 13.3 14.5 12.5C14.5 11.7 15.2 11 16 11C16.8 11 17.5 11.7 17.5 12.5C17.5 13.3 16.8 14 16 14Z" fill="#FFFFFF"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="13.5" fill="${fill}" stroke="${ring}" stroke-width="2.5"/>
    ${iconPath}
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function buildStationMarkerSvgUrl(primaryColor: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="13.5" fill="#0F172A" stroke="#FFFFFF" stroke-width="2.5"/>
    <rect x="9.5" y="8.5" width="13" height="12" rx="3" fill="${primaryColor}" stroke="#FFFFFF" stroke-width="1.3"/>
    <rect x="11.5" y="10.8" width="9" height="4.2" rx="1" fill="#FFFFFF"/>
    <circle cx="12.5" cy="17.8" r="1.1" fill="#FFFFFF"/>
    <circle cx="19.5" cy="17.8" r="1.1" fill="#FFFFFF"/>
    <path d="M12 20.8L10.5 23.2M20 20.8L21.5 23.2" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function buildPoiMarkerSvgUrl(kind: SurroundingPoi["kind"]): string {
  if (kind === "PARKING") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
      <rect x="2.5" y="2.5" width="21" height="21" rx="6" fill="#2563EB" stroke="#FFFFFF" stroke-width="2"/>
      <path d="M10.2 17.5V8.5H14.2C16 8.5 17.2 9.6 17.2 11.3C17.2 13 16 14.1 14.2 14.1H12.2V17.5H10.2ZM12.2 12.4H13.9C14.8 12.4 15.3 11.9 15.3 11.3C15.3 10.6 14.8 10.2 13.9 10.2H12.2V12.4Z" fill="#FFFFFF"/>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  if (kind === "PARK") {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
      <circle cx="13" cy="13" r="11" fill="#059669" stroke="#FFFFFF" stroke-width="2"/>
      <path d="M13 6.8L8.5 13.2H11L9.2 16.5H16.8L15 13.2H17.5L13 6.8Z" fill="#FFFFFF"/>
      <rect x="12.1" y="16.2" width="1.8" height="3" rx="0.5" fill="#FFFFFF"/>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
    <circle cx="13" cy="13" r="11" fill="#0D9488" stroke="#FFFFFF" stroke-width="2"/>
    <path d="M13 7.2L7.8 10.2V11.5H18.2V10.2L13 7.2ZM9.4 12.5V16.8H11V12.5H9.4ZM12.2 12.5V16.8H13.8V12.5H12.2ZM15 12.5V16.8H16.6V12.5H15ZM8 17.8V19.2H18V17.8H8Z" fill="#FFFFFF"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function computeZoomQueryRadius(zoom: number): number {
  if (zoom <= 12) return 5500;
  if (zoom === 13) return 4000;
  if (zoom === 14) return 2800;
  if (zoom === 15) return 2000;
  return 1500;
}

function mergeSurroundingContext(
  prev: MapSurroundingContext,
  incoming: MapSurroundingContext,
  centerLat: number,
  centerLng: number,
): MapSurroundingContext {
  const stationMap = new Map<string, SubwayStationPoi>();
  for (const s of [...incoming.stations, ...prev.stations]) {
    const dist = Math.round(
      calculateStraightMeters(centerLat, centerLng, s.latitude, s.longitude),
    );
    const existing = stationMap.get(s.name);
    if (!existing) {
      stationMap.set(s.name, { ...s, distanceMeters: dist });
    } else {
      const mergedLines = [...existing.lines];
      for (const l of s.lines) {
        if (!mergedLines.some((m) => m.label === l.label)) {
          mergedLines.push(l);
        }
      }
      stationMap.set(s.name, {
        ...existing,
        lines: mergedLines,
        distanceMeters: Math.min(existing.distanceMeters, dist),
      });
    }
  }

  const mergePois = (
    listA: SurroundingPoi[],
    listB: SurroundingPoi[],
    limit: number,
  ): SurroundingPoi[] => {
    const map = new Map<string, SurroundingPoi>();
    for (const item of [...listA, ...listB]) {
      const dist = Math.round(
        calculateStraightMeters(
          centerLat,
          centerLng,
          item.latitude,
          item.longitude,
        ),
      );
      if (!map.has(item.name)) {
        map.set(item.name, { ...item, distanceMeters: dist });
      }
    }
    return Array.from(map.values())
      .filter((p) => p.distanceMeters <= 8000)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, limit);
  };

  return {
    stations: Array.from(stationMap.values())
      .filter((s) => s.distanceMeters <= 8000)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, 18),
    landmarks: mergePois(incoming.landmarks, prev.landmarks, 20),
    parkings: mergePois(incoming.parkings, prev.parkings, 14),
    source: incoming.source,
  };
}

export function CourseRouteMap({
  stops,
  polyline,
  connectRoute = true,
  activeOrder = null,
  selectedStopId: externalSelectedStopId = null,
  onSelectStop,
  onOpenStopDetail,
  searchAnchor = null,
  searchedRadiusMeters,
  onSearchInArea,
  isSearchingArea = false,
  headerTitle = "데이트 동선 맵",
  heightClassName = "h-80 lg:h-[440px]",
  footerNode,
  onAddPlaceToCourse,
  initialShowFestivals = true,
  onVisibleFestivalsChange,
}: CourseRouteMapProps) {
  const apiKey = getConfiguredGoogleMapsApiKey();
  const [mapMode, setMapMode] = useState<"google" | "tile">(() =>
    apiKey ? "google" : "tile",
  );
  const { resolvedTheme } = useTheme();
  const [themeId, setThemeId] = useState<DaytMapThemeId>(() =>
    resolvedTheme === "dark" ? "NIGHT" : "WARM",
  );
  const userChangedThemeRef = useRef(false);

  useEffect(() => {
    if (!userChangedThemeRef.current) {
      setThemeId(resolvedTheme === "dark" ? "NIGHT" : "WARM");
    }
  }, [resolvedTheme]);

  const activeTheme = DAYT_MAP_THEMES[themeId];
  const isDarkMap = activeTheme.isDark || resolvedTheme === "dark";

  const [isExpanded, setIsExpanded] = useState(false);
  // Default layer visibility: subway, landmarks, parking start OFF, festivals toggleable
  const [showSubwayLayer, setShowSubwayLayer] = useState(false);
  const [showLandmarkLayer, setShowLandmarkLayer] = useState(false);
  const [showParkingLayer, setShowParkingLayer] = useState(false);
  const [showFestivalLayer, setShowFestivalLayer] = useState(initialShowFestivals);

  const [festivalStops, setFestivalStops] = useState<RouteMapStop[]>([]);
  const festivalMarkersRef = useRef<GoogleMarkerInstance[]>([]);
  const [currentBounds, setCurrentBounds] = useState<{
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  } | null>(null);

  const [internalSelectedStopId, setInternalSelectedStopId] = useState<number | null>(null);
  const selectedStopId = externalSelectedStopId ?? internalSelectedStopId;
  const setSelectedStopId = useCallback((id: number | null) => {
    setInternalSelectedStopId(id);
  }, []);
  const [hoveredMarkerKey, setHoveredMarkerKey] = useState<string | null>(null);
  const [selectedContext, setSelectedContext] =
    useState<SelectedContextTarget>(null);
  const selectedStationId =
    selectedContext?.type === "STATION" ? selectedContext.station.id : null;
  const selectedPoiId =
    selectedContext?.type === "POI" ? selectedContext.poi.id : null;
  const selectedFestivalId =
    selectedContext?.type === "FESTIVAL" ? selectedContext.stop.id : null;

  const focusStops = useMemo(() => {
    const nonDraft = stops.filter((s) => !s.isDraft);
    return nonDraft.length > 0 ? nonDraft : stops;
  }, [stops]);

  const stopsAnchor = useMemo(() => {
    if (focusStops.length === 0) {
      return searchAnchor
        ? {
          lat: searchAnchor.latitude,
          lng: searchAnchor.longitude,
          radius: 2000,
        }
        : { lat: DEFAULT_MAP_CENTER.lat, lng: DEFAULT_MAP_CENTER.lng, radius: 2000 };
    }
    const sumLat = focusStops.reduce((acc, s) => acc + s.latitude, 0);
    const sumLng = focusStops.reduce((acc, s) => acc + s.longitude, 0);
    const centerLat = sumLat / focusStops.length;
    const centerLng = sumLng / focusStops.length;

    let maxSpreadMeters = 900;
    for (const s of focusStops) {
      const walk = estimateWalkingRoute(
        centerLat,
        centerLng,
        s.latitude,
        s.longitude,
      );
      if (walk.walkingMeters > maxSpreadMeters) {
        maxSpreadMeters = walk.walkingMeters;
      }
    }
    return {
      lat: Math.round(centerLat * 1000) / 1000,
      lng: Math.round(centerLng * 1000) / 1000,
      radius: Math.min(Math.max(Math.round(maxSpreadMeters + 900), 2000), 5000),
    };
  }, [focusStops, searchAnchor]);

  const [surrounding, setSurrounding] = useState<MapSurroundingContext>(() =>
    buildFallbackMapContext(
      stopsAnchor.lat,
      stopsAnchor.lng,
      stopsAnchor.radius,
    ),
  );

  // Container size measurement for exact Web Mercator tile & pin projection
  const tileContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{
    width: number;
    height: number;
  }>({ width: 520, height: 420 });

  useEffect(() => {
    const node = tileContainerRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w > 40 && h > 40) {
        setContainerSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h },
        );
      }
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, [mapMode, isExpanded]);

  const currentAnchorKey = useMemo(() => {
    if (searchAnchor) {
      return `${searchAnchor.latitude.toFixed(4)},${searchAnchor.longitude.toFixed(4)}`;
    }
    return "default-anchor";
  }, [searchAnchor]);

  // Stable anchor center (guarantees map stays 100% steady when user filters categories or foods)
  const defaultAnchorCenter = useMemo<MapViewportState>(() => {
    if (searchAnchor) {
      return {
        centerLat: searchAnchor.latitude,
        centerLng: searchAnchor.longitude,
        zoom: 15,
      };
    }
    if (focusStops.length > 0) {
      return {
        centerLat: focusStops[0].latitude,
        centerLng: focusStops[0].longitude,
        zoom: 15,
      };
    }
    return {
      centerLat: DEFAULT_MAP_CENTER.lat,
      centerLng: DEFAULT_MAP_CENTER.lng,
      zoom: 15,
    };
  }, [searchAnchor, focusStops]);

  const [currentViewport, setCurrentViewport] =
    useState<MapViewportState>(defaultAnchorCenter);
  const [zoomAnimScale, setZoomAnimScale] = useState<number>(1);
  const zoomAnimTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const panLayerRef = useRef<HTMLDivElement | null>(null);
  const panRafRef = useRef<number | null>(null);
  const dragTotalOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [settledCenter, setSettledCenter] = useState<{
    lat: number;
    lng: number;
  }>(() => ({
    lat: defaultAnchorCenter.centerLat,
    lng: defaultAnchorCenter.centerLng,
  }));
  const lastKnownAnchorRef = useRef<string>(currentAnchorKey);
  const hasUserInteractedMapRef = useRef(false);
  const [isLocatingUser, setIsLocatingUser] = useState(false);

  // If no searchAnchor and no course stops exist (e.g. empty CourseBuilder map), center on user's current location
  useEffect(() => {
    if (searchAnchor || stops.length > 0) return;
    let active = true;
    void requestUserLocation().then((coords) => {
      if (!active || !coords || hasUserInteractedMapRef.current) return;
      setCurrentViewport((prev) => ({
        centerLat: coords.lat,
        centerLng: coords.lng,
        zoom: prev.zoom,
      }));
      setSettledCenter({ lat: coords.lat, lng: coords.lng });
      setGoogleView((prev) => ({ ...prev, lat: coords.lat, lng: coords.lng }));
      if (mapMode === "google" && mapInstanceRef.current) {
        mapInstanceRef.current.setCenter({ lat: coords.lat, lng: coords.lng });
      }
    });
    return () => {
      active = false;
    };
  }, [searchAnchor, stops.length, mapMode]);

  // Only update map center when user explicitly searches a brand new area via search bar, preserving user zoom
  useEffect(() => {
    if (lastKnownAnchorRef.current !== currentAnchorKey) {
      lastKnownAnchorRef.current = currentAnchorKey;
      setCurrentViewport((prev) => ({
        centerLat: defaultAnchorCenter.centerLat,
        centerLng: defaultAnchorCenter.centerLng,
        zoom: prev.zoom, // Preserve current zoom level
      }));
      setSettledCenter({
        lat: defaultAnchorCenter.centerLat,
        lng: defaultAnchorCenter.centerLng,
      });
    }
  }, [currentAnchorKey, defaultAnchorCenter]);

  const commitViewport = useCallback(
    (next: MapViewportState, isSettled = false) => {
      setCurrentViewport({
        centerLat: next.centerLat,
        centerLng: next.centerLng,
        zoom: clampZoom(next.zoom),
      });
      if (isSettled) {
        setSettledCenter({
          lat: next.centerLat,
          lng: next.centerLng,
        });
      }
    },
    [],
  );

  const prevActiveOrderRef = useRef<number | null>(null);
  useEffect(() => {
    if (activeOrder !== null && activeOrder !== prevActiveOrderRef.current) {
      prevActiveOrderRef.current = activeOrder;
      const target = stops.find((s) => s.order === activeOrder);
      if (target) {
        const nextZoom = Math.max(currentViewport.zoom, 16);
        queueMicrotask(() => {
          commitViewport(
            {
              centerLat: target.latitude,
              centerLng: target.longitude,
              zoom: nextZoom,
            },
            true,
          );
        });
      }
    }
  }, [activeOrder, stops, currentViewport.zoom, commitViewport]);

  const prevSelectedStopIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (
      externalSelectedStopId !== null &&
      externalSelectedStopId !== prevSelectedStopIdRef.current
    ) {
      prevSelectedStopIdRef.current = externalSelectedStopId;
      const target = stops.find((s) => s.id === externalSelectedStopId);
      if (target) {
        const nextZoom = Math.max(currentViewport.zoom, 16);
        queueMicrotask(() => {
          commitViewport(
            {
              centerLat: target.latitude,
              centerLng: target.longitude,
              zoom: nextZoom,
            },
            true,
          );
        });
      }
    }
  }, [externalSelectedStopId, stops, currentViewport.zoom, commitViewport]);

  const viewport: MapViewportState = currentViewport;

  // Google Maps JS API state
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<GoogleMapInstance | null>(null);
  const transitLayerRef = useRef<GoogleTransitLayerInstance | null>(null);
  const markersRef = useRef<GoogleMarkerInstance[]>([]);
  const contextMarkersRef = useRef<GoogleMarkerInstance[]>([]);
  const polylineRef = useRef<GooglePolylineInstance | null>(null);
  const infoWindowRef = useRef<GoogleInfoWindowInstance | null>(null);
  const onSelectStopRef = useRef(onSelectStop);
  const lastFitAnchorKeyRef = useRef<string>("");
  const [googleView, setGoogleView] = useState<{
    lat: number;
    lng: number;
    zoom: number;
  }>({
    lat: stopsAnchor.lat,
    lng: stopsAnchor.lng,
    zoom: 15,
  });

  useEffect(() => {
    onSelectStopRef.current = onSelectStop;
  }, [onSelectStop]);

  const handleZoomDelta = useCallback((delta: 1 | -1) => {
    if (mapMode === "google" && mapInstanceRef.current) {
      const cur = mapInstanceRef.current.getZoom() ?? 15;
      const next = clampZoom(cur + delta);
      mapInstanceRef.current.setZoom(next);
      setGoogleView((prev) => ({ ...prev, zoom: next }));
      return;
    }

    const cur = viewportRef.current;
    const nextZoom = clampZoom(cur.zoom + delta);
    if (nextZoom === cur.zoom) return;

    if (zoomAnimTimeoutRef.current) {
      clearTimeout(zoomAnimTimeoutRef.current);
    }

    // Step 1: Smooth camera lens scale animation
    setZoomAnimScale(delta > 0 ? 1.25 : 0.8);

    // Step 2: Settle to exact new integer zoom with sharp new tiles after visual transition
    zoomAnimTimeoutRef.current = setTimeout(() => {
      setZoomAnimScale(1);
      commitViewport({
        centerLat: cur.centerLat,
        centerLng: cur.centerLng,
        zoom: nextZoom,
      }, true);
    }, 150);
  }, [mapMode, commitViewport]);

  // Active viewport center (works across both Tile and Google Maps modes)
  const activeCenter = useMemo(() => {
    if (mapMode === "google") {
      return {
        lat: googleView.lat,
        lng: googleView.lng,
        zoom: googleView.zoom,
      };
    }
    return {
      lat: viewport.centerLat,
      lng: viewport.centerLng,
      zoom: viewport.zoom,
    };
  }, [mapMode, googleView, viewport]);

  const [isDragging, setIsDragging] = useState(false);

  const onVisibleFestivalsChangeRef = useRef(onVisibleFestivalsChange);
  useEffect(() => {
    onVisibleFestivalsChangeRef.current = onVisibleFestivalsChange;
  }, [onVisibleFestivalsChange]);

  // Compute exact visible lat/lng bounds across both Google Maps and Tile modes
  const visibleBounds = useMemo(() => {
    if (mapMode === "google" && currentBounds) {
      return currentBounds;
    }
    const vp: MapViewportState = {
      centerLat: activeCenter.lat,
      centerLng: activeCenter.lng,
      zoom: activeCenter.zoom,
    };
    const w = Math.max(containerSize.width, 320);
    const h = Math.max(containerSize.height, 260);
    const topLeft = containerPxToLatLng(0, 0, vp, w, h);
    const bottomRight = containerPxToLatLng(w, h, vp, w, h);
    return {
      minLat: Math.min(bottomRight.lat, topLeft.lat),
      maxLat: Math.max(bottomRight.lat, topLeft.lat),
      minLng: Math.min(topLeft.lng, bottomRight.lng),
      maxLng: Math.max(topLeft.lng, bottomRight.lng),
    };
  }, [
    mapMode,
    currentBounds,
    activeCenter.lat,
    activeCenter.lng,
    activeCenter.zoom,
    containerSize.width,
    containerSize.height,
  ]);

  // Debounced fetch of surrounding context (stations, landmarks, parking) only when active and not actively dragging
  useEffect(() => {
    const isAnyLayerActive =
      showSubwayLayer || showLandmarkLayer || showParkingLayer;
    if (!isAnyLayerActive || isDragging) {
      return;
    }

    let active = true;

    const roundedLat = Math.round(activeCenter.lat * 1000) / 1000;
    const roundedLng = Math.round(activeCenter.lng * 1000) / 1000;
    const queryRadius = computeZoomQueryRadius(activeCenter.zoom);

    const timer = setTimeout(async () => {
      if (!active) return;
      try {
        const params = new URLSearchParams({
          lat: String(roundedLat),
          lng: String(roundedLng),
          radius: String(queryRadius),
        });
        const res = await fetch(`/api/map/context?${params.toString()}`);
        if (!active || !res.ok) return;
        const data = (await res.json()) as MapSurroundingContext;
        if (active && Array.isArray(data.stations)) {
          setSurrounding((prev) =>
            mergeSurroundingContext(prev, data, roundedLat, roundedLng),
          );
        }
      } catch {
        if (active) {
          const fb = buildFallbackMapContext(
            roundedLat,
            roundedLng,
            queryRadius,
          );
          setSurrounding((prev) =>
            mergeSurroundingContext(prev, fb, roundedLat, roundedLng),
          );
        }
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    activeCenter.lat,
    activeCenter.lng,
    activeCenter.zoom,
    showSubwayLayer,
    showLandmarkLayer,
    showParkingLayer,
    isDragging,
  ]);

  // Viewport bounds-based festival synchronization (fetches 100% of festivals inside visible map bounds)
  useEffect(() => {
    if (!showFestivalLayer || isDragging) {
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await fetchFestivalsInBoundsApi({
          minLat: visibleBounds.minLat,
          maxLat: visibleBounds.maxLat,
          minLng: visibleBounds.minLng,
          maxLng: visibleBounds.maxLng,
          limit: 500,
        });

        if (active && Array.isArray(data)) {
          const mapped: RouteMapStop[] = data.map((item, idx) => ({
            id: item.id,
            order: idx + 1,
            name: item.name,
            address: item.address,
            categoryLabel: item.subCategory || "축제·행사",
            categoryGroup: item.categoryGroup,
            latitude: item.latitude,
            longitude: item.longitude,
            placeUrl: item.placeUrl,
            eventStartDate: item.eventStartDate,
            eventEndDate: item.eventEndDate,
          }));
          setFestivalStops(mapped);
          onVisibleFestivalsChangeRef.current?.(data);
        }
      } catch {
        // non-blocking
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showFestivalLayer, isDragging, visibleBounds]);

  // Closest stations sorted relative to settled map center (no recalculation jitter while dragging)
  // Showing at most 2 stations as per user request
  const visibleClosestStations = useMemo(() => {
    return [...surrounding.stations]
      .map((st) => ({
        ...st,
        distanceFromCenter: Math.round(
          calculateStraightMeters(
            settledCenter.lat,
            settledCenter.lng,
            st.latitude,
            st.longitude,
          ),
        ),
      }))
      .sort((a, b) => a.distanceFromCenter - b.distanceFromCenter)
      .slice(0, 2);
  }, [surrounding.stations, settledCenter.lat, settledCenter.lng]);

  const pinchStateRef = useRef<{
    startDist: number;
    scale: number;
    lastMidX: number;
    lastMidY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const lastPinchEndAtRef = useRef<number>(0);

  // Mouse wheel zoom & two-finger pinch zoom inside tile canvas without scrolling/zooming page
  const viewportRef = useRef(viewport);
  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  useEffect(() => {
    const node = tileContainerRef.current;
    if (!node || mapMode !== "tile") return;

    let lastWheelAt = 0;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelAt < 160) return;
      lastWheelAt = now;

      const delta: 1 | -1 = e.deltaY < 0 ? 1 : -1;
      handleZoomDelta(delta);
    }

    function applyPinchTransform(panX: number, panY: number, scale: number) {
      if (panRafRef.current !== null) return;
      panRafRef.current = window.requestAnimationFrame(() => {
        panRafRef.current = null;
        if (panLayerRef.current) {
          panLayerRef.current.style.transformOrigin = "center center";
          panLayerRef.current.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${scale})`;
        }
      });
    }

    function onTouchStart(e: TouchEvent) {
      if (e.touches.length < 2) return;
      e.preventDefault();
      hasUserInteractedMapRef.current = true;

      // Cancel any ongoing single-finger drag cleanly and commit accumulated pan
      if (dragStateRef.current) {
        dragStateRef.current = null;
        const { x: prevDx, y: prevDy } = dragTotalOffsetRef.current;
        dragTotalOffsetRef.current = { x: 0, y: 0 };
        if (prevDx !== 0 || prevDy !== 0) {
          const settledVp = panViewportByPixels(viewportRef.current, prevDx, prevDy);
          viewportRef.current = settledVp;
          commitViewport(settledVp, false);
        }
      }
      if (panRafRef.current !== null) {
        window.cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
      if (panLayerRef.current) {
        panLayerRef.current.style.transform = "translate3d(0px, 0px, 0)";
      }

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(
        10,
        Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
      );
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      pinchStateRef.current = {
        startDist: dist,
        scale: 1,
        lastMidX: midX,
        lastMidY: midY,
        panX: 0,
        panY: 0,
      };
      setIsDragging(true);
    }

    function onTouchMove(e: TouchEvent) {
      const st = pinchStateRef.current;
      if (!st || e.touches.length < 2) return;
      e.preventDefault();

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.max(
        10,
        Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
      );
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;

      st.scale = Math.min(2.4, Math.max(0.45, dist / st.startDist));
      st.panX += midX - st.lastMidX;
      st.panY += midY - st.lastMidY;
      st.lastMidX = midX;
      st.lastMidY = midY;

      applyPinchTransform(st.panX, st.panY, st.scale);
    }

    function onTouchEnd(e: TouchEvent) {
      const st = pinchStateRef.current;
      if (!st || e.touches.length >= 2) return;

      e.preventDefault();
      pinchStateRef.current = null;
      lastPinchEndAtRef.current = Date.now();
      if (panRafRef.current !== null) {
        window.cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
      if (panLayerRef.current) {
        panLayerRef.current.style.transform = "translate3d(0px, 0px, 0)";
      }

      const rawZoomDelta =
        st.scale >= 1.24
          ? Math.max(1, Math.round(Math.log2(st.scale)))
          : st.scale <= 0.8
            ? Math.min(-1, Math.round(Math.log2(st.scale)))
            : 0;

      const pannedVp =
        st.panX !== 0 || st.panY !== 0
          ? panViewportByPixels(viewportRef.current, st.panX, st.panY)
          : viewportRef.current;

      setIsDragging(false);
      commitViewport(
        {
          centerLat: pannedVp.centerLat,
          centerLng: pannedVp.centerLng,
          zoom: clampZoom(pannedVp.zoom + rawZoomDelta),
        },
        true,
      );
    }

    function preventSafariGesture(e: Event) {
      e.preventDefault();
    }

    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("touchstart", onTouchStart, { passive: false });
    node.addEventListener("touchmove", onTouchMove, { passive: false });
    node.addEventListener("touchend", onTouchEnd, { passive: false });
    node.addEventListener("touchcancel", onTouchEnd, { passive: false });
    node.addEventListener("gesturestart", preventSafariGesture, { passive: false });
    node.addEventListener("gesturechange", preventSafariGesture, { passive: false });
    node.addEventListener("gestureend", preventSafariGesture, { passive: false });
    return () => {
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("touchstart", onTouchStart);
      node.removeEventListener("touchmove", onTouchMove);
      node.removeEventListener("touchend", onTouchEnd);
      node.removeEventListener("touchcancel", onTouchEnd);
      node.removeEventListener("gesturestart", preventSafariGesture);
      node.removeEventListener("gesturechange", preventSafariGesture);
      node.removeEventListener("gestureend", preventSafariGesture);
    };
  }, [mapMode, commitViewport, handleZoomDelta]);

  // Pointer drag panning for tile mode
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (mapMode !== "tile") return;
    if (!e.isPrimary || pinchStateRef.current) return;
    if (Date.now() - lastPinchEndAtRef.current < 150) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest("button, a")) {
      return;
    }
    hasUserInteractedMapRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragTotalOffsetRef.current = { x: 0, y: 0 };
    if (panLayerRef.current) {
      panLayerRef.current.style.transform = "translate3d(0px, 0px, 0)";
    }
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    setIsDragging(true);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (pinchStateRef.current) return;
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;

    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    if (
      !st.moved &&
      Math.hypot(e.clientX - st.startX, e.clientY - st.startY) > 4
    ) {
      st.moved = true;
    }
    if (dx !== 0 || dy !== 0) {
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      dragTotalOffsetRef.current.x += dx;
      dragTotalOffsetRef.current.y += dy;
      if (panRafRef.current === null) {
        panRafRef.current = window.requestAnimationFrame(() => {
          panRafRef.current = null;
          if (panLayerRef.current) {
            const { x, y } = dragTotalOffsetRef.current;
            panLayerRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
          }
        });
      }
    }
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const st = dragStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (panRafRef.current !== null) {
      window.cancelAnimationFrame(panRafRef.current);
      panRafRef.current = null;
    }
    const totalDx = dragTotalOffsetRef.current.x;
    const totalDy = dragTotalOffsetRef.current.y;
    dragStateRef.current = null;
    dragTotalOffsetRef.current = { x: 0, y: 0 };
    if (panLayerRef.current) {
      panLayerRef.current.style.transform = "translate3d(0px, 0px, 0)";
    }
    setIsDragging(false);

    // Commit final settled viewport only on drag release
    if (totalDx !== 0 || totalDy !== 0) {
      const finalVp = panViewportByPixels(viewportRef.current, totalDx, totalDy);
      commitViewport(finalVp, true);
    }
  }

  // Google Maps Effect 1: Stops & Route Polyline (only fits bounds when stops/route change)
  useEffect(() => {
    if (!apiKey || mapMode !== "google") {
      return;
    }

    let cancelled = false;
    const unsubscribeAuthError = subscribeGoogleMapsAuthFailure(() => {
      if (!cancelled) {
        setMapMode("tile");
      }
    });

    loadGoogleMapsApi(apiKey)
      .then((gmaps) => {
        if (cancelled || !mapContainerRef.current) {
          return;
        }

        const defaultCenter =
          stops.length > 0
            ? { lat: stops[0].latitude, lng: stops[0].longitude }
            : searchAnchor
              ? { lat: searchAnchor.latitude, lng: searchAnchor.longitude }
              : DEFAULT_MAP_CENTER;

        if (!mapInstanceRef.current) {
          const mapInst = new gmaps.Map(mapContainerRef.current, {
            center: defaultCenter,
            zoom: 15,
            disableDefaultUI: true,
            scaleControl: true,
            clickableIcons: true,
            gestureHandling: "greedy",
            styles: activeTheme.googleStyles,
          });
          mapInst.addListener("dragstart", () => {
            setIsDragging(true);
          });
          mapInst.addListener("dragend", () => {
            setIsDragging(false);
          });
          mapInst.addListener("idle", () => {
            setIsDragging(false);
            const c = mapInst.getCenter?.();
            const z = mapInst.getZoom();
            if (c) {
              const nextCenter = { lat: c.lat(), lng: c.lng() };
              setGoogleView((prev) => ({
                ...nextCenter,
                zoom: typeof z === "number" ? z : prev.zoom,
              }));
              setSettledCenter(nextCenter);
            }
            const bounds = mapInst.getBounds?.();
            if (bounds) {
              const sw = bounds.getSouthWest();
              const ne = bounds.getNorthEast();
              setCurrentBounds({
                minLat: sw.lat(),
                maxLat: ne.lat(),
                minLng: sw.lng(),
                maxLng: ne.lng(),
              });
            }
          });
          mapInstanceRef.current = mapInst;
          infoWindowRef.current = new gmaps.InfoWindow();
          transitLayerRef.current = new gmaps.TransitLayer();
        } else {
          mapInstanceRef.current.setOptions({
            styles: activeTheme.googleStyles,
          });
        }

        const map = mapInstanceRef.current;

        markersRef.current.forEach((m) => m.setMap(null));
        markersRef.current = [];
        if (polylineRef.current) {
          polylineRef.current.setMap(null);
          polylineRef.current = null;
        }

        if (stops.length === 0) {
          map.setCenter(defaultCenter);
          map.setZoom(15);
          return;
        }

        const bounds = new gmaps.LatLngBounds();

        stops.forEach((stop) => {
          const pos = { lat: stop.latitude, lng: stop.longitude };
          bounds.extend(pos);
          const isActive = activeOrder === stop.order;

          const marker = new gmaps.Marker({
            position: pos,
            map,
            title: `${stop.order}. ${stop.name}`,
            zIndex: isActive ? 100 : 20 + stop.order,
            icon: {
              url: buildCategoryMarkerSvgUrl(
                stop.categoryGroup,
                stop.categoryLabel,
                isActive,
              ),
              scaledSize: new gmaps.Size(36, 36),
              anchor: new gmaps.Point(18, 18),
            },
          });

          marker.addListener("click", () => {
            const metaParts: string[] = [escapeHtml(stop.categoryLabel)];
            if (typeof stop.stayMinutes === "number") {
              metaParts.push(`${stop.stayMinutes}분 체류`);
            }
            if (typeof stop.estimatedCost === "number") {
              metaParts.push(
                stop.estimatedCost === 0
                  ? "무료"
                  : `2인 ${stop.estimatedCost.toLocaleString()}원`,
              );
            }

            infoWindowRef.current?.setContent(
              `<div style="padding:4px 6px;font-family:sans-serif;min-width:160px;">
                <div style="font-size:11px;font-weight:700;color:#E85D3F;">#${stop.order} ${metaParts.join(" · ")}</div>
                <div style="font-size:13px;font-weight:800;color:#1C1917;margin-top:2px;">${escapeHtml(stop.name)}</div>
                <div style="font-size:11px;color:#57534E;margin-top:2px;">${escapeHtml(stop.address)}</div>
              </div>`,
            );
            infoWindowRef.current?.open({ map, anchor: marker });
            setSelectedStopId(stop.id);
            onSelectStopRef.current?.(stop);
          });

          markersRef.current.push(marker);
        });

        const draftOnlyStops = stops.filter((s) => s.isDraft);
        const stopsToConnect =
          draftOnlyStops.length >= 2
            ? draftOnlyStops
            : stops.every((s) => s.isDraft) && stops.length >= 2
              ? stops
              : [];

        const pathPoints =
          polyline && polyline.length >= 2
            ? polyline.map((pt) => ({ lat: pt.latitude, lng: pt.longitude }))
            : stopsToConnect.map((s) => ({ lat: s.latitude, lng: s.longitude }));

        if (connectRoute && pathPoints.length >= 2) {
          polylineRef.current = new gmaps.Polyline({
            path: pathPoints,
            geodesic: true,
            strokeColor: activeTheme.routeStroke,
            strokeOpacity: 0.92,
            strokeWeight: 4,
            icons: [
              {
                icon: {
                  path: gmaps.SymbolPath.FORWARD_CLOSED_ARROW,
                  scale: 3,
                  strokeColor: activeTheme.routeStroke,
                  fillColor: activeTheme.routeStroke,
                  fillOpacity: 1,
                },
                offset: "50%",
                repeat: "90px",
              },
            ],
            map,
          });
        }

        // Only fit bounds on initial load or when explicit searchAnchor changes to a new area
        if (lastFitAnchorKeyRef.current !== currentAnchorKey) {
          lastFitAnchorKeyRef.current = currentAnchorKey;
          if (focusStops.length === 1) {
            map.setCenter({
              lat: focusStops[0].latitude,
              lng: focusStops[0].longitude,
            });
            map.setZoom(16);
          } else if (focusStops.length > 1) {
            const focusBounds = new gmaps.LatLngBounds();
            focusStops.forEach((s) =>
              focusBounds.extend({ lat: s.latitude, lng: s.longitude }),
            );
            map.fitBounds(focusBounds, {
              top: 56,
              right: 56,
              bottom: 88,
              left: 56,
            });
          } else {
            map.fitBounds(bounds, { top: 56, right: 56, bottom: 88, left: 56 });
          }
        }

        if (activeOrder !== null) {
          const target = stops.find((s) => s.order === activeOrder);
          if (target) {
            map.panTo({ lat: target.latitude, lng: target.longitude });
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMapMode("tile");
        }
      });

    return () => {
      cancelled = true;
      unsubscribeAuthError();
    };
  }, [
    apiKey,
    mapMode,
    stops,
    focusStops,
    polyline,
    connectRoute,
    activeOrder,
    activeTheme,
    searchAnchor,
    currentAnchorKey,
    setSelectedStopId,
  ]);

  // Google Maps Effect 2: Surrounding Stations, Landmarks/Parks & Parking markers (updates on pan without resetting camera)
  useEffect(() => {
    if (!apiKey || mapMode !== "google") {
      return;
    }
    const map = mapInstanceRef.current;
    const gmaps = window.google?.maps;
    if (!map || !gmaps) {
      return;
    }

    transitLayerRef.current?.setMap(showSubwayLayer ? map : null);
    contextMarkersRef.current.forEach((m) => m.setMap(null));
    contextMarkersRef.current = [];

    if (showSubwayLayer) {
      surrounding.stations.forEach((st) => {
        const primaryColor = st.lines[0]?.color ?? "#0EA5E9";
        const stMarker = new gmaps.Marker({
          position: { lat: st.latitude, lng: st.longitude },
          map,
          title: `${st.name} (${st.lines.map((l) => l.label).join("·")})`,
          zIndex: 8,
          icon: {
            url: buildStationMarkerSvgUrl(primaryColor),
            scaledSize: new gmaps.Size(28, 28),
            anchor: new gmaps.Point(14, 14),
          },
        });
        stMarker.addListener("click", () => {
          setSelectedContext({ type: "STATION", station: st });
        });
        contextMarkersRef.current.push(stMarker);
      });
    }

    if (showLandmarkLayer) {
      surrounding.landmarks.forEach((lm) => {
        const lmMarker = new gmaps.Marker({
          position: { lat: lm.latitude, lng: lm.longitude },
          map,
          title: `${lm.name} (${lm.categoryLabel})`,
          zIndex: 5,
          icon: {
            url: buildPoiMarkerSvgUrl(lm.kind),
            scaledSize: new gmaps.Size(22, 22),
            anchor: new gmaps.Point(11, 11),
          },
        });
        lmMarker.addListener("click", () => {
          setSelectedContext({ type: "POI", poi: lm });
        });
        contextMarkersRef.current.push(lmMarker);
      });
    }

    if (showParkingLayer) {
      surrounding.parkings.forEach((pk) => {
        const pkMarker = new gmaps.Marker({
          position: { lat: pk.latitude, lng: pk.longitude },
          map,
          title: `${pk.name} (주차장)`,
          zIndex: 6,
          icon: {
            url: buildPoiMarkerSvgUrl("PARKING"),
            scaledSize: new gmaps.Size(22, 22),
            anchor: new gmaps.Point(11, 11),
          },
        });
        pkMarker.addListener("click", () => {
          setSelectedContext({ type: "POI", poi: pk });
        });
        contextMarkersRef.current.push(pkMarker);
      });
    }

    festivalMarkersRef.current.forEach((m) => m.setMap(null));
    festivalMarkersRef.current = [];

    if (showFestivalLayer) {
      festivalStops.forEach((fest) => {
        // Prevent duplicate pin if already in main course stops
        if (stops.some((s) => s.id === fest.id)) return;

        const isSelected = selectedFestivalId === fest.id;
        const fMarker = new gmaps.Marker({
          position: { lat: fest.latitude, lng: fest.longitude },
          map,
          title: `[행사·축제] ${fest.name}`,
          zIndex: isSelected ? 100 : 7,
          icon: {
            url: buildCategoryMarkerSvgUrl(
              fest.categoryGroup,
              "축제·행사",
              isSelected,
            ),
            scaledSize: new gmaps.Size(34, 34),
            anchor: new gmaps.Point(17, 17),
          },
        });
        fMarker.addListener("click", () => {
          setSelectedContext({ type: "FESTIVAL", stop: fest });
        });
        festivalMarkersRef.current.push(fMarker);
      });
    }
  }, [
    apiKey,
    mapMode,
    surrounding,
    showSubwayLayer,
    showLandmarkLayer,
    showParkingLayer,
    showFestivalLayer,
    festivalStops,
    stops,
    selectedFestivalId,
  ]);

  const visibleRadiusMeters = useMemo(() => {
    const cornerMeters = calculateStraightMeters(
      activeCenter.lat,
      activeCenter.lng,
      visibleBounds.maxLat,
      visibleBounds.maxLng,
    );
    return Math.max(500, Math.round(cornerMeters));
  }, [activeCenter.lat, activeCenter.lng, visibleBounds.maxLat, visibleBounds.maxLng]);

  // Detect whether map was panned away (> 220m) or zoomed significantly (>= 30% radius change)
  // Evaluated against settledCenter so walking time calculations never flicker during active mouse drag
  const hasMovedFromSearchOrigin = useMemo(() => {
    if (!onSearchInArea) return false;
    const refLat = searchAnchor?.latitude ?? defaultAnchorCenter.centerLat;
    const refLng = searchAnchor?.longitude ?? defaultAnchorCenter.centerLng;
    const dist = calculateStraightMeters(
      refLat,
      refLng,
      settledCenter.lat,
      settledCenter.lng,
    );
    if (dist >= 220) {
      return true;
    }
    if (searchedRadiusMeters && searchedRadiusMeters > 0) {
      const targetViewRadius = Math.min(10000, Math.max(500, visibleRadiusMeters));
      const ratioDiff = Math.abs(targetViewRadius - searchedRadiusMeters) / searchedRadiusMeters;
      if (ratioDiff >= 0.3) {
        return true;
      }
    }
    return false;
  }, [
    onSearchInArea,
    searchAnchor,
    defaultAnchorCenter.centerLat,
    defaultAnchorCenter.centerLng,
    settledCenter.lat,
    settledCenter.lng,
    searchedRadiusMeters,
    visibleRadiusMeters,
  ]);

  const inferredAreaHint = useMemo(() => {
    const nearestSt = visibleClosestStations[0];
    if (nearestSt && nearestSt.distanceFromCenter <= 1100) {
      return `${nearestSt.name} 주변`;
    }
    const nearestLm = surrounding.landmarks
      .map((lm) => ({
        lm,
        d: calculateStraightMeters(
          activeCenter.lat,
          activeCenter.lng,
          lm.latitude,
          lm.longitude,
        ),
      }))
      .sort((a, b) => a.d - b.d)[0];
    if (nearestLm && nearestLm.d <= 900) {
      return `${nearestLm.lm.name} 주변`;
    }
    return "현재 지도 영역";
  }, [
    visibleClosestStations,
    surrounding.landmarks,
    activeCenter.lat,
    activeCenter.lng,
  ]);

  // Tile Map Projections
  const visibleTiles = useMemo(
    () =>
      getVisibleOsmTiles(viewport, containerSize.width, containerSize.height),
    [viewport, containerSize.width, containerSize.height],
  );

  const activeStop = useMemo(() => {
    if (selectedStopId !== null) {
      const byId = stops.find((s) => s.id === selectedStopId);
      if (byId) return byId;
    }
    if (activeOrder !== null) {
      return stops.find((s) => s.order === activeOrder) ?? null;
    }
    return null;
  }, [stops, selectedStopId, activeOrder]);

  // Unified pixel projection, de-stacking, and priority-ordered directional label collision resolution
  // Priority: selected/draft -> stations (1) -> landmarks/parks (2) -> parkings (3) -> festivals (4) -> regular spots (5)
  interface ProjectedPin {
    markerKey: string;
    kind: "STATION" | "POI" | "FESTIVAL" | "STOP";
    priorityGroup: 1 | 2 | 3 | 4 | 5;
    orderIndex: number;
    name: string;
    title: string;
    iconColor: string;
    iconType: "STATION" | "PARK" | "LANDMARK" | "PARKING" | "STOP";
    stop?: RouteMapStop;
    station?: SubwayStationPoi;
    poi?: SurroundingPoi;
    latitude: number;
    longitude: number;
    rawX: number;
    rawY: number;
    x: number;
    y: number;
    isOffset: boolean;
    inViewport: boolean;
    isSelected: boolean;
    isDraft: boolean;
    baseShowFullLabel: boolean;
    preferredDir: "right" | "left";
  }

  interface ProjectedCluster {
    clusterKey: string;
    latitude: number;
    longitude: number;
    x: number;
    y: number;
    totalCount: number;
    festivalCount: number;
    stopCount: number;
    isMainlyFestival: boolean;
    hasSelected: boolean;
    title: string;
  }

  const { visiblePins: projectedPins, clusters: projectedClusters } = useMemo(() => {
    type Box2D = { left: number; right: number; top: number; bottom: number };

    const isPointInViewport = (px: number, py: number) =>
      px >= -80 &&
      px <= containerSize.width + 80 &&
      py >= -40 &&
      py <= containerSize.height + 40;

    const allPins: ProjectedPin[] = [];

    if (showSubwayLayer) {
      surrounding.stations.forEach((st, idx) => {
        const px = latLngToContainerPx(
          st.latitude,
          st.longitude,
          viewport,
          containerSize.width,
          containerSize.height,
        );
        const isSelected = selectedStationId === st.id;
        const lineLabels = st.lines.map((l) => l.label).join("·");
        allPins.push({
          markerKey: `station:${st.id}`,
          kind: "STATION",
          priorityGroup: 1,
          orderIndex: idx,
          name: st.name,
          title: lineLabels ? `${st.name} (${lineLabels})` : st.name,
          iconColor: st.lines[0]?.color ?? "#0284C7",
          iconType: "STATION",
          station: st,
          latitude: st.latitude,
          longitude: st.longitude,
          rawX: px.x,
          rawY: px.y,
          x: px.x,
          y: px.y,
          isOffset: false,
          inViewport: isPointInViewport(px.x, px.y),
          isSelected,
          isDraft: false,
          baseShowFullLabel: isSelected,
          preferredDir: "right",
        });
      });
    }

    if (showLandmarkLayer) {
      surrounding.landmarks.forEach((lm, idx) => {
        const px = latLngToContainerPx(
          lm.latitude,
          lm.longitude,
          viewport,
          containerSize.width,
          containerSize.height,
        );
        const isSelected = selectedPoiId === lm.id;
        allPins.push({
          markerKey: `poi:${lm.id}`,
          kind: "POI",
          priorityGroup: 2,
          orderIndex: idx,
          name: lm.name,
          title: `${lm.name} (${lm.categoryLabel})`,
          iconColor: lm.kind === "PARK" ? "#059669" : "#0D9488",
          iconType: lm.kind === "PARK" ? "PARK" : "LANDMARK",
          poi: lm,
          latitude: lm.latitude,
          longitude: lm.longitude,
          rawX: px.x,
          rawY: px.y,
          x: px.x,
          y: px.y,
          isOffset: false,
          inViewport: isPointInViewport(px.x, px.y),
          isSelected,
          isDraft: false,
          baseShowFullLabel: isSelected,
          preferredDir: "right",
        });
      });
    }

    if (showParkingLayer) {
      surrounding.parkings.forEach((pk, idx) => {
        const px = latLngToContainerPx(
          pk.latitude,
          pk.longitude,
          viewport,
          containerSize.width,
          containerSize.height,
        );
        const isSelected = selectedPoiId === pk.id;
        allPins.push({
          markerKey: `poi:${pk.id}`,
          kind: "POI",
          priorityGroup: 3,
          orderIndex: idx,
          name: pk.name,
          title: `${pk.name} (주차장)`,
          iconColor: "#2563EB",
          iconType: "PARKING",
          poi: pk,
          latitude: pk.latitude,
          longitude: pk.longitude,
          rawX: px.x,
          rawY: px.y,
          x: px.x,
          y: px.y,
          isOffset: false,
          inViewport: isPointInViewport(px.x, px.y),
          isSelected,
          isDraft: false,
          baseShowFullLabel: isSelected,
          preferredDir: "right",
        });
      });
    }

    const stopIdSet = new Set(stops.map((s) => s.id));

    if (showFestivalLayer) {
      festivalStops.forEach((fest, idx) => {
        if (stopIdSet.has(fest.id)) return;
        const px = latLngToContainerPx(
          fest.latitude,
          fest.longitude,
          viewport,
          containerSize.width,
          containerSize.height,
        );
        const isSelected = selectedFestivalId === fest.id;
        allPins.push({
          markerKey: `fest:${fest.id}`,
          kind: "FESTIVAL",
          priorityGroup: 4,
          orderIndex: idx,
          name: fest.name,
          title: `[행사·축제] ${fest.name}`,
          iconColor: "#DB2777",
          iconType: "STOP",
          stop: fest,
          latitude: fest.latitude,
          longitude: fest.longitude,
          rawX: px.x,
          rawY: px.y,
          x: px.x,
          y: px.y,
          isOffset: false,
          inViewport: isPointInViewport(px.x, px.y),
          isSelected,
          isDraft: false,
          baseShowFullLabel: isSelected,
          preferredDir: "right",
        });
      });
    }

    for (const stop of stops) {
      const px = latLngToContainerPx(
        stop.latitude,
        stop.longitude,
        viewport,
        containerSize.width,
        containerSize.height,
      );
      const isSelected =
        activeStop?.id === stop.id || activeOrder === stop.order;
      const isFestival = Boolean(
        (stop.eventStartDate && stop.eventEndDate) ||
        stop.categoryLabel.includes("축제") ||
        stop.categoryLabel.includes("행사"),
      );
      const visual = getStopCategoryVisual(
        stop.categoryGroup,
        stop.categoryLabel,
      );
      allPins.push({
        markerKey: `stop:${stop.id}:${stop.order}`,
        kind: "STOP",
        priorityGroup: isFestival ? 4 : 5,
        orderIndex: stop.order,
        name: stop.name,
        title: isFestival
          ? `[행사·축제] ${stop.name}`
          : `${stop.order}. ${stop.name} (${stop.categoryLabel})`,
        iconColor: visual.color,
        iconType: "STOP",
        stop,
        latitude: stop.latitude,
        longitude: stop.longitude,
        rawX: px.x,
        rawY: px.y,
        x: px.x,
        y: px.y,
        isOffset: false,
        inViewport: isPointInViewport(px.x, px.y),
        isSelected,
        isDraft: Boolean(stop.isDraft),
        baseShowFullLabel: isSelected,
        preferredDir: "right",
      });
    }

    // Step 1: Naver-Map Style Zoom-Responsive Density Cap + Hotspot Clustering
    // Shows well-spaced top representatives when zoomed out, and reveals more spots as user zooms in
    const viewportPins = allPins.filter((p) => p.inViewport);
    const hasAnyDraftStop = stops.some((s) => s.isDraft);
    const isDedicatedCourseView = connectRoute && !hasAnyDraftStop;

    const STOP_QUOTA =
      viewport.zoom <= 12
        ? 14
        : viewport.zoom === 13
          ? 20
          : viewport.zoom === 14
            ? 24
            : viewport.zoom === 15
              ? 28
              : viewport.zoom === 16
                ? 60
                : viewport.zoom === 17
                  ? 120
                  : Infinity;
    const MIN_STOP_SPACING_PX =
      viewport.zoom <= 12
        ? 68
        : viewport.zoom === 13
          ? 60
          : viewport.zoom === 14
            ? 54
            : viewport.zoom === 15
              ? 48
              : viewport.zoom === 16
                ? 32
                : viewport.zoom === 17
                  ? 18
                  : 0;

    // Pre-compute walking segment midpoints so background candidates/clusters avoid covering them
    const draftLineMidpoints: Array<{ x: number; y: number }> = [];
    if (connectRoute) {
      const routeLineStops = (
        hasAnyDraftStop ? stops.filter((s) => s.isDraft) : stops
      )
        .slice()
        .sort((a, b) => a.order - b.order);
      for (let i = 0; i < routeLineStops.length - 1; i++) {
        const aPx = latLngToContainerPx(
          routeLineStops[i].latitude,
          routeLineStops[i].longitude,
          viewport,
          containerSize.width,
          containerSize.height,
        );
        const bPx = latLngToContainerPx(
          routeLineStops[i + 1].latitude,
          routeLineStops[i + 1].longitude,
          viewport,
          containerSize.width,
          containerSize.height,
        );
        if (Math.hypot(bPx.x - aPx.x, bPx.y - aPx.y) >= 68) {
          draftLineMidpoints.push({
            x: (aPx.x + bPx.x) / 2,
            y: (aPx.y + bPx.y) / 2,
          });
        }
      }
    }

    const alwaysVisiblePins: ProjectedPin[] = [];
    const generalStopPins: ProjectedPin[] = [];
    const generalFestivalPins: ProjectedPin[] = [];
    const generalPoiPins: ProjectedPin[] = [];

    for (const p of viewportPins) {
      const isRoutePinned =
        p.isDraft || p.isSelected || (isDedicatedCourseView && p.kind === "STOP");
      if (isRoutePinned || p.kind === "STATION") {
        alwaysVisiblePins.push(p);
      } else if (p.kind === "FESTIVAL") {
        generalFestivalPins.push(p);
      } else if (p.kind === "POI") {
        generalPoiPins.push(p);
      } else {
        generalStopPins.push(p);
      }
    }

    // Interleave general stops by category group so restaurants/cafes/exhibitions/parks stay balanced
    const buckets = new Map<string, ProjectedPin[]>();
    for (const p of generalStopPins) {
      const key = p.stop?.categoryGroup ?? "ETC";
      const list = buckets.get(key);
      if (list) list.push(p);
      else buckets.set(key, [p]);
    }
    const balancedStopPins: ProjectedPin[] = [];
    const bucketQueues = Array.from(buckets.values());
    let roundIdx = 0;
    while (balancedStopPins.length < generalStopPins.length) {
      let added = false;
      for (const q of bucketQueues) {
        if (roundIdx < q.length) {
          balancedStopPins.push(q[roundIdx]);
          added = true;
        }
      }
      if (!added) break;
      roundIdx++;
    }

    const selectedGeneralStops: ProjectedPin[] = [];
    const suppressedStops: ProjectedPin[] = [];

    if (MIN_STOP_SPACING_PX <= 0 || balancedStopPins.length <= 10) {
      selectedGeneralStops.push(...balancedStopPins);
    } else {
      const spacingTrackers: Array<{ x: number; y: number }> = [
        ...alwaysVisiblePins.map((p) => ({ x: p.x, y: p.y })),
      ];
      for (const pin of balancedStopPins) {
        if (selectedGeneralStops.length >= STOP_QUOTA) {
          suppressedStops.push(pin);
          continue;
        }
        const hitsRouteMid = draftLineMidpoints.some(
          (m) => Math.abs(pin.x - m.x) < 48 && Math.abs(pin.y - m.y) < 24,
        );
        const hitsVisible = spacingTrackers.some(
          (pt) => Math.hypot(pin.x - pt.x, pin.y - pt.y) < MIN_STOP_SPACING_PX,
        );
        if (hitsRouteMid || hitsVisible) {
          suppressedStops.push(pin);
          continue;
        }
        selectedGeneralStops.push(pin);
        spacingTrackers.push({ x: pin.x, y: pin.y });
      }
    }

    // Also lightly thin overlapping festivals when zoomed out (clusters handle dense festival pockets)
    const selectedFestivals: ProjectedPin[] = [];
    const suppressedFestivals: ProjectedPin[] = [];
    if (viewport.zoom >= 16 || generalFestivalPins.length <= 6) {
      selectedFestivals.push(...generalFestivalPins);
    } else {
      const festSpacing = viewport.zoom <= 13 ? 52 : 38;
      for (const fest of generalFestivalPins) {
        const overlaps = selectedFestivals.some(
          (s) => Math.hypot(fest.x - s.x, fest.y - s.y) < festSpacing,
        );
        if (overlaps) {
          suppressedFestivals.push(fest);
        } else {
          selectedFestivals.push(fest);
        }
      }
    }

    // Thin dense background POIs at lower zooms
    const selectedPois: ProjectedPin[] = [];
    const poiSpacing = viewport.zoom <= 14 ? 56 : viewport.zoom === 15 ? 42 : 0;
    for (const poi of generalPoiPins) {
      if (
        poiSpacing > 0 &&
        (selectedPois.some((s) => Math.hypot(poi.x - s.x, poi.y - s.y) < poiSpacing) ||
          alwaysVisiblePins.some((s) => Math.hypot(poi.x - s.x, poi.y - s.y) < 34))
      ) {
        continue;
      }
      selectedPois.push(poi);
    }

    const unclusteredPins: ProjectedPin[] = [
      ...alwaysVisiblePins,
      ...selectedGeneralStops,
      ...selectedFestivals,
      ...selectedPois,
    ];
    const finalClusters: ProjectedCluster[] = [];

    // Cluster only substantial hidden hotspots (never clutter Z15 with tiny 2~5 pin pills)
    const hotspotPool = [...suppressedStops, ...suppressedFestivals];
    const shouldBuildHotspots = viewport.zoom <= 15 && hotspotPool.length > 0;
    const MIN_CLUSTER_SIZE =
      viewport.zoom <= 13 ? 4 : viewport.zoom === 14 ? 6 : 9;
    const HOTSPOT_RADIUS_PX =
      viewport.zoom <= 13 ? 96 : viewport.zoom === 14 ? 90 : 88;
    const MAX_CLUSTERS_PER_VIEW =
      viewport.zoom <= 14 ? 7 : 5;

    if (shouldBuildHotspots) {
      const visited = new Set<string>();
      const rawClusters: ProjectedCluster[] = [];

      for (let i = 0; i < hotspotPool.length; i++) {
        const pinA = hotspotPool[i];
        if (visited.has(pinA.markerKey)) continue;

        const group: ProjectedPin[] = [pinA];
        visited.add(pinA.markerKey);

        for (let j = i + 1; j < hotspotPool.length; j++) {
          const pinB = hotspotPool[j];
          if (visited.has(pinB.markerKey)) continue;
          if (Math.hypot(pinB.x - pinA.x, pinB.y - pinA.y) <= HOTSPOT_RADIUS_PX) {
            group.push(pinB);
            visited.add(pinB.markerKey);
          }
        }

        const festivalCount = group.filter(
          (p) => p.kind === "FESTIVAL" || p.stop?.categoryLabel.includes("축제"),
        ).length;
        const stopCount = group.length - festivalCount;
        const isMainlyFestival = festivalCount > stopCount;
        const threshold = isMainlyFestival ? 3 : MIN_CLUSTER_SIZE;

        if (group.length >= threshold) {
          const avgLat =
            group.reduce((sum, p) => sum + p.latitude, 0) / group.length;
          const avgLng =
            group.reduce((sum, p) => sum + p.longitude, 0) / group.length;
          const clusterPx = latLngToContainerPx(
            avgLat,
            avgLng,
            viewport,
            containerSize.width,
            containerSize.height,
          );
          rawClusters.push({
            clusterKey: `cluster:${Math.round(avgLat * 1000)}:${Math.round(avgLng * 1000)}:${group.length}`,
            latitude: avgLat,
            longitude: avgLng,
            x: clusterPx.x,
            y: clusterPx.y,
            totalCount: group.length,
            festivalCount,
            stopCount,
            isMainlyFestival,
            hasSelected: false,
            title: isMainlyFestival
              ? `행사·축제 ${festivalCount}곳`
              : `주변 장소 +${group.length}곳 (클릭하여 확대)`,
          });
        }
      }

      const mergeTwoClusters = (
        a: ProjectedCluster,
        b: ProjectedCluster,
        keepAnchorPosition = false,
      ): ProjectedCluster => {
        const total = a.totalCount + b.totalCount;
        const festivalCount = a.festivalCount + b.festivalCount;
        const stopCount = a.stopCount + b.stopCount;
        const isMainlyFestival = festivalCount > stopCount;
        return {
          clusterKey: `${a.clusterKey}+${b.totalCount}`,
          latitude:
            (a.latitude * a.totalCount + b.latitude * b.totalCount) / total,
          longitude:
            (a.longitude * a.totalCount + b.longitude * b.totalCount) / total,
          x: keepAnchorPosition
            ? a.x
            : (a.x * a.totalCount + b.x * b.totalCount) / total,
          y: keepAnchorPosition
            ? a.y
            : (a.y * a.totalCount + b.y * b.totalCount) / total,
          totalCount: total,
          festivalCount,
          stopCount,
          isMainlyFestival,
          hasSelected: a.hasSelected || b.hasSelected,
          title: isMainlyFestival
            ? `행사·축제 ${festivalCount}곳`
            : `주변 장소 +${total}곳 (클릭하여 확대)`,
        };
      };

      // Merge nearby hotspots so only clean major badges remain
      let workingClusters = rawClusters;
      let mergedAny = true;
      let mergePasses = 0;
      while (mergedAny && mergePasses < 16) {
        mergedAny = false;
        mergePasses += 1;
        const nextPass: ProjectedCluster[] = [];
        for (const c of workingClusters) {
          const overlapIdx = nextPass.findIndex(
            (m) => Math.hypot(m.x - c.x, m.y - c.y) < 105,
          );
          if (overlapIdx >= 0) {
            nextPass[overlapIdx] = mergeTwoClusters(nextPass[overlapIdx], c);
            mergedAny = true;
          } else {
            nextPass.push(c);
          }
        }
        workingClusters = nextPass;
      }

      workingClusters.sort((a, b) => b.totalCount - a.totalCount);

      // Place top hotspot badges cleanly without colliding with route stops, walking badges, or pins
      const candidateOffsets: ReadonlyArray<readonly [number, number]> = [
        [0, 0],
        [0, -34],
        [0, 34],
        [-42, 0],
        [42, 0],
        [-36, -32],
        [36, -32],
        [-36, 32],
        [36, 32],
      ];
      const placedClusters: ProjectedCluster[] = [];
      for (const c of workingClusters) {
        if (placedClusters.length >= MAX_CLUSTERS_PER_VIEW) break;

        const isClearOfRouteAndPins = (cx: number, cy: number) =>
          !alwaysVisiblePins.some(
            (p) => Math.abs(cx - p.x) < 58 && Math.abs(cy - p.y) < 40,
          ) &&
          !draftLineMidpoints.some(
            (m) => Math.abs(cx - m.x) < 68 && Math.abs(cy - m.y) < 32,
          ) &&
          !unclusteredPins.some(
            (p) => Math.abs(cx - p.x) < 36 && Math.abs(cy - p.y) < 32,
          ) &&
          !placedClusters.some(
            (other) => Math.hypot(cx - other.x, cy - other.y) < 92,
          );

        const isInsideComfortableBounds = (cx: number, cy: number) =>
          cx >= 36 &&
          cx <= containerSize.width - 36 &&
          cy >= 26 &&
          cy <= containerSize.height - 26 &&
          !(cy < 62 && Math.abs(cx - containerSize.width / 2) < 125);

        let chosen: { x: number; y: number } | null = null;
        for (const [dx, dy] of candidateOffsets) {
          const cx = c.x + dx;
          const cy = c.y + dy;
          if (isInsideComfortableBounds(cx, cy) && isClearOfRouteAndPins(cx, cy)) {
            chosen = { x: cx, y: cy };
            break;
          }
        }
        if (chosen) {
          placedClusters.push({ ...c, x: chosen.x, y: chosen.y });
        }
      }

      finalClusters.push(...placedClusters);
    }

    // Micro de-collision for any identically overlapping visible pins (< 3px)
    for (let i = 0; i < unclusteredPins.length; i++) {
      const pA = unclusteredPins[i];
      let overlapCount = 0;
      for (let j = 0; j < i; j++) {
        const pB = unclusteredPins[j];
        if (Math.hypot(pA.rawX - pB.rawX, pA.rawY - pB.rawY) < 3) {
          overlapCount++;
        }
      }
      if (overlapCount > 0) {
        const angle = (overlapCount * 2.39996) % (Math.PI * 2);
        const offset = Math.min(18, overlapCount * 12);
        pA.x = pA.rawX + Math.cos(angle) * offset;
        pA.y = pA.rawY + Math.sin(angle) * offset;
        pA.isOffset = true;
      } else {
        pA.x = pA.rawX;
        pA.y = pA.rawY;
        pA.isOffset = false;
      }
    }

    // Step 2: Icon-anchored directional label collision detection (Only enabled at zoom >= 14)
    // Add safety margins so labels don't suffocate each other with tight overlaps
    const SAFETY_MARGIN_X = 14;
    const SAFETY_MARGIN_Y = 6;

    const boxesOverlap = (a: Box2D, b: Box2D) =>
      a.left - SAFETY_MARGIN_X < b.right &&
      a.right + SAFETY_MARGIN_X > b.left &&
      a.top - SAFETY_MARGIN_Y < b.bottom &&
      a.bottom + SAFETY_MARGIN_Y > b.top;

    const iconBoxes = unclusteredPins.map((p, idx) => ({
      pinIdx: idx,
      box: {
        left: p.x - 15,
        right: p.x + 15,
        top: p.y - 15,
        bottom: p.y + 15,
      } satisfies Box2D,
    }));

    const estimatePillWidth = (pin: ProjectedPin) => {
      let textPx = 0;
      for (const ch of pin.name) {
        textPx += ch.charCodeAt(0) > 127 ? 10 : 6.5;
        if (textPx >= 112) {
          textPx = 112;
          break;
        }
      }
      const draftPx = pin.isDraft ? 18 : 0;
      return Math.round(42 + textPx + draftPx);
    };

    const prioritizedIndices = unclusteredPins.map((_, i) => i).sort((ia, ib) => {
      const a = unclusteredPins[ia];
      const b = unclusteredPins[ib];
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      if (a.isDraft !== b.isDraft) return a.isDraft ? -1 : 1;
      if (a.priorityGroup !== b.priorityGroup) {
        return a.priorityGroup - b.priorityGroup;
      }
      return a.orderIndex - b.orderIndex;
    });

    const occupiedPillBoxes: Box2D[] = [];

    // Reserve cluster badge bounding boxes so expanded labels NEVER collide with clusters
    for (const c of finalClusters) {
      const digits = String(c.totalCount).length;
      const halfW = Math.round(25 + digits * 4);
      occupiedPillBoxes.push({
        left: c.x - halfW,
        right: c.x + halfW,
        top: c.y - 16,
        bottom: c.y + 16,
      });
    }

    // Reserve top-center "이 지역에서 다시 탐색" pill space when active
    if (onSearchInArea) {
      occupiedPillBoxes.push({
        left: Math.max(0, containerSize.width / 2 - 115),
        right: Math.min(containerSize.width, containerSize.width / 2 + 115),
        top: 0,
        bottom: 58,
      });
    }

    // Cap maximum expanded candidate labels per screen to keep map spacious and airy
    // Selected spots and user draft spots are ALWAYS prioritized!
    const MAX_GENERAL_LABELS =
      viewport.zoom >= 17 ? 8 : viewport.zoom >= 15 ? 6 : 4;
    let generalLabelCount = 0;

    for (const idx of prioritizedIndices) {
      const pin = unclusteredPins[idx];
      const pillWidth = estimatePillWidth(pin);
      const rightBox: Box2D = {
        left: pin.x - 14,
        right: pin.x - 14 + pillWidth,
        top: pin.y - 14,
        bottom: pin.y + 14,
      };
      const leftBox: Box2D = {
        left: pin.x + 14 - pillWidth,
        right: pin.x + 14,
        top: pin.y - 14,
        bottom: pin.y + 14,
      };

      const countIconHits = (box: Box2D) =>
        iconBoxes.reduce(
          (acc, other) =>
            other.pinIdx !== idx && boxesOverlap(box, other.box) ? acc + 1 : acc,
          0,
        );
      const countPillHits = (box: Box2D) =>
        occupiedPillBoxes.reduce(
          (acc, occ) => (boxesOverlap(box, occ) ? acc + 1 : acc),
          0,
        );

      const rightIconHits = countIconHits(rightBox);
      const leftIconHits = countIconHits(leftBox);
      const rightPillHits = countPillHits(rightBox);
      const leftPillHits = countPillHits(leftBox);
      const rightClip = rightBox.right > containerSize.width - 6 ? 1 : 0;
      const leftClip = leftBox.left < 6 ? 1 : 0;

      if (pin.isSelected) {
        pin.baseShowFullLabel = true;
        const rightScore = rightIconHits + rightPillHits * 0.5 + rightClip * 2;
        const leftScore = leftIconHits + leftPillHits * 0.5 + leftClip * 2;
        pin.preferredDir = rightScore <= leftScore ? "right" : "left";
        occupiedPillBoxes.push(
          pin.preferredDir === "right" ? rightBox : leftBox,
        );
        continue;
      }

      // In overview zoom (zoom <= 13), keep pins compact without sprawling labels
      if (viewport.zoom <= 13) {
        pin.baseShowFullLabel = false;
        continue;
      }

      // Draft route pins get high priority to show their name without overlapping clusters
      if (pin.isDraft) {
        if (rightIconHits === 0 && rightPillHits === 0 && rightClip === 0) {
          pin.baseShowFullLabel = true;
          pin.preferredDir = "right";
          occupiedPillBoxes.push(rightBox);
          continue;
        } else if (leftIconHits === 0 && leftPillHits === 0 && leftClip === 0) {
          pin.baseShowFullLabel = true;
          pin.preferredDir = "left";
          occupiedPillBoxes.push(leftBox);
          continue;
        } else {
          pin.baseShowFullLabel = false;
          pin.preferredDir = rightPillHits <= leftPillHits ? "right" : "left";
          continue;
        }
      }

      // For general candidate spots, enforce quota so labels remain spacious and readable
      if (generalLabelCount >= MAX_GENERAL_LABELS) {
        pin.baseShowFullLabel = false;
        continue;
      }

      if (rightIconHits === 0 && rightPillHits === 0 && rightClip === 0) {
        pin.baseShowFullLabel = true;
        pin.preferredDir = "right";
        occupiedPillBoxes.push(rightBox);
        generalLabelCount++;
      } else if (leftIconHits === 0 && leftPillHits === 0 && leftClip === 0) {
        pin.baseShowFullLabel = true;
        pin.preferredDir = "left";
        occupiedPillBoxes.push(leftBox);
        generalLabelCount++;
      } else {
        pin.baseShowFullLabel = false;
        const rightScore = rightIconHits + rightClip * 0.5;
        const leftScore = leftIconHits + leftClip * 0.5;
        pin.preferredDir = rightScore <= leftScore ? "right" : "left";
      }
    }

    return { visiblePins: unclusteredPins, clusters: finalClusters };
  }, [
    stops,
    connectRoute,
    festivalStops,
    showFestivalLayer,
    showSubwayLayer,
    showLandmarkLayer,
    showParkingLayer,
    surrounding.stations,
    surrounding.landmarks,
    surrounding.parkings,
    viewport,
    containerSize.width,
    containerSize.height,
    activeStop?.id,
    activeOrder,
    selectedStationId,
    selectedPoiId,
    selectedFestivalId,
    onSearchInArea,
  ]);

  const projectedPolylines = useMemo(() => {
    if (!connectRoute) return [];

    // CRITICAL FIX: If there are draft stops (e.g. user selected spots in Explore view),
    // ONLY connect stops that are explicitly drafted (isDraft === true).
    // NEVER fall back to connecting all candidate preview spots into a web!
    const hasAnyDraft = stops.some((s) => s.isDraft);

    let stopsToConnect: RouteMapStop[] = [];

    if (hasAnyDraft) {
      stopsToConnect = stops
        .filter((s) => s.isDraft)
        .sort((a, b) => a.order - b.order);
      // Require at least 2 drafted spots to draw any walking line
      if (stopsToConnect.length < 2) return [];
    } else {
      // In dedicated course views (maker / viewer) where all stops are parts of the course
      stopsToConnect = [...stops].sort((a, b) => a.order - b.order);
      if (stopsToConnect.length < 2) return [];
    }

    const segs: {
      key: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      midX: number;
      midY: number;
      pixelLen: number;
      minutes: number;
      distanceLabel: string;
    }[] = [];

    for (let i = 0; i < stopsToConnect.length - 1; i++) {
      const a = stopsToConnect[i];
      const b = stopsToConnect[i + 1];
      const aPx = latLngToContainerPx(
        a.latitude,
        a.longitude,
        viewport,
        containerSize.width,
        containerSize.height,
      );
      const bPx = latLngToContainerPx(
        b.latitude,
        b.longitude,
        viewport,
        containerSize.width,
        containerSize.height,
      );

      const walk = estimateWalkingRoute(
        a.latitude,
        a.longitude,
        b.latitude,
        b.longitude,
      );
      const pixelLen = Math.hypot(bPx.x - aPx.x, bPx.y - aPx.y);
      segs.push({
        key: `${a.id}-${b.id}-${i}`,
        x1: aPx.x,
        y1: aPx.y,
        x2: bPx.x,
        y2: bPx.y,
        midX: (aPx.x + bPx.x) / 2,
        midY: (aPx.y + bPx.y) / 2,
        pixelLen,
        minutes: walk.walkingMinutes,
        distanceLabel: formatDistanceKo(walk.walkingMeters),
      });
    }
    return segs;
  }, [
    connectRoute,
    stops,
    viewport,
    containerSize.width,
    containerSize.height,
  ]);

  const stationToFirstStopGuide = useMemo(() => {
    if (selectedContext?.type !== "STATION" || stops.length === 0) return null;
    const st = selectedContext.station;
    const first = stops[0];
    const walk = estimateWalkingRoute(
      st.latitude,
      st.longitude,
      first.latitude,
      first.longitude,
    );
    const stPx = latLngToContainerPx(
      st.latitude,
      st.longitude,
      viewport,
      containerSize.width,
      containerSize.height,
    );
    const firstPx = latLngToContainerPx(
      first.latitude,
      first.longitude,
      viewport,
      containerSize.width,
      containerSize.height,
    );
    return {
      station: st,
      firstStop: first,
      walkMinutes: walk.walkingMinutes,
      distanceLabel: formatDistanceKo(walk.walkingMeters),
      x1: stPx.x,
      y1: stPx.y,
      x2: firstPx.x,
      y2: firstPx.y,
    };
  }, [
    selectedContext,
    stops,
    viewport,
    containerSize.width,
    containerSize.height,
  ]);

  const currentZoom = activeCenter.zoom;
  const scaleBar = useMemo(
    () => computeMetricScaleBar(activeCenter.lat, currentZoom),
    [activeCenter.lat, currentZoom],
  );

  function handleResetFit() {
    hasUserInteractedMapRef.current = true;
    setSelectedContext(null);
    if (mapMode === "google" && mapInstanceRef.current && window.google?.maps) {
      if (focusStops.length === 0) {
        if (searchAnchor) {
          mapInstanceRef.current.setCenter({
            lat: searchAnchor.latitude,
            lng: searchAnchor.longitude,
          });
          mapInstanceRef.current.setZoom(15);
        }
        return;
      }
      if (focusStops.length === 1) {
        mapInstanceRef.current.setCenter({
          lat: focusStops[0].latitude,
          lng: focusStops[0].longitude,
        });
        mapInstanceRef.current.setZoom(16);
        return;
      }
      const b = new window.google.maps.LatLngBounds();
      focusStops.forEach((s) => b.extend({ lat: s.latitude, lng: s.longitude }));
      mapInstanceRef.current.fitBounds(b, {
        top: 56,
        right: 56,
        bottom: 88,
        left: 56,
      });
      return;
    }

    if (focusStops.length === 0) {
      commitViewport(defaultAnchorCenter, true);
      return;
    }
    const fitted = computeBestFitViewport(
      focusStops,
      containerSize.width,
      containerSize.height,
      { top: 72, right: 64, bottom: footerNode ? 120 : 88, left: 64 },
    );
    commitViewport(fitted, true);
  }

  async function handleMoveToCurrentLocation() {
    hasUserInteractedMapRef.current = true;
    setSelectedContext(null);
    setIsLocatingUser(true);
    const coords = await requestUserLocation({ forceRefresh: true });
    setIsLocatingUser(false);
    if (!coords) return;

    if (mapMode === "google" && mapInstanceRef.current) {
      mapInstanceRef.current.panTo({ lat: coords.lat, lng: coords.lng });
      if ((mapInstanceRef.current.getZoom() ?? 15) < 15) {
        mapInstanceRef.current.setZoom(15);
      }
      setGoogleView((prev) => ({
        lat: coords.lat,
        lng: coords.lng,
        zoom: Math.max(prev.zoom, 15),
      }));
    } else {
      commitViewport(
        {
          centerLat: coords.lat,
          centerLng: coords.lng,
          zoom: Math.max(viewportRef.current.zoom, 15),
        },
        true,
      );
    }

    if (onSearchInArea) {
      onSearchInArea({
        latitude: coords.lat,
        longitude: coords.lng,
        areaHint: "내 현재 위치",
      });
    }
  }

  const handleFocusStation = useCallback(
    (station: SubwayStationPoi) => {
      const isAlreadySelected =
        selectedContext?.type === "STATION" &&
        selectedContext.station.id === station.id;
      if (isAlreadySelected) {
        setSelectedContext(null);
        return;
      }
      setShowSubwayLayer(true);
      setSelectedContext({ type: "STATION", station });

      if (mapMode === "google" && mapInstanceRef.current) {
        mapInstanceRef.current.panTo({
          lat: station.latitude,
          lng: station.longitude,
        });
        if ((mapInstanceRef.current.getZoom() ?? 15) < 15) {
          mapInstanceRef.current.setZoom(15);
        }
        return;
      }

      if (stops.length > 0) {
        const distToFirst = calculateStraightMeters(
          station.latitude,
          station.longitude,
          stops[0].latitude,
          stops[0].longitude,
        );
        if (distToFirst <= 2500) {
          const fitted = computeBestFitViewport(
            [
              { latitude: station.latitude, longitude: station.longitude },
              { latitude: stops[0].latitude, longitude: stops[0].longitude },
            ],
            containerSize.width,
            containerSize.height,
            { top: 72, right: 64, bottom: footerNode ? 120 : 88, left: 64 },
          );
          commitViewport(fitted, true);
          return;
        }
      }

      commitViewport(
        {
          centerLat: station.latitude,
          centerLng: station.longitude,
          zoom: 16,
        },
        true,
      );
    },
    [
      selectedContext,
      mapMode,
      stops,
      containerSize.width,
      containerSize.height,
      footerNode,
      commitViewport,
    ],
  );

  const closestStationBadge = useMemo(() => {
    if (visibleClosestStations.length === 0) return null;
    const st = visibleClosestStations[0];
    const walkBaseMinutes =
      stops.length > 0 && !hasMovedFromSearchOrigin
        ? estimateWalkingRoute(
          st.latitude,
          st.longitude,
          stops[0].latitude,
          stops[0].longitude,
        ).walkingMinutes
        : Math.max(1, Math.round((st.distanceFromCenter * 1.25) / 67));

    const isSelected =
      selectedContext?.type === "STATION" &&
      selectedContext.station.id === st.id;

    return { station: st, walkBaseMinutes, isSelected };
  }, [
    visibleClosestStations,
    stops,
    hasMovedFromSearchOrigin,
    selectedContext,
  ]);

  const effectiveHeightClass = isExpanded
    ? "h-[72dvh] min-h-[480px] lg:h-[620px]"
    : heightClassName;

  return (
    <div className="w-full max-w-full min-w-0 overflow-hidden rounded-none border-y border-x-0 border-line bg-surface sm:rounded-md sm:border sm:shadow-[0_12px_36px_rgba(24,24,27,0.05)]">
      {/* 1. Map Header & Theme Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2 sm:px-5 sm:py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            style={{ backgroundColor: activeTheme.routeStroke }}
            className="h-3 w-3 rounded-full shrink-0"
          />
          <span className="truncate text-sm font-black text-foreground">
            {headerTitle}
          </span>
        </div>

        <div className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="inline-flex shrink-0 items-center gap-0.5 rounded-sm bg-surface-subtle p-1 sm:gap-1">
            <Palette className="ml-1.5 mr-0.5 h-3.5 w-3.5 shrink-0 text-muted sm:ml-2 sm:mr-1" />
            {(Object.keys(DAYT_MAP_THEMES) as DaytMapThemeId[]).map((key) => {
              const spec = DAYT_MAP_THEMES[key];
              const selected = themeId === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    userChangedThemeRef.current = true;
                    setThemeId(key);
                  }}
                  className={`whitespace-nowrap rounded-xs px-2.5 py-1 text-[11px] font-extrabold transition-colors sm:px-3 sm:text-xs ${selected
                      ? "bg-surface-dark text-white"
                      : "text-muted hover:text-foreground"
                    }`}
                >
                  {spec.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Compact Surrounding Layer Toggles & Closest Station Pill */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-line bg-surface-subtle/55 px-3 py-1.5 sm:gap-2 sm:px-4 sm:py-2 text-xs">
        {/* Layer Toggles Group */}
        <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setShowSubwayLayer((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-sm py-1 pl-1 pr-2 text-[11px] font-bold whitespace-nowrap transition-all sm:gap-1.5 sm:pl-1.5 sm:pr-2.5 sm:text-xs ${showSubwayLayer
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-foreground/20"
                : "bg-transparent text-muted opacity-75 hover:bg-surface/70 hover:text-foreground hover:opacity-100"
              }`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
              <TrainFront className="h-2.5 w-2.5" />
            </span>
            <span>역</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLandmarkLayer((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-sm py-1 pl-1 pr-2 text-[11px] font-bold whitespace-nowrap transition-all sm:gap-1.5 sm:pl-1.5 sm:pr-2.5 sm:text-xs ${showLandmarkLayer
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-foreground/20"
                : "bg-transparent text-muted opacity-75 hover:bg-surface/70 hover:text-foreground hover:opacity-100"
              }`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
              <Trees className="h-2.5 w-2.5" />
            </span>
            <span>명소·공원</span>
          </button>

          <button
            type="button"
            onClick={() => setShowParkingLayer((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-sm py-1 pl-1 pr-2 text-[11px] font-bold whitespace-nowrap transition-all sm:gap-1.5 sm:pl-1.5 sm:pr-2.5 sm:text-xs ${showParkingLayer
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-foreground/20"
                : "bg-transparent text-muted opacity-75 hover:bg-surface/70 hover:text-foreground hover:opacity-100"
              }`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
              <SquareParking className="h-2.5 w-2.5" />
            </span>
            <span>주차장</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFestivalLayer((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-sm py-1 pl-1 pr-2 text-[11px] font-bold whitespace-nowrap transition-all sm:gap-1.5 sm:pl-1.5 sm:pr-2.5 sm:text-xs ${showFestivalLayer
                ? "bg-surface text-foreground shadow-2xs ring-1 ring-foreground/20"
                : "bg-transparent text-muted opacity-75 hover:bg-surface/70 hover:text-foreground hover:opacity-100"
              }`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-pink-600 text-white">
              <PartyPopper className="h-2.5 w-2.5" />
            </span>
            <span>행사·축제</span>
          </button>
        </div>

        {/* Closest Station Single Badge (Fits cleanly on one line) */}
        {closestStationBadge && (
          <button
            type="button"
            onClick={() => handleFocusStation(closestStationBadge.station)}
            title={`${closestStationBadge.station.name} 기준 동선 확인 (클릭)`}
            className={`inline-flex min-w-0 max-w-[210px] items-center gap-1 rounded-sm border px-2.5 py-1 text-[11px] font-bold transition-colors truncate sm:text-xs ${closestStationBadge.isSelected
                ? "border-primary bg-surface text-foreground ring-1 ring-primary/25"
                : "border-line bg-surface text-foreground hover:border-primary/50"
              }`}
          >
            <span className="flex shrink-0 items-center gap-0.5">
              {closestStationBadge.station.lines.slice(0, 2).map((line) => (
                <span
                  key={line.label}
                  style={{ backgroundColor: line.color }}
                  className="h-2 w-2 rounded-full sm:h-2.5 sm:w-2.5"
                  title={line.label}
                />
              ))}
            </span>
            <span className="truncate">{closestStationBadge.station.name}</span>
            <span
              className={`shrink-0 text-[10px] font-semibold sm:text-[11px] ${closestStationBadge.isSelected ? "text-primary" : "text-muted"
                }`}
            >
              도보 {closestStationBadge.walkBaseMinutes}분
            </span>
          </button>
        )}
      </div>

      {/* 3. Interactive Map Canvas */}
      <div
        style={{ backgroundColor: activeTheme.canvasBg }}
        className={`relative select-none touch-none overflow-hidden transition-[height,background-color] duration-200 min-h-[380px] sm:min-h-[460px] ${effectiveHeightClass}`}
      >
        {mapMode === "google" ? (
          <div ref={mapContainerRef} className="h-full w-full" />
        ) : (
          <div
            ref={tileContainerRef}
            suppressHydrationWarning
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).closest("button, a")) return;
              handleZoomDelta(1);
            }}
            className={`relative h-full w-full touch-none overflow-hidden ${
              isDragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            {/* Smooth Zoom & GPU Pan Camera Viewport Layer */}
            <div
              ref={panLayerRef}
              style={{ willChange: "transform" }}
              className="absolute inset-0 h-full w-full"
            >
            <div
              style={{
                transform:
                  zoomAnimScale !== 1 ? `scale(${zoomAnimScale})` : undefined,
                transformOrigin: "center center",
                transition:
                  zoomAnimScale !== 1
                    ? "transform 150ms cubic-bezier(0.16, 1, 0.3, 1)"
                    : "none",
              }}
              className="absolute inset-0 h-full w-full"
            >
              {/* Real Korean Street & Transit Raster Tiles */}
            <div
              style={{ filter: activeTheme.tileCssFilter }}
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            >
              {visibleTiles.map((tile) => (
                <div
                  key={tile.key}
                  style={{
                    left: `${tile.left}px`,
                    top: `${tile.top}px`,
                    width: "256px",
                    height: "256px",
                    backgroundImage: `url("${tile.url}")`,
                    backgroundSize: "256px 256px",
                  }}
                  className="absolute"
                />
              ))}
            </div>

            {/* Subtle Mood Editorial Tint */}
            <div
              style={{ backgroundColor: activeTheme.tileOverlayTint }}
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            />

            {/* Route Polyline & Subway Walking Guide SVG Layer */}
            <svg
              width={containerSize.width}
              height={containerSize.height}
              viewBox={`0 0 ${containerSize.width} ${containerSize.height}`}
              className="pointer-events-none absolute inset-0 z-10 h-full w-full"
              aria-hidden="true"
            >
              <defs>
                <marker
                  id="dayt-tile-route-arrow"
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path
                    d="M 0 1 L 10 5 L 0 9 z"
                    fill={activeTheme.routeStroke}
                  />
                </marker>
              </defs>

              {stationToFirstStopGuide && (
                <g>
                  <line
                    x1={stationToFirstStopGuide.x1}
                    y1={stationToFirstStopGuide.y1}
                    x2={stationToFirstStopGuide.x2}
                    y2={stationToFirstStopGuide.y2}
                    stroke="#FFFFFF"
                    strokeWidth="5"
                    strokeLinecap="round"
                    opacity="0.75"
                  />
                  <line
                    x1={stationToFirstStopGuide.x1}
                    y1={stationToFirstStopGuide.y1}
                    x2={stationToFirstStopGuide.x2}
                    y2={stationToFirstStopGuide.y2}
                    stroke="#0F172A"
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                    strokeLinecap="round"
                  />
                </g>
              )}

              {projectedPolylines.map((seg) => (
                <g key={seg.key}>
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke="#FFFFFF"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    opacity="0.82"
                  />
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={activeTheme.routeStroke}
                    strokeWidth="3.5"
                    strokeDasharray="8 5"
                    strokeLinecap="round"
                    markerEnd="url(#dayt-tile-route-arrow)"
                  />
                </g>
              ))}

              {projectedPins
                .filter((pin) => pin.inViewport && pin.isOffset)
                .map((pin) => (
                  <g key={`offset-${pin.markerKey}`}>
                    <line
                      x1={pin.rawX}
                      y1={pin.rawY}
                      x2={pin.x}
                      y2={pin.y}
                      stroke="#64748B"
                      strokeWidth="1.5"
                      strokeDasharray="2.5 2.5"
                      opacity="0.75"
                    />
                    <circle
                      cx={pin.rawX}
                      cy={pin.rawY}
                      r="2.5"
                      fill="#FFFFFF"
                      stroke="#475569"
                      strokeWidth="1.5"
                    />
                  </g>
                ))}
            </svg>

            {/* Walking Segment Minute Badges (Always above background clusters) */}
            {projectedPolylines.map((seg) =>
              seg.pixelLen >= 68 ? (
                <div
                  key={`badge-${seg.key}`}
                  suppressHydrationWarning
                  style={{
                    left: `${Math.round(seg.midX)}px`,
                    top: `${Math.round(seg.midY)}px`,
                    color: activeTheme.routeStroke,
                  }}
                  className={`pointer-events-none absolute z-[45] -translate-x-1/2 -translate-y-1/2 rounded-xs border px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${
                    isDarkMap
                      ? "border-zinc-700/80 bg-zinc-900/95 shadow-md"
                      : "border-primary/30 bg-surface/95 shadow-xs"
                  }`}
                >
                  도보 {seg.minutes}분 · {seg.distanceLabel}
                </div>
              ) : null,
            )}

            {/* Unified Map Pins (White Pill + Circular Icon Badge + Priority Label Collision) */}
            {projectedPins.map((pin) => {
              if (!pin.inViewport) {
                return null;
              }

              const isHovered = hoveredMarkerKey === pin.markerKey;
              const isFocusedOrSelected = pin.isSelected || isHovered;
              const showFullLabel = pin.baseShowFullLabel || isHovered;
              const labelDir = pin.preferredDir;

              const anchorTransform = !showFullLabel
                ? "-translate-x-1/2 -translate-y-1/2 p-0.5"
                : labelDir === "left"
                  ? "-translate-x-[calc(100%-14px)] -translate-y-1/2 flex-row-reverse gap-1.5 pr-1 pl-2.5 py-1"
                  : "-translate-x-[14px] -translate-y-1/2 gap-1.5 pl-1 pr-2.5 py-1";

              const zClass = isHovered
                ? "z-[60] scale-105"
                : pin.isSelected
                  ? "z-[55]"
                  : pin.isDraft
                    ? "z-[46]"
                    : !showFullLabel
                      ? "z-[25]"
                      : pin.priorityGroup === 1
                        ? "z-[24]"
                        : pin.priorityGroup === 2
                          ? "z-[23]"
                          : pin.priorityGroup === 3 || pin.priorityGroup === 4
                            ? "z-[22]"
                            : "z-20";

              const surfaceClass = isDarkMap
                ? isFocusedOrSelected
                  ? "bg-zinc-900/95 text-zinc-100 ring-2 ring-primary shadow-lg"
                  : pin.isDraft
                    ? "bg-zinc-900/95 text-zinc-100 ring-1.5 ring-primary/70 shadow-md"
                    : "bg-zinc-900/95 text-zinc-200 ring-1 ring-zinc-700/80 shadow-md hover:text-white"
                : isFocusedOrSelected
                  ? "bg-surface text-foreground ring-2 ring-primary shadow-md"
                  : pin.isDraft
                    ? "bg-surface text-foreground ring-1.5 ring-primary/60 shadow-sm"
                    : "bg-surface text-foreground ring-1 ring-line shadow-sm";

              const iconCls = showFullLabel ? "h-3 w-3" : "h-3.5 w-3.5";
              const renderPinIcon = () => {
                if (pin.iconType === "STATION") {
                  return <TrainFront className={iconCls} />;
                }
                if (pin.iconType === "PARK") {
                  return <Trees className={iconCls} />;
                }
                if (pin.iconType === "LANDMARK") {
                  return <Landmark className={iconCls} />;
                }
                if (pin.iconType === "PARKING") {
                  return <SquareParking className={iconCls} />;
                }
                const visual = getStopCategoryVisual(
                  pin.stop?.categoryGroup,
                  pin.stop?.categoryLabel ?? "",
                );
                const CategoryIcon = visual.icon;
                return <CategoryIcon className={iconCls} />;
              };

              return (
                <button
                  key={pin.markerKey}
                  type="button"
                  suppressHydrationWarning
                  onMouseEnter={() => setHoveredMarkerKey(pin.markerKey)}
                  onMouseLeave={() =>
                    setHoveredMarkerKey((cur) =>
                      cur === pin.markerKey ? null : cur,
                    )
                  }
                  onClick={() => {
                    if (pin.kind === "STATION" && pin.station) {
                      handleFocusStation(pin.station);
                    } else if (pin.kind === "POI" && pin.poi) {
                      const already =
                        selectedContext?.type === "POI" &&
                        selectedContext.poi.id === pin.poi.id;
                      setSelectedContext(
                        already ? null : { type: "POI", poi: pin.poi },
                      );
                    } else if (pin.kind === "FESTIVAL" && pin.stop) {
                      const already =
                        selectedContext?.type === "FESTIVAL" &&
                        selectedContext.stop.id === pin.stop.id;
                      setSelectedContext(
                        already ? null : { type: "FESTIVAL", stop: pin.stop },
                      );
                    } else if (pin.stop) {
                      setSelectedContext(null);
                      setSelectedStopId(pin.stop.id);
                      onSelectStop?.(pin.stop);
                    }
                  }}
                  title={pin.title}
                  aria-label={pin.title}
                  style={{
                    left: `${Math.round(pin.x)}px`,
                    top: `${Math.round(pin.y)}px`,
                  }}
                  className={`absolute flex items-center rounded-full text-[11px] font-extrabold whitespace-nowrap transition-transform hover:scale-105 ${anchorTransform} ${zClass} ${surfaceClass}`}
                >
                  <span
                    style={{ backgroundColor: pin.iconColor }}
                    className={`flex shrink-0 items-center justify-center rounded-full text-white shadow-2xs ${showFullLabel ? "h-5 w-5" : "h-6 w-6"
                      }`}
                  >
                    {renderPinIcon()}
                  </span>

                  {showFullLabel && (
                    <span className="max-w-28 truncate">{pin.name}</span>
                  )}

                  {pin.isDraft && pin.stop && (
                    <span
                      className={
                        showFullLabel
                          ? "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-primary text-[8px] font-black text-white"
                          : "absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-[8px] font-black text-white ring-1 ring-surface"
                      }
                    >
                      {pin.stop.order}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Compact Hotspot Badges (Below active route stops & walking guides, z-[38]) */}
            {projectedClusters.map((cluster) => {
              if (
                cluster.x < -60 ||
                cluster.x > containerSize.width + 60 ||
                cluster.y < -40 ||
                cluster.y > containerSize.height + 40
              ) {
                return null;
              }

              const isFestivalTheme = cluster.isMainlyFestival;
              const clusterBgClass = isFestivalTheme
                ? "bg-white text-zinc-900 border-2 border-pink-500/80 px-2.5 h-7.5 gap-1 shadow-md"
                : "bg-white text-zinc-900 border-2 border-primary/80 min-w-8 h-8 px-2 justify-center shadow-md";

              return (
                <button
                  key={cluster.clusterKey}
                  type="button"
                  suppressHydrationWarning
                  onClick={() => {
                    commitViewport(
                      {
                        centerLat: cluster.latitude,
                        centerLng: cluster.longitude,
                        zoom: clampZoom(viewport.zoom + 2),
                      },
                      true,
                    );
                  }}
                  title={`${cluster.title} - 클릭하여 확대`}
                  aria-label={`${cluster.title} - 클릭하여 확대`}
                  style={{
                    left: `${Math.round(cluster.x)}px`,
                    top: `${Math.round(cluster.y)}px`,
                  }}
                  className={`absolute z-[38] -translate-x-1/2 -translate-y-1/2 flex items-center rounded-full text-xs font-black whitespace-nowrap transition-transform duration-100 hover:scale-105 active:scale-95 ${clusterBgClass} ${cluster.hasSelected
                      ? "outline outline-2 outline-primary outline-offset-2 animate-pulse"
                      : ""
                    }`}
                >
                  {isFestivalTheme ? (
                    <>
                      <PartyPopper className="h-3.5 w-3.5 shrink-0 text-pink-600 fill-pink-500" />
                      <span className="text-zinc-900">{cluster.totalCount}</span>
                    </>
                  ) : (
                    <span className="text-zinc-900">{cluster.totalCount}</span>
                  )}
                </button>
              );
            })}
            </div>
            </div>

            {/* Empty State Banner */}
            {stops.length === 0 && !onSearchInArea && (
              <div className="pointer-events-none absolute left-3 right-12 top-11 z-20 flex items-center justify-center sm:inset-x-16 sm:top-12">
                <div className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface/95 px-3 py-1.5 text-[11px] font-extrabold text-foreground shadow-sm backdrop-blur-xs sm:gap-2 sm:px-4 sm:py-2 sm:text-xs">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" />
                  <span>경유지를 추가하면 번호 마커와 도보 동선이 연결됩니다</span>
                </div>
              </div>
            )}

            {/* OpenStreetMap Attribution */}
            <div className="pointer-events-none absolute right-2.5 bottom-1.5 z-[15] rounded bg-surface/75 px-1.5 py-0.5 text-[9px] font-medium text-muted">
              © OpenStreetMap
            </div>
          </div>
        )}

        {/* 3.5 Re-Search Date Spots in Moved Map Area Button (Top-Center) */}
        {onSearchInArea && (hasMovedFromSearchOrigin || isSearchingArea) && (
          <div className="pointer-events-none absolute inset-x-12 top-11 z-30 flex justify-center sm:inset-x-24 sm:top-3">
            <button
              type="button"
              disabled={isSearchingArea}
              onClick={() =>
                onSearchInArea({
                  latitude: activeCenter.lat,
                  longitude: activeCenter.lng,
                  areaHint: inferredAreaHint,
                  radiusMeters: visibleRadiusMeters,
                  bounds: visibleBounds,
                })
              }
              className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-sm bg-surface-dark/95 px-3.5 py-2 text-xs font-black text-white shadow-xl backdrop-blur-md transition-transform hover:scale-[1.02] hover:bg-primary disabled:opacity-70 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm"
            >
              {isSearchingArea ? (
                <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
              ) : (
                <RotateCw className="h-4 w-4 text-amber-300" />
              )}
              <span>
                {isSearchingArea
                  ? "선택 조건으로 탐색 중..."
                  : "이 지역에서 다시 탐색"}
              </span>
            </button>
          </div>
        )}

        {/* 4. Floating Zoom / Fit / Expand Controls (Top-Right) */}
        <div className="absolute top-2.5 right-2.5 z-30 flex flex-col gap-1.5 sm:top-3 sm:right-3 sm:gap-2">
          <div className="flex flex-col overflow-hidden rounded-sm border border-line bg-surface/95 shadow-md backdrop-blur-md">
            <button
              type="button"
              onClick={() => handleZoomDelta(1)}
              disabled={currentZoom >= MAX_MAP_ZOOM}
              title="지도 확대 (+)"
              aria-label="지도 확대"
              className="flex h-8 w-8 items-center justify-center text-foreground transition-colors hover:bg-primary-soft hover:text-primary disabled:opacity-35 sm:h-9 sm:w-9"
            >
              <Plus className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>
            <div className="border-y border-line py-0.5 text-center font-mono text-[10px] font-extrabold text-muted sm:py-1">
              Z{currentZoom}
            </div>
            <button
              type="button"
              onClick={() => handleZoomDelta(-1)}
              disabled={currentZoom <= MIN_MAP_ZOOM}
              title="지도 축소 (-)"
              aria-label="지도 축소"
              className="flex h-8 w-8 items-center justify-center text-foreground transition-colors hover:bg-primary-soft hover:text-primary disabled:opacity-35 sm:h-9 sm:w-9"
            >
              <Minus className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleMoveToCurrentLocation()}
            title="내 현재 위치로 이동"
            aria-label="내 현재 위치로 이동"
            className="flex h-8 w-8 items-center justify-center rounded-sm border border-line bg-surface/95 text-foreground shadow-md backdrop-blur-md transition-colors hover:bg-primary-soft hover:text-primary sm:h-9 sm:w-9"
          >
            {isLocatingUser ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary sm:h-4.5 sm:w-4.5" />
            ) : (
              <Crosshair className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleResetFit}
            title="전체 스팟 한눈에 맞추기"
            aria-label="전체 스팟 한눈에 맞추기"
            className="flex h-8 w-8 items-center justify-center rounded-sm border border-line bg-surface/95 text-foreground shadow-md backdrop-blur-md transition-colors hover:bg-primary-soft hover:text-primary sm:h-9 sm:w-9"
          >
            <LocateFixed className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? "기본 크기로 줄이기" : "지도 크게 보기"}
            aria-label={isExpanded ? "기본 크기로 줄이기" : "지도 크게 보기"}
            className="flex h-8 w-8 items-center justify-center rounded-sm border border-line bg-surface/95 text-foreground shadow-md backdrop-blur-md transition-colors hover:bg-primary-soft hover:text-primary sm:h-9 sm:w-9"
          >
            {isExpanded ? (
              <Minimize2 className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            ) : (
              <Maximize2 className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            )}
          </button>
        </div>

        {/* 5. Real Metric Scale Bar (Top-Left) */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-sm border border-line/80 bg-surface/90 px-2 py-0.5 text-[10px] font-extrabold text-foreground shadow-xs backdrop-blur-xs sm:top-3 sm:left-3 sm:gap-2 sm:px-3 sm:py-1 sm:text-xs">
          <span>{scaleBar.label}</span>
          <span
            style={{ width: `${scaleBar.widthPx}px` }}
            className="block h-1.5 border-x-2 border-b-2 border-foreground/80"
          />
        </div>

        {/* 6. Selected Subway Station / Landmark / Parking / Festival Context Info Card */}
        {selectedContext && (
          <div
            className={`absolute inset-x-2.5 sm:inset-x-4 z-30 flex items-center justify-between gap-2.5 rounded-sm border border-line bg-surface/95 px-3 py-2 text-foreground shadow-lg backdrop-blur-md sm:gap-3 sm:px-3.5 sm:py-2.5 ${footerNode ? "bottom-24 sm:bottom-18" : "bottom-2.5 sm:bottom-4"
              }`}
          >
            {selectedContext.type === "STATION" ? (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-black text-sky-600 dark:text-sky-400 shrink-0">
                    <TrainFront className="h-3 w-3" />
                    <span>지하철역</span>
                  </span>
                  <span className="text-xs font-black text-foreground truncate">
                    {selectedContext.station.name}
                  </span>
                  <div className="flex items-center gap-1 overflow-hidden">
                    {selectedContext.station.lines.map((line) => (
                      <span
                        key={line.label}
                        style={{ backgroundColor: line.color }}
                        className="rounded px-1.5 py-0.5 text-[9px] font-extrabold text-white shrink-0"
                      >
                        {line.label}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-muted">
                  {stationToFirstStopGuide
                    ? `1번 '${stationToFirstStopGuide.firstStop.name}'까지 도보 약 ${stationToFirstStopGuide.walkMinutes}분 (${stationToFirstStopGuide.distanceLabel})`
                    : `현 지도 중심에서 약 ${selectedContext.station.distanceMeters}m`}
                </p>
              </div>
            ) : selectedContext.type === "FESTIVAL" ? (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1 rounded bg-pink-500/15 px-1.5 py-0.5 text-[10px] font-black text-pink-600 dark:text-pink-400 shrink-0">
                    <PartyPopper className="h-3 w-3" />
                    <span>행사·축제</span>
                  </span>
                  {selectedContext.stop.eventStartDate &&
                    selectedContext.stop.eventEndDate && (
                      <span className="truncate text-[10px] font-medium text-muted">
                        ({selectedContext.stop.eventStartDate.replace(/^\d{4}-/, "")} ~{" "}
                        {selectedContext.stop.eventEndDate.replace(/^\d{4}-/, "")})
                      </span>
                    )}
                </div>
                <p className="mt-0.5 truncate text-xs font-black text-foreground">
                  {selectedContext.stop.name}
                </p>
                <p className="truncate text-[11px] text-muted">
                  {selectedContext.stop.address}
                </p>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-black text-white shrink-0 ${selectedContext.poi.kind === "PARKING"
                        ? "bg-blue-600"
                        : selectedContext.poi.kind === "PARK"
                          ? "bg-emerald-600"
                          : "bg-teal-600"
                      }`}
                  >
                    {selectedContext.poi.kind === "PARKING" ? (
                      <SquareParking className="h-2.5 w-2.5" />
                    ) : selectedContext.poi.kind === "PARK" ? (
                      <Trees className="h-2.5 w-2.5" />
                    ) : (
                      <Landmark className="h-2.5 w-2.5" />
                    )}
                    <span>
                      {selectedContext.poi.kind === "PARKING"
                        ? "주변 주차장"
                        : `주변 ${selectedContext.poi.categoryLabel}`}
                    </span>
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs font-black text-foreground">
                  {selectedContext.poi.name}
                </p>
                <p className="truncate text-[11px] text-muted">
                  {selectedContext.poi.name}
                </p>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {(selectedContext.type === "FESTIVAL" ||
                (selectedContext.type === "POI" &&
                  selectedContext.poi.kind !== "PARKING")) &&
                (onOpenStopDetail || onSelectStop) && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetStop =
                        selectedContext.type === "FESTIVAL"
                          ? selectedContext.stop
                          : buildStopFromSurroundingPoi(
                              selectedContext.poi,
                              stops.length + 1,
                            );
                      if (onOpenStopDetail) {
                        onOpenStopDetail(targetStop);
                      } else {
                        onSelectStop?.(targetStop);
                      }
                      setSelectedContext(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-xs border border-line bg-surface-subtle px-2 py-1 text-[11px] font-bold text-foreground hover:bg-line/60"
                  >
                    <span>상세 보기</span>
                  </button>
                )}
              {onAddPlaceToCourse && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedContext.type === "FESTIVAL") {
                      onAddPlaceToCourse(selectedContext.stop);
                    } else if (selectedContext.type === "POI") {
                      onAddPlaceToCourse(
                        buildStopFromSurroundingPoi(
                          selectedContext.poi,
                          stops.length + 1,
                        ),
                      );
                    } else if (selectedContext.type === "STATION") {
                      const station = selectedContext.station;
                      const numericId =
                        Number(station.id.replace(/\D/g, "")) ||
                        Math.floor(Date.now() % 1000000);
                      onAddPlaceToCourse({
                        id: numericId,
                        order: stops.length + 1,
                        name: station.name,
                        categoryGroup: "ETC",
                        categoryLabel: "지하철역",
                        latitude: station.latitude,
                        longitude: station.longitude,
                        address: station.name,
                        placeUrl: station.placeUrl,
                        stayMinutes: 10,
                        estimatedCost: 0,
                      });
                    }
                    setSelectedContext(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-xs bg-primary px-2.5 py-1 text-[11px] font-black text-white shadow-xs hover:bg-primary-hover"
                >
                  <Plus className="h-3 w-3" />
                  <span>코스로 지정</span>
                </button>
              )}
              {(selectedContext.type === "STATION"
                ? selectedContext.station.placeUrl
                : selectedContext.type === "FESTIVAL"
                  ? selectedContext.stop.placeUrl
                  : selectedContext.poi.placeUrl) && (
                  <a
                    href={
                      (selectedContext.type === "STATION"
                        ? selectedContext.station.placeUrl
                        : selectedContext.type === "FESTIVAL"
                          ? selectedContext.stop.placeUrl
                          : selectedContext.poi.placeUrl) ?? "#"
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xs border border-line bg-surface-subtle px-2 py-1 text-[11px] font-bold text-foreground hover:bg-line/60"
                  >
                    <span>지도</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              <button
                type="button"
                onClick={() => setSelectedContext(null)}
                aria-label="주변 정보 닫기"
                className="rounded-xs p-1 text-muted hover:bg-surface-subtle hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 7. Selected Spot Floating Info Card */}
        {activeStop && !footerNode && !selectedContext && (
          <div className="absolute inset-x-2.5 bottom-2.5 z-30 flex items-center justify-between gap-2.5 rounded-sm border border-white/70 bg-surface/95 px-3 py-2.5 shadow-sm backdrop-blur-md sm:inset-x-4 sm:bottom-4 sm:gap-3 sm:px-4 sm:py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-primary">
                #{activeStop.order} {activeStop.categoryLabel}
                {typeof activeStop.stayMinutes === "number"
                  ? ` · ${activeStop.stayMinutes}분 체류`
                  : ""}
              </p>
              <p className="truncate text-xs font-extrabold text-foreground">
                {activeStop.name}
              </p>
              <p className="truncate text-[11px] text-muted">
                {activeStop.address}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {onOpenStopDetail && (
                <button
                  type="button"
                  onClick={() => onOpenStopDetail(activeStop)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xs bg-primary-soft px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-primary hover:text-white"
                >
                  <span>장소 정보</span>
                </button>
              )}
              {activeStop.placeUrl && (
                <a
                  href={activeStop.placeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-xs bg-primary-soft px-3 py-1.5 text-[11px] font-bold text-primary hover:bg-primary hover:text-white"
                >
                  <span>상세</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        )}

        {/* 8. Custom Footer Overlay */}
        {footerNode && (
          <div className="absolute inset-x-2.5 bottom-2.5 z-30 rounded-sm border border-white/60 bg-surface/94 p-2.5 shadow-sm backdrop-blur-md sm:inset-x-4 sm:bottom-3 sm:p-3">
            {footerNode}
          </div>
        )}
      </div>
    </div>
  );
}
