"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageIcon,
  Loader2,
  MapPin,
  Maximize2,
  MessageSquareQuote,
  PartyPopper,
  Phone,
  Plus,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { PlaceCategoryGroup, PlaceDetail } from "@/shared/api/types";
import type { PlacePhotoItem } from "@/app/api/place-photos/route";
import type { PlaceReviewItem } from "@/app/api/place-reviews/route";

const CATEGORY_KO_LABELS: Record<PlaceCategoryGroup, string> = {
  RESTAURANT: "음식점",
  CAFE: "카페",
  EXHIBITION: "전시 · 문화",
  ACTIVITY: "공방 · 액티비티",
  PARK: "공원 · 산책",
  ETC: "스팟",
};

function formatFestivalStatus(startDate?: string | null, endDate?: string | null) {
  if (!startDate || !endDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);

  if (end < today) {
    return { status: "ended", label: "종료된 행사", badgeBg: "bg-zinc-200 text-zinc-600" };
  }
  if (start <= today && end >= today) {
    const diffDays = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return {
      status: "active",
      label: diffDays === 0 ? "오늘 종료!" : `진행 중 (D-${diffDays})`,
      badgeBg: "bg-pink-500 text-white",
    };
  }
  const diffDays = Math.ceil((start.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return {
    status: "upcoming",
    label: `D-${diffDays} 개최 예정`,
    badgeBg: "bg-purple-600 text-white",
  };
}

function KakaoSymbol() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0.5 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9 1.5C4.30558 1.5 0.5 4.44729 0.5 8.08297C0.5 10.4272 2.08074 12.4856 4.46289 13.6498L3.45577 17.3455C3.36686 17.6718 3.73936 17.9317 4.02472 17.7418L8.43572 14.8058C8.62217 14.8191 8.81036 14.8259 9 14.8259C13.6944 14.8259 17.5 11.8786 17.5 8.08297C17.5 4.44729 13.6944 1.5 9 1.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

interface PlaceSpotlightCardProps {
  place: PlaceDetail;
  orderNumber?: number;
  isSelectedInDraft: boolean;
  onToggleDraft: (place: PlaceDetail) => void;
  onClose?: () => void;
}

export function PlaceSpotlightCard({
  place,
  isSelectedInDraft,
  onToggleDraft,
  onClose,
}: PlaceSpotlightCardProps) {
  const [photos, setPhotos] = useState<PlacePhotoItem[]>([]);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(true);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [reviews, setReviews] = useState<PlaceReviewItem[]>([]);
  const [reviewHighlights, setReviewHighlights] = useState<string[]>([]);
  const touchStartXRef = useRef<number | null>(null);

  const festivalStatus = useMemo(
    () => formatFestivalStatus(place.eventStartDate, place.eventEndDate),
    [place.eventStartDate, place.eventEndDate],
  );

  const kakaoMapUrl = useMemo(() => {
    if (place.placeUrl && place.placeUrl.includes("kakao.com")) {
      return place.placeUrl;
    }
    const tokens = place.address.split(/\s+/).filter(Boolean);
    const district = tokens.length >= 2 ? tokens[1] : "";
    const query =
      place.name.length <= 4 && district
        ? `${district} ${place.name}`
        : place.name;
    return `https://map.kakao.com/link/search/${encodeURIComponent(query)}`;
  }, [place.placeUrl, place.name, place.address]);

  useEffect(() => {
    let active = true;

    async function loadPhotos() {
      setIsLoadingPhotos(true);
      setPhotos([]);
      setSelectedPhotoIdx(0);
      setFailedUrls({});
      try {
        const initialPhotos: PlacePhotoItem[] = [];
        if (place.thumbnailUrl) {
          initialPhotos.push({
            url: place.thumbnailUrl,
            thumbnailUrl: place.thumbnailUrl,
            source: "TOUR_API",
          });
        }

        const params = new URLSearchParams({
          name: place.name,
          address: place.address,
          category: place.categoryGroup,
        });
        if (place.foodCategory) {
          params.set("foodCategory", place.foodCategory);
        }
        if (place.subCategory) {
          params.set("subCategory", place.subCategory);
        }
        if (place.placeUrl) {
          params.set("placeUrl", place.placeUrl);
        }
        if (
          typeof place.latitude === "number" &&
          typeof place.longitude === "number"
        ) {
          params.set("lat", String(place.latitude));
          params.set("lng", String(place.longitude));
        }

        const res = await fetch(`/api/place-photos?${params.toString()}`);

        if (!active) return;

        if (res.ok) {
          const data = (await res.json()) as { photos?: PlacePhotoItem[] };
          if (active && Array.isArray(data.photos) && data.photos.length > 0) {
            setPhotos([...initialPhotos, ...data.photos]);
            return;
          }
        }
        setPhotos(initialPhotos);
      } catch {
        // Empty state handled cleanly when no verified photo exists
      } finally {
        if (active) {
          setIsLoadingPhotos(false);
        }
      }
    }

    async function loadReviews() {
      setReviews([]);
      setReviewHighlights([]);
      try {
        const params = new URLSearchParams({
          name: place.name,
          address: place.address,
          category: place.categoryGroup,
        });
        if (place.foodCategory) {
          params.set("foodCategory", place.foodCategory);
        }
        if (place.subCategory) {
          params.set("subCategory", place.subCategory);
        }
        if (place.placeUrl) {
          params.set("placeUrl", place.placeUrl);
        }
        if (
          typeof place.latitude === "number" &&
          typeof place.longitude === "number"
        ) {
          params.set("lat", String(place.latitude));
          params.set("lng", String(place.longitude));
        }
        const res = await fetch(`/api/place-reviews?${params.toString()}`);
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          reviews?: PlaceReviewItem[];
          highlights?: string[];
        };
        if (!active) return;
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setReviewHighlights(
          Array.isArray(data.highlights) ? data.highlights : [],
        );
      } catch {
        // Ignore review fetch failures
      }
    }

    void loadPhotos();
    void loadReviews();
    return () => {
      active = false;
    };
  }, [
    place.id,
    place.name,
    place.address,
    place.categoryGroup,
    place.foodCategory,
    place.subCategory,
    place.thumbnailUrl,
    place.externalPlaceId,
    place.placeUrl,
    place.latitude,
    place.longitude,
  ]);

  const visiblePhotos = useMemo(
    () =>
      photos.filter(
        (photo) =>
          !(
            failedUrls[photo.url] &&
            (!photo.thumbnailUrl || failedUrls[photo.thumbnailUrl])
          ),
      ),
    [photos, failedUrls],
  );

  const safeSelectedIdx = Math.min(
    selectedPhotoIdx,
    Math.max(visiblePhotos.length - 1, 0),
  );
  const activePhoto = visiblePhotos[safeSelectedIdx];

  const resolvePhotoUrl = (photo: PlacePhotoItem | undefined): string | null => {
    if (!photo) return null;
    if (photo.url && !failedUrls[photo.url]) return photo.url;
    if (photo.thumbnailUrl && !failedUrls[photo.thumbnailUrl]) {
      return photo.thumbnailUrl;
    }
    return null;
  };

  const resolvedMainImageUrl = useMemo(
    () => resolvePhotoUrl(activePhoto),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activePhoto, failedUrls],
  );

  useEffect(() => {
    if (!isLightboxOpen || !resolvedMainImageUrl) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsLightboxOpen(false);
      } else if (e.key === "ArrowLeft" && visiblePhotos.length > 1) {
        setSelectedPhotoIdx((idx) =>
          idx > 0 ? idx - 1 : visiblePhotos.length - 1,
        );
      } else if (e.key === "ArrowRight" && visiblePhotos.length > 1) {
        setSelectedPhotoIdx((idx) =>
          idx < visiblePhotos.length - 1 ? idx + 1 : 0,
        );
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLightboxOpen, resolvedMainImageUrl, visiblePhotos.length]);

  function handleMainImageError() {
    if (activePhoto) {
      if (activePhoto.url && !failedUrls[activePhoto.url]) {
        setFailedUrls((prev) => ({ ...prev, [activePhoto.url]: true }));
      } else if (
        activePhoto.thumbnailUrl &&
        !failedUrls[activePhoto.thumbnailUrl]
      ) {
        setFailedUrls((prev) => ({
          ...prev,
          [activePhoto.thumbnailUrl]: true,
        }));
      }
    }
  }

  const hasVisiblePhoto = !isLoadingPhotos && Boolean(resolvedMainImageUrl);

  return (
    <>
      <article className="bg-surface text-foreground">
        {/* 1. Food & Store Photo Gallery Hero (or clean Empty State when no verified photo exists) */}
        <div
          className={`group relative aspect-[16/10] sm:aspect-[2/1] max-h-[340px] w-full overflow-hidden ${
            hasVisiblePhoto
              ? "bg-zinc-900"
              : "bg-surface-subtle border-b border-line/70"
          }`}
        >
          {isLoadingPhotos ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface-subtle text-muted">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-[11px] font-bold">
                가게 & 음식 사진 불러오는 중...
              </span>
            </div>
          ) : resolvedMainImageUrl ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => setIsLightboxOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsLightboxOpen(true);
                }
              }}
              aria-label={`${place.name} 이미지 크게 보기`}
              className="relative h-full w-full cursor-zoom-in outline-none"
            >
              <Image
                src={resolvedMainImageUrl}
                alt={`${place.name} 사진`}
                fill
                unoptimized
                referrerPolicy="no-referrer"
                onError={handleMainImageError}
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
              {/* Gradient Overlay for badges readability */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/35" />

              {/* Left / Right Carousel Buttons */}
              {visiblePhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPhotoIdx((idx) =>
                        idx > 0 ? idx - 1 : visiblePhotos.length - 1,
                      );
                    }}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/80"
                    aria-label="이전 사진"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPhotoIdx((idx) =>
                        idx < visiblePhotos.length - 1 ? idx + 1 : 0,
                      );
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/80"
                    aria-label="다음 사진"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              )}

              {/* Bottom Controls: Full-view hint + Photo count */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-xs bg-black/60 px-2 py-1 text-[10px] font-semibold text-white/95 backdrop-blur-xs">
                  <Maximize2 className="h-2.5 w-2.5" />
                  <span>사진 크게 보기</span>
                </span>
                {visiblePhotos.length > 1 && (
                  <span className="inline-flex items-center gap-1 rounded-xs bg-black/60 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-xs">
                    <ImageIcon className="h-3 w-3" />
                    <span>
                      {safeSelectedIdx + 1} / {visiblePhotos.length}
                    </span>
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-6 pt-8 pb-4 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-sm border border-line/80 bg-surface text-muted shadow-2xs">
                <ImageIcon className="h-4.5 w-4.5" />
              </div>
              <p className="text-xs sm:text-[13px] font-bold text-foreground">
                사진을 찾을 수 없어요
              </p>
              <a
                href={kakaoMapUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-3 py-1.5 text-[11px] font-bold text-foreground shadow-2xs transition hover:border-foreground/30 hover:bg-surface/80"
              >
                <KakaoSymbol />
                <span>카카오맵에서 실제 사진 보기</span>
                <ExternalLink className="h-3 w-3 text-muted" />
              </a>
            </div>
          )}

          {/* Top Floating Badges + Close Button */}
          <div className="pointer-events-none absolute top-3 inset-x-3 z-10 flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-xs bg-surface/92 px-2 py-0.5 text-[11px] font-bold text-foreground shadow-xs backdrop-blur-xs">
                {CATEGORY_KO_LABELS[place.categoryGroup]}
                {place.foodCategory ? ` · ${place.foodCategory}` : ""}
              </span>
              {festivalStatus && (
                <span className={`rounded-xs px-2 py-0.5 text-[10px] font-black shadow-xs backdrop-blur-xs flex items-center gap-1 ${festivalStatus.badgeBg}`}>
                  <PartyPopper className="h-3 w-3" />
                  <span>{festivalStatus.label}</span>
                </span>
              )}
              {place.isIndoor !== null && (
                <span className="rounded-xs bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                  {place.isIndoor ? "실내" : "야외"}
                </span>
              )}
            </div>

            {onClose && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="상세 모달 닫기"
                className="pointer-events-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-sm bg-black/55 text-white backdrop-blur-xs transition hover:bg-black/80"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* 1.1 Photo Thumbnail Strip (aligned to equal left/right body edges) */}
        {visiblePhotos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto border-b border-line/70 px-5 py-2.5 sm:px-6">
            {visiblePhotos.map((photo, idx) => {
              const thumbSrc =
                photo.thumbnailUrl && !failedUrls[photo.thumbnailUrl]
                  ? photo.thumbnailUrl
                  : photo.url;
              return (
                <button
                  key={`${photo.url}-${idx}`}
                  type="button"
                  onClick={() => setSelectedPhotoIdx(idx)}
                  className={`relative h-11 w-15 shrink-0 cursor-pointer overflow-hidden transition-all ${safeSelectedIdx === idx
                      ? "ring-2 ring-primary opacity-100"
                      : "opacity-60 hover:opacity-100"
                    }`}
                >
                  <Image
                    src={thumbSrc}
                    alt={`썸네일 ${idx + 1}`}
                    fill
                    unoptimized
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (thumbSrc && !failedUrls[thumbSrc]) {
                        setFailedUrls((prev) => ({
                          ...prev,
                          [thumbSrc]: true,
                        }));
                      }
                    }}
                    sizes="60px"
                    className="object-cover"
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* 2. Place Main Details (Balanced spacing & equal edges) */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-lg sm:text-xl font-black tracking-tight text-foreground leading-snug break-keep">
                {place.name}
              </h3>
              {place.subCategory && (
                <p className="mt-0.5 text-xs font-semibold text-muted">
                  {place.subCategory}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onToggleDraft(place)}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-3.5 py-2 text-xs font-extrabold transition-all active:scale-[0.98] ${isSelectedInDraft
                  ? "bg-surface-dark text-white"
                  : "bg-primary text-white hover:bg-primary-hover shadow-2xs"
                }`}
            >
              {isSelectedInDraft ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>코스에 담김</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" />
                  <span>코스에 담기</span>
                </>
              )}
            </button>
          </div>

          {/* Festival Schedule Highlight Box */}
          {festivalStatus && (
            <div className="border border-line bg-surface-subtle/60 p-3.5 space-y-2 text-xs text-foreground">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-black text-foreground">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-xs bg-pink-600 text-white shadow-2xs">
                    <PartyPopper className="h-3.5 w-3.5" />
                  </span>
                  <span>행사·축제 안내</span>
                </span>
                <span
                  className={`rounded-xs px-2 py-0.5 text-[10px] font-black ${festivalStatus.badgeBg}`}
                >
                  {festivalStatus.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-foreground font-extrabold">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-muted" />
                <span>
                  행사 일정: {place.eventStartDate} ~ {place.eventEndDate}
                </span>
              </div>
            </div>
          )}

          {/* Structured Address, Phone & Price Meta Rows */}
          <div className="divide-y divide-line/60 border-y border-line/70 text-xs">
            <div className="flex items-start justify-between gap-3 py-2.5">
              <span className="inline-flex shrink-0 items-center gap-1.5 text-muted font-medium">
                <MapPin className="h-3.5 w-3.5" />
                <span>주소</span>
              </span>
              <span className="text-right font-semibold text-foreground break-keep">
                {place.address}
              </span>
            </div>

            {place.phone && (
              <div className="flex items-center justify-between gap-3 py-2.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 text-muted font-medium">
                  <Phone className="h-3.5 w-3.5" />
                  <span>연락처</span>
                </span>
                <a
                  href={`tel:${place.phone.replace(/[^0-9+]/g, "")}`}
                  className="font-semibold text-foreground hover:text-primary transition-colors"
                >
                  {place.phone}
                </a>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-muted font-medium">1인 예상 비용</span>
              <strong className="font-black text-foreground">
                {place.avgPricePerPerson === null
                  ? "가격 미확인"
                  : place.avgPricePerPerson === 0
                    ? "무료"
                    : `약 ${place.avgPricePerPerson.toLocaleString()}원`}
              </strong>
            </div>
          </div>

          {/* Recommended Menus */}
          {place.recommendedMenus.length > 0 && (
            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-foreground">
                <UtensilsCrossed className="h-3 w-3 text-muted" />
                <span>추천 메뉴 · 시그니처</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {place.recommendedMenus.map((menu) => (
                  <span
                    key={menu}
                    className="rounded-xs bg-surface-subtle px-2.5 py-1 text-xs font-semibold text-foreground"
                  >
                    {menu}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Review-extracted Vibe Highlights & Hashtags */}
          {(reviewHighlights.length > 0 || place.hashtags.length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {reviewHighlights.map((hl) => (
                <span
                  key={hl}
                  className="rounded-xs bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary"
                >
                  {hl}
                </span>
              ))}
              {place.hashtags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-xs bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-muted"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Organic Naver Blog Review Snippets (0 LLM tokens, cached) */}
          {reviews.length > 0 && (
            <div className="space-y-2 border-t border-line/70 pt-3">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-foreground">
                  <MessageSquareQuote className="h-3.5 w-3.5 text-primary" />
                  <span>방문자 블로그 후기</span>
                </p>
                <span className="text-[10px] font-medium text-muted">
                  광고·협찬 키워드 제외
                </span>
              </div>
              <div className="divide-y divide-line/60">
                {reviews.map((rev) => (
                  <a
                    key={rev.link}
                    href={rev.link}
                    target="_blank"
                    rel="noreferrer"
                    className="group/rev block py-2 first:pt-0 last:pb-0 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 text-xs font-bold text-foreground group-hover/rev:text-primary group-hover/rev:underline underline-offset-2">
                        {rev.title}
                      </p>
                      <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-muted group-hover/rev:text-primary" />
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                      {rev.excerpt}
                    </p>
                    <p className="mt-1 text-[10px] font-medium text-muted/80">
                      {rev.bloggerName}
                      {rev.postDate ? ` · ${rev.postDate}` : ""}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Kakao Map Detail Link (Sharp square edges, clean Kakao icon without yellow box) */}
          <div className="pt-1">
            <a
              href={kakaoMapUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-none border border-line bg-surface-subtle/60 py-2.5 text-xs sm:text-[13px] font-bold text-foreground transition-colors hover:border-foreground/30 hover:bg-surface-subtle"
            >
              <KakaoSymbol />
              <span>카카오맵 상세 정보 보기</span>
              <ExternalLink className="h-3.5 w-3.5 text-muted" />
            </a>
          </div>
        </div>
      </article>

      {/* Fullscreen Uncropped Image Lightbox (Desktop & Mobile Swipe Support) */}
      {isLightboxOpen && resolvedMainImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${place.name} 전체 이미지 보기`}
          className="fixed inset-0 z-[80] flex flex-col bg-black/95 text-white select-none animate-in fade-in duration-150"
          onClick={() => setIsLightboxOpen(false)}
        >
          {/* Lightbox Top Bar */}
          <div
            className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-white">
                {place.name}
              </p>
              {visiblePhotos.length > 0 && (
                <p className="text-[11px] font-medium text-white/70">
                  {safeSelectedIdx + 1} / {visiblePhotos.length}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              aria-label="전체 이미지 닫기"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-sm bg-white/10 text-white transition hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Center Full-Ratio Image Container */}
          <div
            className="relative flex-1 overflow-hidden px-3 py-2 sm:px-14 sm:py-4"
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null || visiblePhotos.length <= 1) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
              const delta = endX - touchStartXRef.current;
              touchStartXRef.current = null;
              if (Math.abs(delta) >= 45) {
                if (delta < 0) {
                  setSelectedPhotoIdx((idx) =>
                    idx < visiblePhotos.length - 1 ? idx + 1 : 0,
                  );
                } else {
                  setSelectedPhotoIdx((idx) =>
                    idx > 0 ? idx - 1 : visiblePhotos.length - 1,
                  );
                }
              }
            }}
          >
            <div className="relative h-full w-full">
              <Image
                src={resolvedMainImageUrl}
                alt={`${place.name} 전체 사진 ${safeSelectedIdx + 1}`}
                fill
                unoptimized
                referrerPolicy="no-referrer"
                onError={handleMainImageError}
                sizes="100vw"
                className="object-contain"
              />
            </div>

            {visiblePhotos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedPhotoIdx((idx) =>
                      idx > 0 ? idx - 1 : visiblePhotos.length - 1,
                    );
                  }}
                  aria-label="이전 전체 사진"
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 flex h-10 w-10 cursor-pointer items-center justify-center rounded-sm bg-black/60 text-white backdrop-blur-xs transition hover:bg-black/85"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedPhotoIdx((idx) =>
                      idx < visiblePhotos.length - 1 ? idx + 1 : 0,
                    );
                  }}
                  aria-label="다음 전체 사진"
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 flex h-10 w-10 cursor-pointer items-center justify-center rounded-sm bg-black/60 text-white backdrop-blur-xs transition hover:bg-black/85"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {/* Bottom Thumbnail Strip */}
          {visiblePhotos.length > 1 && (
            <div
              className="flex items-center justify-center gap-2 overflow-x-auto px-4 py-3 sm:py-4"
              onClick={(e) => e.stopPropagation()}
            >
              {visiblePhotos.map((photo, idx) => {
                const lbThumbSrc = resolvePhotoUrl(photo);
                if (!lbThumbSrc) return null;
                return (
                  <button
                    key={`lb-${photo.url}-${idx}`}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={`relative h-12 w-16 shrink-0 cursor-pointer overflow-hidden transition-all ${safeSelectedIdx === idx
                        ? "ring-2 ring-white opacity-100"
                        : "opacity-50 hover:opacity-90"
                      }`}
                  >
                    <Image
                      src={lbThumbSrc}
                      alt={`전체 썸네일 ${idx + 1}`}
                      fill
                      unoptimized
                      referrerPolicy="no-referrer"
                      sizes="64px"
                      className="object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
