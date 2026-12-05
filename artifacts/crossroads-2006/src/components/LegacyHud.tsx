import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import ToolIcon from './ToolIcons';
import { SfothBadgeIcon } from './SfothIcons';
import { LarpBadgeIcon, hasLarpBadgeIcon } from './LarpBadgeIcons';
import { SFOTH_BADGE_DEFS } from '@/games/sfoth/badges';
import RelationshipIcon from './RelationshipIcon';
import { GAME_DISPLAY_NAMES, toolLabel, type LarpbloxGameId } from '@/game/toolMeta';
import { MAX_HOTBAR_SLOTS } from '@/game/inventory';
import type { SocialAction } from '@/lib/social';
import './LegacyHud.css';

export interface ScoreboardPlayer {
  name: string;
  kos: number;
  deaths: number;
  username?: string | null;
  guest?: boolean;
  isSelf?: boolean;
  isBot?: boolean;
  botLevel?: number;
}

export interface LegacyChatMessage {
  author: string;
  text: string;
  authorColor?: string;
  id?: string | number;
}

export interface FriendRequestFeedback {
  username: string;
  status: 'sending' | 'pending' | 'accepted' | 'error';
  message: string;
}

export interface LegacyHudProps {
  health: number;
  maxHealth: number;
  gameId?: LarpbloxGameId;
  selectedHotbarSlot: number;
  /** Tools currently on the hotbar. There are no empty slots: one slot per carried tool (max 10). */
  hotbarTools: readonly string[];
  /** Tools stowed in the backpack (opened with the ` key). */
  backpackTools: readonly string[];
  onMoveToHotbar?: (tool: string, index?: number) => void;
  onMoveToBackpack?: (tool: string) => void;
  onReorderHotbar?: (from: number, to: number) => void;
  /** Called when the backpack opens or closes (the game releases the mouse so tools can be clicked). */
  onBackpackToggle?: (open: boolean) => void;
  /** Lower-cased usernames, used for the friend / best friend icons and the player actions. */
  friendUsernames?: ReadonlySet<string>;
  bestFriendUsernames?: ReadonlySet<string>;
  followingUsernames?: ReadonlySet<string>;
  blockedUsernames?: ReadonlySet<string>;
  pendingBestFriendUsernames?: ReadonlySet<string>;
  /** Runs a follow / block / best-friend action and resolves to a short confirmation (rejects with a readable error). */
  onSocialAction?: (action: SocialAction, username: string) => Promise<string>;
  scoreboardPlayers: readonly ScoreboardPlayer[];
  notices: readonly string[];
  onDismissNotice?: (notice: string) => void;
  chatMessages: readonly LegacyChatMessage[];
  scoreboardOpen: boolean;
  currency?: number;
  chatEnabled?: boolean;
  onChatSubmit: (message: string) => void;
  onHotbarSelect: (slot: number) => void;
  onOpenMenu: () => void;
  onSendFriendRequest?: (username: string) => void;
  friendRequestFeedback?: FriendRequestFeedback | null;
}

const SLOT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;
const ACHIEVEMENT_NOTICES: Record<string, { title: string; description: string }> = {
  'ruru-chan-slayer': { title: 'Ruru-chan Slayer', description: 'You defeated the secret six-star bot.' },
  'first-kill': { title: 'First Kill', description: 'Your first knockout. The arena knows your name.' },
  'ten-kills': { title: 'Ten KOs', description: 'Ten knockouts earned. Keep the streak alive.' },
  'first-death': { title: 'First Death', description: 'Everyone starts somewhere. Get back in there.' },
  'battle-armor': { title: 'Battle Armor', description: 'The armor is yours. Use it wisely.' },
  'bomb-kill': { title: 'Bombs Away', description: 'A Timebomb knockout. What a blast.' },
  'level-5-bot': { title: 'Bot Buster', description: 'You defeated an expert-level bot.' },
  'pussy-out': { title: 'Pussy Out', description: 'You reset with 20 health or less.' },
  'potential-man': { title: 'Potential Man', description: 'Three stolen knockouts. The cleanup crew is working.' },
  'one-shot-wonder': { title: 'One Shot Wonder', description: 'You left an opponent hanging by a thread.' },
  'sword-saint': { title: 'Sword Saint', description: 'A knockout with the Classic Sword.' },
  'paintball-pro': { title: 'Paintball Pro', description: 'Five Paintball Gun knockouts.' },
  'rocket-ace': { title: 'Rocket Ace', description: 'Five Rocket Launcher knockouts.' },
  'comeback-kid': { title: 'Comeback Kid', description: 'You won a fight at 25 health or less.' },
  'avenger': { title: 'Avenger', description: 'You took down the player who last hit you.' },
  'double-trouble': { title: 'Double Trouble', description: 'Two knockouts in one life.' },
  'full-arsenal': { title: 'Full Arsenal', description: 'Four different weapons, four ways to win.' },
  'guardian': { title: 'Guardian', description: 'You scored a knockout while armored.' },
  'skybound': { title: 'Skybound', description: 'You reached the high battlements.' },
  'survivor': { title: 'Survivor', description: 'Two minutes alive in the arena.' },
};


