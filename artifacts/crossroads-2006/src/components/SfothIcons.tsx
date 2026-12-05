import type { ReactElement } from 'react';

/**
 * Polygon ("low-poly") artwork for Sword Fight on the Heights IV: tool pictograms for the toolbar and one
 * medal per badge. Everything is drawn with flat-shaded polygons (no emoji, no raster images).
 */
const INK = '#1b2024';
const line = { stroke: INK, strokeWidth: 1.2, strokeLinejoin: 'round' as const };

interface BladeOptions { blade: string; shade: string; guard: string; grip: string; pommel: string; length?: number; width?: number; wings?: boolean; claw?: boolean }
/** A sword pointing up-right at 45 degrees, drawn from flat polygons. */
function SwordArt({ blade, shade, guard, grip, pommel, length = 26, width = 9, wings, claw }: BladeOptions) {
  const half = width / 2;
  const tip = 30 - length;
  return <g transform="rotate(45 24 24)">
    <polygon points={`24,${tip} ${24 + half},${tip + 6} ${24 + half},31 24,31`} fill={shade} {...line} />
    <polygon points={`24,${tip} ${24 - half},${tip + 6} ${24 - half},31 24,31`} fill={blade} {...line} />
    {wings
      ? <><polygon points="24,31 10,25 13,34 24,35" fill={guard} {...line} /><polygon points="24,31 38,25 35,34 24,35" fill={guard} {...line} /></>
      : claw
        ? <><polygon points="24,31 12,36 16,31 24,29" fill={guard} {...line} /><polygon points="24,31 36,36 32,31 24,29" fill={guard} {...line} /></>
        : <polygon points="13,31 35,31 35,35 13,35" fill={guard} {...line} />}
    <polygon points="21,35 27,35 27,43 21,43" fill={grip} {...line} />
    <polygon points="24,42 28,45 24,48 20,45" fill={pommel} {...line} />
  </g>;
}

