import { SfothBadgeIcon } from './SfothIcons';
import { LarpBadgeIcon, hasLarpBadgeIcon } from './LarpBadgeIcons';
import { SFOTH_ALL_BADGES_REWARD, SFOTH_BADGE_DEFS, SFOTH_BADGE_REWARDS } from '@/games/sfoth/badges';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetPlayerProfileQueryKey, getGetPublicPlayerProfileQueryKey, getListFriendRequestsQueryKey,
  getSearchPlayersQueryKey, useCompleteProfileMediaUpload, useGetPublicPlayerProfile,
  useListFriendRequests, useRespondToFriendRequest, useSearchPlayers, useSendFriendRequest,
  useInvitePlayerToPrivateServer,
} from '@workspace/api-client-react';
import type { PlayerAppearance as ApiAppearance, PlayerProfile as ApiProfile, SavePlayerProfileRequest as ApiSaveProfile } from '@workspace/api-client-react';
import './PortalPages.css';
import './Roblox2012.css';
import { CatalogPage, CharacterInventory, type CatalogState } from './CatalogExperience';
import { CatalogAvatarPreview } from './CatalogAvatarPreview';

import RelationshipIcon from './RelationshipIcon';
import ProfileIconArt from './ProfileIconArt';
import { useSocial } from '@/lib/social';
import { publicAssetUrl } from '@/lib/publicAssetUrl';

export type PlayerAppearance = ApiAppearance;
export type PlayerProfile = ApiProfile;
export type SavePlayerProfileRequest = ApiSaveProfile;
export type PortalPage = 'home' | 'games' | 'game-detail' | 'rocket-arena-detail' | 'sfoth-detail' | 'badge-detail' | 'forums' | 'profile' | 'customization' | 'catalog' | 'settings';
export type PortalGameId = 'crossroads' | 'rocket-arena' | 'sfoth';
export type GameTab = 'description' | 'store' | 'servers';
export interface AuthUser {
  id: string; email: string | null; username: string | null; firstName: string | null;
  lastName: string | null; profileImageUrl: string | null;
}
export interface PortalPagesProps {
  page: PortalPage;
  user: AuthUser | null;
  guestMode: boolean;
  profile: PlayerProfile | null;
  profileLoading: boolean;
  profileSaving: boolean;
  profileError?: string;
  onNavigate: (page: PortalPage) => void;
  onStartGame: (serverCode?: string, gameId?: PortalGameId) => void;
  onContinueAsGuest: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSaveProfile: (data: SavePlayerProfileRequest) => Promise<void> | void;
  selectedUsername: string;
  onOpenProfile: (username: string) => void;
  gameTab: GameTab;
  onGameTab: (tab: GameTab) => void;
}
const COLORS: Array<{ key: keyof Omit<PlayerAppearance, 'femaleBody'>; label: string }> = [
  { key: 'headColor', label: 'Head' }, { key: 'torsoColor', label: 'Torso' },
  { key: 'leftArmColor', label: 'Left arm' }, { key: 'rightArmColor', label: 'Right arm' },
  { key: 'leftLegColor', label: 'Left leg' }, { key: 'rightLegColor', label: 'Right leg' },
];
const CROSSROADS_BADGES = [
  { id: 'first-kill', name: 'First Kill', description: 'Earn your first knockout.', icon: '⚔️' },
  { id: 'ten-kills', name: 'Ten KOs', description: 'Earn ten knockouts.', icon: '✦' },
  { id: 'first-death', name: 'First Death', description: 'Fall in battle for the first time.', icon: '🪦' },
  { id: 'battle-armor', name: 'Battle Armor', description: 'Claim the Battle Armor pickup.', icon: '🛡️' },
  { id: 'bomb-kill', name: 'Bombs Away', description: 'Earn a knockout with a Timebomb.', icon: '💣' },
  { id: 'level-5-bot', name: 'Bot Buster', description: 'Defeat a level 5 bot.', icon: '🤖' },
  { id: 'pussy-out', name: 'Pussy Out', description: 'Reset your character at 20 health or lower.', icon: '🚪' },
  { id: 'potential-man', name: 'Potential Man', description: 'Steal three knockouts after someone else damaged the target.', icon: '🧤' },
  { id: 'one-shot-wonder', name: 'One Shot Wonder', description: 'Leave an opponent with fewer than 5 health.', icon: '🎯' },
  { id: 'sword-saint', name: 'Sword Saint', description: 'Score a knockout using the Classic Sword.', icon: '🗡️' },
  { id: 'paintball-pro', name: 'Paintball Pro', description: 'Score five knockouts with the Paintball Gun.', icon: '🔵' },
  { id: 'rocket-ace', name: 'Rocket Ace', description: 'Score five knockouts with the Rocket Launcher.', icon: '🚀' },
  { id: 'comeback-kid', name: 'Comeback Kid', description: 'Score a knockout while at 25 health or less.', icon: '❤️‍🔥' },
  { id: 'avenger', name: 'Avenger', description: 'Knock out the player who last damaged you.', icon: '🔁' },
  { id: 'double-trouble', name: 'Double Trouble', description: 'Score two knockouts without being defeated.', icon: '✌️' },
  { id: 'full-arsenal', name: 'Full Arsenal', description: 'Score knockouts with four different weapons.', icon: '🎖️' },
  { id: 'guardian', name: 'Guardian', description: 'Score a knockout while wearing Battle Armor.', icon: '🏆' },
  { id: 'skybound', name: 'Skybound', description: 'Reach the high battlements above the arena.', icon: '☁️' },
  { id: 'survivor', name: 'Survivor', description: 'Stay alive in a round for two minutes.', icon: '⏱️' },
  { id: 'ruru-chan-slayer', name: 'Ruru-chan Slayer', description: 'Defeat the secret six-star bot.', icon: '👑' },
  { id: 'herobrine-hunter', name: 'Herobrine Hunter', description: 'Defeat Herobrine.', icon: '⛏️' },
] as const;
const ROCKET_ARENA_BADGES = [
  { id: 'arena-first-ko', name: 'First Blood', description: 'Score your first knockout in Rocket Arena.', icon: '🎯' },
  { id: 'first-rocket-ko', name: 'Rocket Rookie', description: 'Score a knockout with the Rocket Launcher or Multi-Launcher.', icon: '🚀' },
  { id: 'arena-builder', name: 'Field Engineer', description: 'Build a Trowel wall in Rocket Arena.', icon: '🧱' },
  { id: 'demolition-crew', name: 'Wrecking Crew', description: 'Detonate a rocket in the destructible arena.', icon: '🧨' },
  { id: 'arena-timebomb', name: 'Ticking Away', description: 'Score a knockout with the Time Bomb.', icon: '💣' },
  { id: 'multi-blast', name: 'Cluster Bomber', description: 'Score a knockout with the Multi-Launcher.', icon: '💥' },
  { id: 'multi-five', name: 'Multi Mayhem', description: 'Score five knockouts with the Multi-Launcher in one visit.', icon: '🌋' },
  { id: 'arena-streak', name: 'Unstoppable', description: 'Score three knockouts in a row without being knocked out.', icon: '🔥' },
  { id: 'rocket-ten', name: 'Rocket Veteran', description: 'Earn ten knockouts in a single visit to Rocket Arena.', icon: '🏆' },
  { id: 'arena-survivor', name: 'Hold the Line', description: 'Stay alive in Rocket Arena for two minutes.', icon: '🛡️' },
  { id: 'boots-airtime', name: 'Jet Pilot', description: 'Fly with the Rocket Boots high above the tallest towers.', icon: '🛩️' },
  { id: 'air-to-ground', name: 'Skyfall', description: 'Score a knockout while flying high above the arena.', icon: '☁️' },
] as const;
const ALL_BADGES: readonly BadgeDefinition[] = [...CROSSROADS_BADGES, ...ROCKET_ARENA_BADGES, ...SFOTH_BADGE_DEFS];
type BadgeDefinition = { id: string; name: string; description: string; icon?: string; art?: string };
type BadgeInfo = { id: string; name: string; description: string; icon?: string; art?: string; totalAwarded?: number; wonYesterday?: number; rarityPercent?: number; createdAt?: string; gameName?: string; gameId?: string };
type GameServerInfo = { code: string; isPrivate: boolean; players: Array<{ id: string; username: string | null; displayName: string; isBot: boolean; botLevel?: number }>; openedAt: string; elapsedSeconds: number | null };

/** Polygon art for SFOTH badges; the older games keep their emoji icons. */
function BadgeArt({ badge }: { badge: { id: string; icon?: string; art?: string; gameId?: string } }) {
  const art = badge.art ?? (badge.gameId === 'sfoth' ? badge.id : undefined);
  if (art) return <SfothBadgeIcon id={art} />;
  if (hasLarpBadgeIcon(badge.id)) return <LarpBadgeIcon id={badge.id} />;
  return <>{badge.icon}</>;
}

function CrossroadsBadgeGrid({ earned = [], showLocked = false, onSelect, horizontal = false, removed = [], statistics = [], badgeCatalog = CROSSROADS_BADGES }: { earned?: readonly string[]; showLocked?: boolean; onSelect?: (id: string) => void; horizontal?: boolean; removed?: readonly string[]; statistics?: readonly BadgeInfo[]; badgeCatalog?: readonly BadgeDefinition[] }) {
  const visibleBadges = (showLocked ? badgeCatalog : badgeCatalog.filter((badge) => earned.includes(badge.id))).filter(badge => !removed.includes(badge.id));
  return <div className={`crossroads-badge-grid${horizontal ? ' is-horizontal' : ''}`}>
    {visibleBadges.map((badge) => {
      const unlocked = earned.includes(badge.id);
      const stats = statistics.find(entry => entry.id === badge.id);
      const content = <><span className="crossroads-badge__icon" aria-hidden="true"><BadgeArt badge={badge} /></span><span className="crossroads-badge__copy"><strong>{badge.name}</strong><span className="crossroads-badge__description">{badge.description}</span>{stats && <span className="crossroads-badge__stats">Rarity {stats.rarityPercent ?? 0}% · Won yesterday {stats.wonYesterday ?? 0} · Total {stats.totalAwarded ?? 0}</span>}<span className="crossroads-badge__state">{unlocked ? 'Unlocked' : 'Locked'}</span></span></>;
      return onSelect ? <button type="button" className={`crossroads-badge${unlocked ? ' is-earned' : ' is-locked'}`} key={badge.id} onClick={() => onSelect(badge.id)}>{content}</button> : <article className={`crossroads-badge${unlocked ? ' is-earned' : ' is-locked'}`} key={badge.id}>{content}</article>;
    })}
    {visibleBadges.length === 0 && <p className="muted-copy">No badges to show yet.</p>}
  </div>;
}

function BadgeDetailDialog({ badge, earned, favorite, canManage, onClose, onFavorite, onDelete }: { badge: BadgeInfo; earned: boolean; favorite: boolean; canManage: boolean; onClose: () => void; onFavorite: () => void; onDelete: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return <div className="badge-detail-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="badge-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="badge-detail-title">
      <header><button type="button" className="badge-detail-menu-button" aria-label="Badge actions" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}>⋯</button><button type="button" className="badge-detail-close" aria-label="Close badge details" onClick={onClose}>×</button>{menuOpen && <div className="badge-detail-menu">{canManage && earned && <><button type="button" onClick={() => { onFavorite(); setMenuOpen(false); }}>{favorite ? 'Remove from favorites' : 'Favorite badge'}</button><button type="button" onClick={() => { onDelete(); setMenuOpen(false); }}>Remove from inventory</button></>}</div>}</header>
      <div className="badge-detail-content"><div className="badge-detail-main"><span className="eyebrow">{badge.gameName ?? 'CROSSROADS'} BADGE</span><h2 id="badge-detail-title">{badge.name}</h2><p>{badge.description}</p><dl><div><dt>Owned</dt><dd>{earned ? 'Yes' : 'No'}</dd></div><div><dt>Created</dt><dd>{badge.createdAt ? new Date(badge.createdAt).toLocaleDateString() : 'Date not recorded'}</dd></div><div><dt>Game</dt><dd>{badge.gameName ?? 'Crossroads'}</dd></div></dl>
        {typeof badge.rarityPercent === 'number' && <p className="badge-detail-stats">Rarity: {badge.rarityPercent}% of profiles · Won yesterday: {badge.wonYesterday ?? 0} · Total awarded: {badge.totalAwarded ?? 0}</p>}
      </div><aside className="badge-detail-art"><span aria-hidden="true"><BadgeArt badge={badge} /></span><strong>{badge.gameName ?? 'Crossroads'}</strong><small>Badge</small></aside></div>
    </section>
  </div>;
}

const storageUrl = (path: string | null | undefined) => path ? `/api/storage${path}` : '';
const defaultSave = (p: PlayerProfile): SavePlayerProfileRequest => ({
  displayName: p.displayName, appearance: p.appearance, maxFramerate: p.maxFramerate ?? 60, pronouns: p.pronouns ?? '',
  theme: p.theme ?? 'light', bio: p.bio ?? '', bannerPath: p.bannerPath ?? null,
  backgroundPath: p.backgroundPath ?? null, deathSoundPath: p.deathSoundPath ?? null,
  deathSoundDuration: p.deathSoundDuration ?? null,
  deathEffect: p.deathEffect ?? 'bricks',
});
const AUDIO_MIME_TYPES = [
  'audio/aac', 'audio/aiff', 'audio/mp4', 'audio/m4a', 'audio/mpeg', 'audio/mp3',
  'audio/wav', 'audio/wave', 'audio/x-wav', 'audio/x-aiff', 'audio/x-m4a',
  'audio/ogg', 'audio/webm', 'audio/flac', 'audio/x-flac',
].join(',');

function uploadMimeType(file: File, audio: boolean): string {
  const reportedType = file.type.toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase();
  const byExtension: Record<string, string> = audio
    ? {
        aac: 'audio/aac',
        aif: 'audio/aiff',
        aiff: 'audio/aiff',
        flac: 'audio/flac',
        m4a: 'audio/mp4',
        mp3: 'audio/mpeg',
        ogg: 'audio/ogg',
        wav: 'audio/wav',
        webm: 'audio/webm',
      }
    : {
        gif: 'image/gif',
        jpeg: 'image/jpeg',
        jpg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
      };
  const normalizedType = reportedType === 'audio/mp3'
    ? 'audio/mpeg'
    : reportedType === 'audio/m4a'
      ? 'audio/mp4'
      : reportedType === 'image/jpg'
        ? 'image/jpeg'
        : reportedType;
  return !normalizedType || normalizedType === 'application/octet-stream'
    ? extension ? byExtension[extension] ?? '' : ''
    : normalizedType;
}
type AvatarLook = Pick<CatalogState, 'equipped' | 'accessoryColors' | 'ownedItems'>;

