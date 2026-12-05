import { useId, type ReactNode } from 'react';
import ToolIcon from './ToolIcons';

/**
 * Artwork for every profile icon. Tool icons reuse the same pictograms as the in-game toolbar so an icon
 * named "Sword" actually shows the Sword. Everything is drawn in a 64 x 64 tile.
 */
const TOOL_ICON_IDS: Record<string, { tool: string; from: string; to: string }> = {
  'icon-sword': { tool: 'ClassicSword', from: '#2b3544', to: '#5f7391' },
  'icon-slingshot': { tool: 'Slingshot', from: '#3d2f22', to: '#8a6a45' },
  'icon-superball': { tool: 'Superball', from: '#2a3442', to: '#4d6280' },
  'icon-paintball-gun': { tool: 'PaintballGun', from: '#17293a', to: '#3b6a97' },
  'icon-trowel': { tool: 'ClassicTrowel', from: '#343f4a', to: '#7e6a52' },
  'icon-rocket-launcher': { tool: 'RocketLauncher', from: '#2d3a45', to: '#6d8794' },
  'icon-time-bomb': { tool: 'ClassicTimebomb', from: '#2f3640', to: '#576577' },
  'icon-rocket-boots': { tool: 'RocketBoots', from: '#27354d', to: '#5a78a8' },
  'icon-multi-launcher': { tool: 'MultiLauncher', from: '#3a2b2f', to: '#8b4a4f' },
};

export const PROFILE_ICON_LABELS: Record<string, string> = {
  'icon-player-avatar': 'Player Avatar', 'icon-larpblox': 'Larpblox Logo', 'icon-email-replit': 'Account Profile', 'icon-rich': 'I am Rich',
  'icon-fried-chicken': 'I Heart Fried Chicken', 'icon-fumo': 'Fumo Icon', 'icon-fire-ring': 'Fire Ring', 'icon-sword': 'Sword', 'icon-slingshot': 'Slingshot',
  'icon-superball': 'Super Ball', 'icon-paintball-gun': 'Paintball Gun', 'icon-trowel': 'Trowel', 'icon-rocket-launcher': 'Rocket Launcher',
  'icon-time-bomb': 'Time Bomb', 'icon-rocket-boots': 'Rocket Boots', 'icon-multi-launcher': 'Multi-Launcher', 'icon-bsod': 'Blue Screen of Death',
};

