"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookmarkPlus,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Footprints,
  Loader2,
  Pencil,
  Share2,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { buildPlaceDetailFromMapStop } from "@/features/places/place-map-adapter";
import { PlaceSpotlightModal } from "@/features/places/PlaceSpotlightModal";
import {
  useDraftPlaces,
  writeDraftPlaces,
} from "@/features/places/draft-course-storage";
import {
  CourseRouteMap,
  type RouteMapStop,
} from "@/features/map/CourseRouteMap";
import {
  addMinutesToClock,
  estimateWalkingRoute,
  formatDistanceKo,
  formatDurationKo,
} from "@/features/map/geo-utils";
import { ApiError } from "@/shared/api/client";
import type {
  CourseDetail,
  DateTimeSlot,
  PlaceCategoryGroup,
  PlaceDetail,
} from "@/shared/api/types";
import { CourseBuilderClientView } from "./CourseBuilderClientView";
import { connectCourseCollabStomp } from "./collab-stomp-client";
import { formatDateThemeLabel } from "./course-theme-labels";
import {
  openCourseKakaoWalkNavigation,
  shareCoursePass,
} from "./course-actions";
import {
  createCourse,
  deleteCourse,
  fetchCourseDetail,
  fetchSharedCourseApi,
  updateCourseCollaboration,
} from "./courses-api";
import { TimelineStopRow } from "./TimelineStopRow";

interface CourseDetailClientViewProps {
  courseId?: number;
  shareToken?: string;
}

const CATEGORY_LABELS: Record<PlaceCategoryGroup, string> = {
  RESTAURANT: "음식점",
  CAFE: "카페",
  EXHIBITION: "전시·문화",
  ACTIVITY: "공방·액티비티",
  PARK: "산책·공원",
  ETC: "스팟",
};

const TIME_SLOT_CLOCK: Record<DateTimeSlot, { label: string; start: string }> = {
  HALF_DAY: { label: "반나절 코스", start: "13:00" },
  ALL_DAY: { label: "종일 코스", start: "11:30" },
  EVENING: { label: "저녁 무드", start: "18:00" },
};

