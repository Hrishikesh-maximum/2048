export type VerifyScoreMode =
  | 'progressive'
  | 'classic'
  | 'daily'
  | 'fibonacci'
  | 'arcade'
  | 'blitz'
  | 'maze';

interface CompactTile {
  v: number;
  r: number;
  c: number;
  f?: 1;
  m?: 2;
}

interface SimTile {
  value: number;
  row: number;
  col: number;
  frozen?: boolean;
  multiplier?: 2;
}

interface GridCell {
  row: number;
  col: number;
}

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

function hashStringToSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0 || 1;
}

function nextSeededRandom(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) | 0;
  const nextState = t >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, nextState];
}

const FIB_INDEX = (() => {
  const m = new Map<number, number>();
  const seq = [1, 2];
  for (let i = 2; i < 40; i++) {
    seq.push(seq[i - 1] + seq[i - 2]);
  }
  seq.forEach((v, idx) => m.set(v, idx));
  return m;
})();

function getMazeWalls(gridSize: 4 | 5 | 6, mode: VerifyScoreMode): GridCell[] {
  if (mode !== 'maze') return [];
  if (gridSize === 4) {
    return [
      { row: 1, col: 1 },
      { row: 2, col: 2 },
    ];
  }
  if (gridSize === 5) {
    return [
      { row: 1, col: 1 },
      { row: 1, col: 3 },
      { row: 3, col: 2 },
    ];
  }
  return [
    { row: 1, col: 1 },
    { row: 1, col: 4 },
    { row: 4, col: 1 },
    { row: 4, col: 4 },
  ];
}

function canValuesMerge(a: number, b: number, mode: VerifyScoreMode): boolean {
  if (mode === 'fibonacci') {
    if (a === 1 && b === 1) return true;
    const ia = FIB_INDEX.get(a);
    const ib = FIB_INDEX.get(b);
    return ia !== undefined && ib !== undefined && Math.abs(ia - ib) === 1;
  }
  return a === b;
}

function getLineSegments(gridSize: number, wallPositions: Set<number>, isForward: boolean): [number, number][] {
  const segments: [number, number][] = [];
  let start = 0;
  for (let pos = 0; pos <= gridSize; pos++) {
    if (pos === gridSize || wallPositions.has(pos)) {
      if (pos - 1 >= start) segments.push([start, pos - 1]);
      start = pos + 1;
    }
  }
  return isForward ? segments.reverse() : segments;
}

function simulateMove(
  tiles: SimTile[],
  dir: Direction,
  gridSize: number,
  mode: VerifyScoreMode,
  blockedCells: GridCell[]
): { tiles: SimTile[]; scoreGained: number; hasMoved: boolean; mergedCount: number } {
  const isHorizontal = dir === 'LEFT' || dir === 'RIGHT';
  const isForward = dir === 'RIGHT' || dir === 'DOWN';
  let hasMoved = false;
  let scoreGained = 0;
  let mergedCount = 0;
  const mergedPositions: GridCell[] = [];
  const nextTiles: SimTile[] = [];

  for (let lineIdx = 0; lineIdx < gridSize; lineIdx++) {
    const wallPositions = new Set<number>(
      blockedCells
        .filter((w) => (isHorizontal ? w.row === lineIdx : w.col === lineIdx))
        .map((w) => (isHorizontal ? w.col : w.row))
    );
    const lineTiles = tiles
      .filter((t) => (isHorizontal ? t.row === lineIdx : t.col === lineIdx))
      .map((t) => ({ ...t }));
    const segments = getLineSegments(gridSize, wallPositions, isForward);

    for (const [segStart, segEnd] of segments) {
      const segTiles = lineTiles.filter((t) => {
        const p = isHorizontal ? t.col : t.row;
        return p >= segStart && p <= segEnd;
      });
      segTiles.sort((a, b) => {
        const pa = isHorizontal ? a.col : a.row;
        const pb = isHorizontal ? b.col : b.row;
        return isForward ? pb - pa : pa - pb;
      });

      let targetIdx = isForward ? segEnd : segStart;
      const step = isForward ? -1 : 1;
      let i = 0;

      while (i < segTiles.length) {
        const curr = segTiles[i];
        if (curr.frozen) {
          const pinnedPos = isHorizontal ? curr.col : curr.row;
          nextTiles.push(curr);
          targetIdx = pinnedPos + step;
          i += 1;
          continue;
        }
        const next = i + 1 < segTiles.length ? segTiles[i + 1] : null;
        if (next && !next.frozen && canValuesMerge(curr.value, next.value, mode)) {
          const mergedValue = curr.value + next.value;
          const mult = curr.multiplier === 2 || next.multiplier === 2 ? 2 : 1;
          scoreGained += mergedValue * mult;
          mergedCount += 1;
          const destRow = isHorizontal ? lineIdx : targetIdx;
          const destCol = isHorizontal ? targetIdx : lineIdx;
          mergedPositions.push({ row: destRow, col: destCol });
          if (curr.row !== destRow || curr.col !== destCol || next.row !== destRow || next.col !== destCol) {
            hasMoved = true;
          }
          nextTiles.push({ value: mergedValue, row: destRow, col: destCol });
          targetIdx += step;
          i += 2;
        } else {
          const destRow = isHorizontal ? lineIdx : targetIdx;
          const destCol = isHorizontal ? targetIdx : lineIdx;
          if (curr.row !== destRow || curr.col !== destCol) {
            hasMoved = true;
          }
          nextTiles.push({ ...curr, row: destRow, col: destCol });
          targetIdx += step;
          i += 1;
        }
      }
    }
  }

  if (mergedPositions.length > 0) {
    for (const tile of nextTiles) {
      if (!tile.frozen) continue;
      if (mergedPositions.some((p) => Math.abs(tile.row - p.row) + Math.abs(tile.col - p.col) === 1)) {
        tile.frozen = false;
      }
    }
  }

  return { tiles: nextTiles, scoreGained, hasMoved, mergedCount };
}