function Ghostwalker() {
  return <g>
    <SwordArt blade="#f4f7ff" shade="#b7c6ea" guard="#dfe6f5" grip="#7d869d" pommel="#dfe6f5" wings />
    <polygon points="6,10 11,6 12,13 8,16" fill="#9fc4ff" opacity=".55" />
    <polygon points="38,40 43,37 44,43 40,45" fill="#9fc4ff" opacity=".55" />
  </g>;
}
function Venomshank() {
  return <g>
    <SwordArt blade="#58c46c" shade="#2b8a3f" guard="#1c5a2a" grip="#14301c" pommel="#9dff7a" length={32} claw />
    <polygon points="8,32 11,38 5,38" fill="#b6ff6a" {...line} /><polygon points="40,16 42,21 38,21" fill="#b6ff6a" {...line} />
  </g>;
}
function Windforce() {
  return <g>
    <SwordArt blade="#8fb1d9" shade="#5a7ea8" guard="#f2f6ff" grip="#2c4670" pommel="#cfe4ff" length={28} wings />
    <polygon points="4,14 16,12 10,16" fill="#cfe4ff" /><polygon points="4,22 14,20 9,24" fill="#cfe4ff" />
  </g>;
}
function Firebrand() {
  return <g>
    <SwordArt blade="#6a6a74" shade="#3f3f48" guard="#8a1c14" grip="#5a0f0f" pommel="#ff7a2a" length={28} />
    <polygon points="38,2 44,10 41,16 36,12 33,16 32,8" fill="#ff8a2e" {...line} />
    <polygon points="38,6 41,11 38,14 35,11" fill="#ffe15c" />
  </g>;
}
function Illumina() {
  return <g>
    <SwordArt blade="#f6f8fc" shade="#c0c8d8" guard="#e0b23a" grip="#3a3f4a" pommel="#ffd45c" />
    <polygon points="24,10 28,8 33,11 36,16 36,21 33,26 28,29 24,29 20,29 15,26 12,21 12,16 15,11 20,8" fill="none" stroke="#ff9a2e" strokeWidth="3" />
    <polygon points="24,10 28,8 33,11 36,16 36,21 33,26 28,29 24,29 20,29 15,26 12,21 12,16 15,11 20,8" fill="none" stroke="#ffe97a" strokeWidth="1" />
  </g>;
}
function Darkheart() {
  return <g>
    <SwordArt blade="#26262e" shade="#0e0e13" guard="#3a1020" grip="#0b0b10" pommel="#d1215a" length={27} wings />
    <polygon points="24,30 18,24 18,19 22,17 24,20 26,17 30,19 30,24" fill="#d1215a" {...line} />
  </g>;
}
function IceDagger() {
  return <g>
    <SwordArt blade="#bdeeff" shade="#7fc8e8" guard="#5fb0d4" grip="#2d5f78" pommel="#e8fbff" length={18} width={10} />
    <polygon points="38,8 41,12 38,16 35,12" fill="#e8fbff" {...line} />
  </g>;
}
function Orb({ top, left, right, ring }: { top: string; left: string; right: string; ring: string }) {
  return <g>
    <polygon points="24,6 36,12 40,24 36,36 24,42 12,36 8,24 12,12" fill={left} {...line} />
    <polygon points="24,6 36,12 40,24 24,24" fill={top} />
    <polygon points="24,24 40,24 36,36 24,42" fill={right} />
    <polygon points="24,6 12,12 8,24 24,24" fill={top} opacity=".55" />
    <polygon points="6,26 24,31 42,26 42,29 24,34 6,29" fill={ring} {...line} strokeWidth=".8" />
  </g>;
}
const ShadowSphere = () => <Orb top="#6c4ac4" left="#2a1850" right="#150a30" ring="#9b6bff" />;
const ShieldSphere = () => <Orb top="#d4f0ff" left="#7fc3ee" right="#3b7fb8" ring="#ffd45c" />;
function MedKit() {
  return <g>
    <polygon points="8,16 40,16 40,40 8,40" fill="#dcdcdc" {...line} />
    <polygon points="8,16 40,16 40,22 8,22" fill="#fafafa" />
    <polygon points="18,12 30,12 30,16 18,16" fill="#8a8f94" {...line} />
    <polygon points="21,22 27,22 27,26 31,26 31,32 27,32 27,36 21,36 21,32 17,32 17,26 21,26" fill="#d22a22" {...line} />
  </g>;
}
function Touchstone() {
  return <g>
    <polygon points="24,4 36,18 30,42 18,42 12,18" fill="#27b98a" {...line} />
    <polygon points="24,4 36,18 24,22" fill="#7fffd0" />
    <polygon points="24,4 12,18 24,22" fill="#4fe0b0" />
    <polygon points="24,22 36,18 30,42" fill="#16805f" />
    <polygon points="24,22 18,42 30,42" fill="#1c9b74" />
  </g>;
}

export const SFOTH_TOOL_ICONS: Record<string, () => ReactElement> = {
  Ghostwalker, Venomshank, Windforce, Firebrand, Illumina, Darkheart, IceDagger, ShadowSphere, ShieldSphere, MedKit, Touchstone,
};

// ---------------------------------------------------------------------------------------------
// Badge medals
// ---------------------------------------------------------------------------------------------
interface Medal { base: string; motif: () => ReactElement }
const f = (points: string, fill: string, extra: Record<string, string | number> = {}) => <polygon points={points} fill={fill} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" {...extra} />;
const Blade = ({ rotate = 0, cx = 48, cy = 48, color = '#e4e9ee', shade = '#a9b3bc', scale = 1 }: { rotate?: number; cx?: number; cy?: number; color?: string; shade?: string; scale?: number }) =>
  <g transform={`translate(${cx} ${cy}) rotate(${rotate}) scale(${scale})`}>
    {f('0,-28 5,-20 5,12 0,12', shade)}{f('0,-28 -5,-20 -5,12 0,12', color)}{f('-11,12 11,12 11,16 -11,16', '#e0b23a')}{f('-3,16 3,16 3,26 -3,26', '#4a4f54')}
  </g>;
