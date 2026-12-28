import type {
  CompactTileSnapshot,
  GridCell,
  GridSize,
  SpawnMode,
  Tile,
} from '../types/game';
import { initWasmEngine } from '../utils/wasmEngine';
import { scoreCandidateMoves } from '../utils/hintAI';
import { analyzeTopMistakes } from '../utils/replayAndAnalysis';

type AiWorkerRequest =
  | {
      id: number;
      kind: 'scoreMoves';
      tiles: Tile[];
      gridSize: GridSize;
      spawnMode: SpawnMode;
      depthOverride?: number;
      blockedCells: GridCell[];
    }
  | {
      id: number;
      kind: 'analyzeMistakes';
      initialTiles: CompactTileSnapshot[];
      events: Parameters<typeof analyzeTopMistakes>[1];
      gridSize: GridSize;
      spawnMode: SpawnMode;
      topN: number;
      blockedCells: GridCell[];
      initialScore?: number;
      truncatedMoves?: number;
    };

const WASM_INIT_TIMEOUT_MS = 3000;

let wasmReadyPromise: Promise<boolean> | null = null;
function ensureWasmReady(): Promise<boolean> {
  if (!wasmReadyPromise) {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<boolean>((resolve) => {
      timeoutId = setTimeout(() => {
        wasmReadyPromise = null;
        resolve(false);
      }, WASM_INIT_TIMEOUT_MS);
    });

    wasmReadyPromise = Promise.race([
      initWasmEngine().catch(() => false),
      timeoutPromise,
    ]).finally(() => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    });
  }
  return wasmReadyPromise;
}

void ensureWasmReady();

self.onmessage = async (event: MessageEvent<AiWorkerRequest>) => {
  const payload = event.data;
  try {
    await ensureWasmReady();
    if (payload.kind === 'scoreMoves') {
      const candidates = scoreCandidateMoves(
        payload.tiles,
        payload.gridSize,
        payload.spawnMode,
        payload.depthOverride,
        payload.blockedCells
      );
      self.postMessage({ id: payload.id, ok: true, candidates });
      return;
    }

    const findings = analyzeTopMistakes(
      payload.initialTiles,
      payload.events,
      payload.gridSize,
      payload.spawnMode,
      payload.topN,
      payload.blockedCells,
      payload.initialScore ?? 0,
      payload.truncatedMoves ?? 0
    );
    self.postMessage({ id: payload.id, ok: true, findings });
  } catch (err) {
    self.postMessage({
      id: payload.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Worker AI failed',
    });
  }
};