function getProgressiveValues(tiles: SimTile[]): number[] {
  const maxValue = tiles.reduce((max, t) => Math.max(max, t.value), 0);
  if (maxValue < 128) return [2, 4];
  const values = [2, 4];
  let cur = 8;
  const cap = Math.floor(maxValue / 16);
  while (cur <= cap) {
    values.push(cur);
    cur *= 2;
  }
  return values;
}

function pickSeededSpawn(
  tiles: SimTile[],
  gridSize: number,
  mode: VerifyScoreMode,
  blockedCells: GridCell[],
  rng: () => number
): CompactTile | null {
  const occupied = new Set(tiles.map((t) => `${t.row},${t.col}`));
  for (const w of blockedCells) occupied.add(`${w.row},${w.col}`);
  const empty: GridCell[] = [];
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (!occupied.has(`${r},${c}`)) empty.push({ row: r, col: c });
    }
  }
  if (empty.length === 0) return null;
  const pos = empty[Math.floor(rng() * empty.length)];
  const values = mode === 'classic' ? [2, 4] : getProgressiveValues(tiles);
  if (values.length === 2) {
    return { v: rng() < 0.9 ? 2 : 4, r: pos.row, c: pos.col };
  }
  const maxValue = tiles.reduce((max, t) => Math.max(max, t.value), 0);
  const stepsAbove256 = maxValue >= 512 ? Math.floor(Math.log2(maxValue)) - 8 : 0;
  const peakIdx = Math.min(stepsAbove256, values.length - 1);
  const weights = values.map((_, idx) =>
    idx < peakIdx ? 1 / Math.pow(2.2, peakIdx - idx) : 1 / Math.pow(1.5, idx - peakIdx)
  );
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  let roll = rng() * totalWeight;
  let value = values[peakIdx];
  for (let i = 0; i < values.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      value = values[i];
      break;
    }
  }
  return { v: value, r: pos.row, c: pos.col };
}

function tileMapKey(t: { row: number; col: number }): string {
  return `${t.row},${t.col}`;
}

function sameTileAttributes(a: SimTile, b: SimTile): boolean {
  return (
    a.value === b.value &&
    Boolean(a.frozen) === Boolean(b.frozen) &&
    (a.multiplier === 2) === (b.multiplier === 2)
  );
}

