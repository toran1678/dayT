"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  Loader2,
  Lock,
  Maximize2,
  Pencil,
  PenLine,
  Route,
  Trash2,
  X,
} from "lucide-react";
import { DatePickerField } from "@/components/ui/DatePickerField";
import { useAuth } from "@/features/auth/AuthContext";
import { fetchMyCourses } from "@/features/courses/courses-api";
import { ApiError } from "@/shared/api/client";
import { useModalScrollLock } from "@/shared/ui/useModalScrollLock";
import type {
  CourseListItem,
  DiaryDetail,
  DiaryUpsertRequest,
  DiaryVisibility,
} from "@/shared/api/types";
import {
  deleteDiaryApi,
  fetchDiaryDetailApi,
  updateDiaryApi,
} from "./diaries-api";
import { formatDiaryDateDisplay } from "./diary-utils";
import { DiaryPhotoAttachmentPanel } from "./DiaryPhotoAttachmentPanel";

interface DiaryDetailClientViewProps {
  diaryId: number;
}

export function DiaryDetailClientView({ diaryId }: DiaryDetailClientViewProps) {
  const router = useRouter();
  const { user, isInitializing, openLoginModal, authenticatedFetch } =
    useAuth();

  const isValidDiaryId = Number.isInteger(diaryId) && diaryId > 0;

  const [diary, setDiary] = useState<DiaryDetail | null>(null);
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [dateAt, setDateAt] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [visibility, setVisibility] = useState<DiaryVisibility>("PERSONAL");
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [isPhotoProcessing, setIsPhotoProcessing] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  useModalScrollLock(lightboxIndex !== null);

  useEffect(() => {
    if (lightboxIndex === null || !diary || diary.imageUrls.length === 0) {
      return;
    }
    const total = diary.imageUrls.length;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowLeft" && total > 1) {
        setLightboxIndex((prev) =>
          prev === null ? 0 : (prev - 1 + total) % total,
        );
      } else if (e.key === "ArrowRight" && total > 1) {
        setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % total));
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, diary]);

  useEffect(() => {
    if (!isValidDiaryId || isInitializing || !user) {
      return;
    }
    let active = true;
    async function loadDetail() {
      try {
        const [detail, courseList] = await Promise.all([
          fetchDiaryDetailApi(authenticatedFetch, diaryId),
          fetchMyCourses(authenticatedFetch).catch(() => [] as CourseListItem[]),
        ]);
        if (!active) return;
        setDiary(detail);
        setCourses(courseList);
        setErrorMessage(null);
      } catch (err) {
        if (!active) return;
        setErrorMessage(
          err instanceof ApiError
            ? err.message
            : "일기 상세 정보를 불러오지 못했습니다.",
        );
      } finally {
        if (active) setHasLoaded(true);
      }
    }
    void loadDetail();
    return () => {
      active = false;
    };
  }, [isValidDiaryId, diaryId, isInitializing, user, authenticatedFetch]);

  const linkedCourseTitle = useMemo(() => {
    if (!diary || diary.courseId === null) return null;
    const match = courses.find((c) => c.id === diary.courseId);
    return match ? match.title : `데이트 코스 #${diary.courseId}`;
  }, [diary, courses]);

  function enterEditMode() {
    if (!diary) return;
    setDateAt(diary.dateAt);
    setTitle(diary.title);
    setContent(diary.content);
    setSelectedCourseId(diary.courseId !== null ? String(diary.courseId) : "");
    setVisibility(
      diary.visibility === "SHARED" || diary.visibility === "PERSONAL"
        ? diary.visibility
        : diary.coupleId !== null
          ? "SHARED"
          : "PERSONAL",
    );
    setImageUrls(diary.imageUrls);
    setErrorMessage(null);
    setIsEditing(true);
  }

  async function handleSaveEdit() {
    if (!diary) return;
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
      dateAt,
      title: title.trim(),
      content: content.trim(),
      courseId: selectedCourseId ? Number(selectedCourseId) : null,
      visibility,
      imageUrls,
    };

    try {
      const updated = await updateDiaryApi(
        authenticatedFetch,
        diary.id,
        payload,
      );
      setDiary(updated);
      setIsEditing(false);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "일기를 수정하는 중 오류가 발생했습니다.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!diary) return;
    if (!window.confirm(`'${diary.title}' 일기를 삭제하시겠어요?`)) {
      return;
    }
    setIsDeleting(true);
    try {
      await deleteDiaryApi(authenticatedFetch, diary.id);
      router.push("/diaries");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "일기 삭제 중 오류가 발생했습니다.",
      );
      setIsDeleting(false);
    }
  }

  if (!isValidDiaryId) {
    return (
      <div className="rounded-md border border-line bg-surface p-10 text-center">
        <p className="text-sm font-black text-foreground">
          잘못된 일기 경로입니다.
        </p>
        <Link
          href="/diaries"
          className="mt-4 inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface-subtle px-4 py-2 text-xs font-bold text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>일기장 목록으로 돌아가기</span>
        </Link>
      </div>
    );
  }

  if (!isInitializing && !user) {
    return (
      <div className="rounded-md border border-line bg-surface p-10 text-center">
        <p className="text-base font-black text-foreground">
          일기를 조회하려면 로그인이 필요합니다.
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

  if (!hasLoaded || isInitializing) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center rounded-md border border-line bg-surface p-10">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
        <p className="mt-3 text-xs font-bold text-muted">
          데이트 일기를 불러오고 있어요...
        </p>
      </div>
    );
  }

  if (!diary) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50/75 p-8 text-center dark:border-red-900/50 dark:bg-red-950/30">
        <p className="text-sm font-extrabold text-red-600 dark:text-red-400">
          {errorMessage ?? "요청한 일기를 찾을 수 없습니다."}
        </p>
        <Link
          href="/diaries"
          className="mt-4 inline-flex items-center gap-1.5 rounded-sm bg-surface-dark px-4 py-2 text-xs font-bold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>일기장 목록으로 돌아가기</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/diaries"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-muted transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>일기장 목록</span>
        </Link>

        {!isEditing && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={enterEditMode}
              className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-foreground transition-colors hover:border-foreground/35"
            >
              <Pencil className="h-3.5 w-3.5 text-primary" />
              <span>수정하기</span>
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-4 py-2 text-xs font-bold text-muted transition-colors hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:hover:border-red-800/70 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>삭제</span>
            </button>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-600 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-400">
          {errorMessage}
        </div>
      )}

      {isEditing ? (
        <section className="rounded-md border border-line bg-surface p-6 shadow-xs sm:p-8">
          <div className="border-b border-line/70 pb-4">
            <h1 className="text-lg font-black text-foreground">
              데이트 일기 수정
            </h1>
            <p className="mt-0.5 text-xs text-muted">
              내용이나 첨부 사진을 수정하고 저장하세요.
            </p>
          </div>

          <div className="mt-5 grid items-start gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="edit-diary-date-input"
                    className="block text-xs font-bold text-foreground"
                  >
                    데이트 날짜
                  </label>
                  <DatePickerField
                    id="edit-diary-date-input"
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

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-foreground">
                  일기 공개 영역
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={Boolean(user && diary.authorId !== user.id)}
                    onClick={() => setVisibility("PERSONAL")}
                    className={`flex items-center justify-center gap-1.5 rounded-sm border py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                      visibility === "PERSONAL"
                        ? "border-primary bg-primary-soft/60 text-primary"
                        : "border-line bg-background text-muted hover:text-foreground"
                    }`}
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>개인 일기</span>
                  </button>
                  <button
                    type="button"
                    disabled={!user?.coupleId}
                    onClick={() => setVisibility("SHARED")}
                    className={`flex items-center justify-center gap-1.5 rounded-sm border py-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                      visibility === "SHARED"
                        ? "border-primary bg-primary-soft/60 text-primary"
                        : "border-line bg-background text-muted hover:text-foreground"
                    }`}
                  >
                    <HeartHandshake className="h-3.5 w-3.5" />
                    <span>공유 일기</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="edit-diary-title"
                    className="text-xs font-bold text-foreground"
                  >
                    일기 제목
                  </label>
                  <span className="text-[11px] text-muted">
                    {title.length}/100
                  </span>
                </div>
                <input
                  id="edit-diary-title"
                  type="text"
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-sm border border-line bg-background px-4 py-2.5 text-sm font-extrabold text-foreground outline-none transition-colors focus:border-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-diary-content"
                  className="block text-xs font-bold text-foreground"
                >
                  오늘의 감상
                </label>
                <textarea
                  id="edit-diary-content"
                  rows={10}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full resize-y rounded-sm border border-line bg-background p-4 text-sm leading-relaxed text-foreground outline-none transition-colors focus:border-primary"
                />
              </div>
            </div>

            <DiaryPhotoAttachmentPanel
              imageUrls={imageUrls}
              onChangeImages={setImageUrls}
              onError={setErrorMessage}
              isProcessingChange={setIsPhotoProcessing}
              emptyHintText="사진을 첨부하지 않아도 일기로 저장됩니다."
            />
          </div>

          <div className="mt-6 flex items-center justify-end gap-2 border-t border-line/70 pt-4">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="rounded-sm border border-line bg-background px-4 py-2 text-xs font-bold text-muted transition-colors hover:text-foreground"
            >
              취소
            </button>
            <button
              type="button"
              disabled={isSaving || isPhotoProcessing}
              onClick={() => void handleSaveEdit()}
              className="inline-flex items-center gap-1.5 rounded-sm bg-primary px-6 py-2 text-xs font-extrabold text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {isSaving || isPhotoProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PenLine className="h-3.5 w-3.5" />
              )}
              <span>{isPhotoProcessing ? "사진 첨부 중..." : "수정 완료"}</span>
            </button>
          </div>
        </section>
      ) : (
        <article className="rounded-md border border-line bg-surface p-6 shadow-xs sm:p-10">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-primary">
              <CalendarHeart className="h-4 w-4" />
              <span>{formatDiaryDateDisplay(diary.dateAt)}</span>
            </span>

            <span className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-2.5 py-0.5 text-[11px] font-bold text-foreground">
              {(diary.visibility ?? (diary.coupleId !== null ? "SHARED" : "PERSONAL")) ===
              "SHARED" ? (
                <>
                  <HeartHandshake className="h-3 w-3 text-primary" />
                  <span>공유 일기</span>
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3 text-muted" />
                  <span>개인 일기</span>
                </>
              )}
            </span>

            {diary.courseId !== null && linkedCourseTitle && (
              <Link
                href={`/courses/${diary.courseId}`}
                className="inline-flex items-center gap-1 rounded-xs bg-surface-subtle px-3 py-0.5 text-xs font-bold text-foreground transition-colors hover:bg-primary-soft hover:text-primary"
              >
                <Route className="h-3.5 w-3.5 text-primary" />
                <span>{linkedCourseTitle}</span>
              </Link>
            )}
          </div>

          <h1 className="mt-4 text-2xl font-black tracking-tight text-foreground sm:text-3xl">
            {diary.title}
          </h1>

          <div className="mt-6 border-t border-line/70 pt-6">
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/90 sm:text-base sm:leading-loose">
              {diary.content}
            </p>
          </div>

          {diary.imageUrls.length > 0 && (
            <div className="mt-8 border-t border-line/60 pt-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {diary.imageUrls.map((url, idx) => (
                  <button
                    key={`detail-${diary.id}-img-${idx}`}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    aria-label={`${diary.title} 사진 ${idx + 1} 크게 보기`}
                    className="group relative h-20 w-20 shrink-0 cursor-zoom-in overflow-hidden rounded-sm border border-line bg-surface-subtle transition-all hover:border-primary/50 sm:h-24 sm:w-24"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`${diary.title} 사진 ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    <span className="pointer-events-none absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-xs bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </article>
      )}

      {lightboxIndex !== null && diary.imageUrls[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${diary.title} 사진 확대 보기`}
          className="fixed inset-0 z-[80] flex flex-col bg-black/92 text-white select-none animate-in fade-in duration-150"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="flex items-center justify-between px-4 py-3 sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs font-bold text-white/85">
              {lightboxIndex + 1} / {diary.imageUrls.length}
            </span>
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label="확대 보기 닫기"
              className="flex h-9 w-9 items-center justify-center rounded-sm bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="relative flex flex-1 items-center justify-center p-4 sm:p-8">
            {diary.imageUrls.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const total = diary.imageUrls.length;
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev - 1 + total) % total,
                  );
                }}
                aria-label="이전 사진"
                className="absolute left-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 sm:left-6"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={diary.imageUrls[lightboxIndex]}
              alt={`${diary.title} 사진 ${lightboxIndex + 1}`}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[82dvh] max-w-full rounded-sm object-contain shadow-2xl"
            />

            {diary.imageUrls.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const total = diary.imageUrls.length;
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev + 1) % total,
                  );
                }}
                aria-label="다음 사진"
                className="absolute right-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 sm:right-6"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

