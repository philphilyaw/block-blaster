import type { EndlessDifficulty } from './engine/types';

const STORAGE_KEY = 'block-blaster-save-v1';

export interface SaveData {
  currentLevelId: number;
  maxUnlockedLevel: number;
  completedLevels: number[];
  unlockAll: boolean;
  muted: boolean;
  endlessStreak: number;
  endlessDifficulty: EndlessDifficulty;
  installTipDismissed: boolean;
}

const DEFAULT_SAVE: SaveData = {
  currentLevelId: 1,
  maxUnlockedLevel: 1,
  completedLevels: [],
  unlockAll: false,
  muted: false,
  endlessStreak: 0,
  endlessDifficulty: 'easy',
  installTipDismissed: false,
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      completedLevels: Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [],
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function writeSave(save: SaveData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
