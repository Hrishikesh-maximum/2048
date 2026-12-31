#![cfg_attr(target_arch = "wasm32", no_std)]

use core::cell::UnsafeCell;

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_info: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const MAX_GRID: usize = 6;
const MAX_CELLS: usize = MAX_GRID * MAX_GRID;

const MODE_FIBONACCI: u32 = 2;

const DIR_UP: u32 = 0;
const DIR_LEFT: u32 = 1;
const DIR_DOWN: u32 = 2;
const DIR_RIGHT: u32 = 3;

const FLAG_FROZEN: u8 = 1;
const FLAG_MULTIPLIER_2X: u8 = 2;
const FLAG_MERGED: u8 = 4;

const FIB_SEQ: [u32; 40] = {
    let mut seq = [0u32; 40];
    seq[0] = 1;
    seq[1] = 2;
    let mut i = 2;
    while i < 40 {
        seq[i] = seq[i - 1] + seq[i - 2];
        i += 1;
    }
    seq
};

struct SyncCell<T>(UnsafeCell<T>);
unsafe impl<T> Sync for SyncCell<T> {}

#[repr(C)]
struct EngineIo {
    cand_scores: [f64; 4],

    in_values: [u32; MAX_CELLS],
    out_values: [u32; MAX_CELLS],
    // [out_count, has_moved, score_gained, merged_count, highest_merged]
    out_meta: [u32; 5],

    in_rows: [u8; MAX_CELLS],
    in_cols: [u8; MAX_CELLS],
    in_flags: [u8; MAX_CELLS],

    out_rows: [u8; MAX_CELLS],
    out_cols: [u8; MAX_CELLS],
    out_prev_rows: [u8; MAX_CELLS],
    out_prev_cols: [u8; MAX_CELLS],
    out_flags: [u8; MAX_CELLS],
    out_src_index: [i8; MAX_CELLS],

    cand_dirs: [u8; 4],
}

impl EngineIo {
    const fn new() -> Self {
        Self {
            cand_scores: [0.0; 4],
            in_values: [0; MAX_CELLS],
            out_values: [0; MAX_CELLS],
            out_meta: [0; 5],
            in_rows: [0; MAX_CELLS],
            in_cols: [0; MAX_CELLS],
            in_flags: [0; MAX_CELLS],
            out_rows: [0; MAX_CELLS],
            out_cols: [0; MAX_CELLS],
            out_prev_rows: [0; MAX_CELLS],
            out_prev_cols: [0; MAX_CELLS],
            out_flags: [0; MAX_CELLS],
            out_src_index: [-1; MAX_CELLS],
            cand_dirs: [0; 4],
        }
    }
}

static IO: SyncCell<EngineIo> = SyncCell(UnsafeCell::new(EngineIo::new()));

#[derive(Clone, Copy)]
struct SimBoard {
    values: [u32; MAX_CELLS],
    flags: [u8; MAX_CELLS],
    tile_count: usize,
}

impl SimBoard {
    const fn empty() -> Self {
        Self {
            values: [0; MAX_CELLS],
            flags: [0; MAX_CELLS],
            tile_count: 0,
        }
    }

    #[inline]
    fn from_io(io: &EngineIo, tile_count: u32, grid_size: usize) -> Self {
        let mut board = Self::empty();
        let count = (tile_count as usize).min(MAX_CELLS);
        for i in 0..count {
            let r = io.in_rows[i] as usize;
            let c = io.in_cols[i] as usize;
            let val = io.in_values[i];
            if val > 0 && r < grid_size && c < grid_size {
                let idx = r * grid_size + c;
                if board.values[idx] == 0 {
                    board.tile_count += 1;
                }
                board.values[idx] = val;
                board.flags[idx] = io.in_flags[i] & (FLAG_FROZEN | FLAG_MULTIPLIER_2X);
            }
        }
        board
    }
}

#[derive(Clone, Copy)]
struct LineSlot {
    value: u32,
    row: usize,
    col: usize,
    flags: u8,
    src_idx: i8,
}

impl LineSlot {
    const EMPTY: Self = Self {
        value: 0,
        row: 0,
        col: 0,
        flags: 0,
        src_idx: -1,
    };
}

#[derive(Clone, Copy)]
struct DetailedOutTile {
    value: u32,
    row: u8,
    col: u8,
    prev_row: u8,
    prev_col: u8,
    flags: u8,
    src_idx: i8,
}

impl DetailedOutTile {
    const EMPTY: Self = Self {
        value: 0,
        row: 0,
        col: 0,
        prev_row: 0,
        prev_col: 0,
        flags: 0,
        src_idx: -1,
    };
}

#[inline]
fn clamp_grid_size(grid_size: u32) -> usize {
    match grid_size {
        4..=6 => grid_size as usize,
        _ if grid_size < 4 => 4,
        _ => 6,
    }
}

#[inline]
fn pack_blocked_mask(lo: u32, hi: u32, grid_size: usize) -> (u64, usize) {
    let raw = (lo as u64) | ((hi as u64) << 32);
    let cells = grid_size * grid_size;
    let valid_mask = if cells >= 64 {
        u64::MAX
    } else {
        (1u64 << cells) - 1
    };
    let masked = raw & valid_mask;
    (masked, masked.count_ones() as usize)
}

