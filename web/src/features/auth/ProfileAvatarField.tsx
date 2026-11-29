"use client";

import Image from "next/image";
import { useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import {
  isValidImageSrc,
  readFileAsCompressedDataUrl,
} from "@/shared/lib/image-upload";

interface ProfileAvatarFieldProps {
  inputId: string;
  value: string;
  onChange: (nextValue: string) => void;
  onError?: (message: string | null) => void;
}

const MAX_PROFILE_IMAGE_BYTES = 15 * 1024 * 1024;

/**
 * Shared image file-attachment field for profile avatars.
 * Compresses selected images client-side into a JPEG data URL.
 */
export function ProfileAvatarField({
  inputId,
  value,
  onChange,
  onError,
}: ProfileAvatarFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const trimmedValue = value.trim();
  const canShowImage =
    Boolean(trimmedValue) &&
    isValidImageSrc(trimmedValue) &&
    failedSrc !== trimmedValue;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      onError?.("이미지 파일(JPG, PNG, WEBP 등)만 첨부할 수 있습니다.");
      return;
    }
    if (file.size > MAX_PROFILE_IMAGE_BYTES) {
      onError?.("15MB 이하의 이미지 파일을 선택해주세요.");
      return;
    }

    setIsReading(true);
    onError?.(null);

    try {
      const dataUrl = await readFileAsCompressedDataUrl(file, {
        maxSide: 360,
        quality: 0.85,
      });
      setFailedSrc(null);
      onChange(dataUrl);
    } catch {
      onError?.(
        "이미지를 불러오지 못했습니다. 다른 이미지 파일로 다시 시도해주세요.",
      );
    } finally {
      setIsReading(false);
    }
  }

  return (
    <div>
      <span className="block text-xs font-bold text-foreground">
        프로필 이미지 <span className="font-normal text-muted">(선택)</span>
      </span>
      <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-sm border border-line bg-background p-3">
        <button
          type="button"
          disabled={isReading}
          onClick={() => fileInputRef.current?.click()}
          aria-label="프로필 사진 선택"
          className="group relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface-subtle text-muted transition-colors hover:border-primary/50"
        >
          {canShowImage ? (
            <Image
              src={trimmedValue}
              alt="프로필 이미지 미리보기"
              fill
              unoptimized
              referrerPolicy="no-referrer"
              onError={() => setFailedSrc(trimmedValue)}
              className="object-cover"
            />
          ) : (
            <ImagePlus className="h-4 w-4 transition-colors group-hover:text-primary" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isReading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-primary/40 hover:bg-surface-subtle disabled:opacity-50"
            >
              {isReading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5 text-primary" />
              )}
              <span>
                {isReading
                  ? "이미지 처리 중..."
                  : canShowImage
                    ? "사진 변경"
                    : "사진 첨부"}
              </span>
            </button>

            {trimmedValue && (
              <button
                type="button"
                disabled={isReading}
                onClick={() => {
                  setFailedSrc(null);
                  onChange("");
                }}
                className="inline-flex items-center gap-1 rounded-sm border border-line px-2.5 py-1.5 text-xs font-bold text-muted transition-colors hover:border-red-300 hover:text-red-600 dark:hover:text-red-400"
              >
                <X className="h-3.5 w-3.5" />
                <span>사진 제거</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted">
            JPG, PNG, WEBP 이미지를 첨부하면 자동으로 최적화되며, 변경사항 저장 후 반영됩니다.
          </p>
        </div>

        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileChange(e)}
          className="sr-only"
        />
      </div>
    </div>
  );
}

