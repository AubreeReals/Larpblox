import { useEffect, useState, type CSSProperties } from 'react';
import type { CameraMode, GameControl, GraphicsQuality, KeyBindings } from '@/game/CrossroadsGame';
import './LegacyMenu.css';

export interface LegacyMenuProps {
  /** Name of the place being played, shown in the title bar and footer. */
  gameName?: string;
  open: boolean;
  volume: number;
  sensitivity: number;
  shiftLockEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  cameraMode: CameraMode;
  fullscreen: boolean;
  keyBindings: KeyBindings;
  maxFrameRate: number;
  backgroundTransparency: number;
  onResume: () => void;
  onLeave: () => void;
  onReset: () => void;
  onVolumeChange: (value: number) => void;
  onSensitivityChange: (value: number) => void;
  onShiftLockToggle: () => void;
  onGraphicsQualityChange: (value: GraphicsQuality) => void;
  /** When on, the game lowers its own quality while frames run long (the slider is the maximum). */
  autoQuality?: boolean;
  onAutoQualityChange?: (enabled: boolean) => void;
  onCameraModeChange: (value: CameraMode) => void;
  onToggleFullscreen: () => void;
  onKeyBindingChange: (action: GameControl, code: string) => void;
  onMaxFrameRateChange: (value: number) => void;
  onBackgroundTransparencyChange: (value: number) => void;
  /** Everyone in the server (including you), shown on the People tab. */
  players?: MenuPlayer[];
  /** Pictures of each player's in-game model, keyed by player id. */
  snapshots?: Record<string, string>;
  /** The server code you are in (private servers can send invites). */
  serverCode?: string | null;
  guest?: boolean;
}

export interface MenuPlayer {
  id: string;
  name: string;
  subtitle: string;
  isSelf: boolean;
  isBot: boolean;
}

interface InviteFriend {
  username: string;
  displayName: string;
  online: boolean;
  game: string | null;
  serverCode: string | null;
}

