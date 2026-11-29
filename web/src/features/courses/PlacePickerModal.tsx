"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Loader2, MapPin, Plus, Search, X } from "lucide-react";
import {
  searchPlacesApi,
  suggestRegionsApi,
} from "@/features/places/places-api";
import { RegionSuggestDropdown } from "@/features/places/RegionSuggestDropdown";
import {
  useRegionSuggestions,
  type UnifiedRegionOption,
} from "@/features/places/useRegionSuggestions";
import type { PlaceCategoryGroup, PlaceDetail } from "@/shared/api/types";
import { useBackdropClose } from "@/shared/ui/useBackdropClose";
import { useModalScrollLock } from "@/shared/ui/useModalScrollLock";

interface PlacePickerModalProps {
  existingPlaceIds: Set<number>;
  initialKeyword?: string;
  onAddPlace: (place: PlaceDetail) => void;
  onClose: () => void;
}

const CATEGORY_TABS: { code: PlaceCategoryGroup | "ALL"; label: string }[] = [
  { code: "ALL", label: "전체" },
  { code: "RESTAURANT", label: "음식점" },
  { code: "CAFE", label: "카페" },
  { code: "EXHIBITION", label: "전시" },
  { code: "ACTIVITY", label: "액티비티" },
  { code: "PARK", label: "공원·산책" },
];

const PICKER_RADIUS_OPTIONS: { meters: number; label: string }[] = [
  { meters: 1000, label: "1km" },
  { meters: 2000, label: "2km" },
  { meters: 5000, label: "5km" },
  { meters: 10000, label: "10km" },
];

function findClosestPickerRadius(targetMeters?: number): number | undefined {
  if (typeof targetMeters !== "number" || !Number.isFinite(targetMeters)) {
    return undefined;
  }
  return PICKER_RADIUS_OPTIONS.reduce((best, opt) =>
    Math.abs(opt.meters - targetMeters) < Math.abs(best.meters - targetMeters)
      ? opt
      : best,
  ).meters;
}