#[inline]
fn is_blocked(blocked_mask: u64, row: usize, col: usize, grid_size: usize) -> bool {
    let idx = row * grid_size + col;
    ((blocked_mask >> idx) & 1) != 0
}

#[inline]
fn fib_index(v: u32) -> Option<usize> {
    if v == 0 {
        return None;
    }
    FIB_SEQ.binary_search(&v).ok()
}

#[inline]
fn can_values_merge(a: u32, b: u32, spawn_mode: u32) -> bool {
    if a == 0 || b == 0 {
        return false;
    }
    if spawn_mode == MODE_FIBONACCI {
        if a == 1 && b == 1 {
            return true;
        }
        if let (Some(ia), Some(ib)) = (fib_index(a), fib_index(b)) {
            return ia.abs_diff(ib) == 1;
        }
        return false;
    }
    a == b
}

#[inline]
fn can_cells_merge(val_a: u32, flags_a: u8, val_b: u32, flags_b: u8, spawn_mode: u32) -> bool {
    if (flags_a & FLAG_FROZEN) != 0 || (flags_b & FLAG_FROZEN) != 0 {
        return false;
    }
    can_values_merge(val_a, val_b, spawn_mode)
}

#[inline]
fn move_board_sim(
    board: &SimBoard,
    dir: u32,
    grid_size: usize,
    spawn_mode: u32,
    blocked_mask: u64,
) -> (SimBoard, bool, u32) {
    let is_horizontal = dir == DIR_LEFT || dir == DIR_RIGHT;
    let is_forward = dir == DIR_RIGHT || dir == DIR_DOWN;

    let mut next = SimBoard::empty();
    let mut has_moved = false;
    let mut score_gained: u32 = 0;

    let mut merged_rows = [0usize; MAX_CELLS];
    let mut merged_cols = [0usize; MAX_CELLS];
    let mut merged_pos_count = 0usize;

    for line_idx in 0..grid_size {
        let mut seg_start = 0usize;
        for pos in 0..=grid_size {
            let wall = if pos == grid_size {
                true
            } else if is_horizontal {
                is_blocked(blocked_mask, line_idx, pos, grid_size)
            } else {
                is_blocked(blocked_mask, pos, line_idx, grid_size)
            };

            if wall {
                if pos > seg_start {
                    let seg_end = pos - 1;
                    let mut slots = [LineSlot::EMPTY; MAX_GRID];
                    let mut len = 0usize;

                    if is_forward {
                        let mut p = seg_end;
                        loop {
                            let (r, c) = if is_horizontal {
                                (line_idx, p)
                            } else {
                                (p, line_idx)
                            };
                            let idx = r * grid_size + c;
                            let val = board.values[idx];
                            if val > 0 {
                                slots[len] = LineSlot {
                                    value: val,
                                    row: r,
                                    col: c,
                                    flags: board.flags[idx],
                                    src_idx: -1,
                                };
                                len += 1;
                            }
                            if p == seg_start {
                                break;
                            }
                            p -= 1;
                        }
                    } else {
                        for p in seg_start..=seg_end {
                            let (r, c) = if is_horizontal {
                                (line_idx, p)
                            } else {
                                (p, line_idx)
                            };
                            let idx = r * grid_size + c;
                            let val = board.values[idx];
                            if val > 0 {
                                slots[len] = LineSlot {
                                    value: val,
                                    row: r,
                                    col: c,
                                    flags: board.flags[idx],
                                    src_idx: -1,
                                };
                                len += 1;
                            }
                        }
                    }

                    if len > 0 {
                        let mut target_idx = if is_forward {
                            seg_end as isize
                        } else {
                            seg_start as isize
                        };
                        let step: isize = if is_forward { -1 } else { 1 };
                        let mut i = 0usize;

                        while i < len {
                            let curr = slots[i];
                            if (curr.flags & FLAG_FROZEN) != 0 {
                                let pinned_pos = if is_horizontal { curr.col } else { curr.row };
                                let dest_idx = curr.row * grid_size + curr.col;
                                next.values[dest_idx] = curr.value;
                                next.flags[dest_idx] = curr.flags & !FLAG_MERGED;
                                next.tile_count += 1;
                                target_idx = (pinned_pos as isize) + step;
                                i += 1;
                                continue;
                            }

                            if i + 1 < len {
                                let nxt = slots[i + 1];
                                if (nxt.flags & FLAG_FROZEN) == 0
                                    && can_values_merge(curr.value, nxt.value, spawn_mode)
                                {
                                    let merged_val = curr.value.saturating_add(nxt.value);
                                    let mult = if (curr.flags & FLAG_MULTIPLIER_2X) != 0
                                        || (nxt.flags & FLAG_MULTIPLIER_2X) != 0
                                    {
                                        2
                                    } else {
                                        1
                                    };
                                    score_gained = score_gained
                                        .saturating_add(merged_val.saturating_mul(mult));

                                    let t_pos = target_idx as usize;
                                    let (dest_r, dest_c) = if is_horizontal {
                                        (line_idx, t_pos)
                                    } else {
                                        (t_pos, line_idx)
                                    };
                                    if curr.row != dest_r
                                        || curr.col != dest_c
                                        || nxt.row != dest_r
                                        || nxt.col != dest_c
                                    {
                                        has_moved = true;
                                    }

                                    let dest_idx = dest_r * grid_size + dest_c;
                                    next.values[dest_idx] = merged_val;
                                    next.flags[dest_idx] = 0;
                                    next.tile_count += 1;

                                    merged_rows[merged_pos_count] = dest_r;
                                    merged_cols[merged_pos_count] = dest_c;
                                    merged_pos_count += 1;

                                    target_idx += step;
                                    i += 2;
                                    continue;
                                }
                            }

                            let t_pos = target_idx as usize;
                            let (dest_r, dest_c) = if is_horizontal {
                                (line_idx, t_pos)
                            } else {
                                (t_pos, line_idx)
                            };
                            if curr.row != dest_r || curr.col != dest_c {
                                has_moved = true;
                            }
                            let dest_idx = dest_r * grid_size + dest_c;
                            next.values[dest_idx] = curr.value;
                            next.flags[dest_idx] = curr.flags & !FLAG_MERGED;
                            next.tile_count += 1;

                            target_idx += step;
                            i += 1;
                        }
                    }
                }
                seg_start = pos + 1;
            }
        }
    }

    if merged_pos_count > 0 {
        for r in 0..grid_size {
            for c in 0..grid_size {
                let idx = r * grid_size + c;
                if (next.flags[idx] & FLAG_FROZEN) == 0 {
                    continue;
                }
                for m in 0..merged_pos_count {
                    if r.abs_diff(merged_rows[m]) + c.abs_diff(merged_cols[m]) == 1 {
                        next.flags[idx] &= !FLAG_FROZEN;
                        break;
                    }
                }
            }
        }
    }

    (next, has_moved, score_gained)
}

