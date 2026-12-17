"use client";

import type { ReactNode } from "react";

interface AuthGateCardProps {
  icon: ReactNode;
  iconWrapperClassName?: string;
  title: string;
  description: string;
  actions?: ReactNode;
  dashed?: boolean;
}

/**
 * Uniform centered card for unauthenticated and empty states across Courses, Together, and Diaries.
 * Maintains identical balanced dimensions on both mobile and desktop viewports.
 */
export function AuthGateCard({
  icon,
  iconWrapperClassName = "h-12 w-12 rounded-sm bg-surface-subtle text-primary",
  title,
  description,
  actions,
  dashed = false,
}: AuthGateCardProps) {
  return (
    <div
      className={`flex min-h-[290px] w-full flex-col items-center justify-center rounded-md border px-6 py-10 text-center sm:min-h-[320px] sm:px-10 sm:py-12 ${
        dashed
          ? "border-dashed border-line bg-surface/60"
          : "border-line bg-surface shadow-xs"
      }`}
    >
      <div
        className={`mx-auto flex shrink-0 items-center justify-center ${iconWrapperClassName}`}
      >
        {icon}
      </div>
      <h2 className="mt-4 text-base font-black text-foreground sm:text-lg">
        {title}
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted">
        {description}
      </p>
      {actions && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}

