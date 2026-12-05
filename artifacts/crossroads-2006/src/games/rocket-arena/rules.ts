/**
 * Rocket Arena rules shared with the engine. Only the RED lava patches kill (the border ring and the four
 * centre squares); the brown floor between them, and every tower and pillar, is safe.
 * Keep in sync with api-server/src/lib/multiplayer.ts (ROCKET_ARENA_LAVA_*).
 */
export const ROCKET_ARENA_LAVA_TOP = 5.1;
export const ROCKET_ARENA_LAVA_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-256, -150, -256, 149], [-150, 256, -256, -150], [149, 256, -150, 256], [-256, 149, 149, 256],
  [32, 79, 32, 79], [-80, -33, 32, 79], [-80, -33, -80, -33], [32, 79, -80, -33],
];
export function isTouchingRocketArenaLava(x: number, feetY: number, z: number): boolean {
  return feetY <= ROCKET_ARENA_LAVA_TOP + 0.6 && ROCKET_ARENA_LAVA_RECTS.some(([minX, maxX, minZ, maxZ]) => x >= minX && x <= maxX && z >= minZ && z <= maxZ);
}
