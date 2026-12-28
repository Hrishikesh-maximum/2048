import { useState, useCallback, useEffect, useRef } from 'react';
import type { AchievementDefinition } from '../utils/achievements';

/**
 * Manages dismissible bottom-docked achievement and duel toasts with sequential queueing,
 * unmount cleanup, and generation tokens so multi-unlock turns never drop badges.
 */
export function useToastTimers() {
  const [achievementToast, setAchievementToast] = useState<AchievementDefinition | null>(null);
  const [duelToast, setDuelToast] = useState<string | null>(null);

  const queueRef = useRef<AchievementDefinition[]>([]);
  const achievementTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duelTokenRef = useRef(0);

  const advanceQueueRef = useRef<() => void>(() => undefined);

  const startCurrentToast = useCallback((def: AchievementDefinition) => {
    if (achievementTimerRef.current !== null) {
      clearTimeout(achievementTimerRef.current);
    }
    setAchievementToast(def);
    achievementTimerRef.current = setTimeout(() => {
      achievementTimerRef.current = null;
      advanceQueueRef.current();
    }, 3500);
  }, []);

  useEffect(() => {
    advanceQueueRef.current = () => {
      const next = queueRef.current.shift() ?? null;
      if (next) {
        startCurrentToast(next);
      } else {
        setAchievementToast(null);
      }
    };
  }, [startCurrentToast]);

  useEffect(() => {
    return () => {
      if (achievementTimerRef.current !== null) clearTimeout(achievementTimerRef.current);
      if (duelTimerRef.current !== null) clearTimeout(duelTimerRef.current);
      queueRef.current = [];
    };
  }, []);

  const showAchievementToasts = useCallback(
    (defs: AchievementDefinition[]) => {
      if (defs.length === 0) return;
      const existingIds = new Set(queueRef.current.map((q) => q.id));
      for (const d of defs) {
        if (!existingIds.has(d.id)) {
          queueRef.current.push(d);
          existingIds.add(d.id);
        }
      }
      if (achievementTimerRef.current === null) {
        const next = queueRef.current.shift();
        if (next) startCurrentToast(next);
      }
    },
    [startCurrentToast]
  );

  const showAchievementToast = useCallback(
    (def: AchievementDefinition) => {
      showAchievementToasts([def]);
    },
    [showAchievementToasts]
  );

  const dismissAchievementToast = useCallback(() => {
    if (achievementTimerRef.current !== null) {
      clearTimeout(achievementTimerRef.current);
      achievementTimerRef.current = null;
    }
    advanceQueueRef.current();
  }, []);

  const showDuelToast = useCallback((message: string) => {
    if (duelTimerRef.current !== null) {
      clearTimeout(duelTimerRef.current);
    }
    const token = ++duelTokenRef.current;
    setDuelToast(message);
    duelTimerRef.current = setTimeout(() => {
      if (duelTokenRef.current !== token) return;
      duelTimerRef.current = null;
      setDuelToast(null);
    }, 3500);
  }, []);

  const dismissDuelToast = useCallback(() => {
    duelTokenRef.current += 1;
    if (duelTimerRef.current !== null) {
      clearTimeout(duelTimerRef.current);
      duelTimerRef.current = null;
    }
    setDuelToast(null);
  }, []);

  return {
    achievementToast,
    duelToast,
    showAchievementToast,
    showAchievementToasts,
    dismissAchievementToast,
    showDuelToast,
    dismissDuelToast,
  };
}