function isValidPowerUpTransition(
  type: 'hammer' | 'swap' | 'freeze',
  before: SimTile[],
  after: SimTile[]
): boolean {
  const beforeMap = new Map<string, SimTile>(before.map((t) => [tileMapKey(t), t]));
  const afterMap = new Map<string, SimTile>(after.map((t) => [tileMapKey(t), t]));

  if (type === 'freeze') {
    if (before.length !== after.length) return false;
    for (const [k, b] of beforeMap) {
      const a = afterMap.get(k);
      if (!a || !sameTileAttributes(a, b)) return false;
    }
    return true;
  }

  if (type === 'hammer') {
    // Either unfreezes 1 frozen tile in place, or destroys 1 non-frozen tile
    if (after.length === before.length) {
      let unfrozenCount = 0;
      for (const [k, b] of beforeMap) {
        const a = afterMap.get(k);
        if (!a) return false;
        if (sameTileAttributes(a, b)) continue;
        if (
          b.frozen &&
          !a.frozen &&
          a.value === b.value &&
          (a.multiplier === 2) === (b.multiplier === 2)
        ) {
          unfrozenCount += 1;
          continue;
        }
        return false;
      }
      return unfrozenCount === 1;
    }
    if (before.length > 1 && after.length === before.length - 1) {
      let removed = 0;
      for (const [k, b] of beforeMap) {
        const a = afterMap.get(k);
        if (!a) {
          if (b.frozen) return false;
          removed += 1;
          continue;
        }
        if (!sameTileAttributes(a, b)) return false;
      }
      return removed === 1;
    }
    return false;
  }

  // Swap: same set of positions, exchanging (value, frozen, multiplier) between 2 chosen tiles
  // (0 changed keys when swapping two identical tiles, or 2 changed keys when attributes differ)
  if (before.length !== after.length || before.length < 2) return false;
  const changedKeys: string[] = [];
  for (const [k, b] of beforeMap) {
    const a = afterMap.get(k);
    if (!a) return false;
    if (!sameTileAttributes(a, b)) {
      changedKeys.push(k);
    }
  }
  if (changedKeys.length === 0) return true;
  if (changedKeys.length !== 2) return false;
  const [k1, k2] = changedKeys;
  const b1 = beforeMap.get(k1)!;
  const b2 = beforeMap.get(k2)!;
  const a1 = afterMap.get(k1)!;
  const a2 = afterMap.get(k2)!;
  return sameTileAttributes(a1, b2) && sameTileAttributes(a2, b1);
}

function isAllowedSpawnValue(tiles: SimTile[], value: number, mode: VerifyScoreMode): boolean {
  if (mode === 'fibonacci') {
    return value === 1 || value === 2;
  }
  if (mode === 'classic') {
    return value === 2 || value === 4;
  }
  return getProgressiveValues(tiles).includes(value);
}

function isValidCompactTile(
  raw: unknown,
  gridSize: number,
  wallSet: Set<string>,
  allowArcadeFlags: boolean
): raw is CompactTile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const t = raw as Record<string, unknown>;
  if (!allowArcadeFlags && (t.f !== undefined || t.m !== undefined)) {
    return false;
  }
  if (t.f !== undefined && t.f !== 1) {
    return false;
  }
  if (t.m !== undefined && t.m !== 2) {
    return false;
  }
  if (t.f === 1 && t.m === 2) {
    return false;
  }
  return (
    typeof t.v === 'number' &&
    Number.isInteger(t.v) &&
    t.v >= 1 &&
    t.v <= 134_217_728 &&
    typeof t.r === 'number' &&
    Number.isInteger(t.r) &&
    t.r >= 0 &&
    t.r < gridSize &&
    typeof t.c === 'number' &&
    Number.isInteger(t.c) &&
    t.c >= 0 &&
    t.c < gridSize &&
    !wallSet.has(`${t.r},${t.c}`)
  );
}

function isEligibleArcadeSpawnFlags(
  tilesBeforeSpawn: SimTile[],
  spawn: CompactTile,
  moves: number,
  emptyCountBeforeSpawn: number
): boolean {
  if (spawn.f === 1) {
    return (
      moves > 0 &&
      moves % 18 === 0 &&
      !tilesBeforeSpawn.some((t) => t.frozen) &&
      emptyCountBeforeSpawn >= 4
    );
  }
  if (spawn.m === 2) {
    return (
      moves >= 8 &&
      tilesBeforeSpawn.filter((t) => t.multiplier === 2).length < 2
    );
  }
  return true;
}

