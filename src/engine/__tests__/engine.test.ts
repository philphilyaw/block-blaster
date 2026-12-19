import { describe, expect, it } from 'vitest';
import { generateEndlessLevel } from '../generator';
import { LEVELS } from '../levels';
import {
  applyClearBlock,
  applyMoveBlock,
  canPlaceBlock,
  createGameState,
  findMatchingExitGate,
  isBlockMovable,
  validateLevelIntegrity,
} from '../rules';
import { solveLevel } from '../solver';
import type { LevelDef } from '../types';

describe('Handcrafted Campaign (30 Levels)', () => {
  it('has exactly 30 sequential levels across 5 chapters', () => {
    expect(LEVELS.length).toBe(30);
    LEVELS.forEach((lvl, idx) => {
      expect(lvl.id).toBe(idx + 1);
      expect(lvl.chapter).toBe(Math.floor(idx / 6) + 1);
    });
  });

  for (const level of LEVELS) {
    it(`Level ${level.id} (${level.name}): valid & solvable`, () => {
      const errors = validateLevelIntegrity(level);
      expect(errors, `Integrity errors on Level ${level.id}: ${errors.join('; ')}`).toEqual([]);

      const initial = createGameState(level);
      const t0 = performance.now();
      const result = solveLevel(initial, 60000);
      const elapsedMs = performance.now() - t0;

      expect(
        result.solvable,
        `Level ${level.id} (${level.name}) was NOT solvable! Explored=${result.exploredStates}`
      ).toBe(true);
      expect(elapsedMs, `Level ${level.id} solver took too long: ${elapsedMs.toFixed(0)}ms`).toBeLessThan(2000);

      // Replay solution step-by-step and assert victory
      let state = createGameState(level);
      for (const step of result.steps) {
        if (step.type === 'move') {
          expect(canPlaceBlock(state, step.blockId, step.toRow, step.toCol)).toBe(true);
          state = applyMoveBlock(state, step.blockId, step.toRow, step.toCol);
        } else {
          expect(canPlaceBlock(state, step.blockId, step.toRow, step.toCol)).toBe(true);
          const gate = findMatchingExitGate(state, step.blockId, step.toRow, step.toCol);
          expect(gate?.id).toBe(step.gateId);
          state = applyClearBlock(state, step.blockId, step.gateId).state;
        }
      }
      expect(state.won).toBe(true);
      expect(state.blocks.length).toBe(0);
    });
  }
});

describe('Engine Mechanics Edge Cases', () => {
  it('directional axis locks prevent perpendicular exits', () => {
    const level: LevelDef = {
      id: 901,
      name: 'Axis Test',
      chapter: 0,
      width: 3,
      height: 3,
      gates: [
        { id: 'gt', color: 'red', side: 'top', row: 0, col: 1, length: 1 },
        { id: 'gr', color: 'red', side: 'right', row: 0, col: 2, length: 1 },
      ],
      blocks: [
        { id: 'b1', color: 'red', row: 0, col: 1, cells: [{ dr: 0, dc: 0 }], axis: 'h' },
      ],
    };
    const state = createGameState(level);
    expect(findMatchingExitGate(state, 'b1', 0, 1)).toBeNull(); // top blocked by 'h' axis
    expect(findMatchingExitGate(state, 'b1', 0, 2)?.id).toBe('gr'); // right allowed
  });

  it('L-shape cannot exit if another block obstructs its trailing arm', () => {
    const level: LevelDef = {
      id: 902,
      name: 'Trailing Arm Test',
      chapter: 0,
      width: 4,
      height: 4,
      gates: [
        { id: 'gt', color: 'red', side: 'top', row: 0, col: 1, length: 2 },
        { id: 'gb', color: 'blue', side: 'bottom', row: 3, col: 1, length: 1 },
      ],
      blocks: [
        {
          id: 'lblock',
          color: 'red',
          row: 0,
          col: 1,
          // L-shape touching (0,1), (1,1), (1,2): cell (0,2) is NOT part of L
          cells: [
            { dr: 0, dc: 0 },
            { dr: 1, dc: 0 },
            { dr: 1, dc: 1 },
          ],
        },
        {
          id: 'blocker',
          color: 'blue',
          row: 0,
          col: 2,
          cells: [{ dr: 0, dc: 0 }],
        },
      ],
    };
    const state = createGameState(level);
    expect(findMatchingExitGate(state, 'lblock')).toBeNull();
    // Moving blocker out of (0,2) lets lblock blast straight out!
    const cleared = applyMoveBlock(state, 'blocker', 2, 2);
    expect(findMatchingExitGate(cleared, 'lblock')?.id).toBe('gt');
  });

  it('ice counter blocks cannot move until thawed to 0', () => {
    const level: LevelDef = {
      id: 903,
      name: 'Ice Test',
      chapter: 0,
      width: 3,
      height: 3,
      gates: [
        { id: 'g1', color: 'red', side: 'top', row: 0, col: 0, length: 1 },
        { id: 'g2', color: 'blue', side: 'bottom', row: 2, col: 2, length: 1 },
      ],
      blocks: [
        { id: 'frozen', color: 'red', row: 0, col: 0, cells: [{ dr: 0, dc: 0 }], ice: 1 },
        { id: 'helper', color: 'blue', row: 2, col: 2, cells: [{ dr: 0, dc: 0 }] },
      ],
    };
    const state = createGameState(level);
    expect(isBlockMovable(state.blocks[0])).toBe(false);
    expect(findMatchingExitGate(state, 'frozen')).toBeNull();

    const res = applyClearBlock(state, 'helper', 'g2');
    expect(res.unfrozenIds).toEqual(['frozen']);
    expect(isBlockMovable(res.state.blocks[0])).toBe(true);
    expect(findMatchingExitGate(res.state, 'frozen')?.id).toBe('g1');
  });

  it('padlocked block unlocks when key block clears', () => {
    const level: LevelDef = {
      id: 904,
      name: 'Key Lock Test',
      chapter: 0,
      width: 3,
      height: 3,
      gates: [
        { id: 'g1', color: 'yellow', side: 'top', row: 0, col: 0, length: 1 },
        { id: 'g2', color: 'purple', side: 'bottom', row: 2, col: 2, length: 1 },
      ],
      blocks: [
        { id: 'key', color: 'yellow', row: 0, col: 0, cells: [{ dr: 0, dc: 0 }], hasKey: true },
        { id: 'chest', color: 'purple', row: 2, col: 2, cells: [{ dr: 0, dc: 0 }], locked: true },
      ],
    };
    const state = createGameState(level);
    expect(isBlockMovable(state.blocks[1])).toBe(false);
    expect(findMatchingExitGate(state, 'chest')).toBeNull();

    const res = applyClearBlock(state, 'key', 'g1');
    expect(res.unlockedIds).toEqual(['chest']);
    expect(isBlockMovable(res.state.blocks[0])).toBe(true);
    expect(findMatchingExitGate(res.state, 'chest')?.id).toBe('g2');
  });
});

describe('Endless Mode Generator', () => {
  for (const difficulty of ['easy', 'medium', 'tricky'] as const) {
    it(`generates 5 valid & solvable ${difficulty} levels`, () => {
      for (let i = 0; i < 5; i++) {
        const seed = 4200 + i * 137 + difficulty.length * 91;
        const level = generateEndlessLevel(difficulty, seed);
        expect(validateLevelIntegrity(level)).toEqual([]);
        const res = solveLevel(createGameState(level), 30000);
        expect(res.solvable).toBe(true);
      }
    });
  }
});
