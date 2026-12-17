"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Calendar,
  Clock,
  Compass,
  HeartHandshake,
  Loader2,
  Lock,
  LogIn,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Ticket,
  Trash2,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchMyCoupleSummaryApi } from "@/features/together/together-api";
import { formatDurationKo } from "@/features/map/geo-utils";
import { ApiError } from "@/shared/api/client";
import type { CoupleSummary, CourseListItem } from "@/shared/api/types";
import { AuthGateCard } from "@/shared/ui/AuthGateCard";
import { openCourseKakaoWalkNavigation } from "./course-actions";
import { formatDateThemeLabel } from "./course-theme-labels";
import { deleteCourse, fetchCourseDetail, fetchMyCourses } from "./courses-api";

function formatDatePlanDisplay(dateStr?: string | null) {
  if (!dateStr) return null;
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
    const dayOfWeek = dayNames[date.getDay()];

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const target = new Date(y, m - 1, d);
    const diffDays = Math.round(
      (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
    );

    let dDay = "";
    if (diffDays === 0) dDay = "D-Day 오늘";
    else if (diffDays > 0) dDay = `D-${diffDays}`;
    else dDay = `종료`;

    return {
      formatted: `${y}.${String(m).padStart(2, "0")}.${String(d).padStart(2, "0")} (${dayOfWeek})`,
      dDay,
      isUpcoming: diffDays >= 0,
    };
  } catch {
    return { formatted: dateStr, dDay: "", isUpcoming: true };
  }
}

