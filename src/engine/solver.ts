import {
  applyClearBlock,
  applyMoveBlock,
  buildOccupancy,
  findMatchingExitGate,
  isBlockMovable,
  isPlayable,
  isStepAllowedForAxis,
} from './rules';
import type { BlockState, GameState, GridPos, SolveResult, SolverStep } from './types';

function hashState(state: GameState): string {
  // Sort by block id so order never breaks deduplication
  const parts: string[] = [];
  const sorted = state.blocks.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const b of sorted) {
    parts.push(`${b.id}:${b.row},${b.col},${b.ice},${b.locked ? 1 : 0}`);
  }
  return parts.join('|');
}

interface ReachablePos {
  row: number;
  col: number;
  parentIdx: number;
}

const DIRS: ReadonlyArray<[number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

function reconstructPath(nodes: ReachablePos[], endIdx: number): GridPos[] {
  const path: GridPos[] = [];
  let idx = endIdx;
  while (idx !== -1) {
    path.push({ row: nodes[idx].row, col: nodes[idx].col });
    idx = nodes[idx].parentIdx;
  }
  path.reverse();
  return path;
}

function getReachablePositions(
  state: GameState,
  block: BlockState,
  occ: Int16Array
): { nodes: ReachablePos[]; exitCandidates: Array<{ nodeIdx: number; gateId: string }> } {
  const w = state.width;
  const visited = new Uint8Array(w * state.height);
  const nodes: ReachablePos[] = [{ row: block.row, col: block.col, parentIdx: -1 }];
  visited[block.row * w + block.col] = 1;

  const exitCandidates: Array<{ nodeIdx: number; gateId: string }> = [];

  const startGate = findMatchingExitGate(state, block.id, block.row, block.col, occ);
  if (startGate) {
    exitCandidates.push({ nodeIdx: 0, gateId: startGate.id });
  }

  let head = 0;
  while (head < nodes.length) {
    const cur = nodes[head];
    for (const [dr, dc] of DIRS) {
      if (!isStepAllowedForAxis(block.axis, dr, dc)) continue;
      const nr = cur.row + dr;
      const nc = cur.col + dc;
      if (nr < 0 || nr >= state.height || nc < 0 || nc >= state.width) continue;
      const vIdx = nr * w + nc;
      if (visited[vIdx]) continue;

      let fits = true;
      for (const o of block.cells) {
        const cr = nr + o.dr;
        const cc = nc + o.dc;
        if (!isPlayable(state, cr, cc) || occ[cr * w + cc] !== -1) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;

      visited[vIdx] = 1;
      const nodeIdx = nodes.length;
      nodes.push({ row: nr, col: nc, parentIdx: head });

      const gate = findMatchingExitGate(state, block.id, nr, nc, occ);
      if (gate) {
        exitCandidates.push({ nodeIdx, gateId: gate.id });
      }
    }
    head++;
  }

  return { nodes, exitCandidates };
}

interface SearchNode {
  state: GameState;
  parent: SearchNode | null;
  step: SolverStep | null;
  depth: number;
}

/**
 * Bucket-queue best-first search prioritized by `remainingBlocks * 4 + depth`.
 * Strongly prefers clearing moves while finding clean, short solutions fast.
 */
export function solveLevel(initialState: GameState, maxStates = 60000): SolveResult {
  if (initialState.blocks.length === 0) {
    return { solvable: true, steps: [], exploredStates: 1 };
  }

  const visited = new Set<string>();
  const buckets = new Map<number, SearchNode[]>();
  let minPriority = Infinity;
  let totalQueued = 0;

  const push = (node: SearchNode) => {
    const key = hashState(node.state);
    if (visited.has(key)) return;
    visited.add(key);

    const priority = node.state.blocks.length * 4 + node.depth;
    let bucket = buckets.get(priority);
    if (!bucket) {
      bucket = [];
      buckets.set(priority, bucket);
    }
    bucket.push(node);
    if (priority < minPriority) minPriority = priority;
    totalQueued++;
  };

  const pop = (): SearchNode | null => {
    while (totalQueued > 0) {
      const bucket = buckets.get(minPriority);
      if (bucket && bucket.length > 0) {
        totalQueued--;
        return bucket.pop()!;
      }
      buckets.delete(minPriority);
      minPriority = Infinity;
      for (const k of buckets.keys()) {
        if (k < minPriority) minPriority = k;
      }
    }
    return null;
  };

  push({ state: initialState, parent: null, step: null, depth: 0 });
  let explored = 0;

  while (explored < maxStates) {
    const current = pop();
    if (!current) break;
    explored++;

    const st = current.state;
    if (st.blocks.length === 0) {
      const steps: SolverStep[] = [];
      let n: SearchNode | null = current;
      while (n && n.step) {
        steps.push(n.step);
        n = n.parent;
      }
      steps.reverse();
      return { solvable: true, steps, exploredStates: explored };
    }

    const moveCandidates: Array<{ state: GameState; step: SolverStep }> = [];

    for (const block of st.blocks) {
      if (!isBlockMovable(block)) continue;
      const occ = buildOccupancy(st, block.id);
      const { nodes, exitCandidates } = getReachablePositions(st, block, occ);

      if (exitCandidates.length > 0) {
        // Pick shortest drag path to clear this block
        const best = exitCandidates[0];
        const path = reconstructPath(nodes, best.nodeIdx);
        const end = nodes[best.nodeIdx];
        const { state: nextState } = applyClearBlock(st, block.id, best.gateId);
        const step: SolverStep = {
          type: 'clear',
          blockId: block.id,
          gateId: best.gateId,
          fromRow: block.row,
          fromCol: block.col,
          toRow: end.row,
          toCol: end.col,
          path,
        };
        if (nextState.blocks.length === 0) {
          const steps: SolverStep[] = [step];
          let p: SearchNode | null = current;
          while (p && p.step) {
            steps.push(p.step);
            p = p.parent;
          }
          steps.reverse();
          return { solvable: true, steps, exploredStates: explored };
        }
        push({
          state: nextState,
          parent: current,
          step,
          depth: current.depth + 1,
        });
      }

      // Queue non-clearing reposition moves for unlocking other blocks
      for (let i = 1; i < nodes.length; i++) {
        const target = nodes[i];
        const nextState = applyMoveBlock(st, block.id, target.row, target.col);
        const step: SolverStep = {
          type: 'move',
          blockId: block.id,
          fromRow: block.row,
          fromCol: block.col,
          toRow: target.row,
          toCol: target.col,
          path: reconstructPath(nodes, i),
        };
        moveCandidates.push({ state: nextState, step });
      }
    }

    for (const mc of moveCandidates) {
      push({
        state: mc.state,
        parent: current,
        step: mc.step,
        depth: current.depth + 1,
      });
    }
  }

  return { solvable: false, steps: [], exploredStates: explored };
}
