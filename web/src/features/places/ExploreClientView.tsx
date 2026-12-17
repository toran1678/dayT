"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowRight,
  ChefHat,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Coffee,
  Compass,
  Drumstick,
  Fish,
  Flame,
  MapPin,
  Palette,
  Pizza,
  RotateCcw,
  Sandwich,
  Search,
  SlidersHorizontal,
  Soup,
  Ticket,
  Trash2,
  UtensilsCrossed,
  Wallet,
  X,
} from "lucide-react";
import { ApiError } from "@/shared/api/client";
import type {
  FoodCategory,
  PlaceCategoryGroup,
  PlaceDetail,
} from "@/shared/api/types";
import {
  CourseRouteMap,
  getStopCategoryVisual,
  type MapAreaSearchRequest,
  type RouteMapStop,
} from "@/features/map/CourseRouteMap";
import { requestUserLocation } from "@/features/map/geolocation";
import { useDraftPlaces, writeDraftPlaces } from "./draft-course-storage";
import { buildPlaceDetailFromMapStop } from "./place-map-adapter";
import { PlaceSpotlightModal } from "./PlaceSpotlightModal";
import { searchPlacesApi, suggestRegionsApi } from "./places-api";
import { RegionSuggestDropdown } from "./RegionSuggestDropdown";
import {
  useRegionSuggestions,
  type UnifiedRegionOption,
} from "./useRegionSuggestions";

// Multi-selectable date spot categories with dedicated Lucide SVG icons and fixed 1px border geometry
export type ExploreCategoryCode = Exclude<PlaceCategoryGroup, "PARK" | "ETC">;

const CATEGORY_MULTI_FILTERS: {
  code: ExploreCategoryCode;
  label: string;
  icon: typeof Coffee;
  color: string;
  activeBorder: string;
  activeBg: string;
}[] = [
    {
      code: "CAFE",
      label: "카페",
      icon: Coffee,
      color: "#B45309",
      activeBorder: "border-amber-600",
      activeBg: "bg-amber-600",
    },
    {
      code: "RESTAURANT",
      label: "음식점",
      icon: UtensilsCrossed,
      color: "#E11D48",
      activeBorder: "border-rose-600",
      activeBg: "bg-rose-600",
    },
    {
      code: "ACTIVITY",
      label: "액티비티",
      icon: Ticket,
      color: "#4F46E5",
      activeBorder: "border-indigo-600",
      activeBg: "bg-indigo-600",
    },
    {
      code: "EXHIBITION",
      label: "전시·문화",
      icon: Palette,
      color: "#9333EA",
      activeBorder: "border-purple-600",
      activeBg: "bg-purple-600",
    },
  ];

// Multi-selectable food categories styled identically to main categories with matching Lucide SVG icons
const FOOD_MULTI_FILTERS: {
  category: FoodCategory;
  label: string;
  icon: typeof UtensilsCrossed;
  color: string;
  activeBorder: string;
  activeBg: string;
}[] = [
    {
      category: "일식",
      label: "일식",
      icon: Fish,
      color: "#0284C7",
      activeBorder: "border-sky-600",
      activeBg: "bg-sky-600",
    },
    {
      category: "양식",
      label: "양식",
      icon: Pizza,
      color: "#D97706",
      activeBorder: "border-amber-600",
      activeBg: "bg-amber-600",
    },
    {
      category: "한식",
      label: "한식",
      icon: Soup,
      color: "#DC2626",
      activeBorder: "border-red-600",
      activeBg: "bg-red-600",
    },
    {
      category: "고기",
      label: "고기",
      icon: Flame,
      color: "#EA580C",
      activeBorder: "border-orange-600",
      activeBg: "bg-orange-600",
    },
    {
      category: "중식",
      label: "중식",
      icon: UtensilsCrossed,
      color: "#B91C1C",
      activeBorder: "border-red-700",
      activeBg: "bg-red-700",
    },
    {
      category: "치킨",
      label: "치킨",
      icon: Drumstick,
      color: "#CA8A04",
      activeBorder: "border-yellow-600",
      activeBg: "bg-yellow-600",
    },
    {
      category: "분식",
      label: "분식",
      icon: Sandwich,
      color: "#DB2777",
      activeBorder: "border-pink-600",
      activeBg: "bg-pink-600",
    },
    {
      category: "기타",
      label: "기타",
      icon: ChefHat,
      color: "#8B5CF6",
      activeBorder: "border-purple-600",
      activeBg: "bg-purple-600",
    },
  ];

const BUDGET_SLIDER_MIN = 10000;
const BUDGET_SLIDER_UNLIMITED = 110000;
const BUDGET_SLIDER_STEP = 10000;

const RADIUS_STEPS = [500, 1000, 2000, 3000, 5000, 8000, 10000, 20000] as const;

