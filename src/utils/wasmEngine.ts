
import wasmUrl from '../wasm/game2048_engine.wasm?url';
import type { Direction, GridCell, GridSize, SpawnMode, Tile } from '../types/game';

interface WasmEngineExports {
  memory: WebAssembly.Memory;
  wasm_in_values_ptr: () => number;
  wasm_in_rows_ptr: () => number;
  wasm_in_cols_ptr: () => number;
  wasm_in_flags_ptr: () => number;
  wasm_out_values_ptr: () => number;
  wasm_out_rows_ptr: () => number;
  wasm_out_cols_ptr: () => number;
  wasm_out_prev_rows_ptr: () => number;
  wasm_out_prev_cols_ptr: () => number;
  wasm_out_flags_ptr: () => number;
  wasm_out_src_index_ptr: () => number;
  wasm_out_meta_ptr: () => number;
  wasm_cand_dirs_ptr: () => number;
  wasm_cand_scores_ptr: () => number;
  wasm_can_make_any_move: (
    tileCount: number,
    gridSize: number,
    spawnMode: number,
    blockedLo: number,
    blockedHi: number
  ) => number;
  wasm_move_board: (
    tileCount: number,
    dir: number,
    gridSize: number,
    spawnMode: number,
    blockedLo: number,
    blockedHi: number
  ) => number;
  wasm_score_candidates: (
    tileCount: number,
    gridSize: number,
    spawnMode: number,
    depth: number,
    blockedLo: number,
    blockedHi: number
  ) => number;
}

export interface WasmMoveResult {
  tiles: Tile[];
  scoreGained: number;
  hasMoved: boolean;
  mergedCount: number;
  highestMergedTile: number;
}

export interface WasmCandidateScore {
  dir: Direction;
  score: number;
}

const MAX_CELLS = 36;
const FLAG_FROZEN = 1;
const FLAG_MULTIPLIER_2X = 2;

const DIR_TO_CODE: Record<Direction, number> = {
  UP: 0,
  LEFT: 1,
  DOWN: 2,
  RIGHT: 3,
};

const CODE_TO_DIR: Direction[] = ['UP', 'LEFT', 'DOWN', 'RIGHT'];

const MODE_TO_CODE: Record<SpawnMode, number> = {
  progressive: 0,
  classic: 1,
  fibonacci: 2,
  arcade: 3,
  blitz: 4,
  maze: 5,
};

let engineExports: WasmEngineExports | null = null;
let initPromise: Promise<boolean> | null = null;
let wasmEnabled = true;

function isValidWasmExports(raw: WebAssembly.Exports): raw is WasmEngineExports & WebAssembly.Exports {
  return (
    raw.memory instanceof WebAssembly.Memory &&
    typeof raw.wasm_in_values_ptr === 'function' &&
    typeof raw.wasm_in_rows_ptr === 'function' &&
    typeof raw.wasm_in_cols_ptr === 'function' &&
    typeof raw.wasm_in_flags_ptr === 'function' &&
    typeof raw.wasm_out_values_ptr === 'function' &&
    typeof raw.wasm_out_rows_ptr === 'function' &&
    typeof raw.wasm_out_cols_ptr === 'function' &&
    typeof raw.wasm_out_prev_rows_ptr === 'function' &&
    typeof raw.wasm_out_prev_cols_ptr === 'function' &&
    typeof raw.wasm_out_flags_ptr === 'function' &&
    typeof raw.wasm_out_src_index_ptr === 'function' &&
    typeof raw.wasm_out_meta_ptr === 'function' &&
    typeof raw.wasm_cand_dirs_ptr === 'function' &&
    typeof raw.wasm_cand_scores_ptr === 'function' &&
    typeof raw.wasm_can_make_any_move === 'function' &&
    typeof raw.wasm_move_board === 'function' &&
    typeof raw.wasm_score_candidates === 'function'
  );
}

/**
 * Synchronously instantiates the Rust/Wasm engine from raw `.wasm` bytes.
 * Useful in tests and Node runtimes without fetch streaming.
 */
