export type BlockColor =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'white'
  | 'black';

export type GateSide = 'top' | 'bottom' | 'left' | 'right';

export type AxisLock = 'none' | 'h' | 'v';

export interface CellOffset {
  dr: number;
  dc: number;
}

export interface GridPos {
  row: number;
  col: number;
}

export interface BlockDef {
  id: string;
  color: BlockColor;
  /** Anchor row in grid */
  row: number;
  /** Anchor col in grid */
  col: number;
  /** Relative cell offsets forming the polyomino */
  cells: CellOffset[];
  /** Optional movement axis restriction */
  axis?: AxisLock;
  /** Frozen counter: decrements by 1 each time another block clears; movable at 0 */
  ice?: number;
  /** Padlocked until a key-carrying block clears */
  locked?: boolean;
  /** Unlocks all padlocked blocks when cleared through its gate */
  hasKey?: boolean;
}

export interface BlockState extends BlockDef {
  axis: AxisLock;
  ice: number;
  locked: boolean;
  hasKey: boolean;
}

export interface GateDef {
  id: string;
  color: BlockColor;
  side: GateSide;
  /**
   * Playable interior anchor cell adjacent to the border wall on `side`.
   * - For top/bottom: gate spans (row, col .. col + length - 1)
   * - For left/right: gate spans (row .. row + length - 1, col)
   */
  row: number;
  col: number;
  length: number;
}

export type EndlessDifficulty = 'easy' | 'medium' | 'tricky';

export interface LevelDef {
  id: number;
  name: string;
  chapter: number;
  width: number;
  height: number;
  /** Optional playable cell mask (height × width). Defaults to all true. */
  cells?: boolean[][];
  blocks: BlockDef[];
  gates: GateDef[];
  /** Optional short kid-friendly tip shown when starting the level */
  tip?: string;
}

export interface ChapterInfo {
  id: number;
  title: string;
  subtitle: string;
  color: BlockColor;
  icon: string;
}

export interface GameState {
  levelId: number;
  width: number;
  height: number;
  cells: boolean[][];
  blocks: BlockState[];
  gates: GateDef[];
  moves: number;
  won: boolean;
}

export interface ClearResult {
  state: GameState;
  clearedBlock: BlockState;
  gate: GateDef;
  unfrozenIds: string[];
  unlockedIds: string[];
}

export type SolverStep =
  | {
      type: 'clear';
      blockId: string;
      gateId: string;
      fromRow: number;
      fromCol: number;
      toRow: number;
      toCol: number;
      path: GridPos[];
    }
  | {
      type: 'move';
      blockId: string;
      fromRow: number;
      fromCol: number;
      toRow: number;
      toCol: number;
      path: GridPos[];
    };

export interface SolveResult {
  solvable: boolean;
  steps: SolverStep[];
  exploredStates: number;
}
