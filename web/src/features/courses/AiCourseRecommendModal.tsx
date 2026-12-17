"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Calendar,
  Clock,
  Loader2,
  MapPin,
  Save,
  Wallet,
  X,
} from "lucide-react";
import {
  DatePickerField,
  getThisWeekendSaturdayIso,
  getTodaySeoulIso,
} from "@/components/ui/DatePickerField";
import { useAuth } from "@/features/auth/AuthContext";
import { formatDurationKo } from "@/features/map/geo-utils";
import type { UnifiedRegionOption } from "@/features/places/useRegionSuggestions";
import { ApiError } from "@/shared/api/client";
import { useBackdropClose } from "@/shared/ui/useBackdropClose";
import { useModalScrollLock } from "@/shared/ui/useModalScrollLock";
import type {
  CourseRecommendationPreview,
  DateTheme,
  DateTimeSlot,
  FoodCategory,
} from "@/shared/api/types";
import {
  BudgetDirectInput,
  RadiusRangeControl,
  RegionAutocompleteInput,
} from "./CoursePreferenceControls";
import { recommendCourse } from "./courses-api";
import { formatDateThemeLabel } from "./course-theme-labels";
import {
  DATE_THEMES,
  DATE_THEME_ICONS,
  DATE_TIME_SLOTS,
  FOOD_CATEGORIES,
  loadDatePreferences,
} from "./date-preferences";
import { LocationPinPickerModal } from "./LocationPinPickerModal";

interface AiCourseRecommendModalProps {
  onApplyToBuilder: (
    preview: CourseRecommendationPreview,
    meta: {
      themes: DateTheme[];
      timeSlot: DateTimeSlot;
      datePlanDate?: string | null;
    },
  ) => void;
  onSaveDirectly: (
    preview: CourseRecommendationPreview,
    meta: {
      themes: DateTheme[];
      timeSlot: DateTimeSlot;
      datePlanDate?: string | null;
    },
  ) => Promise<void>;
  onClose: () => void;
}

const MOOD_PRESETS = [
  "비 오는 날 실내",
  "조용한 대화",
  "기념일 무드",
  "사진 맛집",
  "도보 이동 최소",
];

