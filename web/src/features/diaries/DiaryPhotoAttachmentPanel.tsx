"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ImageIcon, ImagePlus, Loader2, X } from "lucide-react";
import { readFileAsCompressedDataUrl } from "./diary-utils";

interface DiaryPhotoAttachmentPanelProps {
  imageUrls: string[];
  onChangeImages: (updater: (prev: string[]) => string[]) => void;
  onError: (msg: string | null) => void;
  isProcessingChange?: (isBusy: boolean) => void;
  emptyHintText?: string;
}

const MAX_DIARY_IMAGES = 6;
const ACCEPTED_IMAGE_TYPES =
  "image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.avif,.bmp";

function yieldToBrowserFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve();
      return;
    }
    window.requestAnimationFrame(() => {
      window.setTimeout(resolve, 0);
    });
  });
}

/**
 * Shared diary photo upload studio with off-main-thread compression and inline progress feedback.
 */
export function DiaryPhotoAttachmentPanel({
  imageUrls,
  onChangeImages,
  onError,
  isProcessingChange,
  emptyHintText = "사진 없이 글로만 기록해도 깔끔한 아카이브 카드로 보관됩니다.",
}: DiaryPhotoAttachmentPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const isFull = imageUrls.length >= MAX_DIARY_IMAGES;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  function handleOpenFilePicker() {
    if (isFull) return;
    fileInputRef.current?.click();
  }

  async function processFiles(files: FileList | File[]) {
    const remainingSlots = Math.max(0, MAX_DIARY_IMAGES - imageUrls.length);
    if (remainingSlots <= 0) return;

    const chosen = Array.from(files).slice(0, remainingSlots);
    if (chosen.length === 0) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Restore browser foreground focus and paint progress immediately after OS dialog closes
    try {
      fileInputRef.current?.blur();
      window.focus();
    } catch {
      // Ignore focus restriction
    }

    onError(null);
    setUploadProgress({ done: 0, total: chosen.length });
    isProcessingChange?.(true);

    await yieldToBrowserFrame();

    try {
      for (let idx = 0; idx < chosen.length; idx++) {
        if (controller.signal.aborted || !isMountedRef.current) break;
        try {
          const dataUrl = await readFileAsCompressedDataUrl(chosen[idx], {
            signal: controller.signal,
          });
          if (controller.signal.aborted || !isMountedRef.current) break;
          onChangeImages((prev) =>
            prev.length < MAX_DIARY_IMAGES ? [...prev, dataUrl] : prev,
          );
        } catch {
          // Skip unreadable or aborted files
        } finally {
          if (isMountedRef.current && !controller.signal.aborted) {
            setUploadProgress({ done: idx + 1, total: chosen.length });
          }
        }
        await yieldToBrowserFrame();
      }
    } finally {
      if (isMountedRef.current) {
        setUploadProgress(null);
        isProcessingChange?.(false);
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }

  function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const copied = Array.from(files);
    event.target.value = "";
    void processFiles(copied);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragOver(false);
    if (isFull) return;
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void processFiles(event.dataTransfer.files);
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!isFull && !isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
      className={`space-y-3 rounded-sm p-4 transition-colors sm:p-5 lg:col-span-5 ${
        isDragOver
          ? "bg-surface-subtle ring-1 ring-foreground/25"
          : "bg-surface-subtle/60"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-extrabold text-foreground">
            추억 사진 첨부 ({imageUrls.length}/{MAX_DIARY_IMAGES})
          </span>
          <p className="text-[11px] text-muted">
            최대 {MAX_DIARY_IMAGES}장까지 첨부되며, 상세 화면에서 클릭해 크게 볼 수 있습니다.
          </p>
        </div>

        <button
          type="button"
          disabled={isFull}
          onClick={handleOpenFilePicker}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-line bg-surface px-3.5 py-1.5 text-xs font-bold text-foreground shadow-2xs transition-colors hover:border-foreground/30 hover:bg-surface-subtle disabled:cursor-not-allowed disabled:text-muted disabled:opacity-60 disabled:hover:border-line disabled:hover:bg-surface"
        >
          <ImagePlus className="h-3.5 w-3.5 text-muted" />
          <span>사진 선택</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES}
          multiple
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>

      {uploadProgress && (
        <div className="space-y-1.5 rounded-sm border border-line bg-surface px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin text-muted" />
              <span>
                사진 첨부 처리 중 ({uploadProgress.done}/{uploadProgress.total})
              </span>
            </span>
            <span className="text-muted">
              {Math.round(
                (uploadProgress.done / Math.max(1, uploadProgress.total)) * 100,
              )}
              %
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
            <div
              style={{
                width: `${Math.round(
                  (uploadProgress.done / Math.max(1, uploadProgress.total)) * 100,
                )}%`,
              }}
              className="h-full bg-foreground transition-all duration-150"
            />
          </div>
        </div>
      )}

      {imageUrls.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-3">
          {imageUrls.map((url, index) => (
            <div
              key={`${index}-${url.length}-${url.slice(-24)}`}
              className="group relative aspect-square overflow-hidden rounded-sm border border-line bg-surface"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`첨부 사진 ${index + 1}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() =>
                  onChangeImages((prev) => prev.filter((_, i) => i !== index))
                }
                aria-label={`첨부 사진 ${index + 1} 삭제`}
                className="absolute top-1.5 right-1.5 rounded-xs bg-black/65 p-1 text-white transition-colors hover:bg-black"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex min-h-40 flex-col items-center justify-center rounded-sm border border-dashed border-line bg-surface/60 p-6 text-center">
          <ImageIcon className="h-7 w-7 text-muted/60" />
          <p className="mt-2 text-xs font-semibold text-muted">
            {emptyHintText}
          </p>
          <p className="mt-1 text-[11px] text-muted/75">
            파일을 이 영역에 끌어다 놓아도 첨부됩니다.
          </p>
        </div>
      )}
    </div>
  );
}
