import './TeapotHud.css';

export interface TeapotHudProps {
  level: number;
  roundSecondsRemaining: number;
  mapName: string;
  announcement: string;
  health: number;
  wins: number;
  knockouts: number;
  playerCount: number;
  paused: boolean;
  helpOpen: boolean;
  onToggleHelp: () => void;
  onLeaveGame: () => void;
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

function safeCount(value: number): string {
  return String(Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0));
}

export function TeapotHud({
  level,
  roundSecondsRemaining,
  mapName,
  announcement,
  health,
  wins,
  knockouts,
  playerCount,
  paused,
  helpOpen,
  onToggleHelp,
  onLeaveGame,
}: TeapotHudProps) {
  const timerLabel = formatTime(roundSecondsRemaining);

  return (
    <div className="teapot-hud" aria-label="Dodge The Teapots of Doom game HUD">
      <header className="teapot-hud__top">
        <div className="teapot-hud__world">
          <div className="teapot-hud__brand">
            <span className="teapot-hud__brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="teapot-hud__brand-copy">
              <span className="teapot-hud__eyebrow">LARPBLOX SURVIVAL</span>
              <strong>Dodge the Teapots</strong>
            </span>
          </div>
          <div className="teapot-hud__map">
            <span className="teapot-hud__map-dot" aria-hidden="true" />
            <span className="teapot-hud__map-label">ARENA</span>
            <strong>{mapName || 'Classic Arena'}</strong>
          </div>
        </div>

        <section className={`teapot-hud__round${paused ? ' is-paused' : ''}`} aria-label="Round status">
          <div className="teapot-hud__round-copy">
            <span className="teapot-hud__eyebrow">{paused ? 'ROUND PAUSED' : 'ROUND IN PROGRESS'}</span>
            <strong>Level {safeCount(level)}</strong>
          </div>
          <div className="teapot-hud__timer" role="timer" aria-label={`${timerLabel} remaining`}>
            <span className="teapot-hud__timer-tick" aria-hidden="true" />
            {timerLabel}
          </div>
        </section>

        <div className="teapot-hud__actions" role="group" aria-label="Game actions">
          <button
            className={`teapot-hud__button teapot-hud__button--help${helpOpen ? ' is-active' : ''}`}
            type="button"
            onClick={onToggleHelp}
            aria-pressed={helpOpen}
            aria-label={helpOpen ? 'Close game help' : 'Open game help'}
          >
            <span className="teapot-hud__help-symbol" aria-hidden="true">?</span>
            <span>Help</span>
          </button>
          <button
            className="teapot-hud__button teapot-hud__button--leave"
            type="button"
            onClick={onLeaveGame}
            aria-label="Leave game"
          >
            <svg aria-hidden="true" viewBox="0 0 16 16">
              <path d="M6 2H2.8a.8.8 0 0 0-.8.8v10.4a.8.8 0 0 0 .8.8H6M9.5 4.5 13 8l-3.5 3.5M13 8H5" />
            </svg>
            <span>Leave</span>
          </button>
        </div>
      </header>

      {announcement && (
        <div className="teapot-hud__announcement" role="status" aria-live="polite">
          <span className="teapot-hud__announcement-mark" aria-hidden="true">!</span>
          <span>{announcement}</span>
        </div>
      )}

      {helpOpen && (
        <div className="teapot-hud__help-note" role="status">
          <strong>Stay on your feet.</strong>
          <span>Watch the arena and keep moving when the teapots fall.</span>
        </div>
      )}

      <footer className="teapot-hud__bottom">
        <section className="teapot-hud__vitals" aria-label="Player status">
          <div className="teapot-hud__health">
            <span className="teapot-hud__health-symbol" aria-hidden="true">+</span>
            <span className="teapot-hud__stat-label">HEALTH</span>
            <strong>{safeCount(health)}</strong>
          </div>
          <span className="teapot-hud__divider" aria-hidden="true" />
          <div className="teapot-hud__stat">
            <span className="teapot-hud__stat-label">WINS</span>
            <strong>{safeCount(wins)}</strong>
          </div>
          <div className="teapot-hud__stat">
            <span className="teapot-hud__stat-label">KNOCKOUTS</span>
            <strong>{safeCount(knockouts)}</strong>
          </div>
        </section>

        <div className="teapot-hud__players" aria-label={`${safeCount(playerCount)} players in this arena`}>
          <span className="teapot-hud__players-glyph" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span><strong>{safeCount(playerCount)}</strong> in arena</span>
        </div>
      </footer>
    </div>
  );
}

export default TeapotHud;