#[inline]
fn can_make_any_move_sim(
    board: &SimBoard,
    grid_size: usize,
    spawn_mode: u32,
    blocked_mask: u64,
    blocked_count: usize,
) -> bool {
    let playable = (grid_size * grid_size).saturating_sub(blocked_count);
    if board.tile_count < playable {
        return true;
    }

    for r in 0..grid_size {
        for c in 0..grid_size {
            if is_blocked(blocked_mask, r, c, grid_size) {
                continue;
            }
            let idx = r * grid_size + c;
            let val = board.values[idx];
            if val == 0 {
                return true;
            }
            let flags = board.flags[idx];
            if c + 1 < grid_size && !is_blocked(blocked_mask, r, c + 1, grid_size) {
                let r_idx = r * grid_size + (c + 1);
                let r_val = board.values[r_idx];
                if r_val == 0 || can_cells_merge(val, flags, r_val, board.flags[r_idx], spawn_mode)
                {
                    return true;
                }
            }
            if r + 1 < grid_size && !is_blocked(blocked_mask, r + 1, c, grid_size) {
                let d_idx = (r + 1) * grid_size + c;
                let d_val = board.values[d_idx];
                if d_val == 0 || can_cells_merge(val, flags, d_val, board.flags[d_idx], spawn_mode)
                {
                    return true;
                }
            }
        }
    }

    false
}

#[inline]
fn fast_log2_u32(val: u32) -> f64 {
    if val <= 1 {
        return 0.0;
    }
    if val.is_power_of_two() {
        return val.trailing_zeros() as f64;
    }
    let exp = 31 - val.leading_zeros();
    let denom = (1u64 << exp) as f64;
    let m = (val as f64) / denom;
    let u = (m - 1.0) / (m + 1.0);
    let u2 = u * u;
    let series = 1.0
        + u2 * (1.0 / 3.0
            + u2 * (1.0 / 5.0
                + u2 * (1.0 / 7.0
                    + u2 * (1.0 / 9.0
                        + u2 * (1.0 / 11.0 + u2 * (1.0 / 13.0 + u2 * (1.0 / 15.0)))))));
    (exp as f64) + (2.0 * u * series) * core::f64::consts::LOG2_E
}

#[inline]
fn snake_weight(ar: usize, ac: usize, grid_size: usize, n2_f: f64) -> f64 {
    let sc = if (ar & 1) == 0 {
        ac
    } else {
        grid_size - 1 - ac
    };
    let pos = ar * grid_size + sc;
    let d = ((grid_size * grid_size - pos) as f64) / n2_f;
    d * d
}

