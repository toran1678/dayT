"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  CalendarHeart,
  HeartHandshake,
  ImageIcon,
  Loader2,
  Lock,
  Pencil,
  PenLine,
  Plus,
  Quote,
  Route,
  Trash2,
} from "lucide-react";
import { DatePickerField } from "@/components/ui/DatePickerField";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchMyCourses } from "@/features/courses/courses-api";
import { fetchMyCoupleSummaryApi } from "@/features/together/together-api";
import { ApiError } from "@/shared/api/client";
import { AuthGateCard } from "@/shared/ui/AuthGateCard";
import type {
  CoupleSummary,
  CourseListItem,
  DiaryDetail,
  DiaryUpsertRequest,
  DiaryVisibility,
} from "@/shared/api/types";
import { DiaryPhotoAttachmentPanel } from "./DiaryPhotoAttachmentPanel";
import {
  createDiaryApi,
  deleteDiaryApi,
  fetchDiariesApi,
  updateDiaryApi,
} from "./diaries-api";
import {
  formatDiaryDateDisplay,
  getTodayIso,
} from "./diary-utils";

type DiaryPageTab = "feed" | "write";
type DiaryAreaTab = "PERSONAL" | "SHARED";
type DiaryFilterMode = "ALL" | "WITH_PHOTO" | "WITH_COURSE";

function resolveDiaryVisibility(diary: Pick<DiaryDetail, "visibility" | "coupleId">): DiaryVisibility {
  if (diary.visibility === "SHARED" || diary.visibility === "PERSONAL") {
    return diary.visibility;
  }
  return diary.coupleId !== null ? "SHARED" : "PERSONAL";
}

