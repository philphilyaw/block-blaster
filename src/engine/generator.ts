import { createGameState, getBlockSize, validateLevelIntegrity } from './rules';
import { solveLevel } from './solver';
import type {
  AxisLock,
  BlockColor,
  BlockDef,
  CellOffset,
  EndlessDifficulty,
  GateDef,
  GateSide,
  LevelDef,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTE: BlockColor[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
];

const SHAPES_EASY: CellOffset[][] = [
  [{ dr: 0, dc: 0 }],
  [
    { dr: 0, dc: 0 },
    { dr: 0, dc: 1 },
  ],
  [
    { dr: 0, dc: 0 },
    { dr: 1, dc: 0 },
  ],
  [
    { dr: 0, dc: 0 },
    { dr: 0, dc: 1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
  ],
];

const SHAPES_MEDIUM: CellOffset[][] = [
  ...SHAPES_EASY,
  [
    { dr: 0, dc: 0 },
    { dr: 0, dc: 1 },
    { dr: 1, dc: 0 },
  ],
  [
    { dr: 0, dc: 0 },
    { dr: 0, dc: 1 },
    { dr: 1, dc: 1 },
  ],
  [
    { dr: 0, dc: 0 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
  ],
  [
    { dr: 0, dc: 1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
  ],
];

const SHAPES_TRICKY: CellOffset[][] = [
  ...SHAPES_MEDIUM,
  [
    { dr: 0, dc: 0 },
    { dr: 0, dc: 1 },
    { dr: 0, dc: 2 },
  ],
  [
    { dr: 0, dc: 0 },
    { dr: 1, dc: 0 },
    { dr: 2, dc: 0 },
  ],
];

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeMask(
  width: number,
  height: number,
  difficulty: EndlessDifficulty,
  rand: () => number
): boolean[][] {
  const cells = Array.from({ length: height }, () => Array.from({ length: width }, () => true));
  if (difficulty === 'easy') return cells;

  const roll = rand();
  if (roll < 0.35) {
    // Full rectangle
    return cells;
  } else if (roll < 0.65) {
    // Cut 2 opposite corners
    if (rand() < 0.5) {
      cells[0][0] = false;
      cells[height - 1][width - 1] = false;
    } else {
      cells[0][width - 1] = false;
      cells[height - 1][0] = false;
    }
  } else if (width >= 5 && height >= 5 && difficulty === 'tricky') {
    // Cut 1 side notch
    const side = Math.floor(rand() * 4);
    if (side === 0) cells[0][Math.floor(width / 2)] = false;
    if (side === 1) cells[height - 1][Math.floor(width / 2)] = false;
    if (side === 2) cells[Math.floor(height / 2)][0] = false;
    if (side === 3) cells[Math.floor(height / 2)][width - 1] = false;
  }
  return cells;
}

interface WallSlot {
  side: GateSide;
  row: number;
  col: number;
  maxLen: number;
}

function findWallSlots(cells: boolean[][], width: number, height: number): WallSlot[] {
  const slots: WallSlot[] = [];
  const isPlay = (r: number, c: number) =>
    r >= 0 && r < height && c >= 0 && c < width && cells[r][c];

  // Top & Bottom horizontal runs
  for (let r = 0; r < height; r++) {
    for (const side of ['top', 'bottom'] as const) {
      const dr = side === 'top' ? -1 : 1;
      let c = 0;
      while (c < width) {
        if (isPlay(r, c) && !isPlay(r + dr, c)) {
          const start = c;
          while (c < width && isPlay(r, c) && !isPlay(r + dr, c)) c++;
          slots.push({ side, row: r, col: start, maxLen: c - start });
        } else {
          c++;
        }
      }
    }
  }
  // Left & Right vertical runs
  for (let c = 0; c < width; c++) {
    for (const side of ['left', 'right'] as const) {
      const dc = side === 'left' ? -1 : 1;
      let r = 0;
      while (r < height) {
        if (isPlay(r, c) && !isPlay(r, c + dc)) {
          const start = r;
          while (r < height && isPlay(r, c) && !isPlay(r, c + dc)) r++;
          slots.push({ side, row: start, col: c, maxLen: r - start });
        } else {
          r++;
        }
      }
    }
  }
  return slots;
}

function placeGateForBlock(
  slotUsage: Map<string, boolean>,
  slots: WallSlot[],
  color: BlockColor,
  block: BlockDef,
  axis: AxisLock,
  gateId: string,
  rand: () => number
): GateDef | null {
  const dims = getBlockSize(block);
  const candidates = shuffle(slots, rand);

  for (const s of candidates) {
    if (axis === 'h' && (s.side === 'top' || s.side === 'bottom')) continue;
    if (axis === 'v' && (s.side === 'left' || s.side === 'right')) continue;
    const needed = s.side === 'top' || s.side === 'bottom' ? dims.width : dims.height;
    if (s.maxLen < needed) continue;

    // Pick a free sub-span within this wall slot
    const offsets = shuffle(
      Array.from({ length: s.maxLen - needed + 1 }, (_, i) => i),
      rand
    );
    for (const off of offsets) {
      let free = true;
      for (let i = 0; i < needed; i++) {
        const key =
          s.side === 'top' || s.side === 'bottom'
            ? `${s.side}:${s.row}:${s.col + off + i}`
            : `${s.side}:${s.row + off + i}:${s.col}`;
        if (slotUsage.has(key)) {
          free = false;
          break;
        }
      }
      if (!free) continue;
      for (let i = 0; i < needed; i++) {
        const key =
          s.side === 'top' || s.side === 'bottom'
            ? `${s.side}:${s.row}:${s.col + off + i}`
            : `${s.side}:${s.row + off + i}:${s.col}`;
        slotUsage.set(key, true);
      }
      return {
        id: gateId,
        color,
        side: s.side,
        row: s.side === 'left' || s.side === 'right' ? s.row + off : s.row,
        col: s.side === 'top' || s.side === 'bottom' ? s.col + off : s.col,
        length: needed,
      };
    }
  }

  return null;
}

function buildFallbackLevel(difficulty: EndlessDifficulty, seed: number): LevelDef {
  const rand = mulberry32(seed);
  const colors = shuffle(PALETTE, rand);
  const c0 = colors[0];
  const c1 = colors[1];
  const c2 = colors[2];
  const c3 = colors[3];
  const c4 = colors[4];

  if (difficulty === 'easy') {
    return {
      id: 1000 + (seed % 9000),
      name: 'Endless Breeze',
      chapter: 0,
      width: 4,
      height: 5,
      gates: [
        { id: 'eg1', color: c0, side: 'top', row: 0, col: 1, length: 2 },
        { id: 'eg2', color: c1, side: 'right', row: 1, col: 3, length: 2 },
        { id: 'eg3', color: c2, side: 'bottom', row: 4, col: 1, length: 2 },
        { id: 'eg4', color: c3, side: 'left', row: 2, col: 0, length: 2 },
      ],
      blocks: [
        { id: 'eb1', color: c0, row: 3, col: 1, cells: SHAPES_EASY[1] },
        { id: 'eb2', color: c1, row: 1, col: 0, cells: SHAPES_EASY[2] },
        { id: 'eb3', color: c2, row: 0, col: 1, cells: SHAPES_EASY[1] },
        { id: 'eb4', color: c3, row: 2, col: 3, cells: SHAPES_EASY[2] },
      ],
    };
  }

  if (difficulty === 'medium') {
    return {
      id: 1000 + (seed % 9000),
      name: 'Endless Flow',
      chapter: 0,
      width: 5,
      height: 5,
      gates: [
        { id: 'eg1', color: c0, side: 'top', row: 0, col: 1, length: 2 },
        { id: 'eg2', color: c1, side: 'right', row: 2, col: 4, length: 1 },
        { id: 'eg3', color: c2, side: 'left', row: 2, col: 0, length: 1 },
        { id: 'eg4', color: c3, side: 'bottom', row: 4, col: 1, length: 2 },
        { id: 'eg5', color: c4, side: 'top', row: 0, col: 3, length: 2 },
      ],
      blocks: [
        { id: 'eb1', color: c1, row: 2, col: 0, cells: SHAPES_EASY[1], axis: 'h' },
        { id: 'eb2', color: c2, row: 2, col: 3, cells: SHAPES_EASY[1], axis: 'h' },
        { id: 'eb3', color: c0, row: 3, col: 1, cells: SHAPES_EASY[1] },
        { id: 'eb4', color: c3, row: 0, col: 1, cells: SHAPES_EASY[1] },
        { id: 'eb5', color: c4, row: 3, col: 3, cells: SHAPES_MEDIUM[4] },
      ],
    };
  }

  return {
    id: 1000 + (seed % 9000),
    name: 'Endless Challenge',
    chapter: 0,
    width: 5,
    height: 5,
    gates: [
      { id: 'eg1', color: c0, side: 'top', row: 0, col: 1, length: 2 },
      { id: 'eg2', color: c1, side: 'right', row: 1, col: 4, length: 2 },
      { id: 'eg3', color: c2, side: 'left', row: 1, col: 0, length: 2 },
      { id: 'eg4', color: c3, side: 'bottom', row: 4, col: 1, length: 2 },
      { id: 'eg5', color: c4, side: 'right', row: 3, col: 4, length: 2 },
    ],
    blocks: [
      { id: 'eb1', color: c0, row: 0, col: 1, cells: SHAPES_EASY[1], hasKey: true, ice: 2 },
      { id: 'eb2', color: c3, row: 2, col: 1, cells: SHAPES_EASY[3], locked: true },
      { id: 'eb3', color: c1, row: 1, col: 0, cells: SHAPES_EASY[2] },
      { id: 'eb4', color: c2, row: 1, col: 4, cells: SHAPES_EASY[2] },
      { id: 'eb5', color: c4, row: 4, col: 2, cells: SHAPES_EASY[1] },
    ],
  };
}

export function generateEndlessLevel(
  difficulty: EndlessDifficulty,
  seed: number = Date.now()
): LevelDef {
  const rand = mulberry32(seed);
  const targetBlocks =
    difficulty === 'easy' ? 4 : difficulty === 'medium' ? 5 : 6;
  const shapesPool =
    difficulty === 'easy'
      ? SHAPES_EASY
      : difficulty === 'medium'
        ? SHAPES_MEDIUM
        : SHAPES_TRICKY;

  const width = difficulty === 'easy' ? 4 : 5;
  const height = difficulty === 'easy' ? 4 + (rand() < 0.5 ? 1 : 0) : 5 + (rand() < 0.45 ? 1 : 0);

  for (let attempt = 0; attempt < 25; attempt++) {
    const cells = makeMask(width, height, difficulty, rand);
    const occupied = new Set<string>();
    const colors = shuffle(PALETTE, rand);
    const blocks: BlockDef[] = [];
    const gates: GateDef[] = [];
    const slotUsage = new Map<string, boolean>();
    const slots = findWallSlots(cells, width, height);

    let failedPlacement = false;
    for (let i = 0; i < targetBlocks; i++) {
      const color = colors[i % colors.length];
      let placed = false;

      for (let t = 0; t < 25; t++) {
        const shape = shapesPool[Math.floor(rand() * shapesPool.length)];
        const row = Math.floor(rand() * height);
        const col = Math.floor(rand() * width);

        let fits = true;
        for (const o of shape) {
          const r = row + o.dr;
          const c = col + o.dc;
          if (r < 0 || r >= height || c < 0 || c >= width || !cells[r][c]) {
            fits = false;
            break;
          }
          if (occupied.has(`${r},${c}`)) {
            fits = false;
            break;
          }
        }
        if (!fits) continue;

        let axis: AxisLock = 'none';
        if (difficulty === 'medium' && i < 1 && rand() < 0.7) {
          axis = rand() < 0.5 ? 'h' : 'v';
        } else if (difficulty === 'tricky' && i < 2 && rand() < 0.65) {
          axis = rand() < 0.5 ? 'h' : 'v';
        }

        const blockDef: BlockDef = {
          id: `eb${i + 1}`,
          color,
          row,
          col,
          cells: shape.map((o) => ({ ...o })),
          ...(axis !== 'none' ? { axis } : {}),
        };

        const gate = placeGateForBlock(
          slotUsage,
          slots,
          color,
          blockDef,
          axis,
          `eg${i + 1}`,
          rand
        );
        if (!gate) continue;

        for (const o of shape) {
          occupied.add(`${row + o.dr},${col + o.dc}`);
        }
        blocks.push(blockDef);
        gates.push(gate);
        placed = true;
        break;
      }

      if (!placed) {
        failedPlacement = true;
        break;
      }
    }

    if (failedPlacement || blocks.length < targetBlocks) continue;

    // Add mechanic twists on tricky
    if (difficulty === 'tricky' && blocks.length >= 5) {
      const iceCount = 1 + (rand() < 0.5 ? 1 : 0);
      blocks[0].ice = iceCount;
      if (rand() < 0.6) {
        blocks[1].locked = true;
        blocks[2].hasKey = true;
      }
    } else if (difficulty === 'medium' && blocks.length >= 4 && rand() < 0.35) {
      blocks[0].ice = 1;
    }

    const level: LevelDef = {
      id: 1000 + (Math.abs(seed) % 9000),
      name:
        difficulty === 'easy'
          ? 'Chill Puzzle'
          : difficulty === 'medium'
            ? 'Twist Puzzle'
            : 'Master Puzzle',
      chapter: 0,
      width,
      height,
      cells,
      blocks,
      gates,
    };

    if (validateLevelIntegrity(level).length > 0) continue;

    const solved = solveLevel(createGameState(level), 2500);
    if (!solved.solvable) continue;

    const minSteps = difficulty === 'easy' ? 4 : difficulty === 'medium' ? 5 : 6;
    if (solved.steps.length < minSteps) continue;

    return level;
  }

  return buildFallbackLevel(difficulty, seed);
}
