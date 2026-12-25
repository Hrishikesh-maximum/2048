function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseHexRgb(hex: string): [number, number, number] | null {
  const match = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return null;
  const num = Number.parseInt(match[1], 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function extractBackgroundLuminances(bgCss: string): number[] {
  const direct = parseHexRgb(bgCss);
  if (direct) return [relativeLuminance(direct)];

  const stops = bgCss.match(/#[0-9a-f]{6}/gi);
  if (!stops || stops.length === 0) return [];
  const lums: number[] = [];
  for (const hex of stops) {
    const rgb = parseHexRgb(hex);
    if (rgb) lums.push(relativeLuminance(rgb));
  }
  return lums;
}

export function getMinContrastAcrossBackground(bgCss: string, fgHex: string): number | null {
  const bgLums = extractBackgroundLuminances(bgCss);
  const fgRgb = parseHexRgb(fgHex);
  if (bgLums.length === 0 || !fgRgb) return null;

  const fgLum = relativeLuminance(fgRgb);
  let lowest = Infinity;
  for (const bgLum of bgLums) {
    lowest = Math.min(lowest, contrastRatio(bgLum, fgLum));
  }
  return lowest;
}

const FALLBACK_INK_CANDIDATES = ['#020617', '#0f172a', '#ffffff'] as const;

/**
 * Picks the highest-contrast text ink (`#020617`, `#0f172a`, or `#ffffff`),
 * preserving `preferredColor` whenever all parsed background stops satisfy `minRatio`.
 */
export function pickReadableInk(
  bgCss: string,
  preferredColor: string = '#ffffff',
  minRatio: number = 4.5
): string {
  const preferredMin = getMinContrastAcrossBackground(bgCss, preferredColor);
  if (preferredMin === null || preferredMin >= minRatio) {
    return preferredColor;
  }

  let bestColor: string = FALLBACK_INK_CANDIDATES[0];
  let bestScore = -1;
  for (const candidate of FALLBACK_INK_CANDIDATES) {
    const score = getMinContrastAcrossBackground(bgCss, candidate) ?? -1;
    if (score > bestScore) {
      bestScore = score;
      bestColor = candidate;
    }
  }
  return bestColor;
}

/**
 * Ensures both foreground ink and background hex stops (including multi-stop gradients)
 * achieve at least `minRatio` contrast. Preserves existing colors when already compliant,
 * and otherwise mixes conflicting background stops smoothly toward dark or light backing.
 */
export function resolveAccessibleTileColors(
  bgCss: string,
  preferredColor: string = '#ffffff',
  minRatio: number = 4.5
): { background: string; color: string } {
  const bestInk = pickReadableInk(bgCss, preferredColor, minRatio);
  const minScore = getMinContrastAcrossBackground(bgCss, bestInk);
  if (minScore === null || minScore >= minRatio) {
    return { background: bgCss, color: bestInk };
  }

  const targetRgb: [number, number, number] =
    bestInk === '#ffffff' ? [2, 6, 23] : [255, 255, 255];

  for (let step = 1; step <= 24; step++) {
    const t = step / 24;
    const adjustedBg = bgCss.replace(/#[0-9a-f]{6}/gi, (hex) => {
      const rgb = parseHexRgb(hex);
      if (!rgb) return hex;
      return rgbToHex(
        rgb[0] + (targetRgb[0] - rgb[0]) * t,
        rgb[1] + (targetRgb[1] - rgb[1]) * t,
        rgb[2] + (targetRgb[2] - rgb[2]) * t
      );
    });
    const adjustedMin = getMinContrastAcrossBackground(adjustedBg, bestInk);
    if (adjustedMin !== null && adjustedMin >= minRatio) {
      return { background: adjustedBg, color: bestInk };
    }
  }

  return {
    background: bestInk === '#ffffff' ? '#020617' : '#ffffff',
    color: bestInk,
  };
}

/**
 * Derives an ink-safe accent text color (>= 4.5:1 against both page background and card surface)
 * without dulling the theme's bright `accentFrom` / `accentTo` gradient colors.
 */
export function pickAccessibleAccentInk(
  accentHex: string,
  pageBgHex: string,
  isDark: boolean
): string {
  const accentRgb = parseHexRgb(accentHex);
  const pageRgb = parseHexRgb(pageBgHex);
  if (!accentRgb || !pageRgb) return accentHex;

  const pageLum = relativeLuminance(pageRgb);
  // Approximate card surface luminance (white on light themes, lifted dark on dark themes)
  const cardLum = isDark
    ? Math.min(1, pageLum + 0.015)
    : relativeLuminance([255, 255, 255]);

  const checkRatio = (rgb: [number, number, number]) => {
    const lum = relativeLuminance(rgb);
    return Math.min(contrastRatio(lum, pageLum), contrastRatio(lum, cardLum));
  };

  if (checkRatio(accentRgb) >= 4.5) {
    return accentHex;
  }

  const target: [number, number, number] = isDark ? [255, 255, 255] : [15, 10, 6];
  for (let step = 1; step <= 24; step++) {
    const t = step / 24;
    const mixed: [number, number, number] = [
      accentRgb[0] + (target[0] - accentRgb[0]) * t,
      accentRgb[1] + (target[1] - accentRgb[1]) * t,
      accentRgb[2] + (target[2] - accentRgb[2]) * t,
    ];
    if (checkRatio(mixed) >= 4.6) {
      return rgbToHex(mixed[0], mixed[1], mixed[2]);
    }
  }

  return isDark ? '#f8fafc' : '#1c1917';
}