function Avatar({ appearance, look, size = 'normal' }: { appearance?: PlayerAppearance; look?: AvatarLook; size?: string }) {
  if (!appearance) return <div className={`player-avatar ${size}`} aria-label="Player avatar placeholder">?</div>;
  const equipped = look?.equipped ?? {};
  const item = (slot: keyof AvatarLook['equipped']): string | null => {
    const value = equipped[slot];
    return typeof value === 'string' ? value : null;
  };
  const items = (slot: keyof AvatarLook['equipped']): string[] => {
    const value = equipped[slot];
    return typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  };
  const headId = item('head') ?? 'head-pill';
  const faceId = item('face');
  const shirtId = item('shirt');
  const tshirtId = item('tshirt');
  const pantsId = item('pants');
  const hatIds = items('hat');
  const hairIds = items('hair');
  const backIds = items('back');
  const shirtColors: Record<string,string> = { 'shirt-miku':'#aab3bc','shirt-basic-black':'#202126','shirt-basic-white':'#f1f1ed','shirt-guest':'#08090c','shirt-tuxedo':'#252733','shirt-fan':'#673b96','shirt-flannel':'#4a2569','shirt-lunar-rabbit':'#252c43','shirt-sponge':'#f7f5ed','shirt-rich':'#f0c82e','shirt-aero':'#eceef0','shirt-shedletsky':'#f7f7f4','shirt-ruru':'#d79bcf','shirt-vest':'#70459c','shirt-shrine-maiden':'#bd2d43','shirt-bsod':'#1165c8','shirt-jumperwho':'#ec86b7' };
  const pantsColors: Record<string,string> = { 'pants-miku':'#171d29','pants-jeans':'#315da1','pants-black-jeans':'#20242a','pants-guest':'#08090c','pants-tuxedo':'#252733','pants-sponge':'#9a642d','pants-fan':'#673b96','pants-socks-shorts':'#1a1a20','pants-lunar-rabbit':'#d3c4a6','pants-rich':'#d7b72b','pants-aero':'#e5e7e9','pants-shedletsky-short':'#8cccf7','pants-ruru':'#b78acb','pants-shrine-maiden':'#bf3045','pants-bsod':'#1165c8','pants-jumperwho':'#f0e9dd' };
  const hatColors: Record<string,string> = { 'hat-tophat':'#292929','hat-fedora':'#6a422b','hat-crown':'#e3bd39','hat-cone':'#ff6a13','hat-pot':'#787e80','hat-bunny-ears':'#ffffff','hat-shrine-bow':'#d73544','hat-rich':'#f2cf2b','hat-floppy-bow':'#514637','hat-censor':'#08090a','hat-clockwork-shades':'#1d252e','hat-deer-horns':'#8a5d3a','hat-pink-princess':'#ee9dc9','hat-jumperwho-glasses':'#292c34','hat-jumperwho-cat-ears':'#ed83b6','hat-nurse':'#f3f4f5','hat-cat-ears':'#30252f','hat-apple':'#cf2938','hat-hunter-snow-cap':'#547a65','hat-chessboard':'#f3f1e8','hat-winter-cap':'#d44a3e','hat-propeller':'#d33d32','hat-teapot':'#c6c9cd','hat-pot':'#777e86' };
  const hairColors: Record<string,string> = { 'hair-miku':'#28b9c6','hair-lunar-rabbit':'#b8a1db','hair-shrine-maiden':'#29232b','hair-buzz':'#4b392d','hair-scene':'#30262f','hair-ruru':'#c78fc6','hair-fan':'#673b96','hair-baldi':'#d9c83e','hair-jumperwho':'#6b493c' };
  const shirtColor = shirtId ? (look?.accessoryColors?.[shirtId] ?? shirtColors[shirtId] ?? '#477bb4') : appearance.torsoColor;
  const pantsColor = pantsId ? (look?.accessoryColors?.[pantsId] ?? pantsColors[pantsId] ?? '#253a58') : null;
  const faceText: Record<string,string> = { 'face-o':':o','face-big-smile':':D','face-sad':':(','face-angry':'>:(','face-devilish':' >:)','face-happy-eyes':'^_^','face-fumo':'ᗜˬᗜ','face-unsure':':/','face-cat-sad':':c','face-smile':':-)','face-frown':':-(','face-xd':'XD','face-epic':'B)','face-squint':'>.<' };
  const headless = headId === 'headless-head';
  const hatColor = (id: string) => look?.accessoryColors?.[id] ?? hatColors[id] ?? '#524b48';
  return <svg className={`player-avatar ${size}`} viewBox={size === 'icon' ? '25 0 130 165' : '0 0 180 220'} role="img" aria-label="Player avatar with equipped clothing and accessories">
    <defs><pattern id="avatar-shirt-pattern" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8L8 0" stroke="#ffffff" strokeOpacity=".16" strokeWidth="2"/></pattern></defs>
    <ellipse cx="90" cy="208" rx="58" ry="7" fill="#aab7c5"/>
    {backIds.map(id => id === 'back-angel-wings' || id === 'back-flandre-wings' ? <g key={id} fill={id === 'back-angel-wings' ? '#f6f4ec' : '#a84d6c'} stroke="#344354" strokeWidth="2"><path d="M54 112Q14 76 22 132Q23 155 54 145Z"/><path d="M126 112Q166 76 158 132Q157 155 126 145Z"/>{id === 'back-flandre-wings' && <g fill="#67bfd0"><circle cx="26" cy="118" r="4"/><circle cx="35" cy="136" r="4"/><circle cx="154" cy="118" r="4"/><circle cx="145" cy="136" r="4"/></g>}</g> : id === 'back-royal-cape' ? <path key={id} d="M54 91L126 91L138 166Q90 179 42 166Z" fill="#7d2536" stroke="#d8bb63" strokeWidth="3"/> : id === 'back-skateboard' ? <g key={id}><rect x="76" y="92" width="28" height="84" rx="7" fill="#8e4937" stroke="#3d4149" strokeWidth="3"/><circle cx="81" cy="111" r="3" fill="#30343b"/><circle cx="99" cy="157" r="3" fill="#30343b"/></g> : id === 'back-double-shotgun' ? <g key={id} stroke="#30343b" strokeWidth="5"><path d="M43 92L55 160"/><path d="M137 92L125 160"/></g> : id === 'back-grey-block' ? <rect key={id} x="63" y="101" width="54" height="54" fill="#92979c" stroke="#344354" strokeWidth="3"/> : null)}
    {hairIds.map(id => <g key={id} fill={look?.accessoryColors?.[id] ?? hairColors[id] ?? '#463646'} stroke="#344354" strokeWidth="2">{id === 'hair-miku' ? <><ellipse cx="90" cy="34" rx="34" ry="21"/><path d="M60 42L48 99L59 106L69 53M120 42L132 99L121 106L111 53"/></> : id === 'hair-buzz' ? <ellipse cx="90" cy="32" rx="30" ry="13"/> : <><path d="M61 38Q54 4 90 9Q126 4 119 38L115 52L106 35L95 48L84 32L72 48Z"/><path d="M62 31Q55 56 65 68L73 42Z"/></>}</g>)}
    {!headless && (headId === 'head-sphere' ? <circle cx="90" cy="53" r="29" fill={appearance.headColor} stroke="#344354" strokeWidth="3"/> : headId === 'head-rhombid' ? <polygon points="90,21 120,53 90,85 60,53" fill={appearance.headColor} stroke="#344354" strokeWidth="3"/> : headId === 'head-peabrain' ? <rect x="76" y="39" width="28" height="28" rx="2" fill={appearance.headColor} stroke="#344354" strokeWidth="2"/> : headId === 'head-big' ? <rect x="54" y="15" width="72" height="72" rx="2" fill={appearance.headColor} stroke="#344354" strokeWidth="3"/> : <rect x="62" y="25" width="56" height="56" rx={headId === 'head-pill' || appearance.femaleBody ? 15 : 1} fill={appearance.headColor} stroke="#344354" strokeWidth="3"/>)}
    {faceId ? <text x="90" y={headId === 'head-big' ? 57 : 55} textAnchor="middle" dominantBaseline="middle" fontSize={headId === 'head-peabrain' ? 10 : 16} fontFamily="Arial,sans-serif" fontWeight="bold" fill="#273848">{faceText[faceId] ?? ':)'}</text> : !headless ? <g fill="#273848"><rect x="72" y="47" width="7" height="8"/><rect x="101" y="47" width="7" height="8"/><path d="M78 67Q90 74 102 67" fill="none" stroke="#9e563f" strokeWidth="3"/></g> : null}
    {hatIds.map((id,index) => <g key={id} transform={`translate(${(index - (hatIds.length-1)/2)*4} 0)`} stroke="#344354" strokeWidth="2" fill={hatColor(id)}>
      {id === 'hat-tophat' ? <><rect x="73" y="4" width="34" height="25"/><rect x="65" y="26" width="50" height="5"/></> : id === 'hat-cone' ? <path d="M68 29L90 -7L112 29Z"/> : id === 'hat-crown' ? <path d="M65 21L70 4L82 16L90 1L98 16L110 4L115 21Z"/> : id === 'hat-nurse' ? <><rect x="67" y="13" width="46" height="18" rx="3" fill="#f7f7f7"/><path d="M90 15V29M82 22H98" stroke="#35a66b" strokeWidth="4"/></> : id === 'hat-cat-ears' || id === 'hat-jumperwho-cat-ears' ? <><path d="M65 33L67 4L85 24Z"/><path d="M95 24L113 4L115 33Z"/></> : id === 'hat-apple' ? <><circle cx="90" cy="17" r="16"/><path d="M90 3Q92 -6 101 -6" stroke="#5d3d24" strokeWidth="4"/><path d="M93 4Q109 -5 111 7Q101 13 93 4" fill="#408647"/></> : id === 'hat-winter-cap' || id === 'hat-hunter-snow-cap' ? <><path d="M64 28Q64 2 90 2Q116 2 116 28Z"/><rect x="63" y="26" width="54" height="8" rx="4" fill="#f8f8f3"/>{id === 'hat-winter-cap' && <circle cx="90" cy="2" r="7" fill="#f8f8f3"/>}</> : id === 'hat-propeller' ? <><ellipse cx="90" cy="25" rx="22" ry="6"/><path d="M90 25V9"/><ellipse cx="90" cy="6" rx="23" ry="4" fill="#e3d14a"/><circle cx="90" cy="6" r="4" fill="#c93737"/></> : id === 'hat-teapot' ? <><path d="M69 17Q69 7 90 7Q111 7 111 17L107 30H73Z"/><path d="M111 16Q132 14 120 26" fill="none" strokeWidth="4"/><path d="M82 5Q83 -6 98 5" fill="none"/></> : id === 'hat-pot' ? <><path d="M68 13H112L108 29H72Z"/><rect x="62" y="10" width="56" height="5"/></> : id === 'hat-chessboard' ? <><rect x="66" y="11" width="48" height="20"/><path d="M78 11V31M90 11V31M102 11V31M66 21H114" stroke="#252525"/></> : id === 'hat-shrine-bow' ? <><path d="M88 31Q65 4 65 20Q65 32 88 34Q115 0 115 20Q115 32 92 34Z"/><circle cx="90" cy="31" r="4"/></> : id === 'hat-teapot' ? <ellipse cx="90" cy="16" rx="21" ry="15"/> : <path d="M64 27Q68 5 90 5Q112 5 116 27Z"/>}
    </g>)}
    {appearance.femaleBody
      ? <path d="M50 88 Q66 84 76 89 Q90 95 104 89 Q115 84 130 88 L126 106 Q118 111 119 121 L131 145 Q91 151 49 145 L61 121 Q62 111 54 106Z" fill={shirtColor} stroke="#344354" strokeWidth="3"/>
      : <rect x="49" y="87" width="82" height="58" fill={shirtColor} stroke="#344354" strokeWidth="3"/>}
    {shirtId && <path d="M50 89H130V144H50Z" fill="url(#avatar-shirt-pattern)" opacity=".6"/>}
    {tshirtId && <g stroke="#344354" strokeWidth="1.5" fill="#f5f2d9"><rect x="69" y="94" width="42" height="34" rx="2"/><path d="M80 114L89 100L100 115Z" fill="#39a4cc"/><circle cx="89" cy="111" r="4" fill="#e14b40"/></g>}
    <rect x="22" y="91" width="23" height="60" rx="2" fill={shirtId ? shirtColor : appearance.leftArmColor} stroke="#344354" strokeWidth="3"/>
    <rect x="135" y="91" width="23" height="60" rx="2" fill={shirtId ? shirtColor : appearance.rightArmColor} stroke="#344354" strokeWidth="3"/>
    <rect x="53" y="149" width="34" height="51" fill={pantsColor ?? appearance.leftLegColor} stroke="#344354" strokeWidth="3"/>
    <rect x="93" y="149" width="34" height="51" fill={pantsColor ?? appearance.rightLegColor} stroke="#344354" strokeWidth="3"/>
    {backIds.includes('back-mini-me') && <g transform="translate(119 103) scale(.32)" stroke="#344354" strokeWidth="6">
      {!headless && (headId === 'head-sphere' ? <circle cx="0" cy="-51" r="22" fill={appearance.headColor}/> : headId === 'head-rhombid' ? <polygon points="0,-79 23,-51 0,-25 -23,-51" fill={appearance.headColor}/> : headId === 'head-peabrain' ? <rect x="-11" y="-62" width="22" height="22" fill={appearance.headColor}/> : headId === 'head-big' ? <rect x="-27" y="-81" width="54" height="54" fill={appearance.headColor}/> : <rect x="-21" y="-75" width="42" height="42" rx={headId === 'head-pill' || appearance.femaleBody ? 11 : 0} fill={appearance.headColor}/>)}
      {headless ? null : <text x="0" y="-49" textAnchor="middle" dominantBaseline="middle" fill="#273848" stroke="none" fontSize="14" fontWeight="bold">{faceText[faceId ?? ''] ?? '☺'}</text>}
      {hairIds.length > 0 && <path d="M-23 -68Q-27 -94 0 -94Q26 -94 23 -68L13 -59L2 -72L-9 -59L-18 -68Z" fill={look?.accessoryColors?.[hairIds[0]!] ?? hairColors[hairIds[0]!] ?? '#463646'}/>}
      {hatIds.slice(0,1).map(id => <g key={id} fill={hatColor(id)}>{id === 'hat-cone' ? <path d="M-18 -76L0 -105L18 -76Z"/> : id === 'hat-cat-ears' || id === 'hat-jumperwho-cat-ears' ? <><path d="M-20 -72L-19 -97L-5 -78Z"/><path d="M5 -78L19 -97L20 -72Z"/></> : id === 'hat-apple' ? <circle cx="0" cy="-84" r="14"/> : id === 'hat-teapot' || id === 'hat-pot' ? <><path d="M-20 -76L-16 -96L16 -96L20 -76Z"/><path d="M18 -90Q31 -88 26 -78L20 -80Z"/></> : <path d="M-26 -77L-20 -95L0 -98L20 -95L26 -77Z"/>}</g>)}
      <rect x="-26" y="-30" width="52" height="42" fill={shirtColor}/><rect x="-26" y="-27" width="11" height="39" fill={shirtColor} strokeWidth="5"/><rect x="15" y="-27" width="11" height="39" fill={shirtColor} strokeWidth="5"/><rect x="-23" y="14" width="20" height="42" fill={pantsColor ?? appearance.leftLegColor} strokeWidth="5"/><rect x="4" y="14" width="20" height="42" fill={pantsColor ?? appearance.rightLegColor} strokeWidth="5"/>
    </g>}
  </svg>;
}
function AccountCatalogAvatar({ username, appearance, size = 'normal' }: { username: string | null | undefined; appearance?: PlayerAppearance; size?: string }) {
  const [avatarData, setAvatarData] = useState<{ iconId?: string; appearance?: PlayerAppearance; look?: AvatarLook }>({ iconId: 'icon-player-avatar' });
  useEffect(() => {
    if (!username) { setAvatarData({ iconId: 'icon-player-avatar' }); return; }
    const controller = new AbortController();
    void fetch(`/api/catalog/avatar/${encodeURIComponent(username)}`, { credentials: 'same-origin', signal: controller.signal })
      .then(response => response.ok ? response.json() as Promise<{iconId?: string; appearance?: PlayerAppearance; look?: AvatarLook}> : {iconId:'icon-player-avatar'})
      .then(data => setAvatarData({ iconId: typeof data.iconId === 'string' ? data.iconId : 'icon-player-avatar', appearance: data.appearance, look: data.look }))
      .catch(() => { if (!controller.signal.aborted) setAvatarData({ iconId: 'icon-player-avatar' }); });
    return () => controller.abort();
  }, [username]);
  const iconId = avatarData.iconId ?? 'icon-player-avatar';
  if (iconId === 'icon-player-avatar') return <Avatar appearance={avatarData.appearance ?? appearance} look={avatarData.look} size={size}/>;
  return <div className={`catalog-profile-icon art ${size} ${iconId}`}><ProfileIconArt iconId={iconId} className="catalog-profile-icon__art" /></div>;
}

function Header({ page, user, guestMode, currency = 0, onNavigate, onSignIn, onSignOut, onOpenProfile }: Pick<PortalPagesProps, 'page'|'user'|'guestMode'|'onNavigate'|'onSignIn'|'onSignOut'|'onOpenProfile'> & { currency?: number }) {
  const [query, setQuery] = useState('');
  const q = query.trim();
  const search = useSearchPlayers({ q: q || ' ' }, { query: { enabled: q.length > 1, queryKey: getSearchPlayersQueryKey({ q: q || ' ' }), retry: false } });
  const gameMatch = q.length > 0 && 'crossroads'.includes(q.toLowerCase());
  const rocketArenaMatch = q.length > 0 && 'rocket arena'.includes(q.toLowerCase());
  const sfothMatch = q.length > 0 && ('sword fight on the heights iv'.includes(q.toLowerCase()) || 'sfoth'.includes(q.toLowerCase()));
  return <header className="portal-header">
    <div className="portal-topbar"><div className="portal-topbar-inner">
      <button className="portal-brand" onClick={() => onNavigate('home')} aria-label="Home"><span className="brand-mark">L</span><span>LARPBLOX</span></button>
      <nav className="portal-main-nav" aria-label="Main navigation">
        <button className={page === 'home' ? 'active' : ''} onClick={() => onNavigate('home')}>Home</button>
        <button className={page === 'games' || page === 'game-detail' || page === 'rocket-arena-detail' || page === 'sfoth-detail' ? 'active' : ''} onClick={() => onNavigate('games')}>Games</button>
        <button className={page === 'forums' ? 'active' : ''} onClick={() => onNavigate('forums')}>Forums</button>
        <button className={page === 'catalog' ? 'active' : ''} onClick={() => onNavigate('catalog')}>Catalog</button>
        {(user || guestMode) && <button className={page === 'customization' ? 'active' : ''} onClick={() => onNavigate('customization')}>Character</button>}
      </nav>
      <div className="global-search"><label htmlFor="portal-search">Search players and games</label><input id="portal-search" type="search" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }}/>{q && <div className="search-results" role="listbox">
        {gameMatch && <button role="option" onClick={() => { onNavigate('game-detail'); setQuery(''); }}>Crossroads <small>Game</small></button>}
        {rocketArenaMatch && <button role="option" onClick={() => { onNavigate('rocket-arena-detail'); setQuery(''); }}>Rocket Arena <small>Game</small></button>}
        {sfothMatch && <button role="option" onClick={() => { onNavigate('sfoth-detail'); setQuery(''); }}>Sword Fight on the Heights IV <small>Game</small></button>}
        {search.isLoading && <span className="search-note">Searching…</span>}
        {search.isError && <span className="search-note error">Search could not be loaded.</span>}
        {(search.data ?? []).map(player => <button role="option" key={player.username} onClick={() => { onOpenProfile(player.username); setQuery(''); }}><span className="search-avatar"><AccountCatalogAvatar username={player.username} size="icon"/></span><span>{player.displayName}<small>@{player.username}</small></span></button>)}
        {!gameMatch && !rocketArenaMatch && !sfothMatch && !search.isLoading && search.data?.length === 0 && <span className="search-note">No matching players or games.</span>}
      </div>}</div>
      <div className="portal-account">{user ? <><span className="topbar-currency" title="Your Larpbux balance">L$ {Math.max(0, currency).toLocaleString()}</span><button className="account-user" onClick={() => user.username && onOpenProfile(user.username)}>{user.username || user.firstName || 'Player'}</button><button className="portal-account-action" onClick={onSignOut}>Log out</button></> : <button className="portal-account-action" onClick={onSignIn}>Log in</button>}</div>
    </div></div>
    <div className="portal-subbar"><div className="portal-subbar-inner"><span>{user ? 'PLAYER' : 'GUEST'}</span><span className="subbar-divider"/><span>{user ? 'Your account' : 'Playing as a guest'}</span>{user && <div className="subbar-links"><button onClick={() => onNavigate('profile')}>Profile</button><button onClick={() => onNavigate('settings')}>Account settings</button></div>}{!user && <button className="subbar-login" onClick={onSignIn}>Connect account</button>}</div></div>
  </header>;
}
function GameTile({ onOpen }: { onOpen: () => void }) {
  return <button className="game-tile" onClick={onOpen} aria-label="View Crossroads game details">
    <img src={publicAssetUrl('/game/crossroads-thumbnail.png')} alt="Crossroads, the classic block-built arena"/>
    <div className="game-tile-copy"><strong>Crossroads</strong><span>A timeless meeting place for builders and adventurers.</span><b>View game <i>›</i></b></div>
  </button>;
}
function RocketArenaTile({ onOpen }: { onOpen: () => void }) {
  return <button className="game-tile rocket-arena-game-tile" onClick={onOpen} aria-label="View Rocket Arena game details">
    <img src={publicAssetUrl('/game/Rocket-Arena-Thumbnail.png')} alt="Rocket Arena, a block-built rocket battle arena" />
    <div className="game-tile-copy"><strong>Rocket Arena</strong><span>A rocket-fueled arena with jet boots, a five-rocket Multi-Launcher, smarter bots, and destructible cover that breaks into debris and regenerates.</span><b>View game <i>›</i></b></div>
  </button>;
}

function SfothTile({ onOpen }: { onOpen: () => void }) {
  return <button className="game-tile sfoth-game-tile" onClick={onOpen} aria-label="View Sword Fight on the Heights IV game details">
    <img src={publicAssetUrl('/game/sfoth-thumbnail.png')} alt="Sword Fight on the Heights IV, a fiery tower of sword-fighting platforms" />
    <div className="game-tile-copy"><strong>Sword Fight on the Heights IV</strong><span>Get to the point. Climb a sky-high tower of launch pads, gates and vanishing floors, and find a legendary sword to win the fight.</span><b>View game <i>›</i></b></div>
  </button>;
}

function SfothDetail(props: Pick<PortalPagesProps, 'user' | 'profile' | 'onStartGame' | 'gameTab' | 'onGameTab'> & { onOpenBadge?: OpenBadgeHandler }) {
  return <GameDetail {...props} gameId="sfoth" />;
}

function RocketArenaDetail(props: Pick<PortalPagesProps, 'user' | 'profile' | 'onStartGame' | 'gameTab' | 'onGameTab'> & { onOpenBadge?: OpenBadgeHandler }) {
  // Both games use the exact same page layout, tabs, badge cards, store and server manager.
  return <GameDetail {...props} gameId="rocket-arena" />;
}

