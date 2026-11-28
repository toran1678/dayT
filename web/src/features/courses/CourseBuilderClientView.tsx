"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Car,
  Clock,
  Compass,
  Footprints,
  HeartHandshake,
  Loader2,
  Map as MapIcon,
  Plus,
  Save,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  DatePickerField,
  getThisWeekendSaturdayIso,
  getTodaySeoulIso,
} from "@/components/ui/DatePickerField";
import { useAuth } from "@/features/auth/AuthContext";
import {
  CourseRouteMap,
  type RouteMapStop,
} from "@/features/map/CourseRouteMap";
import {
  addMinutesToClock,
  diffMinutesBetweenClocks,
  estimateDrivingRoute,
  estimateWalkingRoute,
  formatDistanceKo,
  formatDurationKo,
} from "@/features/map/geo-utils";
import {
  clearDraftPlaces,
  useDraftPlaces,
  writeDraftPlaces,
} from "@/features/places/draft-course-storage";
import { PlaceSpotlightCard } from "@/features/places/PlaceSpotlightCard";
import { searchPlacesApi } from "@/features/places/places-api";
import { ApiError } from "@/shared/api/client";
import { useModalScrollLock } from "@/shared/ui/useModalScrollLock";
import type {
  CourseDetail,
  CourseRecommendationPreview,
  CourseSourceType,
  CourseUpsertRequest,
  DateTheme,
  DateTimeSlot,
  PlaceCategoryGroup,
  PlaceDetail,
} from "@/shared/api/types";
import { AiCourseRecommendModal } from "./AiCourseRecommendModal";
import {
  connectCourseCollabStomp,
  type CollabStompHandle,
} from "./collab-stomp-client";
import { formatDateThemeLabel } from "./course-theme-labels";
import { createCourse, updateCourse } from "./courses-api";
import { PlacePickerModal } from "./PlacePickerModal";

export interface EditableCourseStop {
  uid: string;
  place: PlaceDetail;
  estimatedCost: number;
  stayMinutes: number;
  travelMinutesToNext: number;
  walkingMetersToNext: number;
  transportToNext?: "WALK" | "CAR";
  memo: string;
}

interface CourseBuilderClientViewProps {
  initialCourse?: CourseDetail;
  onSaved?: (saved: CourseDetail) => void;
  onCancelEdit?: () => void;
}

const STAY_PRESETS: { minutes: number; label: string }[] = [
  { minutes: 30, label: "30분" },
  { minutes: 45, label: "45분" },
  { minutes: 60, label: "1시간" },
  { minutes: 75, label: "1시간 15분" },
  { minutes: 90, label: "1시간 30분" },
  { minutes: 120, label: "2시간" },
  { minutes: 150, label: "2시간 30분" },
  { minutes: 180, label: "3시간" },
];

const ALL_THEMES: DateTheme[] = [
  "감성 카페",
  "맛집 투어",
  "전시·문화",
  "액티비티",
  "산책·야외",
  "어디든",
  "행사·축제",
];

const TIME_SLOTS: { code: DateTimeSlot; label: string; defaultClock: string }[] =
  [
    { code: "HALF_DAY", label: "반나절 (3~4시간)", defaultClock: "13:00" },
    { code: "ALL_DAY", label: "종일 코스 (6~8시간)", defaultClock: "11:30" },
    { code: "EVENING", label: "저녁 무드 (2~3시간)", defaultClock: "18:00" },
  ];

const CATEGORY_LABELS: Record<PlaceCategoryGroup, string> = {
  RESTAURANT: "음식점",
  CAFE: "카페",
  EXHIBITION: "전시·문화",
  ACTIVITY: "공방·액티비티",
  PARK: "산책·공원",
  ETC: "스팟",
};

function defaultStayMinutesForCategory(cat: PlaceCategoryGroup): number {
  switch (cat) {
    case "RESTAURANT":
      return 70;
    case "CAFE":
      return 60;
    case "EXHIBITION":
      return 90;
    case "ACTIVITY":
      return 90;
    case "PARK":
      return 50;
    default:
      return 60;
  }
}

function recalculateStopTransfers(
  rawStops: EditableCourseStop[],
): EditableCourseStop[] {
  return rawStops.map((stop, idx) => {
    const isLast = idx === rawStops.length - 1;
    if (isLast) {
      return {
        ...stop,
        travelMinutesToNext: 0,
        walkingMetersToNext: 0,
      };
    }
    const next = rawStops[idx + 1];
    const mode = stop.transportToNext ?? "WALK";

    if (mode === "CAR") {
      const drive = estimateDrivingRoute(
        stop.place.latitude,
        stop.place.longitude,
        next.place.latitude,
        next.place.longitude,
      );
      return {
        ...stop,
        transportToNext: "CAR",
        walkingMetersToNext: drive.drivingMeters,
        travelMinutesToNext: drive.drivingMinutes,
      };
    }

    const walk = estimateWalkingRoute(
      stop.place.latitude,
      stop.place.longitude,
      next.place.latitude,
      next.place.longitude,
    );
    return {
      ...stop,
      transportToNext: "WALK",
      walkingMetersToNext: walk.walkingMeters,
      travelMinutesToNext: walk.walkingMinutes,
    };
  });
}

function buildInitialStops(initialCourse?: CourseDetail): EditableCourseStop[] {
  if (!initialCourse) {
    return [];
  }
  const mapped: EditableCourseStop[] = initialCourse.places.map(
    (item, idx) => ({
      uid: `${item.place.id}-${idx}-${item.visitOrder}`,
      place: item.place,
      estimatedCost: item.estimatedCost,
      stayMinutes: item.stayMinutes,
      travelMinutesToNext: item.travelMinutesToNext,
      walkingMetersToNext: 0,
      memo: item.memo ?? "",
    }),
  );
  return recalculateStopTransfers(mapped);
}