export default function ProfileIconArt({ iconId, className = 'profile-icon-art' }: { iconId: string; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const tool = TOOL_ICON_IDS[iconId];
  const tile = (from: string, to: string, children: ReactNode) => (
    <svg className={className} viewBox="0 0 64 64" role="img" aria-label={PROFILE_ICON_LABELS[iconId] ?? 'Profile icon'}>
      <defs><linearGradient id={`g${uid}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>
      <rect x="1.5" y="1.5" width="61" height="61" rx="9" fill={`url(#g${uid})`} stroke="#ffffff" strokeWidth="3" />
      {children}
    </svg>
  );
  if (tool) {
    return tile(tool.from, tool.to, <g transform="translate(6 6) scale(0.75)"><ToolIcon tool={tool.tool} className="profile-icon-art__tool" /></g>);
  }
  switch (iconId) {
    case 'icon-larpblox':
      return tile('#ab7ce2', '#563092', <g><path d="M32 10 L54 52 H10 Z" fill="#ffffff" opacity=".18" /><text x="32" y="46" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="800" fontSize="40" fill="#fff">L</text></g>);
    case 'icon-email-replit':
      return tile('#f6f7fa', '#cfd5e4', <g><rect x="11" y="18" width="42" height="29" rx="3" fill="#fff" stroke="#4e4b75" strokeWidth="3" /><path d="M12 20 L32 36 L52 20" fill="none" stroke="#4e4b75" strokeWidth="3" strokeLinejoin="round" /><circle cx="48" cy="46" r="9" fill="#f26207" stroke="#fff" strokeWidth="2" /><path d="M44 46 h8 m-3 -3 l3 3 l-3 3" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></g>);
    case 'icon-rich':
      return tile('#ffe87a', '#d99a00', <g><text x="32" y="46" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="800" fontSize="42" fill="#2a8a3e" stroke="#14592a" strokeWidth="1">$</text>{[[14, 18], [50, 20], [16, 50], [51, 48]].map(([x, y], i) => <text key={i} x={x} y={y} textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="13" fill="#2a8a3e" opacity=".8">$</text>)}</g>);
    case 'icon-fried-chicken':
      return tile('#ffb347', '#d9661f', <g><path d="M22 14 C36 10 50 20 46 34 C43 44 34 46 28 42 L20 50 C17 53 12 51 13 47 L18 38 C12 30 14 18 22 14 Z" fill="#c9832c" stroke="#7a4a14" strokeWidth="2.5" strokeLinejoin="round" /><path d="M24 20 C32 17 40 22 40 30" fill="none" stroke="#f0b862" strokeWidth="3" strokeLinecap="round" /><path d="M46 44 c-2 -4 -8 -3 -8 1 c0 4 8 8 8 8 s8 -4 8 -8 c0 -4 -6 -5 -8 -1z" fill="#e8344f" stroke="#fff" strokeWidth="1.5" /></g>);
    case 'icon-fumo':
      return tile('#f7d6e4', '#e79ec0', <g><ellipse cx="32" cy="34" rx="22" ry="19" fill="#f6e7d9" stroke="#b78e7a" strokeWidth="2.5" /><path d="M13 30 C14 14 50 14 51 30 C44 22 20 22 13 30Z" fill="#a8573a" /><g fill="none" stroke="#2a2430" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 33 v6 q0 4 4 4 h2 q4 0 4 -4 v-6" /><path d="M35 33 v6 q0 4 4 4 h2 q4 0 4 -4 v-6" /><path d="M29 49 l3 3 l3 -3" strokeWidth="2.6" /></g><ellipse cx="15" cy="45" rx="4.5" ry="2.6" fill="#f28aa5" opacity=".7" /><ellipse cx="49" cy="45" rx="4.5" ry="2.6" fill="#f28aa5" opacity=".7" /></g>);
    case 'icon-fire-ring':
      return tile('#2a0f0f', '#661a10', <g><circle cx="32" cy="34" r="17" fill="none" stroke="#ff7c18" strokeWidth="8" /><circle cx="32" cy="34" r="17" fill="none" stroke="#ffd84a" strokeWidth="3" /><path d="M22 20 c-3 -6 2 -9 2 -13 c5 3 7 8 4 13 z M36 18 c-2 -5 4 -8 3 -12 c6 3 7 9 3 12 z M48 24 c-1 -4 3 -6 3 -9 c4 3 4 7 1 9 z" fill="#ff9a2a" stroke="#ffd84a" strokeWidth="1.5" strokeLinejoin="round" /></g>);
    case 'icon-bsod':
      return (
        <svg className={className} viewBox="0 0 64 64" role="img" aria-label="Blue Screen of Death">
          <rect x="1.5" y="1.5" width="61" height="61" rx="9" fill="#0000aa" stroke="#ffffff" strokeWidth="3" />
          <rect x="18" y="12" width="28" height="7" fill="#aaaaaa" /><text x="32" y="18" textAnchor="middle" fontFamily="'Courier New', monospace" fontWeight="700" fontSize="7" fill="#0000aa">Windows</text>
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x="8" y={25 + i * 6.5} width={[48, 40, 46, 30, 34][i]} height="2.6" fill="#ffffff" />)}
          <text x="32" y="59" textAnchor="middle" fontFamily="'Courier New', monospace" fontSize="6" fill="#fff">press any key_</text>
        </svg>
      );
    default:
      return tile('#6f42a4', '#b78bd7', <text x="32" y="44" textAnchor="middle" fontFamily="Arial, sans-serif" fontWeight="800" fontSize="34" fill="#fff">☺</text>);
  }
}
