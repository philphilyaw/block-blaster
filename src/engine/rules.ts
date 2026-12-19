import type {
  BlockState,
  ClearResult,
  GameState,
  GateDef,
  GateSide,
  GridPos,
  LevelDef,
} from './types';

export function buildPlayableGrid(level: LevelDef): boolean[][] {
  if (level.cells) {
    return level.cells.map((row) => row.slice());
  }
  return Array.from({ length: level.height }, () =>
    Array.from({ length: level.width }, () => true)
  );
}

export function createGameState(level: LevelDef): GameState {
  const blocks: BlockState[] = level.blocks.map((b) => ({
    ...b,
    cells: b.cells.map((c) => ({ ...c })),
    axis: b.axis ?? 'none',
    ice: b.ice ?? 0,
    locked: b.locked ?? false,
    hasKey: b.hasKey ?? false,
  }));

  return {
    levelId: level.id,
    width: level.width,
    height: level.height,
    cells: buildPlayableGrid(level),
    blocks,
    gates: level.gates.map((g) => ({ ...g })),
    moves: 0,
    won: blocks.length === 0,
  };
}

export function cloneGameState(state: GameState): GameState {
  return {
    ...state,
    cells: state.cells, // board topology is immutable during play
    gates: state.gates, // gates are immutable during play
    blocks: state.blocks.map((b) => ({ ...b })),
  };
}

export function getBlockCells(
  block: Pick<BlockState, 'cells' | 'row' | 'col'>,
  row: number = block.row,
  col: number = block.col
): GridPos[] {
  return block.cells.map((o) => ({ row: row + o.dr, col: col + o.dc }));
}

export function getBlockSize(block: Pick<BlockState, 'cells'>): {
  width: number;
  height: number;
  minR: number;
  maxR: number;
  minC: number;
  maxC: number;
} {
  let minR = Infinity;
  let maxR = -Infinity;
  let minC = Infinity;
  let maxC = -Infinity;
  for (const o of block.cells) {
    if (o.dr < minR) minR = o.dr;
    if (o.dr > maxR) maxR = o.dr;
    if (o.dc < minC) minC = o.dc;
    if (o.dc > maxC) maxC = o.dc;
  }
  return { width: maxC - minC + 1, height: maxR - minR + 1, minR, maxR, minC, maxC };
}

export function isBlockMovable(block: BlockState): boolean {
  return block.ice <= 0 && !block.locked;
}

export function isPlayable(state: Pick<GameState, 'width' | 'height' | 'cells'>, r: number, c: number): boolean {
  if (r < 0 || r >= state.height || c < 0 || c >= state.width) return false;
  return state.cells[r][c];
}

export function buildOccupancy(state: GameState, excludeBlockId?: string): Int16Array {
  const occ = new Int16Array(state.width * state.height);
  occ.fill(-1);
  for (let i = 0; i < state.blocks.length; i++) {
    const b = state.blocks[i];
    if (b.id === excludeBlockId) continue;
    for (const o of b.cells) {
      const r = b.row + o.dr;
      const c = b.col + o.dc;
      if (r >= 0 && r < state.height && c >= 0 && c < state.width) {
        occ[r * state.width + c] = i;
      }
    }
  }
  return occ;
}

export function canPlaceBlock(
  state: GameState,
  blockId: string,
  row: number,
  col: number,
  occ?: Int16Array
): boolean {
  const block = state.blocks.find((b) => b.id === blockId);
  if (!block) return false;
  const grid = occ ?? buildOccupancy(state, blockId);
  for (const o of block.cells) {
    const r = row + o.dr;
    const c = col + o.dc;
    if (!isPlayable(state, r, c)) return false;
    if (grid[r * state.width + c] !== -1) return false;
  }
  return true;
}

export function isAxisAllowedForGate(axis: BlockState['axis'], side: GateSide): boolean {
  if (axis === 'h') return side === 'left' || side === 'right';
  if (axis === 'v') return side === 'top' || side === 'bottom';
  return true;
}

export function isStepAllowedForAxis(axis: BlockState['axis'], dr: number, dc: number): boolean {
  if (axis === 'h') return dr === 0;
  if (axis === 'v') return dc === 0;
  return true;
}

/**
 * Checks whether a block positioned at (row, col) can blast straight out through
 * a matching-color gate on the wall it touches.
 *
 * For L/T/non-rectangular blocks, every trailing cell must also have an unobstructed
 * straight line (no other block, no non-playable wall) all the way to the gate edge.
 */
