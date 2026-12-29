import { useCallback, useEffect, useRef, useState } from 'react';

export interface ShortcutPreview {
  keys: string;
  label: string;
}

/**
 * Tracks pressing and holding Alt or `?` to reveal keyboard shortcut badges,
 * plus press-and-hold pointer gestures on controls without delaying normal taps.
 */
export function useHoldShortcut(enabled: boolean = true) {
  const [keyHoldActive, setKeyHoldActive] = useState(false);
  const [heldControl, setHeldControl] = useState<ShortcutPreview | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input, textarea, select')) {
        return;
      }
      if (e.key === 'Alt' || e.key === '?') {
        setKeyHoldActive(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || e.key === '?') {
        setKeyHoldActive(false);
      }
    };

    const onBlur = () => {
      setKeyHoldActive(false);
      setHeldControl(null);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      setKeyHoldActive(false);
      setHeldControl(null);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [enabled]);

  return {
    showShortcutBadges: enabled && (keyHoldActive || heldControl !== null),
    heldControl: enabled ? heldControl : null,
    setHeldControl,
  };
}

/**
 * Attaches a >=420ms press-and-hold shortcut reveal to an action button while preserving instant clicks.
 */
export function useHoldActionButton(
  preview: ShortcutPreview,
  onPress: () => void,
  onHoldPreview?: (preview: ShortcutPreview | null) => void,
  disabled: boolean = false
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consumedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const onPointerDown = () => {
    consumedRef.current = false;
    clearTimer();
    if (!onHoldPreview) return;
    timerRef.current = setTimeout(() => {
      consumedRef.current = true;
      onHoldPreview(preview);
    }, 420);
  };

  const endHold = () => {
    clearTimer();
    if (consumedRef.current) {
      onHoldPreview?.(null);
    }
  };

  const onClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (consumedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      consumedRef.current = false;
      return;
    }
    if (!disabled) {
      onPress();
    }
  };

  return {
    onPointerDown,
    onPointerUp: endHold,
    onPointerLeave: endHold,
    onPointerCancel: endHold,
    onClick,
  };
}