#[inline]
fn evaluate_board(
    board: &SimBoard,
    grid_size: usize,
    spawn_mode: u32,
    blocked_mask: u64,
    blocked_count: usize,
) -> f64 {
    let mut max_val: u32 = 0;
    let mut max_row: usize = 0;
    let mut max_col: usize = 0;
    let mut total_log_sum: f64 = 0.0;
    let mut arcade_adj: f64 = 0.0;

    let mut s0: f64 = 0.0;
    let mut s1: f64 = 0.0;
    let mut s2: f64 = 0.0;
    let mut s3: f64 = 0.0;
    let mut s4: f64 = 0.0;
    let mut s5: f64 = 0.0;
    let mut s6: f64 = 0.0;
    let mut s7: f64 = 0.0;

    let n2_f = (grid_size * grid_size) as f64;
    let mut logs = [0.0f64; MAX_CELLS];

    for r in 0..grid_size {
        for c in 0..grid_size {
            let idx = r * grid_size + c;
            let val = board.values[idx];
            if val > 0 {
                let lg = fast_log2_u32(val);
                logs[idx] = lg;
                total_log_sum += lg;
                if val > max_val {
                    max_val = val;
                    max_row = r;
                    max_col = c;
                }

                let flag = board.flags[idx];
                if (flag & FLAG_FROZEN) != 0 {
                    arcade_adj -= 0.9;
                }
                if (flag & FLAG_MULTIPLIER_2X) != 0 {
                    arcade_adj += 1.2;
                }

                let fr = grid_size - 1 - r;
                let fc = grid_size - 1 - c;
                s0 += lg * snake_weight(r, c, grid_size, n2_f);
                s1 += lg * snake_weight(r, fc, grid_size, n2_f);
                s2 += lg * snake_weight(fr, c, grid_size, n2_f);
                s3 += lg * snake_weight(fr, fc, grid_size, n2_f);
                s4 += lg * snake_weight(c, r, grid_size, n2_f);
                s5 += lg * snake_weight(c, fr, grid_size, n2_f);
                s6 += lg * snake_weight(fc, r, grid_size, n2_f);
                s7 += lg * snake_weight(fc, fr, grid_size, n2_f);
            }
        }
    }

    let playable = (grid_size * grid_size).saturating_sub(blocked_count);
    let empty_count = playable.saturating_sub(board.tile_count) as f64;

    let mut mono_lr = 0.0f64;
    let mut mono_rl = 0.0f64;
    let mut mono_ud = 0.0f64;
    let mut mono_du = 0.0f64;
    let mut smoothness = 0.0f64;
    let mut trap_penalty = 0.0f64;

    for r in 0..grid_size {
        for c in 0..grid_size {
            let idx = r * grid_size + c;
            let curr = board.values[idx];
            let curr_log = logs[idx];

            if c + 1 < grid_size {
                let r_idx = idx + 1;
                let right = board.values[r_idx];
                let right_log = logs[r_idx];
                if curr_log > right_log {
                    mono_lr += right_log - curr_log;
                } else {
                    mono_rl += curr_log - right_log;
                }
                if curr > 0 && right > 0 {
                    smoothness -= (curr_log - right_log).abs();
                    if can_values_merge(curr, right, spawn_mode) {
                        smoothness += curr_log * 0.7;
                    }
                }
            }

            if r + 1 < grid_size {
                let d_idx = idx + grid_size;
                let down = board.values[d_idx];
                let down_log = logs[d_idx];
                if curr_log > down_log {
                    mono_ud += down_log - curr_log;
                } else {
                    mono_du += curr_log - down_log;
                }
                if curr > 0 && down > 0 {
                    smoothness -= (curr_log - down_log).abs();
                    if can_values_merge(curr, down, spawn_mode) {
                        smoothness += curr_log * 0.7;
                    }
                }
            }

            if curr > 0 {
                let mut has_empty_adj = false;
                let mut has_merge_adj = false;
                let mut has_tile_adj = false;
                let mut min_adj_log = f64::INFINITY;

                let dirs: [(isize, isize); 4] = [(-1, 0), (1, 0), (0, -1), (0, 1)];
                for &(dr, dc) in &dirs {
                    let nr = (r as isize) + dr;
                    let nc = (c as isize) + dc;
                    if nr < 0 || nc < 0 || nr >= grid_size as isize || nc >= grid_size as isize {
                        continue;
                    }
                    let nr_u = nr as usize;
                    let nc_u = nc as usize;
                    if is_blocked(blocked_mask, nr_u, nc_u, grid_size) {
                        continue;
                    }
                    let n_idx = nr_u * grid_size + nc_u;
                    let n_val = board.values[n_idx];
                    if n_val == 0 {
                        has_empty_adj = true;
                        break;
                    }
                    has_tile_adj = true;
                    if can_values_merge(curr, n_val, spawn_mode) {
                        has_merge_adj = true;
                        break;
                    }
                    let n_log = logs[n_idx];
                    if n_log < min_adj_log {
                        min_adj_log = n_log;
                    }
                }

                if !has_empty_adj && !has_merge_adj && has_tile_adj && curr_log < min_adj_log {
                    trap_penalty += (min_adj_log - curr_log).min(4.0) * 1.1;
                }
            }
        }
    }

    let monotonicity = mono_lr.max(mono_rl) + mono_ud.max(mono_du);
    let in_corner =
        (max_row == 0 || max_row == grid_size - 1) && (max_col == 0 || max_col == grid_size - 1);
    let corner_bonus = if in_corner {
        fast_log2_u32(max_val.max(2)) * 3.5
    } else {
        0.0
    };
    let best_snake = s0.max(s1).max(s2).max(s3).max(s4).max(s5).max(s6).max(s7);

    empty_count * 3.2
        + monotonicity * 1.4
        + smoothness * 0.35
        + corner_bonus
        + best_snake * 0.55
        + total_log_sum * 0.25
        + arcade_adj
        - trap_penalty
}