async function readPortalApiJson<T>(response: Response, fallback: string): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;
  if (!response.ok) {
    const message = payload && typeof payload.error === 'string'
      ? payload.error
      : `${fallback} (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (payload === null) {
    throw new Error(`${fallback} The server returned an empty or non-JSON response (HTTP ${response.status}).`);
  }
  return payload as T;
}

const PATCH_NOTE_HISTORY = [
  {
    version: '1.8',
    label: 'Update 1.8',
    subtitle: '#NO LIMIT TO THE LARP',
    title: 'Update 1.8: #NO LIMIT TO THE LARP (Patch 1)',
    summary: 'Update 1.8 begins with Sword Fight on the Heights IV, ported 1 to 1 from the original place: the whole map, all 12 weapons, 20 badges, bots that really climb the tower, and three new items to unlock.',
    sections: [
      { heading: 'New game: Sword Fight on the Heights IV', items: ['The whole SFOTH map has been ported from the original place, with its own game page, icon, thumbnail, public servers and private servers.', 'SFOTH has its own orange-to-yellow sky and fog. You spawn with the plain Sword and have to find everything else around the map.', 'Weapon stands respawn together every 45 seconds, like the original.'] },
      { heading: 'SFOTH weapons', items: ['Ghostwalker: gets stronger and more see-through with every knockout and makes you float.', 'Venomshank: a long poisoned blade whose venom keeps hurting after the hit.', 'Windforce: blows opponents away on every hit.', 'Firebrand: a blazing sword, and its heat makes you immune to the Ice Dagger.', 'Illumina: reveals invisible players nearby, and its lunge is a flying leap.', 'Darkheart: heals you as you hurt others and shatters whoever it finishes.', 'Ice Dagger: after 3 seconds equipped, one hit freezes a target solid and then finishes them.', 'ShadowSphere (6 s invisibility), ShieldSphere (8 s ForceField), MedKit (full heal, one use) and Touchstone (teleport to the SafePlate).', 'Every weapon has its own model, polygon-art icon and gimmick, and all of them are in the private server admin panel.'] },
      { heading: 'SFOTH map mechanics', items: ['Launch pads, teleport gates, the moving elevator, the Vortex and the sky teleporter all work like the original, and Truss pillars can be climbed.', 'Phantom death plates fade away and drop you, and every player sees them vanish at the same time. The plate trigger button now fires for the whole room.',
 'Wobbly platforms sink and bob under your feet.', 'Spinning blade bars (20 damage) sweep the tower like windmills, and heal pads restore your health.', 'The hub with the four teleport gates is a safe zone: nobody can be hurt there and bots will not attack you there.', 'Both Battle Armor stands can be claimed.'] },
      { heading: 'SFOTH bots', items: ['SFOTH bots have their own route-finding. They walk, jump, drop, climb Truss pillars and ramps, ride the elevator, and use teleport gates, launch pads and the Vortex to move around the whole tower.', 'Bots only use SFOTH weapons, and have to find them on the map like players do. Bots also use the ShadowSphere, ShieldSphere, MedKit and Touchstone.', 'Shedletsky is a 6-star bot in SFOTH and nowhere else.'] },
      { heading: 'Larpbux in SFOTH', items: ['2 Larpbux for every knockout, and 5 more for knocking out a 5-star bot.', '5 Larpbux for claiming Battle Armor or picking up the ShieldSphere.', '3 Larpbux for picking up a legendary sword, once per life.', '10 Larpbux for each new SFOTH badge.'] },
      { heading: '20 badges and 3 unlockable items', items: ['SFOTH has 20 badges with polygon-art medals instead of emoji.', 'Reach 100 knockouts to unlock the Sword Wings back accessory.', 'Defeat the 6-star Shedletsky bot to unlock the SFOTH Top Hat.', 'Earn every SFOTH badge to unlock the Illumina Hair.', 'Badges now have their own pages: click a badge on a game page to see its artwork, rarity, rewards and the other badges from that game.'] },
      { heading: 'Fixes', items: ['Tools given to a player from the admin panel now show up in their toolbar and stay there (this affected every game).', 'Invisible parts that are still solid now collide in SFOTH, like the hidden bridge on the east side.', 'Crossroads-only badges and rewards no longer trigger in other games.', 'Healing, the safe hub and all weapon effects are decided by the server, so they cannot be faked.',
 'Heals (MedKit, heal pads, Darkheart) now actually show up on your health bar.',
 'ShadowSphere and Ghostwalker transparency now stay applied, and frozen or poisoned players are tinted.',
 'Ice Dagger freezes now always finish the job, and Windforce knock-back works on bots.',
 'SFOTH badge pop-ups now show the correct badge name, description and medal.',
 'Bots no longer hang in mid-air on launch pads, and they no longer strip every weapon stand bare. Taken stands show a faint hologram of what will respawn.',
 'Weapon models on the stands now sit on the stands instead of sinking to ground level.',
 'The long ramps are real conveyor belts now (80 studs per second, lanes alternate up and down), and the steep 44 degree ramp finally has collision.',
 'Poison no longer stacks and its ticks ignore ForceFields, like the original. Sword lunges are the original short hop instead of a forward dash.',
 'Bot fights work: damage and Darkheart healing between bots were being overwritten every tick.'] },
      { heading: 'Pause menu, invites and admin panel', items: ['The pause menu has been rebuilt like the Roblox one: People, Settings, Controls and Help tabs, and Leave (L), Respawn (R) and Resume (Esc) buttons.', 'The People tab shows everyone in the server with a picture of their in-game character.', 'The menu no longer freezes you: the game keeps running behind it and you can keep moving.', 'Invite Friends lists your friends; on a private server you can invite them right from the menu. Friends can now Join you directly: the Join button on your friends bar takes them to your exact server.', 'The private server admin panel can now give every tool from every game to anyone (including bots), and tools given this way show up in the toolbar and can be equipped.'] },
      { heading: 'New look', items: ['The home, game and profile pages have been restyled in the 2012 ROBLOX look: blue header bar, grey title bars on panels, green Play buttons, tabbed game pages.', 'All SFOTH weapon models were rebuilt with bevelled blades, glowing details and their own animations.'] },
      { heading: 'Patch 1: themes', items: ['The 2012 ROBLOX look from the Light theme now applies to the Dark and Halloween themes too (same layout, bars, panels and buttons, each in its own colours).', 'New Christmas theme: white pages, red bars and buttons, green trim and a candy-cane edge, plus string lights, falling snow and a Christmas tree. It is free through January 1, 2027.', 'The Halloween theme is no longer free, but you can buy it (or Christmas, once its free time is over) for 300 L$ in Settings, Appearance, and keep it forever.'] },
      { heading: 'Patch 1: Crossroads and Rocket Arena bots', items: ['Crossroads and Rocket Arena now each have their own route graph built from their own map, like SFOTH. Bots plan long routes across the whole map instead of giving up on anything far away or on another level.', 'Bots walk, step-jump, drop off ledges and climb ladders along those routes, and idle bots roam to places they can really reach.', 'Rocket Arena bots stay away from the lava and like high ground. Crossroads bots only go for the Battle Armor when they can actually walk there.', 'Stuck bots now recover by heading for a spot the route graph knows is walkable.'] },
      { heading: 'Patch 1: badges', items: ['Every Crossroads and Rocket Arena badge now has its own custom polygon icon instead of an emoji, in the same style as the SFOTH badges: Crossroads on shields, Rocket Arena on octagons. They show on game pages, badge pages, the badge pop-up and the in-game unlock notice.', 'Player profiles now list the badges earned in all three games, including the Sword Fight on the Heights IV badges, which were missing before.', 'The Rocket Arena badge list on profiles now matches the game, so Ticking Away and Unstoppable show up too.'] },
      { heading: 'Patch 1: the Sword', items: ['The Sword in Crossroads and Rocket Arena now works exactly like the one in SFOTH: 10 damage slash, 20 damage lunge, 5.5 stud reach, and the lunge is a short hop instead of a forward dash. Bots use it the same way.'] },
      { heading: 'Known issues', items: ['The heal pad glow is shown per player.', 'The Illumina reveal sparkles and the Windforce push only show for players on this version of the client.'] },
    ],
  },
  {
    version: '1.7',
    label: 'Update 1.7',
    subtitle: 'GRAND REWORKING!',
    title: 'Patch 1.7: GRAND REWORKING! (Patches 1 and 2)',
    summary: 'Update 1.7 adds social features, smarter star-rated bots, performance work, a Rocket Arena overhaul and the biggest catalog update yet.',
    sections: [
      { heading: 'Catalog: references & new items (part 2b)', items: ['Rebuilt hats and hair from reference images: Camp Larpblox (boonie with chin cord), Dice Hat (a die-shaped top hat), Chessboard, Clockwork Shades (now real sunglasses), Floppy Hat (green bow tied at the neck, joined to the hat by ribbon straps), Pot Hat (a tin pot with a pan handle), Nurse Hat, Hunter Snow Cap, Princess Hat, Shrine Maiden Bow, plus reworked Ice Prince, Shrine Maiden, Ruru-Chan, Mint Ice Cream, Hatsune Miku, America’s Sweetheart and Shaggy hair.', 'The old Dominus-style helm is now Gilded Wingcrest (145 L$). The new Dominus Empyreus (2875 L$) is modelled on the real thing: a white hood, silver ear discs and a fan of feathers.', 'New hats: Burger Bob, The Riddling Skull, Wintertime L&L&L, Installation Wizard, Pizza Worker Hat, Imperial Shako, LBX Skater, Void Star, Pirate Hat, Punk Kid and Ninja Headband.', 'New hair: Larpblox Girl Bun (free), Ice Princess Ceremonial Hair, Animazing Hair, Mad Scientist Hair, Bacon Hair (free), Powdered Wig, Bacon n’ Eggs Hair, Larpo The Clown, Black and Red Hair and Auburn Scene Hair.', 'New faces: April Fools!, Silence, Ghostface, RAWR!, Oh Deer, :p, -_- and Mysterious. All faces were redrawn to match the references: :D and XD use the outlined D, Epic Face has the big eyes and open mouth, the Fumo face is built from ᗜˬᗜ, :c now opens downward, and NetHack Addict is plain black.', '37 new clothing items: 22 shirts and 9 pants (10 L$, the two Final; Destination items 16 L$) and 6 T-shirts (5 L$, Bloxxer free). T-shirts are drawn on the front of your torso above your shirt.', 'Big Head and Peabrain now use the rounded head instead of a cube. The burger-car waist item has its proper name again.'] },
      { heading: 'Deaths, emotes & bots (part 2b)', items: ['Ragdoll is now a real ragdoll: your body topples, bounces once on the floor and your limbs swing loose and settle. Emotes now ease into their pose instead of snapping, and Sit lowers you onto the ground.', 'Fixed bots sinking through floors. Tall solid blocks such as the Rocket Arena towers were not counted as floors, so bots had nothing to stand on. Bots that somehow end up inside geometry are now lifted back onto the surface.', 'Worn shirts and pants now use cut-out transparency instead of blended transparency, which is cheaper to draw.'] },
      { heading: 'Catalog overhaul', items: ['Every hat and hair style has been rebuilt with new 3D models. Hair no longer covers the face, and hats now have proper shapes, bands, trims and details.', 'New accessory slots: Front (worn on the torso), Waist and Shoulder, plus Animation Packs. Equip up to 2 Front, 2 Back, 2 Waist and 2 Shoulder items.', 'New hats: Dice Hat, Camp Larpblox, Dominus Empyreus, Domino Crown, Pumpkin Hat, Police Hat, Sir Larpsalot and the free Larpblox Visor.', 'New hair: Shaggy, Mullet, Mint Ice Cream Hair, Goku Hair, Brown Scene Hair, Black Manga Hero Hair, America’s Sweetheart, Father Time and Ice Prince Ceremonial Horns.', 'New Front items: Lapel Rose, Larpblox Pin (free), Golden Pocket Watch, Golden Larpbux Bill, Hologram Screens, Pocket, Japanese School Bag and Sword Prop. New Back items: Guitar, Swordpack, Adventure Backpack and Wind-up Key.', 'New Waist items: Shrine Maiden Skirt, Belt, Studded Belts, Princess Skirt, Bunny Tail, Cat Tail, Duck Pool Float, Devil Tail, Lunar Rabbit Skirt, Patty Wagon and the Giant Gold Bar Chain. New Shoulder item: Sir Meowsalot. New head: Pyramid.', 'All faces were redrawn to look like the emoticons they are named after (including XD, Epic Face and the Fumo face), and six new faces were added: 0_o, :3, $.$, Friendly Pirate, NetHack Addict and Hut Hut Hike!. The >.< face is now 70 L$.', 'Profile icons now show real artwork instead of symbols, so each tool icon matches its tool. New 100 L$ icons: Rocket Boots, Multi-Launcher and Blue Screen of Death.', 'First animation pack: #SORETRO (250 L$) with the stiff classic walk, jump and fall. Ragdoll and Ascension death animations were improved.'] },
      { heading: 'Rocket Arena', items: ['Only the RED lava patches on the arena floor kill you now. The brown floor between them, and every tower and pillar, is safe. The lava glows so it is easy to spot.', 'Rocket Arena bots can now walk the safe floor, avoid the lava, and use their star level properly.'] },
      { heading: 'Bot star levels', items: ['Bot skill now scales with star level. 1-star bots are slow to react, miss a lot and never dodge. 5-star bots lead their shots, dodge incoming fire and react quickly. The secret 6-star bot aims perfectly and reacts almost instantly.', 'Bots can now wear the new catalog items.'] },
      { heading: 'Friends, following & blocking', items: ['Friends now get a person icon next to their name in games, on profiles, in the feed and on your friends bar. Best friends get a two-person icon.', 'New best friend requests: open a friend’s profile (or click them in a game) and choose Make best friend. They get a pop-up asking whether to accept the next time they sign in.', 'You can now Follow a player. Players you follow appear in a Following strip on the home page with a Join button when they are in a game.', 'You can now Block a player from their profile or the in-game player menu. Blocking ends the friendship, hides their chat in games and stops friend requests. Manage everything under Settings → Friends & blocking.'] },
      { heading: 'Interface', items: ['The Health bar now sits above the toolbar.', 'Home page: Patch Notes can be hidden (they return with the next update), and the feed has Everyone / Friends / Following filters, avatars, relative times and a refresh button.', 'Chat can now be scrolled back: new messages no longer yank it to the bottom while you are reading, there is a Jump to latest button, and PageUp / PageDown scroll the log while typing.', 'Portal polish for Badges, Games, Forums, Messages and Settings: consistent hover and focus styling, tidier spacing and a clearer messages header.'] },
      { heading: 'Bots', items: ['Bots now choose targets by distance, how hurt the target is and whether other bots are already chasing it, so they stop dog-piling one player.', 'Bots remember who hurt them and go after them for revenge.', 'Ranged bots hold a preferred distance, back off when crowded and circle-strafe while shooting. Swordsmen close in on an arc. Badly hurt bots now retreat instead of trading blows.', 'Bots in Crossroads pick tools for the fight: sword up close, guns in the middle, rockets at long range.', 'Lots of new bot dialogue, including lines for low health, revenge, falling into lava or the void, and planting a Time Bomb. Rocket Arena bots now talk about Rocket Arena instead of Crossroads landmarks.'] },
      { heading: 'Rocket Arena badges', items: ['Rocket Arena now has 12 badges. New: Ticking Away (knockout with the Time Bomb) and Unstoppable (three knockouts in a row).', 'Fixed Jet Pilot and Skyfall, which could be earned just by standing on top of the tallest tower. They now need real altitude from flying.', 'Renamed Five Alarm to Cluster Bomber and clarified several descriptions. The game server and the portal now share one badge list, so names and rules can no longer drift apart.'] },
      { heading: 'Performance', items: ['Avatar part lookups are cached, and the per-frame work that grew with the number of players was removed. This matters more now that tools are more detailed.', 'New Auto Quality (Settings menu): the game lowers its own graphics when frames run long and restores them when there is headroom. Your slider is the maximum.'] },
      { heading: 'Bug fixes', items: ['Fixed Rocket Arena presence: heartbeats from Rocket Arena were being rejected, so friends could not see you were playing.', 'Fixed the home page hard-coding the previous update’s name in the patch notes card.'] },
    ],
  },
  {
    version: '1.6',
    label: 'Update 1.6',
    subtitle: 'SUPER SIZED CATALOG GAME',
    title: 'Patch 1.6: SUPER SIZED CATALOG GAME',
    summary: 'The complete SUPER SIZED CATALOG GAME update combines the earlier Catalog, avatar, community, badges, server, Crossroads, and Rocket Arena improvements into one release note.',
    sections: [
      { heading: 'Inventory & toolbar', items: ['Tools now work like Roblox gear: the toolbar has one slot for every tool you carry, so gaining a tool adds a slot and losing one removes it. There are no empty slots, and the toolbar holds up to 10 tools (keys 1–9 and 0).', 'Press ` (backtick) or click the arrow above the toolbar to open your Backpack. Click a tool to move it between the backpack and toolbar, drag tools to rearrange them, or use the search box to find one.', 'Games and private-server scripts can hand out or take tools with the new larpblox:tool event, and the admin Weapon Giver now adds the tool to your toolbar (plus a new Take tool button).'] },
      { heading: 'Weapons & icons', items: ['Rebuilt the Sword, Slingshot, Time Bomb, Trowel, Paintball Gun, Rocket Launcher, Multi-Launcher and Rocket Boots models with far more detail: tapered blades and jewelled pommels, carved slingshot forks with a loaded pouch, a riveted bomb with a live clock face and burning fuse, a pointed mason trowel, a see-through hopper full of paint, and armoured boots with thruster nozzles. The Superball is unchanged.', 'Every tool icon was redrawn to match its model, so the Slingshot, Time Bomb, Paintball Gun and the rest are easy to tell apart at a glance.', 'Rocket Arena now shows its own icons. Previously its toolbar reused the first Crossroads icons (the Sword showed up for the Trowel).'] },
      { heading: '2012-style interface & loading screen', items: ['Reworked the in-game interface toward the late-2012 look: translucent toolbar buttons with a white border on the equipped tool, a backpack arrow above the toolbar, black-outlined chat text, a Health label and bar in the upper right above the player list, and a flat charcoal game menu with Resume Game, Settings, Reset Character and Leave Game.', 'Added a 2017-style loading screen: a flat grey background with a blue spinner, and the place name in the lower-left corner.'] },
      { heading: 'Bots', items: ['Bots no longer teleport. The snap-to-open-floor recovery was removed and replaced with real movement.', 'Bots now walk off ledges and drop to lower floors (landing is detected even from long, fast falls), so they leave their spawn instead of waiting there. Bots that are still wedged after roughly 13 seconds take a normal reset through the death and respawn flow.', 'Bots jump onto tall steps and pillars instead of being unable to climb them, and small lips are stepped over smoothly rather than snapped onto.'] },
      { heading: 'Rocket Arena fixes', items: ['Added the Time Bomb to Rocket Arena, for players and bots.', 'Rocket Arena achievement notices now read Rocket Arena badges with their own names, descriptions and icons instead of the generic Crossroads text. The menu, currency tooltip and pointer-lock notice also name Rocket Arena.', 'The lava floor is now deadly for players and bots; it was purely decorative before. Bots never choose lava as a landing spot.', 'Private Rocket Arena servers are now recognised as Rocket Arena. They were being treated as Crossroads, which gave bots the wrong map and the wrong tool rules.', 'The Crossroads spinning-beam hazard no longer damages bots in Rocket Arena.'] },
      { heading: 'Profile Media', items: ['Fixed the Profile Media upload error (“The file could not be uploaded to profile storage.”). Banners, backgrounds and death sounds are now stored in the project database instead of a separate object-storage bucket, so uploads no longer depend on bucket setup.'] },
      { heading: 'Classic clothing & avatar', items: ['Corrected the anatomical left/right arm and leg placement so classic shirt and pants atlas panels line up with their intended limbs.', 'Replaced the default cube-like head with a rounded 1×1×1 cylindrical head. The original square head is available as a 40 L$ Catalog item.', 'Classic clothing atlases now use an item-wearing 3D dummy thumbnail, and hovering previews the player’s own avatar wearing the selected item. Home and profile 2D avatars now include the equipped face, clothing, head, hair, and accessories.'] },
      { heading: 'Catalog departments & new inventory', items: ['Organized items into Body, Clothing, Accessories, Animations, and Profile, with subcategories for Heads, Faces, Shirts, Pants, T-Shirts, Head (Hats), Hair, Front, Back, Waist, Shoulder, Death, Emotes, Packs, and Icons. Empty categories remain visible for future inventory additions.', 'Restored Pill Head as the free, default rounded 1×1×1 head. Added Sphere, Headless, Big, Peabrain, and Rhombid heads; Nurse Hat, Cat Ears, Apple, Hunter Snow Cap, Chessboard, Winter Cap, Propeller Hat, and Teapot; Angel Wings, Flandre Wings, Double-Barreled Shotgun, Royal Cape, Skateboard, Big Grey Block, and Mini-Me back accessories; and six additional death-animation options.', 'Adjusted the Fedora, Herobrine head, Pot Hat, and Shrine Maiden Bow models. Bot outfit generation now draws from an expanded selection of catalog items. Mini-Me copies the wearer’s actual character model and equipped cosmetics instead of a generic block figure.'] },
      { heading: 'Rocket Arena — new game', items: ['Added Rocket Arena as a separate browser game with its own original multi-level map, public room IDs, spawn points, game statistics, visitor tracking, and ten independent badges. Small arena bricks now break into physical-looking debris and regenerate after a short delay. This is a mechanics-focused Larpblox adaptation, not a byte-for-byte copy of the original Roblox place.', 'Rocket Arena uses its own four-tool loadout: Classic Trowel, Rocket Launcher, Rocket Boots with fuel/recharge HUD, and Multi-Launcher. The Multi-Launcher fires five rockets for 24 damage each with a 12-second reload. Bots use all four tools, change weapons based on distance/elevation, and navigate a much larger portion of the arena.', 'Rocket Arena now uses the same About, Store, and Servers page layout as Crossroads, supports invite-only private servers, and uses Action / Brickbattle metadata.'] },
      { heading: 'Crossroads', items: ['Remote players and the local player both display equipped purchasable death animations, then return to their normal pose on respawn.', 'Bot movement recovery more aggressively abandons blocked paths and chooses a fresh exploration destination when it gets stuck.', 'A small rounded health bar appears under a player or bot name only after damage, with its color changing as health drops.', 'Fixed the Lost Temple hazard selector to animate the original red spinner in the map, without creating an extra spinner or rotating the nearby bridge. Public matchmaking opens new rooms when existing public rooms fill.'] },
      { heading: 'Forums, badges & game details', items: ['Forum posts and replies show profile pictures and can be edited or deleted by their owners; forum search remains available.', 'Badges use persistent bottom-right unlock notices, horizontally scrollable inventory strips, clickable badge detail pages, favorite/remove actions, and game-page rarity/award totals. Crossroads and Rocket Arena awards both appear in each player\'s profile badge strip. Historical “won yesterday” counts begin accumulating after the badge-award migration.', 'Crossroads About details include Active, Favorites, Visits, creation/update dates, server size, genre, and subgenre. Players can favorite Crossroads and show a Favorite Games strip on their profiles.', 'Private/public servers are listed separately, player name colors are customizable, and public profiles no longer display private Larpbux balances.', 'Private server admin options include additional commands, Weapon Giver for Crossroads/Rocket Arena tools, selected-player transparency slider, Set Health, a 0.01× tool-cooldown floor, working C-to-descend noclip, and disabled currency gains after an admin command is used in that private room; existing commands remain available.'] },
    ],
  },
  {
    version: '1.5',
    label: 'Update 1.5',
    subtitle: 'TheBestForOptimization',
    title: 'Patch 1.5: TheBestForOptimization',
    summary: 'A compatibility-first performance pass prepares Larpblox for more games while keeping Crossroads behavior intact.',
    sections: [
      { heading: 'Performance & platform', items: ['Crossroads loads as a separate code chunk, so the portal does not need to download the Three.js game engine until Play is pressed.', 'The renderer reuses hot-loop vectors and matrices, and lightweight map trim no longer creates thousands of unnecessary shadow casters.', 'The game renderer now has ten discrete quality levels with progressively scaled pixel ratio and shadow quality.'] },
      { heading: 'Visuals & controls', items: ['Updated browser-friendly lighting uses a sky/ground hemisphere fill, warm key light, cool fill light, tone mapping, and quality-aware shadows.', 'Added Default and Follow camera modes. Shift-lock retains its normal shoulder camera behavior.'] },
      { heading: 'Portal', items: ['Added a small, scrollable patch-note archive with version tabs.', 'The home page now shows accepted friends with their online/offline status and whether they are playing Crossroads.'] },
    ],
  },
  {
    version: '1.3',
    label: 'Update 1.3',
    subtitle: 'GOOBYDINGUS · Patch 3',
    title: 'Patch 1.3: Man vs. Machine + Catalog',
    summary: 'The archived Update 1.3 notes, based on the release notes currently present in the project.',
    sections: [
      { heading: 'Catalog & character', items: ['Searchable Catalog for faces, shirts, pants, hats, hair, emotes, and profile icons.', 'Saved outfits and inventory, Larpbux purchases, item equipping, and accessory color customization.', 'Classic-style polygon assets and an in-game avatar appearance shared between the portal and Crossroads.'] },
      { heading: 'Crossroads gameplay', items: ['Bot navigation, difficulty levels, bot combat and dialogue improvements.', 'Kill feed with causes, spawn protection, health regeneration, and more multiplayer state replication.', 'Map-damage replication and temporary room-state cleanup when the final human leaves.'] },
      { heading: 'Servers & community', items: ['Private-server owner controls, moderator permissions, player leaderboard updates, Forums, friends, and messaging.'] },
    ],
  },
] as const;

