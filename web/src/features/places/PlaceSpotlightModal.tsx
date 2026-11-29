"use client";

import type { PlaceDetail } from "@/shared/api/types";
import { useBackdropClose } from "@/shared/ui/useBackdropClose";
import { useModalScrollLock } from "@/shared/ui/useModalScrollLock";
import { PlaceSpotlightCard } from "./PlaceSpotlightCard";

interface PlaceSpotlightModalProps {
  place: PlaceDetail;
  orderNumber?: number;
  isSelectedInDraft: boolean;
  onToggleDraft: (place: PlaceDetail) => void;
  onClose: () => void;
}

/**
 * Shared responsive modal shell for PlaceSpotlightCard.
 * Fills left, right, and bottom edges flush on mobile while centering nicely on desktop.
 */
export function PlaceSpotlightModal({
  place,
  orderNumber,
  isSelectedInDraft,
  onToggleDraft,
  onClose,
}: PlaceSpotlightModalProps) {
  useModalScrollLock(true);
  const backdropClose = useBackdropClose(onClose);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      {...backdropClose}
    >
      <div
        className="relative max-h-[92dvh] sm:max-h-[90dvh] w-full max-w-2xl lg:max-w-3xl overflow-hidden rounded-t-xl rounded-b-none sm:rounded-sm shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto overscroll-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <PlaceSpotlightCard
            place={place}
            orderNumber={orderNumber}
            isSelectedInDraft={isSelectedInDraft}
            onToggleDraft={onToggleDraft}
            onClose={onClose}
          />
        </div>
      </div>
    </div>
  );
}

