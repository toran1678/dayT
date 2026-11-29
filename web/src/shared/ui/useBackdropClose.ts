import { useRef, type MouseEvent, type PointerEvent } from "react";

/**
 * Closes a modal overlay only when both the pointer-down and click events
 * originate directly on the backdrop element, preventing accidental closure
 * when dragging text or maps from inside the modal out onto the backdrop.
 */
export function useBackdropClose(onClose: () => void) {
  const startedOnBackdropRef = useRef(false);

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      startedOnBackdropRef.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      const startedOnBackdrop = startedOnBackdropRef.current;
      startedOnBackdropRef.current = false;
      if (startedOnBackdrop && e.target === e.currentTarget) {
        onClose();
      }
    },
  };
}

