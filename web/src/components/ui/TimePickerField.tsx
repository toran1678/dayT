"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Clock } from "lucide-react";

interface TimePickerFieldProps {
  id?: string;
  value: string; // "HH:mm"
  onChange: (nextClock: string) => void;
  className?: string;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_STEP_5 = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const QUICK_PRESETS: { clock: string; label: string }[] = [
  { clock: "11:00", label: "11:00" },
  { clock: "13:00", label: "13:00" },
  { clock: "15:00", label: "15:00" },
  { clock: "18:00", label: "18:00" },
  { clock: "20:00", label: "20:00" },
];

function parseClock24(clock: string): {
  isPm: boolean;
  hour12: number;
  minute: number;
} {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock.trim());
  const rawHour = match ? Number(match[1]) : 13;
  const rawMin = match ? Number(match[2]) : 0;
  const hour24 = Number.isFinite(rawHour)
    ? Math.min(23, Math.max(0, rawHour))
    : 13;
  const minute = Number.isFinite(rawMin)
    ? Math.min(59, Math.max(0, rawMin))
    : 0;
  const isPm = hour24 >= 12;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { isPm, hour12, minute };
}

function formatClock24(isPm: boolean, hour12: number, minute: number): string {
  let hour24 = hour12 % 12;
  if (isPm) hour24 += 12;
  return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatKoreanTimeLabel(clock: string): string {
  const { isPm, hour12, minute } = parseClock24(clock);
  return `${isPm ? "오후" : "오전"} ${String(hour12).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Custom editorial time picker popover replacing browser-native `<input type="time">`.
 */
export function TimePickerField({
  id,
  value,
  onChange,
  className = "",
}: TimePickerFieldProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const { isPm, hour12, minute } = useMemo(() => parseClock24(value), [value]);

  const minuteOptions = useMemo(() => {
    if (MINUTES_STEP_5.includes(minute)) return MINUTES_STEP_5;
    return [...MINUTES_STEP_5, minute].sort((a, b) => a - b);
  }, [minute]);

  useEffect(() => {
    if (!isOpen) return;

    function handleMouseDown(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function selectParts(nextPm: boolean, nextHour12: number, nextMinute: number) {
    onChange(formatClock24(nextPm, nextHour12, nextMinute));
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-block ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        id={id}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`inline-flex items-center justify-between gap-2 rounded-sm border bg-background px-2.5 py-1.5 text-xs font-extrabold transition-colors ${
          isOpen
            ? "border-primary text-foreground ring-1 ring-primary/25"
            : "border-line text-foreground hover:border-foreground/35"
        }`}
      >
        <span className="flex items-center gap-1.5 tabular-nums">
          <Clock className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span>{formatKoreanTimeLabel(value)}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform duration-150 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="시각 선택"
          className="absolute top-full right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2.5rem)] rounded-md border border-line bg-surface p-3 shadow-xl sm:left-0 sm:right-auto"
        >
          {/* Quick Time Presets */}
          <div className="mb-2.5 flex flex-wrap gap-1 border-b border-line/70 pb-2.5">
            {QUICK_PRESETS.map((preset) => {
              const active = value === preset.clock;
              return (
                <button
                  key={preset.clock}
                  type="button"
                  onClick={() => {
                    onChange(preset.clock);
                    setIsOpen(false);
                  }}
                  className={`rounded-xs px-2 py-1 text-[11px] font-bold tabular-nums transition-colors ${
                    active
                      ? "bg-primary text-white shadow-2xs"
                      : "bg-surface-subtle text-muted hover:bg-line/50 hover:text-foreground"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* 3-Column Selector: AM/PM | Hour | Minute */}
          <div className="grid grid-cols-3 gap-1.5">
            {/* AM / PM */}
            <div className="flex flex-col gap-1">
              <span className="pb-1 text-center text-[10px] font-bold text-muted">
                구분
              </span>
              <button
                type="button"
                onClick={() => selectParts(false, hour12, minute)}
                className={`rounded-sm py-1.5 text-xs font-bold transition-colors ${
                  !isPm
                    ? "bg-primary text-white shadow-2xs"
                    : "bg-surface-subtle/80 text-muted hover:bg-line/40 hover:text-foreground"
                }`}
              >
                오전
              </button>
              <button
                type="button"
                onClick={() => selectParts(true, hour12, minute)}
                className={`rounded-sm py-1.5 text-xs font-bold transition-colors ${
                  isPm
                    ? "bg-primary text-white shadow-2xs"
                    : "bg-surface-subtle/80 text-muted hover:bg-line/40 hover:text-foreground"
                }`}
              >
                오후
              </button>
            </div>

            {/* Hour (12, 1..11) */}
            <div className="flex flex-col">
              <span className="pb-1 text-center text-[10px] font-bold text-muted">
                시
              </span>
              <div className="max-h-40 space-y-0.5 overflow-y-auto pr-0.5">
                {HOURS_12.map((h) => {
                  const active = hour12 === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => selectParts(isPm, h, minute)}
                      className={`w-full rounded-sm py-1 text-center text-xs font-bold tabular-nums transition-colors ${
                        active
                          ? "bg-primary text-white shadow-2xs"
                          : "text-foreground hover:bg-surface-subtle"
                      }`}
                    >
                      {String(h).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minute (00..55) */}
            <div className="flex flex-col">
              <span className="pb-1 text-center text-[10px] font-bold text-muted">
                분
              </span>
              <div className="max-h-40 space-y-0.5 overflow-y-auto pr-0.5">
                {minuteOptions.map((m) => {
                  const active = minute === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => selectParts(isPm, hour12, m)}
                      className={`w-full rounded-sm py-1 text-center text-xs font-bold tabular-nums transition-colors ${
                        active
                          ? "bg-primary text-white shadow-2xs"
                          : "text-foreground hover:bg-surface-subtle"
                      }`}
                    >
                      {String(m).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="mt-2.5 flex items-center justify-between border-t border-line/70 pt-2">
            <span className="text-[11px] font-bold text-foreground tabular-nums">
              {formatKoreanTimeLabel(value)}
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-sm bg-primary px-3 py-1 text-[11px] font-bold text-white transition-colors hover:bg-primary/90"
            >
              확인
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