fn search_best_score(
    board: &SimBoard,
    grid_size: usize,
    depth: i32,
    is_player_turn: bool,
    spawn_mode: u32,
    blocked_mask: u64,
    blocked_count: usize,
) -> f64 {
    if !can_make_any_move_sim(board, grid_size, spawn_mode, blocked_mask, blocked_count) {
        return evaluate_board(board, grid_size, spawn_mode, blocked_mask, blocked_count)
            - 10_000.0;
    }
    if depth <= 0 {
        return evaluate_board(board, grid_size, spawn_mode, blocked_mask, blocked_count);
    }

    if is_player_turn {
        let mut best = f64::NEG_INFINITY;
        for dir in [DIR_UP, DIR_LEFT, DIR_DOWN, DIR_RIGHT] {
            let (next_board, has_moved, score_gained) =
                move_board_sim(board, dir, grid_size, spawn_mode, blocked_mask);
            if !has_moved {
                continue;
            }
            let val = (score_gained as f64) * 0.05
                + search_best_score(
                    &next_board,
                    grid_size,
                    depth - 1,
                    false,
                    spawn_mode,
                    blocked_mask,
                    blocked_count,
                );
            if val > best {
                best = val;
            }
        }
        if best == f64::NEG_INFINITY {
            return evaluate_board(board, grid_size, spawn_mode, blocked_mask, blocked_count)
                - 10_000.0;
        }
        return best;
    }

    let mut empty_indices = [0usize; MAX_CELLS];
    let mut empty_len = 0usize;
    for r in 0..grid_size {
        for c in 0..grid_size {
            if is_blocked(blocked_mask, r, c, grid_size) {
                continue;
            }
            let idx = r * grid_size + c;
            if board.values[idx] == 0 {
                empty_indices[empty_len] = idx;
                empty_len += 1;
            }
        }
    }

    if empty_len == 0 {
        return evaluate_board(board, grid_size, spawn_mode, blocked_mask, blocked_count);
    }

    let low_val = if spawn_mode == MODE_FIBONACCI { 1 } else { 2 };
    let high_val = if spawn_mode == MODE_FIBONACCI { 2 } else { 4 };

    if empty_len <= 6 {
        let mut total = 0.0f64;
        for &idx in empty_indices.iter().take(empty_len) {
            let mut low_spawned = *board;
            low_spawned.values[idx] = low_val;
            low_spawned.flags[idx] = 0;
            low_spawned.tile_count += 1;
            let low_score = search_best_score(
                &low_spawned,
                grid_size,
                depth - 1,
                true,
                spawn_mode,
                blocked_mask,
                blocked_count,
            );

            let mut high_spawned = *board;
            high_spawned.values[idx] = high_val;
            high_spawned.flags[idx] = 0;
            high_spawned.tile_count += 1;
            let high_score = search_best_score(
                &high_spawned,
                grid_size,
                depth - 1,
                true,
                spawn_mode,
                blocked_mask,
                blocked_count,
            );

            total += 0.9 * low_score + 0.1 * high_score;
        }
        return total / (empty_len as f64);
    }

    let sample_step = (empty_len / 6).max(1);
    let mut total = 0.0f64;
    let mut samples = 0usize;

    let mut i = 0usize;
    while i < empty_len && samples < 6 {
        let mut spawned = *board;
        let idx = empty_indices[i];
        spawned.values[idx] = low_val;
        spawned.flags[idx] = 0;
        spawned.tile_count += 1;

        total += search_best_score(
            &spawned,
            grid_size,
            depth - 1,
            true,
            spawn_mode,
            blocked_mask,
            blocked_count,
        );
        samples += 1;
        i += sample_step;
    }

    total / (samples as f64)
}