export function DiariesClientView() {
  const { user, isInitializing, openLoginModal, authenticatedFetch } =
    useAuth();

  const [diaries, setDiaries] = useState<DiaryDetail[]>([]);
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [coupleSummary, setCoupleSummary] = useState<CoupleSummary | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DiaryPageTab>("feed");
  const [areaTab, setAreaTab] = useState<DiaryAreaTab>("SHARED");
  const [filterMode, setFilterMode] = useState<DiaryFilterMode>("ALL");

  const [editingDiary, setEditingDiary] = useState<DiaryDetail | null>(null);
  const [dateAt, setDateAt] = useState<string>("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [visibility, setVisibility] = useState<DiaryVisibility>("PERSONAL");
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [isPhotoProcessing, setIsPhotoProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (isInitializing || !user) {
      return;
    }
    let active = true;
    async function loadDiariesAndCourses() {
      try {
        const [diaryList, courseList, summary] = await Promise.all([
          fetchDiariesApi(authenticatedFetch, 0, 50, "ALL"),
          fetchMyCourses(authenticatedFetch),
          fetchMyCoupleSummaryApi(authenticatedFetch).catch(() => null),
        ]);
        if (!active) return;
        setDiaries(diaryList);
        setCourses(courseList);
        setCoupleSummary(summary);
        const connected =
          summary?.status === "CONNECTED" ||
          (summary === null && Boolean(user?.coupleId));
        if (!connected) {
          setAreaTab("PERSONAL");
        }
        setErrorMessage(null);
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof ApiError
            ? err.message
            : "데이트 일기 목록을 불러오지 못했습니다.",
        );
      } finally {
        if (active) setHasLoaded(true);
      }
    }
    void loadDiariesAndCourses();
    return () => {
      active = false;
    };
  }, [isInitializing, user, authenticatedFetch]);

  useEffect(() => {
    function handleResetToMain() {
      setEditingDiary(null);
      setErrorMessage(null);
      setActiveTab("feed");
    }
    window.addEventListener("dayt:diaries-reset", handleResetToMain);
    return () => {
      window.removeEventListener("dayt:diaries-reset", handleResetToMain);
    };
  }, []);

  const courseTitleMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of courses) {
      map.set(c.id, c.title);
    }
    return map;
  }, [courses]);

  const isCoupleConnected =
    coupleSummary?.status === "CONNECTED" ||
    (coupleSummary === null && Boolean(user?.coupleId));

  const areaDiaries = useMemo(() => {
    return diaries.filter(
      (d) => resolveDiaryVisibility(d) === areaTab,
    );
  }, [diaries, areaTab]);

  const areaCounts = useMemo(() => {
    let personal = 0;
    let shared = 0;
    for (const d of diaries) {
      if (resolveDiaryVisibility(d) === "SHARED") shared += 1;
      else personal += 1;
    }
    return { personal, shared };
  }, [diaries]);

  const stats = useMemo(() => {
    let photoCount = 0;
    let courseCount = 0;
    for (const d of areaDiaries) {
      if (d.imageUrls.length > 0) photoCount += 1;
      if (d.courseId !== null) courseCount += 1;
    }
    return { photoCount, courseCount };
  }, [areaDiaries]);

  const filteredDiaries = useMemo(() => {
    if (filterMode === "WITH_PHOTO") {
      return areaDiaries.filter((d) => d.imageUrls.length > 0);
    }
    if (filterMode === "WITH_COURSE") {
      return areaDiaries.filter((d) => d.courseId !== null);
    }
    return areaDiaries;
  }, [areaDiaries, filterMode]);

  function openNewComposer(preferredVisibility?: DiaryVisibility) {
    if (!user) {
      openLoginModal();
      return;
    }
    const defaultVisibility: DiaryVisibility =
      preferredVisibility ??
      (areaTab === "SHARED" && isCoupleConnected ? "SHARED" : "PERSONAL");
    setEditingDiary(null);
    setDateAt(getTodayIso());
    setTitle("");
    setContent("");
    setSelectedCourseId("");
    setVisibility(defaultVisibility);
    setImageUrls([]);
    setErrorMessage(null);
    setActiveTab("write");
  }

  function openEditComposer(diary: DiaryDetail) {
    setEditingDiary(diary);
    setDateAt(diary.dateAt);
    setTitle(diary.title);
    setContent(diary.content);
    setSelectedCourseId(diary.courseId !== null ? String(diary.courseId) : "");
    setVisibility(resolveDiaryVisibility(diary));
    setImageUrls(diary.imageUrls);
    setErrorMessage(null);
    setActiveTab("write");
  }

  function cancelComposer() {
    setErrorMessage(null);
    setEditingDiary(null);
    setActiveTab("feed");
  }

  function handleSelectWriteTab() {
    if (activeTab === "write") return;
    openNewComposer();
  }

  async function handleSaveDiary() {
    if (!title.trim()) {
      setErrorMessage("일기 제목을 입력해주세요.");
      return;
    }
    if (!content.trim()) {
      setErrorMessage("오늘 데이트의 감상을 적어주세요.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    const payload: DiaryUpsertRequest = {
      dateAt: dateAt || getTodayIso(),
      title: title.trim(),
      content: content.trim(),
      courseId: selectedCourseId ? Number(selectedCourseId) : null,
      visibility,
      imageUrls,
    };

    try {
      if (editingDiary) {
        const updated = await updateDiaryApi(
          authenticatedFetch,
          editingDiary.id,
          payload,
        );
        setDiaries((prev) =>
          prev.map((d) => (d.id === updated.id ? updated : d)),
        );
        setAreaTab(resolveDiaryVisibility(updated));
      } else {
        const created = await createDiaryApi(authenticatedFetch, payload);
        setDiaries((prev) => [created, ...prev]);
        setAreaTab(resolveDiaryVisibility(created));
      }
      setEditingDiary(null);
      setActiveTab("feed");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "일기를 저장하는 중 오류가 발생했습니다.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteDiary(diary: DiaryDetail) {
    if (!window.confirm(`'${diary.title}' 일기를 삭제하시겠어요?`)) {
      return;
    }
    setDeletingId(diary.id);
    try {
      await deleteDiaryApi(authenticatedFetch, diary.id);
      setDiaries((prev) => prev.filter((d) => d.id !== diary.id));
    } catch (err) {
      alert(
        err instanceof ApiError
          ? err.message
          : "일기 삭제 중 오류가 발생했습니다.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  if (!isInitializing && !user) {
    return (
      <div className="space-y-6">
        <header>
          <div className="flex items-center gap-2">
            <span className="h-0.5 w-5 bg-primary" />
            <p className="text-xs font-bold tracking-widest text-primary uppercase">
              JOURNAL & MOMENTS
            </p>
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">
            데이트 일기장
          </h1>
          <p className="mt-1 text-sm text-muted">
            함께 걸었던 코스 동선과 사진, 둘만의 순간을 기록합니다.
          </p>
        </header>

        <AuthGateCard
          icon={<BookOpenText className="h-5 w-5" />}
          title="로그인하고 첫 데이트 일기를 남겨보세요"
          description="커플 연결을 완료하면 두 사람이 작성한 데이트 일기가 하나의 일기장에 함께 쌓입니다."
          actions={
            <button
              type="button"
              onClick={openLoginModal}
              className="rounded-sm bg-surface-dark px-6 py-2.5 text-xs font-bold text-white transition-colors hover:opacity-90"
            >
              로그인하기
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Editorial Header + Dedicated Mode Tabs */}
      <header className="flex flex-col justify-between gap-3 lg:flex-row lg:items-end lg:gap-4">
        <div>
          <div className="hidden items-center gap-2 sm:flex">
            <span className="h-0.5 w-5 bg-primary" />
            <p className="text-xs font-bold tracking-widest text-primary uppercase">
              JOURNAL & MOMENTS
            </p>
          </div>
          <h1 className="text-xl font-black tracking-tight sm:mt-2 sm:text-3xl">
            데이트 일기장
          </h1>
          <p className="mt-1 hidden text-xs font-medium text-muted sm:block sm:text-sm">
            혼자 간직하는 개인 기록과 연인과 함께 쓰는 공유 데이트 일기를 영역별로 나누어 기록합니다.
          </p>
        </div>

        {/* 2-Tab Segmented Switcher with Sliding Indicator */}
        <div
          role="tablist"
          aria-label="일기장 보기 전환"
          className="relative grid w-full grid-cols-2 rounded-md border border-line bg-surface-subtle p-1 sm:w-auto sm:min-w-[320px]"
        >
          <span
            aria-hidden="true"
            style={{
              transform: `translateX(${activeTab === "write" ? 100 : 0}%)`,
            }}
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-sm border border-line/80 bg-surface shadow-2xs transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
          />

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "feed"}
            onClick={() => setActiveTab("feed")}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-sm px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "feed"
                ? "text-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            <BookOpenText
              className={`h-3.5 w-3.5 ${
                activeTab === "feed" ? "text-primary" : "text-muted"
              }`}
            />
            <span>추억 아카이브</span>
            <span className="rounded-xs bg-surface-subtle px-1.5 py-0.2 text-[10px] font-extrabold text-muted">
              {diaries.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "write"}
            onClick={handleSelectWriteTab}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-sm px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === "write"
                ? "text-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            <PenLine
              className={`h-3.5 w-3.5 ${
                activeTab === "write" ? "text-primary" : "text-muted"
              }`}
            />
            <span>{editingDiary ? "일기 수정 중" : "오늘의 기록 남기기"}</span>
          </button>
        </div>
      </header>

      {errorMessage && activeTab === "feed" && (
        <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
          {errorMessage}
        </div>
      )}

      {/* TAB 2: Dedicated Write Studio View */}
      {activeTab === "write" ? (
        <section className="rounded-md border border-line bg-surface p-4 shadow-xs sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={cancelComposer}
                aria-label="아카이브로 돌아가기"
                className="flex h-8 w-8 items-center justify-center rounded-sm border border-line bg-surface-subtle text-muted transition-colors hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h2 className="text-base font-black text-foreground sm:text-lg">
                  {editingDiary
                    ? "데이트 일기 수정하기"
                    : "오늘의 데이트 기록 남기기"}
                </h2>
                <p className="text-xs text-muted">
                  함께 다녀온 코스를 연결하고 기억하고 싶은 장면과 사진을 담아보세요.
                </p>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="mt-4 rounded-sm border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
              {errorMessage}
            </div>
          )}

          {/* 12-Column Compose Studio */}
          <div className="mt-5 grid items-start gap-6 lg:grid-cols-12">
            {/* Left: Main Writing Form */}
            <div className="space-y-4 lg:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="diary-date-input"
                    className="block text-xs font-bold text-foreground"
                  >
                    데이트 날짜
                  </label>
                  <DatePickerField
                    id="diary-date-input"
                    value={dateAt}
                    onChange={setDateAt}
                    allowClear={false}
                  />
                </div>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-foreground">
                    함께 다녀온 코스 연결{" "}
                    <span className="font-normal text-muted">(선택)</span>
                  </span>
                  <select
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="w-full rounded-sm border border-line bg-background px-3.5 py-2.5 text-xs font-bold text-foreground outline-none transition-colors focus:border-primary"
                  >
                    <option value="">연결할 코스 없음</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.title} ({course.placeCount}곳)
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Visibility Scope Selector: PERSONAL vs SHARED */}
              <div className="space-y-2 rounded-sm border border-line/80 bg-surface-subtle/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    일기 공개 영역
                  </span>
                  {!isCoupleConnected && (
                    <Link
                      href="/together"
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      커플 연결 시 공유 일기 가능 →
                    </Link>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={
                      Boolean(
                        editingDiary &&
                          user &&
                          editingDiary.authorId !== user.id,
                      )
                    }
                    onClick={() => setVisibility("PERSONAL")}
                    className={`flex items-start gap-2.5 rounded-sm border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                      visibility === "PERSONAL"
                        ? "border-primary bg-surface ring-1 ring-primary/25"
                        : "border-line bg-background text-muted hover:text-foreground"
                    }`}
                  >
                    <Lock
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        visibility === "PERSONAL" ? "text-primary" : "text-muted"
                      }`}
                    />
                    <div>
                      <p className="text-xs font-extrabold text-foreground">
                        개인 일기 (혼자 기록)
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {editingDiary && user && editingDiary.authorId !== user.id
                          ? "원작성자만 개인 일기로 전환할 수 있습니다."
                          : "연결 상태와 관계없이 나만 볼 수 있습니다."}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!isCoupleConnected}
                    onClick={() => setVisibility("SHARED")}
                    className={`flex items-start gap-2.5 rounded-sm border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                      visibility === "SHARED"
                        ? "border-primary bg-surface ring-1 ring-primary/25"
                        : "border-line bg-background text-muted hover:text-foreground"
                    }`}
                  >
                    <HeartHandshake
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        visibility === "SHARED" ? "text-primary" : "text-muted"
                      }`}
                    />
                    <div>
                      <p className="text-xs font-extrabold text-foreground">
                        공유 일기 (연인과 함께)
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {isCoupleConnected
                          ? `${coupleSummary?.partnerNickname ?? "연인"}님과 함께 보고 기록합니다.`
                          : "커플 연결 후 선택할 수 있습니다."}
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="diary-title-input"
                    className="text-xs font-bold text-foreground"
                  >
                    일기 제목
                  </label>
                  <span className="text-[11px] text-muted">
                    {title.length}/100
                  </span>
                </div>
                <input
                  id="diary-title-input"
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="오늘 데이트에서 가장 기억에 남은 제목을 적어보세요"
                  className="w-full rounded-sm border border-line bg-background px-4 py-2.5 text-sm font-extrabold text-foreground outline-none transition-colors focus:border-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="diary-content-textarea"
                  className="block text-xs font-bold text-foreground"
                >
                  오늘의 감상
                </label>
                <textarea
                  id="diary-content-textarea"
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="가장 좋았던 장소, 나눴던 대화, 기억하고 싶은 장면을 자유롭게 적어보세요."
                  className="w-full resize-y rounded-sm border border-line bg-background p-4 text-xs leading-relaxed text-foreground outline-none transition-colors focus:border-primary sm:text-sm"
                />
              </div>
            </div>

            {/* Right: Photo Attachment Studio */}
            <DiaryPhotoAttachmentPanel
              imageUrls={imageUrls}
              onChangeImages={setImageUrls}
              onError={setErrorMessage}
              isProcessingChange={setIsPhotoProcessing}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
            <button
              type="button"
              onClick={cancelComposer}
              className="rounded-sm border border-line bg-background px-4 py-2 text-xs font-bold text-muted transition-colors hover:text-foreground"
            >
              아카이브 목록으로 돌아가기
            </button>
            <button
              type="button"
              disabled={isSaving || isPhotoProcessing}
              onClick={() => void handleSaveDiary()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-6 py-2.5 text-xs font-extrabold text-white shadow-2xs transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {isSaving || isPhotoProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PenLine className="h-3.5 w-3.5" />
              )}
              <span>
                {isPhotoProcessing
                  ? "사진 첨부 중..."
                  : editingDiary
                    ? "수정 완료"
                    : "일기 저장하기"}
              </span>
            </button>
          </div>
        </section>
      ) : (
        /* TAB 1: Editorial Archive Grid Feed (Split into Personal vs Shared Areas) */
        <div className="space-y-4 sm:space-y-5">
          {/* Mobile Compact 2-Column Segmented Switcher */}
          <div className="grid grid-cols-2 gap-1.5 rounded-md bg-surface-subtle p-1 sm:hidden">
            <button
              type="button"
              onClick={() => {
                setAreaTab("PERSONAL");
                setFilterMode("ALL");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-extrabold transition-colors ${
                areaTab === "PERSONAL"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted"
              }`}
            >
              <Lock className={`h-3.5 w-3.5 ${areaTab === "PERSONAL" ? "text-primary" : "text-muted"}`} />
              <span>개인 일기</span>
              <span className="text-[11px] font-black text-primary">{areaCounts.personal}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAreaTab("SHARED");
                setFilterMode("ALL");
              }}
              className={`flex items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-extrabold transition-colors ${
                areaTab === "SHARED"
                  ? "bg-surface text-foreground shadow-2xs"
                  : "text-muted"
              }`}
            >
              <HeartHandshake className={`h-3.5 w-3.5 ${areaTab === "SHARED" ? "text-primary" : "text-muted"}`} />
              <span>공유 일기</span>
              <span className="text-[11px] font-black text-primary">{areaCounts.shared}</span>
            </button>
          </div>

          {/* Desktop/Tablet Personal vs Shared Area Cards */}
          <div className="hidden grid-cols-2 gap-3 sm:grid">
            <button
              type="button"
              onClick={() => {
                setAreaTab("PERSONAL");
                setFilterMode("ALL");
              }}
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
                    혼자 기록하는 개인 일기
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    커플 연결 여부와 상관없이 나만 열람할 수 있어요
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-xs bg-surface-subtle px-2.5 py-1 text-xs font-black text-foreground">
                {areaCounts.personal}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAreaTab("SHARED");
                setFilterMode("ALL");
              }}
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
                    함께 기록하는 공유 일기
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {isCoupleConnected
                      ? `${coupleSummary?.partnerNickname ?? "연인"}님과 공유 · 해제 시 30일 후 삭제`
                      : "커플 연결 시 활성화 · 해제 후 30일 내 재연결 시 복구"}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-xs bg-surface-subtle px-2.5 py-1 text-xs font-black text-foreground">
                {areaCounts.shared}
              </span>
            </button>
          </div>

          {/* Summary & Filter Toolbar */}
          {hasLoaded && areaDiaries.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterMode("ALL")}
                  className={`rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${
                    filterMode === "ALL"
                      ? "bg-surface-dark text-white"
                      : "bg-surface-subtle text-muted hover:text-foreground"
                  }`}
                >
                  전체 보기 ({areaDiaries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("WITH_PHOTO")}
                  className={`inline-flex items-center gap-1 rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${
                    filterMode === "WITH_PHOTO"
                      ? "bg-surface-dark text-white"
                      : "bg-surface-subtle text-muted hover:text-foreground"
                  }`}
                >
                  <ImageIcon className="h-3 w-3" />
                  <span>사진 기록 ({stats.photoCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("WITH_COURSE")}
                  className={`inline-flex items-center gap-1 rounded-sm px-3 py-1.5 text-xs font-bold transition-colors ${
                    filterMode === "WITH_COURSE"
                      ? "bg-surface-dark text-white"
                      : "bg-surface-subtle text-muted hover:text-foreground"
                  }`}
                >
                  <Route className="h-3 w-3" />
                  <span>코스 연결 ({stats.courseCount})</span>
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-muted">
                <button
                  type="button"
                  onClick={() => openNewComposer()}
                  className="inline-flex items-center gap-1 rounded-sm bg-primary-soft px-3 py-1.5 text-xs font-extrabold text-primary transition-colors hover:bg-primary hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>새 기록 남기기</span>
                </button>
              </div>
            </div>
          )}

          {/* Grid Feed Body */}
          {!hasLoaded ? (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-md border border-line bg-surface p-10">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
              <p className="mt-3 text-xs font-bold text-muted">
                데이트 일기장을 불러오고 있어요...
              </p>
            </div>
          ) : areaTab === "SHARED" && !isCoupleConnected ? (
            <AuthGateCard
              dashed
              icon={<HeartHandshake className="h-5 w-5" />}
              title={
                coupleSummary?.pendingReconnectPartnerNickname
                  ? "커플 연결이 해제되어 공유 일기가 보관 중이에요"
                  : "커플 연결 후 공유 일기장을 이용할 수 있어요"
              }
              description={
                coupleSummary?.pendingReconnectPartnerNickname &&
                coupleSummary?.pendingReconnectPurgeAt
                  ? `${coupleSummary.pendingReconnectPartnerNickname}님과 함께 작성했던 공유 일기는 ${new Intl.DateTimeFormat(
                      "ko-KR",
                      {
                        timeZone: "Asia/Seoul",
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                      },
                    ).format(
                      new Date(coupleSummary.pendingReconnectPurgeAt),
                    )}까지 30일간 보관된 후 영구 삭제됩니다. 그전에 다시 연결하면 지워지지 않고 복구됩니다.`
                  : "우리 둘의 스페이스에서 초대 코드로 연결하면 함께 데이트 일기를 작성하고 공유할 수 있습니다."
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
                    onClick={() => openNewComposer("PERSONAL")}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-subtle"
                  >
                    <Lock className="h-3.5 w-3.5 text-primary" />
                    <span>개인 일기 작성하기</span>
                  </button>
                </div>
              }
            />
          ) : areaDiaries.length === 0 ? (
            <AuthGateCard
              dashed
              icon={<CalendarHeart className="h-5 w-5" />}
              title={
                areaTab === "SHARED"
                  ? "아직 함께 작성한 공유 일기가 없어요"
                  : "아직 작성한 개인 일기가 없어요"
              }
              description={
                areaTab === "SHARED"
                  ? "연인과 다녀온 데이트 코스를 연결해 첫 번째 공유 기록을 남겨보세요!"
                  : "나만 간직하고 싶은 데이트 메모나 감상을 편하게 남겨보세요!"
              }
              actions={
                <button
                  type="button"
                  onClick={() => openNewComposer(areaTab)}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-primary-hover"
                >
                  <PenLine className="h-3.5 w-3.5" />
                  <span>
                    {areaTab === "SHARED" ? "첫 공유 일기 작성하기" : "첫 개인 일기 작성하기"}
                  </span>
                </button>
              }
            />
          ) : filteredDiaries.length === 0 ? (
            <div className="rounded-md border border-line bg-surface p-10 text-center">
              <p className="text-sm font-black text-foreground">
                선택한 조건에 맞는 일기가 없어요
              </p>
              <button
                type="button"
                onClick={() => setFilterMode("ALL")}
                className="mt-3 rounded-sm border border-line bg-surface-subtle px-4 py-1.5 text-xs font-bold text-foreground hover:border-primary/40"
              >
                전체 일기 보기
              </button>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredDiaries.map((entry) => {
                const linkedTitle =
                  entry.courseId !== null
                    ? (courseTitleMap.get(entry.courseId) ??
                      `데이트 코스 #${entry.courseId}`)
                    : null;
                const previewImages = entry.imageUrls.slice(0, 3);
                const extraImageCount = Math.max(0, entry.imageUrls.length - 3);

                return (
                  <article
                    key={entry.id}
                    className="group flex h-[296px] flex-col overflow-hidden rounded-md border border-line bg-surface shadow-xs transition-all duration-150 hover:border-foreground/25 hover:shadow-md"
                  >
                    {/* Uniform Compact Card Header */}
                    <Link
                      href={`/diaries/${entry.id}`}
                      className="flex shrink-0 items-center justify-between border-b border-line/70 bg-surface-subtle/65 px-5 py-3.5 text-left transition-colors group-hover:bg-surface-subtle"
                    >
                      <div className="inline-flex items-center gap-2 text-xs font-extrabold text-primary">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarHeart className="h-3.5 w-3.5" />
                          <span>{formatDiaryDateDisplay(entry.dateAt)}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-xs bg-surface px-1.5 py-0.5 text-[10px] font-bold text-muted">
                          {resolveDiaryVisibility(entry) === "SHARED" ? (
                            <>
                              <HeartHandshake className="h-2.5 w-2.5 text-primary" />
                              <span>공유</span>
                            </>
                          ) : (
                            <>
                              <Lock className="h-2.5 w-2.5" />
                              <span>개인</span>
                            </>
                          )}
                        </span>
                      </div>
                      {entry.imageUrls.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted">
                          <ImageIcon className="h-3 w-3" />
                          <span>사진 {entry.imageUrls.length}장</span>
                        </span>
                      ) : (
                        <Quote className="h-4 w-4 text-muted/40" />
                      )}
                    </Link>

                    {/* Uniform Fixed-Height Card Body */}
                    <div className="flex min-h-0 flex-1 flex-col justify-between p-5">
                      <div className="min-h-0">
                        {entry.courseId !== null && linkedTitle && (
                          <div className="mb-2 flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/courses/${entry.courseId}`}
                              className="inline-flex max-w-full items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-0.5 text-[10px] font-bold text-foreground transition-colors hover:bg-primary-soft hover:text-primary"
                            >
                              <Route className="h-3 w-3 shrink-0 text-primary" />
                              <span className="truncate">{linkedTitle}</span>
                            </Link>
                          </div>
                        )}

                        <Link
                          href={`/diaries/${entry.id}`}
                          className="block w-full text-left"
                        >
                          <h2 className="line-clamp-1 text-base font-black tracking-tight text-foreground transition-colors group-hover:text-primary sm:text-lg">
                            {entry.title}
                          </h2>
                          <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-muted">
                            {entry.content}
                          </p>
                        </Link>
                      </div>

                      <div className="mt-3 space-y-3">
                        {/* Compact Photo Thumbnail Row (up to 3 + '+N' indicator on 3rd) */}
                        {previewImages.length > 0 && (
                          <Link
                            href={`/diaries/${entry.id}`}
                            className="flex items-center gap-2"
                          >
                            {previewImages.map((imgUrl, idx) => {
                              const isLastWithMore =
                                idx === 2 && extraImageCount > 0;
                              return (
                                <div
                                  key={`${entry.id}-thumb-${idx}`}
                                  className="relative h-14 w-14 shrink-0 overflow-hidden rounded-sm border border-line bg-surface-subtle"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={imgUrl}
                                    alt={`${entry.title} 사진 ${idx + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                  />
                                  {isLastWithMore && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-xs font-extrabold text-white backdrop-blur-[1px]">
                                      +{extraImageCount}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </Link>
                        )}

                        {/* Card Footer Actions */}
                        <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-3">
                          <Link
                            href={`/diaries/${entry.id}`}
                            className="inline-flex items-center gap-1 text-xs font-extrabold text-primary transition-transform hover:translate-x-0.5"
                          >
                            <span>읽기</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditComposer(entry)}
                              className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-muted transition-colors hover:text-foreground"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>수정</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => void handleDeleteDiary(entry)}
                              className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-1 text-[11px] font-bold text-muted transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>삭제</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
