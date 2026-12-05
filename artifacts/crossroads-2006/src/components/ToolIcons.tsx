import { useId, type ReactElement } from 'react';
import { SFOTH_TOOL_ICONS } from './SfothIcons';

/**
 * Hand-drawn pictograms for every tool. Each icon is drawn at roughly the same
 * diagonal angle Roblox gear thumbnails used, and matches the in-game 3D model
 * (colours, parts, silhouette) so a tool is recognisable at a glance.
 */
const INK = '#1b2024';
const stroke = { stroke: INK, strokeWidth: 1.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

function Sword() {
  return <g transform="rotate(45 24 24)">
    <path d="M24 2 L28.5 8 L28.5 31 L19.5 31 L19.5 8 Z" fill="#d7dde1" {...stroke} />
    <path d="M24 2 L28.5 8 L28.5 31 L24 31 Z" fill="#aeb7bd" />
    <path d="M24 6 V29" stroke="#8d979e" strokeWidth="1.2" />
    <rect x="13.5" y="30.5" width="21" height="4.5" rx="1.6" fill="#e0b23a" {...stroke} />
    <rect x="21" y="35" width="6" height="8" rx="1.4" fill="#4a4f54" {...stroke} />
    <path d="M21.6 37h4.8M21.6 39.6h4.8" stroke="#2c3135" strokeWidth="1" />
    <circle cx="24" cy="44.4" r="2.7" fill="#e0b23a" {...stroke} />
  </g>;
}
function Slingshot() {
  return <g transform="rotate(-14 24 24)">
    <path d="M21 27 L24 25 L27 27 L27.6 42 Q24 45 20.4 42 Z" fill="#8a5a34" {...stroke} />
    <path d="M21 29 L12 9 L17.5 6.5 L25 26 Z" fill="#a06b3f" {...stroke} />
    <path d="M27 29 L36 9 L30.5 6.5 L23 26 Z" fill="#8a5a34" {...stroke} />
    <path d="M14.4 8.6 Q24 31 33.6 8.6" fill="none" stroke="#2b2b2b" strokeWidth="2.2" strokeLinecap="round" />
    <ellipse cx="24" cy="21.6" rx="3.8" ry="2.6" fill="#6b4a2f" {...stroke} />
    <circle cx="24" cy="19.4" r="2.8" fill="#aab1b6" {...stroke} />
  </g>;
}
function Superball() {
  const id = useId().replace(/:/g, '');
  return <g>
    <defs><radialGradient id={`sb${id}`} cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#ff7a6e" /><stop offset="0.45" stopColor="#d22a22" /><stop offset="1" stopColor="#7d1410" /></radialGradient></defs>
    <ellipse cx="24" cy="43.5" rx="12" ry="2.6" fill="#000" opacity=".22" />
    <circle cx="24" cy="24.5" r="16.5" fill={`url(#sb${id})`} {...stroke} />
    <path d="M9.4 21 Q24 31 38.6 21" fill="none" stroke="#7d1410" strokeWidth="1.4" opacity=".7" />
    <ellipse cx="17.2" cy="16.4" rx="5.2" ry="3.2" fill="#fff" opacity=".55" transform="rotate(-35 17.2 16.4)" />
    <path d="M40 11 q3 2 4 6M43 6 q2 1.5 3 4" fill="none" stroke="#9aa5ab" strokeWidth="1.4" strokeLinecap="round" />
  </g>;
}
function Timebomb() {
  const id = useId().replace(/:/g, '');
  return <g>
    <defs><radialGradient id={`tb${id}`} cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="#56616b" /><stop offset="0.5" stopColor="#222a31" /><stop offset="1" stopColor="#0d1114" /></radialGradient></defs>
    <circle cx="22" cy="29" r="15" fill={`url(#tb${id})`} {...stroke} />
    <rect x="17.5" y="11.5" width="9" height="6" rx="1.6" fill="#a9b3ba" {...stroke} />
    <path d="M22 11.5 Q22 6 28.5 5" fill="none" stroke="#c9a56a" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M31.5 1.5 L32.8 4.4 L36 4.8 L33.6 6.9 L34.3 10 L31.5 8.4 L28.7 10 L29.4 6.9 L27 4.8 L30.2 4.4 Z" fill="#ffb524" stroke="#d2561a" strokeWidth="1" strokeLinejoin="round" />
    <circle cx="22" cy="29" r="8.2" fill="#eef3f5" {...stroke} />
    <path d="M22 29 V23.6 M22 29 L26 31" stroke="#c4281c" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M22 21.6v1M22 35.4v1M14.6 29h1M28.4 29h1" stroke="#222a31" strokeWidth="1.2" strokeLinecap="round" />
    <ellipse cx="14.8" cy="21.6" rx="3.4" ry="2" fill="#fff" opacity=".28" transform="rotate(-40 14.8 21.6)" />
  </g>;
}
function Trowel() {
  return <g transform="rotate(42 24 24)">
    <path d="M24 2.5 L33.5 14.5 L31 24 L17 24 L14.5 14.5 Z" fill="#cfd6db" {...stroke} />
    <path d="M24 2.5 L33.5 14.5 L31 24 L24 24 Z" fill="#a4aeb5" />
    <path d="M24 6 V22" stroke="#8d979e" strokeWidth="1.1" />
    <rect x="22.6" y="24" width="2.8" height="6" fill="#58626a" {...stroke} />
    <rect x="20.2" y="29.6" width="7.6" height="3.6" rx="1.2" fill="#b6c0c6" {...stroke} />
    <rect x="20.6" y="33" width="6.8" height="11" rx="2.6" fill="#8a5a34" {...stroke} />
    <path d="M21.4 36.5h5.2M21.4 39.5h5.2" stroke="#5b3a20" strokeWidth="1" />
  </g>;
}
function Paintball() {
  return <g transform="rotate(-12 24 24)">
    <rect x="22" y="18.6" width="22" height="5.6" rx="2.6" fill="#2f7fd1" {...stroke} />
    <rect x="41" y="17.8" width="4" height="7.2" rx="1.4" fill="#aeb7bd" {...stroke} />
    <rect x="25" y="25" width="13" height="4.4" rx="2.1" fill="#c9d0d5" {...stroke} />
    <rect x="6.5" y="17" width="21" height="11.5" rx="3.4" fill="#3d444b" {...stroke} />
    <rect x="12.5" y="7" width="10.5" height="11" rx="4" fill="#f5cd30" {...stroke} />
    <circle cx="16" cy="11.6" r="1.5" fill="#c4281c" /><circle cx="19.6" cy="11" r="1.5" fill="#0d69ac" /><circle cx="17.8" cy="14.6" r="1.5" fill="#4b974b" />
    <path d="M10.6 28.5 L18.4 28.5 L17.4 40 L10 40 Z" fill="#8a5a34" {...stroke} />
    <path d="M19.6 28.8 q4 0 4 4" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="14.2" cy="22.6" r="1.4" fill="#aeb7bd" />
  </g>;
}
function RocketLauncher() {
  return <g transform="rotate(-18 24 24)">
    <rect x="3.5" y="16.5" width="34" height="13" rx="5.6" fill="#35557a" {...stroke} />
    <rect x="3.5" y="16.5" width="34" height="5" rx="2.5" fill="#5d86b3" />
    <rect x="34" y="15.4" width="5" height="15.2" rx="2" fill="#2a3036" {...stroke} />
    <path d="M38.6 18.2 L46.8 23 L38.6 27.8 Z" fill="#d7332a" {...stroke} />
    <path d="M44.2 21.5 L46.8 23 L44.2 24.5 Z" fill="#f4f6f7" />
    <rect x="1.6" y="15.4" width="5.4" height="15.2" rx="2" fill="#2a3036" {...stroke} />
    <rect x="15" y="12.4" width="7" height="4.4" rx="1.2" fill="#aeb7bd" {...stroke} />
    <path d="M18 29.5 L24 29.5 L23.4 40.5 L17.6 40.5 Z" fill="#8a5a34" {...stroke} />
    <path d="M25.6 30 q4.4 0 4.4 4.2" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
  </g>;
}
function RocketBoots() {
  const boot = (x: number, shade: string) => <g>
    <path d={`M${x} 6 H${x + 11} V25 L${x + 17} 30 V36 H${x} Z`} fill={shade} {...stroke} />
    <rect x={x - 0.6} y="5" width="12.2" height="4.4" rx="1.4" fill="#e2e7ea" {...stroke} />
    <rect x={x + 1} y="36" width="9" height="4.6" rx="1.4" fill="#aeb7bd" {...stroke} />
    <path d={`M${x + 1.6} 40.6 L${x + 5.5} 47.6 L${x + 9.4} 40.6 Z`} fill="#ff8a1f" {...stroke} strokeWidth="1.1" />
    <path d={`M${x + 3.4} 40.6 L${x + 5.5} 44.8 L${x + 7.6} 40.6 Z`} fill="#ffe15c" />
    <rect x={x + 2} y="12" width="3" height="3" rx=".8" fill="#f5cd30" />
  </g>;
  return <g>{boot(3.5, '#3d444b')}{boot(26, '#2f6fb3')}</g>;
}
function MultiLauncher() {
  const tube = (y: number) => <g>
    <rect x="6" y={y} width="32" height="8.4" rx="4" fill="#c4281c" {...stroke} />
    <rect x="6" y={y} width="32" height="3" rx="1.5" fill="#e8574c" />
    <path d={`M37.4 ${y + 1.2} L45.4 ${y + 4.2} L37.4 ${y + 7.2} Z`} fill="#f4f6f7" {...stroke} strokeWidth="1.2" />
  </g>;
  return <g transform="rotate(-15 24 24)">
    <rect x="2.2" y="8" width="9" height="30" rx="3" fill="#2a3036" {...stroke} />
    {tube(9.4)}{tube(19.8)}{tube(30.2)}
    <rect x="29.4" y="7.6" width="5" height="31" rx="2" fill="#3d444b" {...stroke} />
  </g>;
}
function Unknown() {
  return <g><rect x="9" y="9" width="30" height="30" rx="5" fill="#a77b4b" {...stroke} /><path d="M18 18.6q1-5 6-5t6 4.4q0 3-4 4.6-2 .8-2 3.4M24 33.4v.6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" /></g>;
}

const ICONS: Record<string, () => ReactElement> = {
  ClassicSword: Sword, Slingshot, Superball, ClassicTimebomb: Timebomb, ClassicTrowel: Trowel,
  PaintballGun: Paintball, RocketLauncher, RocketBoots, MultiLauncher,
  ...SFOTH_TOOL_ICONS,
};

export default function ToolIcon({ tool, className = 'tool-icon' }: { tool: string; className?: string }) {
  const Icon = ICONS[tool] ?? Unknown;
  return <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false"><Icon /></svg>;
}