type FriendPresenceItem = {
  username: string;
  displayName: string;
  profileImageUrl: string | null;
  online: boolean;
  game: 'Crossroads' | null;
};

function FriendsStatusBar({ user, onOpenProfile, onSignIn, onStartGame }: Pick<PortalPagesProps, 'user' | 'onOpenProfile' | 'onSignIn' | 'onStartGame'>) {
  const social = useSocial(!!user);
  const [friends, setFriends] = useState<FriendPresenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!user) {
      setFriends([]);
      setLoading(false);
      setError('');
      return () => { active = false; };
    }
    const refresh = async () => {
      try {
        const response = await fetch('/api/friends/presence', { credentials: 'same-origin' });
        const data = await readPortalApiJson<{ friends?: FriendPresenceItem[]; error?: string }>(response, 'Friends could not be loaded.');
        if (!Array.isArray(data.friends)) throw new Error(data.error || 'The server returned an invalid friends list.');
        if (active) { setFriends(data.friends); setError(''); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Friends could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 25_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; window.clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); };
  }, [user?.id]);

  return <section className="friends-status-bar" aria-labelledby="friends-status-heading">
    <div className="friends-status-bar__heading"><div><span className="eyebrow">YOUR PEOPLE</span><h2 id="friends-status-heading">Friends</h2></div><span className="friends-status-bar__count">{user ? `${friends.length} friend${friends.length === 1 ? '' : 's'}` : 'Sign in to connect'}</span></div>
    {!user ? <div className="friends-status-bar__empty"><span>Sign in to see which friends are online or playing Crossroads.</span><button type="button" onClick={onSignIn}>Log in</button></div>
      : loading ? <p className="friends-status-bar__message">Checking your friends…</p>
      : error ? <p className="friends-status-bar__message is-error">{error}</p>
      : friends.length === 0 ? <p className="friends-status-bar__message">No accepted friends yet. Add some friends and their status will appear here.</p>
      : <div className="friends-status-bar__list">{friends.map(friend => <button type="button" className="friends-status-card" key={friend.username} onClick={() => onOpenProfile(friend.username)} aria-label={`Open ${friend.displayName}'s profile, ${friend.online ? friend.game ? `playing ${friend.game}` : 'online' : 'offline'}`}>
        <span className="friends-status-card__avatar"><AccountCatalogAvatar username={friend.username} size="icon"/></span>
        <span className="friends-status-card__identity"><strong>{social.lookups.bestFriends.has(friend.username.toLowerCase()) ? <RelationshipIcon kind="best-friend" /> : <RelationshipIcon kind="friend" />}{friend.displayName}</strong><small>@{friend.username}</small></span>
        <span className={`friends-status-card__presence${friend.online ? ' is-online' : ''}`}><i aria-hidden="true"/>{friend.online ? friend.game ? `Playing ${friend.game}` : 'Online' : 'Offline'}</span>
      </button>)}</div>}
    {user && social.overview.following.length > 0 && <div className="following-strip" aria-label="Players you follow">
      <h3>Following</h3>
      <div className="following-strip__list">{social.overview.following.map(person => <div className="following-chip" key={person.username}>
        <button type="button" className="following-chip__name" onClick={() => onOpenProfile(person.username)}>{person.displayName}<small>@{person.username}</small></button>
        <span className={`friends-status-card__presence${person.online ? ' is-online' : ''}`}><i aria-hidden="true"/>{person.online ? person.game ? `Playing ${person.game}` : 'Online' : 'Offline'}</span>
        {person.online && person.game && <button type="button" className="following-chip__join" onClick={() => onStartGame((person as typeof person & { serverCode?: string | null }).serverCode ?? undefined, person.game === 'Rocket Arena' ? 'rocket-arena' : person.game === 'Sword Fight on the Heights IV' ? 'sfoth' : 'crossroads')}>Join {person.game}</button>}
      </div>)}</div>
    </div>}
  </section>;
}

function RecentlyPlayedGames({ user, onNavigate }: { user: AuthUser | null; onNavigate: (page: PortalPage) => void }) {
  type RecentEntry = { gameId: PortalGameId; playedAt: number };
  const storageKey = `larpblox:recently-played:v2:${user?.id ?? 'guest'}`;
  const [entries, setEntries] = useState<RecentEntry[]>([]);
  useEffect(() => {
    let active = true;
    const readEntries = () => {
      try {
        const raw = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]') as unknown;
        if (!Array.isArray(raw)) { if (active) setEntries([]); return; }
        const known = new Set<PortalGameId>(['crossroads', 'rocket-arena', 'sfoth']);
        const clean = raw.filter((entry): entry is RecentEntry => !!entry && typeof entry === 'object' && known.has((entry as RecentEntry).gameId) && typeof (entry as RecentEntry).playedAt === 'number')
          .sort((a, b) => b.playedAt - a.playedAt).slice(0, 8);
        if (active) setEntries(clean);
      } catch { if (active) setEntries([]); }
    };
    const onCustom = () => readEntries();
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key === storageKey) readEntries(); };
    readEntries();
    window.addEventListener('larpblox:recent-played', onCustom);
    window.addEventListener('storage', onStorage);
    const interval = window.setInterval(readEntries, 5_000);
    return () => { active = false; window.clearInterval(interval); window.removeEventListener('larpblox:recent-played', onCustom); window.removeEventListener('storage', onStorage); };
  }, [storageKey]);
  const games: Record<PortalGameId, { name: string; label: string; image: string; route: PortalPage; description: string }> = {
    crossroads: { name: 'Crossroads', label: 'CLASSIC PLACE', image: publicAssetUrl('/game/crossroads-thumbnail.png'), route: 'game-detail', description: 'The classic brickbattle arena.' },
    'rocket-arena': { name: 'Rocket Arena', label: 'ROCKET BATTLE', image: publicAssetUrl('/game/Rocket-Arena-Thumbnail.png'), route: 'rocket-arena-detail', description: 'Rocket launchers, fuel-powered boots, and destructible cover.' },
    sfoth: { name: 'Sword Fight on the Heights IV', label: 'SWORD FIGHT', image: publicAssetUrl('/game/sfoth-thumbnail.png'), route: 'sfoth-detail', description: 'Fight to the top of the tower and get to the point.' },
  };
  return <section className="recently-played-strip" aria-labelledby="recently-played-heading">
    <div className="recently-played-heading"><div><span className="eyebrow">JUMP BACK IN</span><h2 id="recently-played-heading">Recently Played Games</h2></div><button type="button" onClick={() => onNavigate('games')}>All games ›</button></div>
    {entries.length ? <div className="recently-played-scroll" role="list">{entries.map(entry => { const game = games[entry.gameId]; return <button type="button" role="listitem" className="recently-played-card" key={entry.gameId} onClick={() => onNavigate(game.route)} aria-label={`Open ${game.name}, last played ${new Date(entry.playedAt).toLocaleString()}`}><img src={game.image} alt="" loading="lazy"/><span className="recently-played-card__copy"><strong>{game.name}</strong><span>{game.description}</span><b>Play again ›</b><time dateTime={new Date(entry.playedAt).toISOString()}>Played {new Date(entry.playedAt).toLocaleDateString()}</time></span></button>; })}</div>
      : <p className="recently-played-empty">Games you play will appear here, newest first.</p>}
  </section>;
}

