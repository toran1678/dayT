"use client";

import { MapPin, TrainFront } from "lucide-react";
import type { UnifiedRegionOption } from "./useRegionSuggestions";

interface RegionSuggestDropdownProps {
  options: UnifiedRegionOption[];
  activeIdx: number;
  isLoading?: boolean;
  onHoverIdx: (idx: number) => void;
  onSelect: (option: UnifiedRegionOption) => void;
}

export function RegionSuggestDropdown({
  options,
  activeIdx,
  isLoading = false,
  onHoverIdx,
  onSelect,
}: RegionSuggestDropdownProps) {
  if (options.length === 0 && !isLoading) {
    return null;
  }

  return (
    <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-md border border-primary/20 bg-surface/98 p-1.5 shadow-[0_12px_36px_rgba(24,24,27,0.14)] backdrop-blur-md animate-in fade-in slide-in-from-top-1 duration-150">
      <div className="mb-1 flex items-center justify-between border-b border-line/60 px-2.5 py-1 text-[10px] font-extrabold text-muted">
        <span>전국 도시철도역 · 시/도·시/군/구·읍/면/동 검색</span>
        <span className="text-[9px] font-normal text-muted/80">
          {isLoading ? "검색 중..." : "방향키 이동 · Enter 선택"}
        </span>
      </div>
      <div className="max-h-64 overflow-y-auto space-y-0.5">
        {options.map((opt, idx) => {
          const isFocused = idx === activeIdx;
          const isStation = opt.kind === "STATION";
          const displayTitle = opt.fullName;

          return (
            <button
              key={opt.id}
              type="button"
              onMouseEnter={() => onHoverIdx(idx)}
              onClick={() => onSelect(opt)}
              className={`flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-left transition-colors ${
                isFocused
                  ? "bg-primary-soft font-black text-primary"
                  : "text-foreground hover:bg-surface-subtle"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  style={{
                    backgroundColor: opt.lines[0]?.color ?? "#0EA5E9",
                  }}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white shadow-2xs"
                >
                  {isStation ? (
                    <TrainFront className="h-3 w-3" />
                  ) : (
                    <MapPin className="h-3 w-3" />
                  )}
                </span>
                <span className="truncate text-xs font-extrabold">
                  {displayTitle}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {opt.lines.slice(0, 3).map((l) => (
                    <span
                      key={l.label}
                      style={{
                        borderColor: `${l.color}40`,
                        color: l.color,
                        backgroundColor: `${l.color}15`,
                      }}
                      className="rounded border px-1.5 py-0.2 text-[9px] font-bold"
                    >
                      {l.label}
                    </span>
                  ))}
                </div>
              </div>
              <span className="hidden max-w-44 shrink-0 truncate text-[10px] text-muted sm:inline">
                {opt.kind === "REGION" ? "" : opt.subLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