const ROCKET_ARENA_ACHIEVEMENTS: Record<string, { title: string; description: string; icon: string }> = {
  // Keep in sync with api-server/src/lib/rocketArenaBadges.ts.
  'arena-first-ko': { title: 'First Blood', description: 'Score your first knockout in Rocket Arena.', icon: '🎯' },
  'first-rocket-ko': { title: 'Rocket Rookie', description: 'Score a knockout with the Rocket Launcher or Multi-Launcher.', icon: '🚀' },
  'arena-builder': { title: 'Field Engineer', description: 'Build a Trowel wall in Rocket Arena.', icon: '🧱' },
  'demolition-crew': { title: 'Wrecking Crew', description: 'Detonate a rocket in the destructible arena.', icon: '🧨' },
  'arena-timebomb': { title: 'Ticking Away', description: 'Score a knockout with the Time Bomb.', icon: '💣' },
  'multi-blast': { title: 'Cluster Bomber', description: 'Score a knockout with the Multi-Launcher.', icon: '💥' },
  'multi-five': { title: 'Multi Mayhem', description: 'Score five knockouts with the Multi-Launcher in one visit.', icon: '🌋' },
  'arena-streak': { title: 'Unstoppable', description: 'Score three knockouts in a row without being knocked out.', icon: '🔥' },
  'rocket-ten': { title: 'Rocket Veteran', description: 'Earn ten knockouts in a single visit to Rocket Arena.', icon: '🏆' },
  'arena-survivor': { title: 'Hold the Line', description: 'Stay alive in Rocket Arena for two minutes.', icon: '🛡️' },
  'boots-airtime': { title: 'Jet Pilot', description: 'Fly with the Rocket Boots high above the tallest towers.', icon: '🛩️' },
  'air-to-ground': { title: 'Skyfall', description: 'Score a knockout while flying high above the arena.', icon: '☁️' },
};
const CROSSROADS_ACHIEVEMENT_ICONS: Record<string, string> = { 'first-kill':'⚔️','ten-kills':'✦','first-death':'🪦','battle-armor':'🛡️','bomb-kill':'💣','level-5-bot':'🤖','pussy-out':'🚪','potential-man':'🧤','one-shot-wonder':'🎯','sword-saint':'🗡️','paintball-pro':'🔵','rocket-ace':'🚀','comeback-kid':'❤️‍🔥','avenger':'🔁','double-trouble':'✌️','full-arsenal':'🎖️','guardian':'🏆','skybound':'☁️','survivor':'⏱️','ruru-chan-slayer':'👑','herobrine-hunter':'⛏️' };

function healthColor(percent: number): string {
  // The classic Health bar fades green -> yellow -> red as it drains.
  if (percent > 66) return 'linear-gradient(#7ddc58 0%, #4cae2e 52%, #2f7d1f 100%)';
  if (percent > 33) return 'linear-gradient(#f4dc62 0%, #e0b82c 52%, #a98614 100%)';
  return 'linear-gradient(#ef6a5c 0%, #c4281c 52%, #86150d 100%)';
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.closest('[contenteditable="true"]') !== null
  );
}