export function findMatchingExitGate(
  state: GameState,
  blockId: string,
  row?: number,
  col?: number,
  occ?: Int16Array
): GateDef | null {
  const block = state.blocks.find((b) => b.id === blockId);
  if (!block || !isBlockMovable(block)) return null;

  const r0 = row ?? block.row;
  const c0 = col ?? block.col;
  const bCells = getBlockCells(block, r0, c0);
  const selfSet = new Set(bCells.map((p) => p.row * state.width + p.col));
  const grid = occ ?? buildOccupancy(state, blockId);

  for (const gate of state.gates) {
    if (gate.color !== block.color) continue;
    if (!isAxisAllowedForGate(block.axis, gate.side)) continue;

    if (gate.side === 'top') {
      const touches = bCells.some((p) => p.row === gate.row);
      if (!touches) continue;
      const inSpan = bCells.every(
        (p) => p.col >= gate.col && p.col < gate.col + gate.length && p.row >= gate.row
      );
      if (!inSpan) continue;
      const clearPath = bCells.every((p) => {
        for (let r = gate.row; r < p.row; r++) {
          const idx = r * state.width + p.col;
          if (selfSet.has(idx)) continue;
          if (!isPlayable(state, r, p.col) || grid[idx] !== -1) return false;
        }
        return true;
      });
      if (clearPath) return gate;
    } else if (gate.side === 'bottom') {
      const touches = bCells.some((p) => p.row === gate.row);
      if (!touches) continue;
      const inSpan = bCells.every(
        (p) => p.col >= gate.col && p.col < gate.col + gate.length && p.row <= gate.row
      );
      if (!inSpan) continue;
      const clearPath = bCells.every((p) => {
        for (let r = p.row + 1; r <= gate.row; r++) {
          const idx = r * state.width + p.col;
          if (selfSet.has(idx)) continue;
          if (!isPlayable(state, r, p.col) || grid[idx] !== -1) return false;
        }
        return true;
      });
      if (clearPath) return gate;
    } else if (gate.side === 'left') {
      const touches = bCells.some((p) => p.col === gate.col);
      if (!touches) continue;
      const inSpan = bCells.every(
        (p) => p.row >= gate.row && p.row < gate.row + gate.length && p.col >= gate.col
      );
      if (!inSpan) continue;
      const clearPath = bCells.every((p) => {
        for (let c = gate.col; c < p.col; c++) {
          const idx = p.row * state.width + c;
          if (selfSet.has(idx)) continue;
          if (!isPlayable(state, p.row, c) || grid[idx] !== -1) return false;
        }
        return true;
      });
      if (clearPath) return gate;
    } else if (gate.side === 'right') {
      const touches = bCells.some((p) => p.col === gate.col);
      if (!touches) continue;
      const inSpan = bCells.every(
        (p) => p.row >= gate.row && p.row < gate.row + gate.length && p.col <= gate.col
      );
      if (!inSpan) continue;
      const clearPath = bCells.every((p) => {
        for (let c = p.col + 1; c <= gate.col; c++) {
          const idx = p.row * state.width + c;
          if (selfSet.has(idx)) continue;
          if (!isPlayable(state, p.row, c) || grid[idx] !== -1) return false;
        }
        return true;
      });
      if (clearPath) return gate;
    }
  }

  return null;
}

export function applyMoveBlock(
  state: GameState,
  blockId: string,
  row: number,
  col: number
): GameState {
  const nextBlocks = state.blocks.map((b) =>
    b.id === blockId ? { ...b, row, col } : b
  );
  return {
    ...state,
    blocks: nextBlocks,
    moves: state.moves + 1,
  };
}

export function applyClearBlock(
  state: GameState,
  blockId: string,
  gateId: string
): ClearResult {
  const clearedBlock = state.blocks.find((b) => b.id === blockId);
  const gate = state.gates.find((g) => g.id === gateId);
  if (!clearedBlock || !gate) {
    throw new Error(`Invalid clear action: block=${blockId}, gate=${gateId}`);
  }

  const unfrozenIds: string[] = [];
  const unlockedIds: string[] = [];

  const nextBlocks: BlockState[] = [];
  for (const b of state.blocks) {
    if (b.id === blockId) continue;
    let nextIce = b.ice;
    let nextLocked = b.locked;

    if (nextIce > 0) {
      nextIce -= 1;
      if (nextIce === 0) {
        unfrozenIds.push(b.id);
      }
    }
    if (clearedBlock.hasKey && nextLocked) {
      nextLocked = false;
      unlockedIds.push(b.id);
    }

    nextBlocks.push({ ...b, ice: nextIce, locked: nextLocked });
  }

  const nextState: GameState = {
    ...state,
    blocks: nextBlocks,
    moves: state.moves + 1,
    won: nextBlocks.length === 0,
  };

  return { state: nextState, clearedBlock, gate, unfrozenIds, unlockedIds };
}

