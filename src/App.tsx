import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LevelSelectModal } from './components/LevelSelectModal';
import { generateEndlessLevel } from './engine/generator';
import { CHAPTERS, LEVELS } from './engine/levels';
import {
  applyClearBlock,
  applyMoveBlock,
  createGameState,
} from './engine/rules';
import { solveLevel } from './engine/solver';
import type {
  ClearResult,
  EndlessDifficulty,
  GameState,
  LevelDef,
  SolverStep,
} from './engine/types';
import { BoardCanvas } from './game/BoardCanvas';
import {
  playHint,
  playUndo,
  playWin,
  setMuted,
  unlockAudio,
} from './game/sound';
import { loadSave, writeSave, type SaveData } from './storage';

type GameMode = 'levels' | 'endless';

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return true;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

export function App() {
  const initialSave = useMemo(() => loadSave(), []);
  const [save, setSave] = useState<SaveData>(initialSave);
  const [mode, setMode] = useState<GameMode>('levels');

  const [endlessLevel, setEndlessLevel] = useState<LevelDef>(() =>
    generateEndlessLevel(initialSave.endlessDifficulty, Date.now())
  );

  const activeLevel: LevelDef = useMemo(() => {
    if (mode === 'endless') return endlessLevel;
    return LEVELS.find((l) => l.id === save.currentLevelId) ?? LEVELS[0];
  }, [mode, endlessLevel, save.currentLevelId]);

  const [gameState, setGameState] = useState<GameState>(() =>
    createGameState(activeLevel)
  );
  const [history, setHistory] = useState<GameState[]>([]);
  const [hint, setHint] = useState<SolverStep | null>(null);
  const [hintToken, setHintToken] = useState(0);
  const [celebrationToken, setCelebrationToken] = useState(0);
  const [showWinModal, setShowWinModal] = useState(false);
  const [showLevelSelect, setShowLevelSelect] = useState(false);
  const [tipHidden, setTipHidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pulseUndo, setPulseUndo] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const standalone = useMemo(() => isRunningStandalone(), []);

  useEffect(() => {
    setMuted(save.muted);
    writeSave(save);
  }, [save]);

  // Reset board cleanly whenever activeLevel changes
  const resetToLevel = useCallback((lvl: LevelDef) => {
    setGameState(createGameState(lvl));
    setHistory([]);
    setHint(null);
    setShowWinModal(false);
    setTipHidden(false);
    setPulseUndo(false);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const handleMove = useCallback(
    (blockId: string, toRow: number, toCol: number) => {
      setGameState((prev) => {
        setHistory((h) => [...h, prev]);
        return applyMoveBlock(prev, blockId, toRow, toCol);
      });
      setHint(null);
      setPulseUndo(false);
    },
    []
  );

  const handleClear = useCallback(
    (blockId: string, gateId: string): ClearResult => {
      const prev = gameState;
      const result = applyClearBlock(prev, blockId, gateId);
      setHistory((h) => [...h, prev]);
      setGameState(result.state);
      setHint(null);
      setPulseUndo(false);

      if (result.state.won) {
        setCelebrationToken((t) => t + 1);
        window.setTimeout(() => {
          playWin();
          setShowWinModal(true);
        }, 280);

        if (mode === 'levels') {
          setSave((s) => {
            const done = s.completedLevels.includes(activeLevel.id)
              ? s.completedLevels
              : [...s.completedLevels, activeLevel.id];
            const nextUnlock = Math.min(
              LEVELS.length,
              Math.max(s.maxUnlockedLevel, activeLevel.id + 1)
            );
            return {
              ...s,
              completedLevels: done,
              maxUnlockedLevel: nextUnlock,
            };
          });
        } else {
          setSave((s) => ({
            ...s,
            endlessStreak: s.endlessStreak + 1,
          }));
        }
      }

      return result;
    },
    [gameState, mode, activeLevel.id]
  );

  const handleUndo = useCallback(() => {
    unlockAudio();
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setGameState(prev);
    setHint(null);
    setShowWinModal(false);
    setPulseUndo(false);
    playUndo();
  }, [history]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    resetToLevel(activeLevel);
    playUndo();
  }, [activeLevel, resetToLevel]);

  const handleHint = useCallback(() => {
    unlockAudio();
    if (gameState.won || gameState.blocks.length === 0) return;
    const res = solveLevel(gameState, 35000);
    if (res.solvable && res.steps.length > 0) {
      setHint(res.steps[0]);
      setHintToken((t) => t + 1);
      setPulseUndo(false);
      playHint();
    } else {
      setHint(null);
      setPulseUndo(true);
      showToast('Oops! Tap Undo to back up a step.');
    }
  }, [gameState, showToast]);

  const handleSelectLevel = useCallback(
    (levelId: number) => {
      const target = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
      setMode('levels');
      setSave((s) => ({ ...s, currentLevelId: target.id }));
      resetToLevel(target);
      setShowLevelSelect(false);
    },
    [resetToLevel]
  );

  const handleNextLevel = useCallback(() => {
    if (mode === 'endless') {
      const next = generateEndlessLevel(save.endlessDifficulty, Date.now());
      setEndlessLevel(next);
      resetToLevel(next);
      return;
    }
    const nextId = activeLevel.id < LEVELS.length ? activeLevel.id + 1 : 1;
    handleSelectLevel(nextId);
  }, [mode, save.endlessDifficulty, activeLevel.id, resetToLevel, handleSelectLevel]);

  const handleSwitchMode = useCallback(
    (nextMode: GameMode) => {
      unlockAudio();
      if (nextMode === mode) return;
      setMode(nextMode);
      if (nextMode === 'endless') {
        const fresh = generateEndlessLevel(save.endlessDifficulty, Date.now());
        setEndlessLevel(fresh);
        resetToLevel(fresh);
      } else {
        const lvl = LEVELS.find((l) => l.id === save.currentLevelId) ?? LEVELS[0];
        resetToLevel(lvl);
      }
    },
    [mode, save.endlessDifficulty, save.currentLevelId, resetToLevel]
  );

  const handleEndlessDifficulty = useCallback(
    (diff: EndlessDifficulty) => {
      unlockAudio();
      setSave((s) => ({ ...s, endlessDifficulty: diff }));
      const fresh = generateEndlessLevel(diff, Date.now());
      setEndlessLevel(fresh);
      resetToLevel(fresh);
    },
    [resetToLevel]
  );

  const handleNewEndless = useCallback(() => {
    unlockAudio();
    const fresh = generateEndlessLevel(save.endlessDifficulty, Date.now());
    setEndlessLevel(fresh);
    resetToLevel(fresh);
  }, [save.endlessDifficulty, resetToLevel]);

  const chapter = useMemo(
    () => CHAPTERS.find((c) => c.id === activeLevel.chapter),
    [activeLevel.chapter]
  );

  const showInstallTip = !standalone && !save.installTipDismissed;

  return (
    <div className="app-shell">
      {/* Subtle decorative radial glows matching royal-blue arcade style */}
      <div className="bg-glow bg-glow-top" />
      <div className="bg-glow bg-glow-bottom" />

      {/* Top HUD */}
      <header className="top-hud">
        <div className="hud-left">
          <div className="brand-badge" aria-label="Block Blaster">
            <span className="brand-grid">
              <i style={{ background: '#f13b34' }} />
              <i style={{ background: '#2684ff' }} />
              <i style={{ background: '#ffc91f' }} />
              <i style={{ background: '#28c74a' }} />
            </span>
          </div>

          {mode === 'levels' ? (
            <button
              type="button"
              className="level-pill"
              onClick={() => {
                unlockAudio();
                setShowLevelSelect(true);
              }}
            >
              <span className="level-pill-main">Level {activeLevel.id}</span>
              <span className="level-pill-sub">
                {chapter ? `${chapter.icon} ${chapter.title}` : activeLevel.name}
              </span>
            </button>
          ) : (
            <div className="level-pill level-pill-endless">
              <span className="level-pill-main">Endless</span>
              <span className="level-pill-sub">
                ⭐ Streak: {save.endlessStreak}
              </span>
            </div>
          )}
        </div>

        <div className="hud-right">
          <div className="mode-toggle" role="tablist" aria-label="Game Mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'levels'}
              className={mode === 'levels' ? 'mode-btn mode-btn-active' : 'mode-btn'}
              onClick={() => handleSwitchMode('levels')}
            >
              Levels
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'endless'}
              className={mode === 'endless' ? 'mode-btn mode-btn-active' : 'mode-btn'}
              onClick={() => handleSwitchMode('endless')}
            >
              Endless
            </button>
          </div>

          <button
            type="button"
            className="btn-sound"
            aria-label={save.muted ? 'Unmute Sound' : 'Mute Sound'}
            onClick={() => {
              const nextMuted = !save.muted;
              setMuted(nextMuted);
              setSave((s) => ({ ...s, muted: nextMuted }));
            }}
          >
            {save.muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      {/* Endless Difficulty Bar */}
      {mode === 'endless' && (
        <div className="endless-bar">
          <div className="diff-pills">
            {(['easy', 'medium', 'tricky'] as const).map((d) => (
              <button
                key={d}
                type="button"
                className={
                  save.endlessDifficulty === d
                    ? 'diff-pill diff-pill-active'
                    : 'diff-pill'
                }
                onClick={() => handleEndlessDifficulty(d)}
              >
                {d === 'easy' ? 'Easy' : d === 'medium' ? 'Medium' : 'Tricky'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-new-puzzle"
            onClick={handleNewEndless}
          >
            ↻ New
          </button>
        </div>
      )}

      {/* Optional one-line kid-friendly intro tip */}
      {activeLevel.tip && !tipHidden && (
        <div className="tip-banner">{activeLevel.tip}</div>
      )}

      {/* Friendly toast message */}
      {toast && <div className="toast-banner">{toast}</div>}

      {/* Main Board Stage */}
      <main className="stage">
        <BoardCanvas
          gameState={gameState}
          hint={hint}
          hintToken={hintToken}
          celebrationToken={celebrationToken}
          onMove={handleMove}
          onClear={handleClear}
          onFirstInteract={() => setTipHidden(true)}
        />
      </main>

      {/* Bottom Tactile Controls (large 56px+ iPad targets) */}
      <footer className="bottom-controls">
        <button
          type="button"
          className={[
            'ctrl-btn',
            'ctrl-undo',
            pulseUndo ? 'ctrl-pulse' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={handleUndo}
          disabled={history.length === 0}
        >
          <span className="ctrl-icon">↩</span>
          <span className="ctrl-label">Undo</span>
          {history.length > 0 && (
            <span className="ctrl-badge">{history.length}</span>
          )}
        </button>

        <button
          type="button"
          className="ctrl-btn ctrl-hint"
          onClick={handleHint}
        >
          <span className="ctrl-icon">💡</span>
          <span className="ctrl-label">Hint</span>
        </button>

        <button
          type="button"
          className="ctrl-btn ctrl-restart"
          onClick={handleRestart}
        >
          <span className="ctrl-icon">⟳</span>
          <span className="ctrl-label">Restart</span>
        </button>
      </footer>

      {/* Dismissible iPad Safari Home Screen Tip */}
      {showInstallTip && (
        <div className="install-tip">
          <span>
            📲 For full-screen on iPad: tap <strong>Share</strong> →{' '}
            <strong>Add to Home Screen</strong>
          </span>
          <button
            type="button"
            className="install-dismiss"
            aria-label="Dismiss tip"
            onClick={() => setSave((s) => ({ ...s, installTipDismissed: true }))}
          >
            ✕
          </button>
        </div>
      )}

      {/* Level Complete Celebration Modal */}
      {showWinModal && (
        <div className="modal-backdrop">
          <div className="modal-card modal-win">
            <div className="win-stars">⭐ ⭐ ⭐</div>
            <h2 className="win-title">
              {mode === 'levels' && activeLevel.id === LEVELS.length
                ? 'You Beat Every Level!'
                : 'Awesome Blast!'}
            </h2>
            <p className="win-sub">
              {mode === 'levels'
                ? `Level ${activeLevel.id} cleared in ${gameState.moves} moves`
                : `Streak ${save.endlessStreak}! Cleared in ${gameState.moves} moves`}
            </p>
            <div className="win-actions">
              <button
                type="button"
                className="btn-primary-3d"
                onClick={handleNextLevel}
              >
                {mode === 'endless'
                  ? 'Next Puzzle ▶'
                  : activeLevel.id === LEVELS.length
                    ? 'Play Again ▶'
                    : 'Next Level ▶'}
              </button>
              <button
                type="button"
                className="btn-secondary-3d"
                onClick={handleRestart}
              >
                Replay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Level Select Modal */}
      {showLevelSelect && (
        <LevelSelectModal
          currentLevelId={activeLevel.id}
          maxUnlockedLevel={save.maxUnlockedLevel}
          completedLevels={save.completedLevels}
          unlockAll={save.unlockAll}
          onSelectLevel={handleSelectLevel}
          onToggleUnlockAll={() =>
            setSave((s) => ({ ...s, unlockAll: !s.unlockAll }))
          }
          onClose={() => setShowLevelSelect(false)}
        />
      )}
    </div>
  );
}

export default App;
