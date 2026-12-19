import React from 'react';
import { CHAPTERS, LEVELS } from '../engine/levels';
import { BRICK_COLORS } from '../game/colors';

interface LevelSelectModalProps {
  currentLevelId: number;
  maxUnlockedLevel: number;
  completedLevels: number[];
  unlockAll: boolean;
  onSelectLevel: (levelId: number) => void;
  onToggleUnlockAll: () => void;
  onClose: () => void;
}

export const LevelSelectModal: React.FC<LevelSelectModalProps> = ({
  currentLevelId,
  maxUnlockedLevel,
  completedLevels,
  unlockAll,
  onSelectLevel,
  onToggleUnlockAll,
  onClose,
}) => {
  const completedSet = new Set(completedLevels);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-card-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Choose Level</h2>
            <p className="modal-subtitle">
              {completedLevels.length} / {LEVELS.length} cleared
            </p>
          </div>
          <button
            type="button"
            className="btn-icon-circle"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="chapter-list">
          {CHAPTERS.map((chapter) => {
            const chapterLevels = LEVELS.filter((l) => l.chapter === chapter.id);
            const pal = BRICK_COLORS[chapter.color];
            return (
              <section key={chapter.id} className="chapter-section">
                <div className="chapter-header">
                  <span
                    className="chapter-badge"
                    style={{
                      background: `linear-gradient(180deg, ${pal.light}, ${pal.base})`,
                      borderColor: pal.dark,
                    }}
                  >
                    {chapter.icon}
                  </span>
                  <div>
                    <div className="chapter-title">{chapter.title}</div>
                    <div className="chapter-sub">{chapter.subtitle}</div>
                  </div>
                </div>

                <div className="level-grid">
                  {chapterLevels.map((lvl) => {
                    const isDone = completedSet.has(lvl.id);
                    const isCurrent = lvl.id === currentLevelId;
                    const isLocked = !unlockAll && lvl.id > maxUnlockedLevel;

                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        disabled={isLocked}
                        onClick={() => onSelectLevel(lvl.id)}
                        className={[
                          'level-tile',
                          isDone ? 'level-tile-done' : '',
                          isCurrent ? 'level-tile-current' : '',
                          isLocked ? 'level-tile-locked' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={
                          isDone
                            ? {
                                background: `linear-gradient(180deg, ${pal.light}, ${pal.base})`,
                                borderBottomColor: pal.dark,
                              }
                            : undefined
                        }
                      >
                        <span className="level-num">{isLocked ? '🔒' : lvl.id}</span>
                        {isDone && <span className="level-star">★</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <div className="modal-footer-row">
          <button
            type="button"
            className="btn-discreet"
            onClick={onToggleUnlockAll}
          >
            {unlockAll ? '✓ All Levels Unlocked' : 'Unlock All Levels'}
          </button>
        </div>
      </div>
    </div>
  );
};