export function AiCourseRecommendModal({
  onApplyToBuilder,
  onSaveDirectly,
  onClose,
}: AiCourseRecommendModalProps) {
  useModalScrollLock(true);
  const backdropClose = useBackdropClose(onClose);
  const { user, openLoginModal, authenticatedFetch } = useAuth();
  const [initialPrefs] = useState(() => loadDatePreferences());

  const [regionKeyword, setRegionKeyword] = useState(
    initialPrefs.regionKeyword,
  );
  const [selectedPoint, setSelectedPoint] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [selectedRegionCoords, setSelectedRegionCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(initialPrefs.regionCoords);
  const [radiusKm, setRadiusKm] = useState<number>(initialPrefs.radiusKm);
  const [isPinPickerOpen, setIsPinPickerOpen] = useState<boolean>(false);

  const [selectedThemes, setSelectedThemes] = useState<DateTheme[]>(
    initialPrefs.themes,
  );
  const [selectedFoods, setSelectedFoods] = useState<FoodCategory[]>(
    initialPrefs.foodCategories,
  );
  const [budgetPerPerson, setBudgetPerPerson] = useState<number | null>(
    initialPrefs.budgetPerPerson,
  );
  const [timeSlot, setTimeSlot] = useState<DateTimeSlot>(initialPrefs.timeSlot);
  const [targetDate, setTargetDate] = useState<string>("");
  const [selectedMoods, setSelectedMoods] = useState<string[]>([
    "도보 이동 최소",
  ]);

  const [preview, setPreview] = useState<CourseRecommendationPreview | null>(
    null,
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingDirect, setIsSavingDirect] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const previewCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!preview) return;
    const rafId = window.requestAnimationFrame(() => {
      const container = scrollBodyRef.current;
      const target = previewCardRef.current;
      if (!container || !target) return;
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const nextTop = Math.max(
        0,
        targetRect.top - containerRect.top + container.scrollTop - 16,
      );
      container.scrollTo({ top: nextTop, behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [preview]);

  const hasFoodTheme =
    selectedThemes.includes("맛집 투어") || selectedThemes.includes("어디든");

  function applySelectedRegionOption(chosen: UnifiedRegionOption) {
    setRegionKeyword(chosen.fullName);
    setSelectedPoint(null);
    setSelectedRegionCoords(
      chosen.latitude != null && chosen.longitude != null
        ? { lat: chosen.latitude, lng: chosen.longitude }
        : null,
    );
    if (typeof chosen.recommendedRadiusMeters === "number") {
      const km = Math.min(
        10.0,
        Math.max(
          0.5,
          Math.round((chosen.recommendedRadiusMeters / 1000) * 2) / 2,
        ),
      );
      setRadiusKm(km);
    }
  }

  function toggleTheme(theme: DateTheme) {
    setSelectedThemes((prev) =>
      prev.includes(theme)
        ? prev.filter((t) => t !== theme)
        : [...prev, theme],
    );
  }

  function toggleFood(food: FoodCategory) {
    if (!hasFoodTheme) {
      setSelectedThemes((prev) =>
        prev.includes("맛집 투어") ? prev : [...prev, "맛집 투어"],
      );
      setSelectedFoods([food]);
      return;
    }
    setSelectedFoods((prev) =>
      prev.includes(food) ? prev.filter((f) => f !== food) : [...prev, food],
    );
  }

  function toggleMood(mood: string) {
    setSelectedMoods((prev) =>
      prev.includes(mood) ? prev.filter((m) => m !== mood) : [...prev, mood],
    );
  }

  async function handleGenerate() {
    if (!regionKeyword.trim()) {
      setErrorMessage("희망 지역 키워드를 입력해주세요.");
      return;
    }
    if (selectedThemes.length === 0) {
      setErrorMessage("최소 1개 이상의 데이트 테마를 선택해주세요.");
      return;
    }
    if (!user) {
      setErrorMessage("AI 맞춤 코스 추천을 받으려면 먼저 로그인해주세요!");
      openLoginModal();
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    try {
      const result = await recommendCourse(authenticatedFetch, {
        regionKeyword: regionKeyword.trim(),
        latitude: selectedPoint?.lat ?? selectedRegionCoords?.lat ?? null,
        longitude: selectedPoint?.lng ?? selectedRegionCoords?.lng ?? null,
        radiusKm,
        targetDate: targetDate ? targetDate : null,
        themeTags: selectedThemes,
        foodCategories: hasFoodTheme ? selectedFoods : [],
        budgetPerPerson:
          budgetPerPerson === null || budgetPerPerson <= 0
            ? 0
            : budgetPerPerson,
        timeSlot,
        moodKeywords: selectedMoods,
      });
      setPreview(result);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          "AI 코스 생성 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요.",
        );
      }
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleConfirmDirectSave() {
    if (!preview) return;
    setIsSavingDirect(true);
    try {
      await onSaveDirectly(preview, {
        themes: selectedThemes,
        timeSlot,
        datePlanDate: targetDate || null,
      });
    } finally {
      setIsSavingDirect(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-course-recommend-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2.5 backdrop-blur-xs sm:p-4"
      {...backdropClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-line bg-surface shadow-2xl sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <h2
              id="ai-course-recommend-title"
              className="text-base font-black text-foreground"
            >
              맞춤 데이트 코스 설계
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              지역, 예산, 테마에 맞춰 최적의 동선을 구성합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="맞춤 데이트 코스 설계 닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface-subtle hover:text-foreground"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          ref={scrollBodyRef}
          className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6"
        >
          {/* 1. Region & Map Pin */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-extrabold text-foreground">
                1. 어디서 만날까요?
              </label>
              <button
                type="button"
                onClick={() => setIsPinPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface-subtle px-3 py-1 text-xs font-bold text-foreground transition-colors hover:border-foreground/40"
              >
                <MapPin className="h-3.5 w-3.5 text-primary" />
                <span>지도에서 핀 꽂기</span>
              </button>
            </div>

            {selectedPoint && (
              <div className="flex items-center justify-between rounded-sm border border-line bg-surface-subtle/60 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-foreground">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>
                    지도 지정 위치: {regionKeyword} ({selectedPoint.lat.toFixed(4)},{" "}
                    {selectedPoint.lng.toFixed(4)})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPoint(null)}
                  className="rounded-xs p-1 text-muted hover:bg-line/50 hover:text-foreground"
                  title="핀 지정 취소"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Input with Search Form Styling & Autocomplete Hints */}
            <RegionAutocompleteInput
              value={regionKeyword}
              onChangeValue={(val) => {
                setRegionKeyword(val);
                setSelectedPoint(null);
                setSelectedRegionCoords(null);
              }}
              onSelectRegion={applySelectedRegionOption}
              onClear={() => {
                setSelectedPoint(null);
                setSelectedRegionCoords(null);
              }}
              placeholder="지역 또는 지하철역 검색"
            />
          </div>

          {/* 1-1. Search Radius (km) Slider */}
          <div className="border-t border-line/70 pt-5">
            <RadiusRangeControl
              id="ai-radius-slider"
              label="탐색 반경 설정 (내 주변 탐색 범위)"
              radiusKm={radiusKm}
              onChange={setRadiusKm}
            />
          </div>

          {/* 1-2. Date Picker (언제 만날까요?) */}
          {(() => {
            const todayIso = getTodaySeoulIso();
            const weekendIso = getThisWeekendSaturdayIso();
            const isTodaySelected = targetDate === todayIso;
            const isWeekendSelected = targetDate === weekendIso;
            return (
              <div className="border-t border-line/70 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="ai-target-date"
                    className="flex items-center gap-1.5 text-xs font-extrabold text-foreground"
                  >
                    <Calendar className="h-3.5 w-3.5 text-muted" />
                    <span>언제 만날까요? (데이트 예정일 선택)</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setTargetDate((prev) =>
                          prev === todayIso ? "" : todayIso,
                        )
                      }
                      className={`rounded-xs border border-solid px-2.5 py-0.5 text-[11px] font-bold transition-colors ${isTodaySelected
                        ? "border-primary bg-primary text-white"
                        : "border-line bg-surface text-muted hover:border-foreground/30 hover:text-foreground"
                        }`}
                    >
                      오늘
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setTargetDate((prev) =>
                          prev === weekendIso ? "" : weekendIso,
                        )
                      }
                      className={`rounded-xs border border-solid px-2.5 py-0.5 text-[11px] font-bold transition-colors ${isWeekendSelected
                        ? "border-primary bg-primary text-white"
                        : "border-line bg-surface text-muted hover:border-foreground/30 hover:text-foreground"
                        }`}
                    >
                      이번 주말
                    </button>
                  </div>
                </div>

                <div className="mt-2.5">
                  <DatePickerField
                    id="ai-target-date"
                    value={targetDate}
                    onChange={setTargetDate}
                    placeholder="연도. 월. 일 (데이트 예정일 선택)"
                  />
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-muted">
                  날짜를 지정하고 테마에서 &apos;행사·축제&apos;를 선택하면 해당 일자의 축제·야시장·팝업스토어를 우선 반영합니다.
                </p>
              </div>
            );
          })()}

          {/* 2. Themes & TimeSlot */}
          <div className="grid gap-4 border-t border-line/70 pt-5 sm:grid-cols-2">
            <div className="space-y-2">
              <span className="block text-xs font-extrabold text-foreground">
                2. 데이트 테마 (복수 선택)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {DATE_THEMES.map((theme) => {
                  const active = selectedThemes.includes(theme);
                  const ThemeIcon = DATE_THEME_ICONS[theme];
                  return (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => toggleTheme(theme)}
                      className={`inline-flex items-center gap-1.5 rounded-sm border border-solid px-3 py-1.5 text-xs font-bold transition-colors ${active
                        ? "border-primary bg-primary text-white"
                        : "border-line bg-background text-muted hover:border-foreground/30 hover:text-foreground"
                        }`}
                    >
                      <ThemeIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>{formatDateThemeLabel(theme)}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] font-medium text-muted">
                1개 테마만 골라도 식사·카페 동선을 함께 조합하고, 반나절·저녁은 카페 1곳 중심으로 구성해요.
              </p>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-extrabold text-foreground">
                3. 데이트 시간대
              </span>
              <div className="flex flex-wrap gap-1.5">
                {DATE_TIME_SLOTS.map((slot) => (
                  <button
                    key={slot.code}
                    type="button"
                    onClick={() => setTimeSlot(slot.code)}
                    className={`rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${timeSlot === slot.code
                      ? "border border-surface-dark bg-surface-dark text-white"
                      : "border border-line bg-background text-muted hover:text-foreground"
                      }`}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Food Preferences */}
          <div className="space-y-2 border-t border-line/70 pt-5">
            <div className="flex min-h-5 flex-wrap items-center justify-between gap-2">
              <span className="block text-xs font-extrabold text-foreground">
                4. 선호하는 식사 메뉴 (선택)
              </span>
              <span
                aria-hidden={hasFoodTheme}
                className={`text-[11px] font-medium text-muted transition-opacity duration-150 ${hasFoodTheme ? "pointer-events-none opacity-0 select-none" : "opacity-100"
                  }`}
              >
                &apos;음식점&apos; 또는 &apos;어디든&apos; 테마 선택 시 반영
              </span>
            </div>
            <div
              className={`flex flex-wrap gap-1.5 transition-opacity ${hasFoodTheme ? "" : "opacity-60"
                }`}
            >
              {FOOD_CATEGORIES.map((food) => {
                const active = hasFoodTheme && selectedFoods.includes(food);
                return (
                  <button
                    key={food}
                    type="button"
                    onClick={() => toggleFood(food)}
                    className={`rounded-sm px-3 py-1 text-xs font-bold transition-colors ${active
                      ? "border border-surface-dark bg-surface-dark text-white"
                      : "border border-line bg-background text-muted hover:text-foreground"
                      }`}
                  >
                    {food}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Direct 1-Person Daily Budget Input */}
          <div className="border-t border-line/70 pt-5">
            <BudgetDirectInput
              id="ai-budget-input"
              label="5. 1인 하루 총 예산 설정"
              budget={budgetPerPerson}
              onChange={setBudgetPerPerson}
            />
          </div>

          {/* 5. Mood Keywords */}
          <div className="space-y-2 border-t border-line/70 pt-5">
            <span className="block text-xs font-extrabold text-foreground">
              6. 오늘의 무드 · 날씨 조건
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_PRESETS.map((mood) => {
                const active = selectedMoods.includes(mood);
                return (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => toggleMood(mood)}
                    className={`rounded-sm px-3 py-1 text-xs font-bold transition-colors ${active
                      ? "border border-foreground bg-surface-subtle text-foreground"
                      : "border border-line bg-background text-muted hover:text-foreground"
                      }`}
                  >
                    #{mood}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-sm border border-red-200 bg-red-50/80 px-4 py-3 text-xs font-bold text-red-600">
              {errorMessage}
            </div>
          )}

          {/* Generate CTA */}
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => void handleGenerate()}
            className="flex w-full items-center justify-center gap-2 rounded-sm bg-primary py-3.5 text-sm font-extrabold text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>주변 장소를 분석해 최적 동선을 조합 중...</span>
              </>
            ) : (
              <>
                <span>{preview ? "조건으로 다시 추천받기" : "맞춤 코스 추천받기"}</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          {/* AI Preview Result Card */}
          {preview && (
            <div
              ref={previewCardRef}
              className="space-y-4 rounded-md border border-line bg-surface-subtle/50 p-4 sm:p-5"
            >
              <div>
                <p className="text-[11px] font-bold text-muted">
                  추천 코스 결과
                </p>
                <h3 className="mt-1 text-base font-black text-foreground">
                  {preview.suggestedTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {preview.aiReason}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 border-y border-line/70 py-3 text-xs">
                <div className="flex items-center gap-1.5 font-extrabold text-foreground">
                  <Wallet className="h-3.5 w-3.5 text-muted" />
                  <span>2인 약 {preview.totalEstimatedCost.toLocaleString()}원</span>
                </div>
                <div className="flex items-center gap-1.5 font-extrabold text-foreground">
                  <Clock className="h-3.5 w-3.5 text-muted" />
                  <span>총 {formatDurationKo(preview.totalDurationMinutes)}</span>
                </div>
              </div>

              <div className="divide-y divide-line/70">
                {preview.places.map((step) => (
                  <div
                    key={`${step.place.id}-${step.visitOrder}`}
                    className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-black text-white">
                      {step.visitOrder}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-extrabold text-foreground">
                          {step.place.name}
                        </p>
                        <span className="shrink-0 text-[11px] font-bold text-muted">
                          {step.stayMinutes}분 · 2인{" "}
                          {step.estimatedCost.toLocaleString()}원
                        </span>
                      </div>
                      {step.memo && (
                        <p className="mt-0.5 text-[11px] text-muted">
                          {step.memo}
                        </p>
                      )}
                      {step.travelMinutesToNext > 0 && (
                        <p className="mt-1 text-[10px] font-bold text-muted">
                          다음 장소까지 도보 약 {step.travelMinutesToNext}분
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  onClick={() =>
                    onApplyToBuilder(preview, {
                      themes: selectedThemes,
                      timeSlot,
                      datePlanDate: targetDate || null,
                    })
                  }
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-sm border border-line bg-surface py-2.5 text-xs font-extrabold text-foreground transition-colors hover:border-foreground/40"
                >
                  <span>메이커로 불러와 세부 편집</span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" />
                </button>
                <button
                  type="button"
                  disabled={isSavingDirect}
                  onClick={() => void handleConfirmDirectSave()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-sm bg-surface-dark py-2.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {isSavingDirect ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>바로 내 코스로 확정 저장</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isPinPickerOpen && (
        <LocationPinPickerModal
          initialLat={selectedPoint?.lat}
          initialLng={selectedPoint?.lng}
          initialKeyword={regionKeyword}
          radiusKm={radiusKm}
          onSelectLocation={(lat, lng, label) => {
            setSelectedPoint({ lat, lng });
            setSelectedRegionCoords(null);
            setRegionKeyword(label);
          }}
          onClose={() => setIsPinPickerOpen(false)}
        />
      )}
    </div>
  );
}

