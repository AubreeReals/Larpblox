/**
 * SFOTH rules shared with the engine. Keep in sync with api-server/src/lib/multiplayer.ts (SFOTH_* constants).
 */
export const SFOTH_ROOM_PREFIX = 'SF';
/** The SafePlate protects everyone within this distance of its centre (original: 64 studs). */
export const SFOTH_SAFE_RADIUS = 64;
export const SFOTH_LAUNCH_SPEED = 200;
export const SFOTH_LAUNCH_TIME = 0.2;
/** Vortex: touching it teleports you next to the far vortex, then carries you to the top of the tallest tower. */
export const SFOTH_VORTEX_TARGET: readonly [number, number, number] = [17, 512, -14];
export const SFOTH_VORTEX_CARRY_SECONDS = 3;
export const SFOTH_SKY_TOP = 0xc9501a;
export const SFOTH_SKY_MID = 0xf28a22;
export const SFOTH_SKY_BOTTOM = 0xffe45e;
export const SFOTH_FOG = 0xffd85c;
