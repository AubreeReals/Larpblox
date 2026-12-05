/**
 * Polygon ("low-poly") medal art for the Crossroads and Rocket Arena badges (Update 1.8), in the same flat-shaded
 * style as the SFOTH medals. Crossroads medals sit on a shield, Rocket Arena medals on an octagon, so the games are
 * easy to tell apart at a glance. This file is plain data and has no React in it so it can be previewed on its own.
 */
export interface MedalShape { points: string; fill: string; opacity?: number }
export interface Medal { frame: 'shield' | 'octagon'; base: string; shapes: MedalShape[] }

type Pt = [number, number];
const fmt = (points: Pt[]) => points.map(([x, y]) => `${+x.toFixed(1)},${+y.toFixed(1)}`).join(' ');
const P = (points: string, fill: string, opacity?: number): MedalShape => ({ points, fill, ...(opacity === undefined ? {} : { opacity }) });
const rect = (x: number, y: number, w: number, h: number, fill: string, opacity?: number) => P(fmt([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), fill, opacity);
const circ = (cx: number, cy: number, r: number, fill: string, opacity?: number, n = 10) => P(fmt(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Pt; })), fill, opacity);
const star = (cx: number, cy: number, r: number, fill: string, inner = 0.45) => P(fmt(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * inner : r; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as Pt; })), fill);
/** Rotate (degrees) then scale then move a list of local points. */
const xf = (pts: Pt[], tx: number, ty: number, rot = 0, scale = 1): Pt[] => {
  const a = (rot * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a);
  return pts.map(([x, y]) => [tx + (x * c - y * s) * scale, ty + (x * s + y * c) * scale] as Pt);
};
const poly = (pts: Pt[], tx: number, ty: number, rot: number, scale: number, fill: string, opacity?: number) => P(fmt(xf(pts, tx, ty, rot, scale)), fill, opacity);
const blade = (tx: number, ty: number, rot = 0, scale = 1, color = '#e4e9ee', shade = '#a9b3bc'): MedalShape[] => [
  poly([[0, -28], [5, -20], [5, 12], [0, 12]], tx, ty, rot, scale, shade),
  poly([[0, -28], [-5, -20], [-5, 12], [0, 12]], tx, ty, rot, scale, color),
  poly([[-11, 12], [11, 12], [11, 16], [-11, 16]], tx, ty, rot, scale, '#e0b23a'),
  poly([[-3, 16], [3, 16], [3, 26], [-3, 26]], tx, ty, rot, scale, '#4a4f54'),
];
/** A rocket pointing up (rotate to aim it). */
const rocket = (tx: number, ty: number, rot = 0, scale = 1, body = '#f1f3f6', nose = '#e8402f', fin = '#c4281c'): MedalShape[] => [
  poly([[-9, 10], [-18, 24], [-9, 20]], tx, ty, rot, scale, fin),
  poly([[9, 10], [18, 24], [9, 20]], tx, ty, rot, scale, fin),
  poly([[0, -28], [10, -8], [10, 20], [-10, 20], [-10, -8]], tx, ty, rot, scale, body),
  poly([[0, -28], [10, -8], [10, 20], [0, 20]], tx, ty, rot, scale, '#c9d0d8'),
  poly([[0, -28], [8, -12], [-8, -12]], tx, ty, rot, scale, nose),
  poly([[-4, -2], [4, -2], [4, 6], [-4, 6]], tx, ty, rot, scale, '#6fb8ee'),
  poly([[-6, 20], [6, 20], [0, 32]], tx, ty, rot, scale, '#ffb23a'),
  poly([[-3, 20], [3, 20], [0, 27]], tx, ty, rot, scale, '#fff3b0'),
];
const bomb = (tx: number, ty: number, scale = 1): MedalShape[] => [
  circ(tx, ty + 4 * scale, 22 * scale, '#2b3036', undefined, 12),
  P(fmt(xf([[-6, -10], [4, -14], [10, -6], [2, -2], [-8, 0]], tx - 4 * scale, ty - 2 * scale, 0, scale)), '#59616b', 0.8),
  rect(tx - 5 * scale, ty - 22 * scale, 10 * scale, 7 * scale, '#8a8f95'),
  P(fmt(xf([[0, 0], [10, -8], [14, -4], [4, 6]], tx + 3 * scale, ty - 24 * scale, 0, scale)), '#c19a2a'),
  star(tx + 16 * scale, ty - 32 * scale, 8 * scale, '#ffd45c', 0.4),
];
const crosshair = (tx: number, ty: number, scale = 1, ring = '#fff', dot = '#ff4a52'): MedalShape[] => [
  circ(tx, ty, 26 * scale, ring, undefined, 12), circ(tx, ty, 20 * scale, '#c43a3a', undefined, 12),
  circ(tx, ty, 14 * scale, ring, undefined, 12), circ(tx, ty, 8 * scale, dot, undefined, 12),
  rect(tx - 1.5 * scale, ty - 32 * scale, 3 * scale, 18 * scale, '#1b2024'), rect(tx - 1.5 * scale, ty + 14 * scale, 3 * scale, 18 * scale, '#1b2024'),
  rect(tx - 32 * scale, ty - 1.5 * scale, 18 * scale, 3 * scale, '#1b2024'), rect(tx + 14 * scale, ty - 1.5 * scale, 18 * scale, 3 * scale, '#1b2024'),
];
const cloud = (tx: number, ty: number, scale = 1, fill = '#f4f8ff'): MedalShape[] => [
  circ(tx - 10 * scale, ty + 2 * scale, 10 * scale, fill, undefined, 8), circ(tx + 2 * scale, ty - 4 * scale, 13 * scale, fill, undefined, 9),
  circ(tx + 15 * scale, ty + 2 * scale, 9 * scale, fill, undefined, 8), rect(tx - 18 * scale, ty + 2 * scale, 42 * scale, 9 * scale, fill),
  rect(tx - 18 * scale, ty + 6 * scale, 42 * scale, 5 * scale, '#c9d6f5', 0.7),
];
const flame = (tx: number, ty: number, scale = 1): MedalShape[] => [
  poly([[0, -30], [14, -8], [12, 14], [0, 24], [-12, 14], [-14, -8], [-5, -14]], tx, ty, 0, scale, '#ff8a2e'),
  poly([[0, -10], [8, 4], [6, 16], [0, 20], [-6, 16], [-8, 4]], tx, ty, 0, scale, '#ffe15c'),
];
const heart = (tx: number, ty: number, scale = 1, fill = '#ff4a52'): MedalShape[] => [
  poly([[0, 26], [-26, -2], [-26, -14], [-16, -22], [-6, -22], [0, -14], [6, -22], [16, -22], [26, -14], [26, -2]], tx, ty, 0, scale, fill),
  poly([[0, 26], [26, -2], [26, -14], [16, -22], [6, -22], [0, -14]], tx, ty, 0, scale, '#c4281c', 0.55),
  poly([[-20, -14], [-12, -18], [-8, -12], [-16, -8]], tx, ty, 0, scale, '#fff', 0.5),
];
const gold = '#e0b23a';