export function initWasmEngineFromBytes(bytes: BufferSource): boolean {
  try {
    if (typeof WebAssembly === 'undefined') return false;
    const mod = new WebAssembly.Module(bytes);
    const instance = new WebAssembly.Instance(mod, {});
    if (!isValidWasmExports(instance.exports)) return false;
    engineExports = instance.exports;
    return true;
  } catch {
    return false;
  }
}

/**
 * Asynchronously fetches and instantiates the Rust/Wasm engine in browsers.
 */
export function initWasmEngine(): Promise<boolean> {
  if (engineExports) return Promise.resolve(true);
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      if (typeof WebAssembly === 'undefined' || typeof fetch !== 'function') {
        return false;
      }
      const res = await fetch(wasmUrl, {
        signal:
          typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? AbortSignal.timeout(4000)
            : undefined,
      });
      if (!res.ok) return false;

      let instance: WebAssembly.Instance;
      if (typeof WebAssembly.instantiateStreaming === 'function') {
        try {
          const streamed = await WebAssembly.instantiateStreaming(res.clone(), {});
          instance = streamed.instance;
        } catch {
          const bytes = await res.arrayBuffer();
          const compiled = await WebAssembly.instantiate(bytes, {});
          instance = compiled.instance;
        }
      } else {
        const bytes = await res.arrayBuffer();
        const compiled = await WebAssembly.instantiate(bytes, {});
        instance = compiled.instance;
      }

      if (!isValidWasmExports(instance.exports)) return false;
      engineExports = instance.exports;
      return true;
    } catch {
      return false;
    }
  })();

  return initPromise;
}

export function isWasmEngineReady(): boolean {
  return wasmEnabled && engineExports !== null;
}

export function setWasmEngineEnabled(enabled: boolean): void {
  wasmEnabled = enabled;
}

function encodeBlockedCells(blockedCells: GridCell[], gridSize: GridSize): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const cell of blockedCells) {
    if (cell.row >= 0 && cell.row < gridSize && cell.col >= 0 && cell.col < gridSize) {
      const idx = cell.row * gridSize + cell.col;
      if (idx < 32) {
        lo = (lo | (1 << idx)) >>> 0;
      } else {
        hi = (hi | (1 << (idx - 32))) >>> 0;
      }
    }
  }
  return [lo, hi];
}

function writeTilesToInputBuffer(
  exp: WasmEngineExports,
  tiles: Tile[],
  gridSize: GridSize
): boolean {
  if (tiles.length > MAX_CELLS) return false;
  const buf = exp.memory.buffer;
  const inValues = new Uint32Array(buf, exp.wasm_in_values_ptr(), MAX_CELLS);
  const inRows = new Uint8Array(buf, exp.wasm_in_rows_ptr(), MAX_CELLS);
  const inCols = new Uint8Array(buf, exp.wasm_in_cols_ptr(), MAX_CELLS);
  const inFlags = new Uint8Array(buf, exp.wasm_in_flags_ptr(), MAX_CELLS);

  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (
      !Number.isInteger(t.value) ||
      t.value <= 0 ||
      t.value > 0xffffffff ||
      !Number.isInteger(t.row) ||
      t.row < 0 ||
      t.row >= gridSize ||
      !Number.isInteger(t.col) ||
      t.col < 0 ||
      t.col >= gridSize
    ) {
      return false;
    }
    inValues[i] = t.value >>> 0;
    inRows[i] = t.row;
    inCols[i] = t.col;
    inFlags[i] = (t.frozen ? FLAG_FROZEN : 0) | (t.multiplier === 2 ? FLAG_MULTIPLIER_2X : 0);
  }
  return true;
}