export function MyCoursesClientView() {
  const { user, isInitializing, openLoginModal, authenticatedFetch } =
    useAuth();
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [coupleSummary, setCoupleSummary] = useState<CoupleSummary | null>(
    null,
  );
  const [areaTab, setAreaTab] = useState<"PERSONAL" | "SHARED">("PERSONAL");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [navigatingId, setNavigatingId] = useState<number | null>(null);

  async function handleQuickNavigate(courseId: number) {
    setNavigatingId(courseId);
    try {
      const detail = await fetchCourseDetail(authenticatedFetch, courseId);
      openCourseKakaoWalkNavigation(detail);
    } catch (err) {
      alert(
        err instanceof ApiError
          ? err.message
          : "길안내 경로를 불러오지 못했습니다.",
      );
    } finally {
      setNavigatingId(null);
    }
  }

  useEffect(() => {
    if (isInitializing || !user) {
      return;
    }
    let active = true;
    async function load() {
      try {
        const [list, summary] = await Promise.all([
          fetchMyCourses(authenticatedFetch),
          fetchMyCoupleSummaryApi(authenticatedFetch).catch(() => null),
        ]);
        if (active) {
          setCourses(list);
          setCoupleSummary(summary);
          const connected =
            summary?.status === "CONNECTED" ||
            (summary === null && Boolean(user?.coupleId));
          const hasPersonal = list.some((c) => c.coupleId === null);
          const hasShared = list.some((c) => c.coupleId !== null);
          if (connected && hasShared && !hasPersonal) {
            setAreaTab("SHARED");
          }
          setErrorMessage(null);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage("저장된 코스 목록을 불러오지 못했습니다.");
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
  }, [isInitializing, user, authenticatedFetch]);

  async function handleDelete(courseId: number, title: string) {
    if (!window.confirm(`'${title}' 코스를 보관함에서 삭제하시겠습니까?`)) {
      return;
    }
    setDeletingId(courseId);
    try {
      await deleteCourse(authenticatedFetch, courseId);
      setCourses((prev) => prev.filter((c) => c.id !== courseId));
    } catch (err) {
      if (err instanceof ApiError) {
        alert(err.message);
      } else {
        alert("코스 삭제 중 오류가 발생했습니다.");
      }
    } finally {
      setDeletingId(null);
    }
  }

  const isCoupleConnected =
    coupleSummary?.status === "CONNECTED" ||
    (coupleSummary === null && Boolean(user?.coupleId));

  const areaCounts = useMemo(() => {
    let personal = 0;
    let shared = 0;
    for (const c of courses) {
      if (c.coupleId !== null) shared += 1;
      else personal += 1;
    }
    return { personal, shared };
  }, [courses]);

  const areaCourses = useMemo(() => {
    return courses.filter((c) =>
      areaTab === "SHARED" ? c.coupleId !== null : c.coupleId === null,
    );
  }, [courses, areaTab]);

  const upcomingCount = useMemo(() => {
    return areaCourses.filter((c) => {
      const plan = formatDatePlanDisplay(c.datePlanDate);
      return plan && plan.isUpcoming;
    }).length;
  }, [areaCourses]);

  const newCourseHref =
    areaTab === "SHARED" && isCoupleConnected
      ? "/courses/new?scope=SHARED"
      : "/courses/new";

  return (
    <div className="space-y-4 pb-8 sm:space-y-7 sm:pb-12">
      {/* Editorial Header */}
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end sm:gap-5">
        <div>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="h-0.5 w-5 bg-primary" />
            <p className="text-xs font-bold tracking-widest text-primary uppercase">
              COURSES & PASSES
            </p>
          </div>
          <h1 className="text-xl font-black tracking-tight text-foreground sm:mt-2 sm:text-3xl">
            코스 보관함
          </h1>
          <p className="mt-1 hidden text-xs font-medium text-muted sm:block sm:text-sm">
            혼자 계획하는 개인 코스와 연인과 함께 쓰는 공유 코스를 영역별로 관리하고 길안내로 이어갑니다.
          </p>
        </div>

        {/* Action Controls */}
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <Link
            href="/courses/new?ai=1"
            className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-line bg-surface px-3 py-2 text-xs font-bold text-foreground shadow-2xs transition-colors hover:border-primary/50 sm:px-3.5"
          >
            <Compass className="h-3.5 w-3.5 text-primary" />
            <span>자동 코스 추천</span>
          </Link>
          <Link
            href={newCourseHref}
            className="inline-flex items-center justify-center gap-1.5 rounded-sm bg-surface-dark px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-black sm:px-4"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>새 코스 작성</span>
          </Link>
        </div>
      </header>

      {/* Auth Gate: Initializing */}
      {isInitializing ? (
        <div className="flex min-h-60 flex-col items-center justify-center rounded-md border border-black/[0.08] dark:border-white/[0.08] bg-surface p-10">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="mt-3 text-xs font-medium text-muted">
            계정 정보를 확인하고 있습니다...
          </p>
        </div>
      ) : !user ? (
        /* Guest State */
        <AuthGateCard
          icon={<Ticket className="h-5 w-5" />}
          title="로그인 후 나만의 데이트 패스를 보관하세요"
          description="카카오 또는 Google 계정으로 로그인하면 설계한 동선이 안전하게 저장되며, 일정 관리와 실시간 공동 편집 기능을 모두 사용할 수 있습니다."
          actions={
            <>
              <button
                type="button"
                onClick={openLoginModal}
                className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-hover"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>간편 로그인</span>
              </button>
              <Link
                href="/courses/new"
                className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-background px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-subtle"
              >
                <Compass className="h-3.5 w-3.5 text-primary" />
                <span>둘러보며 코스 짜기</span>
              </Link>
            </>
          }
        />
      ) : isLoading ? (
        /* Loading Skeleton */
        <div className="flex min-h-60 flex-col items-center justify-center rounded-md border border-black/[0.08] dark:border-white/[0.08] bg-surface p-10">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="mt-3 text-xs font-medium text-muted">
            저장된 데이트 패스를 불러오고 있습니다...
          </p>
        </div>
      ) : errorMessage ? (
        <div className="rounded-md border border-red-200 bg-red-50/70 p-6 text-center text-xs font-semibold text-red-600">
          {errorMessage}
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          {/* Mobile Compact 2-Column Segmented Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-md bg-surface-subtle p-1 sm:hidden">
            <button
              type="button"
              onClick={() => setAreaTab("PERSONAL")}
              className={`flex items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-extrabold transition-colors ${
                areaTab === "PERSONAL"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted"
              }`}
            >
              <Lock className={`h-3.5 w-3.5 ${areaTab === "PERSONAL" ? "text-primary" : "text-muted"}`} />
              <span>개인 코스</span>
              <span className="text-[11px] font-black text-primary">{areaCounts.personal}</span>
            </button>
            <button
              type="button"
              onClick={() => setAreaTab("SHARED")}
              className={`flex items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-extrabold transition-colors ${
                areaTab === "SHARED"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted"
              }`}
            >
              <HeartHandshake className={`h-3.5 w-3.5 ${areaTab === "SHARED" ? "text-primary" : "text-muted"}`} />
              <span>공유 코스</span>
              <span className="text-[11px] font-black text-primary">{areaCounts.shared}</span>
            </button>
          </div>

          {/* Desktop/Tablet Rich Area Cards */}
          <div className="hidden grid-cols-2 gap-3 sm:grid">
            <button
              type="button"
              onClick={() => setAreaTab("PERSONAL")}
              className={`flex items-center justify-between gap-3 rounded-md border p-4 text-left transition-all ${
                areaTab === "PERSONAL"
                  ? "border-primary bg-surface shadow-xs ring-1 ring-primary/20"
                  : "border-line bg-surface-subtle/50 hover:border-foreground/25"
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${
                    areaTab === "PERSONAL"
                      ? "bg-primary-soft text-primary"
                      : "bg-surface text-muted"
                  }`}
                >
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-black text-foreground">
                    혼자 쓰는 개인 코스
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    커플 연결 여부와 상관없이 나만 열람·편집할 수 있어요
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-xs bg-surface-subtle px-2.5 py-1 text-xs font-black text-foreground">
                {areaCounts.personal}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setAreaTab("SHARED")}
              className={`flex items-center justify-between gap-3 rounded-md border p-4 text-left transition-all ${
                areaTab === "SHARED"
                  ? "border-primary bg-surface shadow-xs ring-1 ring-primary/20"
                  : "border-line bg-surface-subtle/50 hover:border-foreground/25"
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${
                    areaTab === "SHARED"
                      ? "bg-primary-soft text-primary"
                      : "bg-surface text-muted"
                  }`}
                >
                  <HeartHandshake className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-black text-foreground">
                    함께 쓰는 공유 코스
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {isCoupleConnected
                      ? `${coupleSummary?.partnerNickname ?? "연인"}님과 공유 · 일기 연동·함께 수정`
                      : "커플 연결 시 활성화 · 공유 일기 연결 시 자동 공유"}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-xs bg-surface-subtle px-2.5 py-1 text-xs font-black text-foreground">
                {areaCounts.shared}
              </span>
            </button>
          </div>

          {areaTab === "SHARED" && !isCoupleConnected ? (
            <AuthGateCard
              dashed
              icon={<HeartHandshake className="h-5 w-5" />}
              title={
                coupleSummary?.pendingReconnectPartnerNickname
                  ? "커플 연결이 해제되어 공유 코스 공간이 비활성화되었어요"
                  : "커플 연결 후 공유 코스를 함께 관리할 수 있어요"
              }
              description={
                coupleSummary?.pendingReconnectPartnerNickname
                  ? `${coupleSummary.pendingReconnectPartnerNickname}님과의 연결이 해제되었습니다. 우리 둘의 스페이스에서 다시 연결하면 함께 코스를 공유하고 실시간 편집할 수 있어요.`
                  : "우리 둘의 스페이스에서 초대 코드로 연결하면 연인과 데이트 코스를 함께 보고 실시간으로 수정할 수 있습니다."
              }
              actions={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Link
                    href="/together"
                    className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-primary-hover"
                  >
                    <HeartHandshake className="h-3.5 w-3.5" />
                    <span>
                      {coupleSummary?.pendingReconnectPartnerNickname
                        ? "다시 연결하러 가기"
                        : "커플 연결하러 가기"}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setAreaTab("PERSONAL")}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-subtle"
                  >
                    <Lock className="h-3.5 w-3.5 text-primary" />
                    <span>개인 코스 보기</span>
                  </button>
                </div>
              }
            />
          ) : areaCourses.length === 0 ? (
            /* Empty State */
            <AuthGateCard
              dashed
              icon={<Compass className="h-5 w-5 text-muted" />}
              title={
                areaTab === "SHARED"
                  ? "아직 연인과 공유 중인 패스가 없습니다"
                  : "보관함에 저장된 개인 패스가 없습니다"
              }
              description={
                areaTab === "SHARED"
                  ? "새 코스 작성에서 '공유 코스'로 저장하거나, 공유 일기에 기존 코스를 연결하면 이곳에서 함께 볼 수 있어요."
                  : "지역·음식 탐색에서 마음에 드는 스팟을 담거나, AI 추천으로 10초 만에 완벽한 데이트 패스를 만들어 보세요."
              }
              actions={
                <>
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-subtle"
                  >
                    <span>스팟 탐색하러 가기</span>
                  </Link>
                  <Link
                    href={newCourseHref}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-hover"
                  >
                    <Plus className="h-3.5 w-3.5 text-white" />
                    <span>
                      {areaTab === "SHARED" ? "새 공유 코스 만들기" : "새 코스 만들기"}
                    </span>
                  </Link>
                </>
              }
            />
          ) : (
            /* Pass Grid List (Editorial Voucher Layout) */
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="flex items-center justify-between text-xs px-1">
                <div className="flex items-center gap-3">
                  <span className="font-bold text-foreground">
                    {areaTab === "SHARED" ? "공유 코스" : "개인 코스"} 총{" "}
                    <strong className="text-primary font-black">
                      {areaCourses.length}개
                    </strong>
                  </span>
                  {upcomingCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-xs bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">
                      <Calendar className="h-3 w-3 text-primary" />
                      <span>예정된 데이트 {upcomingCount}건</span>
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-muted">
                  최근 생성 순
                </span>
              </div>

              <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
                {areaCourses.map((course) => {
                  const plan = formatDatePlanDisplay(course.datePlanDate);
                  const isSharedCourse = course.coupleId !== null;
                  return (
                    <article
                      key={course.id}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-md border border-line bg-surface p-3.5 shadow-xs transition-all duration-150 hover:border-foreground/30 sm:p-5"
                    >
                      {/* Top Header: Schedule & Metadata */}
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-xs px-2 py-0.5 text-[10px] font-bold ${
                                isSharedCourse
                                  ? "bg-primary-soft text-primary"
                                  : "bg-surface-subtle text-muted"
                              }`}
                            >
                              {isSharedCourse ? (
                                <HeartHandshake className="h-3 w-3" />
                              ) : (
                                <Lock className="h-3 w-3" />
                              )}
                              <span>{isSharedCourse ? "공유" : "개인"}</span>
                            </span>
                            {plan ? (
                              <>
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-xs px-2.5 py-0.5 text-[11px] font-bold ${
                                    plan.isUpcoming
                                      ? "bg-primary-soft text-primary"
                                      : "bg-primary-soft/65 text-primary/80"
                                  }`}
                                >
                                  <Calendar className="h-3 w-3 text-primary" />
                                  <span>{plan.formatted}</span>
                                </span>
                                {plan.dDay && (
                                  <span
                                    className={`rounded-xs px-2 py-0.5 text-[10px] font-extrabold ${
                                      plan.dDay.startsWith("D-Day")
                                        ? "bg-primary text-white"
                                        : plan.isUpcoming
                                          ? "bg-foreground text-background"
                                          : "bg-surface-subtle text-muted"
                                    }`}
                                  >
                                    {plan.dDay}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 rounded-xs bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted">
                                <Calendar className="h-3 w-3 opacity-60" />
                                <span>일정 미지정</span>
                              </span>
                            )}
                          </div>

                          <span className="shrink-0 text-[10px] text-muted/80 font-medium">
                            {new Date(course.createdAt).toLocaleDateString("ko-KR")}
                          </span>
                        </div>

                        {/* Course Title Link */}
                        <Link
                          href={`/courses/${course.id}`}
                          className="mt-3 block group/link"
                        >
                          <h2 className="text-base font-black tracking-tight text-foreground group-hover/link:text-primary transition-colors line-clamp-1">
                            {course.title}
                          </h2>
                        </Link>

                        {/* Theme Tags */}
                        {course.themeTags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {course.themeTags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-xs bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-muted"
                              >
                                #{formatDateThemeLabel(tag)}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Voucher Specs Strip */}
                        <div className="mt-3.5 flex items-center divide-x divide-line border-y border-line/70 py-2.5 text-xs">
                          <div className="flex items-center gap-1.5 pr-3 font-bold text-foreground">
                            <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                            <span>스팟 {course.placeCount}곳</span>
                          </div>
                          <div className="flex items-center gap-1.5 px-3 font-semibold text-foreground">
                            <Clock className="h-3.5 w-3.5 text-muted shrink-0" />
                            <span>{formatDurationKo(course.totalDurationMinutes)}</span>
                          </div>
                          <div className="flex items-center gap-1.5 pl-3 font-semibold text-foreground truncate">
                            <Wallet className="h-3.5 w-3.5 text-muted shrink-0" />
                            <span>2인 {course.totalEstimatedCost.toLocaleString()}원</span>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Footer Actions */}
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <Link
                          href={`/courses/${course.id}`}
                          className="inline-flex items-center gap-1 text-xs font-extrabold text-foreground hover:text-primary transition-colors"
                        >
                          <span>패스 상세·지도</span>
                          <ArrowRight className="h-3 w-3 text-primary" />
                        </Link>

                        <div className="flex items-center gap-1">
                          {course.placeCount > 0 && (
                            <button
                              type="button"
                              disabled={navigatingId === course.id}
                              onClick={() => void handleQuickNavigate(course.id)}
                              title="카카오맵 도보 길안내"
                              className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-primary-soft hover:text-primary transition-colors disabled:opacity-50"
                            >
                              {navigatingId === course.id ? (
                                <Loader2 className="h-3 w-3 animate-spin text-primary" />
                              ) : (
                                <Navigation className="h-3 w-3 text-primary" />
                              )}
                              <span>길안내</span>
                            </button>
                          )}
                          <Link
                            href={`/courses/${course.id}?mode=edit`}
                            title="코스 편집"
                            className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-line/50 transition-colors"
                          >
                            <Pencil className="h-3 w-3 text-muted" />
                            <span>수정</span>
                          </Link>
                          <button
                            type="button"
                            disabled={deletingId === course.id}
                            onClick={() => void handleDelete(course.id, course.title)}
                            title="패스 삭제"
                            className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2 py-1 text-[11px] font-medium text-muted hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                          >
                            {deletingId === course.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" />
                            )}
                            <span className="sr-only">삭제</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
