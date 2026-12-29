import { useEffect, useRef, useState } from 'react';

function isSwipeExcludedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('input, textarea, select, [role="slider"], [data-no-swipe="true"]')
  );
}

/**
 * Tracks whether the window or a scrollable container has scrolled past `thresholdPx`
 * so sticky headers can compactly shrink without layout jump.
 */
export function useScrolledPast(
  thresholdPx: number = 14,
  scrollElRef?: React.RefObject<HTMLElement | null>
): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const target = scrollElRef?.current ?? null;
    const readScrollTop = () => (target ? target.scrollTop : window.scrollY);
    const onScroll = () => {
      const next = readScrollTop() > thresholdPx;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    const listenTarget: Window | HTMLElement = target ?? window;
    listenTarget.addEventListener('scroll', onScroll, { passive: true });
    return () => listenTarget.removeEventListener('scroll', onScroll);
  }, [thresholdPx, scrollElRef]);

  return scrolled;
}

interface UseSwipeTabsOptions<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  enabled?: boolean;
}

/**
 * Enables horizontal swipe gestures between tabs while ignoring sliders and inputs.
 */
export function useSwipeTabs<T extends string>({
  tabs,
  activeTab,
  onSelectTab,
  enabled = true,
}: UseSwipeTabsOptions<T>) {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    if (!enabled || e.touches.length !== 1 || isSwipeExcludedTarget(e.target)) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!enabled || !start || e.changedTouches.length === 0) return;

    const end = e.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) < 54 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    const currentIndex = tabs.indexOf(activeTab);
    if (currentIndex === -1) return;
    const nextIndex = dx < 0 ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex >= 0 && nextIndex < tabs.length) {
      onSelectTab(tabs[nextIndex]);
    }
  };

  return { onTouchStart, onTouchEnd };
}

interface UseSwipeBackOptions {
  enabled: boolean;
  onBack: () => void;
  /** When inside swipeable tabs and a previous tab exists, require left-edge start for back swipe. */
  hasPreviousTab?: boolean;
  containerRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Allows swiping right across overlays, drawers, or pages to navigate back cleanly.
 */
export function useSwipeBack({
  enabled,
  onBack,
  hasPreviousTab = false,
  containerRef,
}: UseSwipeBackOptions): void {
  const startRef = useRef<{ x: number; y: number; fromEdge: boolean } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const el: Window | HTMLElement = containerRef?.current ?? window;

    const handleTouchStart = (e: Event) => {
      const te = e as TouchEvent;
      if (te.touches.length !== 1 || isSwipeExcludedTarget(te.target)) {
        startRef.current = null;
        return;
      }
      const x = te.touches[0].clientX;
      const y = te.touches[0].clientY;
      const fromEdge = x <= 44;
      if (hasPreviousTab && !fromEdge) {
        startRef.current = null;
        return;
      }
      startRef.current = { x, y, fromEdge };
    };

    const handleTouchEnd = (e: Event) => {
      const te = e as TouchEvent;
      const start = startRef.current;
      startRef.current = null;
      if (!start || te.changedTouches.length === 0) return;
      const dx = te.changedTouches[0].clientX - start.x;
      const dy = te.changedTouches[0].clientY - start.y;
      const minDx = start.fromEdge ? 52 : 76;
      if (dx >= minDx && dx > Math.abs(dy) * 1.45) {
        onBack();
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchend', handleTouchEnd);
    };
  }, [enabled, onBack, hasPreviousTab, containerRef]);
}
