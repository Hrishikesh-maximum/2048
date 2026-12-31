import type {
  CompactTileSnapshot,
  Direction,
  GridCell,
  GridSize,
  MistakeFinding,
  ReplayEvent,
  SpawnMode,
  Tile,
} from '../types/game';
import type { ScoredMoveCandidate } from './hintAI';

type PendingResolver = {
  resolve: (value: unknown) => void;
  reject: (err: unknown) => void;
};

let sharedWorker: Worker | null = null;
let workerFailed = false;
let nextRequestId = 0;
const pendingRequests = new Map<number, PendingResolver>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') {
    return null;
  }
  if (!sharedWorker) {
    try {
      sharedWorker = new Worker(new URL('../workers/aiWorker.ts', import.meta.url), {
        type: 'module',
      });
      sharedWorker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; candidates?: ScoredMoveCandidate[]; findings?: MistakeFinding[]; error?: string }>) => {
        const data = event.data;
        const entry = pendingRequests.get(data.id);
        if (!entry) return;
        pendingRequests.delete(data.id);
        if (!data.ok) {
          entry.reject(new Error(data.error || 'Worker AI error'));
          return;
        }
        entry.resolve(data.candidates ?? data.findings);
      };
      sharedWorker.onerror = () => {
        workerFailed = true;
        sharedWorker?.terminate();
        sharedWorker = null;
        for (const [, entry] of pendingRequests) {
          entry.reject(new Error('AI worker terminated'));
        }
        pendingRequests.clear();
      };
    } catch {
      workerFailed = true;
      return null;
    }
  }
  return sharedWorker;
}

/**
 * Computes Expectimax move candidates in a background Web Worker when available,
 * transparently falling back to the synchronous engine in headless/SSR/test runtimes.
 */
export async function scoreCandidateMovesAsync(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = [],
  signal?: AbortSignal,
  depthOverride?: number
): Promise<ScoredMoveCandidate[]> {
  if (signal?.aborted) return [];
  const worker = getWorker();
  if (!worker) {
    const { scoreCandidateMoves } = await import('./hintAI');
    return scoreCandidateMoves(tiles, gridSize, spawnMode, depthOverride, blockedCells);
  }

  const id = ++nextRequestId;
  try {
    return await new Promise<ScoredMoveCandidate[]>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('ABORTED'));
        return;
      }
      const onAbort = () => {
        pendingRequests.delete(id);
        reject(new Error('ABORTED'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      pendingRequests.set(id, {
        resolve: (val) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(val as ScoredMoveCandidate[]);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
      });
      worker.postMessage({
        id,
        kind: 'scoreMoves',
        tiles,
        gridSize,
        spawnMode,
        depthOverride,
        blockedCells,
      });
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message === 'ABORTED')) {
      return [];
    }
    const { scoreCandidateMoves } = await import('./hintAI');
    return scoreCandidateMoves(tiles, gridSize, spawnMode, depthOverride, blockedCells);
  }
}

/**
 * Computes the top recommended move direction via background Web Worker when available.
 */
export async function getBestMoveHintAsync(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode = 'progressive',
  blockedCells: GridCell[] = [],
  signal?: AbortSignal
): Promise<Direction | null> {
  const candidates = await scoreCandidateMovesAsync(
    tiles,
    gridSize,
    spawnMode,
    blockedCells,
    signal
  );
  return candidates.length > 0 ? candidates[0].dir : null;
}

/**
 * Runs replay Expectimax mistake analysis in the Web Worker when available so opening
 * Replay & Mistakes never blocks UI thread rendering.
 */
export async function analyzeTopMistakesAsync(
  initialTiles: CompactTileSnapshot[],
  events: ReplayEvent[],
  gridSize: GridSize,
  spawnMode: SpawnMode,
  topN: number = 3,
  blockedCells: GridCell[] = [],
  signal?: AbortSignal,
  checkpoint?: { initialScore?: number; truncatedMoves?: number }
): Promise<MistakeFinding[]> {
  if (signal?.aborted) return [];
  const worker = getWorker();
  if (!worker) {
    const { analyzeTopMistakes } = await import('./replayAndAnalysis');
    return analyzeTopMistakes(
      initialTiles,
      events,
      gridSize,
      spawnMode,
      topN,
      blockedCells,
      checkpoint?.initialScore ?? 0,
      checkpoint?.truncatedMoves ?? 0
    );
  }

  const id = ++nextRequestId;
  try {
    return await new Promise<MistakeFinding[]>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('ABORTED'));
        return;
      }
      const onAbort = () => {
        pendingRequests.delete(id);
        reject(new Error('ABORTED'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      pendingRequests.set(id, {
        resolve: (val) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(val as MistakeFinding[]);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
      });
      worker.postMessage({
        id,
        kind: 'analyzeMistakes',
        initialTiles,
        events,
        gridSize,
        spawnMode,
        topN,
        blockedCells,
        initialScore: checkpoint?.initialScore ?? 0,
        truncatedMoves: checkpoint?.truncatedMoves ?? 0,
      });
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message === 'ABORTED')) {
      return [];
    }
    const { analyzeTopMistakes } = await import('./replayAndAnalysis');
    return analyzeTopMistakes(
      initialTiles,
      events,
      gridSize,
      spawnMode,
      topN,
      blockedCells,
      checkpoint?.initialScore ?? 0,
      checkpoint?.truncatedMoves ?? 0
    );
  }
}