/**
 * Verifies an optionally attached client replay log against authoritative game rules,
 * enforcing deterministic seed reproduction for Daily Challenge runs.
 */
export function verifySubmittedReplay(params: {
  rawReplay: unknown;
  gridSize: 4 | 5 | 6;
  mode: VerifyScoreMode;
  dailyDate: string | null;
  claimedScore: number;
  claimedBiggestTile: number;
  claimedMoves: number;
}): boolean {
  const { rawReplay, gridSize, mode, dailyDate, claimedScore, claimedBiggestTile, claimedMoves } =
    params;
  if (!rawReplay || typeof rawReplay !== 'object' || Array.isArray(rawReplay)) return false;
  const rec = rawReplay as Record<string, unknown>;
  if (!Array.isArray(rec.initialTiles) || !Array.isArray(rec.replayEvents)) return false;
  if (rec.initialTiles.length !== 2) return false;
  if (rec.replayEvents.length === 0 || rec.replayEvents.length > 4000) return false;

  const allowArcadeFlags = mode === 'arcade';
  const walls = getMazeWalls(gridSize, mode);
  const wallSet = new Set(walls.map((w) => `${w.row},${w.col}`));
  const seenInit = new Set<string>();
  let tiles: SimTile[] = [];
  for (const item of rec.initialTiles) {
    // Initial board spawns at moves=0 never carry Arcade frozen or multiplier flags
    if (!isValidCompactTile(item, gridSize, wallSet, false)) return false;
    if (!isAllowedSpawnValue([], item.v, mode)) return false;
    const key = `${item.r},${item.c}`;
    if (seenInit.has(key)) return false;
    seenInit.add(key);
    tiles.push({
      value: item.v,
      row: item.r,
      col: item.c,
    });
  }

  let dailyRngState = mode === 'daily' && dailyDate ? hashStringToSeed(`daily-${dailyDate}`) : 0;
  const dailyRng = () => {
    const [v, next] = nextSeededRandom(dailyRngState);
    dailyRngState = next;
    return v;
  };

  if (mode === 'daily') {
    if (!dailyDate || gridSize !== 4) return false;
    const s1 = pickSeededSpawn([], 4, 'progressive', [], dailyRng);
    const s2 = pickSeededSpawn(
      s1 ? [{ value: s1.v, row: s1.r, col: s1.c }] : [],
      4,
      'progressive',
      [],
      dailyRng
    );
    if (!s1 || !s2 || tiles.length !== 2) return false;
    if (
      tiles[0].row !== s1.r ||
      tiles[0].col !== s1.c ||
      tiles[0].value !== s1.v ||
      tiles[1].row !== s2.r ||
      tiles[1].col !== s2.c ||
      tiles[1].value !== s2.v
    ) {
      return false;
    }
  }

  let score = 0;
  let moves = 0;
  let freezeActive = false;
  let powerUpMilestoneMax = 64;
  const powerUps: Record<'hammer' | 'swap' | 'freeze', number> =
    mode === 'arcade'
      ? { hammer: 1, swap: 1, freeze: 1 }
      : { hammer: 0, swap: 0, freeze: 0 };

  for (const rawEvt of rec.replayEvents) {
    if (!rawEvt || typeof rawEvt !== 'object' || Array.isArray(rawEvt)) return false;
    const evt = rawEvt as Record<string, unknown>;
    const reportedScore = evt.scoreAfter;
    if (
      typeof reportedScore !== 'number' ||
      !Number.isSafeInteger(reportedScore) ||
      reportedScore < score
    ) {
      return false;
    }

    if (evt.kind === 'powerup') {
      if (mode !== 'arcade' || !Array.isArray(evt.tilesAfter)) return false;
      if (reportedScore !== score) return false;
      if (
        evt.type !== 'hammer' &&
        evt.type !== 'swap' &&
        evt.type !== 'freeze'
      ) {
        return false;
      }
      if (powerUps[evt.type] <= 0) {
        return false;
      }
      if (evt.type === 'freeze' && freezeActive) {
        return false;
      }
      const nextAfter: SimTile[] = [];
      const seenAfter = new Set<string>();
      for (const cell of evt.tilesAfter) {
        if (!isValidCompactTile(cell, gridSize, wallSet, allowArcadeFlags)) return false;
        const key = `${cell.r},${cell.c}`;
        if (seenAfter.has(key)) return false;
        seenAfter.add(key);
        nextAfter.push({
          value: cell.v,
          row: cell.r,
          col: cell.c,
          ...(cell.f === 1 ? { frozen: true } : {}),
          ...(cell.m === 2 ? { multiplier: 2 } : {}),
        });
      }
      if (!isValidPowerUpTransition(evt.type, tiles, nextAfter)) {
        return false;
      }
      powerUps[evt.type] -= 1;
      if (evt.type === 'freeze') {
        freezeActive = true;
      }
      tiles = nextAfter;
      continue;
    }

    if (evt.kind !== 'move') return false;
    if (evt.dir !== 'UP' && evt.dir !== 'DOWN' && evt.dir !== 'LEFT' && evt.dir !== 'RIGHT') {
      return false;
    }

    const moved = simulateMove(tiles, evt.dir, gridSize, mode, walls);
    if (!moved.hasMoved) return false;

    moves += 1;
    // Allow Combo Fever bonus only up to 1.5x of that turn's merge gain, anchored to reported scoreAfter
    const minTurnScore = score + moved.scoreGained;
    const maxTurnScore =
      score + moved.scoreGained + (moved.mergedCount > 0 ? Math.round(moved.scoreGained * 0.5) : 0);
    if (reportedScore < minTurnScore || reportedScore > maxTurnScore) {
      return false;
    }
    score = reportedScore;
    tiles = moved.tiles;
    const emptyCountAfterMove = gridSize * gridSize - wallSet.size - tiles.length;

    if (mode === 'daily') {
      const expectedSpawn = pickSeededSpawn(tiles, 4, 'progressive', [], dailyRng);
      if (expectedSpawn) {
        if (!evt.spawn || !isValidCompactTile(evt.spawn, gridSize, wallSet, false)) return false;
        if (
          evt.spawn.v !== expectedSpawn.v ||
          evt.spawn.r !== expectedSpawn.r ||
          evt.spawn.c !== expectedSpawn.c
        ) {
          return false;
        }
        tiles.push({ value: expectedSpawn.v, row: expectedSpawn.r, col: expectedSpawn.c });
      } else if (evt.spawn !== undefined) {
        return false;
      }
    } else if (freezeActive) {
      if (evt.spawn !== undefined) {
        return false;
      }
      freezeActive = false;
    } else if (emptyCountAfterMove > 0) {
      if (evt.spawn === undefined) {
        return false;
      }
      if (!isValidCompactTile(evt.spawn, gridSize, wallSet, allowArcadeFlags)) return false;
      const sp = evt.spawn as CompactTile;
      if (!isAllowedSpawnValue(tiles, sp.v, mode)) {
        return false;
      }
      if (tiles.some((t) => t.row === sp.r && t.col === sp.c)) {
        return false;
      }
      if (
        mode === 'arcade' &&
        !isEligibleArcadeSpawnFlags(tiles, sp, moves, emptyCountAfterMove)
      ) {
        return false;
      }
      tiles.push({
        value: sp.v,
        row: sp.r,
        col: sp.c,
        ...(sp.f === 1 ? { frozen: true } : {}),
        ...(sp.m === 2 ? { multiplier: 2 } : {}),
      });
    } else if (evt.spawn !== undefined) {
      return false;
    }

    if (mode === 'arcade') {
      const moveBiggest = tiles.reduce((max, t) => Math.max(max, t.value), 1);
      if (moveBiggest >= 128 && moveBiggest > powerUpMilestoneMax) {
        let tier = Math.max(128, powerUpMilestoneMax * 2);
        while (tier <= moveBiggest) {
          const stepIdx = Math.round(Math.log2(tier)) - 7;
          if (stepIdx % 3 === 0) powerUps.hammer += 1;
          else if (stepIdx % 3 === 1) powerUps.swap += 1;
          else powerUps.freeze += 1;
          tier *= 2;
        }
        powerUpMilestoneMax = moveBiggest;
      }
    }
  }

  const peakTile = tiles.reduce((max, t) => Math.max(max, t.value), 1);
  if (claimedScore !== score) return false;
  if (claimedMoves !== moves) return false;
  if (claimedBiggestTile !== peakTile) return false;
  return true;
}