function relativeTime(iso: string): string {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  if (seconds < 86400 * 7) return `${Math.round(seconds / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

function Home({ ...p }: PortalPagesProps) {
  const social = useSocial(!!p.user);
  const latestPatch = PATCH_NOTE_HISTORY[0];
  const [feedFilter, setFeedFilter] = useState<'everyone' | 'friends' | 'following'>('everyone');
  const [patchHidden, setPatchHidden] = useState(() => { try { return window.localStorage.getItem('larpblox:patch-notes-hidden') === PATCH_NOTE_HISTORY[0].version; } catch { return false; } });
  const setPatchNotesHidden = (hidden: boolean) => {
    setPatchHidden(hidden);
    try { if (hidden) window.localStorage.setItem('larpblox:patch-notes-hidden', PATCH_NOTE_HISTORY[0].version); else window.localStorage.removeItem('larpblox:patch-notes-hidden'); } catch { /* storage may be blocked */ }
  };
  const name = p.profile?.displayName || p.user?.username || p.user?.firstName || 'Guest';
  const [statusDraft, setStatusDraft] = useState('');
  const [statusPosts, setStatusPosts] = useState<Array<{id: number; username: string; displayName: string; body: string; createdAt: string}>>([]);
  const [feedError, setFeedError] = useState('');
  const [posting, setPosting] = useState(false);
  const [feedLoading, setFeedLoading] = useState(true);
  const [patchArchiveOpen, setPatchArchiveOpen] = useState(false);
  const [selectedArchivedPatch, setSelectedArchivedPatch] = useState(PATCH_NOTE_HISTORY[0].version);
  const selectedPatchNote = PATCH_NOTE_HISTORY.find(note => note.version === selectedArchivedPatch) ?? PATCH_NOTE_HISTORY[0];
  const refreshFeed = async () => {
    setFeedLoading(true);
    try {
      const response = await fetch('/api/status-feed', { credentials: 'same-origin' });
      const data = await readPortalApiJson<{ posts?: typeof statusPosts; error?: string }>(response, 'The feed could not be loaded.');
      if (!Array.isArray(data.posts)) throw new Error(data.error || 'The server returned an invalid feed response.');
      setStatusPosts(data.posts);
      setFeedError('');
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : 'The feed could not be loaded.');
    } finally { setFeedLoading(false); }
  };
  useEffect(() => { void refreshFeed(); }, []);
  const submitStatus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = statusDraft.trim();
    if (!p.user || !body || posting) return;
    setPosting(true); setFeedError('');
    try {
      const response = await fetch('/api/status-feed', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const data = await readPortalApiJson<{ post?: typeof statusPosts[number]; error?: string }>(response, 'Your status could not be posted.');
      if (!data.post) throw new Error(data.error || 'The server returned an invalid status response.');
      setStatusPosts(current => [data.post!, ...current.filter(post => post.id !== data.post!.id)].slice(0, 20));
      setStatusDraft('');
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : 'Your status could not be posted.');
    } finally { setPosting(false); }
  };
  return <main className="portal-content home-page">
    <h1>{p.user ? `Hello, ${name}!` : 'Welcome to Larpblox!'}</h1>
    {patchHidden ? <section className="classic-panel patch-notes-collapsed" aria-label="Patch notes hidden"><span><b>{latestPatch.label}</b> · {latestPatch.subtitle} patch notes are hidden.</span><button type="button" className="patch-notes-archive-toggle" onClick={() => setPatchNotesHidden(false)}>Show patch notes</button></section> : <section id="patch-notes-card" className="classic-panel patch-notes-card" aria-labelledby="current-patch-heading">
      <div className="patch-notes-meta"><span className="patch-version">{latestPatch.label.toUpperCase()}</span><span>{latestPatch.subtitle}</span><button type="button" className="patch-notes-archive-toggle" onClick={() => setPatchNotesHidden(true)} title="Hide until the next update">Hide ×</button><button type="button" className="patch-notes-archive-toggle" aria-expanded={patchArchiveOpen} aria-controls="patch-notes-archive" onClick={() => setPatchArchiveOpen(open => !open)}>{patchArchiveOpen ? 'Close archive ×' : 'Older patch notes ▾'}</button></div>
      <h2 id="current-patch-heading">{latestPatch.title.toUpperCase()}</h2>
      <p className="patch-notes-intro">{PATCH_NOTE_HISTORY[0].summary}</p>
      {PATCH_NOTE_HISTORY[0].sections.map(section => <section className="patch-notes-part-two" key={section.heading}><span className="patch-version">{latestPatch.label.toUpperCase()}</span><h3>{section.heading.toUpperCase()}</h3><ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul></section>)}
      {patchArchiveOpen && <div id="patch-notes-archive" className="patch-notes-archive" role="region" aria-label="Patch notes archive">
        <div className="patch-notes-archive__versions" role="tablist" aria-label="Available patch notes">{PATCH_NOTE_HISTORY.map(note => <button key={note.version} type="button" role="tab" aria-selected={selectedArchivedPatch === note.version} className={selectedArchivedPatch === note.version ? 'is-selected' : ''} onClick={() => setSelectedArchivedPatch(note.version)}><strong>{note.label}</strong><small>{note.subtitle}</small></button>)}</div>
        <article className="patch-notes-archive__content" role="tabpanel"><div className="patch-notes-meta"><span className="patch-version">UPDATE {selectedPatchNote.version}</span><span>{selectedPatchNote.subtitle}</span></div><h3>{selectedPatchNote.title}</h3><p>{selectedPatchNote.summary}</p>{selectedPatchNote.sections.map(section => <section key={section.heading}><h4>{section.heading}</h4><ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul></section>)}</article>
      </div>}
    </section>}
    <FriendsStatusBar user={p.user} onOpenProfile={p.onOpenProfile} onSignIn={p.onSignIn} onStartGame={p.onStartGame}/>
    <RecentlyPlayedGames user={p.user} onNavigate={p.onNavigate}/>
    <div className="home-columns">
      <section className="home-main">
        <div className="account-row">
          <button className="account-avatar-card" onClick={() => p.user?.username && p.onOpenProfile(p.user.username)} aria-label={`Open ${name}'s profile`}>
            {p.user && p.profile ? <AccountCatalogAvatar username={p.user.username} appearance={p.profile.appearance}/> : <Avatar/>}
            <b>{name}</b><span>{p.user ? `L$ ${(p.profile?.crossroadsCurrency ?? 0).toLocaleString()}` : 'Guest player'}</span>
          </button>
          <div className="feed-area">
            <form className="status-form" onSubmit={submitStatus}>
              <label className="sr-only" htmlFor="status-update">Share a status</label>
              <input id="status-update" placeholder={p.user ? 'What are you working on?' : 'Log in to share a status'} maxLength={140} value={statusDraft} disabled={!p.user || posting} onChange={event => setStatusDraft(event.target.value)}/>
              <button type="submit" disabled={!p.user || !statusDraft.trim() || posting}>{posting ? 'Posting…' : 'Share'}</button>
            </form>
            <div className="feed-toolbar"><h2>My Feed</h2>
              <div className="feed-filters" role="tablist" aria-label="Feed filter">{(['everyone', 'friends', 'following'] as const).map(filter => <button key={filter} type="button" role="tab" aria-selected={feedFilter === filter} className={feedFilter === filter ? 'is-selected' : ''} disabled={filter !== 'everyone' && !p.user} onClick={() => setFeedFilter(filter)}>{filter === 'everyone' ? 'Everyone' : filter === 'friends' ? 'Friends' : 'Following'}</button>)}</div>
              <button type="button" className="feed-refresh" onClick={() => void refreshFeed()} disabled={feedLoading} aria-label="Refresh feed" title="Refresh feed">↻</button></div>
            {feedError && <p className="inline-error" role="alert">{feedError}</p>}
            {(() => {
              const own = (p.user?.username ?? '').toLowerCase();
              const visiblePosts = statusPosts.filter(post => {
                const author = post.username.toLowerCase();
                if (social.lookups.blocked.has(author)) return false;
                if (feedFilter === 'friends') return social.lookups.friends.has(author) || author === own;
                if (feedFilter === 'following') return social.lookups.following.has(author) || author === own;
                return true;
              });
              return feedLoading ? <p className="feed-empty">Loading the community feed…</p> : visiblePosts.length ? <div className="status-feed-list">{visiblePosts.map(post => <article className="status-post" key={post.id}>
                <span className="status-post__avatar"><AccountCatalogAvatar username={post.username} size="icon"/></span>
                <div className="status-post__main"><div className="status-post-heading"><button onClick={() => p.onOpenProfile(post.username)}>{social.lookups.bestFriends.has(post.username.toLowerCase()) ? <RelationshipIcon kind="best-friend" /> : social.lookups.friends.has(post.username.toLowerCase()) ? <RelationshipIcon kind="friend" /> : null}{post.displayName} <small>@{post.username}</small></button><time dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString()}>{relativeTime(post.createdAt)}</time></div><p>{post.body}</p></div>
              </article>)}</div> : <p className="feed-empty">{!p.user ? 'The feed is quiet. Log in to post a status.' : feedFilter === 'everyone' ? 'No statuses yet. Be the first to post!' : feedFilter === 'friends' ? 'None of your friends have posted lately.' : 'Nobody you follow has posted lately. Follow players from their profile.'}</p>;
            })()}
            {!p.user && <button className="classic-button" onClick={p.onSignIn}>Log in to your account</button>}
          </div>
        </div>
      </section>
    </div>
  </main>;
}
function FriendRequests({ user, onOpenProfile }: { user: AuthUser; onOpenProfile: (username:string)=>void }) {
  const requests = useListFriendRequests({ query: { enabled: !!user, queryKey: getListFriendRequestsQueryKey(), retry: false } });
  const incoming = (requests.data ?? []).filter(r => r.direction === 'incoming' && r.status === 'pending');
  const friends = (requests.data ?? []).filter(r => r.status === 'accepted').slice(0, 5);
  return <div className="friend-brief">{requests.isLoading ? <p>Loading friends…</p> : requests.isError ? <p className="inline-error">Friends could not be loaded.</p> : <>
    {friends.map(r => <button key={r.id} onClick={() => onOpenProfile(r.username)}>{r.displayName}<small>Friend</small></button>)}
    {incoming.slice(0, 3).map(r => <button key={r.id} onClick={() => onOpenProfile(r.username)}>{r.displayName}<small>Incoming request</small></button>)}
    {friends.length === 0 && incoming.length === 0 && <p>No friends or requests yet.</p>}
  </>}</div>;
}
async function readMessageApiJson<T>(response: Response, fallback: string): Promise<T> {
  const type = response.headers.get('content-type') ?? '';
  const payload = type.includes('application/json') ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const message = payload && typeof payload.error === 'string' ? payload.error : `${fallback} (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (payload === null) throw new Error(`${fallback} The server returned a non-JSON response; check that the messages API route is mounted.`);
  return payload as T;
}

function MessagesDock({ user, onOpenProfile, onSignIn }: { user: AuthUser | null; onOpenProfile: (username:string)=>void; onSignIn: () => void }) {
  type Friend = { id: number; username: string; displayName: string; status: string; direction: string };
  type Conversation = { id: number; title: string | null; isGroup: boolean; updatedAt: string; participants: Array<{userId:string;username:string;displayName:string}>; lastMessage: string };
  type DirectMessage = { id: number; body: string; senderId: string; username: string; displayName: string; createdAt: string };
  const [open, setOpen] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [recipientInput, setRecipientInput] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [newConversationOpen, setNewConversationOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selected = conversations.find(conversation => conversation.id === selectedId) ?? null;

  const loadLists = async () => {
    if (!user) return;
    try {
      const [friendResponse, conversationResponse] = await Promise.all([
        fetch('/api/friend-requests', { credentials: 'same-origin' }),
        fetch('/api/messages/conversations', { credentials: 'same-origin' }),
      ]);
      const [friendData, conversationData] = await Promise.all([
        readMessageApiJson<Friend[]>(friendResponse, 'Your friends could not be loaded.'),
        readMessageApiJson<{ conversations?: Conversation[] }>(conversationResponse, 'Your conversations could not be loaded.'),
      ]);
      if (!Array.isArray(conversationData.conversations)) throw new Error('The messages API returned an invalid conversation list.');
      setFriends(Array.isArray(friendData) ? friendData.filter(friend => friend.status === 'accepted') : []);
      setConversations(conversationData.conversations);
      setSelectedId(current => current ?? conversationData.conversations?.[0]?.id ?? null);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Messages could not be loaded.'); }
  };
  useEffect(() => {
    if (!user || !open) return;
    void loadLists();
    const timer = window.setInterval(() => void loadLists(), 7000);
    return () => window.clearInterval(timer);
  }, [user?.id, open]);
  useEffect(() => {
    if (!user || !open || selectedId === null) { setMessages([]); return; }
    let active = true;
    const loadMessages = async () => {
      try {
        const response = await fetch(`/api/messages/conversations/${selectedId}/messages`, { credentials: 'same-origin' });
        const data = await readMessageApiJson<{ messages?: DirectMessage[] }>(response, 'Messages could not be loaded.');
        if (!Array.isArray(data.messages)) throw new Error('The messages API returned an invalid message list.');
        if (active) { setMessages(data.messages); setError(''); }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Messages could not be loaded.'); }
    };
    void loadMessages();
    const timer = window.setInterval(() => void loadMessages(), 3500);
    return () => { active = false; window.clearInterval(timer); };
  }, [user?.id, open, selectedId]);
  const createConversation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(''); setNotice('');
    const usernames = [...new Set(recipientInput.split(',').map(value => value.trim()).filter(Boolean))];
    if (!usernames.length) { setError('Enter a friend username.'); return; }
    try {
      const response = await fetch('/api/messages/conversations', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usernames, title: groupTitle.trim() || undefined }) });
      const data = await readMessageApiJson<{ conversation?: { id: number } }>(response, 'Conversation could not be created.');
      if (!data.conversation) throw new Error('The messages API did not return the new conversation.');
      setSelectedId(data.conversation.id); setRecipientInput(''); setGroupTitle(''); setNewConversationOpen(false);
      setNotice(usernames.length > 1 ? 'Group chat created.' : 'Direct message opened.');
      await loadLists();
      setSelectedId(data.conversation.id);
    } catch (e) { setError(e instanceof Error ? e.message : 'Conversation could not be created.'); }
  };
  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedId === null || !draft.trim() || sending) return;
    setSending(true); setError('');
    try {
      const response = await fetch(`/api/messages/conversations/${selectedId}/messages`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: draft.trim() }) });
      const data = await readMessageApiJson<{ message?: DirectMessage }>(response, 'Message could not be sent.');
      if (!data.message) throw new Error('The messages API did not return the sent message.');
      setMessages(current => [...current.filter(message => message.id !== data.message!.id), data.message!]);
      setDraft(''); void loadLists();
    } catch (e) { setError(e instanceof Error ? e.message : 'Message could not be sent.'); }
    finally { setSending(false); }
  };

  return <div className={`messages-dock${open ? ' is-open' : ''}`}>
    {open && <section className="messages-dock__panel" role="dialog" aria-label="Friend messages">
      <header className="messages-dock__header"><div><span className="eyebrow">FRIENDS+</span><strong>Messages</strong></div><div className="messages-dock__header-actions">{user && <button type="button" onClick={() => { setNewConversationOpen(value => !value); setError(''); }}>＋ New</button>}<button type="button" aria-label="Minimize messages" onClick={() => setOpen(false)}>−</button></div></header>
      {!user ? <div className="messages-dock__signin"><span className="messages-dock__envelope">✉</span><strong>Your friends are one message away.</strong><p>Sign in to send private messages or create group chats with friends.</p><button className="classic-button" type="button" onClick={onSignIn}>Log in</button></div> : <>
        {notice && <p className="messages-dock__notice" role="status">{notice}</p>}
        {error && <p className="messages-dock__error" role="alert">{error}</p>}
        {newConversationOpen && <form className="new-conversation-form messages-dock__new" onSubmit={createConversation}><h2>Start a conversation</h2><label htmlFor="message-recipients-dock">Friend username(s)</label><input id="message-recipients-dock" value={recipientInput} onChange={event => setRecipientInput(event.target.value)} placeholder="friendname or friend1, friend2" required/><p className="hint">Use one username for a DM or several comma-separated friends for a group.</p><label htmlFor="group-title-dock">Group name (optional)</label><input id="group-title-dock" value={groupTitle} maxLength={80} onChange={event => setGroupTitle(event.target.value)} placeholder="The squad"/><div className="message-form-actions"><button className="classic-button" type="submit">Create / open</button><button className="plain-button" type="button" onClick={() => setNewConversationOpen(false)}>Cancel</button></div><div className="message-friend-shortcuts"><strong>Your friends:</strong>{friends.length === 0 ? <span>No accepted friends yet.</span> : friends.map(friend => <button type="button" key={`${friend.id}-${friend.username}`} onClick={() => setRecipientInput(current => [...new Set([...current.split(',').map(value => value.trim()).filter(Boolean), friend.username])].join(', '))}>{friend.displayName} <small>@{friend.username}</small></button>)}</div></form>}
        <div className="messages-layout messages-dock__layout"><aside className="conversation-list classic-panel"><h2>Conversations</h2>{conversations.length === 0 ? <p className="muted-copy">No conversations yet. Use + New to message a friend.</p> : conversations.map(conversation => { const others = conversation.participants.filter(person => person.userId !== user.id); const title = conversation.title || (conversation.isGroup ? others.map(person => person.displayName).join(', ') : (others[0]?.displayName ?? 'Direct message')); return <button type="button" key={conversation.id} className={`conversation-choice ${selectedId === conversation.id ? 'selected' : ''}`} onClick={() => setSelectedId(conversation.id)}><strong>{title}</strong><span>{conversation.lastMessage}</span><small>{conversation.isGroup ? 'Group chat' : 'Direct message'}</small></button>; })}</aside>
          <section className="conversation-window classic-panel">{selected ? <><header className="conversation-window__heading"><div><h2>{selected.title || (selected.isGroup ? 'Group chat' : selected.participants.filter(person => person.userId !== user.id).map(person => person.displayName).join(', ') || 'Direct message')}</h2><span>{selected.participants.map(person => person.displayName).join(' · ')}</span></div></header><div className="direct-message-list" aria-live="polite">{messages.length === 0 ? <p className="muted-copy">No messages yet. Say hello!</p> : messages.map(message => <article className={`direct-message ${message.senderId === user.id ? 'is-mine' : ''}`} key={message.id}><div><button type="button" onClick={() => onOpenProfile(message.username)}>{message.displayName}</button><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div><p>{message.body}</p></article>)}</div><form className="send-message-form" onSubmit={sendMessage}><input aria-label="Message text" value={draft} maxLength={1500} onChange={event => setDraft(event.target.value)} placeholder="Write a private message…" required/><button className="classic-button" type="submit" disabled={sending || !draft.trim()}>{sending ? '…' : 'Send'}</button></form></> : <div className="messages-empty-state"><span>✉</span><h2>Select a conversation</h2><p>Choose a DM or group on the left, or create a new one.</p></div>}</section>
        </div>
      </>}
    </section>}
    <button className="messages-dock__launcher" type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}><span aria-hidden="true">✉</span> Messages <span className="messages-dock__chevron">{open ? '⌄' : '⌃'}</span></button>
  </div>;
}

function Games({ onNavigate }: {onNavigate:(p:PortalPage)=>void}) {
  const [favoriteCount, setFavoriteCount] = useState(0);
  useEffect(() => {
    let active = true;
    fetch('/api/games/crossroads/badges', { credentials: 'same-origin' })
      .then(response => response.ok ? response.json() : null)
      .then(payload => {
        if (active && Number.isFinite(payload?.stats?.favoritesAll ?? payload?.stats?.favorites)) setFavoriteCount(Math.max(0, payload.stats.favoritesAll ?? payload.stats.favorites));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  return <main className="portal-content"><div className="page-title"><div><span className="eyebrow">PLAY</span><h1>Games</h1><p>Find a place to play.</p></div><span className="game-count">03 GAMES</span></div><div className="game-tile-grid"><GameTile onOpen={() => onNavigate('game-detail')}/><RocketArenaTile onOpen={() => onNavigate('rocket-arena-detail')}/><SfothTile onOpen={() => onNavigate('sfoth-detail')}/></div><section className="classic-panel favorite-games-section games-favorites-section" aria-labelledby="games-favorites-title"><div className="favorite-games-heading"><div><span className="eyebrow">COMMUNITY PICKS</span><h2 id="games-favorites-title">Favorite Games</h2></div><span className="game-count">{favoriteCount} FAVORITES</span></div>{favoriteCount > 0 ? <div className="favorite-game-strip"><button type="button" className="favorite-game-tile" onClick={() => onNavigate('game-detail')}><img src={publicAssetUrl('/game/crossroads-icon.png')} alt=""/><span><strong>Crossroads</strong><small>Adventure · Brickbattle</small></span></button><button type="button" className="favorite-game-tile" onClick={() => onNavigate('rocket-arena-detail')}><img src={publicAssetUrl('/game/Rocket-Arena-Icon.png')} alt=""/><span><strong>Rocket Arena</strong><small>Action · Brickbattle</small></span></button></div> : <p className="muted-copy">No games have been favorited yet.</p>}</section></main>;
}
type OpenBadgeHandler = (badge: BadgeInfo, earned: boolean, gameId: PortalGameId, siblings: BadgeInfo[], earnedIds: string[]) => void;
function GameDetail({ user, profile, onStartGame, gameTab, onGameTab, gameId = 'crossroads', onOpenBadge }: Pick<PortalPagesProps,'user'|'profile'|'onStartGame'|'gameTab'|'onGameTab'> & { gameId?: PortalGameId; onOpenBadge?: OpenBadgeHandler }) {
  const isRocketArena = gameId === 'rocket-arena';
  const isSfoth = gameId === 'sfoth';
  const gameName = isRocketArena ? 'Rocket Arena' : isSfoth ? 'Sword Fight on the Heights IV' : 'Crossroads';
  const gameRoute = gameId;
  const defaultSubgenre = 'Brickbattle';
  const [error, setError] = useState('');
  const [managerMessage, setManagerMessage] = useState('');
  const [managerError, setManagerError] = useState('');
  const [privateCode, setPrivateCode] = useState('');
  const [servers, setServers] = useState<Array<{code:string;createdAt:string}>>([]);
  const [loadingServers, setLoadingServers] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [inviteUsername, setInviteUsername] = useState('');
  const [banUsername, setBanUsername] = useState('');
  const [busyCode, setBusyCode] = useState('');
  const [creatingPrivate, setCreatingPrivate] = useState(false);
  const invite = useInvitePlayerToPrivateServer();
  const [gameStats, setGameStats] = useState<{active:number;favorites:number;visits:number;createdAt:string;lastUpdatedAt:string;serverSize:number;genre:string;subgenre:string}>({active:0,favorites:0,visits:0,createdAt:isSfoth?'2026-11-19T00:00:00.000Z':isRocketArena?'2026-10-26T00:00:00.000Z':'2006-06-15T00:00:00.000Z',lastUpdatedAt:'2026-10-26T00:00:00.000Z',serverSize:10,genre:isRocketArena||isSfoth?'Action':'Adventure',subgenre:defaultSubgenre});
  const [badgeInfo, setBadgeInfo] = useState<BadgeInfo[]>([]);
  const [gameEarnedBadgeIds, setGameEarnedBadgeIds] = useState<string[]>([]);
  const [selectedBadge, setSelectedBadge] = useState<BadgeInfo | null>(null);
  const [myBadgePrefs, setMyBadgePrefs] = useState<{favoriteBadgeIds:string[];removedBadgeIds:string[];favoriteGameIds:string[]}>({favoriteBadgeIds:[],removedBadgeIds:[],favoriteGameIds:[]});
  const [isFavorited, setIsFavorited] = useState(false);
  const [serverSnapshot, setServerSnapshot] = useState<{publicServers:GameServerInfo[];privateServers:GameServerInfo[]}>({publicServers:[],privateServers:[]});
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const fetchStatsAndBadges = async () => {
    try {
      const response = await fetch(`/api/games/${gameRoute}/badges`, { credentials: 'same-origin' });
      const data = await readPortalApiJson<{badges?:BadgeInfo[];stats?:typeof gameStats;earnedBadgeIds?:string[]}>(response, `${gameName} info could not be loaded.`);
      if (data.stats) setGameStats({ ...data.stats, subgenre: defaultSubgenre });
      if (Array.isArray(data.badges)) setBadgeInfo(data.badges.map(badge => ({ ...badge, gameId, gameName })));
      if (Array.isArray(data.earnedBadgeIds)) setGameEarnedBadgeIds(data.earnedBadgeIds);
    } catch (e) { setError(e instanceof Error ? e.message : `${gameName} info could not be loaded.`); }
  };
  const refreshServerSnapshot = async () => {
    setSnapshotLoading(true); try { const response = await fetch(`/api/servers?game=${gameRoute}`,{credentials:'same-origin'}); const data = await readPortalApiJson<{publicServers?:GameServerInfo[];privateServers?:GameServerInfo[];error?:string}>(response,'Servers could not be loaded.'); setServerSnapshot({publicServers:Array.isArray(data.publicServers)?data.publicServers:[],privateServers:Array.isArray(data.privateServers)?data.privateServers:[]}); } catch (e) { setError(e instanceof Error ? e.message : 'Servers could not be loaded.'); } finally { setSnapshotLoading(false); }
  };
  useEffect(()=>{ void fetchStatsAndBadges(); },[gameId, user?.id]);
  useEffect(()=>{ if (!user) { setMyBadgePrefs({favoriteBadgeIds:[],removedBadgeIds:[],favoriteGameIds:[]}); setIsFavorited(false); return; } fetch('/api/profile/preferences',{credentials:'same-origin'}).then(response=>response.ok?response.json():null).then((p:any)=>{if(!p)return;const prefs={favoriteBadgeIds:Array.isArray(p.favoriteBadgeIds)?p.favoriteBadgeIds:[],removedBadgeIds:Array.isArray(p.removedBadgeIds)?p.removedBadgeIds:[],favoriteGameIds:Array.isArray(p.favoriteGameIds)?p.favoriteGameIds:[]};setMyBadgePrefs(prefs);setIsFavorited(prefs.favoriteGameIds.includes(gameRoute));}).catch(()=>undefined); },[user?.id, gameId]);
  const toggleGameFavorite = async () => { if (!user) { setError(`Sign in to favorite ${gameName}.`); return; } try { const response=await fetch(`/api/games/${gameRoute}/favorite`,{method:'POST',credentials:'same-origin'}); const data=await readPortalApiJson<{favorited:boolean;favorites:number;error?:string}>(response,'Favorite could not be saved.'); setIsFavorited(data.favorited); setGameStats(current=>({...current,favorites:data.favorites})); } catch(e) { setError(e instanceof Error?e.message:'Favorite could not be saved.'); } };
  const toggleBadgeFavorite = async (badgeId:string) => { try { const response=await fetch(`/api/badges/${encodeURIComponent(badgeId)}/favorite`,{method:'POST',credentials:'same-origin'}); const data=await readPortalApiJson<{favoriteBadgeIds?:string[];error?:string}>(response,'Badge favorite could not be changed.'); if(data.favoriteBadgeIds) setMyBadgePrefs(current=>({...current,favoriteBadgeIds:data.favoriteBadgeIds!})); } catch(e){setError(e instanceof Error?e.message:'Badge favorite could not be changed.');} };
  const removeBadge = async (badgeId:string) => { if(!window.confirm('Remove this badge from your inventory display? This does not undo the badge award.'))return; try { const response=await fetch(`/api/badges/${encodeURIComponent(badgeId)}/inventory`,{method:'DELETE',credentials:'same-origin'}); const data=await readPortalApiJson<{removedBadgeIds?:string[];error?:string}>(response,'Badge could not be removed.'); if(data.removedBadgeIds) setMyBadgePrefs(current=>({...current,removedBadgeIds:data.removedBadgeIds!})); setSelectedBadge(null); } catch(e){setError(e instanceof Error?e.message:'Badge could not be removed.');} };

  const refreshServers = async () => {
    if (!user) { setServers([]); return; }
    setLoadingServers(true);
    try {
      const response = await fetch(`/api/private-servers?game=${gameRoute}`, { credentials: 'same-origin' });
      const data = await readPortalApiJson<{servers?: Array<{code:string;createdAt:string}>;error?:string}>(response, 'Your private servers could not be loaded.');
      if (!Array.isArray(data.servers)) throw new Error(data.error || 'The server returned an invalid private-server response.');
      setServers(data.servers);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Your private servers could not be loaded.'); }
    finally { setLoadingServers(false); }
  };
  useEffect(() => { if (gameTab === 'servers') { void refreshServers(); void refreshServerSnapshot(); } }, [user?.id, gameTab]);

  const createPrivate = async () => {
    setError(''); setManagerError(''); setManagerMessage(''); setCreatingPrivate(true);
    try {
      const response = await fetch('/api/private-servers', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameId }) });
      const server = await readPortalApiJson<{code:string;createdAt:string;error?:string}>(response, `Could not create a private ${gameName} server.`);
      setPrivateCode(server.code);
      setManagerMessage(`Private ${gameName} server ${server.code} created. Only you can join until you invite someone.`);
      await refreshServers();
      await refreshServerSnapshot();
      setOpenMenu(server.code);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create a private server.'); }
    finally { setCreatingPrivate(false); }
  };
  const sendInvite = async (event: FormEvent<HTMLFormElement>, code: string) => {
    event.preventDefault();
    const normalized = inviteUsername.trim();
    if (!normalized) return;
    setBusyCode(code); setManagerError(''); setManagerMessage('');
    try {
      await invite.mutateAsync({ code, data: { username: normalized } });
      setManagerMessage(`@${normalized} is invited to ${code}.`);
      setInviteUsername('');
    } catch (e) { setManagerError(e instanceof Error ? e.message : 'The invitation could not be sent.'); }
    finally { setBusyCode(''); }
  };
  const banPlayer = async (event: FormEvent<HTMLFormElement>, code: string) => {
    event.preventDefault();
    const normalized = banUsername.trim();
    if (!normalized) return;
    setBusyCode(code); setManagerError(''); setManagerMessage('');
    try {
      const response = await fetch(`/api/private-servers/${encodeURIComponent(code)}/bans`, { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify({username:normalized}) });
      const data = await readPortalApiJson<{error?:string;username?:string}>(response, 'Player could not be banned.');
      setManagerMessage(`@${data.username ?? normalized} was banned from ${code} and removed if they were online.`);
      setBanUsername('');
    } catch(e) { setManagerError(e instanceof Error ? e.message : 'Player could not be banned.'); }
    finally { setBusyCode(''); }
  };
  const shutdown = async (code:string) => {
    if (!window.confirm(`Shut down ${code}? Everyone in it will be disconnected and the server code will stop working.`)) return;
    setBusyCode(code); setManagerError(''); setManagerMessage('');
    try {
      const response = await fetch(`/api/private-servers/${encodeURIComponent(code)}`, { method:'DELETE', credentials:'same-origin' });
      await readPortalApiJson<{error?:string}>(response, 'Private server could not be shut down.');
      setServers(current => current.filter(server => server.code !== code));
      if (privateCode === code) setPrivateCode('');
      setOpenMenu(null);
      setManagerMessage(`${code} has been shut down.`);
    } catch(e) { setManagerError(e instanceof Error ? e.message : 'Private server could not be shut down.'); }
    finally { setBusyCode(''); }
  };

  const pageThumbnail = publicAssetUrl(isSfoth ? '/game/sfoth-thumbnail.png' : isRocketArena ? '/game/Rocket-Arena-Thumbnail.png' : '/game/crossroads-thumbnail.png');
  const pageIcon = publicAssetUrl(isSfoth ? '/game/sfoth-icon.png' : isRocketArena ? '/game/Rocket-Arena-Icon.png' : '/game/crossroads-icon.png');
  const description = isSfoth
    ? 'Get to the point. Fight your way up a sky-high tower, ride launch pads, teleport gates and the Vortex, and hunt down the seven legendary swords scattered around the map. Sword Fight on the Heights IV has its own weapons, bots, servers and badges.'
    : isRocketArena
    ? 'Launch through the brick arena with Rocket Boots, defend yourself with the Trowel, and fire a five-rocket Multi-Launcher volley. Rocket Arena has its own tools, bots, servers, and achievements.'
    : 'Welcome back to the classic battlefield. Explore the crossroads, find your way around the towers, and play with friends in the original place.';
  const earnedForThisGame = isRocketArena || isSfoth ? gameEarnedBadgeIds : (profile?.crossroadsBadges ?? []);
  const badgeCatalog: readonly BadgeDefinition[] = isSfoth ? SFOTH_BADGE_DEFS : isRocketArena ? ROCKET_ARENA_BADGES : CROSSROADS_BADGES;
  return <main className={`portal-content game-detail${isRocketArena ? ' rocket-arena-detail-page' : ''}${isSfoth ? ' sfoth-detail-page' : ''}`}>
    <div className="detail-hero"><img className="detail-scene" src={pageThumbnail} alt={`A wide view of ${gameName}`}/><div className="detail-summary"><img className="detail-icon" src={pageIcon} alt={`${gameName} game icon`}/><div className="detail-title"><h1>{gameName}</h1><span className="availability"><i/>Available to play</span></div><button className="classic-button play-game" onClick={() => onStartGame(undefined, gameId)}>Play</button></div></div>
    <nav className="detail-tabs" aria-label={`${gameName} sections`} role="tablist">{(['description','store','servers'] as GameTab[]).map(tab => <button key={tab} role="tab" aria-selected={gameTab === tab} className={gameTab === tab ? 'selected' : ''} onClick={() => onGameTab(tab)}>{tab[0].toUpperCase()+tab.slice(1)}</button>)}</nav>
    <section className="detail-panel" aria-live="polite">{gameTab === 'description' ? <><div className="game-about-heading"><div><h2>About {gameName}</h2><p>{description}</p></div><button className={`classic-button game-favorite-button${isFavorited?' is-favorited':''}`} type="button" onClick={()=>void toggleGameFavorite()} title={user ? (isFavorited?'Remove from favorites':'Add to favorites') : 'Sign in to favorite'}>{isFavorited?'★ Favorited':'☆ Favorite'}</button></div>{error && <p className="inline-error" role="alert">{error}</p>}<dl className="place-facts game-stat-bar"><div><dt>Active</dt><dd>{gameStats.active.toLocaleString()}</dd></div><div><dt>Favorites</dt><dd>{gameStats.favorites.toLocaleString()}</dd></div><div><dt>Visits</dt><dd>{gameStats.visits.toLocaleString()}</dd></div><div><dt>Created</dt><dd>{new Date(gameStats.createdAt).toLocaleDateString()}</dd></div><div><dt>Last Updated</dt><dd>{new Date(gameStats.lastUpdatedAt).toLocaleDateString()}</dd></div><div><dt>Server Size</dt><dd>{gameStats.serverSize}</dd></div><div><dt>Genre</dt><dd>{gameStats.genre}</dd></div><div><dt>Subgenre</dt><dd>{defaultSubgenre}</dd></div></dl><section className="crossroads-badges-catalog"><h3>Badges</h3><p>These badges belong to {gameName}. Select one to see its details and awarding statistics.</p><CrossroadsBadgeGrid badgeCatalog={badgeCatalog} showLocked earned={earnedForThisGame} statistics={badgeInfo} onSelect={id=>{ const info = badgeInfo.find(b=>b.id===id) ?? (badgeCatalog.find(b=>b.id===id) ? { ...badgeCatalog.find(b=>b.id===id)!, gameId, gameName } : null); if (!info) return; const art = badgeCatalog.find(b=>b.id===id)?.art; const full = { ...info, art: info.art ?? art, gameId, gameName: info.gameName ?? gameName }; if (onOpenBadge) onOpenBadge(full, earnedForThisGame.includes(id), gameId, badgeCatalog.map(b=>({ ...(badgeInfo.find(i=>i.id===b.id) ?? b), art: (b as BadgeDefinition).art, gameId, gameName })), [...earnedForThisGame]); else setSelectedBadge(full); }} /> </section>{selectedBadge && <BadgeDetailDialog badge={selectedBadge} earned={earnedForThisGame.includes(selectedBadge.id)} favorite={myBadgePrefs.favoriteBadgeIds.includes(selectedBadge.id)} canManage={!!user && earnedForThisGame.includes(selectedBadge.id)} onClose={()=>setSelectedBadge(null)} onFavorite={()=>void toggleBadgeFavorite(selectedBadge.id)} onDelete={()=>void removeBadge(selectedBadge.id)}/>} </> : gameTab === 'store' ? <><h2>{gameName} Store</h2><div className="empty-store"><strong>No items for sale</strong><p>There are no {gameName} game-specific items available right now. Avatar items remain available in the main Catalog.</p></div></> : <>
      <h2>{gameName} Servers</h2><p>Public servers are open to everyone. Private servers are visible here only to their owner and invited players.</p><div className="server-discovery"><section><div className="server-discovery__heading"><h3>Public Servers</h3><button type="button" className="plain-button" onClick={()=>void refreshServerSnapshot()} disabled={snapshotLoading}>{snapshotLoading?'Refreshing…':'Refresh'}</button></div>{snapshotLoading && serverSnapshot.publicServers.length===0 ? <p className="muted-copy">Checking public servers…</p> : serverSnapshot.publicServers.length===0 ? <p className="muted-copy">No public servers are currently open. Start a game to open one.</p> : serverSnapshot.publicServers.map(server=><article className="server-discovery-card" key={server.code}><div><strong>{server.code}</strong><small>Open {Math.max(0,Math.floor(server.elapsedSeconds ?? 0)/60).toFixed(0)} min ago</small></div><span>{server.players.length}/{gameStats.serverSize} players</span><p>{server.players.length?server.players.map(player=>`${player.displayName}${player.isBot?' (Bot)':''}`).join(', '):'No players reported'}</p><button type="button" className="classic-button" onClick={()=>onStartGame(server.code, gameId)}>Join</button></article>)}</section>{user && <section><div className="server-discovery__heading"><h3>Private Servers You Can Access</h3><span>{serverSnapshot.privateServers.length}</span></div>{serverSnapshot.privateServers.length===0 ? <p className="muted-copy">No private servers owned by or shared with you.</p> : serverSnapshot.privateServers.map(server=><article className="server-discovery-card" key={server.code}><div><strong>{server.code}</strong><small>{server.elapsedSeconds===null?'Not running':`Open ${Math.floor(server.elapsedSeconds/60)} min ago`}</small></div><span>{server.players.length} players</span><p>{server.players.map(player=>`${player.displayName}${player.isBot?' (Bot)':''}`).join(', ')||'Empty / stopped'}</p><button type="button" className="classic-button" onClick={()=>onStartGame(server.code, gameId)}>Join</button></article>)}</section>}</div>
      <div className="server-actions"><div><strong>Public server</strong><p>Jump into a public {gameName} round.</p><button className="classic-button" onClick={() => onStartGame(undefined, gameId)}>Join public game</button></div><div><strong>Private server</strong><p>Create an invite-only {gameName} server. Only you and invited players can join.</p><button className="classic-button" disabled={!user || creatingPrivate} onClick={() => void createPrivate()}>{!user ? 'Log in to create' : creatingPrivate ? 'Creating…' : 'Create private server'}</button></div></div>
      {error && <p className="inline-error" role="alert">{error}</p>}{managerMessage && <p className="invite-success" role="status">{managerMessage}</p>}{managerError && <p className="inline-error" role="alert">{managerError}</p>}
      {user ? <section className="owned-private-servers"><div className="owned-private-servers__heading"><h3>Your {gameName} private servers</h3><button type="button" className="plain-button" onClick={() => void refreshServers()} disabled={loadingServers}>{loadingServers?'Refreshing…':'Refresh'}</button></div>
        {loadingServers && servers.length===0 ? <p className="muted-copy">Loading your servers…</p> : servers.length===0 ? <p className="muted-copy">You don't own a private {gameName} server yet.</p> : servers.map(server => <article className="managed-private-server" key={server.code}>
          <div className="managed-private-server__summary"><div><strong>{server.code}</strong><small>Created {new Date(server.createdAt).toLocaleDateString()}</small></div><div className="managed-private-server__buttons"><button className="classic-button" type="button" onClick={() => onStartGame(server.code, gameId)}>Start</button><button className="plain-button private-menu-button" type="button" aria-label={`Manage ${server.code}`} aria-expanded={openMenu===server.code} onClick={() => {setOpenMenu(current => current===server.code?null:server.code);setManagerError('');setManagerMessage('');}}>⋯</button></div></div>
          {openMenu===server.code && <div className="private-server-management"><p>Invite-only · Only explicitly invited accounts can join.</p><div className="private-server-code-row"><code>{server.code}</code><button className="plain-button" type="button" onClick={() => void navigator.clipboard?.writeText(server.code).then(()=>setManagerMessage('Server code copied.')).catch(()=>setManagerError('Could not copy the code.'))}>Copy code</button></div>
            <form className="invite-form" onSubmit={event=>void sendInvite(event,server.code)}><label htmlFor={`invite-${server.code}`}>Invite by username</label><div><input id={`invite-${server.code}`} value={inviteUsername} maxLength={40} onChange={e=>setInviteUsername(e.target.value)} placeholder="Friend's username" required/><button className="classic-button" type="submit" disabled={busyCode===server.code||!inviteUsername.trim()}>Invite</button></div></form>
            <form className="invite-form ban-player-form" onSubmit={event=>void banPlayer(event,server.code)}><label htmlFor={`ban-${server.code}`}>Ban / remove a player by username</label><div><input id={`ban-${server.code}`} value={banUsername} maxLength={40} onChange={e=>setBanUsername(e.target.value)} placeholder="Username to ban" required/><button className="plain-button" type="submit" disabled={busyCode===server.code||!banUsername.trim()}>Ban</button></div></form>
            <button className="shutdown-private-server" type="button" disabled={busyCode===server.code} onClick={()=>void shutdown(server.code)}>{busyCode===server.code?'Working…':'Shut down server'}</button>
          </div>}
        </article>)}
      </section> : <p className="muted-copy">Guests can join public games. Log in to create and manage a private server.</p>}
    </>}</section>
  </main>;
}

type ForumStatus = 'open' | 'resolved';
type ForumThreadSummary = {
  id: number; authorId: string; title: string; body: string; category: string; status: ForumStatus;
  createdAt: string; updatedAt: string; lastActivityAt: string; username: string; displayName: string; replyCount: number; profileImageUrl?: string | null;
};
type ForumReply = {
  id: number; threadId: number; authorId: string; body: string; createdAt: string; username: string; displayName: string; profileImageUrl?: string | null;
};
type ForumThreadDetail = { thread: ForumThreadSummary & { resolvedAt: string | null }; replies: ForumReply[] };
const FORUM_CATEGORIES = ['General', 'Help', 'Ideas', 'Bugs', 'Showcase', 'Off Topic'] as const;

async function forumRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(url, { credentials: 'same-origin', ...init, headers });
  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    const message = payload && typeof payload.error === 'string' ? payload.error : `Forum request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (!payload) throw new Error('The server returned an unreadable forum response. Please try again.');
  return payload as T;
}

