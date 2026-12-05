/**
 * Sword Fight on the Heights IV: shared constants for the server (tool stats, weapon stands, badge ids).
 * Numbers come straight from the original SFOTH scripts. The client keeps matching display data in
 * crossroads-2006/src/games/sfoth/tools.ts.
 */
export const SFOTH_EXTRA_TOOLS = [
  "Ghostwalker", "Venomshank", "Windforce", "Firebrand", "Illumina", "Darkheart", "IceDagger",
  "ShadowSphere", "ShieldSphere", "MedKit", "Touchstone",
] as const;
export type SfothExtraTool = (typeof SFOTH_EXTRA_TOOLS)[number];

/** The seven legendary swords (picking one up the first time each life pays 3 Larpbux). */
export const SFOTH_SWORDS = ["Ghostwalker", "Venomshank", "Windforce", "Firebrand", "Illumina", "Darkheart", "IceDagger"] as const;

/** Tools that may be used in SFOTH servers (plain Sword + everything found on the map). */
export const SFOTH_ALL_TOOLS: readonly string[] = ["ClassicSword", ...SFOTH_EXTRA_TOOLS];

export interface SfothMeleeStats {
  slash: number;
  lunge: number;
  /** A second click within this many ms of the previous one becomes a lunge. */
  windowMs: number;
  /** How far (studs) the blade reaches from the wielder's centre. */
  reach: number;
}
export const SFOTH_MELEE: Record<string, SfothMeleeStats> = {
  ClassicSword: { slash: 10, lunge: 20, windowMs: 200, reach: 5.5 },
  Ghostwalker: { slash: 15, lunge: 30, windowMs: 200, reach: 5.5 },
  Venomshank: { slash: 10, lunge: 20, windowMs: 2000, reach: 7.5 },
  Windforce: { slash: 18, lunge: 36, windowMs: 200, reach: 6.5 },
  Firebrand: { slash: 12, lunge: 25, windowMs: 4000, reach: 7.5 },
  Illumina: { slash: 20, lunge: 40, windowMs: 200, reach: 5.5 },
  Darkheart: { slash: 16, lunge: 32, windowMs: 200, reach: 5.5 },
  IceDagger: { slash: 10, lunge: 15, windowMs: 200, reach: 4 },
};
export const isSfothMelee = (tool: string): boolean => tool in SFOTH_MELEE;

/** Ghostwalker gets stronger with every kill made with it (power 0-9): 15-25 slash, double for the lunge. */
export const SFOTH_GHOST_MAX_POWER = 9;
export function sfothMeleeDamage(tool: string, lunge: boolean, ghostPower = 0): number {
  const stats = SFOTH_MELEE[tool];
  if (!stats) return 0;
  if (tool === "Ghostwalker") {
    const slash = 15 + 10 * (Math.min(SFOTH_GHOST_MAX_POWER, Math.max(0, ghostPower)) / SFOTH_GHOST_MAX_POWER);
    return lunge ? slash * 2 : slash;
  }
  return lunge ? stats.lunge : stats.slash;
}

// Status effect numbers from the original scripts.
export const SFOTH_POISON_TICKS = 5;
export const SFOTH_POISON_TICK_MS = 1100;
export const SFOTH_POISON_DAMAGE = 12.5; // MaxHealth / 8
export const SFOTH_WIND_SPEED = 150;
export const SFOTH_WIND_LIFT = 30;
export const SFOTH_WIND_MS = 250;
export const SFOTH_DARKHEART_LEECH = 0.4;
export const SFOTH_ICE_ARM_MS = 3000;
export const SFOTH_ICE_FREEZE_MS = 2000;
export const SFOTH_SHADOW_MS = 6000;
export const SFOTH_SHADOW_COOLDOWN_MS = 4000;
export const SFOTH_SHIELD_MS = 8000;
export const SFOTH_SHIELD_COOLDOWN_MS = 2000;
export const SFOTH_MEDKIT_DELAY_MS = 1000;
export const SFOTH_TOUCHSTONE_COOLDOWN_MS = 10_000;
export const SFOTH_ILLUMINA_REVEAL_RADIUS = 32;
/** The map's pickups respawn together every 45 seconds (the original "Regen" model). */
export const SFOTH_REGEN_MS = 45_000;
export const SFOTH_STAND_PICKUP_RANGE = 9;