export default function LegacyMenu({
  gameName = 'Crossroads',
  open,
  volume,
  sensitivity,
  shiftLockEnabled,
  graphicsQuality,
  cameraMode,
  fullscreen,
  keyBindings,
  maxFrameRate,
  backgroundTransparency,
  onResume,
  onLeave,
  onReset,
  onVolumeChange,
  onSensitivityChange,
  onShiftLockToggle,
  onGraphicsQualityChange,
  autoQuality = false,
  onAutoQualityChange,
  onCameraModeChange,
  onToggleFullscreen,
  onKeyBindingChange,
  onMaxFrameRateChange,
  onBackgroundTransparencyChange,
  players = [],
  snapshots = {},
  serverCode = null,
  guest = false,
}: LegacyMenuProps) {
  const [page, setPage] = useState<'people' | 'settings' | 'controls' | 'help'>('people');
  const [rebindAction, setRebindAction] = useState<GameControl | null>(null);
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<InviteFriend[] | null>(null);
  const [friendsError, setFriendsError] = useState('');
  const [inviteStatus, setInviteStatus] = useState<Record<string, 'sending' | 'sent' | 'error'>>({});
  const [inviteMessage, setInviteMessage] = useState('');
  const isPrivateServer = !!serverCode && /^(XR|RA|SF)-[A-F0-9]{8}$/.test(serverCode);

  useEffect(() => {
    if (open) {
      setPage('people');
      setRebindAction(null);
      setInviteOpen(false);
      setInviteMessage('');
    }
  }, [open]);

  useEffect(() => {
    if (!open || !rebindAction) return;
    const captureKey = (event: globalThis.KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Escape') {
        setRebindAction(null);
        return;
      }
      if (event.code === 'Tab') return;
      onKeyBindingChange(rebindAction, event.code);
      setRebindAction(null);
    };
    window.addEventListener('keydown', captureKey, true);
    return () => window.removeEventListener('keydown', captureKey, true);
  }, [open, rebindAction, onKeyBindingChange]);

  // Roblox-style shortcuts shown on the bottom buttons: L leaves, R respawns (Escape resumes, handled by the game).
  useEffect(() => {
    if (!open || rebindAction) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
      if (event.code === 'KeyL') onLeave();
      else if (event.code === 'KeyR') onReset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, rebindAction, onLeave, onReset]);

  const openInvite = () => {
    setInviteOpen(true);
    setInviteMessage('');
    if (friends !== null || guest) return;
    fetch('/api/friends/presence', { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Could not load your friends.'))))
      .then((data: { friends?: InviteFriend[] }) => { setFriends(data.friends ?? []); setFriendsError(''); })
      .catch((error: unknown) => setFriendsError(error instanceof Error ? error.message : 'Could not load your friends.'));
  };

  const invite = (username: string) => {
    if (!serverCode) return;
    setInviteStatus((current) => ({ ...current, [username]: 'sending' }));
    fetch(`/api/private-servers/${encodeURIComponent(serverCode)}/invites`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    })
      .then(async (response) => {
        if (response.ok) { setInviteStatus((current) => ({ ...current, [username]: 'sent' })); setInviteMessage(`${username} can now join this server from their friends list.`); return; }
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setInviteStatus((current) => ({ ...current, [username]: 'error' }));
        setInviteMessage(data.error ?? 'Could not send that invite.');
      })
      .catch(() => { setInviteStatus((current) => ({ ...current, [username]: 'error' })); setInviteMessage('Could not send that invite.'); });
  };

  if (!open) return null;

  const rangeStyle = (value: number, min: number, max: number): CSSProperties =>
    ({ '--legacy-range-fill': `${((value - min) / (max - min)) * 100}%` }) as CSSProperties;

  const keyLabel = (code: string) => {
    if (code === 'Space') return 'Space';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Arrow')) return code.slice(5);
    if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
    return code;
  };

  const bindingRows: { action: GameControl; label: string }[] = [
    { action: 'forward', label: 'Move forward' },
    { action: 'backward', label: 'Move backward' },
    { action: 'left', label: 'Move left' },
    { action: 'right', label: 'Move right' },
    { action: 'jump', label: 'Jump' },
    { action: 'shiftLock', label: 'Toggle Shift Lock' },
  ];

  const tabs: Array<{ id: typeof page; label: string }> = [
    { id: 'people', label: 'People' },
    { id: 'settings', label: 'Settings' },
    { id: 'controls', label: 'Controls' },
    { id: 'help', label: 'Help' },
  ];

  const playerCard = (player: MenuPlayer) => (
    <div className={`rbx-menu__player${layout === 'list' ? ' is-list' : ''}${player.isSelf ? ' is-self' : ''}`} key={player.id}>
      <div className="rbx-menu__avatar">
        {snapshots[player.id] ? <img src={snapshots[player.id]} alt={`${player.name}'s character`} /> : <span aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>}
      </div>
      <div className="rbx-menu__player-text">
        <strong>{player.name}</strong>
        <span>{player.subtitle}</span>
      </div>
    </div>
  );

  return (
    <div className="legacy-menu rbx-menu" role="dialog" aria-modal="true" aria-label="Game menu">
      <div className="rbx-menu__panel">
        <div className="rbx-menu__tabs" role="tablist">
          {tabs.map((tab) => (
            <button key={tab.id} type="button" role="tab" aria-selected={page === tab.id} className={`rbx-menu__tab${page === tab.id ? ' is-active' : ''}`} onClick={() => { setPage(tab.id); setRebindAction(null); }}>
              {tab.label}
            </button>
          ))}
          <span className="rbx-menu__game">{gameName}</span>
        </div>
        <div className="rbx-menu__body">
          {page === 'people' && (
            inviteOpen ? (
              <div className="rbx-menu__section">
                <div className="rbx-menu__row">
                  <button type="button" className="rbx-menu__pill" onClick={() => setInviteOpen(false)}>‹ Back to players</button>
                  <h2 className="rbx-menu__heading">Invite friends</h2>
                </div>
                {guest ? <p className="rbx-menu__note">Sign in to invite friends.</p> : (
                  <>
                    <p className="rbx-menu__note">
                      {isPrivateServer
                        ? 'Invite a friend to this private server. They can join you from the Friends bar on the Larpblox home page.'
                        : 'This is a public server, so any friend can join you from their Friends bar. Private servers send real invites.'}
                    </p>
                    {inviteMessage && <p className="rbx-menu__status" role="status">{inviteMessage}</p>}
                    {friendsError && <p className="rbx-menu__status is-error" role="alert">{friendsError}</p>}
                    {friends === null && !friendsError && <p className="rbx-menu__note">Loading your friends…</p>}
                    {friends !== null && friends.length === 0 && <p className="rbx-menu__note">You have no friends added yet.</p>}
                    <div className="rbx-menu__friends">
                      {(friends ?? []).map((friend) => (
                        <div className="rbx-menu__friend" key={friend.username}>
                          <div className="rbx-menu__friend-text">
                            <strong>{friend.displayName}</strong>
                            <span>@{friend.username} · {friend.online ? (friend.game ? `Playing ${friend.game}` : 'Online') : 'Offline'}</span>
                          </div>
                          {isPrivateServer
                            ? <button type="button" className="rbx-menu__pill" disabled={inviteStatus[friend.username] === 'sending' || inviteStatus[friend.username] === 'sent'} onClick={() => invite(friend.username)}>
                                {inviteStatus[friend.username] === 'sent' ? 'Invited ✓' : inviteStatus[friend.username] === 'sending' ? 'Sending…' : 'Invite'}
                              </button>
                            : <span className="rbx-menu__tag">{friend.online ? 'Can join you' : ''}</span>}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="rbx-menu__section">
                <div className="rbx-menu__actions">
                  <button type="button" className="rbx-menu__wide" onClick={openInvite}>Invite Friends</button>
                </div>
                <div className="rbx-menu__row">
                  <h2 className="rbx-menu__heading">In this server</h2>
                  <div className="rbx-menu__layout" role="group" aria-label="Player layout">
                    <button type="button" className={layout === 'grid' ? 'is-active' : ''} onClick={() => setLayout('grid')} aria-label="Grid view">▦</button>
                    <button type="button" className={layout === 'list' ? 'is-active' : ''} onClick={() => setLayout('list')} aria-label="List view">☰</button>
                  </div>
                </div>
                <div className={`rbx-menu__players ${layout === 'list' ? 'is-list' : 'is-grid'}`}>
                  {players.length === 0 ? <p className="rbx-menu__note">Just you so far.</p> : players.map(playerCard)}
                </div>
              </div>
            )
          )}
          {page === 'settings' && (
            <div className="legacy-menu__content legacy-menu__content--settings rbx-menu__settings">
            <div className="legacy-menu__settings">
              <label className="legacy-menu__setting" htmlFor="legacy-menu-volume">
                <span className="legacy-menu__setting-name">Volume</span>
                <span className="legacy-menu__range-row">
                  <input
                    id="legacy-menu-volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    style={rangeStyle(volume, 0, 1)}
                    onChange={(event) => onVolumeChange(Number(event.currentTarget.value))}
                    aria-label="Volume"
                    data-testid="slider-volume"
                  />
                  <span className="legacy-menu__value">{Math.round(volume * 100)}%</span>
                </span>
              </label>
              <label className="legacy-menu__setting" htmlFor="legacy-menu-sensitivity">
                <span className="legacy-menu__setting-name">Mouse Sensitivity</span>
                <span className="legacy-menu__range-row">
                  <input
                    id="legacy-menu-sensitivity"
                    type="range"
                    min="0.5"
                    max="3"
                    step="0.1"
                    value={sensitivity}
                    style={rangeStyle(sensitivity, 0.5, 3)}
                    onChange={(event) => onSensitivityChange(Number(event.currentTarget.value))}
                    aria-label="Mouse sensitivity"
                    data-testid="slider-sensitivity"
                  />
                  <span className="legacy-menu__value">{sensitivity.toFixed(1)}</span>
                </span>
              </label>
              <div className="legacy-menu__setting legacy-menu__setting--toggle">
                <span className="legacy-menu__setting-name">Shift Lock</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={shiftLockEnabled}
                  className={`legacy-menu__toggle${shiftLockEnabled ? ' is-on' : ''}`}
                  onClick={onShiftLockToggle}
                  data-testid="toggle-shift-lock"
                >
                  <span className="legacy-menu__toggle-track"><span /></span>
                  <span>{shiftLockEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>
              <label className="legacy-menu__setting" htmlFor="legacy-menu-quality">
                <span className="legacy-menu__setting-name">Graphics Quality</span>
                <span className="legacy-menu__range-row">
                  <input
                    id="legacy-menu-quality"
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={graphicsQuality}
                    style={rangeStyle(graphicsQuality, 1, 10)}
                    onChange={(event) => onGraphicsQualityChange(Math.max(1, Math.min(10, Math.round(Number(event.currentTarget.value)))) as GraphicsQuality)}
                    aria-label="Graphics quality, 1 to 10"
                    data-testid="slider-graphics-quality"
                  />
                  <span className="legacy-menu__value legacy-menu__quality-value">{graphicsQuality} · {graphicsQuality === 1 ? 'Ultra Low' : graphicsQuality === 3 ? 'Low' : graphicsQuality === 5 ? 'Medium' : graphicsQuality === 7 ? 'High' : graphicsQuality === 10 ? 'Peak' : graphicsQuality < 3 ? 'Very Low' : graphicsQuality < 5 ? 'Low+' : graphicsQuality < 7 ? 'Medium+' : graphicsQuality < 10 ? 'Very High' : 'Peak'}</span>
                </span>
              </label>
              {onAutoQualityChange && <label className="legacy-menu__setting" htmlFor="legacy-menu-auto-quality">
                <span className="legacy-menu__setting-name">Auto Quality</span>
                <span className="legacy-menu__value">
                  <input id="legacy-menu-auto-quality" type="checkbox" checked={autoQuality} onChange={(event) => onAutoQualityChange(event.currentTarget.checked)} /> Lower graphics automatically if the game lags
                </span>
              </label>}
              <label className="legacy-menu__setting" htmlFor="legacy-menu-camera">
                <span className="legacy-menu__setting-name">Camera Mode</span>
                <select
                  id="legacy-menu-camera"
                  className="legacy-menu__select"
                  value={cameraMode}
                  onChange={(event) => onCameraModeChange(event.currentTarget.value as CameraMode)}
                >
                  <option value="Default">Default</option>
                  <option value="Follow">Follow</option>
                </select>
              </label>
              <div className="legacy-menu__setting legacy-menu__setting--toggle">
                <span className="legacy-menu__setting-name">Fullscreen</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={fullscreen}
                  className={`legacy-menu__toggle${fullscreen ? ' is-on' : ''}`}
                  onClick={onToggleFullscreen}
                >
                  <span className="legacy-menu__toggle-track"><span /></span>
                  <span>{fullscreen ? 'On' : 'Off'}</span>
                </button>
              </div>
              <label className="legacy-menu__setting" htmlFor="legacy-menu-framerate">
                <span className="legacy-menu__setting-name">Maximum Framerate</span>
                <select
                  id="legacy-menu-framerate"
                  className="legacy-menu__select"
                  value={maxFrameRate}
                  onChange={(event) => onMaxFrameRateChange(Number(event.currentTarget.value))}
                >
                  <option value={30}>30 FPS</option>
                  <option value={60}>60 FPS</option>
                  <option value={120}>120 FPS</option>
                  <option value={240}>240 FPS</option>
                  <option value={0}>Unlimited</option>
                </select>
              </label>
              <label className="legacy-menu__setting" htmlFor="legacy-menu-transparency">
                <span className="legacy-menu__setting-name">Background Transparency</span>
                <span className="legacy-menu__range-row">
                  <input
                    id="legacy-menu-transparency"
                    type="range"
                    min="0"
                    max="90"
                    step="5"
                    value={backgroundTransparency}
                    style={rangeStyle(backgroundTransparency, 0, 90)}
                    onChange={(event) => onBackgroundTransparencyChange(Number(event.currentTarget.value))}
                    aria-label="Background transparency"
                  />
                  <span className="legacy-menu__value">{backgroundTransparency}%</span>
                </span>
              </label>
            </div>
            </div>
          )}
          {page === 'controls' && (
            <div className="legacy-menu__content legacy-menu__content--settings rbx-menu__settings">
            <div className="legacy-menu__section-heading">Controls / Keybinds</div>
            <p className="legacy-menu__intro">Click a key and press its replacement. You can keep moving while this menu is open. Escape cancels; Tab is reserved for the leaderboard.</p>
            <div className="legacy-menu__settings legacy-menu__bindings">
              {bindingRows.map(({ action, label }) => (
                <div className="legacy-menu__setting legacy-menu__setting--binding" key={action}>
                  <span className="legacy-menu__setting-name">{label}</span>
                  <button
                    type="button"
                    className="legacy-menu__button legacy-menu__binding-button"
                    onClick={() => setRebindAction(action)}
                    aria-label={`Change ${label} key`}
                  >
                    {rebindAction === action ? 'Press a key…' : keyLabel(keyBindings[action])}
                  </button>
                </div>
              ))}
            </div>
            </div>
          )}
          {page === 'help' && (
            <div className="rbx-menu__section rbx-menu__help">
              <h2 className="rbx-menu__heading">How to play</h2>
              <ul>
                <li><strong>Move:</strong> the keys on the Controls tab (WASD by default). The game keeps running while this menu is open, so you can still move, and other players can still reach you.</li>
                <li><strong>Use your tool:</strong> left click. Press 1-9 (or scroll) to pick a tool from the toolbar.</li>
                <li><strong>Camera:</strong> hold the right mouse button to look around, or turn on Shift Lock in Settings.</li>
                <li><strong>Chat:</strong> press / to talk. <strong>Leaderboard:</strong> hold Tab.</li>
                <li><strong>Menu shortcuts:</strong> Esc resumes, R respawns your character, L leaves the game.</li>
              </ul>
            </div>
          )}
        </div>
        <div className="rbx-menu__bar">
          <button type="button" className="rbx-menu__action" onClick={onLeave} data-testid="button-leave-game"><kbd>L</kbd><span>Leave</span></button>
          <button type="button" className="rbx-menu__action" onClick={onReset} data-testid="button-reset-character"><kbd>R</kbd><span>Respawn</span></button>
          <button type="button" className="rbx-menu__action is-primary" onClick={onResume} data-testid="button-resume-game"><kbd>ESC</kbd><span>Resume</span></button>
        </div>
      </div>
    </div>
  );
}