export function CourseDetailClientView({
  courseId,
  shareToken,
}: CourseDetailClientViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    user,
    accessToken,
    isInitializing,
    openLoginModal,
    authenticatedFetch,
  } = useAuth();

  const isSharedPublicView = Boolean(shareToken);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState<boolean>(
    () => searchParams.get("mode") === "edit",
  );
  const [focusedOrder, setFocusedOrder] = useState<number | null>(null);
  const [spotlightPlace, setSpotlightPlace] = useState<PlaceDetail | null>(null);
  const draftPlaces = useDraftPlaces();
  const draftIdSet = useMemo(
    () => new Set(draftPlaces.map((p) => p.id)),
    [draftPlaces],
  );
  const [copiedShare, setCopiedShare] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [isTogglingCollab, setIsTogglingCollab] = useState(false);
  const [isCloningShared, setIsCloningShared] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [liveCollabState, setLiveCollabState] = useState<
    "connecting" | "connected" | "disconnected"
  >("disconnected");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isSharedPublicView && (isInitializing || !user)) {
      return;
    }
    let active = true;
    async function load() {
      try {
        const data = shareToken
          ? await fetchSharedCourseApi(shareToken)
          : await fetchCourseDetail(authenticatedFetch, courseId ?? 0);
        if (active) {
          setCourse(data);
          setErrorMessage(null);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage("코스 정보를 불러오지 못했습니다.");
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
  }, [
    isSharedPublicView,
    shareToken,
    courseId,
    isInitializing,
    user,
    authenticatedFetch,
  ]);

  const activeCollabCourseId =
    !isEditing && !isSharedPublicView && course?.isCollabOpen && accessToken
      ? course.id
      : null;

  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    if (!activeCollabCourseId || !accessToken) {
      return;
    }

    const handle = connectCourseCollabStomp(activeCollabCourseId, accessToken, {
      onConnectStateChange: (state) => {
        setLiveCollabState(state);
      },
      onBroadcast: (event) => {
        if (
          event.clientSessionId &&
          event.clientSessionId === handle.sessionId
        ) {
          return;
        }
        if (event.course) {
          if (
            event.action === "COLLAB_STATUS" &&
            !event.course.isCollabOpen &&
            event.course.creatorId !== user?.id &&
            event.course.coupleId === null
          ) {
            routerRef.current.replace("/courses");
            return;
          }
          setCourse(event.course);
        }
      },
    });

    return () => {
      handle.disconnect();
    };
  }, [activeCollabCourseId, accessToken, user?.id]);

  const timelineItems = useMemo(() => {
    if (!course) return [];
    const baseClock = course.timeSlot
      ? TIME_SLOT_CLOCK[course.timeSlot].start
      : "13:00";
    const result: (CourseDetail["places"][number] & {
      arrivalClock: string;
      walkMeters: number;
    })[] = [];
    let elapsed = 0;
    for (let idx = 0; idx < course.places.length; idx++) {
      const item = course.places[idx];
      const arrivalClock = addMinutesToClock(baseClock, elapsed);
      elapsed += item.stayMinutes + item.travelMinutesToNext;
      const nextItem = course.places[idx + 1];
      const walkMeters = nextItem
        ? estimateWalkingRoute(
            item.place.latitude,
            item.place.longitude,
            nextItem.place.latitude,
            nextItem.place.longitude,
          ).walkingMeters
        : 0;
      result.push({
        ...item,
        arrivalClock,
        walkMeters,
      });
    }
    return result;
  }, [course]);

  const mapStops = useMemo<RouteMapStop[]>(
    () =>
      timelineItems.map((item) => ({
        id: item.place.id,
        order: item.visitOrder,
        name: item.place.name,
        address: item.place.address,
        categoryLabel: CATEGORY_LABELS[item.place.categoryGroup],
        latitude: item.place.latitude,
        longitude: item.place.longitude,
        stayMinutes: item.stayMinutes,
        estimatedCost: item.estimatedCost,
        memo: item.memo,
        placeUrl: item.place.placeUrl,
      })),
    [timelineItems],
  );

  async function handleCopyShareLink() {
    if (!course) return;
    const outcome = await shareCoursePass({
      title: course.title,
      description: course.description,
      shareToken: course.shareToken,
    });
    if (outcome === "copied") {
      setCopiedShare(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedShare(false);
        copyTimerRef.current = null;
      }, 700);
    }
  }

  async function handleToggleCollaboration() {
    if (!course) return;
    setIsTogglingCollab(true);
    try {
      const updated = await updateCourseCollaboration(
        authenticatedFetch,
        course.id,
        !course.isCollabOpen,
      );
      setCourse(updated);
    } catch (err) {
      alert(
        err instanceof ApiError
          ? err.message
          : "공동 편집 상태 변경에 실패했습니다.",
      );
    } finally {
      setIsTogglingCollab(false);
    }
  }

  async function handleCloneSharedToMyVault() {
    if (!course) return;
    if (!user) {
      openLoginModal();
      return;
    }
    setIsCloningShared(true);
    try {
      const cloned = await createCourse(authenticatedFetch, {
        title: `${course.title} (담아온 코스)`,
        description: course.description,
        themeTags: course.themeTags,
        timeSlot: course.timeSlot,
        sourceType: course.sourceType,
        shareWithCouple: Boolean(user.coupleId),
        places: course.places.map((item, idx) => ({
          placeId: item.place.id,
          visitOrder: idx + 1,
          estimatedCost: item.estimatedCost,
          stayMinutes: item.stayMinutes,
          travelMinutesToNext:
            idx === course.places.length - 1 ? 0 : item.travelMinutesToNext,
          memo: item.memo,
        })),
      });
      router.push(`/courses/${cloned.id}`);
    } catch (err) {
      alert(
        err instanceof ApiError
          ? err.message
          : "내 보관함으로 코스를 담지 못했습니다.",
      );
      setIsCloningShared(false);
    }
  }

  function handleToggleDraft(place: PlaceDetail) {
    if (draftIdSet.has(place.id)) {
      writeDraftPlaces(draftPlaces.filter((p) => p.id !== place.id));
    } else {
      writeDraftPlaces([...draftPlaces, place]);
    }
  }

  async function handleDelete() {
    if (!course) return;
    if (!window.confirm(`'${course.title}' 코스를 삭제하시겠어요?`)) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteCourse(authenticatedFetch, course.id);
      router.push("/courses");
    } catch (err) {
      if (err instanceof ApiError) {
        alert(err.message);
      } else {
        alert("삭제 중 오류가 발생했습니다.");
      }
      setIsDeleting(false);
    }
  }

  if (!isSharedPublicView && !isInitializing && !user) {
    return (
      <div className="rounded-md border border-line bg-surface p-10 text-center">
        <p className="text-base font-black text-foreground">
          내 코스를 조회하려면 로그인이 필요합니다.
        </p>
        <button
          type="button"
          onClick={openLoginModal}
          className="mt-4 rounded-sm bg-primary px-5 py-2.5 text-xs font-extrabold text-white hover:bg-primary-hover"
        >
          로그인하기
        </button>
      </div>
    );
  }

  if (isLoading || (!isSharedPublicView && isInitializing)) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center rounded-md border border-line bg-surface p-10">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <p className="mt-3 text-xs font-bold text-muted">
          데이트 동선과 지도 데이터를 불러오고 있어요...
        </p>
      </div>
    );
  }

  if (errorMessage || !course) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50/75 p-8 text-center">
        <p className="text-sm font-extrabold text-red-600">
          {errorMessage ?? "코스를 찾을 수 없습니다."}
        </p>
        <Link
          href="/courses"
          className="mt-4 inline-flex items-center gap-1.5 rounded-sm bg-surface-dark px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>코스 보관함으로 돌아가기</span>
        </Link>
      </div>
    );
  }

  const isOwnerOrPartner =
    Boolean(user) &&
    (user?.id === course.creatorId ||
      (course.coupleId !== null && user?.coupleId === course.coupleId));

  const canModify =
    isOwnerOrPartner || Boolean(user && !isSharedPublicView && course.isCollabOpen);

  if (isEditing && canModify) {
    return (
      <CourseBuilderClientView
        initialCourse={course}
        onSaved={(updated) => {
          setCourse(updated);
          setIsEditing(false);
          router.replace(`/courses/${updated.id}`);
        }}
        onCancelEdit={() => {
          setIsEditing(false);
          router.replace(`/courses/${course.id}`);
        }}
      />
    );
  }

  const isCoupleConnected = Boolean(user?.coupleId);
  const isCollabDisabled =
    isTogglingCollab || (!isCoupleConnected && !course.isCollabOpen);
  const hasRouteStops = course.places.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/courses"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-muted hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>코스 보관함</span>
        </Link>
        {isSharedPublicView ? (
          <span className="rounded-xs bg-primary-soft px-3 py-1 text-[11px] font-extrabold text-primary">
            공유된 데이트 패스
          </span>
        ) : (
          isOwnerOrPartner && (
            <button
              type="button"
              disabled={isCollabDisabled}
              aria-pressed={course.isCollabOpen}
              title={
                !isCoupleConnected && !course.isCollabOpen
                  ? "커플 스페이스에서 연인과 연결된 후 함께 편집을 켤 수 있습니다."
                  : course.isCollabOpen
                    ? liveCollabState === "connected"
                      ? "연인과 실시간 공동 편집이 활성화되어 있습니다."
                      : "실시간 공동 편집 연결 중"
                    : "연인과 실시간 공동 편집 켜기"
              }
              onClick={() => void handleToggleCollaboration()}
              className={`inline-flex items-center gap-2 rounded-sm border px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                course.isCollabOpen
                  ? "border-foreground/30 bg-surface text-foreground shadow-2xs"
                  : "border-line bg-surface text-foreground hover:border-foreground/30"
              }`}
            >
              {isTogglingCollab ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted" />
              ) : course.isCollabOpen ? (
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full bg-emerald-500 ${
                    liveCollabState === "connected" ? "" : "animate-pulse"
                  }`}
                />
              ) : (
                <Users className="h-3.5 w-3.5 text-muted" />
              )}
              <span>{course.isCollabOpen ? "함께 편집 중" : "함께 편집"}</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  course.isCollabOpen ? "bg-foreground" : "bg-line"
                }`}
              >
                <span
                  className={`h-3 w-3 rounded-full bg-surface shadow-2xs transition-transform ${
                    course.isCollabOpen ? "translate-x-3" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          )
        )}
      </div>

      {/* Course Header */}
      <header className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-md border border-line bg-surface p-5 shadow-xs sm:flex-row sm:items-end sm:p-7 sm:pt-9">
        {isOwnerOrPartner && !isSharedPublicView && (
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => void handleDelete()}
            aria-label="코스 삭제"
            title="코스 삭제"
            className="absolute top-3.5 right-3.5 flex h-8 w-8 items-center justify-center rounded-sm text-red-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/35"
          >
            {isDeleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </button>
        )}

        <div className="w-full min-w-0 flex-1 space-y-2 pr-10 sm:pr-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-0.5 text-[11px] font-bold text-foreground">
              <span>
                {course.sourceType === "AI_RECOMMENDED"
                  ? "추천 동선"
                  : "커스텀 코스"}
              </span>
            </span>
            {course.timeSlot && (
              <span className="rounded-xs bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted">
                {TIME_SLOT_CLOCK[course.timeSlot].label}
              </span>
            )}
            {course.datePlanDate && (
              <span className="inline-flex items-center gap-1 rounded-xs bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">
                <Calendar className="h-3 w-3 text-primary" />
                <span>{course.datePlanDate}</span>
              </span>
            )}
            {course.themeTags.map((theme) => (
              <span key={theme} className="text-xs font-medium text-muted">
                #{formatDateThemeLabel(theme)}
              </span>
            ))}
          </div>

          <h1
            title={course.title}
            className="line-clamp-2 break-words [overflow-wrap:anywhere] text-xl font-black tracking-tight text-foreground sm:block sm:truncate sm:text-2xl"
          >
            {course.title}
          </h1>
          {course.description && (
            <p
              title={course.description}
              className="line-clamp-2 break-words [overflow-wrap:anywhere] text-xs text-muted sm:block sm:truncate sm:text-sm"
            >
              {course.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:shrink-0 sm:self-end">
          {hasRouteStops && (
            <button
              type="button"
              onClick={() => openCourseKakaoWalkNavigation(course)}
              title="카카오맵에서 도보 경로 열기"
              className="inline-flex items-center gap-1.5 rounded-sm bg-surface-dark px-4 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-black"
            >
              <Footprints className="h-3.5 w-3.5 text-amber-300" />
              <span>카카오맵 길안내</span>
            </button>
          )}

          {isSharedPublicView && (
            <button
              type="button"
              disabled={isCloningShared}
              onClick={() => void handleCloneSharedToMyVault()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-hover disabled:opacity-60 transition-colors shadow-2xs"
            >
              {isCloningShared ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5" />
              )}
              <span>내 보관함으로 코스 담기</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={copiedShare}
            onClick={() => void handleCopyShareLink()}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-4 py-2 text-xs font-bold transition-colors duration-150 ${
              copiedShare
                ? "border-primary/45 bg-primary-soft text-primary"
                : "border-line bg-background text-foreground hover:border-foreground/30"
            }`}
          >
            {copiedShare ? (
              <Check className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Share2 className="h-3.5 w-3.5 text-muted" />
            )}
            <span>카톡 · 링크 공유</span>
          </button>

          {canModify && !isSharedPublicView && (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-extrabold text-white hover:bg-primary-hover"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{course.isCollabOpen ? "공동 편집" : "코스 수정"}</span>
            </button>
          )}
        </div>
      </header>

      {/* Split Layout: Timeline (Left) + Route Map & Summary (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="min-w-0 space-y-4 lg:col-span-7">
          <div className="rounded-md border border-line bg-surface p-5 sm:p-7">
            <div>
              {timelineItems.map((step, idx) => {
                const isLast = idx === timelineItems.length - 1;
                const isFocused = focusedOrder === step.visitOrder;
                return (
                  <TimelineStopRow
                    key={`${step.place.id}-${step.visitOrder}`}
                    order={step.visitOrder}
                    isFocused={isFocused}
                    isLast={isLast}
                    onSelect={() => setFocusedOrder(step.visitOrder)}
                    transferContent={
                      !isLast ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Footprints className="h-3 w-3 text-primary" />
                          <span>
                            도보 {step.travelMinutesToNext}분 (
                            {formatDistanceKo(step.walkMeters)})
                          </span>
                        </span>
                      ) : undefined
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-primary">
                          {step.arrivalClock}
                        </span>
                        <span className="rounded-xs bg-surface px-2 py-0.5 text-[11px] font-bold text-muted">
                          {CATEGORY_LABELS[step.place.categoryGroup]}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-foreground">
                        {step.stayMinutes}분 체류 ·{" "}
                        {step.estimatedCost === 0
                          ? "무료"
                          : `2인 ${step.estimatedCost.toLocaleString()}원`}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSpotlightPlace(step.place);
                          }}
                          title="장소 상세 정보 보기"
                          className="block cursor-pointer text-left text-base font-extrabold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline"
                        >
                          {step.place.name}
                        </button>
                        <p className="text-xs text-muted">
                          {step.place.address}
                        </p>
                      </div>
                      {step.place.placeUrl && (
                        <a
                          href={step.place.placeUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xs bg-surface px-2.5 py-1 text-[11px] font-bold text-primary hover:underline"
                        >
                          <span>장소 링크</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>

                    {step.memo && (
                      <p className="mt-2.5 border-l-2 border-primary/40 bg-surface px-3 py-2 text-xs text-foreground/85">
                        <strong className="mr-1.5 text-primary">메모</strong>
                        {step.memo}
                      </p>
                    )}
                  </TimelineStopRow>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="min-w-0 space-y-4 lg:col-span-5">
          <div className="space-y-4 lg:sticky lg:top-24">
            <CourseRouteMap
              stops={mapStops}
              polyline={course.routePolyline}
              connectRoute={true}
              activeOrder={focusedOrder}
              onSelectStop={(s) => setFocusedOrder(s.order)}
              onOpenStopDetail={(stop) => {
                const matched = course.places.find((s) => s.place.id === stop.id);
                setSpotlightPlace(
                  matched ? matched.place : buildPlaceDetailFromMapStop(stop),
                );
              }}
              headerTitle={`확정 데이트 동선 (${course.places.length}곳)`}
              heightClassName="h-80 lg:h-96"
            />

            <div className="rounded-md bg-surface-dark p-6 text-white shadow-md">
              <p className="text-[11px] font-bold tracking-widest text-amber-300">
                PASS SUMMARY
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-sm bg-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-xs text-white/70">
                    <Wallet className="h-3.5 w-3.5 text-primary" />
                    <span>2인 총 예상 비용</span>
                  </div>
                  <p className="mt-1.5 text-xl font-black">
                    {course.totalEstimatedCost.toLocaleString()}원
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/60">
                    1인당 약{" "}
                    {Math.round(course.totalEstimatedCost / 2).toLocaleString()}원
                  </p>
                </div>

                <div className="rounded-sm bg-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-xs text-white/70">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    <span>총 소요 시간</span>
                  </div>
                  <p className="mt-1.5 text-xl font-black">
                    {formatDurationKo(course.totalDurationMinutes)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/60">
                    경유지 총 {course.places.length}곳 포함
                  </p>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {spotlightPlace && (
        <PlaceSpotlightModal
          place={spotlightPlace}
          isSelectedInDraft={draftIdSet.has(spotlightPlace.id)}
          onToggleDraft={handleToggleDraft}
          onClose={() => setSpotlightPlace(null)}
        />
      )}
    </div>
  );
}