#[no_mangle]
pub extern "C" fn wasm_in_values_ptr() -> *mut u32 {
    unsafe { (*IO.0.get()).in_values.as_mut_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_in_rows_ptr() -> *mut u8 {
    unsafe { (*IO.0.get()).in_rows.as_mut_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_in_cols_ptr() -> *mut u8 {
    unsafe { (*IO.0.get()).in_cols.as_mut_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_in_flags_ptr() -> *mut u8 {
    unsafe { (*IO.0.get()).in_flags.as_mut_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_values_ptr() -> *const u32 {
    unsafe { (*IO.0.get()).out_values.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_rows_ptr() -> *const u8 {
    unsafe { (*IO.0.get()).out_rows.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_cols_ptr() -> *const u8 {
    unsafe { (*IO.0.get()).out_cols.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_prev_rows_ptr() -> *const u8 {
    unsafe { (*IO.0.get()).out_prev_rows.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_prev_cols_ptr() -> *const u8 {
    unsafe { (*IO.0.get()).out_prev_cols.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_flags_ptr() -> *const u8 {
    unsafe { (*IO.0.get()).out_flags.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_src_index_ptr() -> *const i8 {
    unsafe { (*IO.0.get()).out_src_index.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_out_meta_ptr() -> *const u32 {
    unsafe { (*IO.0.get()).out_meta.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_cand_dirs_ptr() -> *const u8 {
    unsafe { (*IO.0.get()).cand_dirs.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_cand_scores_ptr() -> *const f64 {
    unsafe { (*IO.0.get()).cand_scores.as_ptr() }
}

#[no_mangle]
pub extern "C" fn wasm_can_make_any_move(
    tile_count: u32,
    grid_size: u32,
    spawn_mode: u32,
    blocked_lo: u32,
    blocked_hi: u32,
) -> u32 {
    let gs = clamp_grid_size(grid_size);
    let (blocked_mask, blocked_count) = pack_blocked_mask(blocked_lo, blocked_hi, gs);
    let io = unsafe { &*IO.0.get() };
    let board = SimBoard::from_io(io, tile_count, gs);
    if can_make_any_move_sim(&board, gs, spawn_mode, blocked_mask, blocked_count) {
        1
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn wasm_move_board(
    tile_count: u32,
    dir: u32,
    grid_size: u32,
    spawn_mode: u32,
    blocked_lo: u32,
    blocked_hi: u32,
) -> u32 {
    let gs = clamp_grid_size(grid_size);
    let (blocked_mask, _) = pack_blocked_mask(blocked_lo, blocked_hi, gs);
    let io = unsafe { &mut *IO.0.get() };
    let count = (tile_count as usize).min(MAX_CELLS);

    let is_horizontal = dir == DIR_LEFT || dir == DIR_RIGHT;
    let is_forward = dir == DIR_RIGHT || dir == DIR_DOWN;

    let mut has_moved = false;
    let mut score_gained: u32 = 0;
    let mut merged_count: u32 = 0;
    let mut highest_merged: u32 = 0;

    let mut out_tiles = [DetailedOutTile::EMPTY; MAX_CELLS];
    let mut out_len = 0usize;

    let mut merged_rows = [0usize; MAX_CELLS];
    let mut merged_cols = [0usize; MAX_CELLS];
    let mut merged_pos_count = 0usize;

    for line_idx in 0..gs {
        let mut seg_start = 0usize;
        for pos in 0..=gs {
            let wall = if pos == gs {
                true
            } else if is_horizontal {
                is_blocked(blocked_mask, line_idx, pos, gs)
            } else {
                is_blocked(blocked_mask, pos, line_idx, gs)
            };

            if wall {
                if pos > seg_start {
                    let seg_end = pos - 1;
                    let mut slots = [LineSlot::EMPTY; MAX_CELLS];
                    let mut len = 0usize;

                    for i in 0..count {
                        let r = io.in_rows[i] as usize;
                        let c = io.in_cols[i] as usize;
                        let val = io.in_values[i];
                        if val == 0 {
                            continue;
                        }
                        let in_line = if is_horizontal {
                            r == line_idx
                        } else {
                            c == line_idx
                        };
                        if !in_line {
                            continue;
                        }
                        let axis_pos = if is_horizontal { c } else { r };
                        if axis_pos >= seg_start && axis_pos <= seg_end {
                            slots[len] = LineSlot {
                                value: val,
                                row: r,
                                col: c,
                                flags: io.in_flags[i] & (FLAG_FROZEN | FLAG_MULTIPLIER_2X),
                                src_idx: i as i8,
                            };
                            len += 1;
                        }
                    }

                    if len > 1 {
                        for a in 1..len {
                            let key = slots[a];
                            let key_pos = if is_horizontal { key.col } else { key.row };
                            let mut b = a;
                            while b > 0 {
                                let prev_pos = if is_horizontal {
                                    slots[b - 1].col
                                } else {
                                    slots[b - 1].row
                                };
                                let swap_needed = if is_forward {
                                    key_pos > prev_pos
                                } else {
                                    key_pos < prev_pos
                                };
                                if !swap_needed {
                                    break;
                                }
                                slots[b] = slots[b - 1];
                                b -= 1;
                            }
                            slots[b] = key;
                        }
                    }

                    if len > 0 {
                        let mut target_idx = if is_forward {
                            seg_end as isize
                        } else {
                            seg_start as isize
                        };
                        let step: isize = if is_forward { -1 } else { 1 };
                        let mut i = 0usize;

                        while i < len {
                            let curr = slots[i];
                            if (curr.flags & FLAG_FROZEN) != 0 {
                                let pinned_pos = if is_horizontal { curr.col } else { curr.row };
                                out_tiles[out_len] = DetailedOutTile {
                                    value: curr.value,
                                    row: curr.row as u8,
                                    col: curr.col as u8,
                                    prev_row: curr.row as u8,
                                    prev_col: curr.col as u8,
                                    flags: curr.flags & !FLAG_MERGED,
                                    src_idx: curr.src_idx,
                                };
                                out_len += 1;
                                target_idx = (pinned_pos as isize) + step;
                                i += 1;
                                continue;
                            }

                            if i + 1 < len {
                                let nxt = slots[i + 1];
                                if (nxt.flags & FLAG_FROZEN) == 0
                                    && can_values_merge(curr.value, nxt.value, spawn_mode)
                                {
                                    let merged_val = curr.value.saturating_add(nxt.value);
                                    let mult = if (curr.flags & FLAG_MULTIPLIER_2X) != 0
                                        || (nxt.flags & FLAG_MULTIPLIER_2X) != 0
                                    {
                                        2
                                    } else {
                                        1
                                    };
                                    score_gained = score_gained
                                        .saturating_add(merged_val.saturating_mul(mult));
                                    merged_count += 1;
                                    if merged_val > highest_merged {
                                        highest_merged = merged_val;
                                    }

                                    let t_pos = target_idx as usize;
                                    let (dest_r, dest_c) = if is_horizontal {
                                        (line_idx, t_pos)
                                    } else {
                                        (t_pos, line_idx)
                                    };
                                    if curr.row != dest_r
                                        || curr.col != dest_c
                                        || nxt.row != dest_r
                                        || nxt.col != dest_c
                                    {
                                        has_moved = true;
                                    }

                                    out_tiles[out_len] = DetailedOutTile {
                                        value: merged_val,
                                        row: dest_r as u8,
                                        col: dest_c as u8,
                                        prev_row: curr.row as u8,
                                        prev_col: curr.col as u8,
                                        flags: FLAG_MERGED,
                                        src_idx: -1,
                                    };
                                    out_len += 1;

                                    merged_rows[merged_pos_count] = dest_r;
                                    merged_cols[merged_pos_count] = dest_c;
                                    merged_pos_count += 1;

                                    target_idx += step;
                                    i += 2;
                                    continue;
                                }
                            }

                            let t_pos = target_idx as usize;
                            let (dest_r, dest_c) = if is_horizontal {
                                (line_idx, t_pos)
                            } else {
                                (t_pos, line_idx)
                            };
                            if curr.row != dest_r || curr.col != dest_c {
                                has_moved = true;
                            }
                            out_tiles[out_len] = DetailedOutTile {
                                value: curr.value,
                                row: dest_r as u8,
                                col: dest_c as u8,
                                prev_row: curr.row as u8,
                                prev_col: curr.col as u8,
                                flags: curr.flags & !FLAG_MERGED,
                                src_idx: curr.src_idx,
                            };
                            out_len += 1;

                            target_idx += step;
                            i += 1;
                        }
                    }
                }
                seg_start = pos + 1;
            }
        }
    }

    if merged_pos_count > 0 {
        for t in out_tiles[..out_len].iter_mut() {
            if (t.flags & FLAG_FROZEN) == 0 {
                continue;
            }
            let r = t.row as usize;
            let c = t.col as usize;
            for m in 0..merged_pos_count {
                if r.abs_diff(merged_rows[m]) + c.abs_diff(merged_cols[m]) == 1 {
                    t.flags &= !FLAG_FROZEN;
                    break;
                }
            }
        }
    }

    for i in 0..out_len {
        let t = out_tiles[i];
        io.out_values[i] = t.value;
        io.out_rows[i] = t.row;
        io.out_cols[i] = t.col;
        io.out_prev_rows[i] = t.prev_row;
        io.out_prev_cols[i] = t.prev_col;
        io.out_flags[i] = t.flags;
        io.out_src_index[i] = t.src_idx;
    }

    io.out_meta[0] = out_len as u32;
    io.out_meta[1] = if has_moved { 1 } else { 0 };
    io.out_meta[2] = score_gained;
    io.out_meta[3] = merged_count;
    io.out_meta[4] = highest_merged;

    out_len as u32
}

#[no_mangle]
pub extern "C" fn wasm_score_candidates(
    tile_count: u32,
    grid_size: u32,
    spawn_mode: u32,
    depth: i32,
    blocked_lo: u32,
    blocked_hi: u32,
) -> u32 {
    let gs = clamp_grid_size(grid_size);
    let safe_depth = depth.clamp(1, 8);
    let (blocked_mask, blocked_count) = pack_blocked_mask(blocked_lo, blocked_hi, gs);

    let io = unsafe { &mut *IO.0.get() };
    let board = SimBoard::from_io(io, tile_count, gs);

    let mut cand_count = 0usize;
    let mut dirs = [0u8; 4];
    let mut scores = [0.0f64; 4];

    for dir in [DIR_UP, DIR_LEFT, DIR_DOWN, DIR_RIGHT] {
        let (next_board, has_moved, score_gained) =
            move_board_sim(&board, dir, gs, spawn_mode, blocked_mask);
        if !has_moved {
            continue;
        }
        let score = (score_gained as f64) * 0.1
            + search_best_score(
                &next_board,
                gs,
                safe_depth - 1,
                false,
                spawn_mode,
                blocked_mask,
                blocked_count,
            );
        dirs[cand_count] = dir as u8;
        scores[cand_count] = score;
        cand_count += 1;
    }

    for i in 1..cand_count {
        let key_d = dirs[i];
        let key_s = scores[i];
        let mut j = i;
        while j > 0 && scores[j - 1] < key_s {
            dirs[j] = dirs[j - 1];
            scores[j] = scores[j - 1];
            j -= 1;
        }
        dirs[j] = key_d;
        scores[j] = key_s;
    }

    io.cand_dirs[..cand_count].copy_from_slice(&dirs[..cand_count]);
    io.cand_scores[..cand_count].copy_from_slice(&scores[..cand_count]);

    cand_count as u32
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    // Serialize access to shared static IO across concurrent cargo test threads.
    static TEST_IO_LOCK: Mutex<()> = Mutex::new(());

    fn set_input_tiles(tiles: &[(u32, u8, u8, u8)]) {
        let io = unsafe { &mut *IO.0.get() };
        for (i, &(v, r, c, f)) in tiles.iter().enumerate() {
            io.in_values[i] = v;
            io.in_rows[i] = r;
            io.in_cols[i] = c;
            io.in_flags[i] = f;
        }
    }

    #[test]
    fn merges_and_respects_maze_walls_and_frozen_thaw() {
        let _guard = TEST_IO_LOCK.lock().expect("lock test IO");
        // Blocked cell at (0, 1) prevents (0, 2) from merging with (0, 0) when sliding LEFT
        set_input_tiles(&[(4, 0, 0, 0), (4, 0, 2, 0)]);
        let blocked_lo = 1u32 << 1; // row 0, col 1
        let out_len = wasm_move_board(2, DIR_LEFT, 4, 5, blocked_lo, 0);
        let io = unsafe { &*IO.0.get() };
        assert_eq!(out_len, 2);
        assert_eq!(io.out_meta[1], 0); // has_moved = 0 because wall stops tile at col 2

        // Frozen tile stays pinned while adjacent 2+2 merge thaws it and applies 2x multiplier
        set_input_tiles(&[
            (2, 0, 0, FLAG_MULTIPLIER_2X),
            (2, 0, 1, 0),
            (8, 1, 0, FLAG_FROZEN),
        ]);
        let out2 = wasm_move_board(3, DIR_LEFT, 4, 3, 0, 0);
        let io = unsafe { &*IO.0.get() };
        assert_eq!(out2, 2);
        assert_eq!(io.out_meta[1], 1); // has_moved = 1
        assert_eq!(io.out_meta[2], 8); // (2+2)*2 = 8 points
                                       // Frozen (8) at (1,0) is adjacent to merged (4) at (0,0), so FLAG_FROZEN is cleared
        let thawed = (0..out2 as usize)
            .find(|&idx| io.out_values[idx] == 8)
            .expect("frozen 8 tile present");
        assert_eq!(io.out_flags[thawed] & FLAG_FROZEN, 0);
    }

    #[test]
    fn fibonacci_rules_and_can_make_move() {
        let _guard = TEST_IO_LOCK.lock().expect("lock test IO");
        set_input_tiles(&[(2, 0, 0, 0), (2, 0, 1, 0), (1, 1, 0, 0), (2, 1, 1, 0)]);
        let out = wasm_move_board(4, DIR_LEFT, 4, MODE_FIBONACCI, 0, 0);
        let io = unsafe { &*IO.0.get() };
        assert_eq!(out, 3);
        assert_eq!(io.out_meta[2], 3); // 1+2=3 merges, 2+2 does not merge

        // Full 4x4 non-mergeable classic board returns 0 from wasm_can_make_any_move
        let mut idx = 0;
        let io_mut = unsafe { &mut *IO.0.get() };
        for r in 0..4u8 {
            for c in 0..4u8 {
                io_mut.in_values[idx] = if (r + c) % 2 == 0 { 2 } else { 4 };
                io_mut.in_rows[idx] = r;
                io_mut.in_cols[idx] = c;
                io_mut.in_flags[idx] = 0;
                idx += 1;
            }
        }
        assert_eq!(wasm_can_make_any_move(16, 4, 0, 0, 0), 0);
    }

    #[test]
    fn scores_expectimax_candidates_on_5x5() {
        let _guard = TEST_IO_LOCK.lock().expect("lock test IO");
        set_input_tiles(&[(128, 0, 0, 0), (128, 0, 1, 0), (4, 3, 4, 0)]);
        let count = wasm_score_candidates(3, 5, 0, 2, 0, 0);
        assert!(count > 0);
        let io = unsafe { &*IO.0.get() };
        for i in 1..count as usize {
            assert!(io.cand_scores[i - 1] >= io.cand_scores[i]);
        }
    }

    #[test]
    fn prefers_keeping_corner_snake_and_avoiding_trapped_tiles() {
        let _guard = TEST_IO_LOCK.lock().expect("lock test IO");
        // Tight board: UP merges (2,0)+(3,0) & (2,1)+(3,1) while keeping row 0 anchored.
        set_input_tiles(&[
            (512, 0, 0, 0),
            (256, 0, 1, 0),
            (128, 0, 2, 0),
            (64, 0, 3, 0),
            (4, 1, 0, 0),
            (8, 1, 1, 0),
            (16, 1, 2, 0),
            (32, 1, 3, 0),
            (2, 2, 0, 0),
            (4, 2, 1, 0),
            (8, 2, 2, 0),
            (16, 2, 3, 0),
            (2, 3, 0, 0),
            (4, 3, 1, 0),
            (2, 3, 2, 0),
        ]);
        let count = wasm_score_candidates(15, 4, 0, 4, 0, 0);
        assert!(count > 0);
        let io = unsafe { &*IO.0.get() };
        assert_eq!(u32::from(io.cand_dirs[0]), DIR_UP);
    }
}
