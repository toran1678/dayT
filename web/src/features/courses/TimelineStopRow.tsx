"use client";

import type { ReactNode } from "react";

interface TimelineStopRowProps {
  order: number;
  isFocused: boolean;
  isLast: boolean;
  onSelect: () => void;
  children: ReactNode;
  transferContent?: ReactNode;
}

/**
 * Shared vertical timeline stop row used by both CourseBuilderClientView and CourseDetailClientView.
 * Renders the numbered stop badge, an uninterrupted vertical connector rail through the transfer row
 * (including a trailing rail on the final stop), and the clickable stop card.
 */
export function TimelineStopRow({
  order,
  isFocused,
  isLast,
  onSelect,
  children,
  transferContent,
}: TimelineStopRowProps) {
  return (
    <div className="flex gap-3.5 sm:gap-4">
      <div className="hidden w-7 shrink-0 flex-col items-center sm:flex">
        <button
          type="button"
          onClick={onSelect}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors ${
            isFocused
              ? "bg-primary text-white"
              : "border border-line bg-surface text-muted hover:border-primary/50 hover:text-foreground"
          }`}
        >
          {order}
        </button>
        <div
          className={`mt-1.5 w-0.5 flex-1 bg-gradient-to-b from-primary/60 to-line ${
            isLast ? "" : "mb-1.5"
          }`}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div
          onClick={onSelect}
          className={`cursor-pointer rounded-md border p-4 transition-colors sm:p-5 ${
            isFocused
              ? "border-primary/80 bg-surface shadow-xs"
              : "border-line bg-background hover:border-primary/35"
          }`}
        >
          {children}
        </div>

        {!isLast && transferContent && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center gap-2.5 py-3 text-[11px] font-semibold text-muted"
          >
            {transferContent}
          </div>
        )}
      </div>
    </div>
  );
}