function computeTimelineWithClocks(
  stops: EditableCourseStop[],
  startClock: string,
) {
  const result: (EditableCourseStop & {
    order: number;
    arrivalClock: string;
    departureClock: string;
  })[] = [];
  let elapsed = 0;
  for (let index = 0; index < stops.length; index++) {
    const stop = stops[index];
    const arrivalClock = addMinutesToClock(startClock, elapsed);
    const departureClock = addMinutesToClock(arrivalClock, stop.stayMinutes);
    elapsed += stop.stayMinutes + stop.travelMinutesToNext;
    result.push({
      ...stop,
      order: index + 1,
      arrivalClock,
      departureClock,
    });
  }
  return result;
}

export function CourseBuilderClientView({
  initialCourse,
  onSaved,
  onCancelEdit,
}: CourseBuilderClientViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, accessToken, openLoginModal, authenticatedFetch } = useAuth();
  const isEditMode = Boolean(initialCourse);

  const [title, setTitle] = useState<string>(
    () => initialCourse?.title ?? "성수동 오후 감성 전시 & 로스터리 루트",
  );
  const [description, setDescription] = useState<string>(
    () =>
      initialCourse?.description ??
      "식사부터 전시, 디저트까지 도보로 여유롭게 이어지는 데이트 코스",
  );
  const [selectedThemes, setSelectedThemes] = useState<DateTheme[]>(() =>
    initialCourse && initialCourse.themeTags.length > 0
      ? initialCourse.themeTags
      : ["감성 카페", "맛집 투어"],
  );
  const [timeSlot, setTimeSlot] = useState<DateTimeSlot>(
    () => initialCourse?.timeSlot ?? "HALF_DAY",
  );
  const [planDate, setPlanDate] = useState<string>(
    () => initialCourse?.datePlanDate ?? "",
  );
  const [sourceType, setSourceType] = useState<CourseSourceType>(
    () => initialCourse?.sourceType ?? "CUSTOM",
  );
  const [startClock, setStartClock] = useState<string>("13:00");
  const [shareWithCouple, setShareWithCouple] = useState<boolean>(() =>
    Boolean(initialCourse?.coupleId),
  );

  const draftPlaces = useDraftPlaces();
  const [stops, setStops] = useState<EditableCourseStop[]>(() =>
    buildInitialStops(initialCourse),
  );
  const [syncedDraftSig, setSyncedDraftSig] = useState<string>("");
  const [hasSavedNewCourse, setHasSavedNewCourse] = useState<boolean>(false);

  const draftSignature = isEditMode
    ? ""
    : draftPlaces.map((p) => p.id).join(",");

  if (!isEditMode && !hasSavedNewCourse && draftSignature !== syncedDraftSig) {
    setSyncedDraftSig(draftSignature);
    setStops((prev) => {
      const prevById = new Map(prev.map((s) => [s.place.id, s]));
      const next = draftPlaces.map((place, idx) => {
        const existing = prevById.get(place.id);
        if (existing) {
          return existing;
        }
        return {
          uid: `${place.id}-${idx}`,
          place,
          estimatedCost:
            place.avgPricePerPerson !== null ? place.avgPricePerPerson * 2 : 0,
          stayMinutes: defaultStayMinutesForCategory(place.categoryGroup),
          travelMinutesToNext: 0,
          walkingMetersToNext: 0,
          memo: "",
        };
      });
      return recalculateStopTransfers(next);
    });
  }
  const [focusedOrder, setFocusedOrder] = useState<number | null>(null);
  const [spotlightPlace, setSpotlightPlace] = useState<PlaceDetail | null>(null);
  useModalScrollLock(Boolean(spotlightPlace));
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState<boolean>(
    () => !isEditMode && searchParams.get("ai") === "1",
  );
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<"timeline" | "map">("timeline");

  const isCollabEnabled = Boolean(
    isEditMode && initialCourse?.isCollabOpen && accessToken,
  );
  const [collabStatus, setCollabStatus] = useState<
    "connecting" | "connected" | "disconnected"
  >("disconnected");
  const [collabNotice, setCollabNotice] = useState<string | null>(null);
  const collabHandleRef = useRef<CollabStompHandle | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const skipInitialBroadcastRef = useRef(true);

  useEffect(() => {
    if (!isCollabEnabled || !initialCourse || !accessToken) {
      return;
    }

    skipInitialBroadcastRef.current = true;
    const handle = connectCourseCollabStomp(initialCourse.id, accessToken, {
      onConnectStateChange: (state) => {
        setCollabStatus(state);
      },
      onBroadcast: (event) => {
        if (
          event.clientSessionId &&
          event.clientSessionId === handle.sessionId
        ) {
          return;
        }
        if (event.action === "PRESENCE_JOIN") {
          setCollabNotice(`${event.editorNickname}님이 함께 보고 있어요`);
          return;
        }
        if (event.action === "SYNC_COURSE" && event.course) {
          isApplyingRemoteRef.current = true;
          setTitle(event.course.title);
          setDescription(event.course.description ?? "");
          if (event.course.themeTags.length > 0) {
            setSelectedThemes(event.course.themeTags);
          }
          if (event.course.timeSlot) {
            setTimeSlot(event.course.timeSlot);
          }
          setPlanDate(event.course.datePlanDate ?? "");
          setSourceType(event.course.sourceType);
          setShareWithCouple(Boolean(event.course.coupleId));
          setStops(buildInitialStops(event.course));
          setCollabNotice(
            `${event.editorNickname}님이 방금 수정했어요`,
          );
        }
      },
    });
    collabHandleRef.current = handle;

    return () => {
      handle.disconnect();
      collabHandleRef.current = null;
    };
  }, [isCollabEnabled, initialCourse, accessToken]);

  useEffect(() => {
    if (!isCollabEnabled || collabStatus !== "connected") {
      return;
    }
    if (skipInitialBroadcastRef.current) {
      skipInitialBroadcastRef.current = false;
      isApplyingRemoteRef.current = false;
      return;
    }
    if (isApplyingRemoteRef.current) {
      isApplyingRemoteRef.current = false;
      return;
    }
    if (!title.trim() || stops.length === 0) {
      return;
    }

    const timer = setTimeout(() => {
      collabHandleRef.current?.sendEdit({
        title: title.trim(),
        description: description.trim() || null,
        themeTags: selectedThemes,
        timeSlot,
        datePlanDate: planDate || null,
        sourceType,
        shareWithCouple,
        places: stops.map((stop, idx) => ({
          placeId: stop.place.id,
          visitOrder: idx + 1,
          estimatedCost: Math.max(0, Math.round(stop.estimatedCost)),
          stayMinutes: Math.max(0, Math.round(stop.stayMinutes)),
          travelMinutesToNext:
            idx === stops.length - 1
              ? 0
              : Math.max(0, Math.round(stop.travelMinutesToNext)),
          memo: stop.memo.trim() || null,
        })),
      });
    }, 450);

    return () => clearTimeout(timer);
  }, [
    isCollabEnabled,
    collabStatus,
    title,
    description,
    selectedThemes,
    timeSlot,
    planDate,
    sourceType,
    shareWithCouple,
    stops,
  ]);

  function syncStops(updater: (prev: EditableCourseStop[]) => EditableCourseStop[]) {
    const updated = recalculateStopTransfers(updater(stops));
    setStops(updated);
    if (!isEditMode) {
      const nextPlaces = updated.map((s) => s.place);
      setSyncedDraftSig(nextPlaces.map((p) => p.id).join(","));
      writeDraftPlaces(nextPlaces);
    }
  }

  function handleToggleTheme(theme: DateTheme) {
    setSelectedThemes((prev) => {
      if (prev.includes(theme)) {
        return prev.length > 1 ? prev.filter((t) => t !== theme) : prev;
      }
      return [...prev, theme];
    });
  }

  function handleAddPlace(place: PlaceDetail) {
    syncStops((prev) => [
      ...prev,
      {
        uid: `${place.id}-${Date.now()}-${prev.length}`,
        place,
        estimatedCost:
          place.avgPricePerPerson !== null
            ? place.avgPricePerPerson * 2
            : 0,
        stayMinutes: defaultStayMinutesForCategory(place.categoryGroup),
        travelMinutesToNext: 0,
        walkingMetersToNext: 0,
        memo: "",
      },
    ]);
    setErrorMessage(null);
  }

  function handleMoveStop(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= stops.length) return;
    syncStops((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setFocusedOrder(target + 1);
  }

  function handleRemoveStop(uid: string) {
    syncStops((prev) => prev.filter((s) => s.uid !== uid));
  }

  function handleUpdateStopField(
    uid: string,
    patch: Partial<
      Pick<
        EditableCourseStop,
        "estimatedCost" | "stayMinutes" | "memo" | "transportToNext"
      >
    >,
  ) {
    setStops((prev) =>
      recalculateStopTransfers(
        prev.map((s) => (s.uid === uid ? { ...s, ...patch } : s)),
      ),
    );
  }

  function handleUpdateStopArrivalClock(index: number, newClock: string) {
    if (!newClock) return;
    if (index === 0) {
      setStartClock(newClock);
      return;
    }
    const prevStop = stops[index - 1];
    const prevTimeline = timelineWithClocks[index - 1];
    if (!prevStop || !prevTimeline) return;

    const diff = diffMinutesBetweenClocks(prevTimeline.arrivalClock, newClock);
    const requiredStay = diff - prevStop.travelMinutesToNext;

    if (requiredStay < 15) {
      setErrorMessage(
        `도착 시각(${newClock})은 이전 장소 도착(${prevTimeline.arrivalClock}) 및 도보 이동(약 ${prevStop.travelMinutesToNext}분)보다 최소 15분 이상 이후여야 합니다.`,
      );
      return;
    }

    setErrorMessage(null);
    setStops((prev) =>
      recalculateStopTransfers(
        prev.map((s, idx) =>
          idx === index - 1 ? { ...s, stayMinutes: requiredStay } : s,
        ),
      ),
    );
  }

  async function handleLoadStarterCourse() {
    setIsLoadingSample(true);
    setErrorMessage(null);
    try {
      const res = await searchPlacesApi({
        keyword: "성수역",
        radiusMeters: 2000,
        page: 0,
        size: 6,
      });
      const starter = res.items.slice(0, 3);
      if (starter.length > 0) {
        syncStops(() =>
          starter.map((place, idx) => ({
            uid: `${place.id}-starter-${idx}`,
            place,
            estimatedCost:
              place.avgPricePerPerson !== null
                ? place.avgPricePerPerson * 2
                : 0,
            stayMinutes: defaultStayMinutesForCategory(place.categoryGroup),
            travelMinutesToNext: 0,
            walkingMetersToNext: 0,
            isManualTravelTime: false,
            memo: "",
          })),
        );
      }
    } catch {
      setErrorMessage(
        "기본 추천 장소를 불러오지 못했습니다. 백엔드 서버 실행 상태를 확인해주세요.",
      );
    } finally {
      setIsLoadingSample(false);
    }
  }

  function handleApplyAiRecommendation(
    preview: CourseRecommendationPreview,
    meta: {
      themes: DateTheme[];
      timeSlot: DateTimeSlot;
      datePlanDate?: string | null;
    },
  ) {
    setTitle(preview.suggestedTitle);
    setDescription(preview.aiReason);
    if (meta.themes.length > 0) {
      setSelectedThemes(meta.themes);
    }
    setTimeSlot(meta.timeSlot);
    if (meta.datePlanDate) {
      setPlanDate(meta.datePlanDate);
    }
    const matchingSlot = TIME_SLOTS.find((s) => s.code === meta.timeSlot);
    if (matchingSlot) {
      setStartClock(matchingSlot.defaultClock);
    }
    setSourceType("AI_RECOMMENDED");

    const aiStops: EditableCourseStop[] = preview.places.map((item, idx) => ({
      uid: `ai-${item.place.id}-${Date.now()}-${idx}`,
      place: item.place,
      estimatedCost: item.estimatedCost,
      stayMinutes: item.stayMinutes,
      travelMinutesToNext: item.travelMinutesToNext,
      walkingMetersToNext: 0,
      memo: item.memo ?? "",
    }));

    const calculated = recalculateStopTransfers(aiStops);
    setStops(calculated);
    if (!isEditMode) {
      const nextPlaces = calculated.map((s) => s.place);
      setSyncedDraftSig(nextPlaces.map((p) => p.id).join(","));
      writeDraftPlaces(nextPlaces);
    }
    setFocusedOrder(1);
    setErrorMessage(null);
    setIsAiModalOpen(false);
  }

  async function handleSaveAiDirectly(
    preview: CourseRecommendationPreview,
    meta: {
      themes: DateTheme[];
      timeSlot: DateTimeSlot;
      datePlanDate?: string | null;
    },
  ) {
    const payload: CourseUpsertRequest = {
      title: preview.suggestedTitle.trim() || "AI 맞춤 추천 데이트 코스",
      description: preview.aiReason.trim() || null,
      themeTags: meta.themes.length > 0 ? meta.themes : selectedThemes,
      timeSlot: meta.timeSlot,
      datePlanDate: meta.datePlanDate || null,
      sourceType: "AI_RECOMMENDED",
      shareWithCouple,
      places: preview.places.map((item, idx) => ({
        placeId: item.place.id,
        visitOrder: idx + 1,
        estimatedCost: Math.max(0, Math.round(item.estimatedCost)),
        stayMinutes: Math.max(0, Math.round(item.stayMinutes)),
        travelMinutesToNext:
          idx === preview.places.length - 1
            ? 0
            : Math.max(0, Math.round(item.travelMinutesToNext)),
        memo: item.memo?.trim() || null,
      })),
    };

    const saved = await createCourse(authenticatedFetch, payload);
    setHasSavedNewCourse(true);
    clearDraftPlaces();
    setIsAiModalOpen(false);
    router.push(`/courses/${saved.id}`);
  }

  async function handleSaveCourse() {
    if (!title.trim()) {
      setErrorMessage("코스 제목을 입력해주세요.");
      return;
    }
    if (stops.length === 0) {
      setErrorMessage("최소 1곳 이상의 경유지를 추가해주세요.");
      return;
    }
    if (!user) {
      setErrorMessage(
        "코스를 저장하려면 먼저 로그인해주세요. 작성한 동선은 그대로 유지됩니다!",
      );
      openLoginModal();
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    const payload: CourseUpsertRequest = {
      title: title.trim(),
      description: description.trim() || null,
      themeTags: selectedThemes,
      timeSlot,
      datePlanDate: planDate || null,
      sourceType,
      shareWithCouple,
      places: stops.map((stop, idx) => ({
        placeId: stop.place.id,
        visitOrder: idx + 1,
        estimatedCost: Math.max(0, Math.round(stop.estimatedCost)),
        stayMinutes: Math.max(0, Math.round(stop.stayMinutes)),
        travelMinutesToNext:
          idx === stops.length - 1
            ? 0
            : Math.max(0, Math.round(stop.travelMinutesToNext)),
        memo: stop.memo.trim() || null,
      })),
    };

    try {
      const saved =
        isEditMode && initialCourse
          ? await updateCourse(authenticatedFetch, initialCourse.id, payload)
          : await createCourse(authenticatedFetch, payload);

      if (!isEditMode) {
        setHasSavedNewCourse(true);
        clearDraftPlaces();
      }
      if (onSaved) {
        onSaved(saved);
      } else {
        router.push(`/courses/${saved.id}`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("코스 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
      }
    } finally {
      setIsSaving(false);
    }
  }

  // Computed Timeline Arrival Clocks & Totals
  const timelineWithClocks = computeTimelineWithClocks(stops, startClock);

  const summary = useMemo(() => {
    const totalCost = stops.reduce((acc, s) => acc + s.estimatedCost, 0);
    const totalStayMinutes = stops.reduce((acc, s) => acc + s.stayMinutes, 0);
    const totalTravelMinutes = stops.reduce(
      (acc, s) => acc + s.travelMinutesToNext,
      0,
    );
    const totalWalkingMeters = stops.reduce(
      (acc, s) => acc + s.walkingMetersToNext,
      0,
    );
    const totalDurationMinutes = totalStayMinutes + totalTravelMinutes;

    const diningMins = stops
      .filter((s) => s.place.categoryGroup === "RESTAURANT")
      .reduce((a, b) => a + b.stayMinutes, 0);
    const cafeMins = stops
      .filter((s) => s.place.categoryGroup === "CAFE")
      .reduce((a, b) => a + b.stayMinutes, 0);
    const cultureMins = stops
      .filter(
        (s) =>
          s.place.categoryGroup !== "RESTAURANT" &&
          s.place.categoryGroup !== "CAFE",
      )
      .reduce((a, b) => a + b.stayMinutes, 0);

    const denom = Math.max(1, totalDurationMinutes);
    return {
      totalCost,
      perPersonCost: Math.round(totalCost / 2),
      totalStayMinutes,
      totalTravelMinutes,
      totalDurationMinutes,
      totalWalkingMeters,
      diningPct: Math.round((diningMins / denom) * 100),
      cafePct: Math.round((cafeMins / denom) * 100),
      culturePct: Math.round((cultureMins / denom) * 100),
      travelPct: Math.round((totalTravelMinutes / denom) * 100),
    };
  }, [stops]);

  const mapStops = useMemo<RouteMapStop[]>(
    () =>
      timelineWithClocks.map((item) => ({
        id: item.place.id,
        order: item.order,
        name: item.place.name,
        address: item.place.address,
        categoryLabel: CATEGORY_LABELS[item.place.categoryGroup],
        latitude: item.place.latitude,
        longitude: item.place.longitude,
        stayMinutes: item.stayMinutes,
        estimatedCost: item.estimatedCost,
        memo: item.memo || null,
        placeUrl: item.place.placeUrl,
        isDraft: true,
      })),
    [timelineWithClocks],
  );

  const existingPlaceIds = useMemo(
    () => new Set(stops.map((s) => s.place.id)),
    [stops],
  );

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <header className="rounded-3xl border border-line bg-surface p-6 shadow-[0_8px_30px_rgba(24,24,27,0.03)] sm:p-7">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-primary-soft px-3 py-0.5 text-[11px] font-extrabold text-primary">
                {isEditMode ? "EDIT ITINERARY" : "ITINERARY STUDIO"}
              </span>
              {isCollabEnabled && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    collabStatus === "connected"
                      ? "border-primary/20 bg-primary-soft text-primary"
                      : "border-line bg-surface-subtle text-muted"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      collabStatus === "connected"
                        ? "bg-primary"
                        : "bg-amber-400 animate-pulse"
                    }`}
                  />
                  <span>
                    {collabStatus === "connected" ? "함께 편집 중" : "연결 중..."}
                  </span>
                </span>
              )}
              <span className="text-xs font-semibold text-muted">
                {collabNotice ??
                  "경유지 순서를 바꾸면 도보 거리·소요 시간·예산이 실시간 재계산됩니다"}
              </span>
            </div>

            <input
              type="text"
              value={title}
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="데이트 코스 제목을 입력하세요 (예: 성수동 오후 전시 & 로스터리 루트)"
              className="w-full border-b border-transparent bg-transparent pb-1 text-xl font-black tracking-tight text-foreground outline-none transition-colors focus:border-primary sm:text-2xl"
            />

            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="코스에 대한 한 줄 메모나 분위기를 적어보세요 (선택)"
              className="w-full bg-transparent text-xs font-medium text-muted outline-none focus:text-foreground sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isEditMode && (
              <button
                type="button"
                onClick={() => setIsAiModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-dark px-4 py-2 text-xs font-extrabold text-white shadow-xs transition-opacity hover:opacity-90"
              >
                <Compass className="h-3.5 w-3.5 text-amber-300" />
                <span>AI 추천 코스 받기</span>
              </button>
            )}

            {user?.coupleId && (
              <button
                type="button"
                onClick={() => setShareWithCouple((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-extrabold transition-colors ${
                  shareWithCouple
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-background text-muted hover:text-foreground"
                }`}
              >
                <HeartHandshake className="h-3.5 w-3.5" />
                <span>
                  {shareWithCouple ? "커플 공유 ON" : "나만 보기"}
                </span>
              </button>
            )}

            {onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-background px-4 py-2.5 text-xs font-bold text-foreground hover:bg-surface-subtle"
              >
                <X className="h-3.5 w-3.5" />
                <span>취소</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveCourse()}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{isEditMode ? "수정 내용 저장" : "코스 저장하기"}</span>
            </button>
          </div>
        </div>

        {/* Course Configuration Controls (3 Clean, Dedicated Horizontal Sections) */}
        <div className="mt-6 space-y-4 border-t border-line/80 pt-4">
          {/* Row 1: Course Theme Tags */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-foreground sm:w-28">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span>데이트 테마</span>
              <span className="text-[10px] text-muted font-normal sm:hidden">(복수 선택)</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              {ALL_THEMES.map((theme) => {
                const active = selectedThemes.includes(theme);
                return (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => handleToggleTheme(theme)}
                    className={`inline-flex items-center rounded-full border border-solid px-3 py-1 text-xs font-bold transition-all ${
                      active
                        ? "border-primary bg-primary text-white shadow-2xs"
                        : "border-line bg-surface-subtle text-muted hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    <span>#{formatDateThemeLabel(theme)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Course Time Slot (Duration) */}
          <div className="flex flex-col gap-2 border-t border-line/60 pt-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-foreground sm:w-28">
              <Clock className="h-3.5 w-3.5 text-primary" />
              <span>코스 시간대</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:gap-2 flex-1">
              {TIME_SLOTS.map((slot) => {
                const active = timeSlot === slot.code;
                return (
                  <button
                    key={slot.code}
                    type="button"
                    onClick={() => {
                      setTimeSlot(slot.code);
                      setStartClock(slot.defaultClock);
                    }}
                    className={`rounded-full py-1.5 px-3 text-center text-xs font-bold transition-all sm:py-1 ${
                      active
                        ? "bg-primary text-white shadow-2xs"
                        : "border border-line bg-surface-subtle text-muted hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 3: Target Date (Date Planning) */}
          {(() => {
            const todayIso = getTodaySeoulIso();
            const weekendIso = getThisWeekendSaturdayIso();
            const isTodaySelected = planDate === todayIso;
            const isWeekendSelected = planDate === weekendIso;
            return (
              <div className="flex flex-col gap-2 border-t border-line/60 pt-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-foreground sm:w-28">
                  <Calendar className="h-3.5 w-3.5 text-primary" />
                  <span>데이트 예정일</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <DatePickerField
                    value={planDate}
                    onChange={setPlanDate}
                    placeholder="연도. 월. 일 선택"
                    className="w-48 sm:w-52"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPlanDate((prev) =>
                        prev === todayIso ? "" : todayIso,
                      )
                    }
                    className={`rounded-full border border-solid px-3 py-1 text-xs font-bold transition-colors ${
                      isTodaySelected
                        ? "border-primary bg-primary text-white"
                        : "border-line bg-surface-subtle text-muted hover:border-foreground/30 hover:text-foreground"
                    }`}
                  >
                    오늘
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPlanDate((prev) =>
                        prev === weekendIso ? "" : weekendIso,
                      )
                    }
                    className={`rounded-full border border-solid px-3 py-1 text-xs font-bold transition-colors ${
                      isWeekendSelected
                        ? "border-primary bg-primary text-white"
                        : "border-line bg-surface-subtle text-muted hover:border-foreground/30 hover:text-foreground"
                    }`}
                  >
                    이번 주말
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-2xl border border-red-200 bg-red-50/80 px-4 py-3 text-xs font-bold text-red-600">
            {errorMessage}
          </div>
        )}
      </header>

      {/* Mobile View Switcher (< lg) */}
      <div className="flex rounded-2xl border border-line bg-surface-subtle p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("timeline")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-all ${
            mobileTab === "timeline"
              ? "bg-surface text-foreground shadow-2xs border border-line/60"
              : "text-muted hover:text-foreground"
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>경유지 편집 ({stops.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("map")}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition-all ${
            mobileTab === "map"
              ? "bg-surface text-foreground shadow-2xs border border-line/60"
              : "text-muted hover:text-foreground"
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" />
          <span>동선 지도 & 예산 리포트</span>
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Connected Vertical Itinerary Rail */}
        <section
          className={`space-y-4 lg:col-span-7 ${
            mobileTab === "map" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="rounded-3xl border border-line bg-surface p-5 sm:p-7">
            {timelineWithClocks.length === 0 ? (
              <div className="py-12 text-center">
                <Compass className="mx-auto h-8 w-8 text-primary" />
                <h2 className="mt-3 text-base font-black text-foreground">
                  아직 코스에 담긴 장소가 없어요
                </h2>
                <p className="mt-1 text-xs text-muted">
                  직접 장소를 검색해 경유지를 추가하거나, 성수동 인기 3코스 예시를 불러와 시작해보세요!
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAiModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-surface-dark px-4 py-2 text-xs font-extrabold text-white hover:opacity-90"
                  >
                    <Compass className="h-4 w-4 text-amber-300" />
                    <span>AI 추천 코스 받기</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-white hover:bg-primary-hover shadow-2xs"
                  >
                    <Plus className="h-4 w-4" />
                    <span>경유지 추가하기</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLoadingSample}
                    onClick={() => void handleLoadStarterCourse()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-xs font-bold text-foreground hover:bg-surface-subtle"
                  >
                    {isLoadingSample && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    )}
                    <span>성수동 기본 3코스 불러오기</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {timelineWithClocks.map((step, idx) => {
                  const isLast = idx === timelineWithClocks.length - 1;
                  const isFocused = focusedOrder === step.order;

                  return (
                    <div key={step.uid}>
                      <div className="flex gap-3.5 sm:gap-4">
                        {/* Left Order & Connector Line */}
                        <div className="flex flex-col items-center">
                          <button
                            type="button"
                            onClick={() => setFocusedOrder(step.order)}
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                              isFocused
                                ? "bg-primary text-white"
                                : "border border-line bg-surface text-muted hover:border-primary/50 hover:text-foreground"
                            }`}
                          >
                            {step.order}
                          </button>
                          {!isLast && (
                            <div className="my-1.5 w-0.5 flex-1 bg-gradient-to-b from-primary/60 to-line" />
                          )}
                        </div>

                        {/* Editable Stop Card */}
                        <div
                          onClick={() => setFocusedOrder(step.order)}
                          className={`mb-3 flex-1 rounded-xl border p-4 transition-all sm:p-5 ${
                            isFocused
                              ? "border-primary/80 bg-surface shadow-xs"
                              : "border-line bg-background hover:border-primary/35"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                                <Clock className="h-3 w-3" />
                                <span>
                                  {step.arrivalClock} ~ {step.departureClock}
                                </span>
                                <span className="font-normal opacity-85">
                                  ({formatDurationKo(step.stayMinutes)})
                                </span>
                              </span>
                              <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-bold text-muted">
                                {CATEGORY_LABELS[step.place.categoryGroup]}
                              </span>
                            </div>

                            {/* Reorder & Remove Actions */}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMoveStop(idx, -1);
                                }}
                                aria-label="위로 이동"
                                className="rounded-lg border border-line bg-surface p-1.5 text-muted hover:text-foreground disabled:opacity-35"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isLast}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleMoveStop(idx, 1);
                                }}
                                aria-label="아래로 이동"
                                className="rounded-lg border border-line bg-surface p-1.5 text-muted hover:text-foreground disabled:opacity-35"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveStop(step.uid);
                                }}
                                aria-label="경유지 삭제"
                                className="rounded-lg border border-line bg-surface p-1.5 text-muted hover:border-red-300 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSpotlightPlace(step.place);
                            }}
                            title="장소 상세 정보 보기"
                            className="mt-2 block cursor-pointer text-left text-base font-extrabold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                          >
                            {step.place.name}
                          </button>
                          <p className="text-xs text-muted">
                            {step.place.address}
                          </p>

                          {/* Time & Stay Duration Controls */}
                          <div className="mt-3.5 space-y-3 rounded-xl border border-line/70 bg-surface/60 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                                <Clock className="h-3.5 w-3.5 text-primary" />
                                <span>
                                  {idx === 0
                                    ? "코스 시작 시각"
                                    : "도착 예정 시각"}
                                </span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="time"
                                  value={step.arrivalClock}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) =>
                                    handleUpdateStopArrivalClock(
                                      idx,
                                      e.target.value,
                                    )
                                  }
                                  className="rounded-lg border border-line bg-background px-2.5 py-1 font-mono text-xs font-extrabold text-foreground shadow-xs outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                                />
                                <span className="text-[11px] text-muted">
                                  출발:{" "}
                                  <strong className="font-mono text-foreground">
                                    {step.departureClock}
                                  </strong>
                                </span>
                              </div>
                            </div>

                            {/* Stay Duration Picker */}
                            <div className="space-y-2 border-t border-line/50 pt-2.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold text-muted">
                                  체류 시간
                                </span>
                                <span className="text-xs font-extrabold text-primary">
                                  {formatDurationKo(step.stayMinutes)}{" "}
                                  <span className="text-[11px] font-normal text-muted">
                                    ({step.stayMinutes}분)
                                  </span>
                                </span>
                              </div>

                              {/* Preset Chips */}
                              <div
                                className="flex flex-wrap gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {STAY_PRESETS.map((preset) => {
                                  const isSelected =
                                    step.stayMinutes === preset.minutes;
                                  return (
                                    <button
                                      key={preset.minutes}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateStopField(step.uid, {
                                          stayMinutes: preset.minutes,
                                        })
                                      }
                                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                        isSelected
                                          ? "bg-primary text-white shadow-xs"
                                          : "border border-line bg-background text-muted hover:border-primary/40 hover:text-foreground"
                                      }`}
                                    >
                                      {preset.label}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Direct Custom Minute Input */}
                              <div
                                className="flex items-center justify-between rounded-xl border border-line/80 bg-background px-3 py-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="text-[11px] font-semibold text-muted">
                                  그 외 체류 시간 직접 입력
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={5}
                                    max={720}
                                    step={5}
                                    value={step.stayMinutes}
                                    onChange={(e) => {
                                      const val = Math.max(
                                        5,
                                        Math.min(720, Number(e.target.value) || 0),
                                      );
                                      handleUpdateStopField(step.uid, {
                                        stayMinutes: val,
                                      });
                                    }}
                                    className="w-16 rounded-md border border-line bg-surface px-2 py-0.5 text-right font-mono text-xs font-black text-foreground outline-none focus:border-primary"
                                  />
                                  <span className="text-xs font-bold text-muted">
                                    분 머뭄
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* 2-Person Cost & Memo Controls */}
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                            <label className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2">
                              <span className="text-[11px] font-semibold text-muted">
                                {step.place.avgPricePerPerson === null &&
                                step.estimatedCost === 0
                                  ? "2인 비용 (미확인·직접 입력)"
                                  : "2인 예상 비용"}
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  step={5000}
                                  value={step.estimatedCost}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) =>
                                    handleUpdateStopField(step.uid, {
                                      estimatedCost: Math.max(
                                        0,
                                        Number(e.target.value) || 0,
                                      ),
                                    })
                                  }
                                  className="w-20 bg-transparent text-right text-xs font-extrabold text-foreground outline-none"
                                />
                                <span className="text-xs font-bold text-muted">
                                  원
                                </span>
                              </div>
                            </label>

                            <input
                              type="text"
                              maxLength={255}
                              value={step.memo}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                handleUpdateStopField(step.uid, {
                                  memo: e.target.value,
                                })
                              }
                              placeholder="방문 팁·메모 (창가석 선점 등)"
                              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted/70 focus:border-primary"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Transfer Connector (Walk vs Car Toggle) */}
                      {!isLast && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mb-3 ml-10 inline-flex flex-wrap items-center gap-2.5 rounded-2xl border border-line/70 bg-surface px-3 py-1.5 text-[11px] font-semibold text-muted shadow-2xs"
                        >
                          {/* Segmented Mode Toggle */}
                          <div className="inline-flex items-center rounded-lg border border-line bg-background p-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateStopField(step.uid, {
                                  transportToNext: "WALK",
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold transition-colors ${
                                (step.transportToNext ?? "WALK") === "WALK"
                                  ? "bg-primary text-white shadow-2xs"
                                  : "text-muted hover:text-foreground"
                              }`}
                            >
                              <Footprints className="h-3 w-3" />
                              <span>도보</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateStopField(step.uid, {
                                  transportToNext: "CAR",
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold transition-colors ${
                                step.transportToNext === "CAR"
                                  ? "bg-surface-dark text-white shadow-2xs"
                                  : "text-muted hover:text-foreground"
                              }`}
                            >
                              <Car className="h-3 w-3" />
                              <span>차량</span>
                            </button>
                          </div>

                          <span>
                            다음 장소까지{" "}
                            {step.transportToNext === "CAR" ? "차량" : "도보"} 약{" "}
                            <strong className="text-foreground">
                              {step.travelMinutesToNext}분
                            </strong>{" "}
                            ({formatDistanceKo(step.walkingMetersToNext)})
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-primary/45 bg-primary-soft/35 py-3.5 text-xs font-extrabold text-primary transition-colors hover:bg-primary-soft/75"
            >
              <Plus className="h-4 w-4" />
              <span>다음 경유지 검색 · 추가하기</span>
            </button>
          </div>
        </section>

        {/* Right: [F-05] Interactive Route Map + Receipt Budget/Duration Summary */}
        <aside
          className={`space-y-4 lg:col-span-5 ${
            mobileTab === "timeline" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="space-y-4 lg:sticky lg:top-24">
            <CourseRouteMap
              stops={mapStops}
              connectRoute={true}
              activeOrder={focusedOrder}
              onSelectStop={(stop) => setFocusedOrder(stop.order)}
              onOpenStopDetail={(stop) => {
                const matched = stops.find((s) => s.place.id === stop.id);
                if (matched) {
                  setSpotlightPlace(matched.place);
                }
              }}
              onAddPlaceToCourse={(stop) => {
                const target: PlaceDetail = {
                  id: stop.id,
                  externalProvider: "TOUR_API",
                  externalPlaceId: `tour_${stop.id}`,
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
                  hashtags: ["#전국축제", "#데이트"],
                  avgPricePerPerson: 0,
                  isIndoor: false,
                  phone: null,
                  thumbnailUrl: null,
                  recommendedMenus: [],
                  aiSummary: `${stop.name} (${stop.categoryLabel})`,
                };
                handleAddPlace(target);
              }}
              headerTitle={`코스 동선 프리뷰 (${stops.length}곳)`}
              heightClassName="h-72 lg:h-80"
            />

            {/* Receipt-Style Budget & Time Summary Card */}
            <div className="rounded-3xl bg-surface-dark p-6 text-white shadow-md">
              <p className="text-[11px] font-bold tracking-widest text-amber-300">
                ESTIMATED SUMMARY
              </p>
              <h2 className="mt-1 text-lg font-extrabold">
                예상 예산 & 소요 시간 리포트
              </h2>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-xs text-white/70">
                    <Wallet className="h-3.5 w-3.5 text-primary" />
                    <span>2인 총 예상 비용</span>
                  </div>
                  <p className="mt-1.5 text-xl font-black">
                    {summary.totalCost.toLocaleString()}원
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/60">
                    1인당 약 {summary.perPersonCost.toLocaleString()}원
                  </p>
                </div>

                <div className="rounded-2xl bg-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-xs text-white/70">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    <span>총 데이트 시간</span>
                  </div>
                  <p className="mt-1.5 text-xl font-black">
                    {formatDurationKo(summary.totalDurationMinutes)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/60">
                    체류 {summary.totalStayMinutes}분 + 이동{" "}
                    {summary.totalTravelMinutes}분
                  </p>
                </div>
              </div>

              {/* Duration Breakdown Bar */}
              {stops.length > 0 && (
                <div className="mt-5 space-y-2">
                  <div className="flex flex-wrap justify-between gap-2 text-[11px] text-white/75">
                    <span>식사 {summary.diningPct}%</span>
                    <span>문화·산책 {summary.culturePct}%</span>
                    <span>카페 {summary.cafePct}%</span>
                    <span>이동 {summary.travelPct}%</span>
                  </div>
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-white/15">
                    <div
                      style={{ width: `${summary.diningPct}%` }}
                      className="bg-primary transition-all"
                    />
                    <div
                      style={{ width: `${summary.culturePct}%` }}
                      className="bg-amber-400 transition-all"
                    />
                    <div
                      style={{ width: `${summary.cafePct}%` }}
                      className="bg-emerald-400 transition-all"
                    />
                    <div
                      style={{ width: `${summary.travelPct}%` }}
                      className="bg-white/55 transition-all"
                    />
                  </div>
                  <p className="pt-1 text-[11px] text-white/65">
                    총 예상 도보 이동 거리:{" "}
                    <strong className="text-white">
                      {formatDistanceKo(summary.totalWalkingMeters)}
                    </strong>
                  </p>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      {isPickerOpen && (
        <PlacePickerModal
          existingPlaceIds={existingPlaceIds}
          initialKeyword={
            stops[0]?.place.address.split(" ")[1] ?? "성수역"
          }
          onAddPlace={(place) => {
            handleAddPlace(place);
            setIsPickerOpen(false);
          }}
          onClose={() => setIsPickerOpen(false)}
        />
      )}

      {isAiModalOpen && (
        <AiCourseRecommendModal
          onApplyToBuilder={handleApplyAiRecommendation}
          onSaveDirectly={handleSaveAiDirectly}
          onClose={() => setIsAiModalOpen(false)}
        />
      )}

      {spotlightPlace && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs animate-in fade-in duration-150 sm:p-5"
          onClick={() => setSpotlightPlace(null)}
        >
          <div
            className="relative max-h-[92vh] w-full max-w-lg overflow-hidden rounded-lg border border-line bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="max-h-[92vh] overflow-y-auto overscroll-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              <PlaceSpotlightCard
                place={spotlightPlace}
                isSelectedInDraft={existingPlaceIds.has(spotlightPlace.id)}
                onToggleDraft={(place) => {
                  const target = stops.find((s) => s.place.id === place.id);
                  if (target) {
                    handleRemoveStop(target.uid);
                    setSpotlightPlace(null);
                  } else {
                    handleAddPlace(place);
                  }
                }}
                onClose={() => setSpotlightPlace(null)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