export function tryWasmMoveBoard(
  currentTiles: Tile[],
  direction: Direction,
  gridSize: GridSize,
  spawnMode: SpawnMode,
  blockedCells: GridCell[],
  generateTileId: () => string
): WasmMoveResult | null {
  if (!wasmEnabled || !engineExports) return null;
  const exp = engineExports;
  if (!writeTilesToInputBuffer(exp, currentTiles, gridSize)) return null;

  const [blockedLo, blockedHi] = encodeBlockedCells(blockedCells, gridSize);
  const outCount = exp.wasm_move_board(
    currentTiles.length,
    DIR_TO_CODE[direction],
    gridSize,
    MODE_TO_CODE[spawnMode],
    blockedLo,
    blockedHi
  );

  const buf = exp.memory.buffer;
  const meta = new Uint32Array(buf, exp.wasm_out_meta_ptr(), 5);
  const outValues = new Uint32Array(buf, exp.wasm_out_values_ptr(), outCount);
  const outRows = new Uint8Array(buf, exp.wasm_out_rows_ptr(), outCount);
  const outCols = new Uint8Array(buf, exp.wasm_out_cols_ptr(), outCount);
  const outPrevRows = new Uint8Array(buf, exp.wasm_out_prev_rows_ptr(), outCount);
  const outPrevCols = new Uint8Array(buf, exp.wasm_out_prev_cols_ptr(), outCount);
  const outFlags = new Uint8Array(buf, exp.wasm_out_flags_ptr(), outCount);
  const outSrcIndex = new Int8Array(buf, exp.wasm_out_src_index_ptr(), outCount);

  const tiles: Tile[] = new Array(outCount);
  for (let i = 0; i < outCount; i++) {
    const srcIdx = outSrcIndex[i];
    const flag = outFlags[i];
    const isFrozen = (flag & FLAG_FROZEN) !== 0;

    if (srcIdx >= 0 && srcIdx < currentTiles.length) {
      const orig = currentTiles[srcIdx];
      tiles[i] = {
        ...orig,
        row: outRows[i],
        col: outCols[i],
        prevRow: outPrevRows[i],
        prevCol: outPrevCols[i],
        isMerged: false,
        isNew: false,
        ...(orig.frozen !== undefined || isFrozen ? { frozen: isFrozen } : {}),
      };
    } else {
      tiles[i] = {
        id: generateTileId(),
        value: outValues[i],
        row: outRows[i],
        col: outCols[i],
        prevRow: outPrevRows[i],
        prevCol: outPrevCols[i],
        isMerged: true,
        isNew: false,
      };
    }
  }

  return {
    tiles,
    hasMoved: meta[1] === 1,
    scoreGained: meta[2],
    mergedCount: meta[3],
    highestMergedTile: meta[4],
  };
}

export function tryWasmCanMakeAnyMove(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode,
  blockedCells: GridCell[]
): boolean | null {
  if (!wasmEnabled || !engineExports) return null;
  const exp = engineExports;
  if (!writeTilesToInputBuffer(exp, tiles, gridSize)) return null;

  const [blockedLo, blockedHi] = encodeBlockedCells(blockedCells, gridSize);
  const res = exp.wasm_can_make_any_move(
    tiles.length,
    gridSize,
    MODE_TO_CODE[spawnMode],
    blockedLo,
    blockedHi
  );
  return res === 1;
}

export function tryWasmScoreCandidateMoves(
  tiles: Tile[],
  gridSize: GridSize,
  spawnMode: SpawnMode,
  depth: number,
  blockedCells: GridCell[]
): WasmCandidateScore[] | null {
  if (!wasmEnabled || !engineExports) return null;
  const exp = engineExports;
  if (!writeTilesToInputBuffer(exp, tiles, gridSize)) return null;

  const [blockedLo, blockedHi] = encodeBlockedCells(blockedCells, gridSize);
  const candCount = exp.wasm_score_candidates(
    tiles.length,
    gridSize,
    MODE_TO_CODE[spawnMode],
    depth,
    blockedLo,
    blockedHi
  );

  const buf = exp.memory.buffer;
  const dirs = new Uint8Array(buf, exp.wasm_cand_dirs_ptr(), candCount);
  const scores = new Float64Array(buf, exp.wasm_cand_scores_ptr(), candCount);

  const candidates: WasmCandidateScore[] = [];
  for (let i = 0; i < candCount; i++) {
    const dir = CODE_TO_DIR[dirs[i]];
    if (dir) {
      candidates.push({ dir, score: scores[i] });
    }
  }
  return candidates;
}
