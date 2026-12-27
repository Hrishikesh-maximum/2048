import { useState, useCallback, useEffect, useRef } from 'react';
import type { AchievementDefinition } from '../utils/achievements';

/**
 * Manages dismissible bottom-docked achievement and duel toasts with automatic
 * unmount cleanup and generation tokens so newer toasts are never wiped by older timers.
 */
export function useToastTimers() {
  const [achievementToast, setAchievementToast] = useState<AchievementDefinition | null>(null);
  const [duelToast, setDuelToast] = useState<string | null>(null);

  const achievementTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duelTokenRef = useRef(0);

  useEffect(() => {
    return () => {
      if (achievementTimerRef.current !== null) clearTimeout(achievementTimerRef.current);
      if (duelTimerRef.current !== null) clearTimeout(duelTimerRef.current);
    };
  }, []);

  const showAchievementToast = useCallback((def: AchievementDefinition) => {
    if (achievementTimerRef.current !== null) {
      clearTimeout(achievementTimerRef.current);
    }
    setAchievementToast(def);
    achievementTimerRef.current = setTimeout(() => {
      achievementTimerRef.current = null;
      setAchievementToast((curr) => (curr?.id === def.id ? null : curr));
    }, 3500);
  }, []);

  const dismissAchievementToast = useCallback(() => {
    if (achievementTimerRef.current !== null) {
      clearTimeout(achievementTimerRef.current);
      achievementTimerRef.current = null;
    }
    setAchievementToast(null);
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
    dismissAchievementToast,
    showDuelToast,
    dismissDuelToast,
  };
}