export interface SfothStand { id: string; tool: SfothExtraTool; x: number; y: number; z: number }
export const SFOTH_STANDS: readonly SfothStand[] = [
  { id: "stand-Ghostwalker", tool: "Ghostwalker", x: 382.91, y: 20.2, z: 110.6 },
  { id: "stand-ShieldSphere", tool: "ShieldSphere", x: 168.31, y: 138.8, z: 192.1 },
  { id: "stand-Venomshank", tool: "Venomshank", x: 199.91, y: 222.8, z: 43.6 },
  { id: "stand-MedKit", tool: "MedKit", x: 110.31, y: 341.1, z: 85.1 },
  { id: "stand-Windforce", tool: "Windforce", x: 101.81, y: 637.5, z: -306.5 },
  { id: "stand-Firebrand", tool: "Firebrand", x: -213.09, y: 348.8, z: -160.4 },
  { id: "stand-Illumina", tool: "Illumina", x: -454.29, y: 389.8, z: 64.6 },
  { id: "stand-ShadowSphere", tool: "ShadowSphere", x: -186.69, y: 470, z: 251.1 },
  { id: "stand-Darkheart", tool: "Darkheart", x: -175.19, y: 61, z: 210.5 },
  { id: "stand-IceDagger", tool: "IceDagger", x: 17.81, y: 249.6, z: 322.5 },
  { id: "stand-Touchstone", tool: "Touchstone", x: -196.69, y: 274.4, z: -81.9 },
];
export const SFOTH_ARMOR_STANDS: ReadonlyArray<readonly [number, number, number]> = [[1.309, 157.4, 213.599], [17.309, 285.8, -137.401]];
export const SFOTH_TOUCHSTONE_DEST = { x: 17.309, y: 95.2, z: -15.901 } as const;
/** The "reach the heights" badge plate (original BadgeAwarder). */
export const SFOTH_HEIGHTS_PLATE = { x: -421.19, y: 372.4, z: 64.1, halfX: 1, halfY: 5, halfZ: 4 } as const;

/** Badge ids (names, descriptions and icons live in sfothBadges.ts / the client). */
export const SFOTH_BADGE_IDS = [
  "first-blood", "five-kos", "twenty-kos", "hundred-kos", "triple-threat", "untouchable",
  "ghost-master", "venom-master", "wind-master", "fire-master", "light-master", "dark-master", "frost-master",
  "armed-and-dangerous", "battle-ready", "safe-and-sound", "heights-reached", "star-slayer", "shedletsky-slain", "shadow-strike",
] as const;
export type SfothBadgeId = (typeof SFOTH_BADGE_IDS)[number];
export const SFOTH_BADGE_BY_TOOL: Record<string, SfothBadgeId> = {
  Ghostwalker: "ghost-master", Venomshank: "venom-master", Windforce: "wind-master", Firebrand: "fire-master",
  Illumina: "light-master", Darkheart: "dark-master", IceDagger: "frost-master",
};
/** Catalog items unlocked by SFOTH milestones. */
export const SFOTH_REWARD_SWORD_WINGS = "back-sword-wings";
export const SFOTH_REWARD_ILLUMINA_HAIR = "hair-illumina";
export const SFOTH_REWARD_TOP_HAT = "hat-sfoth-top-hat";
export const SFOTH_HUNDRED_KOS = 100;
export const SFOTH_BADGE_LARPBUX = 10;
/** The death-plate trigger button (shared by everyone in the room; 15 s cooldown). */
export const SFOTH_PLATE_TRIGGER = { x: 104.809, y: 174.4, z: 83.599, cooldownMs: 15_000 } as const;
