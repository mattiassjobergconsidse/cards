/**
 * Keyboard behaviour for a modal sheet: focus moves into it when it opens,
 * Escape closes it, and focus returns to where it was (PLAN.md Phase 11; ported from brew).
 */
import { type RefObject, useEffect, useRef } from "react";

export function useDialog<T extends HTMLElement>(
  open: boolean,
  onClose: () => void,
): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("keydown", esc);
      before?.focus?.();
    };
  }, [open]);
  return ref;
}
