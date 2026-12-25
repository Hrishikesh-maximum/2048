import { useEffect, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const openDialogStack: Array<RefObject<HTMLDivElement | null>> = [];

export function isElementVisible(
  el: HTMLElement,
  boundary?: HTMLElement | null
): boolean {
  let curr: HTMLElement | null = el;
  while (curr) {
    if (curr.hasAttribute('hidden') || curr.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    const style = window.getComputedStyle(curr);
    if (style.display === 'none' || style.visibility === 'hidden') {
      return false;
    }
    if (boundary && curr === boundary) {
      break;
    }
    curr = curr.parentElement;
  }
  return true;
}

function isVisibleFocusable(el: HTMLElement, boundary?: HTMLElement | null): boolean {
  if (el.hasAttribute('disabled')) {
    return false;
  }
  return isElementVisible(el, boundary);
}

/**
 * Moves focus into an open dialog container, traps Tab navigation inside the
 * topmost active dialog, and restores focus to the opener when dismissed.
 */
export function useDialogA11y(
  isOpen: boolean,
  dialogRef: RefObject<HTMLDivElement | null>
): void {
  useEffect(() => {
    if (!isOpen) return;

    const existingIdx = openDialogStack.indexOf(dialogRef);
    if (existingIdx !== -1) {
      openDialogStack.splice(existingIdx, 1);
    }
    openDialogStack.push(dialogRef);

    const opener =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    dialogRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !dialogRef.current) return;
      if (openDialogStack[openDialogStack.length - 1] !== dialogRef) {
        return;
      }

      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => isVisibleFocusable(el, dialogRef.current));

      if (focusables.length === 0) {
        e.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (
          active === first ||
          active === dialogRef.current ||
          !dialogRef.current.contains(active)
        ) {
          e.preventDefault();
          last.focus();
        }
      } else if (
        active === last ||
        active === dialogRef.current ||
        !dialogRef.current.contains(active)
      ) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const stackIdx = openDialogStack.lastIndexOf(dialogRef);
      if (stackIdx !== -1) {
        openDialogStack.splice(stackIdx, 1);
      }
      if (opener && opener.isConnected && opener !== document.body) {
        opener.focus();
      }
    };
  }, [isOpen, dialogRef]);
}