function findClosestRadiusStepIdx(meters: number): number {
  let bestIdx = 0;
  let bestDiff = Math.abs(RADIUS_STEPS[0] - meters);
  for (let i = 1; i < RADIUS_STEPS.length; i++) {
    const diff = Math.abs(RADIUS_STEPS[i] - meters);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

interface GeoBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

function isWithinMapBounds(place: PlaceDetail, bounds: GeoBounds): boolean {
  const latPad = Math.max(0.002, (bounds.maxLat - bounds.minLat) * 0.04);
  const lngPad = Math.max(0.002, (bounds.maxLng - bounds.minLng) * 0.04);
  return (
    place.latitude >= bounds.minLat - latPad &&
    place.latitude <= bounds.maxLat + latPad &&
    place.longitude >= bounds.minLng - lngPad &&
    place.longitude <= bounds.maxLng + lngPad
  );
}

async function fetchPagedPlaces(
  baseParams: Parameters<typeof searchPlacesApi>[0],
  maxPages = 2,
): Promise<PlaceDetail[]> {
  const first = await searchPlacesApi({ ...baseParams, page: 0, size: 100 });
  if (!first.hasNext || maxPages <= 1) {
    return first.items;
  }
  if (maxPages === 2) {
    const second = await searchPlacesApi({ ...baseParams, page: 1, size: 100 });
    return [...first.items, ...second.items];
  }
  const restPages = await Promise.all(
    Array.from({ length: maxPages - 1 }, (_, idx) =>
      searchPlacesApi({ ...baseParams, page: idx + 1, size: 100 }),
    ),
  );
  return [first, ...restPages].flatMap((res) => res.items);
}

function formatRadiusLabel(meters: number): string {
  return meters < 1000 ? `${meters}m` : `${meters / 1000}km`;
}

function sliderValueToBudget(sliderVal: number): number | undefined {
  return sliderVal >= BUDGET_SLIDER_UNLIMITED ? undefined : sliderVal;
}

function formatBudgetBadge(
  budget: number | undefined,
  unlimitedLabel: string,
): string {
  if (budget === undefined) return unlimitedLabel;
  return `~${budget.toLocaleString()}원`;
}

const CATEGORY_BADGE_LABELS: Record<PlaceCategoryGroup, string> = {
  RESTAURANT: "음식점",
  CAFE: "카페",
  EXHIBITION: "전시",
  ACTIVITY: "액티비티",
  PARK: "공원·산책",
  ETC: "스팟",
};

export function ExploreClientView() {
  // Input field starts empty while default search region is "서울역"
  const [keywordInput, setKeywordInput] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("서울역");
  const [appliedCoords, setAppliedCoords] = useState<{
    latitude: number;
    longitude: number;
    label: string;
  } | null>(null);
  const [resolvedKeywordAnchor, setResolvedKeywordAnchor] = useState<{
    keyword: string;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [isLoadingPlaces, setIsLoadingPlaces] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const hasManualSearchRef = useRef(false);

  // Initialize Explore view around user's current location when permission is granted
  useEffect(() => {
    let active = true;
    void requestUserLocation().then((coords) => {
      if (!active || !coords || hasManualSearchRef.current) return;
      setIsLoadingPlaces(true);
      setAppliedCoords({
        latitude: coords.lat,
        longitude: coords.lng,
        label: "내 현재 위치",
      });
    });
    return () => {
      active = false;
    };
  }, []);

  // Region & subway station autocomplete hints dropdown state
  const [isSearchHintOpen, setIsSearchHintOpen] = useState(false);
  const [activeHintIdx, setActiveHintIdx] = useState<number>(-1);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const { options: searchHints, isLoading: isLoadingRegionHints } =
    useRegionSuggestions({
      query: keywordInput,
      isOpen: isSearchHintOpen,
      emptyFallbackQuery: "서울역",
    });

  const [mapPreviewMode, setMapPreviewMode] = useState<"places" | "draft">(
    "places",
  );
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // Multi-category selection state (empty array = all categories)
  const [selectedCategories, setSelectedCategories] = useState<
    ExploreCategoryCode[]
  >([]);

  // Multi-food-category selection state for restaurants (empty array = all food types)
  const [selectedFoodCategories, setSelectedFoodCategories] = useState<
    FoodCategory[]
  >([]);

  const [radiusMeters, setRadiusMeters] = useState<number>(2000);
  const [sliderDraftRadiusIdx, setSliderDraftRadiusIdx] = useState<number>(2);
  const committedRadiusRef = useRef<number>(2000);
  const radiusDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mapAreaBounds, setMapAreaBounds] = useState<GeoBounds | null>(null);
  const [mapAreaRawRadius, setMapAreaRawRadius] = useState<number | null>(null);

  const [maxPrice, setMaxPrice] = useState<number | undefined>(undefined);
  const [sliderDraftPrice, setSliderDraftPrice] = useState<number>(
    BUDGET_SLIDER_UNLIMITED,
  );
  const committedMaxPriceRef = useRef<number | undefined>(undefined);
  const priceDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [indoorOnly, setIndoorOnly] = useState(false);

  const [places, setPlaces] = useState<PlaceDetail[]>([]);
  const [visibleMapFestivals, setVisibleMapFestivals] = useState<PlaceDetail[]>(
    [],
  );
  const handleVisibleFestivalsChange = useCallback((items: PlaceDetail[]) => {
    setVisibleMapFestivals(items);
  }, []);

  // Spotlight active selected spot & modal window state
  const [selectedPlaceId, setSelectedPlaceId] = useState<number | null>(null);
  const [customSpotlightPlace, setCustomSpotlightPlace] =
    useState<PlaceDetail | null>(null);
  const [isSpotlightModalOpen, setIsSpotlightModalOpen] = useState(false);

  // Draft Course Cart (Hydration-Safe)
  const draftPlaces = useDraftPlaces();
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    return () => {
      if (priceDebounceRef.current) {
        clearTimeout(priceDebounceRef.current);
      }
      if (radiusDebounceRef.current) {
        clearTimeout(radiusDebounceRef.current);
      }
    };
  }, []);

  // Close search hints on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setIsSearchHintOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Search Places API Effect: loads all matching spots across selected categories & current map zoom/bounds
  useEffect(() => {
    let active = true;

    async function loadPlaces() {
      try {
        const categoryTargets: (PlaceCategoryGroup | undefined)[] =
          selectedCategories.length > 0 ? selectedCategories : [undefined];

        const anchors: {
          keyword?: string;
          latitude?: number;
          longitude?: number;
          radiusMeters: number;
        }[] = [];

        if (
          appliedCoords &&
          mapAreaBounds &&
          mapAreaRawRadius !== null &&
          mapAreaRawRadius > 10500
        ) {
          const midLat = (mapAreaBounds.minLat + mapAreaBounds.maxLat) / 2;
          const midLng = (mapAreaBounds.minLng + mapAreaBounds.maxLng) / 2;
          const qLatOffset = (mapAreaBounds.maxLat - mapAreaBounds.minLat) * 0.25;
          const qLngOffset = (mapAreaBounds.maxLng - mapAreaBounds.minLng) * 0.25;
          anchors.push(
            {
              latitude: appliedCoords.latitude,
              longitude: appliedCoords.longitude,
              radiusMeters: 10000,
            },
            {
              latitude: midLat + qLatOffset,
              longitude: midLng - qLngOffset,
              radiusMeters: 10000,
            },
            {
              latitude: midLat + qLatOffset,
              longitude: midLng + qLngOffset,
              radiusMeters: 10000,
            },
            {
              latitude: midLat - qLatOffset,
              longitude: midLng - qLngOffset,
              radiusMeters: 10000,
            },
            {
              latitude: midLat - qLatOffset,
              longitude: midLng + qLngOffset,
              radiusMeters: 10000,
            },
          );
        } else {
          anchors.push({
            keyword: appliedCoords ? undefined : appliedKeyword,
            latitude: appliedCoords?.latitude,
            longitude: appliedCoords?.longitude,
            radiusMeters,
          });
        }

        const queryPromises: Promise<PlaceDetail[]>[] = [];
        const pagesPerQuery =
          anchors.length > 1 ? 1 : selectedCategories.length > 1 ? 2 : 3;
        for (const anchor of anchors) {
          for (const cat of categoryTargets) {
            queryPromises.push(
              fetchPagedPlaces(
                {
                  keyword: anchor.keyword,
                  latitude: anchor.latitude,
                  longitude: anchor.longitude,
                  radiusMeters: anchor.radiusMeters,
                  categoryGroup: cat,
                  maxPricePerPerson: maxPrice,
                  isIndoor: indoorOnly ? true : undefined,
                },
                pagesPerQuery,
              ),
            );
          }
        }

        const batches = await Promise.all(queryPromises);
        const dedupMap = new Map<number, PlaceDetail>();
        for (const batch of batches) {
          for (const item of batch) {
            if (!dedupMap.has(item.id)) {
              dedupMap.set(item.id, item);
            }
          }
        }

        if (active) {
          let filtered = Array.from(dedupMap.values());
          const todayStr = new Date().toISOString().slice(0, 10);

          // 0. Exclude past events (endDate < today)
          filtered = filtered.filter(
            (p) => !p.eventEndDate || p.eventEndDate >= todayStr,
          );

          // 0-1. Keep spots inside visible map bounds when searched via map area
          if (mapAreaBounds) {
            filtered = filtered.filter((p) =>
              isWithinMapBounds(p, mapAreaBounds),
            );
          }

          // 1. Filter by major categories ("전체" = all 4 active filter categories; parks/festivals are controlled via map layer toggles)
          const activeCategories: ExploreCategoryCode[] =
            selectedCategories.length > 0
              ? selectedCategories
              : CATEGORY_MULTI_FILTERS.map((c) => c.code);

          filtered = filtered.filter((p) => {
            const isFestivalSpot = Boolean(
              (p.eventStartDate && p.eventEndDate && p.eventEndDate >= todayStr) ||
                p.subCategory === "축제·행사",
            );
            return (
              !isFestivalSpot &&
              activeCategories.includes(p.categoryGroup as ExploreCategoryCode)
            );
          });

          // 2. Filter by food categories if specified
          if (selectedFoodCategories.length > 0) {
            filtered = filtered.filter((p) => {
              if (p.categoryGroup === "RESTAURANT") {
                const matchCategory =
                  p.foodCategory &&
                  selectedFoodCategories.includes(p.foodCategory);
                const matchSub =
                  p.subCategory &&
                  selectedFoodCategories.some((fc) =>
                    p.subCategory?.includes(fc),
                  );
                return Boolean(matchCategory || matchSub);
              }
              if (
                selectedCategories.length === 1 &&
                selectedCategories[0] === "RESTAURANT"
              ) {
                return false;
              }
              return true;
            });
          }

          setPlaces(filtered);
          if (!appliedCoords && !mapAreaBounds && filtered.length > 0) {
            const sumLat = filtered.reduce((acc, p) => acc + p.latitude, 0);
            const sumLng = filtered.reduce((acc, p) => acc + p.longitude, 0);
            const nextLat = sumLat / filtered.length;
            const nextLng = sumLng / filtered.length;
            setResolvedKeywordAnchor((prev) =>
              prev && prev.keyword === appliedKeyword
                ? prev
                : {
                  keyword: appliedKeyword,
                  latitude: nextLat,
                  longitude: nextLng,
                },
            );
          }
          setSearchError(null);
          if (filtered.length > 0) {
            setSelectedPlaceId((prev) => {
              const stillExists = filtered.some((p) => p.id === prev);
              return stillExists ? prev : filtered[0].id;
            });
          }
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError) {
          setSearchError(err.message);
        } else {
          setSearchError(
            "장소 목록을 불러오지 못했습니다. 백엔드 서버(18080) 실행 상태를 확인해주세요.",
          );
        }
      } finally {
        if (active) {
          setIsLoadingPlaces(false);
        }
      }
    }

    void loadPlaces();
    return () => {
      active = false;
    };
  }, [
    appliedKeyword,
    appliedCoords,
    radiusMeters,
    mapAreaBounds,
    mapAreaRawRadius,
    selectedCategories,
    selectedFoodCategories,
    maxPrice,
    indoorOnly,
    reloadTick,
  ]);

  const triggerReload = useCallback(() => {
    setIsLoadingPlaces(true);
    setSearchError(null);
    setReloadTick((n) => n + 1);
  }, []);

  async function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    hasManualSearchRef.current = true;
    setIsSearchHintOpen(false);
    const nextKw = keywordInput.trim() || appliedKeyword || "서울역";
    setIsLoadingPlaces(true);
    setSearchError(null);
    setResolvedKeywordAnchor(null);
    setMapAreaBounds(null);
    setMapAreaRawRadius(null);
    setMapPreviewMode("places");

    const localMatch = searchHints.find(
      (opt) =>
        (opt.fullName === nextKw || opt.name === nextKw) &&
        opt.latitude != null &&
        opt.longitude != null,
    );
    if (localMatch && localMatch.latitude != null && localMatch.longitude != null) {
      handleSelectHint(localMatch);
      return;
    }

    try {
      const regionMatches = await suggestRegionsApi(nextKw, 3);
      const exactOrSingle =
        regionMatches.find(
          (r) => r.fullName === nextKw || r.name === nextKw,
        ) ?? (regionMatches.length === 1 ? regionMatches[0] : undefined);
      if (exactOrSingle) {
        setKeywordInput(exactOrSingle.fullName);
        const idx = findClosestRadiusStepIdx(exactOrSingle.recommendedRadiusMeters);
        const nextRadius = RADIUS_STEPS[idx] ?? 2000;
        committedRadiusRef.current = nextRadius;
        setRadiusMeters(nextRadius);
        setSliderDraftRadiusIdx(idx);
        setAppliedKeyword(exactOrSingle.name);
        setAppliedCoords({
          latitude: exactOrSingle.latitude,
          longitude: exactOrSingle.longitude,
          label: exactOrSingle.fullName,
        });
        return;
      }
    } catch {
      // Fallback to keyword search when region suggest lookup fails
    }

    setAppliedCoords(null);
    if (nextKw === appliedKeyword && appliedCoords === null) {
      setReloadTick((n) => n + 1);
    } else {
      setAppliedKeyword(nextKw);
    }
  }

  function handleSelectHint(opt: UnifiedRegionOption) {
    hasManualSearchRef.current = true;
    setKeywordInput(opt.fullName);
    setIsSearchHintOpen(false);
    setIsLoadingPlaces(true);
    setSearchError(null);
    setMapAreaBounds(null);
    setMapAreaRawRadius(null);
    setMapPreviewMode("places");

    if (typeof opt.recommendedRadiusMeters === "number" && opt.recommendedRadiusMeters > 0) {
      const idx = findClosestRadiusStepIdx(opt.recommendedRadiusMeters);
      const nextRadius = RADIUS_STEPS[idx] ?? 2000;
      committedRadiusRef.current = nextRadius;
      setRadiusMeters(nextRadius);
      setSliderDraftRadiusIdx(idx);
    }

    if (opt.latitude != null && opt.longitude != null) {
      setAppliedKeyword(opt.name);
      setAppliedCoords({
        latitude: opt.latitude,
        longitude: opt.longitude,
        label: opt.fullName,
      });
    } else {
      setAppliedCoords(null);
      if (opt.name === appliedKeyword && appliedCoords === null) {
        setReloadTick((n) => n + 1);
      } else {
        setAppliedKeyword(opt.name);
      }
    }
  }

  function handleSearchInMapArea(area: MapAreaSearchRequest) {
    hasManualSearchRef.current = true;
    setIsLoadingPlaces(true);
    setSearchError(null);
    setMapPreviewMode("places");
    if (typeof area.radiusMeters === "number" && area.radiusMeters > 0) {
      const clamped = Math.min(20000, Math.max(500, Math.round(area.radiusMeters)));
      committedRadiusRef.current = clamped;
      setRadiusMeters(clamped);
      setSliderDraftRadiusIdx(findClosestRadiusStepIdx(clamped));
      setMapAreaRawRadius(area.radiusMeters);
    } else {
      setMapAreaRawRadius(null);
    }
    setMapAreaBounds(area.bounds ?? null);
    setAppliedCoords({
      latitude: area.latitude,
      longitude: area.longitude,
      label: area.areaHint ?? "현재 지도 영역",
    });
  }

  // Category Multi-toggle Handlers
  function handleToggleCategory(code: ExploreCategoryCode) {
    setIsLoadingPlaces(true);
    setSelectedCategories((prev) => {
      if (prev.includes(code)) {
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  }

  function handleSelectAllCategories() {
    setIsLoadingPlaces(true);
    setSelectedCategories([]);
    setSelectedFoodCategories([]);
  }

  // Food Subcategory Multi-toggle Handlers
  function handleToggleFoodCategory(fc: FoodCategory) {
    setIsLoadingPlaces(true);
    setSelectedFoodCategories((prev) => {
      if (prev.includes(fc)) {
        return prev.filter((item) => item !== fc);
      }
      return [...prev, fc];
    });
  }

  function handleToggleDraft(place: PlaceDetail) {
    const exists = draftPlaces.some((p) => p.id === place.id);
    const next = exists
      ? draftPlaces.filter((p) => p.id !== place.id)
      : [...draftPlaces, place];
    writeDraftPlaces(next);
    if (!exists && next.length >= 2) {
      setMapPreviewMode("draft");
    } else if (next.length < 2) {
      setMapPreviewMode("places");
    }
  }

  function handleAddDraft(place: PlaceDetail) {
    if (!draftPlaces.some((p) => p.id === place.id)) {
      const next = [...draftPlaces, place];
      writeDraftPlaces(next);
      if (next.length >= 2) {
        setMapPreviewMode("draft");
      }
    }
  }

  const draftIdSet = useMemo(
    () => new Set(draftPlaces.map((p) => p.id)),
    [draftPlaces],
  );

  const isShowingDraftRoute =
    mapPreviewMode === "draft" && draftPlaces.length >= 2;
  const activeRegionDisplay = appliedCoords
    ? appliedCoords.label
    : appliedKeyword;

  const displayedPlaces = places;

  // Preserve drafted places on map across area searches, appending new area candidates
  const mapStops = useMemo<RouteMapStop[]>(() => {
    // 1. Draft course places (always stay pinned on the map with category icon + course badge)
    const draftStops: RouteMapStop[] = draftPlaces.map((place, index) => ({
      id: place.id,
      order: index + 1,
      name: place.name,
      address: place.address,
      categoryLabel:
        place.eventStartDate && place.eventEndDate
          ? "행사·축제"
          : CATEGORY_BADGE_LABELS[place.categoryGroup],
      categoryGroup: place.categoryGroup,
      latitude: place.latitude,
      longitude: place.longitude,
      estimatedCost:
        place.avgPricePerPerson !== null
          ? place.avgPricePerPerson * 2
          : undefined,
      placeUrl: place.placeUrl,
      isDraft: true,
      eventStartDate: place.eventStartDate,
      eventEndDate: place.eventEndDate,
    }));

    if (isShowingDraftRoute) {
      return draftStops;
    }

    // 2. Newly explored candidate spots (excluding already drafted places) - render all visible spots
    const draftIds = new Set(draftPlaces.map((p) => p.id));
    const candidatePlaces = displayedPlaces.filter((p) => !draftIds.has(p.id));

    const candidateStops: RouteMapStop[] = candidatePlaces.map((place, index) => ({
        id: place.id,
        order: draftStops.length + index + 1,
        name: place.name,
        address: place.address,
        categoryLabel:
          place.eventStartDate && place.eventEndDate
            ? "행사·축제"
            : CATEGORY_BADGE_LABELS[place.categoryGroup],
        categoryGroup: place.categoryGroup,
        latitude: place.latitude,
        longitude: place.longitude,
        estimatedCost:
          place.avgPricePerPerson !== null
            ? place.avgPricePerPerson * 2
            : undefined,
        placeUrl: place.placeUrl,
        isDraft: false,
        eventStartDate: place.eventStartDate,
        eventEndDate: place.eventEndDate,
      }));

    return [...draftStops, ...candidateStops];
  }, [displayedPlaces, draftPlaces, isShowingDraftRoute]);

  const totalDraftCostForTwo = useMemo(
    () =>
      draftPlaces.reduce((sum, p) => sum + (p.avgPricePerPerson ?? 0) * 2, 0),
    [draftPlaces],
  );

  // Active spotlight spot object for modal window
  const activeSpotlightPlace = useMemo(() => {
    if (selectedPlaceId !== null) {
      if (customSpotlightPlace && customSpotlightPlace.id === selectedPlaceId) {
        return customSpotlightPlace;
      }
      const found =
        displayedPlaces.find((p) => p.id === selectedPlaceId) ??
        draftPlaces.find((p) => p.id === selectedPlaceId) ??
        visibleMapFestivals.find((p) => p.id === selectedPlaceId);
      if (found) return found;
    }
    return (
      displayedPlaces[0] ?? draftPlaces[0] ?? visibleMapFestivals[0] ?? null
    );
  }, [
    selectedPlaceId,
    customSpotlightPlace,
    displayedPlaces,
    draftPlaces,
    visibleMapFestivals,
  ]);

  function handleOpenStopSpotlight(stop: RouteMapStop) {
    const found =
      displayedPlaces.find((p) => p.id === stop.id) ??
      draftPlaces.find((p) => p.id === stop.id) ??
      visibleMapFestivals.find((p) => p.id === stop.id);
    setCustomSpotlightPlace(found ? null : buildPlaceDetailFromMapStop(stop));
    setSelectedPlaceId(stop.id);
    setIsSpotlightModalOpen(true);
  }

  const activeSpotlightOrder = useMemo(() => {
    if (!activeSpotlightPlace) return undefined;
    const match = mapStops.find((s) => s.id === activeSpotlightPlace.id);
    return match?.order;
  }, [activeSpotlightPlace, mapStops]);

  return (
    <div className="h-full space-y-3 sm:space-y-5">
      {/* Editorial Page Top Header (Compact single row on mobile) */}
      <header>
        <div className="hidden items-center gap-2 sm:flex">
          <span className="h-0.5 w-5 bg-primary" />
          <p className="text-xs font-bold tracking-widest text-primary uppercase">
            ROUTE & SPOTS
          </p>
        </div>
        <div className="flex items-baseline justify-between gap-2 sm:block">
          <h1 className="text-lg font-black tracking-tight text-foreground sm:mt-2 sm:text-3xl">
            <span className="sm:hidden">데이트 탐색</span>
            <span className="hidden sm:inline">데이트 탐색 &amp; 코스 큐레이션</span>
          </h1>
          <div className="flex min-w-0 items-center gap-1.5 text-xs sm:hidden">
            <span className="truncate font-bold text-foreground">
              {activeRegionDisplay}
            </span>
            <span className="shrink-0 font-extrabold text-primary">
              {displayedPlaces.length > 0 ? `${displayedPlaces.length}곳` : ""}
            </span>
          </div>
        </div>
        <p className="mt-1 hidden text-xs font-medium text-muted sm:block sm:text-sm">
          동네와 분위기, 예산에 맞춘 실시간 장소와 동선을 한눈에 완성하세요.
        </p>
      </header>

      {/* 2-Column Split View: Desktop Sticky Map Layout */}
      <section className="grid items-start gap-3.5 sm:gap-5 lg:grid-cols-12">
        {/* Left Side: Exploration Filter Panel (lg:col-span-5) */}
        <div className="min-w-0 space-y-3 sm:space-y-4 lg:col-span-5 lg:pb-6">
          {/* 1. Header & Unified Search / Category / Food / Budget Filter Card (Edge-to-edge on mobile, framed card on sm+) */}
          <div className="space-y-2.5 sm:space-y-4 sm:rounded-md sm:border sm:border-line sm:bg-surface sm:p-5 sm:shadow-xs lg:p-6">
            <div className="hidden items-start justify-between gap-3 sm:flex">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-primary">
                  <Compass className="h-3 w-3" />
                  <span>지역 탐색</span>
                </span>
                <h2 className="mt-1 truncate text-lg font-black tracking-tight text-foreground sm:text-xl">
                  {activeRegionDisplay}
                </h2>
                <p className="mt-0.5 text-xs font-bold text-primary">
                  {displayedPlaces.length > 0
                    ? `${displayedPlaces.length}곳 탐색됨`
                    : "데이트 스팟"}
                </p>
              </div>

              {(selectedCategories.length > 0 ||
                selectedFoodCategories.length > 0) && (
                  <button
                    type="button"
                    onClick={handleSelectAllCategories}
                    className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-sm bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-muted transition-colors hover:bg-line/50 hover:text-foreground"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>필터 초기화</span>
                  </button>
                )}
            </div>

            {/* Keyword Search Form with Empty Input Default and Subway Station Hints Dropdown */}
            <div ref={searchContainerRef} className="relative">
              <form onSubmit={(e) => void handleSearchSubmit(e)} className="relative">
                <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 shadow-2xs transition-all focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20 sm:rounded-sm sm:bg-background sm:px-3.5 sm:py-2.5">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" />
                  <input
                    type="text"
                    value={keywordInput}
                    onFocus={() => {
                      setIsSearchHintOpen(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setKeywordInput(val);
                      setIsSearchHintOpen(true);
                      setActiveHintIdx(-1);
                    }}
                    onKeyDown={(e) => {
                      if (!isSearchHintOpen || searchHints.length === 0) return;
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setActiveHintIdx((prev) =>
                          prev < searchHints.length - 1 ? prev + 1 : 0,
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setActiveHintIdx((prev) =>
                          prev > 0 ? prev - 1 : searchHints.length - 1,
                        );
                      } else if (e.key === "Enter" && activeHintIdx >= 0) {
                        e.preventDefault();
                        handleSelectHint(searchHints[activeHintIdx]);
                      } else if (e.key === "Escape") {
                        setIsSearchHintOpen(false);
                      }
                    }}
                    placeholder="지역 또는 지하철역 검색"
                    className="min-w-0 w-full bg-transparent text-base font-extrabold text-foreground outline-none placeholder:text-xs placeholder:font-medium placeholder:text-muted/60 lg:text-xs"
                  />
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-primary px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary-hover"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>검색</span>
                  </button>
                </div>
              </form>

              {/* Unified National Subway Stations & depth1~3 Region Hints Dropdown */}
              {isSearchHintOpen && (
                <RegionSuggestDropdown
                  options={searchHints}
                  activeIdx={activeHintIdx}
                  isLoading={isLoadingRegionHints}
                  onHoverIdx={setActiveHintIdx}
                  onSelect={handleSelectHint}
                />
              )}
            </div>

            {/* Mobile Quick Filter Row (Collapsed Radius/Budget by default so Map appears immediately on mobile) */}
            <div className="flex items-center justify-between gap-2 sm:hidden">
              <button
                type="button"
                aria-expanded={isMobileFilterOpen}
                onClick={() => setIsMobileFilterOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  isMobileFilterOpen
                    ? "border-primary/40 bg-primary-soft text-primary"
                    : "border-line bg-surface text-foreground"
                }`}
              >
                <SlidersHorizontal className="h-3 w-3 text-primary" />
                <span>
                  {formatRadiusLabel(RADIUS_STEPS[sliderDraftRadiusIdx] ?? 2000)} ·{" "}
                  {formatBudgetBadge(sliderValueToBudget(sliderDraftPrice), "예산 무관")}
                </span>
                {isMobileFilterOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={indoorOnly}
                  onClick={() => {
                    setIsLoadingPlaces(true);
                    setIndoorOnly((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-[11px] font-bold transition-all ${
                    indoorOnly
                      ? "border-primary/40 bg-primary-soft text-primary"
                      : "border-line bg-surface text-muted"
                  }`}
                >
                  <CloudRain
                    className={`h-3 w-3 ${indoorOnly ? "text-primary" : "text-muted"}`}
                  />
                  <span>실내</span>
                </button>
                {(selectedCategories.length > 0 ||
                  selectedFoodCategories.length > 0) && (
                  <button
                    type="button"
                    onClick={handleSelectAllCategories}
                    aria-label="필터 초기화"
                    className="inline-flex items-center justify-center rounded-sm border border-line bg-surface p-1.5 text-muted"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Radius & Budget Sliders (Collapsible on mobile, always visible on sm+) */}
            <div
              className={`${
                isMobileFilterOpen ? "grid" : "hidden"
              } grid-cols-1 gap-2.5 pt-0.5 sm:grid sm:grid-cols-2 sm:gap-3 sm:pt-1`}
            >
              {/* Radius Slider */}
              <div className="rounded-sm bg-surface-subtle/75 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted">
                    <Compass className="h-3 w-3 text-primary" />
                    <span>반경</span>
                  </span>
                  <span className="font-extrabold text-primary">
                    {formatRadiusLabel(
                      RADIUS_STEPS[sliderDraftRadiusIdx] ?? 2000,
                    )}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={RADIUS_STEPS.length - 1}
                  step={1}
                  value={sliderDraftRadiusIdx}
                  onChange={(e) => {
                    const nextIdx = Number(e.target.value);
                    setSliderDraftRadiusIdx(nextIdx);
                    const nextMeters = RADIUS_STEPS[nextIdx] ?? 2000;
                    if (radiusDebounceRef.current) {
                      clearTimeout(radiusDebounceRef.current);
                    }
                    radiusDebounceRef.current = setTimeout(() => {
                      if (committedRadiusRef.current !== nextMeters) {
                        committedRadiusRef.current = nextMeters;
                        setIsLoadingPlaces(true);
                        setMapAreaBounds(null);
                        setMapAreaRawRadius(null);
                        setRadiusMeters(nextMeters);
                      }
                    }, 250);
                  }}
                  className="mt-2 h-1.5 w-full cursor-pointer accent-primary"
                />
                <div className="mt-1 flex justify-between text-[10px] font-semibold text-muted">
                  <span>500m (최소)</span>
                  <span>20km (최대)</span>
                </div>
              </div>

              {/* Budget Slider */}
              <div className="rounded-sm bg-surface-subtle/75 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted">
                    <Wallet className="h-3 w-3 text-primary" />
                    <span>1인 예산</span>
                  </span>
                  <span className="font-extrabold text-primary">
                    {formatBudgetBadge(
                      sliderValueToBudget(sliderDraftPrice),
                      "예산 무관",
                    )}
                  </span>
                </div>
                <input
                  type="range"
                  min={BUDGET_SLIDER_MIN}
                  max={BUDGET_SLIDER_UNLIMITED}
                  step={BUDGET_SLIDER_STEP}
                  value={sliderDraftPrice}
                  onChange={(e) => {
                    const nextSliderVal = Number(e.target.value);
                    setSliderDraftPrice(nextSliderVal);
                    const nextBudget = sliderValueToBudget(nextSliderVal);
                    if (priceDebounceRef.current) {
                      clearTimeout(priceDebounceRef.current);
                    }
                    priceDebounceRef.current = setTimeout(() => {
                      if (committedMaxPriceRef.current !== nextBudget) {
                        committedMaxPriceRef.current = nextBudget;
                        setIsLoadingPlaces(true);
                        setMaxPrice(nextBudget);
                      }
                    }, 250);
                  }}
                  className="mt-2 h-1.5 w-full cursor-pointer accent-primary"
                />
                <div className="mt-1 flex justify-between text-[10px] font-semibold text-muted">
                  <span>1만원</span>
                  <span>예산 무관</span>
                </div>
              </div>
            </div>

            {/* Category Multi-Selection & Differentiated Indoor Toggle Switch */}
            <div className="space-y-2.5 sm:space-y-3 sm:border-t sm:border-line/70 sm:pt-3">
              <div className="hidden items-center justify-between text-[11px] sm:flex">
                <span className="font-bold text-muted">
                  카테고리 선택 (복수 선택 가능)
                </span>

                {/* Differentiated Indoor Toggle Switch (스위치 형태의 명확한 차별화) */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={indoorOnly}
                  onClick={() => {
                    setIsLoadingPlaces(true);
                    setIndoorOnly((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-2 rounded-sm border border-solid px-2.5 py-1 text-xs font-bold transition-all ${indoorOnly
                      ? "border-primary/40 bg-primary-soft text-primary"
                      : "border-transparent bg-surface-subtle text-muted hover:bg-line/50 hover:text-foreground"
                    }`}
                >
                  <CloudRain
                    className={`h-3.5 w-3.5 ${indoorOnly ? "text-primary" : "text-muted"
                      }`}
                  />
                  <span>실내 전용</span>
                  <span
                    className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out ${indoorOnly ? "bg-primary" : "bg-line"
                      }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out mt-0.5 ${indoorOnly ? "translate-x-3.5" : "translate-x-0.5"
                        }`}
                    />
                  </span>
                </button>
              </div>

              {/* 5 Distinct Categories: single horizontal scrollable strip on mobile, wrapped grid on sm+ */}
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible sm:pb-0">
                {/* '전체' Button */}
                <button
                  type="button"
                  onClick={handleSelectAllCategories}
                  className={`shrink-0 rounded-sm border border-solid px-3 py-1.5 text-xs font-extrabold transition-colors duration-150 ${selectedCategories.length === 0
                      ? "border-surface-dark bg-surface-dark text-white"
                      : "border-transparent bg-surface-subtle text-muted hover:bg-line/50 hover:text-foreground"
                    }`}
                >
                  전체
                </button>

                {/* Major Categories: strictly identical 1px border & padding before and after selection */}
                {CATEGORY_MULTI_FILTERS.map((cat) => {
                  const isSelected = selectedCategories.includes(cat.code);
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.code}
                      type="button"
                      onClick={() => handleToggleCategory(cat.code)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-sm border border-solid px-3 py-1.5 text-xs font-extrabold transition-colors duration-150 ${isSelected
                          ? `${cat.activeBorder} ${cat.activeBg} text-white`
                          : "border-transparent bg-surface-subtle text-muted hover:bg-line/50 hover:text-foreground"
                        }`}
                    >
                      <Icon
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: isSelected ? "#FFFFFF" : cat.color }}
                      />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Sub-Filter: Food Categories (Shown on sm+, or on mobile when Restaurant selected / filter drawer open) */}
              <div
                className={`${
                  selectedCategories.includes("RESTAURANT") || isMobileFilterOpen
                    ? "block"
                    : "hidden"
                } space-y-2 border-t border-line/60 pt-2 sm:block sm:pt-2.5`}
              >
                <div className="hidden items-center justify-between text-[11px] sm:flex">
                  <div className="flex items-center gap-1.5 font-bold text-muted">
                    <UtensilsCrossed className="h-3.5 w-3.5 text-rose-500" />
                    <span>음식 종류 선택 (중복 선택 가능)</span>
                  </div>

                  <span className="text-[10px] font-medium text-muted">
                    ※ 음식점 선택 시 적용
                  </span>
                </div>

                {/* Food Category Chips: single scrollable row on mobile, wrapped on sm+ */}
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible sm:pb-0">
                  <button
                    type="button"
                    onClick={() => setSelectedFoodCategories([])}
                    className={`shrink-0 rounded-sm border border-solid px-3 py-1.5 text-xs font-extrabold transition-colors duration-150 ${selectedFoodCategories.length === 0
                        ? "border-surface-dark bg-surface-dark text-white"
                        : "border-transparent bg-surface-subtle text-muted hover:bg-line/50 hover:text-foreground"
                      }`}
                  >
                    음식 전체
                  </button>

                  {FOOD_MULTI_FILTERS.map((food) => {
                    const isFoodSelected =
                      selectedFoodCategories.includes(food.category);
                    const FoodIcon = food.icon;
                    return (
                      <button
                        key={food.category}
                        type="button"
                        onClick={() => handleToggleFoodCategory(food.category)}
                        className={`shrink-0 inline-flex items-center gap-1.5 rounded-sm border border-solid px-3 py-1.5 text-xs font-extrabold transition-colors duration-150 ${isFoodSelected
                            ? `${food.activeBorder} ${food.activeBg} text-white`
                            : "border-transparent bg-surface-subtle text-muted hover:bg-line/50 hover:text-foreground"
                          }`}
                      >
                        <FoodIcon
                          className="h-3.5 w-3.5 shrink-0"
                          style={{
                            color: isFoodSelected ? "#FFFFFF" : food.color,
                          }}
                        />
                        <span>{food.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Search Error Notice */}
          {searchError && (
            <div className="rounded-md border border-red-200 bg-red-50/70 p-4 text-center">
              <p className="text-xs font-bold text-red-600">{searchError}</p>
              <button
                type="button"
                onClick={triggerReload}
                className="mt-2 rounded-sm bg-surface-dark px-3 py-1 text-xs font-bold text-white"
              >
                다시 시도
              </button>
            </div>
          )}

          {/* 2. Draft Course Cart Panel (Hidden when empty on mobile so Map appears first; compact bar when non-empty) */}
          <div
            className={`${
              draftPlaces.length === 0 ? "hidden lg:block" : "block"
            } space-y-3 rounded-md border border-line bg-surface p-3.5 shadow-xs sm:space-y-4 sm:p-5`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black text-foreground">
                    내가 담은 코스
                  </h3>
                  <span className="text-sm font-black text-primary">
                    {draftPlaces.length}개
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-muted">
                  {draftPlaces.length > 0
                    ? `2인 예상 약 ${totalDraftCostForTwo.toLocaleString()}원 · 장소 클릭 시 상세 확인`
                    : "마음에 드는 장소를 클릭해 나만의 코스를 완성해보세요."}
                </p>
              </div>

              {draftPlaces.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      writeDraftPlaces([]);
                      setMapPreviewMode("places");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-surface-subtle px-3 py-1.5 text-xs font-extrabold text-muted hover:bg-red-50 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>전체 취소</span>
                  </button>

                  <Link
                    href="/courses/new"
                    className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs hover:bg-primary-hover transition-colors"
                  >
                    <span>코스 완성</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>

            {/* Empty State vs Draft Spots List */}
            {draftPlaces.length === 0 ? (
              <div className="rounded-sm bg-surface-subtle/60 p-6 text-center space-y-2">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary shadow-2xs">
                  <MapPin className="h-5 w-5" />
                </div>
                <p className="text-xs font-extrabold text-foreground">
                  아직 담은 데이트 스팟이 없습니다
                </p>
                <p className="text-[11px] text-muted leading-relaxed">
                  지도 마커나 추천 장소를 클릭해 나만의 데이트 코스를 완성해보세요.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 border-t border-line/60 pt-3">
                {draftPlaces.map((dp, idx) => {
                  const visual = getStopCategoryVisual(dp.categoryGroup);
                  const CategoryIcon = visual.icon;
                  return (
                    <div
                      key={dp.id}
                      className="group inline-flex items-center gap-2 rounded-sm bg-surface-subtle/85 py-1.5 pl-2 pr-2 text-xs font-bold text-foreground hover:bg-primary-soft/55 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlaceId(dp.id);
                          setIsSpotlightModalOpen(true);
                        }}
                        className="flex items-center gap-2 text-left"
                      >
                        {/* Category SVG badge with micro order tag */}
                        <span
                          style={{ backgroundColor: visual.color }}
                          className="relative flex h-5 w-5 items-center justify-center rounded-full text-white shadow-2xs shrink-0"
                        >
                          <CategoryIcon className="h-2.5 w-2.5" />
                          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-surface-dark text-[8px] font-black text-white ring-1 ring-surface">
                            {idx + 1}
                          </span>
                        </span>
                        <span className="max-w-36 truncate font-bold text-foreground group-hover:text-primary transition-colors">
                          {dp.name}
                        </span>
                      </button>

                      {/* Individual Spot Remove Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = draftPlaces.filter((p) => p.id !== dp.id);
                          writeDraftPlaces(next);
                        }}
                        title={`${dp.name} 코스에서 제거`}
                        aria-label={`${dp.name} 코스에서 제거`}
                        className="flex h-4 w-4 items-center justify-center rounded-xs text-muted hover:bg-red-50 hover:text-red-500 transition-colors"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Large Interactive Sticky Full-Height Route & Spot Map (lg:col-span-7) */}
        <aside className="-mx-3 min-w-0 sm:mx-0 lg:sticky lg:top-20 lg:col-span-7">
          <CourseRouteMap
            stops={mapStops}
            connectRoute={isShowingDraftRoute || draftPlaces.length >= 2}
            selectedStopId={isSpotlightModalOpen ? selectedPlaceId : null}
            searchAnchor={
              appliedCoords
                ? {
                  latitude: appliedCoords.latitude,
                  longitude: appliedCoords.longitude,
                }
                : resolvedKeywordAnchor &&
                    resolvedKeywordAnchor.keyword === appliedKeyword
                  ? {
                    latitude: resolvedKeywordAnchor.latitude,
                    longitude: resolvedKeywordAnchor.longitude,
                  }
                  : null
            }
            searchedRadiusMeters={mapAreaRawRadius ?? radiusMeters}
            onSearchInArea={handleSearchInMapArea}
            isSearchingArea={isLoadingPlaces}
            onVisibleFestivalsChange={handleVisibleFestivalsChange}
            heightClassName="h-[460px] sm:h-[520px] lg:h-[600px] min-h-[420px] sm:min-h-[460px]"
            headerTitle={
              isShowingDraftRoute
                ? `내가 담은 코스 동선 (${draftPlaces.length}곳)`
                : `'${activeRegionDisplay}' 스팟 프리뷰 (${mapStops.length}곳)`
            }
            onSelectStop={handleOpenStopSpotlight}
            onOpenStopDetail={handleOpenStopSpotlight}
            onAddPlaceToCourse={(stop) => {
              const target =
                visibleMapFestivals.find((f) => f.id === stop.id) ??
                buildPlaceDetailFromMapStop(stop);
              handleAddDraft(target);
            }}
          />
        </aside>
      </section>

      {/* Floating Spotlight Modal Window (창) */}
      {isSpotlightModalOpen && activeSpotlightPlace && (
        <PlaceSpotlightModal
          place={activeSpotlightPlace}
          orderNumber={activeSpotlightOrder}
          isSelectedInDraft={draftIdSet.has(activeSpotlightPlace.id)}
          onToggleDraft={handleToggleDraft}
          onClose={() => setIsSpotlightModalOpen(false)}
        />
      )}
    </div>
  );
}