export function PlacePickerModal({
  existingPlaceIds,
  initialKeyword = "",
  onAddPlace,
  onClose,
}: PlacePickerModalProps) {
  useModalScrollLock(true);
  const backdropClose = useBackdropClose(onClose);
  const trimmedInitial = initialKeyword.trim();

  const [keywordInput, setKeywordInput] = useState(trimmedInitial);
  const [appliedKeyword, setAppliedKeyword] = useState(trimmedInitial);
  const [appliedCoords, setAppliedCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [category, setCategory] = useState<PlaceCategoryGroup | "ALL">("ALL");
  const [radiusMeters, setRadiusMeters] = useState<number>(2000);
  const [items, setItems] = useState<PlaceDetail[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(trimmedInitial));

  // Region & subway station autocomplete state (shared with ExploreClientView)
  const [isSearchHintOpen, setIsSearchHintOpen] = useState(false);
  const [activeHintIdx, setActiveHintIdx] = useState(-1);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const { options: searchHints, isLoading: isLoadingRegionHints } =
    useRegionSuggestions({
      query: keywordInput,
      isOpen: isSearchHintOpen,
    });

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

  const hasActiveQuery = Boolean(appliedKeyword.trim() || appliedCoords);

  useEffect(() => {
    if (!hasActiveQuery) {
      return;
    }

    let active = true;
    async function load() {
      try {
        const res = await searchPlacesApi({
          keyword: appliedCoords ? undefined : appliedKeyword,
          latitude: appliedCoords?.latitude,
          longitude: appliedCoords?.longitude,
          radiusMeters,
          categoryGroup: category === "ALL" ? undefined : category,
          page: 0,
          size: 20,
        });
        if (active) {
          setItems(res.items);
        }
      } catch {
        if (active) {
          setItems([]);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [hasActiveQuery, appliedKeyword, appliedCoords, category, radiusMeters]);

  function applySelectedHint(opt: UnifiedRegionOption) {
    setKeywordInput(opt.fullName);
    setIsSearchHintOpen(false);
    setIsLoading(true);

    const recommended = findClosestPickerRadius(opt.recommendedRadiusMeters);
    if (recommended) {
      setRadiusMeters(recommended);
    }

    if (opt.latitude != null && opt.longitude != null) {
      setAppliedKeyword(opt.name);
      setAppliedCoords({
        latitude: opt.latitude,
        longitude: opt.longitude,
      });
    } else {
      setAppliedCoords(null);
      setAppliedKeyword(opt.name);
    }
  }

  async function handleSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setIsSearchHintOpen(false);
    const next = keywordInput.trim();
    if (!next) {
      setAppliedKeyword("");
      setAppliedCoords(null);
      setItems([]);
      setIsLoading(false);
      return;
    }

    const localMatch = searchHints.find(
      (opt) =>
        (opt.fullName === next || opt.name === next) &&
        opt.latitude != null &&
        opt.longitude != null,
    );
    if (localMatch) {
      applySelectedHint(localMatch);
      return;
    }

    setIsLoading(true);
    try {
      const regionMatches = await suggestRegionsApi(next, 3);
      const exactOrSingle =
        regionMatches.find((r) => r.fullName === next || r.name === next) ??
        (regionMatches.length === 1 ? regionMatches[0] : undefined);
      if (exactOrSingle) {
        setKeywordInput(exactOrSingle.fullName);
        const recommended = findClosestPickerRadius(
          exactOrSingle.recommendedRadiusMeters,
        );
        if (recommended) {
          setRadiusMeters(recommended);
        }
        setAppliedKeyword(exactOrSingle.name);
        setAppliedCoords({
          latitude: exactOrSingle.latitude,
          longitude: exactOrSingle.longitude,
        });
        return;
      }
    } catch {
      // Fallback to keyword search when region lookup fails
    }

    setAppliedCoords(null);
    setAppliedKeyword(next);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      {...backdropClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-xl lg:max-w-2xl flex-col overflow-visible rounded-md border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-line px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-foreground">
                경유지 추가
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                지역, 지하철역 또는 장소 이름으로 검색해 코스에 담으세요.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="경유지 추가 모달 닫기"
              className="rounded-xs p-1 text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="relative z-20 space-y-3 border-b border-line px-6 py-4">
          <div ref={searchContainerRef} className="relative">
            <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
              <div className="flex flex-1 items-center gap-2 rounded-sm border border-line bg-background px-3.5 py-2 transition-colors focus-within:border-foreground">
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                <input
                  type="text"
                  value={keywordInput}
                  onFocus={() => setIsSearchHintOpen(true)}
                  onChange={(e) => {
                    setKeywordInput(e.target.value);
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
                      applySelectedHint(searchHints[activeHintIdx]);
                    } else if (e.key === "Escape") {
                      setIsSearchHintOpen(false);
                    }
                  }}
                  placeholder="지역, 지하철역 또는 장소 이름 검색"
                  className="w-full bg-transparent text-xs font-bold text-foreground outline-none placeholder:font-normal placeholder:text-muted/70"
                />
                {keywordInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setKeywordInput("");
                      setAppliedKeyword("");
                      setAppliedCoords(null);
                      setItems([]);
                      setIsLoading(false);
                      setIsSearchHintOpen(true);
                      setActiveHintIdx(-1);
                    }}
                    aria-label="검색어 지우기"
                    className="rounded-xs p-0.5 text-muted transition-colors hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-primary px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-primary-hover"
              >
                <Search className="h-3.5 w-3.5" />
                <span>검색</span>
              </button>
            </form>

            {isSearchHintOpen && (
              <RegionSuggestDropdown
                options={searchHints}
                activeIdx={activeHintIdx}
                isLoading={isLoadingRegionHints}
                onHoverIdx={setActiveHintIdx}
                onSelect={applySelectedHint}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.code}
                  type="button"
                  onClick={() => {
                    if (category !== tab.code) {
                      if (hasActiveQuery) {
                        setIsLoading(true);
                      }
                      setCategory(tab.code);
                    }
                  }}
                  className={`shrink-0 rounded-sm px-3 py-1 text-[11px] font-bold transition-colors ${
                    category === tab.code
                      ? "bg-surface-dark text-white"
                      : "border border-line bg-surface text-muted hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold text-muted">반경</span>
              {PICKER_RADIUS_OPTIONS.map((opt) => (
                <button
                  key={opt.meters}
                  type="button"
                  onClick={() => {
                    if (radiusMeters !== opt.meters) {
                      if (hasActiveQuery) {
                        setIsLoading(true);
                      }
                      setRadiusMeters(opt.meters);
                    }
                  }}
                  className={`rounded-xs px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                    radiusMeters === opt.meters
                      ? "bg-primary text-white"
                      : "border border-line bg-surface text-muted hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="min-h-[260px] flex-1 overflow-y-auto rounded-b-md divide-y divide-line/70">
          {!hasActiveQuery ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <Search className="h-6 w-6 text-muted/60" />
              <p className="mt-2.5 text-xs font-bold text-muted">
                지역, 지하철역 또는 장소 이름을 검색해 경유지를 추가해 보세요.
              </p>
            </div>
          ) : isLoading ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="mt-2 text-xs font-bold text-muted">
                주변 경유지를 불러오고 있어요...
              </p>
            </div>
          ) : items.length === 0 ? (
            <p className="px-6 py-12 text-center text-xs font-semibold text-muted">
              검색 조건에 맞는 장소가 없어요. 다른 키워드로 검색해 보세요.
            </p>
          ) : (
            items.map((place) => {
              const alreadyAdded = existingPlaceIds.has(place.id);
              return (
                <div
                  key={place.id}
                  className="flex items-center justify-between gap-3 px-6 py-3.5 transition-colors hover:bg-surface-subtle/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-foreground">
                      {place.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {place.subCategory ?? place.categoryGroup} · {place.address} ·{" "}
                      {place.avgPricePerPerson !== null
                        ? place.avgPricePerPerson === 0
                          ? "무료"
                          : `1인 약 ${place.avgPricePerPerson.toLocaleString()}원`
                        : "가격 미확인"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onAddPlace(place)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-sm px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                      alreadyAdded
                        ? "border border-line bg-surface-subtle text-foreground hover:bg-line/50"
                        : "bg-primary text-white hover:bg-primary-hover"
                    }`}
                  >
                    {alreadyAdded ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-primary" />
                        <span>한 번 더 추가</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        <span>경유지 추가</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
