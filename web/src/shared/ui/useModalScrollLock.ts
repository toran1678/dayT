"use client";

import { useEffect } from "react";

let activeModalCount = 0;
let savedBodyPaddingRight = "";

export function useModalScrollLock(isLocked = true): void {
  useEffect(() => {
    if (!isLocked || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    if (activeModalCount === 0) {
      const scrollbarWidth =
        window.innerWidth - document.documentElement.clientWidth;
      savedBodyPaddingRight = document.body.style.paddingRight;
      if (scrollbarWidth > 0) {
        const computedPadding =
          parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
        document.body.style.paddingRight = `${computedPadding + scrollbarWidth}px`;
      }
      document.documentElement.classList.add("modal-open");
      document.body.classList.add("modal-open");
    }

    activeModalCount += 1;

    return () => {
      activeModalCount = Math.max(0, activeModalCount - 1);
      if (activeModalCount === 0) {
        document.documentElement.classList.remove("modal-open");
        document.body.classList.remove("modal-open");
        document.body.style.paddingRight = savedBodyPaddingRight;
      }
    };
  }, [isLocked]);
}