export default function LegacyHud({
  health,
  maxHealth,
  gameId = 'crossroads',
  selectedHotbarSlot,
  hotbarTools,
  backpackTools,
  onMoveToHotbar,
  onMoveToBackpack,
  onReorderHotbar,
  onBackpackToggle,
  friendUsernames,
  bestFriendUsernames,
  followingUsernames,
  blockedUsernames,
  pendingBestFriendUsernames,
  onSocialAction,
  scoreboardPlayers,
  notices,
  onDismissNotice,
  chatMessages,
  scoreboardOpen,
  currency = 0,
  chatEnabled = true,
  onChatSubmit,
  onHotbarSelect,
  onOpenMenu,
  onSendFriendRequest,
  friendRequestFeedback = null,
}: LegacyHudProps) {
  const [draft, setDraft] = useState('');
  const [chatOpen, setChatOpen] = useState(true);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatLogRef = useRef<HTMLDivElement>(null);
  const scoreboardRef = useRef<HTMLElement>(null);
  const [selectedPlayerKey, setSelectedPlayerKey] = useState<string | null>(null);
  const [backpackOpen, setBackpackOpen] = useState(false);
  const [socialMessage, setSocialMessage] = useState<{ key: string; text: string; error: boolean } | null>(null);
  const [socialBusy, setSocialBusy] = useState(false);
  const [chatAtBottom, setChatAtBottom] = useState(true);
  const stickToBottomRef = useRef(true);
  const runSocial = async (action: SocialAction, username: string, key: string) => {
    if (!onSocialAction || socialBusy) return;
    setSocialBusy(true);
    try { setSocialMessage({ key, text: await onSocialAction(action, username), error: false }); }
    catch (error) { setSocialMessage({ key, text: error instanceof Error ? error.message : 'That did not work.', error: true }); }
    finally { setSocialBusy(false); }
  };
  const [backpackQuery, setBackpackQuery] = useState('');
  const [dragTool, setDragTool] = useState<string | null>(null);
  const gameName = GAME_DISPLAY_NAMES[gameId];
  useEffect(() => { onBackpackToggle?.(backpackOpen); }, [backpackOpen, onBackpackToggle]);
  const allTools = useMemo(() => [...hotbarTools, ...backpackTools], [hotbarTools, backpackTools]);
  const safeMaxHealth = Math.max(1, maxHealth);
  const safeHealth = Math.floor(Math.min(safeMaxHealth, Math.max(0, health)));
  const healthPercent = (safeHealth / safeMaxHealth) * 100;

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target) || event.altKey || event.ctrlKey || event.metaKey) return;
      if ((event.key === '`' || event.code === 'Backquote') && !event.repeat) {
        event.preventDefault();
        setBackpackOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape') setBackpackOpen(false);
      const slotIndex = SLOT_KEYS.indexOf(event.key as (typeof SLOT_KEYS)[number]);
      // Only existing slots respond: the toolbar has no empty slots.
      if (slotIndex !== -1 && slotIndex < hotbarTools.length && !event.repeat) {
        event.preventDefault();
        onHotbarSelect(slotIndex);
      }
      if ((event.key === 'Enter' && !event.shiftKey) || event.key === '/') {
        event.preventDefault();
        setChatOpen(true);
        requestAnimationFrame(() => chatInputRef.current?.focus());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onHotbarSelect, hotbarTools.length]);

  // Only follow new messages while the reader is at the bottom; scrolling up to re-read must stick.
  useEffect(() => {
    const log = chatLogRef.current;
    if (log && stickToBottomRef.current) log.scrollTop = log.scrollHeight;
  }, [chatMessages]);

  useEffect(() => {
    if (!selectedPlayerKey) return;
    const closeOnOutsideOrEscape = (event: PointerEvent | globalThis.KeyboardEvent) => {
      if (event instanceof globalThis.KeyboardEvent) {
        if (event.key === 'Escape') setSelectedPlayerKey(null);
        return;
      }
      if (scoreboardRef.current && !scoreboardRef.current.contains(event.target as Node)) {
        setSelectedPlayerKey(null);
      }
    };
    window.addEventListener('pointerdown', closeOnOutsideOrEscape as EventListener, true);
    window.addEventListener('keydown', closeOnOutsideOrEscape as EventListener);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsideOrEscape as EventListener, true);
      window.removeEventListener('keydown', closeOnOutsideOrEscape as EventListener);
    };
  }, [selectedPlayerKey]);

  useEffect(() => {
    const releaseChatOnOutsideClick = (event: PointerEvent) => {
      if (event.target !== chatInputRef.current) chatInputRef.current?.blur();
    };
    window.addEventListener('pointerdown', releaseChatOnOutsideClick, true);
    return () =>
      window.removeEventListener('pointerdown', releaseChatOnOutsideClick, true);
  }, []);

  const submitChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message) return;
    onChatSubmit(message);
    setDraft('');
  };

  const handleChatKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      const log = chatLogRef.current;
      if (log) { event.preventDefault(); log.scrollBy({ top: (event.key === 'PageUp' ? -1 : 1) * log.clientHeight * 0.8 }); }
      return;
    }
    // Keep Enter inside the input; the global game key handler is suppressed
    // while a typing target has focus.
    if (event.key === 'Escape') {
      setDraft('');
      event.currentTarget.blur();
    }
  };

  return (
    <div className="legacy-hud" aria-label="Game interface">
      <div className="legacy-hud__controls" role="group" aria-label="Game controls">
        <button
          type="button"
          className="legacy-hud__control"
          onClick={onOpenMenu}
          title="Open the paused game menu"
        >
          Menu
        </button>
        <button
          type="button"
          className="legacy-hud__control"
          onClick={() => setChatOpen((current) => !current)}
          aria-pressed={chatOpen}
          title={chatOpen ? 'Hide chat' : 'Show chat'}
        >
          {chatOpen ? 'Hide Chat' : 'Show Chat'}
        </button>
      </div>

      {chatOpen && (
      <section className="legacy-chat" aria-label="Chat">
        <div className="legacy-chat__header">Chat</div>
        <div
          className="legacy-chat__log"
          ref={chatLogRef}
          role="log"
          aria-live="polite"
          tabIndex={0}
          onWheel={(event) => event.stopPropagation()}
          onScroll={(event) => {
            const log = event.currentTarget;
            const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 28;
            stickToBottomRef.current = atBottom;
            setChatAtBottom(atBottom);
          }}
          onKeyDown={(event) => {
            const log = event.currentTarget;
            if (event.key === 'PageUp') { event.preventDefault(); log.scrollBy({ top: -log.clientHeight * 0.8 }); }
            else if (event.key === 'PageDown') { event.preventDefault(); log.scrollBy({ top: log.clientHeight * 0.8 }); }
            else if (event.key === 'Home') { event.preventDefault(); log.scrollTop = 0; }
            else if (event.key === 'End') { event.preventDefault(); log.scrollTop = log.scrollHeight; }
            event.stopPropagation();
          }}
        >
          {chatMessages.length === 0 ? (
            <p className="legacy-chat__hint">{chatEnabled ? 'Click here or press / to chat' : 'Sign in to chat'}</p>
          ) : (
            chatMessages.map((message, index) => (
              <p className="legacy-chat__message" key={message.id ?? `${message.author}-${index}`}>
                <strong style={message.authorColor && /^#[0-9a-f]{6}$/i.test(message.authorColor) ? { color: message.authorColor } : undefined}>{message.author}:</strong> {message.text}
              </p>
            ))
          )}
        </div>
        {!chatAtBottom && <button type="button" className="legacy-chat__latest" onClick={() => { const log = chatLogRef.current; if (log) { log.scrollTop = log.scrollHeight; } stickToBottomRef.current = true; setChatAtBottom(true); }}>Jump to latest ▼</button>}
        <form className="legacy-chat__form" onSubmit={submitChat}>
          <label className="legacy-sr-only" htmlFor="legacy-chat-input">Type a chat message</label>
          <input
            ref={chatInputRef}
            id="legacy-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleChatKeyDown}
            placeholder="Click here or press / to chat"
            autoComplete="off"
            maxLength={160}
            disabled={!chatEnabled}
            aria-disabled={!chatEnabled}
          />
          <button type="submit" aria-label="Send chat message" title={chatEnabled ? 'Send' : 'Sign in to chat'} disabled={!chatEnabled}>Send</button>
        </form>
      </section>
      )}

      <div className="legacy-notices" aria-live="assertive">
        {notices.map((notice, index) => {
          if (notice.startsWith('ACHIEVEMENT::')) {
            const id = notice.slice('ACHIEVEMENT::'.length);
            const rocketBadge = gameId === 'rocket-arena' ? ROCKET_ARENA_ACHIEVEMENTS[id] : undefined;
            const sfothBadge = gameId === 'sfoth' ? SFOTH_BADGE_DEFS.find((badge) => badge.id === id) : undefined;
            const achievement = sfothBadge ?? rocketBadge ?? ACHIEVEMENT_NOTICES[id] ?? { title: id.replace(/-/g, ' '), description: `A ${gameName} achievement has been unlocked.` };
            return <div className="legacy-achievement-toast" key={`${notice}-${index}`} role="status">
              <span className="legacy-achievement-toast__medal" aria-hidden="true">{sfothBadge ? <SfothBadgeIcon id={sfothBadge.id} /> : hasLarpBadgeIcon(id) && gameId !== 'sfoth' ? <LarpBadgeIcon id={id} /> : (rocketBadge?.icon ?? CROSSROADS_ACHIEVEMENT_ICONS[id] ?? '🏅')}</span>
              <span className="legacy-achievement-toast__copy"><small>{gameName.toUpperCase()} BADGE UNLOCKED</small><strong>{achievement.title}</strong><span>{achievement.description}</span></span>
              <button type="button" className="legacy-achievement-toast__dismiss" onClick={() => onDismissNotice?.(notice)} aria-label={`Dismiss ${achievement.title} notification`}>×</button>
            </div>;
          }
          return <div className="legacy-notice" key={`${notice}-${index}`}>{notice}</div>;
        })}
      </div>

      {scoreboardOpen && (
      <section className="legacy-scoreboard" aria-label="Players, KOs, and deaths" ref={scoreboardRef}>
        <div className="legacy-scoreboard__top">
          <span className="legacy-player-count">{scoreboardPlayers.length} Players</span>
          <span className="legacy-scoreboard__columns"><span>KOs</span><span>Deaths</span></span>
        </div>
        <div className="legacy-scoreboard__list">
          {scoreboardPlayers.map((player, index) => {
            const playerKey = `${player.username ?? player.name}-${index}`;
            const isSelected = selectedPlayerKey === playerKey;
            const isSelf = player.isSelf ?? index === 0;
            const isGuest = player.guest ?? false;
            const canSendRequest = !!player.username && !isSelf && !isGuest && !!onSendFriendRequest;
            const feedback = player.username &&
              friendRequestFeedback?.username.toLowerCase() === player.username.toLowerCase()
              ? friendRequestFeedback
              : null;
            const requestFinished =
              feedback?.status === 'pending' || feedback?.status === 'accepted';
            return <div className="legacy-player-entry" key={playerKey}>
              <div className="legacy-player-row">
                <button
                  type="button"
                  className="legacy-player-name"
                  title={`Player actions for ${player.name}`}
                  aria-expanded={isSelected}
                  aria-controls={`legacy-player-actions-${index}`}
                  onClick={() => setSelectedPlayerKey(isSelected ? null : playerKey)}
                >{player.username && !isSelf && (bestFriendUsernames?.has(player.username.toLowerCase()) ? <RelationshipIcon kind="best-friend" /> : friendUsernames?.has(player.username.toLowerCase()) ? <RelationshipIcon kind="friend" /> : null)}{player.name}{player.isBot && <span className="legacy-bot-level" title={`Level ${player.botLevel ?? 1} bot`} aria-label={`Level ${player.botLevel ?? 1} bot`}>{'★'.repeat(Math.max(1, Math.min(6, player.botLevel ?? 1)))}</span>}</button>
                <span className="legacy-player-score">{player.kos}</span>
                <span className="legacy-player-status">{player.deaths}</span>
              </div>
              {isSelected && <div className="legacy-player-popover" id={`legacy-player-actions-${index}`} role="dialog" aria-label={`Actions for ${player.name}`}>
                <div className="legacy-player-popover__heading"><strong>{player.name}</strong><button type="button" onClick={() => setSelectedPlayerKey(null)} aria-label="Close player actions">×</button></div>
                {isSelf ? <p>This is you.</p> : isGuest || !player.username ? <p>Guests cannot receive friend requests.</p> : (() => {
                  const handle = player.username as string;
                  const lower = handle.toLowerCase();
                  const isBlocked = blockedUsernames?.has(lower) ?? false;
                  const isFriend = friendUsernames?.has(lower) ?? false;
                  const isBest = bestFriendUsernames?.has(lower) ?? false;
                  const isFollowing = followingUsernames?.has(lower) ?? false;
                  const bestPending = pendingBestFriendUsernames?.has(lower) ?? false;
                  const social = socialMessage?.key === playerKey ? socialMessage : null;
                  return <>
                    {!isFriend && !isBlocked && <button type="button" className="legacy-player-popover__action" disabled={!canSendRequest || feedback?.status === 'sending' || requestFinished} onClick={() => onSendFriendRequest?.(handle)}>{feedback?.status === 'sending' ? 'Sending request…' : feedback?.status === 'accepted' ? 'Friends' : requestFinished ? 'Request sent' : 'Send friend request'}</button>}
                    {isFriend && !isBest && <button type="button" className="legacy-player-popover__action" disabled={socialBusy || bestPending} onClick={() => void runSocial('best-friend', handle, playerKey)}>{bestPending ? 'Best friend request sent' : 'Make best friend'}</button>}
                    {isBest && <button type="button" className="legacy-player-popover__action" disabled={socialBusy} onClick={() => void runSocial('remove-best-friend', handle, playerKey)}>Remove best friend</button>}
                    {!isBlocked && <button type="button" className="legacy-player-popover__action" disabled={socialBusy} onClick={() => void runSocial(isFollowing ? 'unfollow' : 'follow', handle, playerKey)}>{isFollowing ? 'Unfollow' : 'Follow'}</button>}
                    <button type="button" className="legacy-player-popover__action legacy-player-popover__action--danger" disabled={socialBusy} onClick={() => void runSocial(isBlocked ? 'unblock' : 'block', handle, playerKey)}>{isBlocked ? 'Unblock' : 'Block'}</button>
                    {social && <p className={social.error ? 'legacy-player-popover__message is-error' : 'legacy-player-popover__message'} role={social.error ? 'alert' : 'status'}>{social.text}</p>}
                  </>;
                })()}
                {feedback && <p className={feedback.status === 'error' ? 'legacy-player-popover__message is-error' : 'legacy-player-popover__message'} role={feedback.status === 'error' ? 'alert' : 'status'} aria-live={feedback.status === 'error' ? 'assertive' : 'polite'}>{feedback.message}</p>}
              </div>}
            </div>;
          })}
          {scoreboardPlayers.length === 0 && <span className="legacy-scoreboard__empty">No players</span>}
        </div>
      </section>
      )}

      <div className="legacy-health" aria-label={`Health ${safeHealth} of ${safeMaxHealth}`}>
        <span className="legacy-health__label">Health</span>
        <div className="legacy-health__bar" role="progressbar" aria-label="Health" aria-valuemin={0} aria-valuemax={safeMaxHealth} aria-valuenow={safeHealth}>
          <span style={{ width: `${healthPercent}%`, background: healthColor(healthPercent) }} />
        </div>
        <span className="legacy-health__text">{safeHealth}</span>
      </div>

      <div className="legacy-currency" aria-label={`${gameName} currency ${Math.max(0, currency)}`} title={`${gameName} currency. Purchases are not enabled yet.`}>
        <span aria-hidden="true">L$</span> {Math.max(0, currency).toLocaleString()}
      </div>

      {backpackOpen && (
        <section className="legacy-backpack" aria-label="Backpack">
          <header className="legacy-backpack__header">
            <strong>Backpack</strong>
            <input
              className="legacy-backpack__search"
              type="search"
              value={backpackQuery}
              onChange={(event) => setBackpackQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') { setBackpackQuery(''); event.currentTarget.blur(); } event.stopPropagation(); }}
              placeholder="Search"
              aria-label="Search your tools"
              autoComplete="off"
            />
            <button type="button" className="legacy-backpack__close" aria-label="Close backpack" onClick={() => setBackpackOpen(false)}>×</button>
          </header>
          <p className="legacy-backpack__hint">Click a tool to move it between your toolbar and backpack, or drag it onto the toolbar. The toolbar holds up to {MAX_HOTBAR_SLOTS}.</p>
          <div
            className="legacy-backpack__grid"
            onDragOver={(event) => { if (dragTool) event.preventDefault(); }}
            onDrop={(event) => { event.preventDefault(); if (dragTool && hotbarTools.includes(dragTool)) onMoveToBackpack?.(dragTool); setDragTool(null); }}
          >
            {allTools
              .filter((tool) => toolLabel(tool).toLowerCase().includes(backpackQuery.trim().toLowerCase()))
              .map((tool) => {
                const hotbarIndex = hotbarTools.indexOf(tool);
                const equippedOnBar = hotbarIndex >= 0;
                const full = !equippedOnBar && hotbarTools.length >= MAX_HOTBAR_SLOTS;
                return (
                  <button
                    key={tool}
                    type="button"
                    draggable
                    className={`legacy-backpack__tile${equippedOnBar ? ' is-on-toolbar' : ''}`}
                    title={equippedOnBar ? `${toolLabel(tool)} — on your toolbar (click to put away)` : full ? 'Your toolbar is full' : `${toolLabel(tool)} — click to add to toolbar`}
                    aria-label={`${toolLabel(tool)}, ${equippedOnBar ? `toolbar slot ${hotbarIndex + 1}` : 'in backpack'}`}
                    onDragStart={() => setDragTool(tool)}
                    onDragEnd={() => setDragTool(null)}
                    onClick={() => (equippedOnBar ? onMoveToBackpack?.(tool) : !full && onMoveToHotbar?.(tool))}
                  >
                    {equippedOnBar && <span className="legacy-backpack__slot">{(hotbarIndex + 1) % 10}</span>}
                    <ToolIcon tool={tool} className="legacy-backpack__icon" />
                    <span className="legacy-backpack__name">{toolLabel(tool)}</span>
                  </button>
                );
              })}
            {allTools.length === 0 && <p className="legacy-backpack__empty">You aren't carrying any tools.</p>}
          </div>
        </section>
      )}

      {hotbarTools.length > 0 || backpackTools.length > 0 ? (
        <button
          type="button"
          className={`legacy-backpack-button${backpackOpen ? ' is-open' : ''}`}
          onClick={() => setBackpackOpen((open) => !open)}
          aria-pressed={backpackOpen}
          aria-label="Toggle backpack"
          title="Backpack ( ` )"
        >
          <span aria-hidden="true">{backpackOpen ? '▼' : '▲'}</span>
        </button>
      ) : null}

      <div className="legacy-hotbar" role="group" aria-label="Toolbar">
        {hotbarTools.slice(0, MAX_HOTBAR_SLOTS).map((tool, index) => {
          const selected = selectedHotbarSlot === index;
          return (
            <button
              className={`legacy-hotbar__slot${selected ? ' is-selected' : ''}`}
              type="button"
              key={tool}
              draggable
              onDragStart={() => setDragTool(tool)}
              onDragEnd={() => setDragTool(null)}
              onDragOver={(event) => { if (dragTool) event.preventDefault(); }}
              onDrop={(event) => {
                event.preventDefault();
                if (!dragTool) return;
                if (hotbarTools.includes(dragTool)) onReorderHotbar?.(hotbarTools.indexOf(dragTool), index);
                else onMoveToHotbar?.(dragTool, index);
                setDragTool(null);
              }}
              onClick={() => onHotbarSelect(index)}
              aria-label={`Select slot ${index + 1}, ${toolLabel(tool)}`}
              aria-pressed={selected}
              title={toolLabel(tool)}
            >
              <span className="legacy-hotbar__number">{(index + 1) % 10}</span>
              <ToolIcon tool={tool} className="legacy-hotbar__icon" />
              <span className="legacy-hotbar__item">{toolLabel(tool)}</span>
            </button>
          );
        })}
      </div>

      {safeHealth <= 0 && (
        <div className="legacy-respawn" role="dialog" aria-modal="true" aria-labelledby="legacy-respawn-title">
          <div className="legacy-respawn__panel">
            <h2 id="legacy-respawn-title">You died.</h2>
            <p>Your character will respawn automatically in 3.5 seconds.</p>
          </div>
        </div>
      )}
    </div>
  );
}