/**
 * Validates static structural integrity of a LevelDef.
 * Returns an array of human-readable error strings (empty = valid).
 */
export function validateLevelIntegrity(level: LevelDef): string[] {
  const errors: string[] = [];
  const state = createGameState(level);

  if (level.width < 2 || level.height < 2) {
    errors.push(`Board dimensions too small: ${level.width}x${level.height}`);
  }
  if (level.cells) {
    if (level.cells.length !== level.height) {
      errors.push(`cells row count (${level.cells.length}) !== height (${level.height})`);
    } else {
      for (let r = 0; r < level.height; r++) {
        if (level.cells[r].length !== level.width) {
          errors.push(`cells[${r}] length (${level.cells[r].length}) !== width (${level.width})`);
        }
      }
    }
  }
  if (level.blocks.length === 0) {
    errors.push('Level has no blocks');
  }

  // Unique IDs
  const blockIds = new Set<string>();
  const gateIds = new Set<string>();

  // Check gates
  for (const g of level.gates) {
    if (gateIds.has(g.id)) {
      errors.push(`Duplicate gate id: ${g.id}`);
    }
    gateIds.add(g.id);
    if (g.length < 1) {
      errors.push(`Gate ${g.id} has invalid length ${g.length}`);
      continue;
    }
    for (let i = 0; i < g.length; i++) {
      const r = g.side === 'left' || g.side === 'right' ? g.row + i : g.row;
      const c = g.side === 'top' || g.side === 'bottom' ? g.col + i : g.col;
      if (!isPlayable(state, r, c)) {
        errors.push(`Gate ${g.id} cell (${r},${c}) is not playable`);
      }
      const outR = g.side === 'top' ? r - 1 : g.side === 'bottom' ? r + 1 : r;
      const outC = g.side === 'left' ? c - 1 : g.side === 'right' ? c + 1 : c;
      if (isPlayable(state, outR, outC)) {
        errors.push(`Gate ${g.id} (${g.side}) at (${r},${c}) does not border a wall at (${outR},${outC})`);
      }
    }
  }

  // Check blocks placement and overlaps
  const occupied = new Map<string, string>();
  let maxIce = 0;
  let hasLocked = false;
  let hasKey = false;

  for (const b of state.blocks) {
    if (blockIds.has(b.id)) {
      errors.push(`Duplicate block id: ${b.id}`);
    }
    blockIds.add(b.id);

    if (b.cells.length === 0) {
      errors.push(`Block ${b.id} has no cells`);
      continue;
    }
    // Unique relative offsets within block
    const seenOffsets = new Set<string>();
    for (const o of b.cells) {
      const ok = `${o.dr},${o.dc}`;
      if (seenOffsets.has(ok)) {
        errors.push(`Block ${b.id} has duplicate offset (${ok})`);
      }
      seenOffsets.add(ok);
    }

    for (const pos of getBlockCells(b)) {
      if (!isPlayable(state, pos.row, pos.col)) {
        errors.push(`Block ${b.id} cell (${pos.row},${pos.col}) is outside playable board`);
      }
      const key = `${pos.row},${pos.col}`;
      const existing = occupied.get(key);
      if (existing) {
        errors.push(`Block ${b.id} overlaps ${existing} at (${key})`);
      } else {
        occupied.set(key, b.id);
      }
    }

    if (b.ice > maxIce) maxIce = b.ice;
    if (b.locked) hasLocked = true;
    if (b.hasKey) hasKey = true;

    // Must have at least one compatible-color, axis-compatible, wide-enough gate
    const dims = getBlockSize(b);
    const hasCompatibleGate = level.gates.some((g) => {
      if (g.color !== b.color) return false;
      if (!isAxisAllowedForGate(b.axis, g.side)) return false;
      const needed = g.side === 'top' || g.side === 'bottom' ? dims.width : dims.height;
      return g.length >= needed;
    });
    if (!hasCompatibleGate) {
      errors.push(
        `Block ${b.id} (${b.color}, axis=${b.axis}, ${dims.width}x${dims.height}) has no compatible gate`
      );
    }
  }

  if (maxIce > 0 && maxIce >= state.blocks.length) {
    errors.push(`maxIce (${maxIce}) must be less than block count (${state.blocks.length})`);
  }
  if (hasLocked && !hasKey) {
    errors.push('Level has locked block(s) but no key block');
  }

  return errors;
}
