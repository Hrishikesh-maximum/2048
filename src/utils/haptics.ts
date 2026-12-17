export function triggerHaptic(kind: 'merge' | 'win' | 'gameover'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    if (kind === 'merge') {
      navigator.vibrate(12);
    } else if (kind === 'win') {
      navigator.vibrate([25, 45, 35]);
    } else {
      navigator.vibrate([40, 30, 40]);
    }
  } catch {
    // Ignore unsupported vibration errors
  }
}