export const CROSSROADS_MEDALS: Record<string, Medal> = {
  'first-kill': { frame: 'shield', base: '#a8322c', shapes: [...blade(48, 44, -40, 0.95), ...blade(48, 44, 40, 0.95), circ(48, 50, 6, '#ff4a52', undefined, 8)] },
  'ten-kills': { frame: 'shield', base: '#7a5a1e', shapes: [
    ...[22, 32, 42, 52].map((x) => rect(x, 24, 4, 24, '#fff3b0')), P(fmt([[18, 44], [60, 28], [62, 33], [20, 49]]), '#ffd45c'),
    ...[22, 32, 42, 52].map((x) => rect(x, 54, 4, 24, '#fff3b0')), P(fmt([[18, 74], [60, 58], [62, 63], [20, 79]]), '#ffd45c'),
    star(70, 50, 8, '#ffd45c')] },
  'first-death': { frame: 'shield', base: '#434b57', shapes: [P('28,72 28,36 36,22 60,22 68,36 68,72', '#b9c1ca'), P('48,22 60,22 68,36 68,72 48,72', '#8d97a3'), rect(44, 32, 8, 28, '#4a525c'), rect(37, 40, 22, 7, '#4a525c'), rect(22, 72, 52, 6, '#5a6a42')] },
  'battle-armor': { frame: 'shield', base: '#2f5f95', shapes: [P('30,22 40,28 56,28 66,22 72,34 66,48 62,72 34,72 30,48 24,34', '#c8d0d8'), P('48,28 56,28 66,22 72,34 66,48 62,72 48,72', '#97a3ae'), P('44,40 52,40 52,60 44,60', gold), star(48, 36, 5, '#fff3b0')] },
  'bomb-kill': { frame: 'shield', base: '#3a3f46', shapes: bomb(48, 52, 1) },
  'level-5-bot': { frame: 'shield', base: '#3f7352', shapes: [rect(46, 14, 4, 12, '#9aa6b0'), circ(48, 13, 4, '#ff4a52', undefined, 6), rect(26, 26, 44, 38, '#c8d0d8'), rect(48, 26, 22, 38, '#97a3ae'), rect(33, 36, 10, 10, '#1b2024'), rect(53, 36, 10, 10, '#1b2024'), rect(35, 38, 5, 5, '#6fe0ff'), rect(55, 38, 5, 5, '#6fe0ff'), rect(34, 54, 28, 5, '#4a525c'), rect(20, 38, 6, 14, '#9aa6b0'), rect(70, 38, 6, 14, '#9aa6b0'), star(48, 78, 7, '#ffd45c')] },
  'pussy-out': { frame: 'shield', base: '#7a4a2a', shapes: [rect(22, 20, 36, 54, '#c58a4a'), rect(36, 20, 22, 54, '#a06a30'), rect(26, 24, 28, 46, '#6a4222'), circ(50, 48, 3, '#ffd45c', undefined, 6), P('56,46 70,46 70,38 84,50 70,62 70,54 56,54', '#ff6a5a')] },
  'potential-man': { frame: 'shield', base: '#5f4585', shapes: [rect(30, 44, 40, 28, '#e9d4a8'), rect(48, 44, 22, 28, '#c9ad7a'), ...[30, 39, 48, 57].map((x, i) => rect(x, 22 + (i === 1 || i === 2 ? -2 : 4), 8, 26, '#e9d4a8')), P('68,52 82,44 84,52 72,64', '#e9d4a8'), rect(28, 68, 44, 8, '#7a5a8a'), star(48, 56, 7, '#ffd45c')] },
  'one-shot-wonder': { frame: 'shield', base: '#8a2f2f', shapes: [...crosshair(46, 48, 0.9), P('52,44 78,18 82,22 56,48', '#e0b23a'), P('78,18 86,16 84,26', '#f4f4f4')] },
  'sword-saint': { frame: 'shield', base: '#4f6b8a', shapes: [circ(48, 44, 30, '#9fc4ff', 0.35, 14), ...blade(48, 46, 0, 1.3), star(48, 18, 6, '#fff3b0')] },
  'paintball-pro': { frame: 'shield', base: '#2a5fa8', shapes: [P('48,18 56,30 70,24 66,40 80,46 66,54 72,68 56,64 48,78 40,64 24,68 30,54 16,46 30,40 26,24 40,30', '#2f8cff'), P('48,18 56,30 70,24 66,40 80,46 48,46', '#7cc0ff', 0.7), circ(48, 48, 8, '#e8f4ff', undefined, 8), circ(78, 24, 4, '#2f8cff', undefined, 6), circ(20, 70, 5, '#2f8cff', undefined, 6)] },
  'rocket-ace': { frame: 'shield', base: '#b5471a', shapes: rocket(48, 44, 38, 1.25) },
  'comeback-kid': { frame: 'shield', base: '#a82b3a', shapes: [...heart(48, 44, 1.05), rect(24, 70, 48, 8, '#2b3036'), rect(26, 72, 12, 4, '#ff4a52')] },
  avenger: { frame: 'shield', base: '#6a2f8c', shapes: [P('22,40 30,26 46,22 62,26 70,38 78,34 70,52 56,44 64,42 58,34 46,32 34,36 30,44', '#ffd45c'), P('74,56 66,70 50,74 34,70 26,58 18,62 26,44 40,52 32,54 38,62 50,64 62,60 66,52', '#ff7ad9')] },
  'double-trouble': { frame: 'shield', base: '#2c7a8a', shapes: [star(33, 40, 20, '#ffd45c'), star(63, 56, 20, '#fff3b0'), star(33, 40, 8, '#fff3b0'), star(63, 56, 8, '#ffd45c')] },
  'full-arsenal': { frame: 'shield', base: '#6a4a2a', shapes: [...blade(34, 36, 20, 0.5), ...rocket(63, 36, 0, 0.5), ...bomb(34, 68, 0.5), circ(64, 66, 10, '#2f8cff', undefined, 8), circ(61, 63, 3, '#e8f4ff', undefined, 6)] },
  guardian: { frame: 'shield', base: '#c19a2a', shapes: [P('48,14 72,24 70,54 48,80 26,54 24,24', '#fff3b0'), P('48,14 72,24 70,54 48,80', '#e9c95a'), P('48,22 64,28 62,52 48,70 34,52 32,28', '#3f6bb0'), star(48, 46, 12, '#ffd45c')] },
  skybound: { frame: 'shield', base: '#3d7ab0', shapes: [...cloud(30, 30, 0.9), ...cloud(70, 46, 0.7), rect(26, 58, 44, 20, '#9aa6b0'), rect(48, 58, 22, 20, '#7c8894'), ...[26, 38, 50, 62].map((x) => rect(x, 50, 8, 9, '#9aa6b0')), rect(42, 66, 12, 12, '#4a525c')] },
  survivor: { frame: 'shield', base: '#1d7a62', shapes: [rect(44, 12, 8, 8, '#c8d0d8'), circ(48, 50, 30, '#27d6a0', undefined, 12), circ(48, 50, 24, '#f4f7ff', undefined, 12), P('48,50 48,32 54,32 54,50', '#2b3036'), P('48,50 62,56 60,61 46,55', '#c4281c'), circ(48, 50, 3, '#2b3036', undefined, 6)] },
  'ruru-chan-slayer': { frame: 'shield', base: '#7a1f3f', shapes: [P('20,64 24,32 36,46 48,26 60,46 72,32 76,64', '#ffd45c'), P('48,26 60,46 72,32 76,64 48,64', '#e0b23a'), rect(20, 64, 56, 8, '#c4281c'), circ(36, 54, 3, '#ff4a52', undefined, 6), circ(60, 54, 3, '#6fb8ee', undefined, 6), P('24,80 74,14 80,18 30,84', '#f4f4f4')] },
  'herobrine-hunter': { frame: 'shield', base: '#2c3a2c', shapes: [P('20,32 48,18 76,32 70,38 48,28 26,38', '#9aa6b0'), P('48,18 76,32 70,38 48,28', '#6a7480'), P('45,28 51,28 55,80 41,80', '#8a5a2e'), rect(30, 62, 10, 10, '#f4f7ff'), rect(56, 62, 10, 10, '#f4f7ff'), rect(34, 65, 4, 4, '#2c8a8a'), rect(60, 65, 4, 4, '#2c8a8a')] },
};