const star = (cx: number, cy: number, r: number, fill: string) => {
  const pts = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; return `${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`; }).join(' ');
  return f(pts, fill);
};

const MEDALS: Record<string, Medal> = {
  'first-blood': { base: '#b3262a', motif: () => <g>{f('48,22 62,46 58,62 48,68 38,62 34,46', '#ff4a52')}{f('48,22 62,46 48,50', '#ff8a8f', { opacity: 0.7 })}{f('44,34 48,28 52,34 48,46', '#fff', { opacity: 0.55 })}</g> },
  'five-kos': { base: '#8a5a1e', motif: () => <g>{star(48, 48, 26, '#ffd45c')}{star(48, 48, 12, '#fff3b0')}</g> },
  'twenty-kos': { base: '#4f6b8a', motif: () => <g><Blade rotate={-42} /><Blade rotate={42} /></g> },
  'hundred-kos': { base: '#c19a2a', motif: () => <g>{f('48,40 20,24 14,36 24,48 18,60 36,56 48,60', '#fff6c8')}{f('48,40 76,24 82,36 72,48 78,60 60,56 48,60', '#e9d58a')}<Blade scale={0.8} /></g> },
  'triple-threat': { base: '#7a2f8c', motif: () => <g>{f('48,18 60,34 48,30 36,34', '#ff7ad9')}{f('48,34 62,52 48,47 34,52', '#e45bd0')}{f('48,50 64,70 48,64 32,70', '#b83aa8')}</g> },
  untouchable: { base: '#2b6b9a', motif: () => <g>{f('48,20 70,28 68,52 48,72 28,52 26,28', '#a9dcff')}{f('48,20 70,28 68,52 48,72', '#6fb8ee')}{f('40,46 46,54 58,38 54,35 46,47 43,43', '#fff')}</g> },
  'ghost-master': { base: '#5c6a8c', motif: () => <g>{f('48,20 66,30 66,66 58,60 52,68 48,62 44,68 38,60 30,66 30,30', '#f4f7ff')}{f('48,20 66,30 66,66 58,60 48,62', '#c9d6f5')}{f('39,38 45,38 45,46 39,46', INK)}{f('51,38 57,38 57,46 51,46', INK)}</g> },
  'venom-master': { base: '#2c7a3d', motif: () => <g>{f('36,22 46,22 42,58', '#e9ffe0')}{f('50,22 60,22 54,58', '#e9ffe0')}{f('48,62 55,72 48,78 41,72', '#8af26a')}</g> },
  'wind-master': { base: '#3d7ab0', motif: () => <g>{f('18,34 62,34 70,40 62,44 18,44', '#e6f4ff')}{f('26,50 70,50 78,56 70,60 26,60', '#c3e0f7')}{f('18,66 52,66 58,71 52,75 18,75', '#e6f4ff')}</g> },
  'fire-master': { base: '#b5471a', motif: () => <g>{f('48,16 66,40 62,66 48,76 34,66 30,40 40,46', '#ff8a2e')}{f('48,36 58,52 54,66 48,70 42,66 38,52', '#ffe15c')}</g> },
  'light-master': { base: '#c58a1c', motif: () => <g>{f('48,12 54,28 42,28', '#fff3b0')}{f('48,84 54,68 42,68', '#fff3b0')}{f('12,48 28,42 28,54', '#fff3b0')}{f('84,48 68,42 68,54', '#fff3b0')}{f('48,26 62,32 70,46 62,60 48,66 34,60 26,46 34,32', '#ffd45c')}{f('48,26 62,32 70,46 48,46', '#fff3b0')}</g> },
  'dark-master': { base: '#3a1a3f', motif: () => <g>{f('48,70 24,46 24,34 34,24 48,34 62,24 72,34 72,46', '#d1215a')}{f('48,34 62,24 72,34 72,46 48,46', '#ff5f8f', { opacity: 0.6 })}{f('48,70 24,46 48,46', '#8a0f3a', { opacity: 0.8 })}</g> },
  'frost-master': { base: '#2a7fa8', motif: () => <g>{f('46,14 50,14 50,82 46,82', '#e8fbff')}{f('14,46 82,46 82,50 14,50', '#e8fbff')}{f('24,24 72,72 69,75 21,27', '#bdeeff')}{f('72,24 24,72 27,75 75,27', '#bdeeff')}{f('48,36 60,48 48,60 36,48', '#9fe3ff')}</g> },
  'armed-and-dangerous': { base: '#6a4a2a', motif: () => <g><Blade rotate={-28} cy={50} scale={0.85} /><Blade rotate={28} cy={50} scale={0.85} /><Blade cy={46} /></g> },
  'battle-ready': { base: '#4a5560', motif: () => <g>{f('30,22 40,28 56,28 66,22 72,34 66,48 62,72 34,72 30,48 24,34', '#c8d0d8')}{f('48,28 56,28 66,22 72,34 66,48 62,72 48,72', '#97a3ae')}{f('44,40 52,40 52,60 44,60', '#e0b23a')}</g> },
  'safe-and-sound': { base: '#1d7a62', motif: () => <g>{f('48,14 66,34 60,76 36,76 30,34', '#27d6a0')}{f('48,14 66,34 48,40', '#a8ffe2')}{f('48,40 66,34 60,76', '#16805f')}{f('36,76 48,40 60,76', '#1fa57d')}</g> },
  'heights-reached': { base: '#5a4a8a', motif: () => <g>{f('14,72 38,30 52,52 62,38 82,72', '#d8d2f5')}{f('38,30 52,52 38,72 14,72', '#a49bd6')}{f('38,30 44,40 32,40', '#fff')}{f('62,38 62,22 72,26 62,30', '#ff5f6a')}</g> },
  'star-slayer': { base: '#a82b3a', motif: () => <g>{star(48, 46, 28, '#ffd45c')}{f('22,66 28,72 74,28 68,22', '#f4f4f4')}</g> },
  'shedletsky-slain': { base: '#7a1f1f', motif: () => <g>{f('30,56 66,56 70,64 26,64', '#8a1c14')}{f('34,26 62,26 62,56 34,56', '#c4281c')}{f('34,26 62,26 62,36 34,36', '#e0463a', { opacity: 0.7 })}{f('34,46 62,46 62,52 34,52', '#e0b23a')}</g> },
  'shadow-strike': { base: '#2c2250', motif: () => <g>{f('48,18 70,32 74,52 60,70 40,72 26,58 24,38', '#150a30')}{f('48,18 70,32 74,52 48,50', '#3b2a78')}{f('34,40 46,44 40,52 30,48', '#9b6bff')}{f('52,44 64,40 66,48 56,52', '#9b6bff')}</g> },
};

/** One badge medal as a standalone SVG. */
export function SfothBadgeIcon({ id, className = 'sfoth-badge-icon' }: { id: string; className?: string }) {
  const medal = MEDALS[id] ?? MEDALS['first-blood'];
  const Motif = medal.motif;
  return <svg className={className} viewBox="0 0 96 96" role="img" aria-label={id.replace(/-/g, ' ')}>
    <polygon points="48,4 86,26 86,70 48,92 10,70 10,26" fill={medal.base} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
    <polygon points="48,4 86,26 86,48 10,48 10,26" fill="#fff" opacity=".2" />
    <polygon points="10,48 86,48 86,70 48,92 10,70" fill="#000" opacity=".22" />
    <polygon points="48,10 80,29 80,67 48,86 16,67 16,29" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.4" />
    <Motif />
  </svg>;
}