function ForumPage({ user, onSignIn, onOpenProfile }: Pick<PortalPagesProps, 'user'|'onSignIn'|'onOpenProfile'>) {
  const [threads, setThreads] = useState<ForumThreadSummary[]>([]);
  const [filter, setFilter] = useState<'open'|'resolved'|'all'>('open');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ForumThreadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('General');
  const [body, setBody] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingThread, setEditingThread] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editCategory, setEditCategory] = useState('General');
  const [editingReplyId, setEditingReplyId] = useState<number | null>(null);
  const [editReplyBody, setEditReplyBody] = useState('');

  const loadThreads = async () => {
    setLoading(true);
    try {
      const result = await forumRequest<{ threads: ForumThreadSummary[] }>(`/api/forums?status=${filter}&q=${encodeURIComponent(query.trim())}`);
      setThreads(result.threads);
      setSelectedId((current) => current && result.threads.some((item) => item.id === current) ? current : result.threads[0]?.id ?? null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Forums could not be loaded.');
    } finally { setLoading(false); }
  };
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const result = await forumRequest<{ threads: ForumThreadSummary[] }>(`/api/forums?status=${filter}&q=${encodeURIComponent(query.trim())}`);
        if (cancelled) return;
        setThreads(result.threads);
        setSelectedId((current) => current && result.threads.some((item) => item.id === current) ? current : result.threads[0]?.id ?? null);
        setError('');
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Forums could not be loaded.');
      } finally { if (!cancelled) setLoading(false); }
    }, query.trim() ? 220 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [filter, query]);

  const loadDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const result = await forumRequest<ForumThreadDetail>(`/api/forums/${id}`);
      setDetail(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The thread could not be loaded.');
      setDetail(null);
    } finally { setDetailLoading(false); }
  };
  useEffect(() => {
    if (selectedId === null) { setDetail(null); return; }
    let cancelled = false;
    setDetailLoading(true);
    forumRequest<ForumThreadDetail>(`/api/forums/${selectedId}`).then(result => {
      if (!cancelled) { setDetail(result); setError(''); }
    }).catch(e => {
      if (!cancelled) { setDetail(null); setError(e instanceof Error ? e.message : 'The thread could not be loaded.'); }
    }).finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => { cancelled = true; };
  }, [selectedId]);

  const createThread = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || busy) return;
    setBusy(true); setError('');
    try {
      const result = await forumRequest<{ thread: ForumThreadSummary }>('/api/forums', { method: 'POST', body: JSON.stringify({ title, category, body }) });
      setTitle(''); setBody(''); setCategory('General'); setComposeOpen(false); setFilter('all'); setQuery('');
      const refreshed = await forumRequest<{ threads: ForumThreadSummary[] }>('/api/forums?status=all&q=');
      setThreads(refreshed.threads);
      setSelectedId(result.thread.id);
    } catch (e) { setError(e instanceof Error ? e.message : 'Thread could not be created.'); }
    finally { setBusy(false); }
  };
  const postReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !detail || busy || !replyBody.trim()) return;
    setBusy(true); setError('');
    try {
      await forumRequest<{ reply: ForumReply }>(`/api/forums/${detail.thread.id}/replies`, { method: 'POST', body: JSON.stringify({ body: replyBody }) });
      setReplyBody('');
      await Promise.all([loadDetail(detail.thread.id), loadThreads()]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Reply could not be posted.'); }
    finally { setBusy(false); }
  };
  const setThreadStatus = async (status: ForumStatus) => {
    if (!detail || busy) return;
    setBusy(true); setError('');
    try {
      await forumRequest<{ thread: { id: number; status: ForumStatus } }>(`/api/forums/${detail.thread.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await Promise.all([loadDetail(detail.thread.id), loadThreads()]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Thread status could not be changed.'); }
    finally { setBusy(false); }
  };

  const beginEditThread = () => { if (!detail) return; setEditTitle(detail.thread.title); setEditBody(detail.thread.body); setEditCategory(detail.thread.category); setEditingThread(true); };
  const saveThreadEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!detail || busy) return; setBusy(true); setError('');
    try { await forumRequest(`/api/forums/${detail.thread.id}`, { method: 'PATCH', body: JSON.stringify({ title: editTitle, body: editBody, category: editCategory }) }); setEditingThread(false); await Promise.all([loadDetail(detail.thread.id), loadThreads()]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Thread could not be edited.'); } finally { setBusy(false); }
  };
  const deleteThread = async () => { if (!detail || busy || !window.confirm('Delete this thread and all its replies? This cannot be undone.')) return; setBusy(true); setError('');
    try { await forumRequest(`/api/forums/${detail.thread.id}`, { method: 'DELETE' }); setDetail(null); setSelectedId(null); await loadThreads(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Thread could not be deleted.'); } finally { setBusy(false); }
  };
  const saveReplyEdit = async (event: FormEvent<HTMLFormElement>, replyId: number) => { event.preventDefault(); if (!detail || busy || !editReplyBody.trim()) return; setBusy(true); setError('');
    try { await forumRequest(`/api/forums/${detail.thread.id}/replies/${replyId}`, { method: 'PATCH', body: JSON.stringify({ body: editReplyBody }) }); setEditingReplyId(null); await loadDetail(detail.thread.id); }
    catch (e) { setError(e instanceof Error ? e.message : 'Reply could not be edited.'); } finally { setBusy(false); }
  };
  const deleteReply = async (replyId: number) => { if (!detail || busy || !window.confirm('Delete this reply?')) return; setBusy(true); setError('');
    try { await forumRequest(`/api/forums/${detail.thread.id}/replies/${replyId}`, { method: 'DELETE' }); await Promise.all([loadDetail(detail.thread.id), loadThreads()]); }
    catch (e) { setError(e instanceof Error ? e.message : 'Reply could not be deleted.'); } finally { setBusy(false); }
  };
  const prettyTime = (value: string) => new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const ownsThread = !!user && !!detail && detail.thread.authorId === user.id;
  return <main className="portal-content forums-page">
    <section className="forum-hero"><div className="forum-hero__orb" aria-hidden="true">✦</div><div><span className="eyebrow">COMMUNITY BOARD / LARPBLOX</span><h1>Forums</h1><p>Ask questions, share ideas, report bugs, and talk about what you're building.</p></div><div className="forum-hero__actions"><span className="forum-stat"><strong>{threads.length}</strong> threads shown</span><button className="forum-new-button" onClick={() => user ? setComposeOpen(v => !v) : onSignIn()}>{user ? (composeOpen ? 'Cancel' : '+ Start a thread') : 'Sign in to post'}</button></div></section>
    {composeOpen && user && <form className="forum-compose" onSubmit={createThread}><div className="forum-compose__title"><div><span className="eyebrow">NEW DISCUSSION</span><h2>Start a thread</h2></div><span className="forum-compose__lock">SIGNED-IN MEMBERS</span></div><label>Title<input value={title} onChange={e=>setTitle(e.target.value)} minLength={6} maxLength={100} placeholder="Give your thread a clear title" required /></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{FORUM_CATEGORIES.map(item=><option key={item}>{item}</option>)}</select></label><label>Post<textarea value={body} onChange={e=>setBody(e.target.value)} minLength={20} maxLength={5000} rows={5} placeholder="What's on your mind? Add context so people can join the conversation." required /></label><div className="forum-compose__footer"><span>{body.length}/5000 · Be kind and stay on topic.</span><button type="submit" disabled={busy || title.trim().length < 6 || body.trim().length < 20}>{busy ? 'Posting…' : 'Publish thread ↗'}</button></div></form>}
    {error && <p className="forum-error" role="alert">{error}</p>}
    <div className="forum-toolbar"><div className="forum-filter-tabs" role="tablist" aria-label="Filter threads">{(['open','all','resolved'] as const).map(value=><button key={value} className={filter===value?'selected':''} aria-selected={filter===value} role="tab" onClick={()=>setFilter(value)}>{value==='open'?'Open threads':value==='all'?'All threads':'Resolved'}</button>)}</div><label className="forum-search"><span>⌕</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search discussions…" maxLength={80}/></label></div>
    <div className="forum-layout"><section className="forum-thread-list" aria-label="Forum threads"><div className="forum-list-heading"><strong>DISCUSSIONS</strong><span>{loading?'Updating…':`${threads.length} results`}</span></div>{loading ? <div className="forum-empty">Loading discussions…</div> : threads.length ? threads.map(thread=><button type="button" key={thread.id} className={`forum-thread-card${selectedId===thread.id?' is-selected':''}`} onClick={()=>setSelectedId(thread.id)}><span className={`forum-category-pill forum-category-${thread.category.toLowerCase().replace(/[^a-z]+/g,'-')}`}>{thread.category}</span><strong>{thread.title}</strong><span className="forum-thread-preview">{thread.body}</span><span className="forum-thread-meta"><span className="forum-thread-author"><span className="forum-author-avatar tiny"><AccountCatalogAvatar username={thread.username} size="icon"/></span>{thread.displayName} <small>@{thread.username}</small></span><span>{thread.replyCount} replies · {prettyTime(thread.lastActivityAt)}</span></span><span className={`forum-status-tag ${thread.status}`}>{thread.status==='open'?'● OPEN':'✓ RESOLVED'}</span></button>) : <div className="forum-empty"><span>⌕</span><strong>No threads found</strong><p>Try another search or start a new discussion.</p></div>}</section>
      <section className="forum-thread-detail" aria-label="Selected forum discussion">{detailLoading ? <div className="forum-empty">Loading thread…</div> : detail ? <><div className="forum-detail-top"><span className={`forum-status-tag ${detail.thread.status}`}>{detail.thread.status==='open'?'● OPEN DISCUSSION':'✓ RESOLVED'}</span><span>THREAD #{String(detail.thread.id).padStart(4,'0')}</span></div><span className="forum-category-pill">{detail.thread.category}</span>{editingThread ? <form className="forum-compose forum-inline-edit" onSubmit={saveThreadEdit}><label>Title<input value={editTitle} onChange={e=>setEditTitle(e.target.value)} minLength={6} maxLength={100} required /></label><label>Category<select value={editCategory} onChange={e=>setEditCategory(e.target.value)}>{FORUM_CATEGORIES.map(item=><option key={item}>{item}</option>)}</select></label><label>Post<textarea value={editBody} onChange={e=>setEditBody(e.target.value)} minLength={20} maxLength={5000} rows={6} required /></label><div className="forum-compose__footer"><button type="button" disabled={busy} onClick={()=>setEditingThread(false)}>Cancel</button><button type="submit" disabled={busy || editTitle.trim().length<6 || editBody.trim().length<20}>{busy?'Saving…':'Save edits'}</button></div></form> : <><h2>{detail.thread.title}</h2><div className="forum-author-line"><span className="forum-author-avatar"><AccountCatalogAvatar username={detail.thread.username} size="icon"/></span><div><button onClick={()=>onOpenProfile(detail.thread.username)}>{detail.thread.displayName}</button><small>@{detail.thread.username} · Posted {prettyTime(detail.thread.createdAt)}</small></div></div><div className="forum-post-body">{detail.thread.body}</div></>}
        <div className="forum-replies-header"><strong>REPLIES <span>{detail.replies.length}</span></strong><div className="forum-thread-owner-actions">{ownsThread && !editingThread && <><button disabled={busy} onClick={beginEditThread}>Edit</button><button disabled={busy} onClick={()=>void deleteThread()}>Delete</button><button disabled={busy} onClick={() => void setThreadStatus(detail.thread.status==='open'?'resolved':'open')}>{detail.thread.status==='open'?'✓ Mark resolved':'↻ Reopen thread'}</button></>}</div></div>{detail.replies.length ? <div className="forum-reply-list">{detail.replies.map(reply=><article className="forum-reply" key={reply.id}><span className="forum-author-avatar mini"><AccountCatalogAvatar username={reply.username} size="icon"/></span><div className="forum-reply-content"><div><button onClick={()=>onOpenProfile(reply.username)}>{reply.displayName}</button><time>{prettyTime(reply.createdAt)}</time></div>{editingReplyId===reply.id ? <form className="forum-reply-form" onSubmit={event=>void saveReplyEdit(event,reply.id)}><textarea rows={3} maxLength={2000} value={editReplyBody} onChange={event=>setEditReplyBody(event.target.value)} required/><div><button type="button" onClick={()=>setEditingReplyId(null)}>Cancel</button><button type="submit" disabled={busy||!editReplyBody.trim()}>Save</button></div></form> : <><p>{reply.body}</p>{user?.id===reply.authorId && <div className="forum-reply-actions"><button type="button" disabled={busy} onClick={()=>{setEditingReplyId(reply.id);setEditReplyBody(reply.body);}}>Edit</button><button type="button" disabled={busy} onClick={()=>void deleteReply(reply.id)}>Delete</button></div>}</>}</div></article>)}</div> : <p className="forum-no-replies">No replies yet. Start the conversation.</p>}{detail.thread.status==='open' ? user ? <form className="forum-reply-form" onSubmit={postReply}><label htmlFor="forum-reply">Add your reply</label><textarea id="forum-reply" rows={3} value={replyBody} maxLength={2000} onChange={e=>setReplyBody(e.target.value)} placeholder="Write a thoughtful reply…" required/><div><span>{replyBody.length}/2000</span><button type="submit" disabled={busy||!replyBody.trim()}>{busy?'Sending…':'Reply ↗'}</button></div></form> : <div className="forum-signin-note">Sign in to reply to this discussion. <button onClick={onSignIn}>Sign in</button></div> : <div className="forum-resolved-note">This thread is resolved and no longer accepts replies.</div>}</> : <div className="forum-detail-welcome"><span className="forum-detail-icon">✳</span><span className="eyebrow">THE COMMUNITY HUB</span><h2>Good ideas start here.</h2><p>Select a discussion to read it, or start a thread to ask the community something.</p><div><span>01 / ASK</span><span>02 / DISCUSS</span><span>03 / SOLVE</span></div></div>}</section></div>
    <p className="forum-footer-note">Keep it constructive. Threads can be marked resolved by their author when the conversation reaches a conclusion.</p>
  </main>;
}

function ProfilePage({ user, profile, profileLoading, profileError, selectedUsername, onSignIn, onNavigate, onOpenProfile }: Pick<PortalPagesProps,'user'|'profile'|'profileLoading'|'profileError'|'selectedUsername'|'onSignIn'|'onNavigate'|'onOpenProfile'>) {
  const queryClient = useQueryClient();
  const publicProfile = useGetPublicPlayerProfile(selectedUsername, { query: { enabled: !!selectedUsername, queryKey: getGetPublicPlayerProfileQueryKey(selectedUsername), retry: false } });
  const requests = useListFriendRequests({ query: { enabled: !!user, queryKey: getListFriendRequestsQueryKey(), retry: false } });
  const send = useSendFriendRequest();
  const respond = useRespondToFriendRequest();
  const social = useSocial(!!user);
  const [socialNote, setSocialNote] = useState<{ text: string; error: boolean } | null>(null);
  const [socialBusy, setSocialBusy] = useState(false);
  const runSocial = async (action: Parameters<typeof social.perform>[0], target: string) => {
    if (socialBusy) return;
    if (action === 'block' && !window.confirm(`Block @${target}? You will stop being friends and they will not be able to contact you.`)) return;
    setSocialBusy(true); setSocialNote(null);
    try { setSocialNote({ text: await social.perform(action, target), error: false }); await invalidate(); }
    catch (error) { setSocialNote({ text: error instanceof Error ? error.message : 'That did not work.', error: true }); }
    finally { setSocialBusy(false); }
  };
  const [actionError, setActionError] = useState('');
  const [profilePrefs, setProfilePrefs] = useState<{favoriteBadgeIds:string[];removedBadgeIds:string[]}>({favoriteBadgeIds:[],removedBadgeIds:[]});
  const [profileFavoriteGames, setProfileFavoriteGames] = useState<string[]>([]);
  const [showFavoriteGames, setShowFavoriteGames] = useState(true);
  const [selectedBadge, setSelectedBadge] = useState<BadgeInfo | null>(null);
  const [badgeMeta, setBadgeMeta] = useState<BadgeInfo[]>([]);
  const [rocketProfileBadgeIds, setRocketProfileBadgeIds] = useState<string[]>([]);
  const [sfothProfileBadgeIds, setSfothProfileBadgeIds] = useState<string[]>([]);
  const own = !!user && (!selectedUsername || selectedUsername.toLowerCase() === (user.username ?? '').toLowerCase());
  const viewed = own ? profile : publicProfile.data;
  const displayName = own ? profile?.displayName ?? user?.username ?? '' : publicProfile.data?.displayName ?? '';
  const username = own ? profile?.username ?? user?.username ?? '' : publicProfile.data?.username ?? selectedUsername;
  useEffect(()=>{ let active=true; Promise.all([fetch('/api/games/crossroads/badges').then(r=>r.ok?r.json():null), fetch('/api/games/rocket-arena/badges').then(r=>r.ok?r.json():null), fetch('/api/games/sfoth/badges').then(r=>r.ok?r.json():null)]).then(([crossroadsData, rocketData, sfothData])=>{if(!active)return;const cross=(Array.isArray(crossroadsData?.badges)?crossroadsData.badges:[]).map((b:BadgeInfo)=>({...b,gameId:'crossroads',gameName:'Crossroads'}));const rocket=(Array.isArray(rocketData?.badges)?rocketData.badges:[]).map((b:BadgeInfo)=>({...b,gameId:'rocket-arena',gameName:'Rocket Arena'}));const sfothMeta=(Array.isArray(sfothData?.badges)?sfothData.badges:[]).map((b:BadgeInfo)=>({...b,gameId:'sfoth',gameName:'Sword Fight on the Heights IV'}));setBadgeMeta([...cross,...rocket,...sfothMeta]);}).catch(()=>undefined); return ()=>{active=false;}; },[]);
  useEffect(()=>{ let active=true; if(!username){setSfothProfileBadgeIds([]);return ()=>{active=false;};} fetch(`/api/games/sfoth/badges?username=${encodeURIComponent(username)}`,{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(data=>{if(active)setSfothProfileBadgeIds(Array.isArray(data?.earnedBadgeIds)?data.earnedBadgeIds:[]);}).catch(()=>{if(active)setSfothProfileBadgeIds([]);}); return ()=>{active=false;}; },[username]);
  useEffect(()=>{ let active=true; if(!username){setRocketProfileBadgeIds([]);return ()=>{active=false;};} fetch(`/api/games/rocket-arena/badges?username=${encodeURIComponent(username)}`,{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(data=>{if(active)setRocketProfileBadgeIds(Array.isArray(data?.earnedBadgeIds)?data.earnedBadgeIds:[]);}).catch(()=>{if(active)setRocketProfileBadgeIds([]);}); return ()=>{active=false;}; },[username]);
  useEffect(()=>{ let active=true; if(!username){setProfileFavoriteGames([]);return ()=>{active=false;};} fetch(`/api/players/${encodeURIComponent(username)}/favorites`).then(r=>r.ok?r.json():null).then(data=>{if(active){setProfileFavoriteGames(Array.isArray(data?.favoriteGameIds)?data.favoriteGameIds:[]);setShowFavoriteGames(data?.visible!==false);}}).catch(()=>undefined); if(own && user) fetch('/api/profile/preferences',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(data=>{if(active&&data)setProfilePrefs({favoriteBadgeIds:Array.isArray(data.favoriteBadgeIds)?data.favoriteBadgeIds:[],removedBadgeIds:Array.isArray(data.removedBadgeIds)?data.removedBadgeIds:[]});}).catch(()=>undefined); return ()=>{active=false;}; },[username,own,user?.id]);
  const profileBadgeAction = async (kind:'favorite'|'delete',badgeId:string) => { try { if(kind==='delete'&&!window.confirm('Remove this badge from your inventory display?'))return; const response=await fetch(`/api/badges/${encodeURIComponent(badgeId)}${kind==='favorite'?'/favorite':'/inventory'}`,{method:kind==='favorite'?'POST':'DELETE',credentials:'same-origin'}); const data=await readPortalApiJson<{favoriteBadgeIds?:string[];removedBadgeIds?:string[];error?:string}>(response,'Badge action failed.'); setProfilePrefs(current=>({...current,favoriteBadgeIds:data.favoriteBadgeIds??(kind==='favorite'?current.favoriteBadgeIds:current.favoriteBadgeIds.filter(id=>id!==badgeId)),removedBadgeIds:data.removedBadgeIds??(kind==='delete'?[...current.removedBadgeIds,badgeId]:current.removedBadgeIds)})); setSelectedBadge(null); } catch(e){setActionError(e instanceof Error?e.message:'Badge action failed.');} };
  const invalidate = async () => { await Promise.all([queryClient.invalidateQueries({queryKey:getListFriendRequestsQueryKey()}), queryClient.invalidateQueries({queryKey:getGetPlayerProfileQueryKey()}), queryClient.invalidateQueries({queryKey:getGetPublicPlayerProfileQueryKey(selectedUsername)})]); };
  const sendRequest = async () => { if (!username) return; setActionError(''); try { await send.mutateAsync({data:{username}}); await invalidate(); } catch(e) { setActionError(e instanceof Error ? e.message : 'Friend request could not be sent.'); } };
  const incoming = (requests.data ?? []).filter(r => r.direction === 'incoming' && r.status === 'pending');
  const respondToPublicRequest = async (status: 'accepted' | 'declined') => {
    const id = publicProfile.data?.friendRequestId;
    if (!id) return;
    setActionError('');
    try {
      await respond.mutateAsync({ id, data: { status } });
      await invalidate();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Friend request could not be updated.');
    }
  };
  return <main className="portal-content profile-page">
    {own && profileLoading || publicProfile.isLoading && !own ? <div className="profile-skeleton" role="status">Loading player profile…</div> : own && !profile ? <section className="message-panel error"><h1>Profile unavailable</h1><p>{profileError || 'Your player profile could not be loaded.'}</p></section> : publicProfile.isError && !own ? <section className="message-panel error"><h1>Profile unavailable</h1><p>This player profile could not be loaded.</p></section> : viewed || own ? <>
      <section className="profile-banner" style={{backgroundImage: `linear-gradient(90deg,rgba(25,53,80,.58),rgba(25,53,80,.05)),url("${storageUrl(own ? profile?.bannerPath : viewed?.bannerPath)}")`}} aria-label="Player banner"/>
      <section className="profile-content" style={{backgroundImage: viewed?.backgroundPath ? `url("${storageUrl(viewed.backgroundPath)}")` : undefined}}>
      <div className="profile-overview"><div className="profile-avatar-wrap"><AccountCatalogAvatar username={username} appearance={viewed?.appearance}/></div><div className="profile-name"><h1>{!own && username && (social.lookups.bestFriends.has(username.toLowerCase()) ? <RelationshipIcon kind="best-friend" /> : social.lookups.friends.has(username.toLowerCase()) ? <RelationshipIcon kind="friend" /> : null)}{displayName}</h1><span>@{username}{viewed?.pronouns ? ` · ${viewed.pronouns}` : ''}</span></div><div className="profile-actions">{own ? <button className="classic-button" onClick={() => onNavigate('settings')}>Profile settings</button> : !user ? <button className="classic-button" onClick={onSignIn}>Log in to add friend</button> : publicProfile.data?.relationship === 'friends' ? <span className="relationship-pill">Friends</span> : publicProfile.data?.relationship === 'outgoing' ? <span className="relationship-pill">Request sent</span> : publicProfile.data?.relationship === 'incoming' ? <><button className="classic-button" disabled={respond.isPending || !publicProfile.data.friendRequestId} onClick={() => void respondToPublicRequest('accepted')}>{respond.isPending ? 'Responding…' : 'Accept request'}</button><button className="plain-button" disabled={respond.isPending || !publicProfile.data.friendRequestId} onClick={() => void respondToPublicRequest('declined')}>Decline</button></> : <button className="classic-button" disabled={send.isPending} onClick={() => void sendRequest()}>{send.isPending?'Sending…':'Add Friend'}</button>}{!own && !!user && !!username && (() => {
        const lower = username.toLowerCase();
        const isBlocked = social.lookups.blocked.has(lower);
        const isFriend = social.lookups.friends.has(lower);
        const isBest = social.lookups.bestFriends.has(lower);
        const isFollowing = social.lookups.following.has(lower);
        const bestPending = social.lookups.pendingBestFriend.has(lower);
        return <>
          {isFriend && !isBlocked && (isBest ? <button type="button" className="plain-button" disabled={socialBusy} onClick={() => void runSocial('remove-best-friend', username)}>Remove best friend</button> : <button type="button" className="classic-button" disabled={socialBusy || bestPending} onClick={() => void runSocial('best-friend', username)}>{bestPending ? 'Best friend request sent' : 'Make best friend'}</button>)}
          {!isBlocked && <button type="button" className="plain-button" disabled={socialBusy} onClick={() => void runSocial(isFollowing ? 'unfollow' : 'follow', username)}>{isFollowing ? 'Unfollow' : 'Follow'}</button>}
          <button type="button" className="plain-button profile-block-button" disabled={socialBusy} onClick={() => void runSocial(isBlocked ? 'unblock' : 'block', username)}>{isBlocked ? 'Unblock' : 'Block'}</button>
        </>;
      })()}</div></div>
      {socialNote && <p className={socialNote.error ? 'inline-error' : 'inline-success'} role={socialNote.error ? 'alert' : 'status'}>{socialNote.text}</p>}
      {actionError && <p className="inline-error" role="alert">{actionError}</p>}
      {own && requests.isError && <p className="inline-error" role="alert">Friend requests could not be loaded.</p>}
      {own && incoming.length > 0 && <section className="classic-panel incoming-requests"><h2>Friend Requests</h2>{incoming.map(r=><div className="incoming-row" key={r.id}><button onClick={()=>onOpenProfile(r.username)}>{r.displayName} <small>@{r.username}</small></button><button className="classic-button" disabled={respond.isPending} onClick={async()=>{setActionError('');try{await respond.mutateAsync({id:r.id,data:{status:'accepted'}});await invalidate();}catch(e){setActionError(e instanceof Error?e.message:'Could not accept request.')}}}>Accept</button><button className="plain-button" disabled={respond.isPending} onClick={async()=>{setActionError('');try{await respond.mutateAsync({id:r.id,data:{status:'declined'}});await invalidate();}catch(e){setActionError(e instanceof Error?e.message:'Could not decline request.')}}}>Decline</button></div>)}</section>}
      <section className="classic-panel profile-bio"><h2>About</h2><p>{viewed?.bio || 'This player has not written a bio yet.'}</p></section>
      {showFavoriteGames && profileFavoriteGames.length>0 && <section className="classic-panel favorite-games-section"><h2>{displayName || username}'s Favorite Games</h2><div className="favorite-game-strip">{profileFavoriteGames.includes('crossroads') && <button type="button" className="favorite-game-tile" onClick={()=>onNavigate('game-detail')}><img src={publicAssetUrl('/game/crossroads-icon.png')} alt=""/><span><strong>Crossroads</strong><small>Adventure · Brickbattle</small></span></button>}{profileFavoriteGames.includes('rocket-arena') && <button type="button" className="favorite-game-tile" onClick={()=>onNavigate('rocket-arena-detail')}><img src={publicAssetUrl('/game/Rocket-Arena-Icon.png')} alt=""/><span><strong>Rocket Arena</strong><small>Action · Brickbattle</small></span></button>}</div></section>}
      <section className="classic-panel crossroads-profile-badges"><h2>Badges</h2><p className="muted-copy">Badges you've earned across Larpblox games.</p><CrossroadsBadgeGrid badgeCatalog={ALL_BADGES} earned={[...(viewed?.crossroadsBadges ?? []), ...rocketProfileBadgeIds, ...sfothProfileBadgeIds]} horizontal statistics={badgeMeta} onSelect={id=>setSelectedBadge(badgeMeta.find(b=>b.id===id) ?? ALL_BADGES.find(b=>b.id===id) ?? null)} removed={own?profilePrefs.removedBadgeIds:[]} /></section>
      {selectedBadge && <BadgeDetailDialog badge={selectedBadge} earned={[...(viewed?.crossroadsBadges ?? []), ...rocketProfileBadgeIds, ...sfothProfileBadgeIds].includes(selectedBadge.id)} favorite={profilePrefs.favoriteBadgeIds.includes(selectedBadge.id)} canManage={own && [...(viewed?.crossroadsBadges ?? []), ...rocketProfileBadgeIds].includes(selectedBadge.id)} onClose={()=>setSelectedBadge(null)} onFavorite={()=>void profileBadgeAction('favorite',selectedBadge.id)} onDelete={()=>void profileBadgeAction('delete',selectedBadge.id)}/> }
      </section>
    </> : <section className="message-panel"><h1>Sign in to view your profile</h1><button onClick={onSignIn}>Log in</button></section>}
  </main>;
}
function Customization({ user, guestMode, profile, profileLoading, profileSaving, profileError, onSaveProfile }: Pick<PortalPagesProps,'user'|'guestMode'|'profile'|'profileLoading'|'profileSaving'|'profileError'|'onSaveProfile'>) {
  const [draft, setDraft] = useState<PlayerProfile | null>(profile);
  const [catalogLook, setCatalogLook] = useState<CatalogState | null>(null);
  const [saved, setSaved] = useState(true);
  const [saveError, setSaveError] = useState('');
  useEffect(()=>{ if(profile) { setDraft(profile); setSaved(true); } },[profile]);
  if (!user && !guestMode) return <main className="portal-content"><section className="message-panel"><h1>Sign in to edit your character</h1><p>Guest players can still join Crossroads.</p></section></main>;
  if (profileLoading) return <main className="portal-content"><div className="profile-skeleton">Loading character…</div></main>;
  if (!draft || !profile) return <main className="portal-content"><section className="message-panel error"><h1>Character could not be loaded</h1><p>{profileError || 'Try again in a moment.'}</p></section></main>;
  const set = (key: keyof PlayerProfile, value: unknown) => { setDraft(d => d ? {...d,[key]:value} : d); setSaved(false); };
  const submit = async (e:FormEvent) => {e.preventDefault(); if(!draft.displayName.trim())return; setSaveError(''); try { await onSaveProfile(defaultSave({...draft,displayName:draft.displayName.trim()})); setSaved(true); } catch (error) { setSaved(false); setSaveError(error instanceof Error ? error.message : 'Character changes could not be saved.'); }};
  return <main className="portal-content customization-page"><div className="page-title"><div><span className="eyebrow">YOUR AVATAR</span><h1>Character</h1><p>Choose a name, shape, and color.</p></div></div>
    <form className="customizer" onSubmit={submit}><aside className="customizer-preview"><h2>Preview</h2><div className="large-avatar"><CatalogAvatarPreview look={catalogLook} appearance={draft.appearance} className="character-main-avatar-preview" /></div><strong>{draft.displayName || profile.displayName}</strong><span>@{profile.username || user?.username || 'Guest'}</span></aside>
      <div className="customizer-fields"><section className="setting-section"><h2>Display name</h2><label htmlFor="display-name">Shown in the game</label><input id="display-name" value={draft.displayName} maxLength={24} onChange={e=>set('displayName',e.target.value)} required/><p className="hint">{guestMode ? 'Your guest display name is saved in this browser.' : `Account username: @${profile.username || user?.username}`}</p></section>
      <section className="setting-section"><h2>Body type</h2><div className="body-choice"><button type="button" aria-pressed={!draft.appearance.femaleBody} className={!draft.appearance.femaleBody?'chosen':''} onClick={()=>set('appearance',{...draft.appearance,femaleBody:false})}><span className="body-swatch male-swatch"/><span>Male</span></button><button type="button" aria-pressed={draft.appearance.femaleBody} className={draft.appearance.femaleBody?'chosen':''} onClick={()=>set('appearance',{...draft.appearance,femaleBody:true})}><span className="body-swatch female-swatch"/><span>Female</span></button></div></section>
      <section className="setting-section"><h2>Body colors</h2><div className="color-grid">{COLORS.map(({key,label})=><label key={key}>{label}<input aria-label={`${label} color`} type="color" value={draft.appearance[key]} onChange={e=>set('appearance',{...draft.appearance,[key]:e.target.value})}/></label>)}</div></section>
      {guestMode && <section className="setting-section"><h2>Portal theme</h2><label htmlFor="guest-theme">Choose a free theme</label><select id="guest-theme" value={draft.theme} onChange={e=>set('theme',e.target.value as PlayerProfile['theme'])}><option value="light">Light</option><option value="dark">Dark</option><option value="halloween">Halloween</option><option value="christmas">Christmas</option></select></section>}
      <div className="save-footer"><span aria-live="polite">{profileSaving?'Saving…': saved?'Changes saved':profileError||saveError||'Unsaved changes'}</span><button className="classic-button" disabled={profileSaving||!draft.displayName.trim()} type="submit">Save character</button></div></div>
    </form>
    <CharacterInventory user={user} appearance={draft.appearance} guestMode={guestMode} onCatalogStateChange={setCatalogLook}/>
  </main>;
}
function Settings({ user, profile, profileLoading, profileSaving, profileError, onSaveProfile }: Pick<PortalPagesProps,'user'|'profile'|'profileLoading'|'profileSaving'|'profileError'|'onSaveProfile'>) {
  const complete = useCompleteProfileMediaUpload();
  const [draft,setDraft]=useState<PlayerProfile|null>(profile);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState('');
  const [nameColor,setNameColor]=useState('#FFFFFF');
  const [showFavoriteGames,setShowFavoriteGames]=useState(true);
  const [preferencesSaving,setPreferencesSaving]=useState(false);
  type SeasonalThemeInfo={id:string;label:string;freeUntil:string;free:boolean;owned:boolean;available:boolean};
  const [themeInfo,setThemeInfo]=useState<{price:number;currency:number;themes:SeasonalThemeInfo[]}|null>(null);
  const loadThemeInfo=()=>{if(!user)return;fetch('/api/profile/themes',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(data=>{if(data)setThemeInfo(data);}).catch(()=>undefined);};
  useEffect(()=>{loadThemeInfo();},[user?.id,profile?.theme,profile?.crossroadsCurrency]);
  useEffect(()=>{if(profile)setDraft(profile);},[profile]);
  useEffect(()=>{if(!user)return;fetch('/api/profile/preferences',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(data=>{if(data){setNameColor(/^#[0-9a-f]{6}$/i.test(data.nameColor??'')?data.nameColor:'#FFFFFF');setShowFavoriteGames(data.showFavoriteGames!==false);}}).catch(()=>undefined);},[user?.id]);
  const savePreferences=async(partial:{nameColor?:string;showFavoriteGames?:boolean})=>{setPreferencesSaving(true);setError('');setMessage('');try{const response=await fetch('/api/profile/preferences',{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(partial)});const data=await readPortalApiJson<{nameColor?:string;showFavoriteGames?:boolean;error?:string}>(response,'Preferences could not be saved.');if(data.nameColor)setNameColor(data.nameColor);if(typeof data.showFavoriteGames==='boolean')setShowFavoriteGames(data.showFavoriteGames);setMessage('Preferences saved.');}catch(e){setError(e instanceof Error?e.message:'Preferences could not be saved.');}finally{setPreferencesSaving(false);}};
  const saveDraft=async(next:PlayerProfile)=>{await onSaveProfile(defaultSave(next));setDraft(next);};
  const upload = async (
    file: File,
    field: 'bannerPath' | 'backgroundPath' | 'deathSoundPath',
  ) => {
    if (busy) return;
    setError('');
    setMessage('');
    const isAudio = field === 'deathSoundPath';
    const contentType = uploadMimeType(file, isAudio);
    try {
      if (isAudio) {
        if (!contentType.startsWith('audio/')) {
          throw new Error('Choose a supported audio file for the death sound.');
        }
        if (file.size > 4 * 1024 * 1024) {
          throw new Error('Audio files must be 4 MB or smaller.');
        }
      } else {
        if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(contentType)) {
          throw new Error('Use a JPEG, PNG, GIF, or WebP image.');
        }
        if (file.size > 10 * 1024 * 1024) {
          throw new Error('Images must be 10 MB or smaller.');
        }
      }

      setBusy(field);
      const purpose = isAudio
        ? 'deathSound'
        : field === 'bannerPath'
          ? 'banner'
          : 'background';
      const response = await fetch('/api/storage/uploads', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': contentType,
          'X-Profile-Media-Purpose': purpose,
        },
        body: file,
      });
      const uploadResult = await response.json().catch(() => null) as
        | { objectPath?: string; error?: string }
        | null;
      if (!response.ok || !uploadResult?.objectPath) {
        throw new Error(uploadResult?.error || (response.status === 500 ? 'Profile media storage is not configured or unavailable. In Replit, create a bucket in Object Storage and set PRIVATE_OBJECT_DIR and PUBLIC_OBJECT_SEARCH_PATHS, then restart the app.' : `${isAudio ? 'Audio' : 'Image'} upload failed (${response.status}).`));
      }

      const finished = await complete.mutateAsync({
        data: { objectPath: uploadResult.objectPath, purpose } as Parameters<
          typeof complete.mutateAsync
        >[0]['data'],
      });
      if (isAudio) {
        const verified = finished as typeof finished & { duration: number | null };
        if (verified.duration === null || verified.duration >= 4) {
          throw new Error('Death sounds must be shorter than 4 seconds.');
        }
        const next = {
          ...draft!,
          deathSoundPath: verified.objectPath,
          deathSoundDuration: verified.duration,
        };
        await saveDraft(next);
        setMessage('Death sound saved.');
      } else {
        const next = { ...draft!, [field]: finished.objectPath };
        await saveDraft(next);
        setMessage('Image uploaded and saved.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload or profile save failed.');
    } finally {
      setBusy('');
    }
  };
  if(!user) return <main className="portal-content"><section className="message-panel"><h1>Sign in to manage settings</h1><p>Profile settings are available to signed-in players.</p></section></main>;
  if(profileLoading) return <main className="portal-content"><div className="profile-skeleton">Loading account settings…</div></main>;
  if(!draft) return <main className="portal-content"><section className="message-panel error"><h1>Settings unavailable</h1><p>{profileError || 'Your account settings could not be loaded.'}</p></section></main>;
  const buyTheme=async(id:string,label:string)=>{setError('');setMessage('');if(!window.confirm(`Buy the ${label} theme for ${themeInfo?.price??300} L$? It is yours to keep.`))return;try{const response=await fetch('/api/profile/themes/purchase',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({theme:id})});const data=await response.json().catch(()=>null) as {error?:string}|null;if(!response.ok)throw new Error(data?.error||'The theme could not be bought.');setMessage(`${label} theme bought.`);await saveFields({theme:id as PlayerProfile['theme']});loadThemeInfo();}catch(e){setError(e instanceof Error?e.message:'The theme could not be bought.');}};
  const saveFields=async(partial:Partial<PlayerProfile>)=>{setError('');setMessage('');const next={...draft,...partial};setDraft(next);try{await saveDraft(next);setMessage('Settings saved.');}catch(e){setError(e instanceof Error?e.message:'Settings could not be saved.');}};
  return <main className="portal-content settings-page"><div className="page-title"><div><span className="eyebrow">ACCOUNT</span><h1>Settings</h1><p>Personalize your profile and portal.</p></div></div>
    <div className="settings-layout"><nav className="settings-menu" aria-label="Settings sections"><a href="#profile-settings">Profile</a><a href="#appearance-settings">Appearance</a><a href="#media-settings">Profile media</a><a href="#social-settings">Friends &amp; blocking</a></nav>
    <form className="settings-form" onSubmit={e=>{e.preventDefault(); void saveFields({pronouns:draft.pronouns,bio:draft.bio,theme:draft.theme,maxFramerate:draft.maxFramerate});}}>
      <section id="profile-settings" className="setting-section"><h2>Profile</h2><label htmlFor="pronouns">Pronouns</label><input id="pronouns" disabled={!!busy} maxLength={40} value={draft.pronouns} onChange={e=>setDraft({...draft,pronouns:e.target.value})}/><label htmlFor="name-color">In-game chat name color</label><div className="name-color-setting"><input id="name-color" type="color" value={nameColor} disabled={preferencesSaving} onChange={e=>setNameColor(e.target.value)}/><code>{nameColor.toUpperCase()}</code><button className="plain-button" type="button" disabled={preferencesSaving} onClick={()=>void savePreferences({nameColor})}>{preferencesSaving?'Saving…':'Save color'}</button></div><label className="favorite-visibility-toggle"><input type="checkbox" checked={showFavoriteGames} disabled={preferencesSaving} onChange={e=>{setShowFavoriteGames(e.target.checked);void savePreferences({showFavoriteGames:e.target.checked});}}/> Show “Favorite Games” on my profile</label><label htmlFor="bio">Bio</label><textarea id="bio" disabled={!!busy} maxLength={500} rows={4} value={draft.bio} onChange={e=>setDraft({...draft,bio:e.target.value})}/><p className="hint">{draft.bio.length}/500 characters</p></section>
      <section id="appearance-settings" className="setting-section"><h2>Appearance</h2><p>Choose how the portal looks on this account.</p><label htmlFor="death-effect">Death animation</label><select id="death-effect" disabled={!!busy} value={draft.deathEffect ?? 'bricks'} onChange={e=>void saveFields({deathEffect:e.target.value as PlayerProfile['deathEffect']})}><option value="bricks">Classic falling-apart bricks</option><option value="collapse">Smooth collapse animation</option></select><p className="hint">This changes how your own character and other players see your death.</p><div className="theme-choice"><button type="button" disabled={!!busy} aria-pressed={draft.theme==='light'} className={draft.theme==='light'?'chosen':''} onClick={()=>void saveFields({theme:'light'})}>Light</button><button type="button" disabled={!!busy} aria-pressed={draft.theme==='dark'} className={draft.theme==='dark'?'chosen':''} onClick={()=>void saveFields({theme:'dark'})}>Dark</button>{(['christmas','halloween'] as const).map(id=>{const info=themeInfo?.themes.find(t=>t.id===id);const label=id==='christmas'?'🎄 Christmas':'🎃 Halloween';const locked=!!info&&!info.available;return <button key={id} type="button" disabled={!!busy} aria-pressed={draft.theme===id} className={draft.theme===id?`chosen ${id}-theme-choice`:`${id}-theme-choice`} onClick={()=>{if(!locked){void saveFields({theme:id});return;}void buyTheme(id,info!.label);}}>{label} <small>{locked?`Buy · ${themeInfo?.price??300} L$`:info&&info.free?'Free for now':info?.owned?'Owned':'Seasonal'}</small></button>;})}</div><p className="hint">Christmas mode is free through January 1, 2027. Halloween mode was free through November 30, 2026. After a seasonal theme's free period ends you can still buy it for {themeInfo?.price??300} L$ to keep it forever{themeInfo?`. You have ${themeInfo.currency} L$.`:'.'}</p><label htmlFor="max-framerate">Maximum framerate</label><p className="hint">Higher limits may use more system resources.</p><select id="max-framerate" disabled={!!busy} value={draft.maxFramerate ?? 60} onChange={e=>setDraft({...draft,maxFramerate:Number(e.target.value) as PlayerProfile['maxFramerate']})}><option value={0}>Unlimited</option><option value={30}>30 FPS</option><option value={60}>60 FPS</option><option value={120}>120 FPS</option><option value={240}>240 FPS</option></select></section>
      <section id="media-settings" className="setting-section"><h2>Profile media</h2><p className="hint">Images can be JPEG, PNG, GIF, or WebP; maximum 10 MB. Audio must be shorter than 4 seconds and no larger than 4 MB.</p><MediaField label="Profile banner" path={draft.bannerPath} accept="image/jpeg,image/png,image/gif,image/webp" onPick={f=>void upload(f,'bannerPath')} onRemove={()=>void saveFields({bannerPath:null})} busy={busy==='bannerPath'} disabled={!!busy && busy!=='bannerPath'}/><MediaField label="Background image or GIF" path={draft.backgroundPath} accept="image/jpeg,image/png,image/gif,image/webp" onPick={f=>void upload(f,'backgroundPath')} onRemove={()=>void saveFields({backgroundPath:null})} busy={busy==='backgroundPath'} disabled={!!busy && busy!=='backgroundPath'}/><MediaField label="Death sound" path={draft.deathSoundPath} accept={AUDIO_MIME_TYPES} onPick={f=>void upload(f,'deathSoundPath')} onRemove={()=>void saveFields({deathSoundPath:null,deathSoundDuration:null})} busy={busy==='deathSoundPath'} disabled={!!busy && busy!=='deathSoundPath'} audio/></section>
      {error&&<p className="inline-error" role="alert">{error}</p>}{message&&<p className="success-copy" role="status">{message}</p>}
      <div className="save-footer"><span>{profileSaving?'Saving profile…':''}</span><button className="classic-button" disabled={profileSaving||!!busy} type="submit">Save settings</button></div>
    </form><SocialSettings enabled={!!user} /></div></main>;
}

/** Manage best friends, followed players and blocked players from account settings. */
function SocialSettings({ enabled }: { enabled: boolean }) {
  const social = useSocial(enabled);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState('');
  const run = async (action: Parameters<typeof social.perform>[0], username: string) => {
    setBusy(`${action}:${username}`); setNote(null);
    try { setNote({ text: await social.perform(action, username), error: false }); }
    catch (error) { setNote({ text: error instanceof Error ? error.message : 'That did not work.', error: true }); }
    finally { setBusy(''); }
  };
  const row = (key: string, label: string, handle: string, actionLabel: string, action: Parameters<typeof social.perform>[0], icon?: 'friend' | 'best-friend') => (
    <li key={key} className="social-row"><span>{icon && <RelationshipIcon kind={icon} />}<strong>{label}</strong> <small>@{handle}</small></span>
      <button type="button" className="plain-button" disabled={!!busy} onClick={() => void run(action, handle)}>{busy === `${action}:${handle}` ? 'Working…' : actionLabel}</button></li>
  );
  return <section id="social-settings" className="setting-section social-settings"><h2>Friends &amp; blocking</h2>
    <p className="hint">Best friends and followed players are managed here. Blocked players cannot send you friend requests, and their chat is hidden in games.</p>
    <h3>Best friends</h3>{social.overview.bestFriends.length ? <ul className="social-list">{social.overview.bestFriends.map(p => row(`b-${p.username}`, p.displayName, p.username, 'Remove', 'remove-best-friend', 'best-friend'))}</ul> : <p className="hint">No best friends yet. Open a friend&apos;s profile and choose Make best friend.</p>}
    <h3>Following</h3>{social.overview.following.length ? <ul className="social-list">{social.overview.following.map(p => row(`f-${p.username}`, p.displayName, p.username, 'Unfollow', 'unfollow'))}</ul> : <p className="hint">You are not following anyone.</p>}
    <h3>Blocked players</h3>{social.overview.blocked.length ? <ul className="social-list">{social.overview.blocked.map(p => row(`x-${p.username}`, p.displayName, p.username, 'Unblock', 'unblock'))}</ul> : <p className="hint">You have not blocked anyone.</p>}
    {note && <p className={note.error ? 'inline-error' : 'success-copy'} role={note.error ? 'alert' : 'status'}>{note.text}</p>}
  </section>;
}
function MediaField({label,path,accept,onPick,onRemove,busy,disabled=false,audio=false}:{label:string;path:string|null;accept:string;onPick:(file:File)=>void;onRemove:()=>void;busy:boolean;disabled?:boolean;audio?:boolean}) {
  return <div className="media-field"><div><strong>{label}</strong>{path&&<span className="hint">Saved</span>}</div>{path&& (audio?<audio controls src={storageUrl(path)}/> : <img className="media-preview" src={storageUrl(path)} alt={`Saved ${label.toLowerCase()}`} onError={event=>{event.currentTarget.style.display='none';}}/>)}<div className="media-actions"><label className={`upload-button${disabled?' disabled':''}`}>{busy?'Uploading…':'Choose file'}<input type="file" accept={accept} disabled={busy||disabled} onChange={e=>{const f=e.currentTarget.files?.[0];if(f)onPick(f);e.currentTarget.value='';}}/></label>{path&&<button type="button" className="plain-button" disabled={busy||disabled} onClick={onRemove}>Remove</button>}</div></div>;
}
interface BadgePageState { badge: BadgeInfo; earned: boolean; gameId: PortalGameId }
const GAME_ROUTE: Record<PortalGameId, PortalPage> = { crossroads: 'game-detail', 'rocket-arena': 'rocket-arena-detail', sfoth: 'sfoth-detail' };

/** A badge's own page: big artwork, how to earn it, rarity numbers and the other badges from the same game. */
function BadgePage({ state, siblings, onBack, onOpenBadge }: { state: BadgePageState; siblings: BadgeInfo[]; onBack: () => void; onOpenBadge: (badge: BadgeInfo) => void }) {
  const { badge, earned, gameId } = state;
  const gameName = badge.gameName ?? (gameId === 'sfoth' ? 'Sword Fight on the Heights IV' : gameId === 'rocket-arena' ? 'Rocket Arena' : 'Crossroads');
  const reward = gameId === 'sfoth' ? (SFOTH_BADGE_REWARDS[badge.id] ?? '10 Larpbux') : undefined;
  return <main className="badge-page">
    <button type="button" className="classic-button badge-page-back" onClick={onBack}>‹ Back to {gameName}</button>
    <section className={`classic-panel badge-page-hero${earned ? ' is-earned' : ''}`}>
      <div className="badge-page-art"><BadgeArt badge={{ ...badge, gameId }} /></div>
      <div className="badge-page-copy">
        <span className="eyebrow">{gameName.toUpperCase()} BADGE</span>
        <h1>{badge.name}</h1>
        <p>{badge.description}</p>
        <div className={`badge-page-status${earned ? ' is-earned' : ''}`}>{earned ? 'You own this badge.' : 'You have not earned this badge yet.'}</div>
      </div>
    </section>
    <section className="classic-panel badge-page-stats">
      <h2>Badge details</h2>
      <dl>
        <div><dt>Game</dt><dd>{gameName}</dd></div>
        <div><dt>Rarity</dt><dd>{badge.rarityPercent !== undefined ? `${badge.rarityPercent}% of players` : 'Not enough data yet'}</dd></div>
        <div><dt>Awarded</dt><dd>{(badge.totalAwarded ?? 0).toLocaleString()} times</dd></div>
        <div><dt>Won yesterday</dt><dd>{(badge.wonYesterday ?? 0).toLocaleString()}</dd></div>
        {reward && <div><dt>Reward</dt><dd>{reward}</dd></div>}
      </dl>
      {gameId === 'sfoth' && <p className="muted-copy">{SFOTH_ALL_BADGES_REWARD}</p>}
    </section>
    {siblings.length > 1 && <section className="classic-panel badge-page-related">
      <h2>More {gameName} badges</h2>
      <div className="badge-page-related-grid">
        {siblings.filter((other) => other.id !== badge.id).map((other) => <button type="button" key={other.id} className="badge-page-related-item" onClick={() => onOpenBadge(other)} title={other.name}><span className="badge-page-related-art"><BadgeArt badge={{ ...other, gameId }} /></span><span>{other.name}</span></button>)}
      </div>
    </section>}
  </main>;
}

export function PortalPages(props: PortalPagesProps) {
  const [badgePage, setBadgePage] = useState<BadgePageState | null>(null);
  const [badgeSiblings, setBadgeSiblings] = useState<BadgeInfo[]>([]);
  const [badgeEarned, setBadgeEarned] = useState<string[]>([]);
  const openBadge = (badge: BadgeInfo, earned: boolean, gameId: PortalGameId, siblings: BadgeInfo[] = badgeSiblings, earnedIds: string[] = badgeEarned) => {
    setBadgePage({ badge: { ...badge, gameId }, earned, gameId });
    setBadgeSiblings(siblings);
    setBadgeEarned(earnedIds);
    props.onNavigate('badge-detail');
    window.scrollTo?.({ top: 0 });
  };
  const name = props.user?.username || props.user?.firstName || 'Guest';
  const selfProfile = props.page === 'profile' && !props.selectedUsername;
  const target = selfProfile ? name : props.selectedUsername;
  return <div className={`crossroads-portal ${props.profile?.theme === 'dark' ? 'portal-dark' : ''} ${props.profile?.theme === 'halloween' ? 'portal-halloween' : ''} ${props.profile?.theme === 'christmas' ? 'portal-christmas' : ''}`}>
    {props.profile?.theme === 'christmas' && <div className="xmas-decor" aria-hidden="true"><div className="xmas-snow"/><div className="xmas-tree"><i className="t1"/><i className="t2"/><i className="t3"/><i className="bulbs"/><i className="trunk"/><i className="star"/><i className="gift1"/><i className="gift2"/></div></div>}
    <Header page={props.page} user={props.user} guestMode={props.guestMode} currency={props.profile?.crossroadsCurrency ?? 0} onNavigate={props.onNavigate} onSignIn={props.onSignIn} onSignOut={props.onSignOut} onOpenProfile={props.onOpenProfile}/>
    {props.page === 'home'&&<Home {...props}/>}
    {props.page === 'games'&&<Games onNavigate={props.onNavigate}/>}
    {props.page === 'game-detail'&&<GameDetail user={props.user} profile={props.profile} onStartGame={props.onStartGame} gameTab={props.gameTab} onGameTab={props.onGameTab} onOpenBadge={openBadge}/>}
    {props.page === 'rocket-arena-detail'&&<RocketArenaDetail user={props.user} profile={props.profile} onStartGame={props.onStartGame} gameTab={props.gameTab} onGameTab={props.onGameTab} onOpenBadge={openBadge}/>}
    {props.page === 'sfoth-detail'&&<SfothDetail user={props.user} profile={props.profile} onStartGame={props.onStartGame} gameTab={props.gameTab} onGameTab={props.onGameTab} onOpenBadge={openBadge}/>}
    {props.page === 'badge-detail' && badgePage && <BadgePage state={badgePage} siblings={badgeSiblings} onBack={() => props.onNavigate(GAME_ROUTE[badgePage.gameId])} onOpenBadge={(other) => openBadge(other, badgeEarned.includes(other.id), badgePage.gameId)} />}
    {props.page === 'forums'&&<ForumPage user={props.user} onOpenProfile={props.onOpenProfile} onSignIn={props.onSignIn}/>}
    {props.page === 'home'&&<MessagesDock user={props.user} onOpenProfile={props.onOpenProfile} onSignIn={props.onSignIn}/>}
    {props.page === 'profile'&&<ProfilePage user={props.user} profile={props.profile} profileLoading={props.profileLoading} profileError={props.profileError} selectedUsername={target} onSignIn={props.onSignIn} onNavigate={props.onNavigate} onOpenProfile={props.onOpenProfile}/>}
    {props.page === 'customization'&&<Customization user={props.user} guestMode={props.guestMode} profile={props.profile} profileLoading={props.profileLoading} profileSaving={props.profileSaving} profileError={props.profileError} onSaveProfile={props.onSaveProfile}/>}
    {props.page === 'catalog'&&<CatalogPage user={props.user} appearance={props.profile?.appearance ?? undefined} guestMode={props.guestMode} onSignIn={props.onSignIn} onNavigate={props.onNavigate}/>}
    {props.page === 'settings'&&<Settings user={props.user} profile={props.profile} profileLoading={props.profileLoading} profileSaving={props.profileSaving} profileError={props.profileError} onSaveProfile={props.onSaveProfile}/>}
    <footer className="portal-footer"><span>LARPBLOX <b>2006</b></span><span>Build. Play. Make friends.</span></footer>
  </div>;
}
export default PortalPages;