export const ROCKET_ARENA_MEDALS: Record<string, Medal> = {
  'arena-first-ko': { frame: 'octagon', base: '#b3262a', shapes: crosshair(48, 48, 1) },
  'first-rocket-ko': { frame: 'octagon', base: '#c5581c', shapes: rocket(48, 46, 38, 1.3) },
  'arena-builder': { frame: 'octagon', base: '#8a5a3a', shapes: [rect(18, 56, 28, 14, '#d9825a'), rect(48, 56, 30, 14, '#c4683f'), rect(30, 40, 28, 14, '#c4683f'), rect(60, 40, 18, 14, '#d9825a'), rect(18, 40, 10, 14, '#d9825a'), rect(18, 24, 28, 14, '#d9825a'), rect(48, 24, 30, 14, '#c4683f'), rect(18, 72, 60, 5, '#6a4222'), P('64,16 82,34 76,40 58,22', '#e0b23a'), rect(56, 12, 10, 8, '#8a8f95')] },
  'demolition-crew': { frame: 'octagon', base: '#a83a1a', shapes: [P('48,12 56,30 76,20 66,40 84,48 66,56 76,76 56,66 48,84 40,66 20,76 30,56 12,48 30,40 20,20 40,30', '#ff8a2e'), P('48,22 54,36 68,32 60,44 72,48 60,52 66,64 54,58 48,70 42,58 30,64 36,52 24,48 36,44 28,32 42,36', '#ffe15c'), rect(14, 14, 8, 6, '#c4683f'), rect(74, 70, 9, 7, '#d9825a'), rect(70, 12, 7, 6, '#d9825a')] },
  'arena-timebomb': { frame: 'octagon', base: '#3a3f46', shapes: [...bomb(48, 54, 1.05), circ(48, 60, 11, '#f4f7ff', undefined, 10), P('48,60 48,52 51,52 51,60', '#2b3036'), P('48,60 55,63 54,66 47,63', '#c4281c')] },
  'multi-blast': { frame: 'octagon', base: '#7a2f8c', shapes: [...rocket(26, 54, -20, 0.62), ...rocket(48, 48, 0, 0.72), ...rocket(70, 54, 20, 0.62), star(48, 16, 8, '#ffd45c', 0.4)] },
  'multi-five': { frame: 'octagon', base: '#a0301a', shapes: [...[-40, -20, 0, 20, 40].flatMap((r, i) => rocket(48 + r * 0.9, 56 - (i === 2 ? 4 : i % 2 ? 0 : 3), r * 0.55, 0.5)), star(48, 14, 7, '#ffd45c', 0.4)] },
  'arena-streak': { frame: 'octagon', base: '#b5471a', shapes: [...flame(48, 52, 1.25), ...flame(24, 62, 0.55), ...flame(72, 62, 0.55)] },
  'rocket-ten': { frame: 'octagon', base: '#c19a2a', shapes: [P('26,20 70,20 66,46 58,56 38,56 30,46', '#fff3b0'), P('48,20 70,20 66,46 58,56 48,56', '#e9c95a'), P('26,24 16,24 18,38 30,44', '#e0b23a'), P('70,24 80,24 78,38 66,44', '#e0b23a'), rect(44, 56, 8, 12, '#e0b23a'), rect(30, 68, 36, 8, '#8a5a1e'), star(48, 36, 10, '#c4281c')] },
  'arena-survivor': { frame: 'octagon', base: '#1d6a8a', shapes: [P('48,14 72,24 70,54 48,80 26,54 24,24', '#bdeeff'), P('48,14 72,24 70,54 48,80', '#6fb8ee'), rect(44, 30, 8, 32, '#fff'), rect(34, 40, 28, 8, '#fff')] },
  'boots-airtime': { frame: 'octagon', base: '#c5581c', shapes: [P('32,20 52,20 52,50 72,58 72,70 28,70 28,52 32,50', '#c8d0d8'), P('52,20 52,50 72,58 72,70 52,70', '#97a3ae'), rect(28, 70, 44, 5, '#4a525c'), P('34,76 66,76 56,92 44,92', '#ffb23a'), P('42,76 58,76 52,86 48,86', '#fff3b0'), rect(32, 20, 20, 7, '#e8402f')] },
  'air-to-ground': { frame: 'octagon', base: '#3d7ab0', shapes: [...cloud(44, 22, 0.9), ...rocket(52, 56, 180, 0.95), P('28,70 40,70 40,78 48,78 34,92 20,78 28,78', '#ff5f6a')] },
};

export const LARP_MEDALS: Record<string, Medal> = { ...CROSSROADS_MEDALS, ...ROCKET_ARENA_MEDALS };
export const SHIELD_FRAME = { outer: '48,4 86,14 86,52 48,92 10,52 10,14', top: '48,4 86,14 86,40 10,40 10,14', bottom: '10,40 86,40 86,52 48,92 10,52', inner: '48,10 80,19 80,50 48,85 16,50 16,19' };
export const OCTAGON_FRAME = { outer: '30,5 66,5 91,30 91,66 66,91 30,91 5,66 5,30', top: '30,5 66,5 91,30 91,48 5,48 5,30', bottom: '5,48 91,48 91,66 66,91 30,91 5,66', inner: '32,11 64,11 85,32 85,64 64,85 32,85 11,64 11,32' };
