"use client";

import { useEffect, useRef, useState } from "react";
import { TrainFront, Wallet, X } from "lucide-react";
import { RegionSuggestDropdown } from "@/features/places/RegionSuggestDropdown";
import {
  useRegionSuggestions,
  type UnifiedRegionOption,
} from "@/features/places/useRegionSuggestions";

const RADIUS_CHIPS = [
  { km: 1.0, label: "1km (도보)" },
  { km: 2.0, label: "2km (동네)" },
  { km: 3.0, label: "3km (인근)" },
  { km: 5.0, label: "5km (차량/교통)" },
  { km: 10.0, label: "10km (광역)" },
] as const;

interface RegionAutocompleteInputProps {
  value: string;
  onChangeValue: (nextValue: string) => void;
  onSelectRegion: (option: UnifiedRegionOption) => void;
  onClear?: () => void;
  placeholder?: string;
}

/**
 * Shared region & subway station search input with autocomplete dropdown.
 */
export function RegionAutocompleteInput({
  value,
  onChangeValue,
  onSelectRegion,
  onClear,
  placeholder = "지역 또는 지하철역 검색",
}: RegionAutocompleteInputProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { options, isLoading } = useRegionSuggestions({
    query: value,
    isOpen,
  });

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleChoose(opt: UnifiedRegionOption) {
    setIsOpen(false);
    setActiveIdx(-1);
    onSelectRegion(opt);
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center gap-2 rounded-sm border border-line bg-background px-3.5 py-2.5 transition-colors focus-within:border-foreground">
        <TrainFront className="h-4 w-4 shrink-0 text-primary" />
        <input
          type="text"
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChangeValue(e.target.value);
            setIsOpen(true);
            setActiveIdx(-1);
          }}
          onKeyDown={(e) => {
            if (!isOpen || options.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIdx((prev) => (prev < options.length - 1 ? prev + 1 : 0));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIdx((prev) => (prev > 0 ? prev - 1 : options.length - 1));
            } else if (e.key === "Enter" && activeIdx >= 0) {
              e.preventDefault();
              handleChoose(options[activeIdx]);
            } else if (e.key === "Escape") {
              setIsOpen(false);
            }
          }}
          placeholder={placeholder}
          className="min-w-0 w-full bg-transparent text-base font-extrabold text-foreground outline-none placeholder:text-xs placeholder:font-medium placeholder:text-muted/60 lg:text-sm"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChangeValue("");
              onClear?.();
              setActiveIdx(-1);
              setIsOpen(true);
            }}
            aria-label="선택한 지역 지우기"
            className="rounded-xs p-0.5 text-muted transition-colors hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {isOpen && (
        <RegionSuggestDropdown
          options={options}
          activeIdx={activeIdx}
          isLoading={isLoading}
          onHoverIdx={setActiveIdx}
          onSelect={handleChoose}
        />
      )}
    </div>
  );
}

interface RadiusRangeControlProps {
  id: string;
  label: string;
  radiusKm: number;
  onChange: (nextKm: number) => void;
}

/**
 * Shared 0.5km~10km radius slider and quick-select chips.
 */
export function RadiusRangeControl({
  id,
  label,
  radiusKm,
  onChange,
}: RadiusRangeControlProps) {
  const scopeDesc =
    radiusKm <= 1.5
      ? "도보 중심"
      : radiusKm <= 3.0
        ? "동네·인근 중심"
        : radiusKm <= 5.0
          ? "차량/대중교통 이동"
          : "광역 데이트 코스";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-extrabold text-foreground">
          {label}
        </label>
        <span className="inline-flex h-7 items-center rounded-xs bg-surface-subtle px-3 text-xs font-extrabold text-foreground">
          반경 {radiusKm.toFixed(1)}km ({scopeDesc})
        </span>
      </div>

      <div className="mt-3">
        <input
          id={id}
          type="range"
          min={0.5}
          max={10.0}
          step={0.5}
          value={radiusKm}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-primary"
        />
        <div className="mt-1.5 flex justify-between text-[11px] font-bold text-muted">
          <span>0.5km (도보 7분)</span>
          <span>10.0km (광역)</span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {RADIUS_CHIPS.map((item) => (
          <button
            key={item.km}
            type="button"
            onClick={() => onChange(item.km)}
            className={`rounded-xs px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
              radiusKm === item.km
                ? "border border-primary bg-primary text-white"
                : "border border-line bg-surface text-muted hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface BudgetDirectInputProps {
  id: string;
  label: string;
  budget: number | null;
  onChange: (nextBudget: number | null) => void;
}

/**
 * Direct numeric 1-person daily budget input with an unlimited ("예산 무관") toggle.
 */
export function BudgetDirectInput({
  id,
  label,
  budget,
  onChange,
}: BudgetDirectInputProps) {
  const isUnlimited = budget === null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-extrabold text-foreground">
          {label}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChange(isUnlimited ? 50000 : null)}
            className={`inline-flex items-center rounded-sm border border-solid px-2.5 py-1 text-xs font-bold transition-colors ${
              isUnlimited
                ? "border-primary bg-primary text-white"
                : "border-line bg-surface text-muted hover:text-foreground"
            }`}
          >
            <span>예산 무관</span>
          </button>

          <span className="inline-flex h-7 items-center rounded-xs bg-surface-subtle px-3 text-xs font-extrabold text-foreground">
            {isUnlimited || budget === 0
              ? "예산 무관 (분위기·인기 중심)"
              : `1인 하루 ${budget.toLocaleString()}원 (2인 ${(budget * 2).toLocaleString()}원)`}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <div
          className={`flex flex-1 items-center gap-2 rounded-sm border px-3.5 py-2 transition-colors ${
            isUnlimited
              ? "border-line bg-surface-subtle/50 opacity-70"
              : "border-line bg-background focus-within:border-foreground"
          }`}
        >
          <Wallet className="h-4 w-4 shrink-0 text-primary" />
          <input
            id={id}
            type="text"
            inputMode="numeric"
            value={isUnlimited ? "" : String(budget)}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^0-9]/g, "");
              if (!digits) {
                onChange(null);
                return;
              }
              onChange(Math.max(0, Number.parseInt(digits, 10)));
            }}
            placeholder={
              isUnlimited ? "예산 무관 선택됨 (금액 입력 시 자동 해제)" : "1인 하루 예상 금액 입력"
            }
            className="min-w-0 w-full bg-transparent text-base font-extrabold text-foreground outline-none placeholder:text-xs placeholder:font-medium placeholder:text-muted/70 lg:text-sm"
          />
          <span className="shrink-0 text-xs font-bold text-muted">원</span>
          {!isUnlimited && (
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label="예산 비우기"
              className="rounded-xs p-0.5 text-muted transition-colors hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

