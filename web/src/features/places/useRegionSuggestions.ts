import { useEffect, useMemo, useRef, useState } from "react";
import type { SearchRegionItem } from "@/shared/api/types";
import { suggestRegionsApi } from "./places-api";
import {
  searchSubwayStations,
  type SubwayStationHint,
} from "./subway-search-data";

export interface UnifiedRegionOption {
  id: string;
  kind: "STATION" | "REGION" | "AREA_HINT";
  name: string;
  fullName: string;
  subLabel: string;
  lines: { label: string; color: string }[];
  depth: number;
  latitude?: number;
  longitude?: number;
  recommendedRadiusMeters?: number;
}

function getRegionDepthBadge(depth: number): { label: string; color: string } {
  if (depth === 1) return { label: "시/도", color: "#64748B" };
  if (depth === 2) return { label: "시/군/구", color: "#0F766E" };
  return { label: "읍/면/동", color: "#2563EB" };
}

function fromHotspotHint(
  hint: SubwayStationHint,
  matchedBackend?: SearchRegionItem,
): UnifiedRegionOption {
  const isArea = hint.kind === "area";
  return {
    id: `hint:${hint.id}`,
    kind: isArea ? "AREA_HINT" : "STATION",
    name: hint.name,
    fullName: hint.name,
    subLabel: hint.areaHint,
    lines: hint.lines,
    depth: isArea ? 3 : 0,
    latitude: matchedBackend?.latitude,
    longitude: matchedBackend?.longitude,
    recommendedRadiusMeters: matchedBackend?.recommendedRadiusMeters,
  };
}

function fromBackendItem(item: SearchRegionItem): UnifiedRegionOption {
  const isStation = item.kind === "STATION";
  return {
    id: `db:${item.id}`,
    kind: isStation ? "STATION" : "REGION",
    name: item.name,
    fullName: item.fullName,
    subLabel:
      item.subLabel ??
      (isStation ? "도시철도역" : getRegionDepthBadge(item.depth).label),
    lines: isStation ? item.lines : [getRegionDepthBadge(item.depth)],
    depth: item.depth,
    latitude: item.latitude,
    longitude: item.longitude,
    recommendedRadiusMeters: item.recommendedRadiusMeters,
  };
}

export function useRegionSuggestions({
  query,
  isOpen,
  emptyFallbackQuery = "",
  limit = 12,
}: {
  query: string;
  isOpen: boolean;
  emptyFallbackQuery?: string;
  limit?: number;
}) {
  const [backendItems, setBackendItems] = useState<SearchRegionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const seqRef = useRef(0);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!isOpen) return;
    const seq = ++seqRef.current;
    const delayMs = trimmedQuery ? 160 : 0;
    const timer = setTimeout(() => {
      setIsLoading(true);
      void suggestRegionsApi(trimmedQuery, limit)
        .then((items) => {
          if (seqRef.current === seq) {
            setBackendItems(items);
          }
        })
        .catch(() => {
          if (seqRef.current === seq) {
            setBackendItems([]);
          }
        })
        .finally(() => {
          if (seqRef.current === seq) {
            setIsLoading(false);
          }
        });
    }, delayMs);

    return () => clearTimeout(timer);
  }, [trimmedQuery, isOpen, limit]);

  const options = useMemo<UnifiedRegionOption[]>(() => {
    const localQuery = trimmedQuery || emptyFallbackQuery;
    const localHints = searchSubwayStations(localQuery, trimmedQuery ? 4 : 6);

    const backendStationByName = new Map<string, SearchRegionItem>();
    for (const item of backendItems) {
      if (item.kind === "STATION" && item.fullName === item.name) {
        backendStationByName.set(item.name, item);
      }
    }

    const usedBackendIds = new Set<number>();
    const merged: UnifiedRegionOption[] = [];

    for (const hint of localHints) {
      const matched =
        hint.kind !== "area" ? backendStationByName.get(hint.name) : undefined;
      if (matched) {
        usedBackendIds.add(matched.id);
      }
      merged.push(fromHotspotHint(hint, matched));
    }

    for (const item of backendItems) {
      if (usedBackendIds.has(item.id)) continue;
      merged.push(fromBackendItem(item));
    }

    return merged;
  }, [trimmedQuery, emptyFallbackQuery, backendItems]);

  return { options, isLoading };
}

