export const DODGE_TEAPOTS_MAPS = [
  'Classic', 'Plaza', 'Courtyards', 'Bridgeway', 'Ruins',
  'Steps', 'Islands', 'Corridors', 'Towers', 'Arena',
] as const;

export const DODGE_TEAPOTS_ROUND_SECONDS = 15 * 60;
export const DODGE_TEAPOTS_LEVEL_START = 3;
export const DODGE_TEAPOTS_LEVEL_GAIN = 2;
export const DODGE_TEAPOTS_LEVEL_DECAY_SECONDS = 30;
export const DODGE_TEAPOTS_SERVER_SIZE = 20;

export type TeapotVariant = 'normal' | 'ghost' | 'metal' | 'neon' | 'bouncy' | 'giant';

export const TEAPOT_VARIANTS: Record<TeapotVariant, {
  color: number;
  damage: number;
  scale: number;
  gravity: number;
  bounce: number;
  ghost?: boolean;
  neon?: boolean;
}> = {
  normal: { color: 0xd52f36, damage: 35, scale: 1, gravity: 1, bounce: 0 },
  ghost: { color: 0xbce9fb, damage: 20, scale: 1, gravity: 0.62, bounce: 0, ghost: true },
  metal: { color: 0x9aa5ae, damage: 60, scale: 1.08, gravity: 1.45, bounce: 0 },
  neon: { color: 0x42f37c, damage: 30, scale: 1, gravity: 1, bounce: 0, neon: true },
  bouncy: { color: 0xffc837, damage: 25, scale: 0.95, gravity: 0.88, bounce: 0.68 },
  giant: { color: 0x7938a8, damage: 100, scale: 2, gravity: 1.15, bounce: 0 },
};
