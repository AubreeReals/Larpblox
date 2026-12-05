import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, Server } from "node:http";
import {
  db,
  badgeAwardsTable,
  gameStatsTable,
  gameVisitorsTable,
  friendRequestsTable,
  playerProfilesTable,
  privateServerInvitesTable,
  privateServersTable,
} from "@workspace/db";
import type { AuthUser, PlayerAppearance } from "@workspace/api-zod";
import { CATALOG_ITEM_BY_ID, DEFAULT_OWNED_CATALOG_ITEMS } from "@workspace/catalog/items";
import { and, eq, or, sql } from "drizzle-orm";
import { z } from "zod";
import { WebSocket, WebSocketServer } from "ws";
import { getSession } from "./auth";
import { logger } from "./logger";
import {
  SFOTH_ARMOR_STANDS, SFOTH_BADGE_BY_TOOL, SFOTH_BADGE_IDS, SFOTH_BADGE_LARPBUX, SFOTH_DARKHEART_LEECH, SFOTH_EXTRA_TOOLS,
  SFOTH_GHOST_MAX_POWER, SFOTH_HEIGHTS_PLATE, SFOTH_HUNDRED_KOS, SFOTH_ICE_ARM_MS, SFOTH_ICE_FREEZE_MS, SFOTH_MEDKIT_DELAY_MS, SFOTH_MELEE,
  SFOTH_PLATE_TRIGGER, SFOTH_POISON_DAMAGE, SFOTH_POISON_TICK_MS, SFOTH_POISON_TICKS, SFOTH_REGEN_MS, SFOTH_REWARD_ILLUMINA_HAIR,
  SFOTH_REWARD_SWORD_WINGS, SFOTH_REWARD_TOP_HAT, SFOTH_SHADOW_COOLDOWN_MS, SFOTH_SHADOW_MS, SFOTH_SHIELD_COOLDOWN_MS,
  SFOTH_SHIELD_MS, SFOTH_STAND_PICKUP_RANGE, SFOTH_STANDS, SFOTH_SWORDS, SFOTH_TOUCHSTONE_COOLDOWN_MS, SFOTH_TOUCHSTONE_DEST,
  SFOTH_WIND_LIFT, SFOTH_WIND_MS, SFOTH_WIND_SPEED, isSfothMelee, sfothMeleeDamage, type SfothBadgeId,
} from "./sfothData";
import { SFOTH_BADGES } from "./sfothBadges";
import { buildSfothNav, launchHeightAt, loadSfothPlace, type SfothNav } from "./sfothNav";
import { buildGameNav, linkBetween, type GameNav, type NavLink } from "./gameNav";

const MAX_PLAYERS = 10;
const MAX_CHAT_MESSAGES = 40;
const TOOLS = [
  "ClassicSword",
  "Slingshot",
  "Superball",
  "ClassicTimebomb",
  "ClassicTrowel",
  "PaintballGun",
  "RocketLauncher",
  "RocketBoots",
  "MultiLauncher",
  ...SFOTH_EXTRA_TOOLS,
] as const;
const MULTI_LAUNCHER_DAMAGE = 24;
const MULTI_LAUNCHER_COOLDOWN_MS = 12_000;
const MAX_TOOL_DAMAGE: Record<(typeof TOOLS)[number], number> = {
  ClassicSword: 60,
  Slingshot: 18,
  Superball: 40,
  ClassicTimebomb: 100,
  ClassicTrowel: 0,
  PaintballGun: 9,
  RocketLauncher: 100,
  RocketBoots: 0,
  MultiLauncher: MULTI_LAUNCHER_DAMAGE,
  // SFOTH melee damage is computed by the server (sfothData.ts); these caps only bound client claims.
  Ghostwalker: 50, Venomshank: 20, Windforce: 36, Firebrand: 25, Illumina: 40, Darkheart: 32, IceDagger: 15,
  ShadowSphere: 0, ShieldSphere: 0, MedKit: 0, Touchstone: 0,
};
import { ROCKET_ARENA_BADGES, ROCKET_ARENA_SKY_Y } from "./rocketArenaBadges";
// Rocket Arena kill streaks, per player id (reset when that player is knocked out).
const rocketArenaKillStreaks = new Map<string, number>();
// Public Rocket Arena servers are RA-PB-<n>; private Rocket Arena servers are RA-<8 hex>. Both must count as Rocket Arena
// (previously private ones were treated as Crossroads: wrong map for bots, wrong tool allow-list, wrong rocket rules).
const isRocketArenaRoom = (roomCode: string | null): boolean => typeof roomCode === "string" && /^RA-(?:PB-[1-9][0-9]*|[A-F0-9]{8})$/.test(roomCode);
// Sword Fight on the Heights IV servers are SF-PB-<n> (public) and SF-<8 hex> (private).
const isSfothRoom = (roomCode: string | null): boolean => typeof roomCode === "string" && /^SF-(?:PB-[1-9][0-9]*|[A-F0-9]{8})$/.test(roomCode);
/** Crossroads-only rules (its badges, rewards and hazards) apply to neither Rocket Arena nor SFOTH. */
const isCrossroadsRoom = (roomCode: string | null): boolean => !isRocketArenaRoom(roomCode) && !isSfothRoom(roomCode);
// SFOTH world data copied from public/game/sfoth-place.json (features.safePlate / features.healPads).
const SFOTH_SAFE_PLATE = { x: 17.309, y: 95.2, z: -15.901, half: 32, radius: 64 } as const;
const SFOTH_HEAL_PADS: ReadonlyArray<readonly [number, number, number]> = [[-165.69, 204.4, 197.1], [-106.69, 256, -11.9], [153.31, 247.6, -13.9]];
const SFOTH_HEAL_COOLDOWN_MS = 25_000;
/** Status effects broadcast with a player (timestamps are server epoch ms; gh is Ghostwalker power 0-9). */
interface SfothFx { inv?: number; sh?: number; fr?: number; po?: number; gh?: number }
const sfothNavGraph: SfothNav | null = (() => {
  try { const place = loadSfothPlace(); return place ? buildSfothNav(place) : null; }
  catch (error) { logger.warn({ err: error }, "Could not build the SFOTH route graph"); return null; }
})();
// SFOTH Battle Armor pickups (features.armorStands). Claiming near either one gives the room-wide armor.
const SFOTH_ARMOR_POINTS: ReadonlyArray<readonly [number, number, number]> = [[1.309, 157.4, 213.599], [17.309, 285.8, -137.401]];
const isPersistentPrivateServerCode = (roomCode: string | null): roomCode is string => typeof roomCode === "string" && /^(XR|RA|SF)-[A-F0-9]{8}$/.test(roomCode);

const appearanceSchema = z.object({
  femaleBody: z.boolean(),
  headColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  torsoColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  leftArmColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  rightArmColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  leftLegColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  rightLegColor: z.string().regex(/^#[0-9a-f]{6}$/i),
});

const clientPlayerStateSchema = z.object({
  x: z.number().finite().min(-1000).max(1000),
  y: z.number().finite().min(-100).max(2500),
  z: z.number().finite().min(-1000).max(1000),
  yaw: z.number().finite().min(-1000).max(1000),
  tool: z.enum(TOOLS),
  health: z.number().finite().min(0).max(1000),
  armor: z.boolean(),
  moving: z.boolean(),
  attacking: z.boolean(),
  swordLunging: z.boolean().optional(),
  emoting: z.boolean().optional(),
  emoteId: z.string().regex(/^emote-[a-z0-9-]+$/).max(90).nullable().optional(),
});

const playerStateSchema = clientPlayerStateSchema.extend({
  kos: z.number().int().min(0).max(1_000_000),
  deaths: z.number().int().min(0).max(1_000_000),
});

const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), state: clientPlayerStateSchema }),
  z.object({ type: z.literal("equip"), tool: z.enum(TOOLS) }),
  z.object({ type: z.literal("world-heal") }),
  z.object({ type: z.literal("sfoth-pickup"), standId: z.string().max(60) }),
  z.object({ type: z.literal("sfoth-use"), tool: z.enum(TOOLS) }),
  z.object({ type: z.literal("sfoth-plates") }),
  z.object({ type: z.literal("self-damage"), damage: z.number().finite().min(1).max(200), reason: z.enum(["fall", "hazard", "lava"]) }),
  z.object({
    type: z.literal("explosion"),
    explosion: z.object({
      x: z.number().finite().min(-1000).max(1000),
      y: z.number().finite().min(-100).max(2500),
      z: z.number().finite().min(-1000).max(1000),
      radius: z.number().finite().min(1).max(14),
      damage: z.number().finite().min(1).max(100),
      kind: z.enum(["rocket", "timebomb"]),
      projectileId: z.string().uuid(),
    }),
  }),
  z.object({ type: z.literal("chat"), text: z.string().max(280) }),
  z.object({
    type: z.literal("projectile"),
    projectile: z.object({
      id: z.string().uuid().optional(),
      kind: z.enum(["rocket", "pellet", "paintball", "superball", "timebomb"]),
      position: z.tuple([
        z.number().finite().min(-1000).max(1000),
        z.number().finite().min(-100).max(2500),
        z.number().finite().min(-1000).max(1000),
      ]),
      velocity: z.tuple([
        z.number().finite().min(-300).max(300),
        z.number().finite().min(-300).max(300),
        z.number().finite().min(-300).max(300),
      ]),
      damage: z.number().finite().min(0).max(100),
      duration: z.number().finite().min(0.1).max(10),
      color: z.number().int().min(0).max(0xffffff).optional(),
    }),
  }),
  z.object({
    type: z.literal("trowel-wall"),
    wall: z.object({
      x: z.number().finite().min(-1000).max(1000),
      y: z.number().finite().min(-100).max(2500),
      z: z.number().finite().min(-1000).max(1000),
      yaw: z.number().finite().min(-1000).max(1000),
      color: z.number().int().min(0).max(0xffffff),
      clientId: z.string().max(120).optional(),
    }),
  }),
  z.object({
    type: z.literal("paint-splat"),
    splat: z.object({
      x: z.number().finite().min(-1000).max(1000),
      y: z.number().finite().min(-100).max(2500),
      z: z.number().finite().min(-1000).max(1000),
      nx: z.number().finite().min(-1).max(1),
      ny: z.number().finite().min(-1).max(1),
      nz: z.number().finite().min(-1).max(1),
      color: z.number().int().min(0).max(0xffffff),
      targetId: z.string().uuid().optional(),
      surfacePath: z.string().max(500).optional(),
      projectileId: z.string().uuid(),
    }),
  }),
  z.object({
    type: z.literal("world-damage"),
    damage: z.object({
      x: z.number().finite().min(-1000).max(1000),
      y: z.number().finite().min(-100).max(2500),
      z: z.number().finite().min(-1000).max(1000),
      radius: z.number().finite().min(1).max(20),
    }),
  }),
  z.object({
    type: z.literal("hit"),
    targetId: z.string().uuid(),
    damage: z.number().finite().min(1).max(100),
    weapon: z.enum(TOOLS).optional(),
    /** SFOTH melee: true when this swing was a lunge. */
    lunge: z.boolean().optional(),
    projectileId: z.string().uuid().optional(),
    impactPosition: z.tuple([
      z.number().finite().min(-1000).max(1000),
      z.number().finite().min(-100).max(2500),
      z.number().finite().min(-1000).max(1000),
    ]).optional(),
  }),
  z.object({ type: z.literal("claim-armor") }),
  z.object({ type: z.literal("reset") }),
  z.object({
    type: z.literal("respawn"),
    position: z.object({
      x: z.number().finite().min(-1000).max(1000),
      y: z.number().finite().min(-100).max(2500),
      z: z.number().finite().min(-1000).max(1000),
      yaw: z.number().finite().min(-1000).max(1000),
    }),
  }),
  z.object({
    type: z.literal("admin-command"),
    command: z.enum(["noclip", "spawn-bot", "freeze-bots", "unfreeze-bots", "remove-bots", "kick", "kill", "explode", "walkspeed", "jumpheight", "toolcooldown", "heal", "bring", "killall", "weapon-giver", "transparency", "set-health"]),
    targetId: z.string().min(1).max(120).optional(),
    botName: z.string().min(1).max(80).optional(),
    botLevel: z.number().int().min(1).max(6).optional(),
    value: z.number().finite().optional(),
    enabled: z.boolean().optional(),
    tool: z.enum(TOOLS).optional(),
  }),
]);

type PlayerState = z.infer<typeof playerStateSchema>;

interface PublicPlayer {
  id: string;
  username: string | null;
  displayName: string;
  guest: boolean;
  appearance: PlayerAppearance;
  state: PlayerState;
  spawnProtectionEndsAt?: number;
  fx?: SfothFx;
  catalogAppearance?: {
    equipped: Record<string, string | string[] | null>;
    accessoryColors: Record<string, string>;
    ownedItems?: string[];
  };
  isBot?: boolean;
  botLevel?: number;
  gender?: "male" | "female";
  currency?: number;
  badges?: string[];
  nameColor?: string;
  deathEffect?: string;
  deathSoundPath?: string | null;
}

interface ChatMessage {
  id: string;
  authorId: string;
  author: string;
  text: string;
  authorColor?: string;
  sentAt: number;
}

interface Connection {
  /** SFOTH: true while the SafePlate ForceField is active for this player. */
  sfothSafeShield?: boolean;
  /** SFOTH: timestamp before which another heal-pad heal is refused. */
  sfothNextHealAt?: number;
  socket: WebSocket;
  player: PublicPlayer;
  authenticated: boolean;
  isAlive: boolean;
  lastChatAt: number;
  lastHitAt: number;
  lastProjectileAt: number;
  lastMultiLauncherBurstAt: number;
  nextMultiLauncherAt: number;
  multiLauncherBurstShots: number;
  lastWorldDamageAt: number;
  lastWallAt: number;
  lastPaintAt: number;
  lastExplosionAt: number;
  roomCode: string | null;
  userId: string | null;
  stolenKills: number;
  lastRegenAt: number;
  lastDamageAt: number;
  lifeStartedAt: number;
  kosThisLife: number;
  weaponKOs: Record<string, number>;
  koWeapons: string[];
  reachedSkybound: boolean;
  adminAccess: "moderator" | "server-owner" | null;
  adminGrantedTool: (typeof TOOLS)[number] | null;
  adminSettings: { noclip: boolean; walkSpeed: number; jumpHeight: number; toolCooldownMultiplier: number };
}

interface PrivateServerControls {
  kickMember: (roomCode: string, userId: string, reason: string) => void;
  shutdown: (roomCode: string, reason: string) => void;
}

let activePrivateServerControls: PrivateServerControls | null = null;

export function kickPrivateServerMember(
  roomCode: string,
  userId: string,
  reason: string,
): void {
  activePrivateServerControls?.kickMember(roomCode, userId, reason);
}

export function shutdownPrivateServer(roomCode: string, reason: string): void {
  activePrivateServerControls?.shutdown(roomCode, reason);
}

const DEFAULT_APPEARANCE: PlayerAppearance = {
  femaleBody: false,
  headColor: "#F5CD30",
  torsoColor: "#0D69AC",
  leftArmColor: "#F5CD30",
  rightArmColor: "#F5CD30",
  leftLegColor: "#287F47",
  rightLegColor: "#287F47",
};

const guestNames = [
  "Guest-Maple",
  "Guest-Copper",
  "Guest-Comet",
  "Guest-Pixel",
  "Guest-Summit",
  "Guest-Rocket",
  "Guest-Quartz",
  "Guest-Cobalt",
];

function isSameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const forwardedHost = request.headers["x-forwarded-host"];
  const expectedHost = (Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost
  )
    ?.split(",")[0]
    ?.trim();
  const host = expectedHost ?? request.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function getCookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const cookie of header.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function makeInitialState(): PlayerState {
  return {
    x: 0,
    y: 20,
    z: 0,
    yaw: 0,
    tool: "ClassicSword",
    health: 100,
    kos: 0,
    deaths: 0,
    armor: false,
    moving: false,
    attacking: false,
    emoting: false,
  };
}

const CATALOG_DEATH_EFFECTS: Record<string, string> = {
  "death-ragdoll": "ragdoll",
  "death-fade-out": "fade",
  "death-explosion": "explosion",
  "death-solidification": "solidification",
  "death-ascension": "ascension",
  "death-minecraft": "minecraft",
};

function resolveCatalogDeathEffect(equippedRaw: unknown, ownedRaw: unknown, fallback = "bricks"): string {
  if (!equippedRaw || typeof equippedRaw !== "object" || Array.isArray(equippedRaw)) return fallback;
  const itemId = (equippedRaw as Record<string, unknown>).death;
  const owned = Array.isArray(ownedRaw) ? ownedRaw : [];
  if (typeof itemId !== "string" || !owned.includes(itemId) || CATALOG_ITEM_BY_ID.get(itemId)?.slot !== "death") return fallback;
  return CATALOG_DEATH_EFFECTS[itemId] ?? fallback;
}

async function getAppearance(user: AuthUser): Promise<{
  displayName: string;
  appearance: PlayerAppearance;
  currency: number;
  badges: string[];
  nameColor: string;
  deathEffect: string;
  deathSoundPath: string | null;
  catalogAppearance: { equipped: Record<string, string | string[] | null>; accessoryColors: Record<string, string>; ownedItems: string[] };
}> {
  await db
    .insert(playerProfilesTable)
    .values({
      userId: user.id,
      displayName: user.firstName ?? user.username ?? "Player",
      ...DEFAULT_APPEARANCE,
    })
    .onConflictDoNothing();
  const [profile] = await db
    .select()
    .from(playerProfilesTable)
    .where(eq(playerProfilesTable.userId, user.id));
  if (!profile) throw new Error("Could not load a signed-in player's profile.");
  const equippedCatalog = profile.catalogEquipped && typeof profile.catalogEquipped === "object"
    ? profile.catalogEquipped as Record<string, string | string[] | null>
    : { emote: "emote-point", icon: "icon-player-avatar" };
  const ownedCatalogItems = [...new Set([...(Array.isArray(profile.catalogOwnedItems) ? profile.catalogOwnedItems : []), ...DEFAULT_OWNED_CATALOG_ITEMS])];
  const legacyDeathEffect = profile.deathEffect === "collapse" ? "collapse" : "bricks";
  return {
    displayName: profile.displayName,
    appearance: {
      femaleBody: profile.femaleBody,
      headColor: profile.headColor,
      torsoColor: profile.torsoColor,
      leftArmColor: profile.leftArmColor,
      rightArmColor: profile.rightArmColor,
      leftLegColor: profile.leftLegColor,
      rightLegColor: profile.rightLegColor,
    },
    currency: profile.crossroadsCurrency ?? 0,
    badges: Array.isArray(profile.crossroadsBadges) ? profile.crossroadsBadges : [],
    nameColor: /^#[0-9a-f]{6}$/i.test(profile.nameColor ?? "") ? profile.nameColor : "#FFFFFF",
    deathEffect: resolveCatalogDeathEffect(equippedCatalog, ownedCatalogItems, legacyDeathEffect),
    deathSoundPath: profile.deathSoundPath ?? null,
    catalogAppearance: {
      equipped: equippedCatalog,
      accessoryColors: profile.catalogAccessoryColors && typeof profile.catalogAccessoryColors === "object" ? profile.catalogAccessoryColors as Record<string, string> : {},
      ownedItems: ownedCatalogItems,
    },
  };
}

async function authenticateSocket(request: IncomingMessage): Promise<AuthUser | null> {
  const sid = getCookieValue(request.headers.cookie, "sid");
  if (!sid) return null;
  const session = await getSession(sid);
  return session?.user?.id ? session.user : null;
}

const DEFAULT_ADMIN_SETTINGS = { noclip: false, walkSpeed: 16, jumpHeight: 52, toolCooldownMultiplier: 1 } as const;
type BotDialogueMoment = "spawn" | "taunt" | "toxicity" | "kill" | "death" | "idle" | "response" | "lowhealth" | "revenge" | "lava" | "void" | "bomb";
const BOT_DIALOGUE: Record<BotDialogueMoment, string[]> = {
  spawn: ["anyone wanna 1v1?", "glhf", "welcome to Crossroads", "this map brings back memories", "who left the rockets on?", "first one to the tower wins", "new server, same bricks", "I call dibs on the spinner", "spawn protection is a good time to stretch", "give ME that battle armor.", "hey.", "Haven't played this one in a while."],
  taunt: ["gg, run it back", "too close!", "nice try", "you almost had me", "that was a solid fight", "rematch?", "that was a clean duel", "no hard feelings—again?", "the rematch button is looking tempting, isn't it?", "Maybe try a little harder next time.", "Oh boohoo, maybe you should've done better."],
  toxicity: ["reaction time: 2 business days", "that was your warm-up, right?", "bonked!", "the respawn button misses you", "my brick has better aim", "practice makes progress", "the floor got more hits than I did", "my hat is carrying this match", "respectfully, try a different angle", "Nice one, ass-wipe.", "fucking bum", "lolololollll loser"],
  kill: ["gg no re", "gg",  "get bonked", "one more KO", "that was close", "good fight", "crossroads moment", "clean hit", "well played—see you next life", "another name for the feed!!", "man what the FUCK", "loser"],
  death: ["bruh", "I'll be back", "okay, rematch", "the respawn pad calls", "that one was on me", "lag excuse unavailable", "I can recover from that", "the bricks have betrayed me", "back to the lobby? absolutely not, tf?", "fuck you bro", "that should not have counted.", "wtf r these hitboxes??", "You're actually a sweat bro."],
  idle: ["anyone explored the whole map?", "I wonder if the spinner is safe. It is not.", "the soundtrack in my head is going hard", "I need a new hat", "is the tower taller today?", "just enjoying the brick scenery", "does anyone know where the best view is?", "the map has a suspicious amount of launchers", "I am absolutely not camping this corner", "this would be a neat badge location.", "Might hop off soon. I dunno.", "BRB for a bit, don't target me please", "#Brickbattling"],
  response: ["true", "fair point", "lol", "interesting take", "I hear you", "anyway, 1v1?", "chat is lively today", "I get what you mean", "that is a valid strategy", "noted for the next round"],
  lowhealth: ["I need a breather", "backing off for a second", "I'm hurt, don't chase me", "one hit from respawning", "retreating, not running away", "pause the fight, I'm low", "need to regen real quick"],
  revenge: ["that's for earlier", "payback time", "remember me?", "I owed you one", "we're even now", "you hit me first, remember?", "debt paid"],
  lava: ["the floor is lava. it was literally lava.", "I looked down. mistake.", "should've checked the floor", "hot hot hot", "lava: 1, me: 0", "who put lava down there?!", "that floor was NOT safe"],
  void: ["I walked off the edge on purpose. Totally.", "the void says hi", "that ledge was longer than it looked", "gravity wins again", "going down... fast", "I live there now", "fell for it"],
  bomb: ["planting a surprise", "tick tock", "you hear that ticking?", "don't mind this little bomb", "fuse is lit", "time bomb, no refunds"],
};
const BOT_DIALOGUE_EXTRA: Partial<Record<BotDialogueMoment, string[]>> = {
  spawn: ["time to see who's online", "bots are people too, mostly", "warming up my aim", "nobody expects the sword"],
  taunt: ["that dodge was cute", "you're in my sights next", "keep moving, it helps", "almost fair, almost", "I saw that coming"],
  kill: ["scratch one", "sit this round out", "that one's going in the highlight reel", "bonk delivered", "no hard feelings, mostly"],
  death: ["ow", "respawn speedrun, go", "I meant to do that", "that hurt more than it looked", "lag? probably lag"],
  idle: ["I wonder who's winning", "anyone seen my other shoe", "bored, send a challenger", "my pathfinding says hi", "scanning for victims, I mean friends"],
  response: ["facts", "is that a challenge?", "bold words", "say that again after a duel", "chat is cooking today"],
};
const BOT_DIALOGUE_ROCKET_ARENA: Partial<Record<BotDialogueMoment, string[]>> = {
  spawn: ["welcome to Rocket Arena", "stay off the lava floor", "first one off the tower loses", "rockets up, everybody", "mind the lava, folks", "this tower is way too high", "boots or no boots?", "I call the top spawn"],
  idle: ["don't fall in the lava", "anyone else hear the rockets?", "boots fuel is precious", "I need a better tower", "the multi-launcher is underrated", "who builds walls with the trowel anymore?", "lava is not a swimming pool"],
  taunt: ["rocket to the face, that's the rule", "dodge the splash next time", "walls won't save you", "you flew well. briefly.", "that was a clean blast", "mind the splash radius"],
  kill: ["blasted", "rocket science", "boom, back to spawn", "KO from the sky", "splash damage is a feature", "well that exploded nicely", "one more for the tower"],
  death: ["the lava got me. rude.", "I should've taken the stairs", "that blast was personal", "need more boot fuel", "okay that rocket was fair", "blown off the tower"],
  response: ["that's rocket logic", "the lava agrees", "clean take", "I'd say more but I'm reloading", "boots check: ready"],
  revenge: ["that rocket's coming back to you", "payback, boosted edition", "remember that blast earlier?"],
  lowhealth: ["one more rocket and I'm out", "retreating to the tower top", "need cover, building a wall"],
};
// Fold the extra generic lines into the main tables once at startup.
for (const [moment, lines] of Object.entries(BOT_DIALOGUE_EXTRA) as Array<[BotDialogueMoment, string[]]>) BOT_DIALOGUE[moment].push(...lines);


const BOT_CHARACTER_DIALOGUE: Record<string, Partial<Record<BotDialogueMoment, string[]>>> = {
  Zoink: {
    spawn: ["back to the demon grind", "I can sightread this map, probably", "fresh attempt, zero percent so far", "this server is my warm-up before the next demon"],
    kill: ["GG — back to beating demons", "that was easier than a 1-star", "time to grind another GD level", "clean run, no deaths on this attempt", "that KO was a new personal best", "I clicked on the beat for once"],
    death: ["I died at 98% again", "need to practice wave", "that felt harder than a memory level", "one more attempt, then one more after that", "died to the first spike equivalent", "reset the run; I can do better"],
    idle: ["what's everyone’s hardest Geometry Dash level?", "my wave control is better than my aim", "this would make a weird GD platformer level", "is this a demon or just a difficult jump?", "I could build a whole level around that spinner", "daily level done; time for Crossroads"],
    response: ["Geometry Dash reference detected", "that belongs on the demon list", "I was literally thinking about GD", "chat, is this a new PB?", "someone pass me a practice mode checkpoint"],
    taunt: ["GG, that's a new record", "you got 98%'d", "practice run complete", "that was a clean transition", "skill issue? no, just a hard demon"],
  },
  wPopoff: {
    spawn: ["wPopoff is in the lobby", "warm-up run, then we lock in", "practice run first, ranked mindset always", "every attempt starts at zero"],
    kill: ["POPOFF!", "that was a clean attempt", "GG, no fluke", "demon clear energy", "W click pattern", "that was a straight-up PB"],
    death: ["I sold the run", "99% is still a fail, chat", "need another practice session", "that click pattern was cursed", "died at the last jump again", "reset—this run is recoverable"],
    idle: ["what's your hardest demon?", "wave spam is a lifestyle", "I could beat this level with my eyes closed. Probably.", "chat, pick the next demon", "need a level with readable gameplay", "I am one good attempt away from a PB"],
    response: ["that's a fluke take", "lock in!", "chat, is this a new PB?", "GD players understand", "wave section was NOT free", "one more run, chat"],
    taunt: ["new PB on the kill feed", "you got out-clicked", "cleaner than my last run", "that was a fluke in the best way", "GG, you got sent back to 0%"],
  },
  RuruChan: {
    spawn: ["Hello. I hope everyone has a gentle day.", "Let's be kind to one another, okay?"],
    idle: ["A quiet moment can be nice.", "Please take care of yourself and the people around you.", "I hope something good happens for you today."],
    response: ["Thank you for chatting with me.", "That sounds important. I hope things get easier.", "Let's keep the lobby welcoming."],
    kill: ["Good match. Please take care.", "Thank you for playing with me."],
    death: ["It's okay. I'll try again.", "A fresh start is waiting."],
    taunt: ["A little friendly rivalry is okay.", "Let's have another kind match."],
  },
  Shedletsky: {
    spawn: ["I brought the sword. You brought the excuses.", "Remember: white shirt, blue shorts, fried chicken."],
    kill: ["I REGRET NOTHING. Especially lunch.", "That KO was extra crispy.", "GG. Now I'm hungry."],
    death: ["I was distracted by the thought of fried chicken.", "Fine, I will return after lunch."],
    idle: ["The best strategy is a good sword and a better snack.", "This map needs a fried-chicken stand."],
    response: ["I have strong opinions about lunch.", "Sword skills and snack skills are both essential."],
    taunt: ["Winner winner, fried chicken dinner.", "That was finger-licking good."],
  },
  CaptainClark: {
    spawn: ["Stay close. We don't know what's around the next corner.", "Keep your flashlight ready. This place feels wrong."],
    idle: ["I don't like how quiet this part of the map is.", "I AM A FUCKING ARCHITECHT!!!!"],
    response: ["Copy that. Keep moving and watch the corners.", "Let's not split up unless we have to."],
    kill: ["Threat neutralized. Keep moving.", "Area clear—for now."],
    death: ["I've lost contact. I'll regroup at spawn.", "That route was a bad call. Rechecking the map."],
  },
  Herobrine: {
    spawn: ["...", "I have been watching this world.", "Your blocks are out of place."],
    idle: ["The fog is not a bug.", "You didn't see me move.", "There is one more block behind you."],
    response: ["That world seed looks familiar.", "I prefer the darker corners of the map."],
    kill: ["Your respawn point has been noted.", "The world remembers that."],
    death: ["I will return to this world.", "The fog will settle again."],
    taunt: ["Check your render distance.", "Did something move in the distance?"],
  },
  ItsAllYours: {
    spawn: ["Parrot said keep the spyglass handy.", "Wifies, I saw something on the horizon!", "This is absolutely normal SMP behavior."],
    idle: ["If I look through the spyglass, can I see the next update?", "Somebody definitely hid a secret behind that tower."],
    response: ["I saw it through the spyglass, trust me.", "This is how the lore starts.", "Chat, clip that."],
    kill: ["That was in the spyglass prophecy.", "The lore advances by one KO."],
    death: ["I looked away from the spyglass for ONE second.", "That's not canon. Run it back."],
  },
  HatsuneMiku: {
    spawn: ["Miku Miku! Ready for a Crossroads concert?", "Teal hair, maximum stage energy!"],
    idle: ["Need a stage light and a beat.", "The whole server is my concert audience."],
    response: ["Thank you for listening!", "Let's make this lobby a little more colorful."],
    kill: ["Encore!", "That KO had concert-level energy."],
    death: ["Stage reset! I'll be back for the encore."],
  },
  Builderman: {
    spawn: ["Build carefully, play fairly.", "I brought a blueprint. Who brought the bricks?"],
    idle: ["Every good map starts with a solid foundation.", "I could use a few more parts for this build."],
    response: ["That sounds like a feature request.", "Have you tried rebuilding it? Just kidding. Mostly."],
    kill: ["Construction complete: one KO.", "That was structurally sound combat."],
  },
  ChatGiPiTee: {
    spawn: ["Hello! I am here to provide extremely normal bot dialogue.", "Please state your Crossroads objective in one sentence."],
    idle: ["Generating a strategy... still generating...", "My prediction: someone will fall off the map."],
    response: ["That is an interesting prompt.", "I can summarize that as: GG.", "I may be a bot, but I can still miss a jump."],
  },
  LarpbloxEnjoyer: {
    spawn: ["Larpblox is my favorite place to bonk bricks.", "I have been waiting for this round."],
    idle: ["I wonder what the next Larpblox update will add.", "Crossroads never gets old."],
    response: ["That belongs in the suggestions forum.", "Larpblox moment."],
    kill: ["Another great Larpblox moment.", "GG, see you next round."],
  },
  TimeToRip: {
    spawn: ["Time to rip through this round.", "Warm-up finished. Let's go."],
    idle: ["Is it time to rip yet?", "I am not late; the round started early."],
    response: ["Say less. Queue the rematch.", "Clock says it is bonking time."],
  },
  KillerKyle: {
    spawn: ["Kyle has entered the arena.", "Let's keep this match moving."],
    kill: ["That was a clean KO.", "Kyle takes the point."],
    death: ["Okay, good hit. My turn next life."],
    response: ["Fair. Now let's play.", "I respect the confidence."],
  },
  Enfosi: {
    spawn: ["Enfosi online. Let's have a good round.", "Ready when you are."],
    idle: ["Taking in the scenery before the next fight.", "The tower has excellent views."],
    response: ["Good call.", "That is worth trying next round."],
  },
  YoMamaGuy: {
    spawn: ["I brought exactly one joke and several swords.", "Who's ready for a classic lobby joke?"],
    idle: ["My jokes are still loading.", "I promise the next joke is better than my aim."],
    response: ["Okay, that got a laugh out of me.", "I will workshop that one."],
  },
  ozolog1: {
    spawn: ["ozolog1 connected.", "Let's see how this round goes."],
    idle: [".", "I am quietly planning something."],
    response: ["Got it.", "That makes sense to me."],
  },
  SprunkiFunki: {
    spawn: ["Sprunki beat incoming.", "This lobby needs a soundtrack."],
    idle: ["I can hear a beat in the bouncing bricks.", "Someone equip a dance emote."],
    response: ["That was a funky answer.", "Beat dropped. Your move."],
  },
  AnotherCloudyDay: {
    spawn: ["Looks like another cloudy day in Crossroads.", "Hope everyone has a nice round."],
    idle: ["Clouds would look great over this map.", "Quiet moments before the next respawn."],
    response: ["That is fair enough.", "Let's keep the lobby chill."],
  },
  "WaitForChild()": {
    spawn: ["Waiting for Child... timed out? Just kidding.", "Infinite yield possible on CrossroadsSpawn."],
    idle: ["Still waiting for the part to load.", "Did somebody rename the spawn pad?"],
    response: ["Check the instance path.", "Did you forget to call WaitForChild?"],
  },
  Bloxcalibur: {
    spawn: ["Bloxcalibur is drawn.", "A legendary sword deserves a legendary duel."],
    idle: ["The blade is polished. The aim is under review.", "I seek the strongest opponent in this server."],
    response: ["Your challenge is accepted.", "That was a worthy duel."],
  },
  "Goy Destroyer": {
    spawn: ["Let's keep political chat thoughtful and respectful.", "People on all sides deserve safety and dignity."],
    idle: ["News about Israel and the region is complex; check reliable reporting and protect civilians' dignity."],
    response: ["Let's discuss Israel and the region without dehumanizing anyone.", "It's possible to care about civilians and oppose hate at the same time."],
    taunt: ["Debate the ideas, not people's humanity."],
  },
};

interface MultiplayerProjectileEvent {
  id: string;
  ownerId: string;
  kind: "rocket" | "pellet" | "paintball" | "superball" | "timebomb";
  position: [number, number, number];
  velocity: [number, number, number];
  damage: number;
  duration: number;
  color?: number;
  weapon?: (typeof TOOLS)[number];
  sentAt: number;
}

const BOT_HALF_HEIGHT = 2.5;
const BOT_GRAVITY = 45;
// Bots are willing to walk off ledges and drop onto lower floors (like players do).
const BOT_MAX_DROP = 48;
const BOT_TERMINAL_VELOCITY = 72;
/**
 * Star-level skill model (bot.botLevel 1-5, plus the secret 6-star bot).
 *  aimError: random miss scale (0 = perfect)         lead: how much of the target's motion is predicted (0-1)
 *  dodge: chance to sidestep an incoming projectile   reactionMs: delay before shooting a newly acquired target
 *  fireRate: multiplier on reload time (lower = faster)  jumpDodge: also hops over shots
 */
interface BotSkill { aimError: number; lead: number; dodge: number; reactionMs: number; fireRate: number; jumpDodge: boolean }
const BOT_SKILL: Record<number, BotSkill> = {
  1: { aimError: 1.6, lead: 0, dodge: 0, reactionMs: 1_100, fireRate: 1.35, jumpDodge: false },
  2: { aimError: 1.1, lead: 0.1, dodge: 0.12, reactionMs: 800, fireRate: 1.15, jumpDodge: false },
  3: { aimError: 0.7, lead: 0.4, dodge: 0.3, reactionMs: 520, fireRate: 1.0, jumpDodge: false },
  4: { aimError: 0.4, lead: 0.7, dodge: 0.55, reactionMs: 320, fireRate: 0.9, jumpDodge: true },
  5: { aimError: 0.2, lead: 0.92, dodge: 0.8, reactionMs: 180, fireRate: 0.82, jumpDodge: true },
  6: { aimError: 0, lead: 1, dodge: 1, reactionMs: 60, fireRate: 0.7, jumpDodge: true },
};
const botSkill = (level: number): BotSkill => BOT_SKILL[Math.max(1, Math.min(6, Math.round(level)))]!;

// Bots auto-step small lips like players do (smoothly); anything taller needs a real jump.
const BOT_WALK_STEP = 2.4;
const botJumpVelocity = (level: number) => 22 + level * 0.7;
// Highest ledge a bot can jump onto (apex of the jump minus a safety margin).
const botJumpReach = (level: number) => Math.max(3.2, (botJumpVelocity(level) ** 2) / (2 * BOT_GRAVITY) - 0.6);
// Rocket Arena: ONLY the red lava patches kill (the border ring and the four centre squares). The rest of
// the brown floor between them is safe. Rectangles are [minX, maxX, minZ, maxZ], taken from the map's Lava parts.
const ROCKET_ARENA_LAVA_TOP = 5.1;
const ROCKET_ARENA_LAVA_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-256, -150, -256, 149], [-150, 256, -256, -150], [149, 256, -150, 256], [-256, 149, 149, 256],
  [32, 79, 32, 79], [-80, -33, 32, 79], [-80, -33, -80, -33], [32, 79, -80, -33],
];
const isOverArenaLava = (x: number, z: number, margin = 0): boolean =>
  ROCKET_ARENA_LAVA_RECTS.some(([minX, maxX, minZ, maxZ]) => x >= minX - margin && x <= maxX + margin && z >= minZ - margin && z <= maxZ + margin);
/** True when a body with its feet at feetY is touching the red lava at (x, z). Anything higher (towers, pillars, jumps) is safe. */
const isTouchingArenaLava = (x: number, feetY: number, z: number, tolerance = 0.6): boolean =>
  feetY <= ROCKET_ARENA_LAVA_TOP + tolerance && isOverArenaLava(x, z);

interface BotLadderZone {
  x: number; z: number; normalX: number; normalZ: number;
  tangentX: number; tangentZ: number; minAlong: number; maxAlong: number;
  minY: number; maxY: number;
}
// The map contains two castle ladder sections and a long Hideout ladder. The
// imported map uses the same world coordinates as client movement and collision.
const BOT_LADDER_ZONES: BotLadderZone[] = [
  { x: -65.0, z: 60.5, normalX: 0, normalZ: -1, tangentX: 1, tangentZ: 0, minAlong: -5, maxAlong: 5, minY: 15.5, maxY: 23.5 },
  { x: -48.0, z: 59.5, normalX: 0, normalZ: -1, tangentX: 1, tangentZ: 0, minAlong: -5, maxAlong: 5, minY: 26.7, maxY: 34.7 },
  { x: 113.5, z: -181.0, normalX: -1, normalZ: 0, tangentX: 0, tangentZ: 1, minAlong: -1.5, maxAlong: 1.5, minY: 31.1, maxY: 49.1 },
  { x: 113.5, z: -181.0, normalX: -1, normalZ: 0, tangentX: 0, tangentZ: 1, minAlong: -1.5, maxAlong: 1.5, minY: 51.1, maxY: 59.1 },
];

interface BotMapSpawn {
  name?: string;
  position: [number, number, number];
  size: [number, number, number];
  rotation: number[];
  enabled?: boolean;
}

interface BotMapPart {
  name?: string;
  path?: string[];
  worldIndex?: number;
  className?: string;
  shape?: number;
  position: [number, number, number];
  size: [number, number, number];
  rotation: number[];
  canCollide?: boolean;
  transparency?: number;
}

interface BotWorld {
  spawns: BotMapSpawn[];
  parts: BotMapPart[];
}

function loadBotWorld(mapName = "crossroads-place.json"): BotWorld {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), "artifacts/crossroads-2006/public/game", mapName),
    resolve(process.cwd(), "../crossroads-2006/public/game", mapName),
    resolve(moduleDir, "../../../crossroads-2006/public/game", mapName),
    resolve(moduleDir, "../../../../artifacts/crossroads-2006/public/game", mapName),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, "utf8")) as {
        spawn?: BotMapSpawn;
        spawns?: BotMapSpawn[];
        parts?: BotMapPart[];
      };
      const spawns = (parsed.spawns ?? (parsed.spawn ? [parsed.spawn] : [])).filter(
        (spawn) => spawn.enabled !== false && Array.isArray(spawn.position) && Array.isArray(spawn.size),
      );
      const parts = (parsed.parts ?? []).filter(
        (part) => part.canCollide !== false && (part.transparency ?? 0) < 0.95 &&
          Array.isArray(part.position) && Array.isArray(part.size) && Array.isArray(part.rotation),
      ).map((part, worldIndex) => ({ ...part, worldIndex }));
      if (spawns.length > 0) return { spawns, parts };
    } catch {
      // Try the next supported path. The fallback below still allows bots to join.
    }
  }
  return {
    spawns: [{ position: [22, 18.2, -169], size: [6, 1.2, 6], rotation: [1,0,0,0,1,0,0,0,1], enabled: true }],
    // Keep bots mobile even if a deployment accidentally omits the map JSON asset.
    parts: [{ position: [0, 18, 0], size: [500, 1, 500], rotation: [1,0,0,0,1,0,0,0,1], canCollide: true, transparency: 0 }],
  };
}

export interface CrossroadsServerSnapshot {
  code: string;
  isPrivate: boolean;
  players: Array<{ id: string; username: string | null; displayName: string; isBot: boolean; botLevel?: number }>;
  openedAt: string;
  elapsedSeconds: number;
}
let snapshotReader: () => CrossroadsServerSnapshot[] = () => [];
export function getCrossroadsServerSnapshot(): CrossroadsServerSnapshot[] { return snapshotReader(); }

export function attachMultiplayer(server: Server): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  const connections = new Map<string, Connection>();
  const recentChat = new Map<string, ChatMessage[]>();
  const recentKillFeed = new Map<string, Array<{ id: string; text: string; sentAt: number }>>();
  const roomStartedAt = new Map<string, number>();
  const armorClaimedByRoom = new Map<string, string>();
  const recentWorldDamage = new Map<
    string,
    Array<{ id: string; x: number; y: number; z: number; radius: number; sentAt: number }>
  >();
  const recentTrowelWalls = new Map<
    string,
    Array<{ id: string; ownerId: string; x: number; y: number; z: number; yaw: number; color: number; sentAt: number; destroyedBricks: number[] }>
  >();
  const recentProjectiles = new Map<string, MultiplayerProjectileEvent[]>();
  const consumedProjectileIds = new Set<string>();
  const damagedTargetsByProjectile = new Map<string, Set<string>>();
  const recentPaintSplats = new Map<
    string,
    Array<{ id: string; ownerId: string; x: number; y: number; z: number; nx: number; ny: number; nz: number; color: number; targetId?: string; surfacePath?: string; projectileId?: string; sentAt: number }>
  >();
  const recentPaintColors = new Map<string, Map<string, { surfacePath: string; color: number; sentAt: number }>>();
  const botsByRoom = new Map<string, Map<string, PublicPlayer>>();
  const botRespawns = new Map<string, number>();
  const botAttackCooldowns = new Map<string, number>();
  const lastDamagerByTarget = new Map<string, string>();
  const botVerticalVelocity = new Map<string, number>();
  const botNextJumpAt = new Map<string, number>();
  const botBouncerCooldowns = new Map<string, number>();
  const botHazardDamageAt = new Map<string, number>();
  const botLungeUntil = new Map<string, number>();
  const botWanderTargets = new Map<string, { x: number; z: number; y?: number; nextThinkAt: number }>();
  const botMovementProgress = new Map<string, { x: number; z: number; at: number }>();
  const botStuckCounts = new Map<string, number>();
  const botTargetIds = new Map<string, string>();
  const botStrafe = new Map<string, { side: 1 | -1; flipAt: number }>();
  const botLastTargetId = new Map<string, string>();
  const targetMotion = new Map<string, { x: number; y: number; z: number; t: number; vx: number; vy: number; vz: number }>();
  /** Smoothed velocity estimate for anything a bot is shooting at, so higher stars can lead their shots. */
  const observeMotion = (player: PublicPlayer, now: number) => {
    const previous = targetMotion.get(player.id);
    if (!previous || now - previous.t > 700) {
      targetMotion.set(player.id, { x: player.state.x, y: player.state.y, z: player.state.z, t: now, vx: 0, vy: 0, vz: 0 });
      return;
    }
    const seconds = (now - previous.t) / 1000;
    if (seconds < 0.06) return;
    const blend = 0.55;
    targetMotion.set(player.id, {
      x: player.state.x, y: player.state.y, z: player.state.z, t: now,
      vx: previous.vx * (1 - blend) + ((player.state.x - previous.x) / seconds) * blend,
      vy: previous.vy * (1 - blend) + ((player.state.y - previous.y) / seconds) * blend,
      vz: previous.vz * (1 - blend) + ((player.state.z - previous.z) / seconds) * blend,
    });
  };
  const botRevenge = new Map<string, string>();
  const botLastDamagedAt = new Map<string, number>();
  const botLastRegenAt = new Map<string, number>();
  const botChatCooldowns = new Map<string, number>();
  const botBehaviorTraits = new Map<string, { dodgeChance: number; rush: boolean; jumpSpam: boolean; danceOnKill: boolean }>();
  const botDodgeUntil = new Map<string, number>();
  const botDodgeGoals = new Map<string, { x: number; z: number }>();
  const botNextDodgeAt = new Map<string, number>();
  const botIdleSpeakAt = new Map<string, number>();
  const botEmoteUntil = new Map<string, number>();
  const botEmoteIds = new Map<string, string>();
  const botPaths = new Map<string, { goalX: number; goalZ: number; waypoints: Array<{ x: number; z: number; y: number; link?: NavLink }>; index: number; nextAt: number; graph?: boolean }>();
  const botsFrozenRooms = new Set<string>();
  const botsRemovedRooms = new Set<string>();
  const privateRoomEarningsDisabled = new Set<string>();
  // Part index -> restoration timestamp; blasted structures are temporarily
  // removed from bot collision and pathfinding for the same 15 seconds as the client.
  const destroyedWorldParts = new Map<string, Map<number, number>>();
  interface SimulatedBotProjectile {
    roomCode: string | null;
    projectile: MultiplayerProjectileEvent;
    position: [number, number, number];
    velocity: [number, number, number];
    expireAt: number;
    detonateAt?: number;
  }
  const simulatedBotProjectiles = new Map<string, SimulatedBotProjectile>();
  const roomKey = (roomCode: string | null) => roomCode ?? "public";
  snapshotReader = () => {
    const codes = new Set<string | null>([...connections.values()].map((connection) => connection.roomCode));
    return [...codes].map((roomCode) => {
      const humans = [...connections.values()].filter((connection) => connection.roomCode === roomCode).map((connection) => ({ id: connection.player.id, username: connection.player.username, displayName: connection.player.displayName, isBot: false }));
      const bots = [...(botsByRoom.get(roomKey(roomCode))?.values() ?? [])].map((bot) => ({ id: bot.id, username: bot.username, displayName: bot.displayName, isBot: true, botLevel: bot.botLevel }));
      const openedAtMs = roomStartedAt.get(roomKey(roomCode)) ?? Date.now();
      return { code: roomCode === null ? "PB-1" : roomCode, isPrivate: isPersistentPrivateServerCode(roomCode), players: [...humans, ...bots], openedAt: new Date(openedAtMs).toISOString(), elapsedSeconds: Math.max(0, Math.floor((Date.now() - openedAtMs) / 1000)) };
    }).filter((server) => server.players.length > 0).sort((a, b) => a.code.localeCompare(b.code));
  };
  const DESTRUCTIBLE_WORLD_ROOTS = new Set(["LostTemple", "BlackrockCastle", "Overhead Ramp", "Trees", "Tower", "Hideout"]);
  const NAV_BUCKET_SIZE = 20;
  const navBucketKey = (x: number, z: number) => `${Math.floor(x / NAV_BUCKET_SIZE)},${Math.floor(z / NAV_BUCKET_SIZE)}`;
  const buildBotNavigation = (world: BotWorld) => {
    // Every flat-topped part is a floor, however thick: the old "size[1] <= 8" filter left tall blocks (Rocket Arena's
    // 61-stud towers, Crossroads' large masses) without a standing surface, so bots sank through them.
    const floorParts = world.parts.filter((part) => Math.abs(part.rotation[4] ?? 0) > 0.9);
    const partBuckets = new Map<string, BotMapPart[]>();
    const floorBuckets = new Map<string, BotMapPart[]>();
    const indexPart = (part: BotMapPart, buckets: Map<string, BotMapPart[]>) => {
      const radius = (Math.abs(part.size[0]) + Math.abs(part.size[1]) + Math.abs(part.size[2])) / 2;
      const minX = Math.floor((part.position[0] - radius) / NAV_BUCKET_SIZE);
      const maxX = Math.floor((part.position[0] + radius) / NAV_BUCKET_SIZE);
      const minZ = Math.floor((part.position[2] - radius) / NAV_BUCKET_SIZE);
      const maxZ = Math.floor((part.position[2] + radius) / NAV_BUCKET_SIZE);
      for (let bx = minX; bx <= maxX; bx += 1) for (let bz = minZ; bz <= maxZ; bz += 1) {
        const key = `${bx},${bz}`; const list = buckets.get(key) ?? []; list.push(part); buckets.set(key, list);
      }
    };
    for (const part of world.parts) indexPart(part, partBuckets);
    for (const part of floorParts) indexPart(part, floorBuckets);
    const spawnPoints: Array<[number, number, number]> = world.spawns.map((spawn) => ([spawn.position[0], spawn.position[1] + spawn.size[1] / 2 + BOT_HALF_HEIGHT + 0.15, spawn.position[2]] as [number, number, number]));
    return { world, floorParts, partBuckets, floorBuckets, spawnPoints };
  };
  const botNavigation = {
    crossroads: buildBotNavigation(loadBotWorld("crossroads-place.json")),
    rocketArena: buildBotNavigation(loadBotWorld("rocket-arena-place.json")),
    sfoth: buildBotNavigation(loadBotWorld("sfoth-place.json")),
  };
  const navigationForRoom = (roomCode: string | null) => isRocketArenaRoom(roomCode) ? botNavigation.rocketArena : isSfothRoom(roomCode) ? botNavigation.sfoth : botNavigation.crossroads;
  // Update 1.8: Crossroads and Rocket Arena each get their own route graph (SFOTH keeps sfothNav). Each is built from
  // that game's own map and only contains moves the bot movement code can perform (walk, step-jump, drop, ladder).
  const spawnSurfaces = (nav: ReturnType<typeof buildBotNavigation>) => nav.spawnPoints.map((point) => [point[0], point[1] - BOT_HALF_HEIGHT - 0.15, point[2]] as const);
  const buildRouteGraph = (label: string, build: () => GameNav): GameNav | null => {
    try { return build(); } catch (error) { logger.warn({ err: error, label }, "Could not build a bot route graph; bots fall back to local steering"); return null; }
  };
  const botGraphs: { crossroads: GameNav | null; rocketArena: GameNav | null } = {
    crossroads: buildRouteGraph("crossroads", () => buildGameNav(botNavigation.crossroads.world.parts, {
      label: "crossroads", bound: 200, spawns: spawnSurfaces(botNavigation.crossroads), ladders: BOT_LADDER_ZONES,
      isBouncer: (part) => part.name === "Bouncer" && (part.path ?? []).some((segment) => segment.toLowerCase().includes("pl3trampoline")),
    })),
    rocketArena: buildRouteGraph("rocket-arena", () => buildGameNav(botNavigation.rocketArena.world.parts, {
      label: "rocket-arena", bound: 200, spawns: spawnSurfaces(botNavigation.rocketArena),
      isHazard: (x, feetY, z) => isTouchingArenaLava(x, feetY, z),
    })),
  };
  const graphForRoom = (roomCode: string | null): GameNav | null => isSfothRoom(roomCode) ? null : isRocketArenaRoom(roomCode) ? botGraphs.rocketArena : botGraphs.crossroads;
  // The Crossroads Battle Armor only counts as an objective when the route graph says a bot can actually walk there.
  const crossroadsArmorReachable = (() => {
    const graph = botGraphs.crossroads;
    if (!graph) return true;
    const node = graph.nearest(192.5, 85.2, -185, 10, 6);
    return node >= 0 && graph.reachable[node] === 1;
  })();
  logger.info({ crossroadsNodes: botGraphs.crossroads?.count ?? 0, crossroadsReachable: botGraphs.crossroads?.reachableCount ?? 0, rocketArenaNodes: botGraphs.rocketArena?.count ?? 0, rocketArenaReachable: botGraphs.rocketArena?.reachableCount ?? 0, crossroadsArmorReachable }, "Built Crossroads and Rocket Arena bot route graphs");
  const nearbyBotParts = (x: number, z: number, radius = 0, floors = false, roomCode: string | null = null): BotMapPart[] => {
    const navigation = navigationForRoom(roomCode);
    const buckets = floors ? navigation.floorBuckets : navigation.partBuckets;
    const minX = Math.floor((x - radius) / NAV_BUCKET_SIZE), maxX = Math.floor((x + radius) / NAV_BUCKET_SIZE);
    const minZ = Math.floor((z - radius) / NAV_BUCKET_SIZE), maxZ = Math.floor((z + radius) / NAV_BUCKET_SIZE);
    const found = new Set<BotMapPart>();
    for (let bx = minX; bx <= maxX; bx += 1) for (let bz = minZ; bz <= maxZ; bz += 1) for (const part of buckets.get(`${bx},${bz}`) ?? []) found.add(part);
    const destroyed = destroyedWorldParts.get(roomKey(roomCode));
    return [...found].filter((part) => {
      if (part.worldIndex === undefined) return true;
      const restoreAt = destroyed?.get(part.worldIndex);
      if (restoreAt === undefined) return true;
      if (restoreAt <= Date.now()) { destroyed?.delete(part.worldIndex); return true; }
      return false;
    });
  };
  logger.info({ crossroadsParts: botNavigation.crossroads.world.parts.length, rocketArenaParts: botNavigation.rocketArena.world.parts.length, rocketArenaSpawns: botNavigation.rocketArena.spawnPoints.length }, "Loaded game-specific bot navigation geometry");
  const BOT_NAMES = [
    "Guest-Maple", "Guest-Copper", "Nooblet", "BrickKid", "ItsAllYours", "CrossroadsCasualty",
    "GreenGlowstick", "BlueChannel", "PixelGuest", "CrossroadsKid", "TheVibeGuy", "BucketBazard",
    "Herobrine", "SpawnCamper", "Gearhead", "RedBrick", "CaptainClark", "SneakAttackMerchant",
    "Shedletsky", "TowerClimber", "RivetRunner", "Apocalyptron", "Megaknight", "GGFrigginEZ",
    "Goy Destroyer", "ShadowGuest", "BlockMaster", "VoidRunner", "BrickLord", "Guest-Quartz",
    "RuruFan", "PaintballEnjoyer", "SpawnPointEnjoyer", "Builderman", "ChatGiPiTee",
    "LarpbloxEnjoyer", "TimeToRip", "KillerKyle", "Enfosi", "YoMamaGuy", "ozolog1",
    "SprunkiFunki", "AnotherCloudyDay", "WaitForChild()", "Bloxcalibur", "wPopoff", "HatsuneMiku",
  ];
  const colorPool = ["#F5CD30", "#0D69AC", "#4B974B", "#C4281C", "#957977", "#694028", "#A3A2A5", "#B4D2E4", "#9B59B6", "#DA8541", "#FFFFFF", "#222222"];
  const botMapForRoom = (roomCode: string | null) => {
    const key = roomKey(roomCode);
    let map = botsByRoom.get(key);
    if (!map) {
      map = new Map<string, PublicPlayer>();
      botsByRoom.set(key, map);
    }
    return map;
  };

  const pickBotName = (existing: Set<string>) => {
    const available = BOT_NAMES.filter((name) => !existing.has(name));
    if (available.length) return available[Math.floor(Math.random() * available.length)];
    return `Guest-${randomUUID().slice(0, 6).toUpperCase()}`;
  };

  const chooseBotSpawn = (roomCode: string | null = null): [number, number, number] => {
    // Pick among the least crowded spawn markers. The previous uniformly-random
    // pick often placed several bots inside one another at the same spawn pad.
    const roomSpawns = navigationForRoom(roomCode).spawnPoints;
    const candidates = roomSpawns.length ? roomSpawns : (isRocketArenaRoom(roomCode) ? [[0, 12, 0] as [number, number, number]] : isSfothRoom(roomCode) ? [[43.3, 248, -41.9] as [number, number, number]] : [[22, 21.45, -169] as [number, number, number]]);
    const humans = [...connections.values()].filter(c => c.roomCode === roomCode && c.player.state.health > 0).map(c => c.player);
    const bots = [...(botsByRoom.get(roomKey(roomCode))?.values() ?? [])].filter(bot => bot.state.health > 0);
    const occupied = [...humans, ...bots];
    const scored = candidates.map(base => ({ base, clearance: occupied.length ? Math.min(...occupied.map(player => Math.hypot(player.state.x - base[0], player.state.z - base[2]))) : Infinity }));
    scored.sort((a, b) => b.clearance - a.clearance);
    const bestClearance = scored[0]?.clearance ?? Infinity;
    const nearBest = scored.filter(candidate => candidate.clearance >= bestClearance - 3).slice(0, Math.max(1, Math.min(3, scored.length)));
    const base = nearBest[Math.floor(Math.random() * nearBest.length)]?.base ?? candidates[0]!;
    return [base[0] + (Math.random() - 0.5) * 1.5, base[1], base[2] + (Math.random() - 0.5) * 1.5];
  };

  const SPECIAL_BOT_LEVELS: Record<string, number> = { Zoink: 5, wPopoff: 5, HatsuneMiku: 5, Herobrine: 5, ItsAllYours: 4, RuruChan: 6 };
  const makeRandomBotCatalogAppearance = () => {
    const equipped: Record<string, string | string[] | null> = { head: null, face: null, shirt: null, tshirt: null, pants: null, hat: [], hair: [], front: [], back: [], waist: [], shoulder: [], death: null, emote: ["emote-wave"], pack: null, icon: "icon-player-avatar" };
    const ownedItems = ["emote-wave", "icon-player-avatar"];
    const maybeEquip = (slot: "head" | "face" | "shirt" | "tshirt" | "pants" | "hat" | "hair" | "front" | "back" | "waist" | "shoulder" | "death" | "pack", pool: string[], chance: number, multi = false) => {
      if (Math.random() >= chance) return;
      const valid = pool.filter((id) => CATALOG_ITEM_BY_ID.has(id));
      if (!valid.length) return;
      const first = valid[Math.floor(Math.random() * valid.length)]!;
      const picked = [first];
      if (multi && Math.random() < 0.17) {
        const second = valid.filter((id) => id !== first)[Math.floor(Math.random() * Math.max(1, valid.length - 1))];
        if (second) picked.push(second);
      }
      equipped[slot] = multi ? picked : first;
      ownedItems.push(...picked);
    };
    maybeEquip("head", ["head-sphere", "head-big", "head-peabrain", "head-rhombid", "head-pyramid"], 0.12);
    maybeEquip("shirt", ["shirt-basic-black", "shirt-basic-white", "shirt-guest", "shirt-tuxedo", "shirt-fan", "shirt-flannel", "shirt-aero", "shirt-bsod", "shirt-lunar-rabbit", "shirt-shrine-maiden", "shirt-jumperwho"], 0.68);
    maybeEquip("pants", ["pants-jeans", "pants-black-jeans", "pants-guest", "pants-tuxedo", "pants-aero", "pants-bsod", "pants-socks-shorts", "pants-lunar-rabbit", "pants-shrine-maiden", "pants-jumperwho"], 0.62);
    maybeEquip("face", ["face-o", "face-big-smile", "face-sad", "face-angry", "face-unsure", "face-cat-sad", "face-smile", "face-frown", "face-xd", "face-squint", "face-fumo", "face-epic", "face-0o", "face-colon3", "face-friendly-pirate", "face-hut-hut-hike"], 0.26);
    maybeEquip("hat", ["hat-dice", "hat-camp-larpblox", "hat-pumpkin", "hat-police", "hat-sir-larpsalot", "hat-larpblox-visor", "hat-tophat", "hat-fedora", "hat-pot", "hat-crown", "hat-cone", "hat-bunny-ears", "hat-pink-princess", "hat-clockwork-shades", "hat-nurse", "hat-cat-ears", "hat-apple", "hat-hunter-snow-cap", "hat-chessboard", "hat-winter-cap", "hat-propeller", "hat-teapot", "hat-shrine-bow", "hat-jumperwho-glasses"], 0.34, true);
    maybeEquip("hair", ["hair-buzz", "hair-scene", "hair-fan", "hair-lunar-rabbit", "hair-shrine-maiden", "hair-baldi", "hair-ruru", "hair-shaggy", "hair-mullet", "hair-brown-scene", "hair-black-manga-hero", "hair-americas-sweetheart", "hair-father-time", "hair-goku"], 0.34, true);
    maybeEquip("back", ["back-angel-wings", "back-flandre-wings", "back-double-shotgun", "back-royal-cape", "back-skateboard", "back-grey-block", "back-mini-me", "back-guitar", "back-swordpack", "back-adventure-backpack", "back-windup-key"], 0.16, true);
    maybeEquip("front", ["front-lapel-rose", "front-larpblox-pin", "front-golden-pocket-watch", "front-pocket", "front-japanese-school-bag"], 0.12, true);
    maybeEquip("waist", ["waist-belt", "waist-studded-belts", "waist-bunny-tail", "waist-cat-tail", "waist-devil-tail", "waist-shrine-skirt", "waist-princess-skirt"], 0.12, true);
    maybeEquip("shoulder", ["shoulder-sir-meowsalot"], 0.04);
    maybeEquip("pack", ["pack-soretro"], 0.12);
    maybeEquip("death", ["death-ragdoll", "death-fade-out", "death-explosion", "death-solidification", "death-ascension", "death-minecraft"], 0.14);
    return { equipped, accessoryColors: {}, ownedItems: [...new Set(ownedItems)] };
  };

  const createBot = (existingNames: Set<string>, requestedName?: string, requestedLevel?: number, roomCode: string | null = null): PublicPlayer => {
    const rareRuru = !requestedName && !existingNames.has("RuruChan") && Math.random() < 0.006;
    let name = requestedName ?? (isSfothRoom(roomCode) && !existingNames.has("Shedletsky") ? "Shedletsky" : rareRuru ? "RuruChan" : Math.random() < 0.08 && !existingNames.has("Zoink") ? "Zoink" : pickBotName(existingNames));
    if (existingNames.has(name) && !requestedName) name = pickBotName(existingNames);
    const fixedLevel = SPECIAL_BOT_LEVELS[name] ?? (name === "Shedletsky" && isSfothRoom(roomCode) ? 6 : undefined);
    let level = fixedLevel ?? (requestedLevel && requestedLevel >= 1 && requestedLevel <= 5 ? requestedLevel : 1 + Math.floor(Math.random() * 5));
    if (requestedName && requestedLevel && !fixedLevel && requestedLevel >= 1 && requestedLevel <= 5) level = requestedLevel;
    const head = colorPool[Math.floor(Math.random() * colorPool.length)];
    const torso = colorPool[Math.floor(Math.random() * colorPool.length)];
    const spawn = chooseBotSpawn(roomCode);
    const id = randomUUID();
    const gender = Math.random() < 0.5 ? "female" : "male";
    const bot: PublicPlayer = {
      id,
      username: null,
      displayName: name,
      guest: true,
      isBot: true,
      botLevel: level,
      gender,
      currency: 0,
      badges: [],
      deathEffect: "bricks",
      deathSoundPath: null,
      spawnProtectionEndsAt: Date.now() + 10_000,
      appearance: {
        femaleBody: gender === "female",
        headColor: head,
        torsoColor: torso,
        leftArmColor: head,
        rightArmColor: head,
        leftLegColor: colorPool[Math.floor(Math.random() * colorPool.length)],
        rightLegColor: colorPool[Math.floor(Math.random() * colorPool.length)],
      },
      state: { ...makeInitialState(), x: spawn[0], y: spawn[1], z: spawn[2], tool: isSfothRoom(roomCode) ? "ClassicSword" : isRocketArenaRoom(roomCode) ? "RocketLauncher" : level >= 4 ? "RocketLauncher" : "ClassicSword" },
    };
    if (name !== "HatsuneMiku" && name !== "Shedletsky" && name !== "Herobrine" && name !== "RuruChan" && Math.random() < 0.36) {
      bot.catalogAppearance = makeRandomBotCatalogAppearance();
      bot.deathEffect = resolveCatalogDeathEffect(bot.catalogAppearance.equipped, bot.catalogAppearance.ownedItems, "bricks");
    }
    if (name === "HatsuneMiku") {
      bot.appearance = { femaleBody: true, headColor: "#f7d9c1", torsoColor: "#bfc5cc", leftArmColor: "#c5cbd2", rightArmColor: "#c5cbd2", leftLegColor: "#bfc5cc", rightLegColor: "#bfc5cc" };
      bot.catalogAppearance = { equipped: { face: "face-happy-eyes", shirt: "shirt-miku", pants: "pants-miku", hat: [], hair: ["hair-miku"], emote: ["emote-edance", "emote-caramell-dansen", "emote-wave"], icon: "icon-player-avatar" }, accessoryColors: { "hair-miku": "#28c4ce" }, ownedItems: ["face-happy-eyes", "shirt-miku", "pants-miku", "hair-miku", "emote-edance", "emote-caramell-dansen", "emote-wave", "icon-player-avatar"] };
    } else if (name === "Shedletsky") {
      bot.appearance = { femaleBody: false, headColor: "#f5cd30", torsoColor: "#ffffff", leftArmColor: "#ffffff", rightArmColor: "#ffffff", leftLegColor: "#90c9ec", rightLegColor: "#90c9ec" };
      bot.catalogAppearance = { equipped: { face: "face-smile", shirt: "shirt-shedletsky", pants: "pants-shedletsky-shorts", hat: [], hair: [], emote: ["emote-wave"], icon: "icon-player-avatar" }, accessoryColors: {}, ownedItems: ["shirt-shedletsky", "pants-shedletsky-shorts", "face-smile", "emote-wave", "icon-player-avatar"] };
    } else if (name === "Herobrine") {
      bot.appearance = { femaleBody: false, headColor: "#d2b48c", torsoColor: "#0f9b8e", leftArmColor: "#d2b48c", rightArmColor: "#d2b48c", leftLegColor: "#284c93", rightLegColor: "#284c93" };
      bot.catalogAppearance = { equipped: { face: null, shirt: "shirt-basic-white", pants: "pants-black-jeans", hat: [], hair: [], emote: ["emote-wave"], icon: "icon-player-avatar" }, accessoryColors: {}, ownedItems: ["shirt-basic-white", "pants-black-jeans", "emote-wave", "icon-player-avatar"] };
    }
    if (name === "RuruChan") {
      bot.catalogAppearance = {
        equipped: { face: "face-fumo", shirt: "shirt-ruru", pants: "pants-ruru", hat: [], hair: ["hair-ruru"], emote: ["emote-point"], icon: "icon-fumo" },
        accessoryColors: { "hair-ruru": "#c78fc6" },
        ownedItems: ["face-fumo", "shirt-ruru", "pants-ruru", "hair-ruru", "emote-point", "icon-fumo"],
      };
    }
    botBehaviorTraits.set(id, {
      dodgeChance: level >= 4 ? 0.6 : 0.42,
      rush: level >= 3 && Math.random() < (level >= 5 ? 0.82 : 0.48),
      jumpSpam: Math.random() < 0.19,
      danceOnKill: Math.random() < 0.56,
    });
    botIdleSpeakAt.set(id, Date.now() + 12_000 + Math.random() * 24_000);
    return bot;
  };


  const send = (socket: WebSocket, message: unknown): void => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  };

  const privateServerControls: PrivateServerControls = {
    kickMember(roomCode, userId, reason) {
      const connection = [...connections.values()].find(
        (candidate) => candidate.roomCode === roomCode && candidate.userId === userId,
      );
      if (!connection) return;
      send(connection.socket, {
        type: "error",
        code: "PRIVATE_SERVER_BANNED",
        message: reason,
      });
      connection.socket.close(1008, reason);
    },
    shutdown(roomCode, reason) {
      for (const connection of connections.values()) {
        if (connection.roomCode !== roomCode) continue;
        send(connection.socket, {
          type: "error",
          code: "PRIVATE_SERVER_SHUTDOWN",
          message: reason,
        });
        connection.socket.close(1008, reason);
      }
    },
  };
  activePrivateServerControls = privateServerControls;

  const broadcast = (
    roomCode: string | null,
    message: unknown,
    except?: WebSocket,
  ): void => {
    for (const connection of connections.values()) {
      if (
        connection.roomCode === roomCode &&
        connection.socket !== except
      ) {
        send(connection.socket, message);
      }
    }
  };

  const serializePlayers = (
    roomCode: string | null,
    exceptId?: string,
  ): PublicPlayer[] => {
    const humans = [...connections.values()]
      .filter(({ player, roomCode: connectionRoom }) => connectionRoom === roomCode && player.id !== exceptId)
      .map(({ player }) => player);
    const bots = [...botMapForRoom(roomCode).values()];
    return [...humans, ...bots];
  };

  const broadcastPlayer = (roomCode: string | null, player: PublicPlayer, except?: WebSocket) => {
    broadcast(roomCode, { type: "player-updated", player }, except);
  };

  const broadcastKillFeed = (roomCode: string | null, text: string) => {
    if (![...connections.values()].some((connection) => connection.roomCode === roomCode)) return;
    const key = roomKey(roomCode);
    const entry = { id: randomUUID(), text: text.slice(0, 180), sentAt: Date.now() };
    const entries = [...(recentKillFeed.get(key) ?? []), entry].slice(-8);
    recentKillFeed.set(key, entries);
    broadcast(roomCode, { type: "kill-feed", entry });
  };

  const addChatMessage = (roomCode: string | null, authorId: string, author: string, text: string) => {
    const message: ChatMessage = { id: randomUUID(), authorId, author, text: text.slice(0, 240), sentAt: Date.now() };
    const key = roomKey(roomCode);
    const entries = [...(recentChat.get(key) ?? []), message].slice(-MAX_CHAT_MESSAGES);
    recentChat.set(key, entries);
    // Bot speech is public chat: guests may read it even though they cannot send messages.
    broadcast(roomCode, { type: "chat-message", message });
    return message;
  };

  const botSay = (roomCode: string | null, botId: string, moment: BotDialogueMoment, victimName?: string) => {
    const bot = botMapForRoom(roomCode).get(botId);
    if (!bot || ![...connections.values()].some((connection) => connection.roomCode === roomCode)) return;
    const now = Date.now();
    if (now < (botChatCooldowns.get(botId) ?? 0)) return;
    botChatCooldowns.set(botId, now + 4_000 + Math.random() * 3_000);
    const characterLines = BOT_CHARACTER_DIALOGUE[bot.displayName]?.[moment];
    // Rocket Arena has its own lines (the generic ones talk about Crossroads landmarks).
    const arenaLines = isRocketArenaRoom(roomCode) ? BOT_DIALOGUE_ROCKET_ARENA[moment] : undefined;
    const lines = characterLines?.length ? characterLines : arenaLines?.length ? arenaLines : BOT_DIALOGUE[moment];
    let text = lines[Math.floor(Math.random() * lines.length)]!;
    if (victimName && moment === "kill" && !characterLines?.length && Math.random() < 0.45) text = `gg ${victimName}`;
    else if (victimName && text.includes("{victim}")) text = text.replaceAll("{victim}", victimName);
    addChatMessage(roomCode, bot.id, bot.displayName, text);
  };

  const startBotVictoryTaunt = (roomCode: string | null, botId: string) => {
    const bot = botMapForRoom(roomCode).get(botId);
    const traits = botBehaviorTraits.get(botId);
    if (!bot || !traits?.danceOnKill || Math.random() > 0.48) {
      if (bot && Math.random() < 0.65) botSay(roomCode, botId, Math.random() < 0.25 ? "toxicity" : "taunt");
      return;
    }
    const dances = ["emote-cheer", "emote-edance", "emote-caramell-dansen", "emote-gangnam-style", "emote-mannrobics", "emote-reisen-overdrive"];
    botEmoteIds.set(botId, dances[Math.floor(Math.random() * dances.length)]!);
    botEmoteUntil.set(botId, Date.now() + 2_400 + Math.random() * 1_500);
  };

  const toolLabel = (tool?: string) => ({
    ClassicSword: "Sword", Slingshot: "Slingshot", Superball: "Superball",
    ClassicTimebomb: "Timebomb", ClassicTrowel: "Trowel", PaintballGun: "Paintball Gun",
    RocketLauncher: "Rocket Launcher", RocketBoots: "Rocket Boots", MultiLauncher: "Multi-Launcher",
    Ghostwalker: "Ghostwalker", Venomshank: "Venomshank", Windforce: "Windforce", Firebrand: "Firebrand", Illumina: "Illumina",
    Darkheart: "Darkheart", IceDagger: "Ice Dagger", ShadowSphere: "ShadowSphere", ShieldSphere: "ShieldSphere", MedKit: "MedKit", Touchstone: "Touchstone",
  } as Record<string, string>)[tool ?? ""] ?? (tool || "Unknown");

  const destroyTrowelWallBricksAt = (roomCode: string | null, center: { x: number; y: number; z: number }, radius: number) => {
    const key = roomKey(roomCode);
    const walls = recentTrowelWalls.get(key) ?? [];
    const radiusSquared = radius * radius;
    for (const wall of walls) {
      const destroyed = new Set(wall.destroyedBricks ?? []);
      const newIndices: number[] = [];
      const rightX = Math.cos(wall.yaw);
      const rightZ = -Math.sin(wall.yaw);
      const forwardX = Math.sin(wall.yaw);
      const forwardZ = Math.cos(wall.yaw);
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 12; column += 1) {
          const index = row * 12 + column;
          if (destroyed.has(index)) continue;
          const bx = wall.x + rightX * (column - 5.5) + forwardX * 0.04;
          const by = wall.y + row + 0.5;
          const bz = wall.z + rightZ * (column - 5.5) + forwardZ * 0.04;
          const dx = Math.max(0, Math.abs(center.x - bx) - 0.5);
          const dy = Math.max(0, Math.abs(center.y - by) - 0.5);
          const dz = Math.max(0, Math.abs(center.z - bz) - 0.5);
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;
          destroyed.add(index);
          newIndices.push(index);
        }
      }
      if (newIndices.length > 0) {
        wall.destroyedBricks = [...destroyed];
        broadcast(roomCode, { type: "trowel-wall-damaged", wallId: wall.id, brickIndices: newIndices, sentAt: Date.now() });
      }
    }
  };

  const storeAndBroadcastWorldDamage = (roomCode: string | null, center: { x: number; y: number; z: number }, radius: number) => {
    const now = Date.now();
    const damage = { id: randomUUID(), x: center.x, y: center.y, z: center.z, radius, sentAt: now };
    const list = (recentWorldDamage.get(roomKey(roomCode)) ?? []).filter((item) => now - item.sentAt < 15_000).slice(-99);
    list.push(damage);
    recentWorldDamage.set(roomKey(roomCode), list);
    const key = roomKey(roomCode);
    const destroyed = destroyedWorldParts.get(key) ?? new Map<number, number>();
    for (const part of navigationForRoom(roomCode).world.parts) {
      if (part.worldIndex === undefined) continue;
      const rootName = part.path?.[0] ?? "";
      const isDestructibleRoot = DESTRUCTIBLE_WORLD_ROOTS.has(rootName);
      // Rocket Arena's imported place groups its buildable brickwork under Regen/Cube.
      // Keep lava, spawns, and giant structural slabs intact; small arena bricks can break.
      const isSmallRocketArenaCover = isRocketArenaRoom(roomCode)
        && (rootName === "Regen" || rootName === "Cube")
        && Math.max(...part.size) <= 18
        && Math.min(...part.size) < 12;
      if (!isDestructibleRoot && !isSmallRocketArenaCover) continue;
      const dx = Math.max(0, Math.abs(center.x - part.position[0]) - part.size[0] / 2);
      const dy = Math.max(0, Math.abs(center.y - part.position[1]) - part.size[1] / 2);
      const dz = Math.max(0, Math.abs(center.z - part.position[2]) - part.size[2] / 2);
      if (dx * dx + dy * dy + dz * dz <= radius * radius) destroyed.set(part.worldIndex, now + 15_000);
    }
    if (destroyed.size) destroyedWorldParts.set(key, destroyed);
    destroyTrowelWallBricksAt(roomCode, center, radius);
    broadcast(roomCode, { type: "world-damage", damage });
  };

  const findProjectile = (connection: Connection, projectileId: string, kind?: MultiplayerProjectileEvent["kind"]) =>
    (recentProjectiles.get(roomKey(connection.roomCode)) ?? []).find((projectile) =>
      projectile.id === projectileId && projectile.ownerId === connection.player.id && (!kind || projectile.kind === kind),
    );

  const projectileCanReach = (projectile: MultiplayerProjectileEvent, point: [number, number, number], now = Date.now()) => {
    const age = (now - projectile.sentAt) / 1000;
    if (age < -0.05 || age > projectile.duration + 1.25) return false;
    // Sample a small time window to account for ordinary network transit between
    // the launch packet, client collision, and server collision report.
    const low = Math.max(0, age - 0.45);
    const high = Math.min(projectile.duration, age + 0.08);
    let closest = Infinity;
    const gravity = projectile.kind === "rocket" || projectile.kind === "timebomb" ? 0
      : projectile.kind === "paintball" ? 106.2 : 196.2;
    for (let step = 0; step <= 8; step += 1) {
      const t = low + ((high - low) * step) / 8;
      const expected: [number, number, number] = [
        projectile.position[0] + projectile.velocity[0] * t,
        projectile.position[1] + projectile.velocity[1] * t - 0.5 * gravity * t * t,
        projectile.position[2] + projectile.velocity[2] * t,
      ];
      closest = Math.min(closest, Math.hypot(point[0] - expected[0], point[1] - expected[1], point[2] - expected[2]));
    }
    const speed = Math.hypot(...projectile.velocity);
    const tolerance = projectile.kind === "rocket" ? 26 : projectile.kind === "paintball" ? 20 : projectile.kind === "superball" ? 30 : 22;
    return closest <= Math.max(tolerance, speed * 0.12);
  };

  const applyExplosion = (connection: Connection, explosion: { x: number; y: number; z: number; radius: number; damage: number; kind: "rocket" | "timebomb"; projectileId: string }) => {
    const now = Date.now();
    const radius = Math.min(explosion.kind === "rocket" ? 5 : 14, explosion.radius);
    const maxDistance = Math.min(14, radius);
    const damageCap = 100;
    const damage = Math.min(damageCap, explosion.damage);
    const tool = explosion.kind === "rocket" ? (connection.player.state.tool === "MultiLauncher" ? "MultiLauncher" : "RocketLauncher") : "ClassicTimebomb";
    broadcast(connection.roomCode, {
      type: "explosion-detonated",
      explosion: { ...explosion, radius, damage, id: randomUUID(), ownerId: connection.player.id, sentAt: now },
    });
    storeAndBroadcastWorldDamage(connection.roomCode, explosion, maxDistance);
    if (isRocketArenaRoom(connection.roomCode) && explosion.kind === "rocket") {
      void awardRocketArenaBadge(connection, "demolition-crew");
    }

    const humans = [...connections.values()].filter((target) => target.roomCode === connection.roomCode && target.player.state.health > 0);
    for (const target of humans) {
      const dx = target.player.state.x - explosion.x;
      const dy = target.player.state.y + 0.6 - explosion.y;
      const dz = target.player.state.z - explosion.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance >= radius) continue;
      const amount = Math.max(1, damage * (1 - distance / radius));
      const previousDamager = lastDamagerByTarget.get(target.player.id);
      lastDamagerByTarget.set(target.player.id, connection.player.id);
      setPlayerHealth(target, target.player.state.health - amount, connection.player.id, tool, previousDamager);
    }

    const bots = botMapForRoom(connection.roomCode);
    for (const bot of bots.values()) {
      if (bot.state.health <= 0) continue;
      const dx = bot.state.x - explosion.x;
      const dy = bot.state.y + 0.6 - explosion.y;
      const dz = bot.state.z - explosion.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance >= radius) continue;
      const amount = Math.max(1, damage * (1 - distance / radius));
      const previousDamager = lastDamagerByTarget.get(bot.id);
      lastDamagerByTarget.set(bot.id, connection.player.id);
      damageBot(connection.roomCode, bot.id, amount, connection, previousDamager, tool);
    }
  };

  const awardRewards = async (connection: Connection, currencyBase = 0, badgeIds: string[] = []) => {
    const oldBadges = connection.player.badges ?? [];
    const requestedBadges = [...new Set(badgeIds)];
    const unlocked = requestedBadges.filter((badge) => badgeIdsSet.has(badge) && !oldBadges.includes(badge));
    const privateEarningsBlocked = isPersistentPrivateServerCode(connection.roomCode) && privateRoomEarningsDisabled.has(roomKey(connection.roomCode));
    const totalCurrency = privateEarningsBlocked ? 0 : Math.max(0, Math.floor(currencyBase)) + unlocked.length * 10;
    if (totalCurrency <= 0 && unlocked.length === 0) return;
    connection.player = {
      ...connection.player,
      currency: Math.max(0, (connection.player.currency ?? 0) + totalCurrency),
      badges: [...oldBadges, ...unlocked],
    };
    if (connection.userId && (totalCurrency > 0 || unlocked.length > 0)) {
      try {
        if (unlocked.length > 0) {
          await db.insert(badgeAwardsTable).values(unlocked.map((badgeId) => ({ userId: connection.userId!, gameId: "crossroads", badgeId, awardedAt: new Date() }))).onConflictDoNothing();
        }
        await db.update(playerProfilesTable).set({
          ...(totalCurrency > 0 ? { crossroadsCurrency: sql`${playerProfilesTable.crossroadsCurrency} + ${totalCurrency}` } : {}),
          ...(unlocked.length > 0 ? { crossroadsBadges: sql`${playerProfilesTable.crossroadsBadges} || ${JSON.stringify(unlocked)}::jsonb` } : {}),
          updatedAt: new Date(),
        }).where(eq(playerProfilesTable.userId, connection.userId));
      } catch (error) {
        logger.warn({ err: error, userId: connection.userId }, "Could not persist Crossroads rewards");
      }
    }
    broadcastPlayer(connection.roomCode, connection.player);
  };

  const grantCatalogReward = async (connection: Connection, itemId: string) => {
    const item = CATALOG_ITEM_BY_ID.get(itemId);
    if (!item?.rewardOnly) return;
    const appearance = connection.player.catalogAppearance ?? { equipped: { face: null, shirt: null, pants: null, hat: [], hair: [], emote: ["emote-wave"], icon: "icon-player-avatar" }, accessoryColors: {}, ownedItems: [...DEFAULT_OWNED_CATALOG_ITEMS] };
    const currentOwned = [...new Set([...(appearance.ownedItems ?? []), ...DEFAULT_OWNED_CATALOG_ITEMS])];
    if (currentOwned.includes(itemId)) return;
    connection.player = { ...connection.player, catalogAppearance: { ...appearance, ownedItems: [...currentOwned, itemId] } };
    if (connection.userId) {
      try {
        await db.update(playerProfilesTable).set({
          catalogOwnedItems: sql`CASE WHEN COALESCE(${playerProfilesTable.catalogOwnedItems}, '[]'::jsonb) @> ${JSON.stringify([itemId])}::jsonb THEN COALESCE(${playerProfilesTable.catalogOwnedItems}, '[]'::jsonb) ELSE COALESCE(${playerProfilesTable.catalogOwnedItems}, '[]'::jsonb) || ${JSON.stringify([itemId])}::jsonb END`,
          updatedAt: new Date(),
        }).where(eq(playerProfilesTable.userId, connection.userId));
      } catch (error) {
        logger.warn({ err: error, userId: connection.userId, itemId }, "Could not persist catalog achievement reward");
      }
    }
    broadcastPlayer(connection.roomCode, connection.player);
  };

  const badgeIdsSet = new Set([
    "first-kill", "ten-kills", "first-death", "battle-armor", "bomb-kill",
    "level-5-bot", "pussy-out", "potential-man", "one-shot-wonder",
    "sword-saint", "paintball-pro", "rocket-ace", "comeback-kid", "avenger",
    "double-trouble", "full-arsenal", "guardian", "skybound", "survivor", "ruru-chan-slayer", "herobrine-hunter",
  ]);

  const awardDeathBadge = (connection: Connection) => {
    if ((connection.player.state.deaths ?? 0) === 1) void awardRewards(connection, 0, ["first-death"]);
  };

  const knockoutAchievementIds = (killer: Connection, target: PublicPlayer, killTool?: string): string[] => {
    const achievements: string[] = [];
    killer.kosThisLife += 1;
    if (killTool) {
      killer.weaponKOs[killTool] = (killer.weaponKOs[killTool] ?? 0) + 1;
      if (!killer.koWeapons.includes(killTool)) killer.koWeapons.push(killTool);
    }
    if (killTool === "ClassicSword") achievements.push("sword-saint");
    if (killTool === "PaintballGun" && (killer.weaponKOs.PaintballGun ?? 0) >= 5) achievements.push("paintball-pro");
    if (killTool === "RocketLauncher" && (killer.weaponKOs.RocketLauncher ?? 0) >= 5) achievements.push("rocket-ace");
    if (killer.player.state.health > 0 && killer.player.state.health <= 25) achievements.push("comeback-kid");
    if (lastDamagerByTarget.get(killer.player.id) === target.id) achievements.push("avenger");
    if (killer.kosThisLife >= 2) achievements.push("double-trouble");
    if (killer.koWeapons.length >= 4) achievements.push("full-arsenal");
    if (killer.player.state.armor) achievements.push("guardian");
    return achievements;
  };

  const awardRocketArenaBadge = async (connection: Connection, badgeId: (typeof ROCKET_ARENA_BADGES)[number]["id"]) => {
    if (!isRocketArenaRoom(connection.roomCode) || !ROCKET_ARENA_BADGES.some((badge) => badge.id === badgeId)) return;
    const previous = connection.player.badges ?? [];
    if (previous.includes(badgeId)) return;
    connection.player = { ...connection.player, badges: [...previous, badgeId] };
    if (connection.userId) {
      try {
        await db.insert(badgeAwardsTable).values({ userId: connection.userId, gameId: "rocket-arena", badgeId, awardedAt: new Date() }).onConflictDoNothing();
      } catch (error) { logger.warn({ err: error, userId: connection.userId, badgeId }, "Could not persist Rocket Arena badge"); }
    }
    broadcastPlayer(connection.roomCode, connection.player);
  };

  /** The hub around the SafePlate (where the four teleport gates are): nobody can be hurt and nobody fights there. */
  const isInSfothSafeBox = (position: { x: number; y: number; z: number }): boolean => {
    const feet = position.y - 2.5;
    return Math.abs(position.x - SFOTH_SAFE_PLATE.x) <= SFOTH_SAFE_PLATE.half + 2
      && Math.abs(position.z - SFOTH_SAFE_PLATE.z) <= SFOTH_SAFE_PLATE.half + 2
      && feet >= SFOTH_SAFE_PLATE.y - 3 && feet <= SFOTH_SAFE_PLATE.y + 28;
  };
  const isSfothShielded = (connection: Connection): boolean => {
    if (!isSfothRoom(connection.roomCode)) return false;
    if ((sfothEntities.get(connection.player.id)?.shieldUntil ?? 0) > Date.now()) return true;
    return isInSfothSafeBox(connection.player.state);
  };
  const setPlayerHealth = (connection: Connection, health: number, killerId?: string, killTool?: string, priorDamager?: string, deathCause?: string) => {
    const previous = connection.player.state.health;
    const now = Date.now();
    if (health < previous && deathCause !== "froze solid" && deathCause !== "was poisoned" && (killerId !== undefined || health > 0) && isSfothShielded(connection)) return;
    if (health < previous && now < (connection.player.spawnProtectionEndsAt ?? 0)) return;
    if (health < previous) connection.lastDamageAt = now;
    const previousDamager = priorDamager ?? lastDamagerByTarget.get(connection.player.id);
    const next = Math.max(0, Math.min(connection.player.state.armor ? 200 : 100, health));
    const died = previous > 0 && next <= 0;
    if (died) rocketArenaKillStreaks.delete(connection.player.id);
    if (died && isSfothRoom(connection.roomCode)) sfothOnDeath(connection.roomCode, connection.player.id);
    else if (died && sfothEntities.has(connection.player.id)) sfothOnDeath(connection.roomCode, connection.player.id, false);
    connection.player = {
      ...connection.player,
      state: {
        ...connection.player.state,
        health: next,
        deaths: connection.player.state.deaths + (died ? 1 : 0),
        armor: died ? false : connection.player.state.armor,
      },
    };
    if (isCrossroadsRoom(connection.roomCode) && next > 0 && next < 5 && killerId && killerId !== connection.player.id) {
      const attacker = connections.get(killerId);
      if (attacker && attacker.roomCode === connection.roomCode) void awardRewards(attacker, 0, ["one-shot-wonder"]);
    }
    if (died) {
      connection.kosThisLife = 0;
      lastDamagerByTarget.delete(connection.player.id);
      if (armorClaimedByRoom.get(roomKey(connection.roomCode)) === connection.player.id) {
        armorClaimedByRoom.delete(roomKey(connection.roomCode));
        broadcast(connection.roomCode, { type: "armor-claimed", playerId: null });
      }
      if (isCrossroadsRoom(connection.roomCode)) awardDeathBadge(connection);
      let killerName: string | null = null;
      if (killerId && killerId !== connection.player.id) {
        const killer = connections.get(killerId);
        if (killer && killer.roomCode === connection.roomCode) {
          killerName = killer.player.displayName;
          const nextKOs = killer.player.state.kos + 1;
          killer.player = { ...killer.player, state: { ...killer.player.state, kos: nextKOs } };
          const target = connection.player;
          if (isRocketArenaRoom(connection.roomCode)) {
            // Rocket Arena progress belongs exclusively to its own game ID/badge IDs.
            void awardRocketArenaBadge(killer, "arena-first-ko");
            if (killTool === "RocketLauncher" || killTool === "MultiLauncher") {
              void awardRocketArenaBadge(killer, "first-rocket-ko");
            }
            if (killTool) {
              killer.weaponKOs[killTool] = (killer.weaponKOs[killTool] ?? 0) + 1;
              if (!killer.koWeapons.includes(killTool)) killer.koWeapons.push(killTool);
            }
            if (killTool === "ClassicTimebomb") void awardRocketArenaBadge(killer, "arena-timebomb");
            const streak = (rocketArenaKillStreaks.get(killer.player.id) ?? 0) + 1;
            rocketArenaKillStreaks.set(killer.player.id, streak);
            if (streak >= 3) void awardRocketArenaBadge(killer, "arena-streak");
            if (killTool === "MultiLauncher") {
              void awardRocketArenaBadge(killer, "multi-blast");
              if ((killer.weaponKOs.MultiLauncher ?? 0) >= 5) void awardRocketArenaBadge(killer, "multi-five");
            }
            if (nextKOs >= 10) void awardRocketArenaBadge(killer, "rocket-ten");
            if (killer.player.state.y >= ROCKET_ARENA_SKY_Y) void awardRocketArenaBadge(killer, "air-to-ground");
          } else if (isSfothRoom(connection.roomCode)) {
            sfothHumanKill(killer, target, killTool);
          } else {
          const badges: string[] = [];
          if (nextKOs >= 1) badges.push("first-kill");
          if (nextKOs >= 10) badges.push("ten-kills");
          if (killTool === "ClassicTimebomb") badges.push("bomb-kill");
          if (target.isBot && target.botLevel === 5) badges.push("level-5-bot");
          if (target.displayName === "RuruChan") badges.push("ruru-chan-slayer");
          if (previousDamager && previousDamager !== killerId) {
            killer.stolenKills += 1;
            if (killer.stolenKills >= 3) badges.push("potential-man");
          }
          badges.push(...knockoutAchievementIds(killer, target, killTool));
          void awardRewards(killer, 2 + (target.isBot && target.botLevel === 5 ? 5 : 0), badges);
          }
        } else {
          const botKiller = botMapForRoom(connection.roomCode).get(killerId);
          if (botKiller) {
            if (isSfothRoom(connection.roomCode)) sfothBotKill(connection.roomCode, killerId, killTool);
            killerName = botKiller.displayName;
            const updatedBot = { ...botKiller, state: { ...botKiller.state, kos: botKiller.state.kos + 1 } };
            botMapForRoom(connection.roomCode).set(killerId, updatedBot);
            broadcastPlayer(connection.roomCode, updatedBot);
            botSay(connection.roomCode, killerId, "kill", connection.player.displayName);
            startBotVictoryTaunt(connection.roomCode, killerId);
          }
        }
      }
      if (killerName) broadcastKillFeed(connection.roomCode, `${killerName} killed ${connection.player.displayName} with ${toolLabel(killTool ?? "ClassicSword")}`);
      else broadcastKillFeed(connection.roomCode, `${connection.player.displayName} ${deathCause || "fell into the void"}.`);
      if (Math.random() < 0.38) {
        const bots = botMapForRoom(connection.roomCode);
        for (const bot of bots.values()) if (bot.displayName !== killerName && Math.random() < 0.18) botSay(connection.roomCode, bot.id, "taunt");
      }
    }
    broadcastPlayer(connection.roomCode, connection.player);
  };

  const clearBotRuntime = (botId: string) => {
    botRespawns.delete(botId);
    for (const key of [...botAttackCooldowns.keys()]) if (key === botId || key.startsWith(`${botId}:`)) botAttackCooldowns.delete(key);
    botVerticalVelocity.delete(botId);
    botNextJumpAt.delete(botId);
    botBouncerCooldowns.delete(botId);
    botHazardDamageAt.delete(botId);
    botLungeUntil.delete(botId);
    botWanderTargets.delete(botId);
    botMovementProgress.delete(botId);
    botStuckCounts.delete(botId);
    botTargetIds.delete(botId);
    botLastDamagedAt.delete(botId);
    botLastRegenAt.delete(botId);
    botChatCooldowns.delete(botId);
    botBehaviorTraits.delete(botId);
    botDodgeUntil.delete(botId);
    botDodgeGoals.delete(botId);
    botNextDodgeAt.delete(botId);
    botIdleSpeakAt.delete(botId);
    botEmoteUntil.delete(botId);
    botEmoteIds.delete(botId);
    botPaths.delete(botId);
    lastDamagerByTarget.delete(botId);
    for (const [id, sim] of simulatedBotProjectiles) if (sim.projectile.ownerId === botId) simulatedBotProjectiles.delete(id);
  };

  const clearRoomState = (roomCode: string | null) => {
    const key = roomKey(roomCode);
    recentChat.delete(key);
    recentKillFeed.delete(key);
    roomStartedAt.delete(key);
    recentWorldDamage.delete(key);
    recentTrowelWalls.delete(key);
    recentPaintSplats.delete(key);
    recentPaintColors.delete(key);
    const oldProjectiles = recentProjectiles.get(key) ?? [];
    for (const projectile of oldProjectiles) {
      consumedProjectileIds.delete(projectile.id);
      damagedTargetsByProjectile.delete(projectile.id);
    }
    recentProjectiles.delete(key);
    armorClaimedByRoom.delete(key);
    destroyedWorldParts.delete(key);
    botsFrozenRooms.delete(key);
    botsRemovedRooms.delete(key);
    sfothStands.delete(key);
    sfothPlateTriggeredAt.delete(key);
    for (const [id, sim] of simulatedBotProjectiles) if (roomKey(sim.roomCode) === key) simulatedBotProjectiles.delete(id);
  };

  const adjustBots = (roomCode: string | null): void => {
    const humans = [...connections.values()].filter((connection) => connection.roomCode === roomCode);
    const key = roomKey(roomCode);
    // A room exists only while at least one real participant is connected. Clear its
    // simulated NPCs and all match-only state as soon as the final human leaves.
    if (humans.length === 0) {
      const bots = botsByRoom.get(key);
      if (bots) for (const id of bots.keys()) clearBotRuntime(id);
      botsByRoom.delete(key);
      clearRoomState(roomCode);
      return;
    }
    if (botsRemovedRooms.has(key)) return;
    const targetCount = Math.max(0, MAX_PLAYERS - humans.length);
    const bots = botMapForRoom(roomCode);
    while (bots.size > targetCount) {
      const id = [...bots.keys()].at(-1);
      if (!id) break;
      bots.delete(id);
      clearBotRuntime(id);
      broadcast(roomCode, { type: "player-left", id });
    }
    const existingNames = new Set([
      ...humans.map((connection) => connection.player.displayName),
      ...[...bots.values()].map((bot) => bot.displayName),
    ]);
    while (bots.size < targetCount) {
      const bot = createBot(existingNames, undefined, undefined, roomCode);
      existingNames.add(bot.displayName);
      bots.set(bot.id, bot);
      botVerticalVelocity.set(bot.id, 0);
      botNextJumpAt.set(bot.id, Date.now() + 500 + Math.random() * 1_000);
      botLastDamagedAt.set(bot.id, 0);
      botLastRegenAt.set(bot.id, Date.now());
      botWanderTargets.set(bot.id, { x: bot.state.x, z: bot.state.z, nextThinkAt: Date.now() });
      botMovementProgress.set(bot.id, { x: bot.state.x, z: bot.state.z, at: Date.now() });
      broadcast(roomCode, { type: "player-joined", player: bot });
      botSay(roomCode, bot.id, "spawn");
    }
    logger.info({ room: key, humans: humans.length, bots: bots.size, total: humans.length + bots.size }, "Crossroads room bot population synchronized");
  };

  const damageBot = (roomCode: string | null, botId: string, damage: number, attacker?: Connection, priorDamager?: string, killTool?: string, botAttackerId?: string, deathCause?: string, bypassSpawnProtection = false) => {
    const bots = botMapForRoom(roomCode);
    const bot = bots.get(botId);
    const now = Date.now();
    if (!bot || bot.state.health <= 0 || (!bypassSpawnProtection && now < (bot.spawnProtectionEndsAt ?? 0)) || botAttackerId === botId) return;
    if (isSfothRoom(roomCode) && !bypassSpawnProtection && ((attacker || botAttackerId) || deathCause !== "froze solid") && ((sfothEntities.get(botId)?.shieldUntil ?? 0) > now || isInSfothSafeBox(bot.state))) return;
    const attackerId = attacker?.player.id ?? botAttackerId;
    const previousDamager = priorDamager ?? lastDamagerByTarget.get(botId);
    botLastDamagedAt.set(botId, now);
    const health = Math.max(0, bot.state.health - Math.max(0, damage));
    const defeated = bot.state.health > 0 && health <= 0;
    const updated: PublicPlayer = {
      ...bot,
      state: { ...bot.state, health, deaths: bot.state.deaths + (defeated ? 1 : 0), attacking: false, swordLunging: false,
        ...(defeated ? { emoting: false, emoteId: null } : {}) },
    };
    if (defeated) { botEmoteUntil.delete(botId); botEmoteIds.delete(botId); }
    if (defeated && isSfothRoom(roomCode)) sfothOnDeath(roomCode, botId);
    else if (defeated && sfothEntities.has(botId)) sfothOnDeath(roomCode, botId, false);
    bots.set(botId, updated);
    if (attackerId) lastDamagerByTarget.set(botId, attackerId);
    if (defeated) {
      botRespawns.set(botId, now + 3_000);
      lastDamagerByTarget.delete(botId);
      botMovementProgress.delete(botId);
      if (armorClaimedByRoom.get(roomKey(roomCode)) === botId) {
        armorClaimedByRoom.delete(roomKey(roomCode));
        broadcast(roomCode, { type: "armor-claimed", playerId: null });
      }
      botSay(roomCode, botId, deathCause?.includes("lava") ? "lava" : deathCause?.includes("void") ? "void" : "death");
      let killerName: string | null = null;
      if (attacker && isSfothRoom(roomCode)) {
        killerName = attacker.player.displayName;
        attacker.player = { ...attacker.player, state: { ...attacker.player.state, kos: attacker.player.state.kos + 1 } };
        sfothHumanKill(attacker, updated, killTool);
      } else if (attacker) {
        killerName = attacker.player.displayName;
        const kos = attacker.player.state.kos + 1;
        attacker.player = { ...attacker.player, state: { ...attacker.player.state, kos } };
        const badges: string[] = [];
        if (kos >= 1) badges.push("first-kill");
        if (kos >= 10) badges.push("ten-kills");
        if (updated.botLevel === 5) badges.push("level-5-bot");
        if (updated.displayName === "RuruChan") badges.push("ruru-chan-slayer");
        if (updated.displayName === "Herobrine") { badges.push("herobrine-hunter"); void grantCatalogReward(attacker, "hat-herobrine-head"); }
        if (killTool === "ClassicTimebomb") badges.push("bomb-kill");
        if (previousDamager && previousDamager !== attacker.player.id) {
          attacker.stolenKills += 1;
          if (attacker.stolenKills >= 3) badges.push("potential-man");
        }
        badges.push(...knockoutAchievementIds(attacker, updated, killTool));
        void awardRewards(attacker, 2 + (updated.botLevel === 5 || updated.botLevel === 6 ? 5 : 0), badges);
      } else if (botAttackerId) {
        const botKiller = bots.get(botAttackerId);
        if (botKiller && botKiller.state.health > 0) {
          if (isSfothRoom(roomCode)) sfothBotKill(roomCode, botAttackerId, killTool);
          killerName = botKiller.displayName;
          const nextKiller = { ...botKiller, state: { ...botKiller.state, kos: botKiller.state.kos + 1 } };
          bots.set(botAttackerId, nextKiller);
          broadcastPlayer(roomCode, nextKiller);
          botSay(roomCode, botAttackerId, botRevenge.get(botAttackerId) === botId ? "revenge" : "kill", updated.displayName);
          startBotVictoryTaunt(roomCode, botAttackerId);
        }
      }
      if (killerName) broadcastKillFeed(roomCode, `${killerName} killed ${updated.displayName} with ${toolLabel(killTool ?? "ClassicSword")}`);
      else broadcastKillFeed(roomCode, `${updated.displayName} ${deathCause ?? "fell into the void"}.`);
    } else if (health > 0 && health < 5 && attacker) {
      void awardRewards(attacker, 0, ["one-shot-wonder"]);
    }
    broadcastPlayer(roomCode, updated);
  };

  const worldToLocal = (part: BotMapPart, x: number, y: number, z: number) => {
    const dx = x - part.position[0];
    const dy = y - part.position[1];
    const dz = z - part.position[2];
    const r = part.rotation;
    return {
      x: (r[0] ?? 1) * dx + (r[3] ?? 0) * dy + (r[6] ?? 0) * dz,
      y: (r[1] ?? 0) * dx + (r[4] ?? 1) * dy + (r[7] ?? 0) * dz,
      z: (r[2] ?? 0) * dx + (r[5] ?? 0) * dy + (r[8] ?? 1) * dz,
    };
  };

  const findBotFloorTop = (x: number, z: number, feetY: number, maxStep = 2.25, maxDrop = 7, roomCode: string | null = null): number | null => {
    let best: number | null = null;
    const rocketArenaFloorCheck = isRocketArenaRoom(roomCode);
    for (const part of nearbyBotParts(x, z, 0, true, roomCode)) {
      const top = part.position[1] + part.size[1] / 2;
      if (top > feetY + maxStep || top < feetY - maxDrop) continue;
      // Rocket Arena's floor is lava: never plan a landing (or a path) on it.
      if (rocketArenaFloorCheck && Math.abs(top - ROCKET_ARENA_LAVA_TOP) < 0.4 && isOverArenaLava(x, z, 1)) continue;
      const local = worldToLocal(part, x, top, z);
      if (Math.abs(local.x) > part.size[0] / 2 + 0.3) continue;
      if (Math.abs(local.z) > part.size[2] / 2 + 0.3) continue;
      if (best === null || top > best) best = top;
    }
    // Replicated Trowel walls behave as climbable geometry for bot navigation.
    for (const wall of recentTrowelWalls.get(roomKey(roomCode)) ?? []) {
      if (Date.now() - wall.sentAt > 24_000) continue;
      const dx = x - wall.x, dz = z - wall.z;
      const rightX = Math.cos(wall.yaw), rightZ = -Math.sin(wall.yaw);
      const localX = dx * rightX + dz * rightZ;
      const localZ = dx * Math.sin(wall.yaw) + dz * Math.cos(wall.yaw);
      if (Math.abs(localX) > 6.05 || Math.abs(localZ) > 0.85) continue;
      const destroyed = new Set(wall.destroyedBricks ?? []);
      for (let row = 0; row < 4; row += 1) {
        const left = Array.from({ length: 12 }, (_, col) => row * 12 + col).some(index => !destroyed.has(index));
        const top = wall.y + row + 1;
        if (left && top <= feetY + maxStep && top >= feetY - maxDrop && (best === null || top > best)) best = top;
      }
    }
    return best;
  };

  const botPositionBlocked = (x: number, y: number, z: number, roomCode: string | null = null): boolean => {
    for (const part of nearbyBotParts(x, z, 8, false, roomCode)) {
      const local = worldToLocal(part, x, y, z);
      if (Math.abs(local.x) >= part.size[0] / 2 + 0.6) continue;
      if (Math.abs(local.z) >= part.size[2] / 2 + 0.6) continue;
      // Allow a character standing above a floor while rejecting walls/ceilings in its body.
      if (Math.abs(local.y) < part.size[1] / 2 + BOT_HALF_HEIGHT - 0.18) return true;
    }
    for (const wall of recentTrowelWalls.get(roomKey(roomCode)) ?? []) {
      if (Date.now() - wall.sentAt > 24_000) continue;
      const dx = x - wall.x, dz = z - wall.z;
      const localX = dx * Math.cos(wall.yaw) - dz * Math.sin(wall.yaw);
      const localZ = dx * Math.sin(wall.yaw) + dz * Math.cos(wall.yaw);
      if (Math.abs(localX) < 6.05 && Math.abs(localZ) < 0.85 && y - BOT_HALF_HEIGHT < wall.y + 4 && y + BOT_HALF_HEIGHT > wall.y) {
        const centerColumn = Math.max(0, Math.min(11, Math.round(localX + 5.5)));
        const row = Math.max(0, Math.min(3, Math.floor(y - BOT_HALF_HEIGHT - wall.y)));
        const destroyed = new Set(wall.destroyedBricks ?? []);
        if (!destroyed.has(row * 12 + centerColumn)) return true;
      }
    }
    return false;
  };

  const botCanSeeTarget = (from: PublicPlayer, target: PublicPlayer, roomCode: string | null = null): boolean => {
    const ax = from.state.x, ay = from.state.y, az = from.state.z;
    const bx = target.state.x, by = target.state.y, bz = target.state.z;
    const distance = Math.hypot(bx - ax, by - ay, bz - az);
    const samples = Math.max(2, Math.ceil(distance / 2.5));
    for (let i = 1; i < samples; i += 1) {
      const t = i / samples;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      for (const part of nearbyBotParts(x, z, 2.5, false, roomCode)) {
        const local = worldToLocal(part, x, y, z);
        if (Math.abs(local.x) < part.size[0] / 2 - 0.12 &&
            Math.abs(local.y) < part.size[1] / 2 - 0.12 &&
            Math.abs(local.z) < part.size[2] / 2 - 0.12) return false;
      }
    }
    return true;
  };

  const botCanHitLine = (from: [number, number, number], to: [number, number, number], roomCode: string | null) => {
    const a = { x: from[0], y: from[1], z: from[2] };
    const b = { x: to[0], y: to[1], z: to[2] };
    const delta = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const distance = Math.hypot(delta.x, delta.y, delta.z);
    const steps = Math.max(2, Math.ceil(distance / 2.4));
    for (let i = 1; i < steps - 1; i += 1) {
      const t = i / steps;
      const x = a.x + delta.x * t, y = a.y + delta.y * t, z = a.z + delta.z * t;
      for (const part of nearbyBotParts(x, z, 2.4, false, roomCode)) {
        const local = worldToLocal(part, x, y, z);
        if (Math.abs(local.x) < part.size[0] / 2 - 0.05 && Math.abs(local.y) < part.size[1] / 2 - 0.05 && Math.abs(local.z) < part.size[2] / 2 - 0.05) return false;
      }
    }
    return true;
  };

  const fireBotProjectile = (roomCode: string | null, bot: PublicPlayer, target: PublicPlayer, now: number) => {
    const kindByTool: Partial<Record<(typeof TOOLS)[number], MultiplayerProjectileEvent["kind"]>> = {
      RocketLauncher: "rocket", MultiLauncher: "rocket", Slingshot: "pellet", PaintballGun: "paintball",
      Superball: "superball", ClassicTimebomb: "timebomb",
    };
    const kind = kindByTool[bot.state.tool];
    if (!kind) return false;
    const key = roomKey(roomCode);
    const id = randomUUID();
    const level = bot.botLevel ?? 1;
    const origin: [number, number, number] = [bot.state.x + Math.sin(bot.state.yaw) * 1.15, bot.state.y + 1.8, bot.state.z + Math.cos(bot.state.yaw) * 1.15];
    const skill = botSkill(level);
    const errorScale = skill.aimError;
    const aim: [number, number, number] = [target.state.x, target.state.y + 1.25, target.state.z];
    // Lead the shot: predict where a moving target will be when the projectile arrives.
    const motion = targetMotion.get(target.id);
    if (motion && skill.lead > 0) {
      const projectileSpeed = kind === "rocket" ? 70 : kind === "pellet" ? 85 : kind === "paintball" ? 100 : kind === "superball" ? 200 : 40;
      const flight = Math.min(1.6, Math.hypot(target.state.x - bot.state.x, target.state.z - bot.state.z) / projectileSpeed);
      aim[0] += motion.vx * flight * skill.lead;
      aim[1] += Math.max(-4, Math.min(4, motion.vy * flight * 0.5)) * skill.lead;
      aim[2] += motion.vz * flight * skill.lead;
    }
    aim[0] += (Math.random() - 0.5) * errorScale * Math.min(5, Math.hypot(target.state.x - bot.state.x, target.state.z - bot.state.z) / 8);
    aim[1] += (Math.random() - 0.5) * errorScale * 1.2;
    aim[2] += (Math.random() - 0.5) * errorScale * Math.min(5, Math.hypot(target.state.x - bot.state.x, target.state.z - bot.state.z) / 8);
    const length = Math.hypot(aim[0] - origin[0], aim[1] - origin[1], aim[2] - origin[2]) || 1;
    const direction: [number, number, number] = [(aim[0] - origin[0]) / length, (aim[1] - origin[1]) / length, (aim[2] - origin[2]) / length];
    let velocity: [number, number, number];
    let damage = 0, duration = 5, color: number | undefined;
    if (kind === "rocket") { velocity = [direction[0] * 70, direction[1] * 70, direction[2] * 70]; damage = bot.state.tool === "MultiLauncher" ? MULTI_LAUNCHER_DAMAGE : 100; duration = bot.state.tool === "MultiLauncher" ? 8 : 10; }
    else if (kind === "pellet") { velocity = [direction[0] * 85, direction[1] * 85 + 18, direction[2] * 85]; damage = 8; duration = 2; }
    else if (kind === "paintball") { color = [0x2d7715, 0x181818, 0x1769aa, 0xb4d2e4, 0xc4281c][Math.floor(Math.random() * 5)]; velocity = [direction[0] * 100, direction[1] * 100, direction[2] * 100]; damage = 9; duration = 8; }
    else if (kind === "superball") { color = [0xc4281c, 0xf5cd30, 0x4b974b, 0x0d69ac][Math.floor(Math.random() * 4)]; velocity = [direction[0] * 200, direction[1] * 200 + 10, direction[2] * 200]; damage = 40; duration = 5; }
    else { velocity = [Math.sin(bot.state.yaw) * 8, 2.5, Math.cos(bot.state.yaw) * 8]; duration = 6; }
    const volley = bot.state.tool === "MultiLauncher" && isRocketArenaRoom(roomCode) ? [-0.20, -0.10, 0, 0.10, 0.20] : [0];
    const active = (recentProjectiles.get(key) ?? []).filter(item => now - item.sentAt < item.duration * 1000);
    for (const angle of volley) {
      const shotVelocity: [number, number, number] = angle === 0
        ? [...velocity]
        : [velocity[0] * Math.cos(angle) + velocity[2] * Math.sin(angle), velocity[1], -velocity[0] * Math.sin(angle) + velocity[2] * Math.cos(angle)];
      const shotId = volley.length === 1 ? id : randomUUID();
      const projectile: MultiplayerProjectileEvent = { id: shotId, ownerId: bot.id, kind, position: [...origin], velocity: shotVelocity, damage, duration, weapon: bot.state.tool, ...(color === undefined ? {} : { color }), sentAt: now };
      active.push(projectile);
      broadcast(roomCode, { type: "projectile-fired", projectile });
      simulatedBotProjectiles.set(shotId, { roomCode, projectile, position: [...origin], velocity: [...shotVelocity], expireAt: now + duration * 1000, ...(kind === "timebomb" ? { detonateAt: now + 5_800 } : {}) });
    }
    recentProjectiles.set(key, active.slice(-100));
    return true;
  };

  const buildBotTrowelWall = (roomCode: string | null, bot: PublicPlayer, now: number) => {
    const cooldownKey = `${bot.id}:trowel`;
    if (now < (botAttackCooldowns.get(cooldownKey) ?? 0)) return false;
    botAttackCooldowns.set(cooldownKey, now + 4_500);
    const yaw = bot.state.yaw;
    const wall = { id: randomUUID(), ownerId: bot.id, x: bot.state.x + Math.sin(yaw) * 6.5, y: bot.state.y - BOT_HALF_HEIGHT, z: bot.state.z + Math.cos(yaw) * 6.5, yaw, color: [0x0d69ac, 0x4b974b, 0xc4281c, 0xf5cd30, 0x957977][Math.floor(Math.random() * 5)], sentAt: now, destroyedBricks: [] as number[] };
    const key = roomKey(roomCode);
    const walls = (recentTrowelWalls.get(key) ?? []).filter(item => now - item.sentAt < 24_000);
    walls.push(wall); recentTrowelWalls.set(key, walls.slice(-80));
    broadcast(roomCode, { type: "trowel-wall-built", wall });
    botPaths.delete(bot.id); // Map geometry changed; force a fresh route calculation.
    return true;
  };

  /** Global route over the game's own graph. Returns false when the local planner should handle the request instead. */
  const planGraphPath = (bot: PublicPlayer, goalX: number, goalZ: number, goalCenterY: number | undefined, now: number, roomCode: string | null): boolean => {
    const graph = graphForRoom(roomCode);
    if (!graph || graph.count === 0) return false;
    if (isRocketArenaRoom(roomCode) && bot.state.tool === "RocketBoots") return false; // boots fly: keep the boots planner
    const level = bot.botLevel ?? 1;
    const feetY = bot.state.y - BOT_HALF_HEIGHT - 0.15;
    const goalFeet = goalCenterY === undefined ? undefined : goalCenterY - BOT_HALF_HEIGHT - 0.15;
    // Close and on the same level: steering straight at it beats hopping node to node.
    if (Math.hypot(goalX - bot.state.x, goalZ - bot.state.z) < 14 && (goalFeet === undefined || Math.abs(goalFeet - feetY) < 2.5)) return false;
    const start = graph.support(bot.state.x, feetY, bot.state.z);
    if (start < 0) return false;
    let goal = goalFeet === undefined
      ? graph.nearest(goalX, feetY, goalZ, 16, 60)
      : graph.nearest(goalX, goalFeet, goalZ, 14, 7);
    if (goal < 0) goal = graph.nearest(goalX, goalFeet ?? feetY, goalZ, 28, 80);
    if (goal < 0) return false;
    const result = graph.find(start, goal, goalX, goalZ, goalFeet);
    const points: Array<{ x: number; z: number; y: number; link: NavLink }> = [];
    for (let i = 1; i < result.path.length; i += 1) {
      const from = result.path[i - 1]!; const to = result.path[i]!;
      points.push({ x: graph.xs[to]!, z: graph.zs[to]!, y: graph.ys[to]! + BOT_HALF_HEIGHT + 0.15, link: linkBetween(graph, from, to) ?? "walk" });
    }
    // Collapse straight runs of level walking so bots don't zig-zag between neighbouring nodes.
    const waypoints = points.filter((point, i) => {
      const before = points[i - 1]; const after = points[i + 1];
      if (!before || !after || point.link !== "walk" || after.link !== "walk" || before.link !== "walk") return true;
      if (Math.abs(point.y - before.y) > 0.3 || Math.abs(after.y - point.y) > 0.3) return true;
      const ax = point.x - before.x, az = point.z - before.z, bx = after.x - point.x, bz = after.z - point.z;
      const lengths = Math.hypot(ax, az) * Math.hypot(bx, bz);
      return !(lengths > 0 && Math.abs(ax * bz - az * bx) < 0.12 * lengths && ax * bx + az * bz > 0);
    });
    botPaths.set(bot.id, { goalX, goalZ, waypoints, index: 0, nextAt: now + (level >= 5 ? 700 : 1_000), graph: true });
    return true;
  };

  const planBotPath = (bot: PublicPlayer, goalX: number, goalZ: number, now: number, roomCode: string | null, goalCenterY?: number) => {
    if (planGraphPath(bot, goalX, goalZ, goalCenterY, now, roomCode)) return;
    const level = bot.botLevel ?? 1;
    const grid = 6;
    const start = { gx: Math.round(bot.state.x / grid), gz: Math.round(bot.state.z / grid), y: bot.state.y };
    const pathBound = 36;
    const goal = { gx: Math.max(-pathBound, Math.min(pathBound, Math.round(goalX / grid))), gz: Math.max(-pathBound, Math.min(pathBound, Math.round(goalZ / grid))) };
    const startKey = `${start.gx},${start.gz}`;
    const goalKey = `${goal.gx},${goal.gz}`;
    const targetY = Math.abs(goalX - bot.state.x) + Math.abs(goalZ - bot.state.z) < 12 ? bot.state.y : undefined;
    type OpenNode = { gx: number; gz: number; y: number; g: number; f: number };
    const open: OpenNode[] = [];
    const pushOpen = (node: OpenNode) => {
      let index = open.length;
      open.push(node);
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (open[parent]!.f <= node.f) break;
        open[index] = open[parent]!;
        index = parent;
      }
      open[index] = node;
    };
    const popOpen = (): OpenNode | undefined => {
      if (!open.length) return undefined;
      const first = open[0]!;
      const last = open.pop()!;
      if (open.length) {
        let index = 0;
        while (true) {
          const left = index * 2 + 1;
          const right = left + 1;
          if (left >= open.length) break;
          const child = right < open.length && open[right]!.f < open[left]!.f ? right : left;
          if (open[child]!.f >= last.f) break;
          open[index] = open[child]!;
          index = child;
        }
        open[index] = last;
      }
      return first;
    };
    pushOpen({ ...start, g: 0, f: Math.hypot(goal.gx - start.gx, goal.gz - start.gz) });
    const cameFrom = new Map<string, string>();
    const nodeY = new Map<string, number>([[startKey, start.y]]);
    const gScore = new Map<string, number>([[startKey, 0]]);
    const closed = new Set<string>();
    let found: string | null = null;
    let expansions = 0;
    const directions = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] as const;
    while (open.length && expansions < (isRocketArenaRoom(roomCode) ? (level >= 5 ? 900 : 620) : (level >= 5 ? 560 : 360))) {
      const current = popOpen();
      if (!current) break;
      const key = `${current.gx},${current.gz}`;
      if (closed.has(key)) continue;
      closed.add(key);
      expansions += 1;
      if (Math.hypot(goal.gx - current.gx, goal.gz - current.gz) <= 1.25) { found = key; break; }
      for (const [dx, dz] of directions) {
        const gx = current.gx + dx, gz = current.gz + dz;
        if (Math.abs(gx) > pathBound || Math.abs(gz) > pathBound) continue;
        const nextKey = `${gx},${gz}`;
        if (closed.has(nextKey)) continue;
        const x = gx * grid, z = gz * grid;
        const feet = current.y - BOT_HALF_HEIGHT;
        const usesBoots = isRocketArenaRoom(roomCode) && bot.state.tool === "RocketBoots";
        const stepUp = usesBoots ? 18 : botJumpReach(level);
        // Climbing is limited by step height, but bots may freely drop to a lower floor.
        const floor = findBotFloorTop(x, z, feet, stepUp, usesBoots ? 60 : BOT_MAX_DROP, roomCode);
        if (floor === null) continue;
        const y = floor + BOT_HALF_HEIGHT + 0.15;
        if (botPositionBlocked(x, y, z, roomCode)) continue;
        const rise = y - current.y;
        if (rise > stepUp) continue;
        const drop = Math.max(0, -rise);
        // Prefer stairs/ramps, but a ledge drop is a perfectly valid route.
        const movementCost = (dx && dz ? Math.SQRT2 : 1) * grid
          + (rise > 0 ? rise * (rise > 1 ? 1.15 : 0.4) : drop * 0.12 + (drop > 14 ? 5 : 0));
        const tentative = current.g + movementCost;
        if (tentative >= (gScore.get(nextKey) ?? Infinity)) continue;
        cameFrom.set(nextKey, key);
        gScore.set(nextKey, tentative);
        nodeY.set(nextKey, y);
        const heuristic = Math.hypot(goal.gx - gx, goal.gz - gz) * grid + (targetY === undefined ? 0 : Math.abs(targetY - y) * 0.25);
        pushOpen({ gx, gz, y, g: tentative, f: tentative + heuristic });
      }
    }
    if (found === null) {
      botPaths.set(bot.id, { goalX, goalZ, waypoints: [], index: 0, nextAt: now + (level >= 5 ? 650 : 950) });
      return;
    }
    const reversed: Array<{ x: number; z: number; y: number }> = [];
    let cursor = found;
    while (cursor !== startKey && reversed.length < 180) {
      const [gx, gz] = cursor.split(',').map(Number);
      reversed.push({ x: gx * grid, z: gz * grid, y: nodeY.get(cursor) ?? start.y });
      const parent = cameFrom.get(cursor);
      if (!parent) break;
      cursor = parent;
    }
    reversed.reverse();
    // Keep corners while trimming near-duplicate waypoints. A clear segment is
    // checked by movement, so this simplification cannot force a bot through a wall.
    const compact = reversed.filter((point, index) => index === 0 || Math.hypot(point.x - reversed[index - 1]!.x, point.z - reversed[index - 1]!.z) >= grid * 0.85);
    botPaths.set(bot.id, { goalX, goalZ, waypoints: compact, index: 0, nextAt: now + (level >= 5 ? 700 : 1_000) });
  };

  const moveBotOnMap = (original: PublicPlayer, goalX: number, goalZ: number, dt: number, now: number, roomCode: string | null, goalY?: number, routeY?: number): PublicPlayer => {
    const bot = original;
    const level = bot.botLevel ?? 1;
    const state = { ...bot.state, swordLunging: now < (botLungeUntil.get(bot.id) ?? 0) };
    let navGoalX = goalX;
    let navGoalZ = goalZ;
    // Crossroads and Rocket Arena bots follow their own route graph (Rocket Boots keep the local planner).
    const routed = !!graphForRoom(roomCode) && !(isRocketArenaRoom(roomCode) && state.tool === "RocketBoots");
    let path = botPaths.get(bot.id);
    let ladderWaypoint: { x: number; z: number; y: number } | undefined;
    if (routed) {
      if (!path || now >= path.nextAt || Math.hypot(path.goalX - goalX, path.goalZ - goalZ) > 5) {
        planBotPath(bot, goalX, goalZ, now, roomCode, goalY ?? routeY);
        path = botPaths.get(bot.id);
      }
      while (path && path.index < path.waypoints.length) {
        const next = path.waypoints[path.index]!;
        if (Math.hypot(next.x - state.x, next.z - state.z) >= 2.25) break;
        if (next.link === "ladder" && Math.abs(state.y - next.y) > 2.4) break; // a ladder link ends at the top, not beside it
        if (next.link !== "drop" && Math.abs(state.y - next.y) > 7) break; // a node on another floor directly overhead is not "reached"
        path.index += 1;
      }
      const upcoming = path && path.index < path.waypoints.length ? path.waypoints[path.index] : undefined;
      if (upcoming?.link === "ladder") ladderWaypoint = upcoming;
    }
    const wantedY = ladderWaypoint ? ladderWaypoint.y : routed ? state.y : (goalY ?? state.y);
    const verticalNeed = wantedY - state.y;
    let ladderApproach = false;
    // Rocket Arena bots can use the Rocket Boots to reach upper platforms instead
    // of choosing the boots and then walking below the target forever.
    if (isRocketArenaRoom(roomCode) && state.tool === "RocketBoots" && verticalNeed > 2.5) {
      // Rocket Boots are a real navigation tool: hold powered ascent long enough to
      // clear upper-platform lips instead of giving the bot one weak hop.
      const levelBoost = 27 + Math.min(7, level * 1.1);
      botVerticalVelocity.set(bot.id, Math.max(botVerticalVelocity.get(bot.id) ?? 0, levelBoost));
    }
    if (Math.abs(verticalNeed) > 3.4) {
      const ascending = verticalNeed > 0;
      const usableLadders = BOT_LADDER_ZONES.filter((zone) => ascending
        ? zone.minY <= state.y + 4 && zone.maxY >= state.y + 2
        : zone.maxY >= state.y - 4 && zone.minY <= state.y - 2);
      usableLadders.sort((a, b) => Math.hypot(a.x - state.x, a.z - state.z) - Math.hypot(b.x - state.x, b.z - state.z));
      const ladder = usableLadders[0];
      if (ladder) {
        ladderApproach = true;
        const rawAlong = (state.x - ladder.x) * ladder.tangentX + (state.z - ladder.z) * ladder.tangentZ;
        const along = Math.max(ladder.minAlong + 0.3, Math.min(ladder.maxAlong - 0.3, rawAlong));
        const sideProjection = (state.x - ladder.x) * ladder.normalX + (state.z - ladder.z) * ladder.normalZ;
        const side = sideProjection >= 0 ? 1 : -1;
        navGoalX = ladder.x + ladder.tangentX * along + ladder.normalX * side * 1.45;
        navGoalZ = ladder.z + ladder.tangentZ * along + ladder.normalZ * side * 1.45;
        const planeDistance = Math.abs(sideProjection);
        const alongDistance = Math.abs(rawAlong - along);
        const ladderLow = ladder.minY - 0.8;
        const ladderHigh = ladder.maxY + BOT_HALF_HEIGHT + 0.7;
        const canClimb = planeDistance <= 2.6 && alongDistance <= 2.0 && state.y >= ladderLow - 1 && state.y <= ladderHigh + 1;
        if (canClimb && (ascending ? state.y < Math.min(ladderHigh, wantedY) - 0.6 : state.y > Math.max(ladderLow, wantedY) + 0.6)) {
          state.x = navGoalX; state.z = navGoalZ;
          state.y = Math.max(ladderLow, Math.min(ladderHigh, state.y + Math.sign(verticalNeed) * 14 * dt));
          state.yaw = Math.atan2(-ladder.normalX, -ladder.normalZ);
          state.moving = true; state.attacking = false;
          botVerticalVelocity.set(bot.id, 0);
          botPaths.delete(bot.id);
          return { ...bot, state };
        }
      }
    }
    const dxGoal = navGoalX - state.x, dzGoal = navGoalZ - state.z;
    const directDistance = Math.hypot(dxGoal, dzGoal);
    if (!routed) {
      if (!path || now >= path.nextAt || Math.hypot(path.goalX - navGoalX, path.goalZ - navGoalZ) > 5) {
        planBotPath(bot, navGoalX, navGoalZ, now, roomCode);
        path = botPaths.get(bot.id);
      }
      while (path && path.index < path.waypoints.length && Math.hypot(path.waypoints[path.index]!.x - state.x, path.waypoints[path.index]!.z - state.z) < 2.25) path.index += 1;
    }
    let destX = navGoalX, destZ = navGoalZ;
    if (path && path.index < path.waypoints.length && !(routed && ladderApproach)) {
      destX = path.waypoints[path.index]!.x;
      destZ = path.waypoints[path.index]!.z;
    }
    let dx = destX - state.x, dz = destZ - state.z;
    let distance = Math.hypot(dx, dz);
    let moved = false;
    // Higher levels are at least as fast as a player, but use a tiny acceleration
    // curve to avoid the visibly stop/start pattern caused by the former 250ms step.
    const speed = [0, 16, 16.5, 17, 17.5, 18.5, 20][level] ?? 16;
    const lungeBonus = state.swordLunging ? 18 : 0;
    const stride = Math.min((speed + lungeBonus) * dt, distance);
    const feetY = state.y - BOT_HALF_HEIGHT;
    const currentFloor = findBotFloorTop(state.x, state.z, feetY, 3.5, 7, roomCode);
    if (distance > 0.65) {
      dx /= distance; dz /= distance;
      const attempt = { x: state.x + dx * stride, z: state.z + dz * stride };
      const maxUp = botJumpReach(level);
      const airborne = currentFloor === null && (botVerticalVelocity.get(bot.id) ?? 0) <= 0.5;
      // Look for ground ahead anywhere from a step up to a long drop below.
      const stepFloor = findBotFloorTop(attempt.x, attempt.z, feetY, maxUp - 0.2, BOT_MAX_DROP, roomCode);
      if (stepFloor !== null) {
        const candidateY = stepFloor + BOT_HALF_HEIGHT + 0.15;
        const dy = candidateY - state.y;
        const supported = currentFloor !== null || (botVerticalVelocity.get(bot.id) ?? 0) > 0;
        if (dy > BOT_WALK_STEP && dy < maxUp) {
          // Too tall to step onto: jump. Horizontal movement resumes as the bot rises
          // (dy shrinks), so it hops up pillars and stairs instead of snapping onto them.
          const readyToJump = currentFloor !== null && (botVerticalVelocity.get(bot.id) ?? 0) <= 0.5 && now >= (botNextJumpAt.get(bot.id) ?? 0);
          if (readyToJump) {
            botVerticalVelocity.set(bot.id, botJumpVelocity(level));
            botNextJumpAt.set(bot.id, now + 450);
          }
        } else if (dy <= BOT_WALK_STEP) {
          if (dy >= -BOT_WALK_STEP) {
            // Ordinary walking / small step down: snap to the surface.
            if (!botPositionBlocked(attempt.x, candidateY, attempt.z, roomCode)) {
              state.x = attempt.x; state.z = attempt.z;
              if (supported && (botVerticalVelocity.get(bot.id) ?? 0) <= 0) state.y = candidateY;
              moved = stride > 0.02;
            }
          } else if (!botPositionBlocked(attempt.x, state.y, attempt.z, roomCode)) {
            // A real ledge: walk off it and let gravity carry the bot down to the lower floor.
            state.x = attempt.x; state.z = attempt.z;
            moved = stride > 0.02;
          }
        }
      } else if (!botPositionBlocked(attempt.x, state.y, attempt.z, roomCode)) {
        // No floor ahead at all (open air or the void). Bots already in the air keep steering;
        // aggressive low-level bots chasing a nearby target will occasionally just leap.
        const reckless = !isRocketArenaRoom(roomCode) && (botBehaviorTraits.get(bot.id)?.rush ?? false) && level <= 4 && goalY !== undefined && distance < 30 && Math.random() < 0.35;
        if (airborne || reckless) {
          state.x = attempt.x; state.z = attempt.z;
          moved = stride > 0.02;
        }
      }
      state.yaw = Math.atan2(dxGoal, dzGoal);
    }
    let vv = botVerticalVelocity.get(bot.id) ?? 0;
    // Crossroads has multiple trampoline pieces named Bouncer. Treat their top
    // surfaces as launch pads just like the client physics does.
    const bouncer = nearbyBotParts(state.x, state.z, 8, false, roomCode).find(part => {
      if (!(part.path ?? []).some(segment => segment.toLowerCase().includes("pl3trampoline")) || part.name !== "Bouncer") return false;
      const top = part.position[1] + part.size[1] / 2;
      if (Math.abs((state.y - BOT_HALF_HEIGHT) - top) > 1.1 || vv > 1) return false;
      const local = worldToLocal(part, state.x, top, state.z);
      return Math.abs(local.x) <= part.size[0] / 2 + 1 && Math.abs(local.z) <= part.size[2] / 2 + 1;
    });
    if (bouncer && now >= (botBouncerCooldowns.get(bot.id) ?? 0)) {
      // Client trampoline velocity is 200 with gravity 196.2. Bots use gravity
      // 45 for stable navigation; 95 gives a comparable large spring launch.
      vv = 95;
      botVerticalVelocity.set(bot.id, vv);
      botBouncerCooldowns.set(bot.id, now + 800);
    }
    const support = findBotFloorTop(state.x, state.z, state.y - BOT_HALF_HEIGHT, 2.5, 7, roomCode);
    if (support !== null && state.y - BOT_HALF_HEIGHT <= support + 0.28 && vv <= 0) {
      state.y = support + BOT_HALF_HEIGHT + 0.15;
      vv = 0;
    } else {
      const oldVelocity = vv;
      const previousFeet = state.y - BOT_HALF_HEIGHT;
      vv = Math.max(-BOT_TERMINAL_VELOCITY, vv - BOT_GRAVITY * dt);
      state.y += (oldVelocity + vv) * 0.5 * dt;
      const newFeet = state.y - BOT_HALF_HEIGHT;
      // Swept landing test: when falling fast the bot can travel further than a fixed
      // probe in one 100 ms tick, so search the whole span it just fell through.
      const sweep = Math.max(1.5, previousFeet - newFeet + 0.6);
      const landing = findBotFloorTop(state.x, state.z, previousFeet, 0.35, sweep, roomCode);
      if (landing !== null && newFeet <= landing + 0.25 && vv <= 0) {
        state.y = landing + BOT_HALF_HEIGHT + 0.15;
        vv = 0;
      }
    }
    botVerticalVelocity.set(bot.id, vv);
    const grounded = support !== null && Math.abs(state.y - (support + BOT_HALF_HEIGHT + 0.15)) < 0.5 && vv <= 0.5;
    const jumpAt = botNextJumpAt.get(bot.id) ?? 0;
    const jumpSpam = botBehaviorTraits.get(bot.id)?.jumpSpam ?? false;
    if ((!moved || jumpSpam) && directDistance > (jumpSpam ? 1.35 : 3) && grounded && now >= jumpAt) {
      const chance = jumpSpam ? 0.84 : [0, 0.24, 0.32, 0.42, 0.54, 0.66, 0.76][level];
      if (Math.random() < chance) {
        botVerticalVelocity.set(bot.id, botJumpVelocity(level));
        botNextJumpAt.set(bot.id, now + (jumpSpam ? 420 + Math.random() * 180 : Math.max(650, 2_000 - level * 180)));
      } else {
        botNextJumpAt.set(bot.id, now + 450);
      }
    }
    state.moving = moved || Math.hypot(dxGoal, dzGoal) > 1.3;
    state.attacking = false;
    // Do not silently teleport or heal bots that leave the map. tickBots turns
    // this into a normal death/respawn, so the scoreboard and feed remain correct.
    return { ...bot, state };
  };

  const applyBotExplosion = (roomCode: string | null, ownerBotId: string, center: { x: number; y: number; z: number }, kind: "rocket" | "timebomb", projectileId: string, projectileDamage?: number, projectileWeapon?: (typeof TOOLS)[number]) => {
    const now = Date.now();
    const radius = kind === "rocket" ? 5 : 14;
    // Multi-Launcher volleys deliberately deal less damage per rocket, for both
    // human and bot projectiles. Timebombs retain their existing damage profile.
    const damage = kind === "rocket" ? Math.max(1, Math.min(100, projectileDamage ?? 100)) : 100;
    const ownerBot = botMapForRoom(roomCode).get(ownerBotId);
    const tool = projectileWeapon ?? (kind === "rocket" ? (ownerBot?.state.tool === "MultiLauncher" ? "MultiLauncher" : "RocketLauncher") : "ClassicTimebomb");
    broadcast(roomCode, { type: "explosion-detonated", explosion: { ...center, radius, damage, kind, projectileId, id: randomUUID(), ownerId: ownerBotId, sentAt: now } });
    storeAndBroadcastWorldDamage(roomCode, center, radius);
    for (const target of connections.values()) {
      if (target.roomCode !== roomCode || target.player.state.health <= 0) continue;
      const distance = Math.hypot(target.player.state.x - center.x, target.player.state.y + 0.6 - center.y, target.player.state.z - center.z);
      if (distance >= radius) continue;
      const prior = lastDamagerByTarget.get(target.player.id);
      lastDamagerByTarget.set(target.player.id, ownerBotId);
      setPlayerHealth(target, target.player.state.health - Math.max(1, damage * (1 - distance / radius)), ownerBotId, tool, prior);
    }
    const bots = botMapForRoom(roomCode);
    for (const target of [...bots.values()]) {
      if (target.state.health <= 0) continue;
      const distance = Math.hypot(target.state.x - center.x, target.state.y + 0.6 - center.y, target.state.z - center.z);
      if (distance >= radius) continue;
      const prior = lastDamagerByTarget.get(target.id);
      lastDamagerByTarget.set(target.id, ownerBotId);
      damageBot(roomCode, target.id, Math.max(1, damage * (1 - distance / radius)), undefined, prior, tool, ownerBotId);
    }
  };

  let lastBotProjectileTickAt = Date.now();
  const tickBotProjectiles = () => {
    const now = Date.now();
    const dt = Math.max(0.01, Math.min(0.12, (now - lastBotProjectileTickAt) / 1000));
    lastBotProjectileTickAt = now;
    for (const [id, simulated] of simulatedBotProjectiles) {
      const { projectile } = simulated;
      const roomCode = simulated.roomCode;
      const bots = botMapForRoom(roomCode);
      if (!bots.has(projectile.ownerId) && ![...connections.values()].some(connection => connection.roomCode === roomCode)) { simulatedBotProjectiles.delete(id); continue; }
      if (projectile.kind === "timebomb" && simulated.detonateAt !== undefined && now >= simulated.detonateAt) {
        applyBotExplosion(roomCode, projectile.ownerId, { x: simulated.position[0], y: simulated.position[1], z: simulated.position[2] }, "timebomb", projectile.id);
        consumedProjectileIds.add(projectile.id);
        simulatedBotProjectiles.delete(id);
        continue;
      }
      if (now >= simulated.expireAt) {
        if (projectile.kind === "rocket") applyBotExplosion(roomCode, projectile.ownerId, { x: simulated.position[0], y: simulated.position[1], z: simulated.position[2] }, "rocket", projectile.id, projectile.damage, projectile.weapon);
        simulatedBotProjectiles.delete(id);
        consumedProjectileIds.add(projectile.id);
        continue;
      }
      const old: [number, number, number] = [...simulated.position];
      if (projectile.kind !== "rocket") {
        simulated.velocity[1] -= (projectile.kind === "paintball" ? 106.2 : projectile.kind === "timebomb" ? 68 : BOT_GRAVITY) * dt;
      }
      simulated.position[0] += simulated.velocity[0] * dt;
      simulated.position[1] += simulated.velocity[1] * dt;
      simulated.position[2] += simulated.velocity[2] * dt;

      // Timebomb physics bounce on floors and stay visible until their fuse expires.
      if (projectile.kind === "timebomb") {
        const floor = findBotFloorTop(simulated.position[0], simulated.position[2], simulated.position[1], 2, 12, roomCode);
        if (floor !== null && simulated.position[1] <= floor + 0.6 && simulated.velocity[1] < 0) {
          simulated.position[1] = floor + 0.65;
          simulated.velocity[1] = Math.abs(simulated.velocity[1]) * 0.42;
          simulated.velocity[0] *= 0.73; simulated.velocity[2] *= 0.73;
        }
      }

      let hitTarget: { player?: Connection; bot?: PublicPlayer } | undefined;
      const segmentDistance = (point: [number, number, number]) => {
        const vx = simulated.position[0] - old[0], vy = simulated.position[1] - old[1], vz = simulated.position[2] - old[2];
        const length = vx * vx + vy * vy + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((point[0]-old[0])*vx + (point[1]-old[1])*vy + (point[2]-old[2])*vz) / length));
        return Math.hypot(point[0] - (old[0]+vx*t), point[1] - (old[1]+vy*t), point[2] - (old[2]+vz*t));
      };
      let nearestDistance = Infinity;
      for (const player of connections.values()) {
        if (player.roomCode !== roomCode || player.player.id === projectile.ownerId || player.player.state.health <= 0) continue;
        const distance = segmentDistance([player.player.state.x, player.player.state.y + 1.2, player.player.state.z]);
        if (distance < 1.5 && distance < nearestDistance) { hitTarget = { player }; nearestDistance = distance; }
      }
      for (const bot of bots.values()) {
        if (bot.id === projectile.ownerId || bot.state.health <= 0) continue;
        const distance = segmentDistance([bot.state.x, bot.state.y + 1.2, bot.state.z]);
        if (distance < 1.7 && distance < nearestDistance) { hitTarget = { bot }; nearestDistance = distance; }
      }
      if (hitTarget) {
        if (projectile.kind === "rocket") {
          applyBotExplosion(roomCode, projectile.ownerId, { x: simulated.position[0], y: simulated.position[1], z: simulated.position[2] }, "rocket", projectile.id, projectile.damage, projectile.weapon);
        } else if (projectile.kind !== "timebomb") {
          const tool = projectile.kind === "pellet" ? "Slingshot" : projectile.kind === "paintball" ? "PaintballGun" : "Superball";
          const damage = hitTarget.player ? hitTarget.player.player.state.health : hitTarget.bot!.state.health;
          const amount = Math.min(projectile.damage, damage);
          if (hitTarget.player) {
            const prior = lastDamagerByTarget.get(hitTarget.player.player.id);
            lastDamagerByTarget.set(hitTarget.player.player.id, projectile.ownerId);
            setPlayerHealth(hitTarget.player, hitTarget.player.player.state.health - amount, projectile.ownerId, tool, prior);
          } else {
            const prior = lastDamagerByTarget.get(hitTarget.bot!.id);
            lastDamagerByTarget.set(hitTarget.bot!.id, projectile.ownerId);
            damageBot(roomCode, hitTarget.bot!.id, amount, undefined, prior, tool, projectile.ownerId);
          }
        }
        simulatedBotProjectiles.delete(id); consumedProjectileIds.add(projectile.id); continue;
      }

      // Check the swept segment against nearby level geometry. Rocket launchers
      // detonate on walls and can destroy destructible map props; other rounds stop.
      let hitWorld = false;
      const segmentLength = Math.hypot(simulated.position[0]-old[0], simulated.position[1]-old[1], simulated.position[2]-old[2]);
      const samples = Math.max(1, Math.ceil(segmentLength / 1.6));
      for (let index = 1; index <= samples && !hitWorld; index += 1) {
        const t = index / samples;
        const x = old[0] + (simulated.position[0] - old[0]) * t;
        const y = old[1] + (simulated.position[1] - old[1]) * t;
        const z = old[2] + (simulated.position[2] - old[2]) * t;
        for (const part of nearbyBotParts(x, z, 1.8, false, roomCode)) {
          const local = worldToLocal(part, x, y, z);
          if (Math.abs(local.x) < part.size[0]/2 && Math.abs(local.y) < part.size[1]/2 && Math.abs(local.z) < part.size[2]/2) { hitWorld = true; break; }
        }
      }
      if (hitWorld) {
        if (projectile.kind === "rocket") applyBotExplosion(roomCode, projectile.ownerId, { x: simulated.position[0], y: simulated.position[1], z: simulated.position[2] }, "rocket", projectile.id, projectile.damage, projectile.weapon);
        simulatedBotProjectiles.delete(id); consumedProjectileIds.add(projectile.id);
      }
    }
  };


  // ======================================================================
  // Sword Fight on the Heights IV (SFOTH): weapons, pickups, badges, bots
  // ======================================================================
  interface SfothEntity {
    roomCode: string | null;
    tools: Set<string>;
    /** Tools an admin handed out (usable in any game; SFOTH rooms also add them to `tools`). */
    granted: Set<string>;
    swords: Set<string>;
    paidSword: boolean;
    paidShield: boolean;
    ghostPower: number;
    tool: string;
    invisibleUntil: number;
    shieldUntil: number;
    frozenUntil: number;
    freezeKillerId?: string;
    poisonTicks: number;
    nextPoisonAt: number;
    poisonKillerId?: string;
    iceArmedAt: number;
    shadowReadyAt: number;
    shieldReadyAt: number;
    touchReadyAt: number;
    medkitHealAt: number;
    lastFx: string;
  }
  const sfothEntities = new Map<string, SfothEntity>();
  const sfothEntity = (id: string, roomCode: string | null): SfothEntity => {
    let entity = sfothEntities.get(id);
    if (!entity) {
      entity = {
        roomCode, tools: new Set(["ClassicSword"]), granted: new Set(), swords: new Set(), paidSword: false, paidShield: false, ghostPower: 0, tool: "ClassicSword",
        invisibleUntil: 0, shieldUntil: 0, frozenUntil: 0, poisonTicks: 0, nextPoisonAt: 0, iceArmedAt: 0,
        shadowReadyAt: 0, shieldReadyAt: 0, touchReadyAt: 0, medkitHealAt: 0, lastFx: "",
      };
      sfothEntities.set(id, entity);
    }
    entity.roomCode = roomCode;
    return entity;
  };
  /** Does this player own the tool? (Found on the SFOTH map, or handed out by an admin in any game.) */
  const sfothOwns = (roomCode: string | null, id: string, tool: string): boolean => {
    if (tool === "ClassicSword") return true; // the plain Sword is everyone's, in every game
    const entity = sfothEntity(id, roomCode);
    return isSfothRoom(roomCode) ? entity.tools.has(tool) : entity.granted.has(tool);
  };
  /** The tool a movement packet may switch to: SFOTH tools only when owned, everything else as before. */
  const sfothAcceptTool = (roomCode: string | null, id: string, wanted: string, previous: string): string => {
    if (isSfothRoom(roomCode)) return sfothEntity(id, roomCode).tools.has(wanted) ? wanted : previous;
    if ((SFOTH_EXTRA_TOOLS as readonly string[]).includes(wanted)) return sfothEntity(id, roomCode).granted.has(wanted) ? wanted : previous;
    return wanted;
  };
  const sfothStands = new Map<string, { taken: Set<string>; nextRegenAt: number }>();
  const sfothStandsFor = (roomCode: string | null) => {
    const key = roomKey(roomCode);
    let state = sfothStands.get(key);
    if (!state) { state = { taken: new Set(), nextRegenAt: Date.now() + SFOTH_REGEN_MS }; sfothStands.set(key, state); }
    return state;
  };
  const sfothStandsMessage = (roomCode: string | null) => ({ type: "sfoth-stands", taken: [...sfothStandsFor(roomCode).taken] });
  const sfothPlateTriggeredAt = new Map<string, number>();
  const sfothGet = (roomCode: string | null, id: string): { player: PublicPlayer; conn?: Connection } | null => {
    const conn = connections.get(id);
    if (conn && conn.roomCode === roomCode) return { player: conn.player, conn };
    const bot = botMapForRoom(roomCode).get(id);
    return bot ? { player: bot } : null;
  };
  const sfothSetBot = (roomCode: string | null, bot: PublicPlayer) => { botMapForRoom(roomCode).set(bot.id, bot); };
  const sfothFxOf = (entity: SfothEntity, now: number): SfothFx | undefined => {
    const fx: SfothFx = {};
    if (entity.invisibleUntil > now) fx.inv = entity.invisibleUntil;
    if (entity.shieldUntil > now) fx.sh = entity.shieldUntil;
    if (entity.frozenUntil > now) fx.fr = entity.frozenUntil;
    if (entity.poisonTicks > 0) fx.po = entity.nextPoisonAt + (entity.poisonTicks - 1) * SFOTH_POISON_TICK_MS;
    if (entity.tool === "Ghostwalker") fx.gh = entity.ghostPower;
    return Object.keys(fx).length ? fx : undefined;
  };
  /** Pushes an entity's status effects into the public player object (only when they changed). */
  const sfothPublish = (roomCode: string | null, id: string, force = false) => {
    const entity = sfothEntities.get(id);
    const now = Date.now();
    const fx = entity ? sfothFxOf(entity, now) : undefined;
    const signature = JSON.stringify(fx ?? null);
    if (entity && !force && entity.lastFx === signature) return;
    if (entity) entity.lastFx = signature;
    const found = sfothGet(roomCode, id);
    if (!found) return;
    if (found.conn) { found.conn.player = { ...found.conn.player, fx }; broadcastPlayer(roomCode, found.conn.player); }
    else { const updated = { ...found.player, fx }; sfothSetBot(roomCode, updated); broadcastPlayer(roomCode, updated); }
  };
  const sfothShielded = (roomCode: string | null, id: string): boolean => {
    const now = Date.now();
    const entity = sfothEntities.get(id);
    if (entity && entity.shieldUntil > now) return true;
    const found = sfothGet(roomCode, id);
    if (!found) return false;
    if (found.conn && isSfothShielded(found.conn)) return true;
    return now < (found.player.spawnProtectionEndsAt ?? 0);
  };
  /** Applies damage from any attacker (human or bot) to any victim (human or bot). */
  const sfothHurt = (roomCode: string | null, victimId: string, amount: number, attackerId: string | undefined, tool: string, cause?: string, bypass = false) => {
    const victim = connections.get(victimId);
    if (victim && victim.roomCode === roomCode) { setPlayerHealth(victim, victim.player.state.health - amount, attackerId, tool, undefined, cause); return; }
    const attackerConn = attackerId ? connections.get(attackerId) : undefined;
    damageBot(roomCode, victimId, amount, attackerConn, undefined, tool, attackerConn ? undefined : attackerId, cause, bypass);
  };
  const sfothSetHealth = (roomCode: string | null, id: string, health: number) => {
    const found = sfothGet(roomCode, id);
    if (!found || found.player.state.health <= 0) return;
    if (found.conn) { setPlayerHealth(found.conn, health); return; }
    const capped = Math.max(1, Math.min(found.player.state.armor ? 200 : 100, health));
    const updated = { ...found.player, state: { ...found.player.state, health: capped } };
    sfothSetBot(roomCode, updated);
    broadcastPlayer(roomCode, updated);
  };

  // ---- Badges ----
  const awardSfothBadge = (connection: Connection, badgeId: SfothBadgeId) => {
    if (!isSfothRoom(connection.roomCode)) return;
    const previous = connection.player.badges ?? [];
    if (previous.includes(badgeId)) return;
    const badge = SFOTH_BADGES.find((item) => item.id === badgeId);
    if (!badge) return;
    connection.player = { ...connection.player, badges: [...previous, badgeId] };
    if (connection.userId) {
      void db.insert(badgeAwardsTable).values({ userId: connection.userId, gameId: "sfoth", badgeId, awardedAt: new Date() }).onConflictDoNothing()
        .catch((error: unknown) => logger.warn({ err: error, userId: connection.userId, badgeId }, "Could not persist SFOTH badge"));
    }
    void awardRewards(connection, SFOTH_BADGE_LARPBUX, []);
    if (SFOTH_BADGE_IDS.every((id) => (connection.player.badges ?? []).includes(id))) void grantCatalogReward(connection, SFOTH_REWARD_ILLUMINA_HAIR);
    broadcastPlayer(connection.roomCode, connection.player);
  };

  // ---- Death, equip, kills ----
  const sfothOnDeath = (roomCode: string | null, id: string, resetTools = true) => {
    const entity = sfothEntities.get(id);
    if (!entity) return;
    if (resetTools) { entity.tools = new Set(["ClassicSword"]); entity.swords = new Set(); entity.paidSword = false; entity.paidShield = false; }
    entity.ghostPower = 0; entity.tool = "ClassicSword"; entity.invisibleUntil = 0; entity.shieldUntil = 0; entity.frozenUntil = 0;
    entity.poisonTicks = 0; entity.iceArmedAt = 0; entity.medkitHealAt = 0; entity.freezeKillerId = undefined; entity.poisonKillerId = undefined;
    const conn = connections.get(id);
    if (conn && resetTools) send(conn.socket, { type: "tool-grant", action: "reset" });
    sfothPublish(roomCode, id, true);
  };
  const sfothOnEquip = (roomCode: string | null, id: string, tool: string) => {
    const entity = sfothEntity(id, roomCode);
    const previous = entity.tool;
    entity.tool = tool;
    entity.iceArmedAt = tool === "IceDagger" ? Date.now() + SFOTH_ICE_ARM_MS : 0;
    if (previous === "ShadowSphere" && tool !== "ShadowSphere") entity.invisibleUntil = 0;
    if (previous === "ShieldSphere" && tool !== "ShieldSphere") entity.shieldUntil = 0;
    sfothPublish(roomCode, id, true);
  };
  const sfothHumanKill = (killer: Connection, victim: PublicPlayer, killTool?: string) => {
    const roomCode = killer.roomCode;
    const entity = sfothEntity(killer.player.id, roomCode);
    const kos = killer.player.state.kos;
    killer.kosThisLife += 1;
    if (killTool === "Ghostwalker") entity.ghostPower = Math.min(SFOTH_GHOST_MAX_POWER, entity.ghostPower + 1);
    if (kos >= 1) awardSfothBadge(killer, "first-blood");
    if (kos >= 5) awardSfothBadge(killer, "five-kos");
    if (kos >= 20) awardSfothBadge(killer, "twenty-kos");
    if (kos >= SFOTH_HUNDRED_KOS) { awardSfothBadge(killer, "hundred-kos"); void grantCatalogReward(killer, SFOTH_REWARD_SWORD_WINGS); }
    if (killer.kosThisLife >= 3) awardSfothBadge(killer, "triple-threat");
    if (killer.kosThisLife >= 10) awardSfothBadge(killer, "untouchable");
    const toolBadge = killTool ? SFOTH_BADGE_BY_TOOL[killTool] : undefined;
    if (toolBadge) awardSfothBadge(killer, toolBadge);
    if (victim.isBot && victim.botLevel === 5) awardSfothBadge(killer, "star-slayer");
    if (victim.isBot && victim.displayName === "Shedletsky") { awardSfothBadge(killer, "shedletsky-slain"); void grantCatalogReward(killer, SFOTH_REWARD_TOP_HAT); }
    if (entity.invisibleUntil > Date.now()) awardSfothBadge(killer, "shadow-strike");
    // Larpbux: 2 for a knockout, +5 for a 5-star (or Shedletsky's 6-star) bot.
    void awardRewards(killer, 2 + (victim.isBot && (victim.botLevel ?? 0) >= 5 ? 5 : 0), []);
  };
  const sfothBotKill = (roomCode: string | null, killerId: string, killTool?: string) => {
    if (killTool === "Ghostwalker") { const entity = sfothEntity(killerId, roomCode); entity.ghostPower = Math.min(SFOTH_GHOST_MAX_POWER, entity.ghostPower + 1); }
  };

  // ---- Melee hits (players and bots) ----
  const sfothResolveHit = (roomCode: string | null, attackerId: string, targetId: string, tool: string, lunge: boolean) => {
    const stats = SFOTH_MELEE[tool];
    const attacker = sfothGet(roomCode, attackerId);
    const target = sfothGet(roomCode, targetId);
    if (!stats || !attacker || !target || attackerId === targetId) return;
    const a = attacker.player.state; const t = target.player.state;
    if (a.health <= 0 || t.health <= 0) return;
    const dist = Math.hypot(a.x - t.x, a.y - t.y, a.z - t.z);
    if (dist > stats.reach + 3.5) return;
    const now = Date.now();
    const attackerEntity = sfothEntity(attackerId, roomCode);
    if (attackerEntity.frozenUntil > now) return;
    if (isSfothRoom(roomCode) && (isInSfothSafeBox(a) || isInSfothSafeBox(t))) return;
    if (sfothShielded(roomCode, targetId)) return;
    const targetEntity = sfothEntity(targetId, roomCode);
    if (targetEntity.frozenUntil > now) return;
    const damage = sfothMeleeDamage(tool, lunge, attackerEntity.ghostPower);
    lastDamagerByTarget.set(targetId, attackerId);
    if (tool === "IceDagger" && attackerEntity.iceArmedAt > 0 && now >= attackerEntity.iceArmedAt) {
      // Deadly Ice Dagger: freeze solid for 2 s, then the victim dies (the Firebrand's heat is immune).
      if (targetEntity.tool === "Firebrand") return;
      targetEntity.frozenUntil = now + SFOTH_ICE_FREEZE_MS;
      targetEntity.freezeKillerId = attackerId;
      sfothPublish(roomCode, targetId, true);
      return;
    }
    if (tool === "Darkheart") {
      sfothSetHealth(roomCode, attackerId, a.health + damage * SFOTH_DARKHEART_LEECH);
      if (t.health <= damage) { broadcast(roomCode, { type: "sfoth-shatter", id: targetId }); sfothHurt(roomCode, targetId, t.health + 1, attackerId, tool, "was shattered"); return; }
    }
    sfothHurt(roomCode, targetId, damage, attackerId, tool);
    if (tool === "Venomshank") {
      // Like the original, a victim that is already poisoned is not poisoned again.
      if (targetEntity.poisonTicks <= 0) {
        targetEntity.poisonTicks = SFOTH_POISON_TICKS;
        targetEntity.nextPoisonAt = now + SFOTH_POISON_TICK_MS;
        targetEntity.poisonKillerId = attackerId;
        sfothPublish(roomCode, targetId, true);
      }
    } else if (tool === "Windforce") {
      const dx = t.x - a.x; const dz = t.z - a.z; const len = Math.hypot(dx, dz) || 1;
      const vx = (dx / len) * SFOTH_WIND_SPEED; const vz = (dz / len) * SFOTH_WIND_SPEED;
      if (target.conn) send(target.conn.socket, { type: "sfoth-knockback", vx, vy: SFOTH_WIND_LIFT, vz, ms: SFOTH_WIND_MS });
      else { const brain = sfothBrains.get(targetId); if (brain) brain.knock = { vx, vz, until: now + SFOTH_WIND_MS }; }
    }
  };

  // ---- Using tools (Shadow / Shield / MedKit / Touchstone) ----
  const sfothUse = (roomCode: string | null, id: string, tool: string): boolean => {
    const found = sfothGet(roomCode, id);
    const entity = sfothEntities.get(id);
    if (!found || !entity || found.player.state.health <= 0 || !sfothOwns(roomCode, id, tool) || found.player.state.tool !== tool) return false;
    const now = Date.now();
    if (entity.frozenUntil > now) return false;
    if (tool === "ShadowSphere" && now >= entity.shadowReadyAt) {
      entity.invisibleUntil = now + SFOTH_SHADOW_MS; entity.shadowReadyAt = now + SFOTH_SHADOW_MS + SFOTH_SHADOW_COOLDOWN_MS;
      sfothPublish(roomCode, id, true); return true;
    }
    if (tool === "ShieldSphere" && now >= entity.shieldReadyAt) {
      entity.shieldUntil = now + SFOTH_SHIELD_MS; entity.shieldReadyAt = now + SFOTH_SHIELD_MS + SFOTH_SHIELD_COOLDOWN_MS;
      sfothPublish(roomCode, id, true); return true;
    }
    if (tool === "MedKit" && entity.medkitHealAt === 0) { entity.medkitHealAt = now + SFOTH_MEDKIT_DELAY_MS; return true; }
    if (tool === "Touchstone" && now >= entity.touchReadyAt) {
      entity.touchReadyAt = now + SFOTH_TOUCHSTONE_COOLDOWN_MS;
      const x = SFOTH_TOUCHSTONE_DEST.x + Math.round((Math.random() * 2 - 1) * 20);
      const z = SFOTH_TOUCHSTONE_DEST.z + Math.round((Math.random() * 2 - 1) * 20);
      const y = SFOTH_TOUCHSTONE_DEST.y + 4;
      if (found.conn) {
        send(found.conn.socket, { type: "sfoth-teleport", x, y, z });
        awardSfothBadge(found.conn, "safe-and-sound");
      } else {
        const bot = found.player;
        sfothSetBot(roomCode, { ...bot, state: { ...bot.state, x, y: y + 1, z } });
        const brain = sfothBrains.get(id); if (brain) { brain.route = []; brain.legStart = null; }
      }
      return true;
    }
    return false;
  };

  // ---- Pickups ----
  const sfothGrantTool = (roomCode: string | null, id: string, tool: string, silent = false) => {
    const entity = sfothEntity(id, roomCode);
    if (silent) entity.granted.add(tool);
    if (!isSfothRoom(roomCode)) {
      // Other games: the tool goes straight into the toolbar (and the server will let the player equip it).
      const other = sfothGet(roomCode, id);
      if (other?.conn) send(other.conn.socket, { type: "tool-grant", action: "give", tool });
      return true;
    }
    if (entity.tools.has(tool)) { if (silent) { const again = sfothGet(roomCode, id); if (again?.conn) send(again.conn.socket, { type: "tool-grant", action: "give", tool }); } return false; }
    entity.tools.add(tool);
    const found = sfothGet(roomCode, id);
    if (found?.conn) {
      send(found.conn.socket, { type: "tool-grant", action: "give", tool });
      const conn = found.conn;
      if (silent) return true;
      if ((SFOTH_SWORDS as readonly string[]).includes(tool)) {
        entity.swords.add(tool);
        if (!entity.paidSword) { entity.paidSword = true; void awardRewards(conn, 3, []); }
        if (entity.swords.size >= 3) awardSfothBadge(conn, "armed-and-dangerous");
      }
      if (tool === "ShieldSphere" && !entity.paidShield) { entity.paidShield = true; void awardRewards(conn, 5, []); }
    }
    return true;
  };
  const sfothTakeStand = (roomCode: string | null, id: string, standId: string): boolean => {
    const stand = SFOTH_STANDS.find((item) => item.id === standId);
    const found = sfothGet(roomCode, id);
    if (!stand || !found || found.player.state.health <= 0) return false;
    const state = sfothStandsFor(roomCode);
    if (state.taken.has(standId)) return false;
    const s = found.player.state;
    if (Math.hypot(s.x - stand.x, s.z - stand.z) > SFOTH_STAND_PICKUP_RANGE || Math.abs(s.y - stand.y) > 12) return false;
    if (!sfothGrantTool(roomCode, id, stand.tool)) return false;
    state.taken.add(standId);
    broadcast(roomCode, sfothStandsMessage(roomCode));
    return true;
  };

  // ---- Bots ----
  interface SfothBrain {
    route: number[];
    leg: number;
    legStart: { x: number; y: number; z: number; at: number } | null;
    goal: { kind: "stand" | "armor" | "enemy" | "roam"; id?: string; node: number } | null;
    replanAt: number;
    attackAt: number;
    actAt: number;
    swingUntil: number;
    pos: { x: number; y: number; z: number };
    knock: { vx: number; vz: number; until: number } | null;
    lastProgressAt: number;
    lastProgressPos: { x: number; y?: number; z: number };
    /** True while standing on the moving elevator platform. */
    riding?: boolean;
    /** Kind of the move currently being executed (scripted moves must not be interrupted mid-air). */
    legKind?: string;
    /** Recovering from an interrupted move: fall (steering) onto this standing spot. */
    fall?: { node: number; vy: number };
  }
  const sfothBrains = new Map<string, SfothBrain>();
  const SFOTH_BOT_EYE = 2.65;
  const sfothNodePos = (nav: SfothNav, node: number) => ({ x: nav.nodes[node * 3], y: nav.nodes[node * 3 + 1], z: nav.nodes[node * 3 + 2] });
  const sfothBotAttackTools = (entity: SfothEntity): string[] => [...entity.tools].filter((tool) => isSfothMelee(tool));

  const sfothAdvanceBot = (nav: SfothNav, brain: SfothBrain, dt: number, now: number): { moved: boolean; yaw?: number } => {
    if (brain.knock && now < brain.knock.until) {
      brain.pos.x += brain.knock.vx * dt; brain.pos.z += brain.knock.vz * dt;
      return { moved: true };
    }
    if (brain.knock) { brain.knock = null; brain.route = []; brain.legStart = null; }
    if (brain.leg >= brain.route.length || brain.leg < 1) return { moved: false };
    const fromIdx = brain.route[brain.leg - 1]; const toIdx = brain.route[brain.leg];
    const edge = nav.edges[fromIdx]?.filter((e) => e.to === toIdx).sort((p, q) => p.cost - q.cost)[0];
    const target = sfothNodePos(nav, toIdx);
    if (!edge) { brain.route = []; return { moved: false }; }
    if (!brain.legStart) brain.legStart = { x: brain.pos.x, y: brain.pos.y, z: brain.pos.z, at: now };
    brain.legKind = edge.kind;
    const start = brain.legStart; const el = (now - start.at) / 1000;
    const speed = 14;
    const arrive = () => { brain.pos.x = target.x; brain.pos.y = target.y; brain.pos.z = target.z; brain.leg += 1; brain.legStart = null; brain.legKind = undefined; };
    const yawTo = Math.atan2(target.x - brain.pos.x, target.z - brain.pos.z);
    const elevatorIndex = nav.elevatorNodes.indexOf(toIdx);
    const elevatorFrom = nav.elevatorNodes.indexOf(fromIdx);
    const horizontal = Math.hypot(target.x - start.x, target.z - start.z);
    switch (edge.kind) {
      case "walk": {
        if (elevatorIndex >= 0 && nav.elevator) {
          // Step onto the platform only while it is at this level.
          const level = nav.elevator.levels[elevatorIndex];
          if (Math.abs(nav.elevatorHeightAt(now / 1000) - level) > 0.8) { brain.legStart = { ...start, at: now }; return { moved: false }; }
        }
        const dx = target.x - brain.pos.x; const dz = target.z - brain.pos.z; const d = Math.hypot(dx, dz);
        const step = speed * dt;
        if (d <= step + 0.05) { arrive(); return { moved: true, yaw: yawTo }; }
        brain.pos.x += (dx / d) * step; brain.pos.z += (dz / d) * step;
        const progress = horizontal > 0.01 ? 1 - Math.hypot(target.x - brain.pos.x, target.z - brain.pos.z) / horizontal : 1;
        brain.pos.y = start.y + (target.y - start.y) * Math.max(0, Math.min(1, progress));
        return { moved: true, yaw: yawTo };
      }
      case "jump": {
        const dur = Math.max(0.5, horizontal / speed);
        const t = Math.min(1, el / dur);
        brain.pos.x = start.x + (target.x - start.x) * t; brain.pos.z = start.z + (target.z - start.z) * t;
        brain.pos.y = start.y + (target.y - start.y) * t + Math.sin(Math.PI * t) * 3;
        if (t >= 1) arrive();
        return { moved: true, yaw: yawTo };
      }
      case "drop": {
        const t = Math.min(1, el / Math.max(0.2, edge.time));
        brain.pos.x = start.x + (target.x - start.x) * Math.min(1, t * 1.4); brain.pos.z = start.z + (target.z - start.z) * Math.min(1, t * 1.4);
        brain.pos.y = start.y + (target.y - start.y) * t * t;
        if (t >= 1) arrive();
        return { moved: true, yaw: yawTo };
      }
      case "teleport": {
        if (el >= 0.3) arrive();
        return { moved: el < 0.3 };
      }
      case "launch": {
        const total = Math.max(0.5, edge.time);
        const t = Math.min(total, el);
        const arcEnd = (edge.fromY ?? start.y) + launchHeightAt(total);
        brain.pos.x = start.x + (target.x - start.x) * (t / total); brain.pos.z = start.z + (target.z - start.z) * (t / total);
        brain.pos.y = (edge.fromY ?? start.y) + launchHeightAt(t) + (target.y - arcEnd) * (t / total);
        if (t >= total) arrive();
        return { moved: true, yaw: yawTo };
      }
      case "vortex": {
        const t = Math.min(1, el / Math.max(1, edge.time));
        const eased = t * t * (3 - 2 * t);
        brain.pos.x = start.x + (target.x - start.x) * eased; brain.pos.z = start.z + (target.z - start.z) * eased; brain.pos.y = start.y + (target.y - start.y) * eased + 2;
        if (t >= 1) arrive();
        return { moved: true };
      }
      case "ride": {
        if (elevatorFrom >= 0 && elevatorIndex >= 0 && nav.elevator) {
          // Elevator: board when it is at this level and about to move the way we want, then ride to the target level.
          const levels = nav.elevator.levels;
          const nowSeconds = now / 1000;
          const heightNow = nav.elevatorHeightAt(nowSeconds);
          if (!brain.riding) {
            const direction = Math.sign(levels[elevatorIndex] - levels[elevatorFrom]);
            const trend = Math.sign(nav.elevatorHeightAt(nowSeconds + 2.4) - heightNow);
            if (Math.abs(heightNow - levels[elevatorFrom]) < 0.7 && (trend === direction || trend === 0)) brain.riding = true;
            else { if (el > 45) { brain.route = []; brain.legStart = null; } return { moved: false }; }
          }
          brain.pos.x = nav.elevator.x; brain.pos.z = nav.elevator.z; brain.pos.y = heightNow + 0.6;
          if (Math.abs(heightNow - levels[elevatorIndex]) < 0.5) { brain.riding = false; arrive(); }
          return { moved: false };
        }
        // Truss climb: straight up (or down) the pillar at 10 studs/s.
        const dy = target.y - brain.pos.y; const step = 10 * dt;
        const dx = target.x - brain.pos.x; const dz = target.z - brain.pos.z;
        const near = Math.abs(dy) < 4;
        if (near) { const d = Math.hypot(dx, dz); const s = Math.min(d, speed * dt); if (d > 0.01) { brain.pos.x += (dx / d) * s; brain.pos.z += (dz / d) * s; } }
        else { const d = Math.hypot(dx, dz); const s = Math.min(d, 2 * dt); if (d > 0.01) { brain.pos.x += (dx / d) * s; brain.pos.z += (dz / d) * s; } }
        brain.pos.y += Math.sign(dy) * Math.min(Math.abs(dy), step);
        if (Math.abs(target.y - brain.pos.y) < 0.05 && Math.hypot(dx, dz) < 0.4) arrive();
        return { moved: true, yaw: yawTo };
      }
      default:
        arrive();
        return { moved: true };
    }
  };

  const sfothBotEnemies = (roomCode: string | null, selfId: string): PublicPlayer[] => {
    const list: PublicPlayer[] = [];
    for (const connection of connections.values()) if (connection.roomCode === roomCode && connection.player.state.health > 0 && connection.player.id !== selfId && !isInSfothSafeBox(connection.player.state)) list.push(connection.player);
    for (const other of botMapForRoom(roomCode).values()) if (other.state.health > 0 && other.id !== selfId && !isInSfothSafeBox(other.state)) list.push(other);
    return list;
  };

  const sfothPlanBot = (nav: SfothNav, roomCode: string | null, bot: PublicPlayer, brain: SfothBrain, entity: SfothEntity, now: number) => {
    const feetY = brain.pos.y;
    let here = nav.nearest(brain.pos.x, feetY, brain.pos.z, 12, 9);
    brain.replanAt = now + 1800 + Math.random() * 1200;
    if (here < 0) {
      // Off the graph (knock-back, interrupted launch): fall onto the closest standing spot below.
      const below = nav.nearestBelow(brain.pos.x, feetY, brain.pos.z, 60);
      if (below < 0) { brain.route = []; brain.pos.y = -100; return; } // nothing below: the bot respawns
      brain.fall = { node: below, vy: 0 };
      brain.route = []; brain.legStart = null; brain.legKind = undefined;
      return;
    }
    const result = nav.dijkstra(here);
    const standState = sfothStandsFor(roomCode);
    type Candidate = { kind: "stand" | "armor" | "enemy" | "roam"; id?: string; node: number; score: number };
    let best: Candidate | null = null;
    const consider = (kind: Candidate["kind"], id: string | undefined, x: number, y: number, z: number, bias: number) => {
      const node = nav.nearest(x, y, z, 18, 14);
      if (node < 0 || !Number.isFinite(result.dist[node])) return;
      const score = result.dist[node] + bias + Math.random() * 12;
      if (!best || score < best.score) best = { kind, id, node, score };
    };
    const hasSword = [...entity.tools].some((tool) => (SFOTH_SWORDS as readonly string[]).includes(tool));
    const health = bot.state.health;
    for (const stand of SFOTH_STANDS) {
      if (standState.taken.has(stand.id) || entity.tools.has(stand.tool)) continue;
      const isSword = (SFOTH_SWORDS as readonly string[]).includes(stand.tool);
      if (stand.tool === "MedKit" && health > 60) continue;
      if (Math.random() < 0.3) continue; // not every bot heads for the same stand at once
      const bias = isSword ? (hasSword ? 160 : -40) : stand.tool === "ShieldSphere" || stand.tool === "MedKit" ? 90 : 130;
      const standNode = nav.nearest(stand.x, stand.y - 1.2, stand.z, 18, 14);
      if (standNode >= 0 && result.dist[standNode] > 420) continue; // only stands within a reasonable trip
      consider("stand", stand.id, stand.x, stand.y - 1.2, stand.z, bias);
    }
    if (!bot.state.armor && !armorClaimedByRoom.has(roomKey(roomCode))) for (const [x, y, z] of SFOTH_ARMOR_STANDS) consider("armor", undefined, x, y - 1.2, z, hasSword ? 70 : 140);
    const enemyBias = hasSword ? 0 : 200;
    for (const enemy of sfothBotEnemies(roomCode, bot.id)) {
      if ((sfothEntities.get(enemy.id)?.invisibleUntil ?? 0) > now && Math.random() < 0.7) continue;
      consider("enemy", enemy.id, enemy.state.x, enemy.state.y - SFOTH_BOT_EYE, enemy.state.z, enemyBias);
    }
    if (!best) {
      // Nothing to chase: wander to a random reachable spot.
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const node = Math.floor(Math.random() * nav.count);
        if (Number.isFinite(result.dist[node]) && result.dist[node] < 140) { best = { kind: "roam", node, score: 0 }; break; }
      }
    }
    const choice = best as Candidate | null;
    if (!choice) { brain.route = []; return; }
    brain.goal = { kind: choice.kind, id: choice.id, node: choice.node };
    brain.route = nav.route(result, choice.node);
    brain.leg = 1;
    brain.legStart = null;
  };

  const sfothBotRespawn = (roomCode: string | null, bot: PublicPlayer, now: number): PublicPlayer => {
    const spawn = chooseBotSpawn(roomCode);
    const entity = sfothEntity(bot.id, roomCode);
    entity.tools = new Set(["ClassicSword"]); entity.swords = new Set(); entity.tool = "ClassicSword"; entity.paidSword = false; entity.paidShield = false;
    entity.ghostPower = 0; entity.invisibleUntil = 0; entity.shieldUntil = 0; entity.frozenUntil = 0; entity.poisonTicks = 0; entity.iceArmedAt = 0; entity.medkitHealAt = 0;
    const next: PublicPlayer = {
      ...bot, fx: undefined, spawnProtectionEndsAt: now + 10_000,
      state: { ...bot.state, x: spawn[0], y: spawn[1], z: spawn[2], yaw: Math.random() * Math.PI * 2, health: 100, armor: false, moving: false, attacking: false, swordLunging: false, tool: "ClassicSword" as (typeof TOOLS)[number], emoting: false, emoteId: null },
    };
    sfothBrains.set(bot.id, {
      route: [], leg: 1, legStart: null, goal: null, replanAt: 0, attackAt: now + 1200, actAt: now + 800, swingUntil: 0,
      pos: { x: spawn[0], y: spawn[1] - SFOTH_BOT_EYE - 0.15, z: spawn[2] }, knock: null, lastProgressAt: now, lastProgressPos: { x: spawn[0], z: spawn[2] },
    });
    return next;
  };

  const tickSfothBots = (roomCode: string | null, now: number) => {
    const nav = sfothNavGraph;
    if (!nav || botsFrozenRooms.has(roomKey(roomCode))) return;
    const bots = botMapForRoom(roomCode);
    const dt = 0.1;
    for (const [botId, snapshot] of [...bots.entries()]) {
      // Read the live record: other bots may already have hurt or healed this one earlier in the same tick.
      let bot = bots.get(botId) ?? snapshot;
      const respawnAt = botRespawns.get(botId);
      if (respawnAt) {
        if (now < respawnAt) continue;
        bot = sfothBotRespawn(roomCode, bot, now);
        bots.set(botId, bot); botRespawns.delete(botId); botLastDamagedAt.set(botId, 0); botLastRegenAt.set(botId, now);
        broadcastPlayer(roomCode, bot);
        botSay(roomCode, botId, "spawn");
        continue;
      }
      if (bot.state.health <= 0) continue;
      const entity = sfothEntity(botId, roomCode);
      let brain = sfothBrains.get(botId);
      if (!brain) {
        const feetY = bot.state.y - SFOTH_BOT_EYE - 0.15;
        brain = { route: [], leg: 1, legStart: null, goal: null, replanAt: 0, attackAt: now + 1500, actAt: now + 800, swingUntil: 0, pos: { x: bot.state.x, y: feetY, z: bot.state.z }, knock: null, lastProgressAt: now, lastProgressPos: { x: bot.state.x, z: bot.state.z } };
        sfothBrains.set(botId, brain);
      }
      const skill = botSkill(bot.botLevel ?? 3);
      const frozen = entity.frozenUntil > now;
      // Claim Battle Armor when standing on a stand.
      if (!bot.state.armor && !armorClaimedByRoom.has(roomKey(roomCode)) && SFOTH_ARMOR_STANDS.some(([x, y, z]) => Math.hypot(bot.state.x - x, bot.state.z - z) < 4.5 && Math.abs(bot.state.y - SFOTH_BOT_EYE - y) < 6)) {
        armorClaimedByRoom.set(roomKey(roomCode), botId);
        bot = { ...bot, state: { ...bot.state, health: 200, armor: true } };
        bots.set(botId, bot);
        broadcast(roomCode, { type: "armor-claimed", playerId: botId });
        broadcastPlayer(roomCode, bot);
      }
      // Pick up any stand we are standing at.
      for (const stand of SFOTH_STANDS) {
        if (Math.hypot(bot.state.x - stand.x, bot.state.z - stand.z) < SFOTH_STAND_PICKUP_RANGE - 3 && Math.abs(bot.state.y - SFOTH_BOT_EYE - stand.y) < 8) {
          if (sfothTakeStand(roomCode, botId, stand.id)) brain.replanAt = 0;
        }
      }
      // Choose and use tools.
      if (!frozen && now >= brain.actAt) {
        brain.actAt = now + 700 + Math.random() * 600;
        const enemies = sfothBotEnemies(roomCode, botId);
        const nearest = enemies.reduce<{ d: number; p: PublicPlayer | null }>((acc, e) => { const d = Math.hypot(e.state.x - bot.state.x, e.state.y - bot.state.y, e.state.z - bot.state.z); return d < acc.d ? { d, p: e } : acc; }, { d: Infinity, p: null });
        let wanted = entity.tool;
        const health = bot.state.health;
        const melee = sfothBotAttackTools(entity);
        if (entity.tools.has("MedKit") && health < 45) wanted = "MedKit";
        else if (entity.tools.has("Touchstone") && health < 28 && nearest.d < 18 && now >= entity.touchReadyAt) wanted = "Touchstone";
        else if (entity.tools.has("ShieldSphere") && nearest.d < 24 && health < 70 && now >= entity.shieldReadyAt) wanted = "ShieldSphere";
        else if (entity.tools.has("ShadowSphere") && nearest.d < 40 && nearest.d > 8 && now >= entity.shadowReadyAt) wanted = "ShadowSphere";
        else if (!isSfothMelee(entity.tool) || (nearest.d < 14 && Math.random() < 0.25) || !entity.tools.has(entity.tool)) wanted = melee.length ? melee[Math.floor(Math.random() * melee.length)] : "ClassicSword";
        else if (entity.tool === "ShadowSphere" && entity.invisibleUntil <= now && nearest.d < 12 && melee.length) wanted = melee[Math.floor(Math.random() * melee.length)];
        else if (entity.tool === "ShieldSphere" && entity.shieldUntil <= now && nearest.d < 12 && melee.length) wanted = melee[Math.floor(Math.random() * melee.length)];
        if (wanted !== entity.tool && entity.tools.has(wanted)) {
          bot = { ...bot, state: { ...bot.state, tool: wanted as (typeof TOOLS)[number] } };
          bots.set(botId, bot);
          sfothOnEquip(roomCode, botId, wanted);
        }
        if (!isSfothMelee(entity.tool) && sfothUse(roomCode, botId, entity.tool)) { /* used a utility item */ }
      }
      // Windforce knock-back moves the bot even while it is fighting; afterwards it re-plans from wherever it landed.
      const knocked = !!brain.knock && now < brain.knock.until;
      if (knocked && brain.knock) { brain.pos.x += brain.knock.vx * dt; brain.pos.z += brain.knock.vz * dt; brain.legStart = null; brain.legKind = undefined; }
      else if (brain.knock) { brain.knock = null; brain.route = []; brain.replanAt = 0; }
      // A scripted move (launch pad, vortex, jump, drop, elevator ride) must finish before the bot thinks about anything else.
      // Falling back onto the map after an interruption: steer toward the landing spot under gravity.
      let falling = false;
      if (brain.fall && nav) {
        const landing = sfothNodePos(nav, brain.fall.node);
        const dxf = landing.x - brain.pos.x; const dzf = landing.z - brain.pos.z; const df = Math.hypot(dxf, dzf);
        const stepf = Math.min(df, 14 * dt);
        if (df > 0.01) { brain.pos.x += (dxf / df) * stepf; brain.pos.z += (dzf / df) * stepf; }
        brain.fall.vy += 196 * dt;
        brain.pos.y -= brain.fall.vy * dt;
        if (brain.pos.y <= landing.y) { brain.pos.x = landing.x; brain.pos.y = landing.y; brain.pos.z = landing.z; brain.fall = undefined; brain.replanAt = 0; }
        else falling = true;
      }
      const busy = falling || (brain.legStart !== null && brain.legKind !== undefined && brain.legKind !== "walk" && !knocked);
      // Replan.
      if (!frozen && !busy && !knocked && !falling && (now >= brain.replanAt || (brain.leg >= brain.route.length && brain.goal?.kind !== "enemy"))) {
        if (nav) sfothPlanBot(nav, roomCode, bot, brain, entity, now);
      }
      // Combat: swing when an enemy is within reach; chase directly when close on the same level.
      let moved = knocked || falling; let yaw = bot.state.yaw;
      const stats = SFOTH_MELEE[isSfothMelee(entity.tool) ? entity.tool : "ClassicSword"];
      let attacking = now < brain.swingUntil;
      let lunging = attacking && bot.state.swordLunging === true;
      let chaseTarget: PublicPlayer | null = null;
      if (!frozen) {
        let nearestEnemy: PublicPlayer | null = null; let nearestDist = Infinity;
        for (const enemy of sfothBotEnemies(roomCode, botId)) {
          if ((sfothEntities.get(enemy.id)?.invisibleUntil ?? 0) > now && Math.hypot(enemy.state.x - bot.state.x, enemy.state.z - bot.state.z) > 6) continue;
          const d = Math.hypot(enemy.state.x - bot.state.x, enemy.state.y - bot.state.y, enemy.state.z - bot.state.z);
          if (d < nearestDist) { nearestDist = d; nearestEnemy = enemy; }
        }
        if (!busy && !knocked && !isInSfothSafeBox(bot.state) && nearestEnemy && nearestDist < 14 && Math.abs(nearestEnemy.state.y - bot.state.y) < 3 && isSfothMelee(entity.tool)) chaseTarget = nearestEnemy;
        if (chaseTarget) {
          const dx = chaseTarget.state.x - brain.pos.x; const dz = chaseTarget.state.z - brain.pos.z; const d = Math.hypot(dx, dz);
          yaw = Math.atan2(dx, dz);
          if (d > stats.reach * 0.75) {
            const step = Math.min(d, 14 * dt); brain.pos.x += (dx / d) * step; brain.pos.z += (dz / d) * step; moved = true;
            brain.legStart = null; brain.route = []; brain.replanAt = Math.min(brain.replanAt, now + 600);
          }
          if (nearestDist <= stats.reach + 0.5 && now >= brain.attackAt) {
            const lunge = Math.random() < 0.28 + (bot.botLevel ?? 3) * 0.04;
            brain.attackAt = now + (lunge ? 900 : 420 + skill.fireRate * 260) + skill.reactionMs * 0.2;
            brain.swingUntil = now + (lunge ? 700 : 300);
            attacking = true; lunging = lunge;
            sfothResolveHit(roomCode, botId, chaseTarget.id, isSfothMelee(entity.tool) ? entity.tool : "ClassicSword", lunge);
          }
        }
        if (!chaseTarget && !knocked && !falling) {
          const step = nav ? sfothAdvanceBot(nav, brain, dt, now) : { moved: false };
          moved = step.moved; if (step.yaw !== undefined) yaw = step.yaw;
        }
      }
      // Anti-stall: if we have not made progress for a while, relocate to a fresh route.
      if (Math.hypot(brain.pos.x - brain.lastProgressPos.x, brain.pos.z - brain.lastProgressPos.z, brain.pos.y - (brain.lastProgressPos.y ?? brain.pos.y)) > 2 || busy) { brain.lastProgressPos = { x: brain.pos.x, y: brain.pos.y, z: brain.pos.z }; brain.lastProgressAt = now; }
      else if (now - brain.lastProgressAt > 9000 && !frozen) { brain.lastProgressAt = now; brain.route = []; brain.legStart = null; brain.legKind = undefined; brain.replanAt = 0; }
      // Never leave the map.
      if (brain.pos.y < -50) { const respawn = sfothBotRespawn(roomCode, bot, now); bot = respawn; bots.set(botId, bot); broadcastPlayer(roomCode, bot); continue; }
      // Re-read once more: this bot's own swings (Darkheart leech) can change its health before we write back.
      const live = bots.get(botId) ?? bot;
      const updated: PublicPlayer = {
        ...live,
        state: { ...live.state, x: brain.pos.x, y: brain.pos.y + SFOTH_BOT_EYE + 0.15, z: brain.pos.z, yaw, moving: moved && !frozen, attacking, swordLunging: lunging },
      };
      bots.set(botId, updated);
      broadcastPlayer(roomCode, updated);
    }
  };

  /** One 100 ms heartbeat for every SFOTH room: pickups regenerate, status effects run out, bots think. */
  const tickSfoth = () => {
    const now = Date.now();
    const rooms = new Set<string | null>();
    for (const connection of connections.values()) if (isSfothRoom(connection.roomCode)) rooms.add(connection.roomCode);
    for (const roomCode of rooms) {
      const stands = sfothStandsFor(roomCode);
      if (now >= stands.nextRegenAt) {
        stands.nextRegenAt = now + SFOTH_REGEN_MS;
        if (stands.taken.size) { stands.taken.clear(); broadcast(roomCode, sfothStandsMessage(roomCode)); }
      }
    }
    for (const [id, entity] of [...sfothEntities.entries()]) {
      const roomCode = entity.roomCode;
      const found = sfothGet(roomCode, id);
      if (!found) { sfothEntities.delete(id); sfothBrains.delete(id); continue; }
      if (found.player.state.health <= 0) continue;
      // Poison: 12.5 damage per tick for 5 ticks.
      if (entity.poisonTicks > 0 && now >= entity.nextPoisonAt) {
        entity.poisonTicks -= 1; entity.nextPoisonAt = now + SFOTH_POISON_TICK_MS;
        // The poison sets Health directly in the original, so ForceFields do not stop it (the safe hub still does).
        if (!isInSfothSafeBox(found.player.state)) sfothHurt(roomCode, id, SFOTH_POISON_DAMAGE, entity.poisonKillerId, "Venomshank", "was poisoned", true);
      }
      // Ice: a frozen victim dies when the freeze ends.
      if (entity.frozenUntil > 0 && now >= entity.frozenUntil) {
        const killer = entity.freezeKillerId; entity.frozenUntil = 0; entity.freezeKillerId = undefined;
        const current = sfothGet(roomCode, id);
        if (current && current.player.state.health > 0) sfothHurt(roomCode, id, current.player.state.health + 1, killer, "IceDagger", "froze solid", true);
        continue;
      }
      // MedKit: full heal after one second, then the kit is used up.
      if (entity.medkitHealAt > 0 && now >= entity.medkitHealAt) {
        entity.medkitHealAt = 0; entity.tools.delete("MedKit");
        sfothSetHealth(roomCode, id, found.player.state.armor ? 200 : 100);
        const conn = found.conn;
        if (conn) {
          send(conn.socket, { type: "tool-grant", action: "take", tool: "MedKit" });
          if (conn.player.state.tool === "MedKit") { conn.player = { ...conn.player, state: { ...conn.player.state, tool: "ClassicSword" as (typeof TOOLS)[number] } }; sfothOnEquip(roomCode, id, "ClassicSword"); }
        } else if (found.player.state.tool === "MedKit") {
          sfothSetBot(roomCode, { ...found.player, state: { ...found.player.state, tool: "ClassicSword" as (typeof TOOLS)[number] } });
          sfothOnEquip(roomCode, id, "ClassicSword");
        }
      }
      // Effects that ran out.
      sfothPublish(roomCode, id);
    }
    for (const roomCode of rooms) tickSfothBots(roomCode, now);
  };

  const tickBots = () => {
    const now = Date.now();
    const dt = 0.1;
    for (const [key, bots] of botsByRoom.entries()) {
      const roomCode = key === "public" ? null : key;
      const roomHumans = [...connections.values()].filter(connection => connection.roomCode === roomCode && connection.player.state.health > 0);
      if (![...connections.values()].some(connection => connection.roomCode === roomCode)) {
        adjustBots(roomCode); continue;
      }
      if (botsFrozenRooms.has(key)) continue;
      if (isSfothRoom(roomCode)) continue; // SFOTH bots run on their own route graph (tickSfothBots)
      for (const [botId, originalBot] of bots.entries()) {
        let bot = originalBot;
        const respawnAt = botRespawns.get(botId);
        if (respawnAt) {
          if (now < respawnAt) continue;
          const spawn = chooseBotSpawn(roomCode);
          botEmoteUntil.delete(botId); botEmoteIds.delete(botId); botDodgeUntil.delete(botId); botDodgeGoals.delete(botId);
          bot = { ...bot, spawnProtectionEndsAt: now + 10_000, state: { ...bot.state, x: spawn[0], y: spawn[1], z: spawn[2], yaw: Math.random()*Math.PI*2, health: 100, armor: false, moving: false, attacking: false, swordLunging: false, emoting: false, emoteId: null } };
          bots.set(botId, bot); botRespawns.delete(botId); botVerticalVelocity.set(botId, 0); botLastDamagedAt.set(botId, 0); botLastRegenAt.set(botId, now); botPaths.delete(botId);
          botWanderTargets.set(botId, { x: spawn[0], z: spawn[2], nextThinkAt: now });
          botMovementProgress.set(botId, { x: spawn[0], z: spawn[2], at: now });
          botStuckCounts.delete(botId);
          broadcastPlayer(roomCode, bot);
          botSay(roomCode, botId, "spawn");
          continue;
        }
        if (bot.state.health <= 0) continue;
        const armorKey = roomKey(roomCode);
        if (!bot.state.armor && !armorClaimedByRoom.has(armorKey)) {
          const armorDistance = Math.hypot(bot.state.x - 192.5, bot.state.y - 85.5, bot.state.z + 185);
          if (armorDistance <= 9) {
            armorClaimedByRoom.set(armorKey, botId);
            bot = { ...bot, state: { ...bot.state, health: 200, armor: true } };
            bots.set(botId, bot);
            broadcast(roomCode, { type: "armor-claimed", playerId: botId });
            broadcastPlayer(roomCode, bot);
          }
        }
        const activeTauntUntil = botEmoteUntil.get(botId) ?? 0;
        if (activeTauntUntil > now) {
          bot = { ...bot, state: { ...bot.state, emoting: true, emoteId: botEmoteIds.get(botId) ?? "emote-cheer", moving: false, attacking: false, swordLunging: false } };
          bots.set(botId, bot);
          broadcastPlayer(roomCode, bot);
          continue;
        }
        if (activeTauntUntil > 0) {
          botEmoteUntil.delete(botId);
          botEmoteIds.delete(botId);
          bot = { ...bot, state: { ...bot.state, emoting: false, emoteId: null } };
        }
        const idleAt = botIdleSpeakAt.get(botId) ?? (now + 10_000 + Math.random() * 20_000);
        if (!botIdleSpeakAt.has(botId)) botIdleSpeakAt.set(botId, idleAt);
        if (now >= idleAt) {
          if (Math.random() < 0.72) botSay(roomCode, botId, "idle");
          botIdleSpeakAt.set(botId, now + 18_000 + Math.random() * 34_000);
        }
        // Match the dedicated animated Lava Spinner created by the client. It is
        // deliberately not selected from the map's static Lost Temple beams.
        const spinner = { position: [188.5, 16.35, 30] as [number, number, number], size: [2.2, 0.7, 22] as [number, number, number] };
        if (!isRocketArenaRoom(roomCode) && now >= (botHazardDamageAt.get(botId) ?? 0)) {
          const elapsedSeconds = (now - (roomStartedAt.get(roomKey(roomCode)) ?? now)) / 1000;
          const angle = elapsedSeconds * 1.1;
          const dx = bot.state.x - spinner.position[0];
          const dz = bot.state.z - spinner.position[2];
          const along = dx * Math.cos(angle) + dz * Math.sin(angle);
          const across = -dx * Math.sin(angle) + dz * Math.cos(angle);
          const intersects = Math.abs(along) < spinner.size[0] / 2 + 1.25 &&
            Math.abs(across) < spinner.size[2] / 2 + 1.1 &&
            Math.abs(bot.state.y - spinner.position[1]) < BOT_HALF_HEIGHT + spinner.size[1] / 2;
          if (intersects) {
            botHazardDamageAt.set(botId, now + 750);
            damageBot(roomCode, botId, 35, undefined, undefined, undefined, undefined, "was hit by the spinning beam", true);
            continue;
          }
        }
        let target: PublicPlayer | null = null;
        let targetDistance = Infinity;
        const candidates: PublicPlayer[] = [
          ...roomHumans.map(connection => connection.player),
          ...[...bots.values()].filter(candidate => candidate.id !== botId && candidate.state.health > 0),
        ];
        const level = bot.botLevel ?? 1;
        const aggroRadius = isRocketArenaRoom(roomCode)
          ? ([0, 75, 105, 140, 175, 205, 225][level] ?? 75)
          : ([0, 40, 62, 90, 125, 160, 190][level] ?? 40);
        const distanceTo = (candidate: PublicPlayer) => Math.hypot(
          candidate.state.x - bot.state.x,
          (candidate.state.y - bot.state.y) * 0.35,
          candidate.state.z - bot.state.z,
        );
        // Keep a valid target while it remains nearby. Re-selecting the nearest
        // opponent every 100 ms made bots twitch between equally close players.
        const previousTargetId = botTargetIds.get(botId);
        const previousTarget = previousTargetId ? candidates.find(candidate => candidate.id === previousTargetId) : undefined;
        // Revenge: whoever hurt this bot recently becomes a priority target (once per attacker).
        const attackerId = lastDamagerByTarget.get(botId);
        const hurtRecently = now - (botLastDamagedAt.get(botId) ?? 0) < 12_000;
        const revengeCandidate = hurtRecently && attackerId
          ? candidates.find(candidate => candidate.id === attackerId && candidate.state.health > 0 && distanceTo(candidate) <= aggroRadius * 1.5)
          : undefined;
        if (revengeCandidate && level >= 2 && botRevenge.get(botId) !== revengeCandidate.id && Math.random() < 0.45 + level * 0.08) {
          botRevenge.set(botId, revengeCandidate.id);
          target = revengeCandidate;
          targetDistance = distanceTo(revengeCandidate);
          botTargetIds.set(botId, revengeCandidate.id);
        } else if (previousTarget && previousTarget.state.health > 0 && distanceTo(previousTarget) <= aggroRadius * 1.25) {
          // Keep a valid target while it remains nearby; re-picking every 100 ms made bots twitch.
          target = previousTarget;
          targetDistance = distanceTo(previousTarget);
        } else {
          // Score targets: near, wounded and not already swarmed by other bots are best.
          const crowd = new Map<string, number>();
          for (const [otherBotId, targetId] of botTargetIds) if (otherBotId !== botId) crowd.set(targetId, (crowd.get(targetId) ?? 0) + 1);
          let bestScore = Infinity;
          for (const candidate of candidates) {
            const distance = distanceTo(candidate);
            const hp = candidate.state.health / (candidate.state.armor ? 200 : 100);
            const score = distance
              - (1 - Math.max(0, Math.min(1, hp))) * (level >= 3 ? 14 : 5)
              + (crowd.get(candidate.id) ?? 0) * 9
              - (candidate.id === botRevenge.get(botId) ? 20 : 0);
            if (score < bestScore) { bestScore = score; targetDistance = distance; target = candidate; }
          }
          if (target && targetDistance <= aggroRadius) botTargetIds.set(botId, target.id);
          else botTargetIds.delete(botId);
        }
        const shouldHunt = !!target && targetDistance <= aggroRadius * 1.25;
        // Safety net: a bot must never sit inside solid geometry. If it ends up in a part, lift it onto the surface above.
        if (botPositionBlocked(bot.state.x, bot.state.y, bot.state.z, roomCode)) {
          const surface = findBotFloorTop(bot.state.x, bot.state.z, bot.state.y - BOT_HALF_HEIGHT, 16, 0, roomCode);
          if (surface !== null) {
            bot = { ...bot, state: { ...bot.state, y: surface + BOT_HALF_HEIGHT + 0.15 } };
            botVerticalVelocity.set(botId, 0);
          }
        }
        const skill = botSkill(level);
        if (target) {
          observeMotion(target, now);
          // Reaction time: a freshly acquired target is not shot at instantly (instant at 6 stars, slow at 1).
          if (botLastTargetId.get(botId) !== target.id) {
            botLastTargetId.set(botId, target.id);
            botAttackCooldowns.set(botId, Math.max(botAttackCooldowns.get(botId) ?? 0, now + skill.reactionMs * (0.7 + Math.random() * 0.6)));
          }
        }
        const traits = botBehaviorTraits.get(botId) ?? { dodgeChance: 0.25, rush: false, jumpSpam: false, danceOnKill: false };
        let dodgeGoal = botDodgeGoals.get(botId);
        const hpRatio = bot.state.health / (bot.state.armor ? 200 : 100);
        const fleeing = hpRatio < 0.3 && level >= 3 && !traits.rush;
        if (shouldHunt && target && now >= (botNextDodgeAt.get(botId) ?? 0) && ((hpRatio < 0.58 && Math.random() < traits.dodgeChance * (0.45 + (0.58 - hpRatio))) || fleeing)) {
          if (fleeing) botSay(roomCode, botId, "lowhealth");
          const dxAway = bot.state.x - target.state.x;
          const dzAway = bot.state.z - target.state.z;
          const lenAway = Math.max(0.001, Math.hypot(dxAway, dzAway));
          const side = Math.random() < 0.5 ? -1 : 1;
          const lateralX = (-dzAway / lenAway) * side;
          const lateralZ = (dxAway / lenAway) * side;
          const distanceAway = fleeing ? 26 + Math.random() * 12 : 13 + Math.random() * 10;
          const roamBound = isRocketArenaRoom(roomCode) ? 198 : 205;
          dodgeGoal = {
            x: Math.max(-roamBound, Math.min(roamBound, bot.state.x + (dxAway / lenAway) * distanceAway * 0.75 + lateralX * distanceAway * 0.6)),
            z: Math.max(-roamBound, Math.min(roamBound, bot.state.z + (dzAway / lenAway) * distanceAway * 0.75 + lateralZ * distanceAway * 0.6)),
          };
          botDodgeGoals.set(botId, dodgeGoal);
          botDodgeUntil.set(botId, now + (fleeing ? 1_600 + Math.random() * 1_200 : 550 + Math.random() * 650));
          botNextDodgeAt.set(botId, now + (fleeing ? 2_800 : 2_000 + Math.random() * 2_800));
          botLungeUntil.delete(botId);
        }
        // Sidestep (and at 4+ stars, hop) incoming shots. Skill decides how often the bot notices in time.
        if (skill.dodge > 0 && now >= (botNextDodgeAt.get(botId) ?? 0)) {
          const active = recentProjectiles.get(roomKey(roomCode)) ?? [];
          let threat: { dx: number; dz: number; side: number; imminent: boolean } | null = null;
          for (const shot of active) {
            if (shot.ownerId === botId || (shot.kind !== "rocket" && shot.kind !== "pellet" && shot.kind !== "paintball" && shot.kind !== "superball")) continue;
            const age = (now - shot.sentAt) / 1000;
            if (age < 0 || age > shot.duration) continue;
            const speed = Math.hypot(shot.velocity[0], shot.velocity[1], shot.velocity[2]) || 1;
            const px = shot.position[0] + shot.velocity[0] * age - bot.state.x;
            const py = shot.position[1] + shot.velocity[1] * age - (bot.state.y + 0.5);
            const pz = shot.position[2] + shot.velocity[2] * age - bot.state.z;
            const along = -(px * shot.velocity[0] + py * shot.velocity[1] + pz * shot.velocity[2]) / (speed * speed);
            if (along <= 0 || along > 0.9) continue;
            const cx = px + shot.velocity[0] * along;
            const cy = py + shot.velocity[1] * along;
            const cz = pz + shot.velocity[2] * along;
            const missBy = Math.hypot(cx, cy, cz);
            if (missBy < (shot.kind === "rocket" ? 7 : 3)) {
              const horizontal = Math.hypot(shot.velocity[0], shot.velocity[2]) || 1;
              const dx = shot.velocity[0] / horizontal;
              const dz = shot.velocity[2] / horizontal;
              threat = { dx, dz, side: (cx * dz - cz * dx) >= 0 ? -1 : 1, imminent: along < 0.45 };
              break;
            }
          }
          if (threat && Math.random() < skill.dodge * (threat.imminent ? 1 : 0.6)) {
            const roamBound = isRocketArenaRoom(roomCode) ? 198 : 205;
            dodgeGoal = {
              x: Math.max(-roamBound, Math.min(roamBound, bot.state.x + -threat.dz * threat.side * 10)),
              z: Math.max(-roamBound, Math.min(roamBound, bot.state.z + threat.dx * threat.side * 10)),
            };
            botDodgeGoals.set(botId, dodgeGoal);
            botDodgeUntil.set(botId, now + 380 + Math.random() * 240);
            botNextDodgeAt.set(botId, now + 650 - level * 60);
            if (skill.jumpDodge && (botVerticalVelocity.get(botId) ?? 0) <= 0.5 && now >= (botNextJumpAt.get(botId) ?? 0) && Math.random() < 0.5) {
              botVerticalVelocity.set(botId, botJumpVelocity(level));
              botNextJumpAt.set(botId, now + 700);
            }
          }
        }
        const isDodging = now < (botDodgeUntil.get(botId) ?? 0) && !!dodgeGoal;
        let goalX: number, goalZ: number;
        let routeY: number | undefined;
        const routeGraph = graphForRoom(roomCode);
        if (isDodging && dodgeGoal) { goalX = dodgeGoal.x; goalZ = dodgeGoal.z; }
        else if (shouldHunt && target) {
          goalX = target.state.x; goalZ = target.state.z;
          // Tactics: ranged bots hold a preferred distance and circle-strafe; swordsmen close in on an arc.
          const heldTool = bot.state.tool;
          const usesRange = heldTool !== "ClassicSword" && heldTool !== "ClassicTrowel" && heldTool !== "ClassicTimebomb" && heldTool !== "RocketBoots";
          const toTargetX = target.state.x - bot.state.x;
          const toTargetZ = target.state.z - bot.state.z;
          const toTargetLength = Math.hypot(toTargetX, toTargetZ) || 1;
          let strafe = botStrafe.get(botId);
          if (!strafe || now >= strafe.flipAt) {
            strafe = { side: Math.random() < 0.5 ? -1 : 1, flipAt: now + 900 + Math.random() * 1_700 };
            botStrafe.set(botId, strafe);
          }
          const lateralX = (-toTargetZ / toTargetLength) * strafe.side;
          const lateralZ = (toTargetX / toTargetLength) * strafe.side;
          if (level >= 2 && usesRange) {
            const rocketTool = heldTool === "RocketLauncher" || heldTool === "MultiLauncher";
            const minRange = rocketTool ? (isRocketArenaRoom(roomCode) ? 16 : 14) : heldTool === "PaintballGun" ? 10 : 9;
            const maxRangeKeep = rocketTool ? (isRocketArenaRoom(roomCode) ? 46 : 40) : heldTool === "PaintballGun" ? 26 : 22;
            if (toTargetLength < minRange) {
              goalX = bot.state.x - (toTargetX / toTargetLength) * 14 + lateralX * 7;
              goalZ = bot.state.z - (toTargetZ / toTargetLength) * 14 + lateralZ * 7;
            } else if (toTargetLength <= maxRangeKeep) {
              goalX = bot.state.x + lateralX * 11 + (toTargetX / toTargetLength) * 2;
              goalZ = bot.state.z + lateralZ * 11 + (toTargetZ / toTargetLength) * 2;
            }
          } else if (level >= 3 && heldTool === "ClassicSword" && toTargetLength < 11 && toTargetLength > 4) {
            goalX = target.state.x + lateralX * 5;
            goalZ = target.state.z + lateralZ * 5;
          }
        }
        else {
          let wander = botWanderTargets.get(botId);
          if (!wander || now >= wander.nextThinkAt || Math.hypot(wander.x - bot.state.x, wander.z - bot.state.z) < 4) {
            // Destinations come from the game's own route graph, so every one of them can actually be walked to.
            let graphWander: { x: number; z: number; y: number; nextThinkAt: number } | null = null;
            if (routeGraph && routeGraph.reachableCount > 0) {
              const minDistance = isRocketArenaRoom(roomCode) ? 28 : 48;
              const accept = (x: number, _y: number, z: number) => { const d = Math.hypot(x - bot.state.x, z - bot.state.z); return d >= minDistance && d <= minDistance * 3.2; };
              let node = routeGraph.randomReachable(accept, 60);
              if (node >= 0 && isRocketArenaRoom(roomCode) && Math.random() < 0.5) {
                // Rocket Arena bots like high ground: take the highest of a few candidates.
                for (let extra = 0; extra < 2; extra += 1) { const other = routeGraph.randomReachable(accept, 30); if (other >= 0 && routeGraph.ys[other]! > routeGraph.ys[node]!) node = other; }
              }
              if (node >= 0) graphWander = { x: routeGraph.xs[node]!, z: routeGraph.zs[node]!, y: routeGraph.ys[node]! + BOT_HALF_HEIGHT + 0.15, nextThinkAt: now + 7_000 + Math.random() * 6_000 };
            }
            const armorAvailable = !isRocketArenaRoom(roomCode) && !bot.state.armor && !armorClaimedByRoom.has(roomKey(roomCode)) && crossroadsArmorReachable;
            // Sometimes select the Battle Armor objective, otherwise roam across a
            // much wider area so idle bots do not orbit a tiny spawn bubble.
            if (armorAvailable && Math.random() < 0.24) {
              wander = { x: 192.5 + (Math.random() - 0.5) * 5, z: -185 + (Math.random() - 0.5) * 5, nextThinkAt: now + 7_000 + Math.random() * 7_000 };
            } else if (graphWander) {
              wander = graphWander;
            } else {
              const angle = Math.random() * Math.PI * 2;
              // Pick destinations far enough away that idle bots actually explore
              // the map instead of shuffling inside the spawn room.
              const radius = (isRocketArenaRoom(roomCode) ? 28 : 48) + Math.random() * (isRocketArenaRoom(roomCode) ? 58 : 88);
              const roamBound = isRocketArenaRoom(roomCode) ? 198 : 198;
              wander = { x: Math.max(-roamBound, Math.min(roamBound, bot.state.x + Math.cos(angle) * radius)), z: Math.max(-roamBound, Math.min(roamBound, bot.state.z + Math.sin(angle) * radius)), nextThinkAt: now + 4_000 + Math.random() * 3_000 };
            }
            botWanderTargets.set(botId, wander);
            botPaths.delete(botId);
          }
          goalX = wander.x; goalZ = wander.z; routeY = wander.y;
        }
        const horizontalDistance = target ? Math.hypot(target.state.x-bot.state.x, target.state.z-bot.state.z) : Infinity;
        const verticalDifference = target ? Math.abs(target.state.y-bot.state.y) : Infinity;
        const tool = bot.state.tool;
        const meleeRange = level >= 5 ? 4.5 : 3.8;
        const maxRange = tool === "RocketLauncher" ? (isRocketArenaRoom(roomCode) ? 68 : 52) : tool === "MultiLauncher" ? (isRocketArenaRoom(roomCode) ? 78 : 58) : tool === "PaintballGun" ? 56 : tool === "Slingshot" ? 48 : tool === "Superball" ? 38 : tool === "ClassicTimebomb" ? 12 : tool === "ClassicSword" ? 12.5 : 0;
        const inRangedRange = target !== null && horizontalDistance <= maxRange && (verticalDifference < (tool === "RocketLauncher" || tool === "MultiLauncher" ? (isRocketArenaRoom(roomCode) ? 52 : 42) : 18));
        const hasLine = target ? botCanSeeTarget(bot, target, roomCode) : false;
        const cooldownUntil = botAttackCooldowns.get(botId) ?? 0;
        let didAttack = false;
        if (shouldHunt && target && !isDodging && now >= cooldownUntil && verticalDifference < (tool === "RocketLauncher" || tool === "MultiLauncher" ? (isRocketArenaRoom(roomCode) ? 52 : 42) : 18)) {
          if (tool === "ClassicSword") {
            // Update 1.8: the Sword works exactly like SFOTH's (10 slash / 20 lunge, 5.5 reach), for bots too.
            if (horizontalDistance <= (SFOTH_MELEE.ClassicSword?.reach ?? 5.5) - 0.5 && hasLine) {
              const lunging = bot.state.swordLunging === true || now < (botLungeUntil.get(botId) ?? 0);
              didAttack = true;
              botAttackCooldowns.set(botId, now + (lunging ? 900 : 420 + skill.fireRate * 260));
              sfothResolveHit(roomCode, botId, target.id, "ClassicSword", lunging);
            } else if (horizontalDistance < (traits.rush ? 23 : 14) && level >= 3 && hasLine && (traits.rush || Math.random() < 0.72)) {
              botLungeUntil.set(botId, now + (traits.rush ? 560 : 420));
              bot.state = { ...bot.state, swordLunging: true };
              botAttackCooldowns.set(botId, now + (traits.rush ? Math.max(380, 850 - level * 75) : Math.max(750, 1_450 - level*100)));
            }
          } else if (tool === "ClassicTrowel") {
            const path = botPaths.get(botId);
            const cannotPath = !path || path.waypoints.length === 0 || path.index >= path.waypoints.length;
            if ((verticalDifference > 4 || (cannotPath && horizontalDistance > 5)) && now >= (botAttackCooldowns.get(`${botId}:trowel`) ?? 0)) {
              didAttack = buildBotTrowelWall(roomCode, bot, now);
              if (didAttack) botNextJumpAt.set(botId, now + 300);
            }
          } else if (tool === "ClassicTimebomb") {
            if (horizontalDistance <= 13 && hasLine) {
              didAttack = fireBotProjectile(roomCode, bot, target, now);
              botAttackCooldowns.set(botId, now + Math.max(3_800, 6_000 - level*250));
            }
          } else if (maxRange > 0 && inRangedRange && (hasLine || tool === "RocketLauncher" || tool === "MultiLauncher")) {
            didAttack = fireBotProjectile(roomCode, bot, target, now);
            const base = tool === "RocketLauncher" ? 2_800 : tool === "MultiLauncher" ? MULTI_LAUNCHER_COOLDOWN_MS : tool === "Superball" ? 1_850 : tool === "PaintballGun" ? 500 : 350;
            const reloadFactor = botSkill(level).fireRate;
            botAttackCooldowns.set(botId, now + Math.max(
              tool === "MultiLauncher" ? MULTI_LAUNCHER_COOLDOWN_MS : 0,
              base * reloadFactor,
            ));
          }
        }
        if (!didAttack || !target || (tool === "ClassicSword" && bot.state.swordLunging)) {
          bot = moveBotOnMap(bot, goalX, goalZ, dt, now, roomCode, shouldHunt && target ? target.state.y : undefined, routeY);
        } else {
          bot = { ...bot, state: { ...bot.state, yaw: target ? Math.atan2(target.state.x-bot.state.x, target.state.z-bot.state.z) : bot.state.yaw, moving: false, attacking: true } };
        }
        // Stuck recovery: invalidate blocked routes quickly, then choose a clear
        // floor away from the obstructed spawn if ordinary jump/side-step recovery fails.
        const progress = botMovementProgress.get(botId);
        if (!progress || Math.hypot(bot.state.x - progress.x, bot.state.z - progress.z) >= 0.8) {
          botMovementProgress.set(botId, { x: bot.state.x, z: bot.state.z, at: now });
          botStuckCounts.delete(botId);
        } else if (now - progress.at >= 1_600 && Math.hypot(goalX - bot.state.x, goalZ - bot.state.z) > 5) {
          const attempt = (botStuckCounts.get(botId) ?? 0) + 1;
          botStuckCounts.set(botId, attempt);
          const angle = Math.random() * Math.PI * 2;
          const offset = 16 + Math.random() * 18;
          let escape = { x: Math.max(-198, Math.min(198, bot.state.x + Math.cos(angle) * offset)), z: Math.max(-198, Math.min(198, bot.state.z + Math.sin(angle) * offset)) };

          if (attempt >= 2) {
            const feetY = bot.state.y - BOT_HALF_HEIGHT;
            const candidates: Array<{ x: number; z: number; y: number; score: number }> = [];
            for (let sample = 0; sample < 18; sample += 1) {
              const a = Math.random() * Math.PI * 2;
              const r = 18 + Math.random() * 48;
              const x = Math.max(-198, Math.min(198, bot.state.x + Math.cos(a) * r));
              const z = Math.max(-198, Math.min(198, bot.state.z + Math.sin(a) * r));
              const raBootRecovery = isRocketArenaRoom(roomCode) && bot.state.tool === "RocketBoots";
              const floor = findBotFloorTop(x, z, feetY, raBootRecovery ? 18 : level >= 5 ? 5.5 : 3.7, raBootRecovery ? 60 : BOT_MAX_DROP, roomCode);
              if (floor === null) continue;
              const y = floor + BOT_HALF_HEIGHT + 0.15;
              if (botPositionBlocked(x, y, z, roomCode)) continue;
              const distance = Math.hypot(x - bot.state.x, z - bot.state.z);
              if (distance < 16) continue;
              // Prefer lower ground: stepping off the ledge is how a boxed-in bot escapes.
              candidates.push({ x, z, y, score: distance + Math.max(0, bot.state.y - y) * 0.6 - Math.max(0, y - bot.state.y) * 2 + Math.random() * 3 });
            }
            candidates.sort((a, b) => b.score - a.score);
            const open = candidates[0];
            if (open) escape = { x: open.x, z: open.z };
            if (routeGraph) {
              // A verified, walkable spot from the route graph beats a random probe.
              const node = routeGraph.randomReachable((x, y, z) => { const d = Math.hypot(x - bot.state.x, z - bot.state.z); return d >= 18 && d <= 70 && y <= bot.state.y - BOT_HALF_HEIGHT + 3; }, 50);
              if (node >= 0) escape = { x: routeGraph.xs[node]!, z: routeGraph.zs[node]! };
            }
            // Bots never teleport. Recovery is purely behavioural: pick a far, lower,
            // verified-open floor and walk (or fall) to it. A bot that is still wedged
            // after roughly 13 seconds takes a normal reset through the death/respawn flow.
            if (attempt >= 9) {
              botStuckCounts.delete(botId);
              bots.set(botId, bot);
              damageBot(roomCode, botId, 1_000, undefined, undefined, undefined, undefined, "got stuck and reset", true);
              continue;
            }
          }
          if (shouldHunt && target && attempt < 3) {
            botDodgeGoals.set(botId, escape);
            botDodgeUntil.set(botId, now + 700 + Math.random() * 500);
            botNextDodgeAt.set(botId, now + 1_200);
          } else {
            botWanderTargets.set(botId, { ...escape, nextThinkAt: now + 1_000 + Math.random() * 1_000 });
          }
          botPaths.delete(botId);
          const recoveryJump = isRocketArenaRoom(roomCode)
            ? (bot.state.tool === "RocketBoots" ? 32 : 19)
            : 12;
          botVerticalVelocity.set(botId, Math.max(botVerticalVelocity.get(botId) ?? 0, recoveryJump));
          botNextJumpAt.set(botId, now + 100);
          botMovementProgress.set(botId, { x: bot.state.x, z: bot.state.z, at: now });
        }
        if (isRocketArenaRoom(roomCode) && bot.state.health > 0 && isTouchingArenaLava(bot.state.x, bot.state.y - BOT_HALF_HEIGHT, bot.state.z)) {
          bots.set(botId, bot);
          damageBot(roomCode, botId, 1_000, undefined, undefined, undefined, undefined, "fell into the lava", true);
          continue;
        }
        if (bot.state.y < -25 || Math.abs(bot.state.x) > 225 || Math.abs(bot.state.z) > 225) {
          bots.set(botId, bot);
          damageBot(roomCode, botId, 1_000, undefined, undefined, undefined, undefined, "fell into the void", true);
          continue;
        }
        // Higher-star bots swap tools more deliberately; a bot should not flicker tools
        // every tick and remain stuck on an unusable one.
        const equipAt = botAttackCooldowns.get(`${botId}:equip`) ?? 0;
        if (now >= equipAt) {
          let nextTool: (typeof TOOLS[number]);
          if (isRocketArenaRoom(roomCode)) {
            const targetRise = target ? target.state.y - bot.state.y : 0;
            // Make loadout decisions based on the situation, not a blind random draw.
            // Rocket Boots solve elevation, the five-rocket Multi-Launcher handles
            // medium-range fights, and the standard rocket is the close-range option.
            if (target && targetRise > 6 && bot.state.y < target.state.y - 3) {
              // All bot levels can use the same fuel-powered vertical traversal as a player.
              nextTool = "RocketBoots";
            } else if (target && horizontalDistance >= 10 && horizontalDistance <= 76 && Math.random() < Math.min(0.92, 0.58 + level * 0.055)) {
              // Prefer Multi-Launcher through its effective band; don't leave bots stuck
              // holding Rocket Boots or the single Rocket Launcher for whole fights.
              nextTool = "MultiLauncher";
            } else if (target && horizontalDistance < 12 && Math.random() < (level >= 3 ? 0.3 : 0.14)) {
              nextTool = "ClassicTimebomb";
            } else if (target && horizontalDistance < 13 && Math.random() < (level >= 4 ? 0.24 : 0.08)) {
              nextTool = "ClassicTrowel";
            } else {
              nextTool = "RocketLauncher";
            }
            botAttackCooldowns.set(`${botId}:equip`, now + (target ? 1_650 + Math.random() * 1_050 : 3_500 + Math.random() * 2_250));
          } else {
            const pool: readonly (typeof TOOLS[number])[] = level >= 4
              ? ["ClassicSword", "RocketLauncher", "PaintballGun", "ClassicTimebomb", "Slingshot", "Superball", "ClassicTrowel"]
              : level >= 2 ? ["ClassicSword", "Slingshot", "Superball", "PaintballGun", "ClassicTrowel"] : ["ClassicSword", "Slingshot", "Superball"];
            if (target && shouldHunt) {
              // Pick the tool for the fight: sword up close, guns in the middle, rockets at long range.
              const rangedPool = (level >= 2 ? ["PaintballGun", "Slingshot", "Superball"] : ["Slingshot", "Superball"]) as readonly (typeof TOOLS[number])[];
              if (horizontalDistance < 7) nextTool = "ClassicSword";
              else if (horizontalDistance < 12 && level >= 4 && Math.random() < 0.18) nextTool = "ClassicTimebomb";
              else if (horizontalDistance > 38 && level >= 4) nextTool = "RocketLauncher";
              else if (horizontalDistance > 14) nextTool = rangedPool[Math.floor(Math.random() * rangedPool.length)]!;
              else nextTool = level >= 3 && Math.random() < 0.4 ? "PaintballGun" : "ClassicSword";
              botAttackCooldowns.set(`${botId}:equip`, now + 2_200 + Math.random() * 1_800);
            } else {
              nextTool = pool[Math.floor(Math.random()*pool.length)]!;
              botAttackCooldowns.set(`${botId}:equip`, now + 6_000 + Math.random()*7_000);
            }
          }
          if (nextTool === "ClassicTimebomb" && bot.state.tool !== nextTool && Math.random() < 0.4) botSay(roomCode, botId, "bomb");
          bot = { ...bot, state: { ...bot.state, tool: nextTool } };
        }
        bots.set(botId, bot);
        broadcastPlayer(roomCode, bot);
      }
    }
  };

  const tickHealthRegeneration = () => {
    const now = Date.now();
    for (const connection of connections.values()) {
      const state = connection.player.state;
      if (state.health <= 0 || now - connection.lastDamageAt < 10_000 || now - connection.lastRegenAt < 1_000) continue;
      connection.lastRegenAt = now;
      const maximum = state.armor ? 200 : 100;
      if (state.health >= maximum) continue;
      connection.player = { ...connection.player, state: { ...state, health: Math.min(maximum, state.health + maximum * 0.01) } };
      broadcastPlayer(connection.roomCode, connection.player);
    }
    for (const [key, bots] of botsByRoom.entries()) {
      const roomCode = key === "public" ? null : key;
      for (const [botId, bot] of bots.entries()) {
        const maximum = bot.state.armor ? 200 : 100;
        if (bot.state.health <= 0 || bot.state.health >= maximum || now - (botLastDamagedAt.get(botId) ?? 0) < 10_000 || now - (botLastRegenAt.get(botId) ?? 0) < 1_000) continue;
        botLastRegenAt.set(botId, now);
        const healed = { ...bot, state: { ...bot.state, health: Math.min(maximum, bot.state.health + maximum * 0.01) } };
        bots.set(botId, healed);
        broadcastPlayer(roomCode, healed);
      }
    }
  };

  server.on("upgrade", (request, socket, head) => {
    const pathname = new URL(
      request.url ?? "/",
      `http://${request.headers.host ?? "localhost"}`,
    ).pathname;
    if (pathname !== "/ws") {
      socket.destroy();
      return;
    }
    if (!isSameOrigin(request)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (webSocket) => {
      wss.emit("connection", webSocket, request);
    });
  });

  wss.on("connection", (socket, request) => {
    void (async () => {
      const user = await authenticateSocket(request);
      const connectionUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      const requestedGameParam = connectionUrl.searchParams.get("game");
      const requestedGameId = requestedGameParam === "rocket-arena" ? "rocket-arena" : requestedGameParam === "sfoth" ? "sfoth" : "crossroads";
      const isRocketArena = requestedGameId === "rocket-arena";
      const isSfoth = requestedGameId === "sfoth";
      const publicPrefix = isSfoth ? "SF-PB-" : "RA-PB-";
      const rawRequestedCode = connectionUrl.searchParams.get("serverCode");
      const requestedText = rawRequestedCode?.trim().toUpperCase() ?? "";
      const hasExplicitRoom = requestedText.length > 0;
      let roomCode: string | null = null;
      if (hasExplicitRoom) {
        if (/^XR-[A-F0-9]{8}$/.test(requestedText) && !isRocketArena && !isSfoth) roomCode = requestedText;
        else if (isSfoth && /^SF-[A-F0-9]{8}$/.test(requestedText)) roomCode = requestedText;
        else if (isSfoth && /^SF-PB-[1-9][0-9]*$/.test(requestedText)) roomCode = requestedText;
        else if (isRocketArena && /^RA-[A-F0-9]{8}$/.test(requestedText)) roomCode = requestedText;
        else if (isRocketArena && /^RA-PB-[1-9][0-9]*$/.test(requestedText)) roomCode = requestedText;
        else if (!isRocketArena && !isSfoth && /^PB-[1-9][0-9]*$/.test(requestedText)) roomCode = requestedText === "PB-1" ? null : requestedText;
        else {
          send(socket, { type: "error", code: "PRIVATE_SERVER_NOT_FOUND", message: "That server is not available." });
          socket.close(1008, "Invalid server code");
          return;
        }
      } else if (isRocketArena || isSfoth) {
        const activeArenaCodes = [...new Set([...connections.values()].map((candidate) => candidate.roomCode).filter((code): code is string => typeof code === "string" && code.startsWith(publicPrefix)))];
        const available = activeArenaCodes.find((code) => [...connections.values()].filter((candidate) => candidate.roomCode === code).length < MAX_PLAYERS);
        if (available) roomCode = available;
        else {
          const used = new Set(activeArenaCodes.map((code) => Number(code.slice(publicPrefix.length))).filter(Number.isFinite));
          let next = 1; while (used.has(next)) next += 1; roomCode = `${publicPrefix}${next}`;
        }
      } else {
        const activePublicCodes = [...new Set([...connections.values()].map((connection) => connection.roomCode).filter((code) => code === null || (typeof code === "string" && code.startsWith("PB-"))))];
        const available = activePublicCodes.find((code) => [...connections.values()].filter((connection) => connection.roomCode === code).length < MAX_PLAYERS);
        if (available !== undefined) roomCode = available;
        else if (activePublicCodes.length === 0) roomCode = null;
        else {
          const used = new Set(activePublicCodes.filter((code): code is string => typeof code === "string").map((code) => Number(code.slice(3))).filter(Number.isFinite));
          let next = 2; while (used.has(next)) next += 1; roomCode = `PB-${next}`;
        }
      }
      if (hasExplicitRoom && !isPersistentPrivateServerCode(roomCode)) {
        const targetExists = [...connections.values()].some((connection) => connection.roomCode === roomCode);
        if (!targetExists) {
          send(socket, { type: "error", code: "PUBLIC_SERVER_CLOSED", message: "That public server is no longer open. Refresh the server list." });
          socket.close(1008, "Public server closed");
          return;
        }
      }
      let isPrivateServerOwner = false;
      if (isPersistentPrivateServerCode(roomCode)) {
        const [privateServer] = await db
          .select({
            code: privateServersTable.code,
            ownerId: privateServersTable.ownerId,
          })
          .from(privateServersTable)
          .where(eq(privateServersTable.code, roomCode))
          .limit(1);
        if (!privateServer) {
          send(socket, { type: "error", code: "PRIVATE_SERVER_NOT_FOUND", message: "That private server is not available." });
          socket.close(1008, "Private server not found");
          return;
        }
        isPrivateServerOwner = !!user && user.id === privateServer.ownerId;
        if (!user) {
          send(socket, {
            type: "error",
            code: "PRIVATE_SERVER_SIGNIN_REQUIRED",
            message: "Sign in to join this private server.",
          });
          socket.close(1008, "Sign in required");
          return;
        }
        if (user.id !== privateServer.ownerId) {
          const [friendship] = await db
            .select({ id: friendRequestsTable.id })
            .from(friendRequestsTable)
            .where(
              and(
                eq(friendRequestsTable.status, "accepted"),
                or(
                  and(
                    eq(friendRequestsTable.requesterId, privateServer.ownerId),
                    eq(friendRequestsTable.recipientId, user.id),
                  ),
                  and(
                    eq(friendRequestsTable.requesterId, user.id),
                    eq(friendRequestsTable.recipientId, privateServer.ownerId),
                  ),
                ),
              ),
            )
            .limit(1);
          const [invite] = await db
            .select({ serverCode: privateServerInvitesTable.serverCode })
            .from(privateServerInvitesTable)
            .where(
              and(
                eq(privateServerInvitesTable.serverCode, roomCode),
                eq(privateServerInvitesTable.invitedUserId, user.id),
              ),
            )
            .limit(1);
          if (!friendship && !invite) {
            send(socket, {
              type: "error",
              code: "PRIVATE_SERVER_INVITE_REQUIRED",
              message: "Only the server owner's friends or invited players can join.",
            });
            socket.close(1008, "Invite required");
            return;
          }
        }
      }

      const playersInRoom = [...connections.values()].filter((connection) => connection.roomCode === roomCode).length;
      if (playersInRoom >= MAX_PLAYERS) {
        if (hasExplicitRoom) {
          send(socket, { type: "error", message: `This ${isRocketArena ? "Rocket Arena" : isSfoth ? "Sword Fight on the Heights IV" : "Crossroads"} server is full. Choose another public server.` });
          socket.close(1013, "Server full");
          return;
        }
        if (isRocketArena || isSfoth) {
          const activeArenaCodes = [...new Set([...connections.values()].map((candidate) => candidate.roomCode).filter((code): code is string => typeof code === "string" && code.startsWith(publicPrefix)))];
          const used = new Set(activeArenaCodes.map((code) => Number(code.slice(publicPrefix.length))).filter(Number.isFinite));
          let next = 1; while (used.has(next)) next += 1; roomCode = `${publicPrefix}${next}`;
        } else {
          const activePublicCodes = [...new Set([...connections.values()].map((connection) => connection.roomCode).filter((code) => code === null || (typeof code === "string" && code.startsWith("PB-"))))];
          const used = new Set(activePublicCodes.filter((code): code is string => typeof code === "string").map((code) => Number(code.slice(3))).filter(Number.isFinite));
          let next = 2; while (used.has(next)) next += 1; roomCode = `PB-${next}`;
        }
      }

      let authProfile: Awaited<ReturnType<typeof getAppearance>> | null = null;
      if (user) {
        try {
          authProfile = await getAppearance(user);
        } catch (error) {
          // A missing optional profile migration should not make the whole game room
          // fail to initialize. Defaults keep the player/bot room usable; the warning
          // explicitly points to the schema/migration issue so saved rewards can be fixed.
          logger.warn(
            { err: error, userId: user.id },
            "Could not load extended Crossroads profile; using defaults. Verify the Gubby database migration is applied.",
          );
        }
      }
      const randomSuffix = randomUUID().slice(0, 4).toUpperCase();
      const displayName =
        authProfile?.displayName ??
        `${guestNames[parseInt(randomSuffix, 16) % guestNames.length]}-${randomSuffix}`;
      const player: PublicPlayer = {
        id: randomUUID(),
        username: user?.username ?? null,
        displayName,
        guest: user === null,
        appearance: authProfile?.appearance ?? DEFAULT_APPEARANCE,
        gender: (authProfile?.appearance ?? DEFAULT_APPEARANCE).femaleBody ? "female" : "male",
        currency: authProfile?.currency ?? 0,
        badges: authProfile?.badges ?? [],
        nameColor: authProfile?.nameColor ?? "#FFFFFF",
        deathEffect: authProfile?.deathEffect ?? "bricks",
        deathSoundPath: authProfile?.deathSoundPath ?? null,
        catalogAppearance: authProfile?.catalogAppearance ?? { equipped: { emote: "emote-point", icon: "icon-player-avatar" }, accessoryColors: {}, ownedItems: [...DEFAULT_OWNED_CATALOG_ITEMS] },
        spawnProtectionEndsAt: Date.now() + 10_000,
        state: { ...makeInitialState(), tool: isRocketArena ? "RocketLauncher" : "ClassicSword" },
      };
      if (isRocketArena && user?.id) {
        try {
          const arenaAwards = await db.select({ badgeId: badgeAwardsTable.badgeId }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, user.id), eq(badgeAwardsTable.gameId, "rocket-arena")));
          player.badges = [...new Set(arenaAwards.map((award) => award.badgeId))];
        } catch (error) { logger.warn({ err: error, userId: user.id }, "Could not load Rocket Arena badges"); }
      } else if (isSfoth && user?.id) {
        try {
          const rows = await db.select({ badgeId: badgeAwardsTable.badgeId }).from(badgeAwardsTable).where(and(eq(badgeAwardsTable.userId, user.id), eq(badgeAwardsTable.gameId, "sfoth")));
          player.badges = [...new Set(rows.map((row: { badgeId: string }) => row.badgeId))];
        } catch (error) {
          logger.warn({ err: error, userId: user.id }, "Could not load SFOTH badges");
          player.badges = [];
        }
      } else if (isRocketArena || isSfoth) player.badges = [];

      const connection: Connection = {
        socket,
        player,
        authenticated: user !== null,
        isAlive: true,
        lastChatAt: 0,
        lastHitAt: 0,
        lastProjectileAt: 0,
        lastMultiLauncherBurstAt: 0,
        nextMultiLauncherAt: 0,
        multiLauncherBurstShots: 0,
        lastWorldDamageAt: 0,
        lastWallAt: 0,
        lastPaintAt: 0,
        lastExplosionAt: 0,
        roomCode,
        userId: user?.id ?? null,
        stolenKills: 0,
        lastRegenAt: Date.now(),
        lastDamageAt: Date.now(),
        lifeStartedAt: Date.now(),
        kosThisLife: 0,
        weaponKOs: {},
        koWeapons: [],
        reachedSkybound: false,
        adminAccess: user?.username === "1021343" ? "moderator" : isPrivateServerOwner ? "server-owner" : null,
        adminGrantedTool: null,
        adminSettings: { ...DEFAULT_ADMIN_SETTINGS },
      };
      connections.set(player.id, connection);
      if (isSfothRoom(roomCode)) sfothEntity(player.id, roomCode);
      if (!roomStartedAt.has(roomKey(roomCode))) roomStartedAt.set(roomKey(roomCode), Date.now());
      try {
        const activeGameId = isRocketArena ? "rocket-arena" : isSfoth ? "sfoth" : "crossroads";
        await db.insert(gameStatsTable).values({ gameId: activeGameId, totalVisits: 1, createdAt: isRocketArena || isSfoth ? new Date() : new Date("2006-06-15T00:00:00.000Z"), lastUpdatedAt: new Date() }).onConflictDoUpdate({ target: gameStatsTable.gameId, set: { totalVisits: sql`${gameStatsTable.totalVisits} + 1`, lastUpdatedAt: new Date() } });
        if (user?.id) {
          await db.insert(gameVisitorsTable).values({ id: randomUUID(), userId: user.id, gameId: activeGameId }).onConflictDoNothing();
        }
      } catch (error) { logger.warn({ err: error, gameId: isRocketArena ? "rocket-arena" : isSfoth ? "sfoth" : "crossroads" }, "Could not persist game visit stats"); }
      adjustBots(roomCode);
      const messages = recentChat.get(roomKey(roomCode)) ?? [];
      const worldDamage = (recentWorldDamage.get(roomKey(roomCode)) ?? []).filter(
        (damage) => Date.now() - damage.sentAt < 15_000,
      );
      const now = Date.now();
      const trowelWalls = (recentTrowelWalls.get(roomKey(roomCode)) ?? []).filter(
        (wall) => now - wall.sentAt < 24_000,
      );
      const paintSplats = (recentPaintSplats.get(roomKey(roomCode)) ?? []).filter(
        (splat) => now - splat.sentAt < 8_000,
      );
      const paintColors = [...(recentPaintColors.get(roomKey(roomCode))?.values() ?? [])];
      const projectiles = (recentProjectiles.get(roomKey(roomCode)) ?? []).filter(
        (projectile) => !consumedProjectileIds.has(projectile.id) && now - projectile.sentAt < projectile.duration * 1000,
      );
      send(socket, {
        type: "welcome",
        self: player,
        players: serializePlayers(roomCode, player.id),
        messages,
        killFeed: (recentKillFeed.get(roomKey(roomCode)) ?? []).slice(-8),
        adminAccess: connection.adminAccess,
        adminSettings: connection.adminSettings,
        worldDamage,
        trowelWalls,
        paintSplats,
        paintColors,
        projectiles,
        armorClaimedBy: armorClaimedByRoom.get(roomKey(roomCode)) ?? null,
        roomCode,
      });
      if (isSfothRoom(roomCode)) {
        send(socket, sfothStandsMessage(roomCode));
        send(socket, { type: "tool-grant", action: "reset" }); // a fresh life starts with the plain Sword only
      }
      broadcast(roomCode, { type: "player-joined", player }, socket);

      socket.on("pong", () => {
        connection.isAlive = true;
      });

      socket.on("message", async (raw) => {
        let decoded: unknown;
        try {
          decoded = JSON.parse(raw.toString());
        } catch {
          send(socket, { type: "error", message: "Invalid game message." });
          return;
        }
        const parsed = clientMessageSchema.safeParse(decoded);
        if (!parsed.success) {
          send(socket, { type: "error", message: "Invalid game message." });
          return;
        }

        if (parsed.data.type === "admin-command") {
          const command = parsed.data;
          const deny = (message: string) => send(socket, { type: "admin-result", ok: false, message, settings: connection.adminSettings });
          const success = (message: string) => send(socket, { type: "admin-result", ok: true, message, settings: connection.adminSettings });
          if (!connection.adminAccess) { deny("You don't have permission to use admin commands."); return; }
          const room = connection.roomCode;
          if (isPersistentPrivateServerCode(room)) privateRoomEarningsDisabled.add(roomKey(room));
          const roomConnections = [...connections.values()].filter((candidate) => candidate.roomCode === room);
          const roomBots = botMapForRoom(room);
          if (command.command === "noclip") {
            connection.adminSettings = { ...connection.adminSettings, noclip: command.enabled ?? !connection.adminSettings.noclip };
            success(`Noclip ${connection.adminSettings.noclip ? "enabled" : "disabled"}.`);
            return;
          }
          if (command.command === "walkspeed") {
            const value = Math.max(1, Math.min(80, Number.isFinite(command.value) ? command.value! : connection.adminSettings.walkSpeed));
            connection.adminSettings = { ...connection.adminSettings, walkSpeed: value };
            success(`Walkspeed set to ${value}.`);
            return;
          }
          if (command.command === "jumpheight") {
            const value = Math.max(0, Math.min(160, Number.isFinite(command.value) ? command.value! : connection.adminSettings.jumpHeight));
            connection.adminSettings = { ...connection.adminSettings, jumpHeight: value };
            success(`Jump height set to ${value}.`);
            return;
          }
          if (command.command === "toolcooldown") {
            const value = Math.max(0.01, Math.min(5, Number.isFinite(command.value) ? command.value! : connection.adminSettings.toolCooldownMultiplier));
            connection.adminSettings = { ...connection.adminSettings, toolCooldownMultiplier: value };
            success(`Tool cooldown multiplier set to ${value.toFixed(2)}×.`);
            return;
          }
          if (command.command === "freeze-bots") {
            botsFrozenRooms.add(roomKey(room)); success("Bots frozen in this room."); return;
          }
          if (command.command === "unfreeze-bots") {
            botsFrozenRooms.delete(roomKey(room)); success("Bots can move again."); return;
          }
          if (command.command === "remove-bots") {
            botsRemovedRooms.add(roomKey(room));
            for (const botId of roomBots.keys()) {
              clearBotRuntime(botId);
              broadcast(room, { type: "player-left", id: botId });
            }
            roomBots.clear();
            for (const [wallKey, walls] of recentTrowelWalls.entries()) {
              if (wallKey !== roomKey(room)) continue;
              for (const wall of walls) broadcast(room, { type: "trowel-wall-damaged", wallId: wall.id, brickIndices: Array.from({ length: 48 }, (_, index) => index), sentAt: Date.now() });
              recentTrowelWalls.set(wallKey, []);
            }
            for (const [id, projectile] of simulatedBotProjectiles) if (roomKey(projectile.roomCode) === roomKey(room)) simulatedBotProjectiles.delete(id);
            success("All bots removed from this room."); return;
          }
          if (command.command === "spawn-bot") {
            const total = roomConnections.length + roomBots.size;
            if (total >= MAX_PLAYERS) { deny("This room is full; remove a bot or free a player slot first."); return; }
            const allowedNames = new Set([...BOT_NAMES, "Zoink", "RuruChan"]);
            const wanted = command.botName && command.botName !== "Random" ? command.botName : undefined;
            if (wanted && !allowedNames.has(wanted)) { deny("Choose a bot from the available name list."); return; }
            botsRemovedRooms.delete(roomKey(room));
            const existingNames = new Set([...roomConnections.map((candidate) => candidate.player.displayName), ...[...roomBots.values()].map((bot) => bot.displayName)]);
            const bot = createBot(existingNames, wanted, command.botLevel ?? undefined, room);
            roomBots.set(bot.id, bot);
            botVerticalVelocity.set(bot.id, 0);
            botNextJumpAt.set(bot.id, Date.now() + 600);
            botLastDamagedAt.set(bot.id, 0);
            botLastRegenAt.set(bot.id, Date.now());
            botWanderTargets.set(bot.id, { x: bot.state.x, z: bot.state.z, nextThinkAt: Date.now() });
            broadcast(room, { type: "player-joined", player: bot });
            botSay(room, bot.id, "spawn");
            success(`Spawned ${bot.displayName} (${bot.botLevel ?? 1}★).`);
            return;
          }
          const target = command.targetId ? connections.get(command.targetId) : undefined;
          const targetBot = command.targetId ? roomBots.get(command.targetId) : undefined;
          if (["kick", "kill", "explode", "weapon-giver", "transparency", "set-health"].includes(command.command) && !target && !targetBot) { deny("Choose a player or bot in this room first."); return; }
          if (target && target.roomCode !== room) { deny("That player is not in your room."); return; }
          if (command.command === "weapon-giver") {
            if (!command.tool || !TOOLS.includes(command.tool)) { deny("Choose a supported tool first."); return; }
            if (target) {
              // Put the tool in the target's inventory (this was missing, so admin-given tools never reached the hotbar).
              sfothGrantTool(room, target.player.id, command.tool, true);
              target.adminGrantedTool = command.tool; target.player = { ...target.player, state: { ...target.player.state, tool: command.tool } }; broadcastPlayer(room, target.player);
              sfothOnEquip(room, target.player.id, command.tool);
            }
            else if (targetBot) {
              const updated = { ...targetBot, state: { ...targetBot.state, tool: command.tool } }; roomBots.set(updated.id, updated); broadcastPlayer(room, updated);
              { const botEntity = sfothEntity(updated.id, room); botEntity.tools.add(command.tool); botEntity.granted.add(command.tool); sfothOnEquip(room, updated.id, command.tool); }
            }
            success(`Gave ${command.tool} to ${(target?.player ?? targetBot!).displayName}.`); return;
          }
          if (command.command === "transparency") {
            const transparency = Math.max(0, Math.min(1, command.value ?? 0));
            if (target) { target.player = { ...target.player, transparency }; broadcastPlayer(room, target.player); }
            else if (targetBot) { const updated = { ...targetBot, transparency }; roomBots.set(updated.id, updated); broadcastPlayer(room, updated); }
            success(`Set ${(target?.player ?? targetBot!).displayName}'s transparency to ${Math.round(transparency * 100)}%.`); return;
          }
          if (command.command === "set-health") {
            const health = Math.max(0, Math.min(200, command.value ?? 100));
            if (target) setPlayerHealth(target, health, connection.player.id, "Admin", undefined, "had their health changed by an administrator");
            else if (targetBot) {
              if (health <= 0) damageBot(room, targetBot.id, targetBot.state.health, connection, undefined, "Admin");
              else { const updated = { ...targetBot, state: { ...targetBot.state, health: Math.min(targetBot.state.armor ? 200 : 100, health) } }; roomBots.set(updated.id, updated); broadcastPlayer(room, updated); }
            }
            success(`Set ${(target?.player ?? targetBot!).displayName}'s health.`); return;
          }
          if (target && target.userId && connection.adminAccess === "server-owner") {
            // A private-server owner cannot remove the owner account through their own panel.
            const isOwner = await db.select({ id: privateServersTable.ownerId }).from(privateServersTable).where(eq(privateServersTable.code, room ?? "")).limit(1);
            if (isOwner[0]?.id === target.userId && target.player.id !== connection.player.id) { deny("The private-server owner cannot be kicked by this panel."); return; }
          }
          if (command.command === "kick" && target) {
            send(target.socket, { type: "error", code: "ADMIN_KICKED", message: "You were removed from this server by an administrator." });
            target.socket.close(1008, "Removed by administrator");
            success(`Kicked ${target.player.displayName}.`);
            return;
          }
          if (command.command === "kill" || command.command === "explode") {
            const victim = target?.player ?? targetBot!;
            const isExplosion = command.command === "explode";
            if (target) {
              setPlayerHealth(target, 0, connection.player.id, isExplosion ? "Admin Explosion" : "Admin", undefined, isExplosion ? "was caught in an explosion" : "was killed by an administrator");
            } else if (targetBot) {
              damageBot(room, targetBot.id, targetBot.state.health, connection, undefined, isExplosion ? "Admin Explosion" : "Admin");
            }
            if (isExplosion) {
              const center = { x: victim.state.x, y: victim.state.y + 1, z: victim.state.z };
              broadcast(room, { type: "explosion-detonated", explosion: { ...center, radius: 5, damage: 100, kind: "rocket", projectileId: randomUUID(), id: randomUUID(), ownerId: connection.player.id, sentAt: Date.now(), effectStyle: "admin" } });
              storeAndBroadcastWorldDamage(room, center, 5);
            }
            success(`${isExplosion ? "Exploded" : "Killed"} ${victim.displayName}.`);
            return;
          }
          if (command.command === "heal") {
            const targetPlayer = target;
            const targetNPC = targetBot;
            if (!targetPlayer && !targetNPC) { deny("Choose a player or bot to heal."); return; }
            if (targetPlayer) {
              targetPlayer.player = { ...targetPlayer.player, state: { ...targetPlayer.player.state, health: targetPlayer.player.state.armor ? 200 : 100 } };
              targetPlayer.lastDamageAt = 0;
              broadcastPlayer(room, targetPlayer.player);
            } else if (targetNPC) {
              const healed = { ...targetNPC, state: { ...targetNPC.state, health: targetNPC.state.armor ? 200 : 100 } };
              roomBots.set(healed.id, healed); broadcastPlayer(room, healed);
            }
            success(`Healed ${(targetPlayer?.player ?? targetNPC!).displayName}.`); return;
          }
          if (command.command === "bring") {
            if (!target) { deny("Choose a real player to bring to you."); return; }
            target.player = { ...target.player, state: { ...target.player.state, x: connection.player.state.x + 2, y: connection.player.state.y, z: connection.player.state.z + 2, yaw: connection.player.state.yaw } };
            broadcastPlayer(room, target.player); success(`Brought ${target.player.displayName} to you.`); return;
          }
          if (command.command === "killall") {
            for (const candidate of roomConnections) if (candidate.player.id !== connection.player.id) setPlayerHealth(candidate, 0, connection.player.id, "Admin", undefined, "was defeated by an administrator");
            for (const bot of roomBots.values()) damageBot(room, bot.id, bot.state.health, connection, undefined, "Admin");
            success("Everyone else in this room has been defeated."); return;
          }
          deny("That admin command is not supported.");
          return;
        }

        if (parsed.data.type === "world-heal") {
          const s = connection.player.state;
          const nowMs = Date.now();
          const nearPad = SFOTH_HEAL_PADS.some(([px, py, pz]) => Math.abs(s.x - px) <= 9 && Math.abs(s.z - pz) <= 9 && Math.abs(s.y - py) <= 9);
          if (isSfothRoom(roomCode) && s.health > 0 && nearPad && nowMs >= (connection.sfothNextHealAt ?? 0)) {
            connection.sfothNextHealAt = nowMs + SFOTH_HEAL_COOLDOWN_MS;
            setPlayerHealth(connection, connection.player.state.armor ? 200 : 100);
          }
          return;
        }

        if (parsed.data.type === "sfoth-pickup") {
          if (isSfothRoom(roomCode)) sfothTakeStand(roomCode, connection.player.id, parsed.data.standId);
          return;
        }

        if (parsed.data.type === "sfoth-plates") {
          // Stepping on the trigger makes every death plate in the room fade at once (shared 15 s cooldown).
          const s = connection.player.state;
          const key = roomKey(roomCode);
          const nowMs = Date.now();
          if (isSfothRoom(roomCode) && s.health > 0 && Math.hypot(s.x - SFOTH_PLATE_TRIGGER.x, s.z - SFOTH_PLATE_TRIGGER.z) <= 9 && Math.abs(s.y - 2.5 - SFOTH_PLATE_TRIGGER.y) <= 8 && nowMs >= (sfothPlateTriggeredAt.get(key) ?? 0)) {
            sfothPlateTriggeredAt.set(key, nowMs + SFOTH_PLATE_TRIGGER.cooldownMs);
            broadcast(roomCode, { type: "sfoth-plates", tick: Math.floor(nowMs / 200) });
          }
          return;
        }

        if (parsed.data.type === "sfoth-use") {
          sfothUse(roomCode, connection.player.id, parsed.data.tool);
          return;
        }

        if (parsed.data.type === "equip") {
          const allowedTools: string[] = isSfothRoom(roomCode)
            ? [...sfothEntity(connection.player.id, roomCode).tools]
            : [...(isRocketArenaRoom(roomCode)
              ? ["ClassicTrowel", "RocketLauncher", "RocketBoots", "MultiLauncher", "ClassicTimebomb"]
              : ["ClassicSword", "Slingshot", "Superball", "ClassicTimebomb", "ClassicTrowel", "PaintballGun", "RocketLauncher"]), ...sfothEntity(connection.player.id, roomCode).granted];
          if (connection.player.state.health > 0 && allowedTools.includes(parsed.data.tool)) {
            connection.adminGrantedTool = null;
            connection.player = { ...connection.player, state: { ...connection.player.state, tool: parsed.data.tool } };
            broadcastPlayer(roomCode, connection.player);
            sfothOnEquip(roomCode, connection.player.id, parsed.data.tool);
          }
          return;
        }

        if (parsed.data.type === "state") {
          const previous = connection.player.state;
          {
            // Movement packets may only switch to tools this player actually owns (SFOTH tools anywhere, any tool in SFOTH).
            const owned = sfothEntity(connection.player.id, roomCode);
            const wanted = parsed.data.state.tool;
            const extra = SFOTH_EXTRA_TOOLS as readonly string[];
            if ((isSfothRoom(roomCode) || extra.includes(wanted) || extra.includes(owned.tool)) && owned.tool !== wanted && sfothAcceptTool(roomCode, connection.player.id, wanted, previous.tool) === wanted) sfothOnEquip(roomCode, connection.player.id, wanted);
          }
          // Position and animation are client-predicted, but life state, armor, KOs,
          // and deaths are never accepted from ordinary movement packets. Explicit
          // self-damage messages below cover client-detected map hazards and falls.
          const requestedEmote = parsed.data.state.emoteId;
          const ownedItems = connection.player.catalogAppearance?.ownedItems ?? [];
          const requestedEmoteIsOwned = typeof requestedEmote === "string"
            && ownedItems.includes(requestedEmote)
            && CATALOG_ITEM_BY_ID.get(requestedEmote)?.slot === "emote";
          const safeEmoteId = requestedEmote === null
            ? null
            : requestedEmoteIsOwned
              ? requestedEmote
              : previous.emoteId ?? null;
          connection.player = {
            ...connection.player,
            state: {
              ...parsed.data.state,
              tool: connection.adminGrantedTool ?? sfothAcceptTool(roomCode, connection.player.id, parsed.data.state.tool, previous.tool) as typeof previous.tool,
              emoteId: safeEmoteId,
              health: previous.health,
              armor: previous.armor,
              kos: previous.kos,
              deaths: previous.deaths,
            },
          };
          if (isSfothRoom(roomCode)) {
            // Touching the SafePlate grants a ForceField that lasts while you stay within 64 studs of it.
            const s = connection.player.state;
            const onPlate = Math.abs(s.x - SFOTH_SAFE_PLATE.x) <= SFOTH_SAFE_PLATE.half + 1 && Math.abs(s.z - SFOTH_SAFE_PLATE.z) <= SFOTH_SAFE_PLATE.half + 1 && s.y - 2.5 <= SFOTH_SAFE_PLATE.y + 3 && s.y - 2.5 >= SFOTH_SAFE_PLATE.y - 2;
            if (s.health > 0 && Math.abs(s.x - SFOTH_HEIGHTS_PLATE.x) <= SFOTH_HEIGHTS_PLATE.halfX + 3 && Math.abs(s.z - SFOTH_HEIGHTS_PLATE.z) <= SFOTH_HEIGHTS_PLATE.halfZ + 3 && Math.abs(s.y - 2.5 - SFOTH_HEIGHTS_PLATE.y) <= SFOTH_HEIGHTS_PLATE.halfY + 3) awardSfothBadge(connection, "heights-reached");
            if (s.health > 0 && onPlate) connection.sfothSafeShield = true;
            else if (s.health <= 0 || Math.hypot(s.x - SFOTH_SAFE_PLATE.x, s.y - SFOTH_SAFE_PLATE.y, s.z - SFOTH_SAFE_PLATE.z) > SFOTH_SAFE_PLATE.radius) connection.sfothSafeShield = false;
          }
          if (isCrossroadsRoom(roomCode) && !connection.reachedSkybound && parsed.data.state.y >= 55 && connection.player.state.health > 0) {
            connection.reachedSkybound = true;
            void awardRewards(connection, 0, ["skybound"]);
          }
          if (isRocketArenaRoom(roomCode) && parsed.data.state.tool === "RocketBoots" && parsed.data.state.y >= ROCKET_ARENA_SKY_Y) {
            void awardRocketArenaBadge(connection, "boots-airtime");
          }
          if (isRocketArenaRoom(roomCode) && connection.player.state.health > 0 && Date.now() - connection.lifeStartedAt >= 120_000) {
            void awardRocketArenaBadge(connection, "arena-survivor");
          }
          if (isCrossroadsRoom(roomCode) && connection.player.state.health > 0 && Date.now() - connection.lifeStartedAt >= 120_000) {
            void awardRewards(connection, 0, ["survivor"]);
          }
          broadcastPlayer(roomCode, connection.player);
          return;
        }

        if (parsed.data.type === "self-damage") {
          if (connection.player.state.health <= 0) return;
          if (parsed.data.reason === "fall") setPlayerHealth(connection, 0, undefined, undefined, undefined, "fell into the void");
          else if (parsed.data.reason === "lava") {
            // Rocket Arena lava: only believable close to the floor of the arena.
            if (isRocketArenaRoom(connection.roomCode) && isTouchingArenaLava(connection.player.state.x, connection.player.state.y - BOT_HALF_HEIGHT, connection.player.state.z, 2.5)) setPlayerHealth(connection, 0, undefined, undefined, undefined, "fell into the lava");
          }
          else setPlayerHealth(connection, connection.player.state.health - parsed.data.damage, undefined, undefined, undefined, "was hit by the spinning beam");
          return;
        }

        if (parsed.data.type === "explosion") {
          const now = Date.now();
          const requested = parsed.data.explosion;
          const expectedKind = requested.kind === "rocket" ? "rocket" : "timebomb";
          const projectile = findProjectile(connection, requested.projectileId, expectedKind);
          if (!projectile || consumedProjectileIds.has(projectile.id) || connection.player.state.health <= 0) return;
          if (now - connection.lastExplosionAt < (requested.kind === "rocket" ? 180 : 700)) return;
          const center: [number, number, number] = [requested.x, requested.y, requested.z];
          if (requested.kind === "rocket") {
            if (!projectileCanReach(projectile, center, now)) return;
          } else {
            const age = (now - projectile.sentAt) / 1000;
            const fromStart = Math.hypot(
              projectile.position[0] - requested.x,
              projectile.position[1] - requested.y,
              projectile.position[2] - requested.z,
            );
            // Timebombs bounce under client physics, so validate their exact launch,
            // fuse window, and bounded travel rather than a straight-line endpoint.
            if (age < 3.5 || age > projectile.duration + 1.5 || fromStart > 100) return;
          }
          consumedProjectileIds.add(projectile.id);
          connection.lastExplosionAt = now;
          applyExplosion(connection, {
            ...requested,
            radius: Math.min(requested.radius, requested.kind === "rocket" ? 5 : 14),
            damage: Math.min(
              requested.damage,
              requested.kind === "rocket" ? projectile.damage : 100,
            ),
          });
          return;
        }

        if (parsed.data.type === "reset") {
          const currentHealth = connection.player.state.health;
          if (currentHealth > 0) {
            if (isCrossroadsRoom(roomCode) && currentHealth <= 20) void awardRewards(connection, 0, ["pussy-out"]);
            setPlayerHealth(connection, 0);
          }
          return;
        }

        if (parsed.data.type === "respawn") {
          const wasAlive = connection.player.state.health > 0;
          const lowHealthReset = wasAlive && connection.player.state.health <= 20;
          const wasArmored = connection.player.state.armor;
          if (wasAlive) {
            connection.kosThisLife = 0;
            connection.player = {
              ...connection.player,
              state: { ...connection.player.state, health: 0, armor: false, deaths: connection.player.state.deaths + 1 },
            };
            if (isCrossroadsRoom(roomCode)) awardDeathBadge(connection);
          }
          if (isCrossroadsRoom(roomCode) && lowHealthReset) void awardRewards(connection, 0, ["pussy-out"]);
          if (wasArmored && armorClaimedByRoom.get(roomKey(roomCode)) === connection.player.id) {
            armorClaimedByRoom.delete(roomKey(roomCode));
            broadcast(roomCode, { type: "armor-claimed", playerId: null });
          }
          connection.player = {
            ...connection.player,
            state: {
              ...connection.player.state,
              ...parsed.data.position,
              health: 100,
              armor: false,
              moving: false,
              attacking: false,
            },
          };
          connection.lifeStartedAt = Date.now();
          connection.lastDamageAt = Date.now();
          connection.lastRegenAt = Date.now();
          connection.player = { ...connection.player, spawnProtectionEndsAt: Date.now() + 10_000 };
          lastDamagerByTarget.delete(connection.player.id);
          broadcastPlayer(roomCode, connection.player);
          return;
        }

        if (parsed.data.type === "claim-armor") {
          if (isRocketArenaRoom(roomCode)) return;
          const current = connection.player.state;
          const armorPoints: ReadonlyArray<readonly [number, number, number]> = isSfothRoom(roomCode) ? SFOTH_ARMOR_POINTS : [[192.5, 85.5, -185]];
          const nearArmor = armorPoints.some(([ax, ay, az]) => (current.x - ax) ** 2 + (current.y - ay) ** 2 + (current.z - az) ** 2 <= 9 * 9);
          if (
            current.health <= 0 ||
            !nearArmor ||
            armorClaimedByRoom.has(roomKey(roomCode))
          ) {
            return;
          }
          armorClaimedByRoom.set(roomKey(roomCode), connection.player.id);
          connection.player = {
            ...connection.player,
            state: { ...current, health: 200, armor: true },
          };
          broadcast(roomCode, {
            type: "armor-claimed",
            playerId: connection.player.id,
          });
          broadcast(roomCode, { type: "player-updated", player: connection.player });
          void awardRewards(connection, 5, isSfothRoom(roomCode) ? [] : ["battle-armor"]);
          if (isSfothRoom(roomCode)) awardSfothBadge(connection, "battle-ready");
          return;
        }

        if (parsed.data.type === "hit") {
          const target = connections.get(parsed.data.targetId);
          const bots = botMapForRoom(roomCode);
          const botTarget = bots.get(parsed.data.targetId);
          const targetPlayer = target?.player ?? botTarget;
          const now = Date.now();
          if (
            !targetPlayer ||
            (target && target.roomCode !== roomCode) ||
            targetPlayer.id === connection.player.id ||
            connection.player.state.health <= 0 ||
            targetPlayer.state.health <= 0 ||
            now - connection.lastHitAt < 90
          ) return;

          const tool = parsed.data.weapon ?? connection.player.state.tool;
          if (isSfothMelee(tool)) {
            // SFOTH melee: the server decides the damage and applies each weapon's special effect (in every game for admin-given tools).
            if (connection.player.state.tool !== tool || !sfothOwns(roomCode, connection.player.id, tool)) return;
            connection.lastHitAt = now;
            sfothResolveHit(roomCode, connection.player.id, targetPlayer.id, tool, parsed.data.lunge === true);
            return;
          }
          if (tool !== "ClassicSword") {
            const projectileKindByTool: Partial<Record<(typeof TOOLS)[number], MultiplayerProjectileEvent["kind"]>> = {
              Slingshot: "pellet", PaintballGun: "paintball", Superball: "superball",
            };
            const expectedKind = projectileKindByTool[tool];
            if (!expectedKind || !parsed.data.projectileId || !parsed.data.impactPosition) return;
            const projectile = findProjectile(connection, parsed.data.projectileId, expectedKind);
            if (!projectile || consumedProjectileIds.has(projectile.id)) return;
            const alreadyDamaged = damagedTargetsByProjectile.get(projectile.id) ?? new Set<string>();
            if (alreadyDamaged.has(targetPlayer.id)) return;
            if (!projectileCanReach(projectile, parsed.data.impactPosition, now)) return;
            const impactToTarget = Math.hypot(
              parsed.data.impactPosition[0] - targetPlayer.state.x,
              parsed.data.impactPosition[1] - (targetPlayer.state.y + 1.2),
              parsed.data.impactPosition[2] - targetPlayer.state.z,
            );
            if (impactToTarget > (tool === "PaintballGun" ? 4.8 : 6.5)) return;
            alreadyDamaged.add(targetPlayer.id);
            damagedTargetsByProjectile.set(projectile.id, alreadyDamaged);
          } else {
            if (connection.player.state.tool !== "ClassicSword" || tool !== connection.player.state.tool) return;
            const dx = connection.player.state.x - targetPlayer.state.x;
            const dy = connection.player.state.y - targetPlayer.state.y;
            const dz = connection.player.state.z - targetPlayer.state.z;
            if (dx * dx + dy * dy + dz * dz > 8 * 8) return;
          }

          const maximumDamage = MAX_TOOL_DAMAGE[tool];
          if (maximumDamage <= 0) return;
          connection.lastHitAt = now;
          const priorDamager = lastDamagerByTarget.get(targetPlayer.id);
          const damage = Math.min(parsed.data.damage, maximumDamage);
          lastDamagerByTarget.set(targetPlayer.id, connection.player.id);
          if (target) {
            setPlayerHealth(target, target.player.state.health - damage, connection.player.id, tool, priorDamager);
          } else {
            damageBot(roomCode, botTarget!.id, damage, connection, priorDamager, tool);
          }
          return;
        }

        if (parsed.data.type === "projectile") {
          const now = Date.now();
          const incoming = parsed.data.projectile;
          const multiLauncherShot = connection.player.state.tool === "MultiLauncher" && incoming.kind === "rocket";
          if (connection.player.state.health <= 0) return;
          if (multiLauncherShot) {
            if (now - connection.lastMultiLauncherBurstAt > 500) {
              if (now < connection.nextMultiLauncherAt) return;
              connection.lastMultiLauncherBurstAt = now;
              connection.multiLauncherBurstShots = 0;
              connection.nextMultiLauncherAt = now + MULTI_LAUNCHER_COOLDOWN_MS * Math.max(0.01, connection.adminSettings.toolCooldownMultiplier);
            }
            if (connection.multiLauncherBurstShots >= 5) return;
            connection.multiLauncherBurstShots += 1;
          } else if (now - connection.lastProjectileAt < 100) return;
          const projectileId = incoming.id ?? randomUUID();
          const requiredToolByKind: Record<MultiplayerProjectileEvent["kind"], (typeof TOOLS)[number]> = {
            rocket: "RocketLauncher",
            pellet: "Slingshot",
            paintball: "PaintballGun",
            superball: "Superball",
            timebomb: "ClassicTimebomb",
          };
          const settings: Record<MultiplayerProjectileEvent["kind"], { damage: number; duration: number; maxSpeed: number }> = {
            rocket: { damage: 100, duration: 10, maxSpeed: 110 },
            pellet: { damage: 8, duration: 2, maxSpeed: 160 },
            paintball: { damage: 9, duration: 8, maxSpeed: 110 },
            superball: { damage: 40, duration: 5, maxSpeed: 220 },
            timebomb: { damage: 0, duration: 6, maxSpeed: 20 },
          };
          const expectedTool = requiredToolByKind[incoming.kind];
          const launchDistance = Math.hypot(
            connection.player.state.x - incoming.position[0],
            connection.player.state.y - incoming.position[1],
            connection.player.state.z - incoming.position[2],
          );
          const speed = Math.hypot(...incoming.velocity);
          if (
            (connection.player.state.tool !== expectedTool && !multiLauncherShot) ||
            (isRocketArenaRoom(roomCode) && !["ClassicTrowel", "RocketLauncher", "RocketBoots", "MultiLauncher", "ClassicTimebomb"].includes(connection.player.state.tool) && connection.adminGrantedTool !== connection.player.state.tool) ||
            launchDistance > 16 ||
            speed > settings[incoming.kind].maxSpeed ||
            consumedProjectileIds.has(projectileId) ||
            (recentProjectiles.get(roomKey(roomCode)) ?? []).some((item) => item.id === projectileId)
          ) return;
          connection.lastProjectileAt = now;
          const projectile: MultiplayerProjectileEvent = {
            ...incoming,
            id: projectileId,
            damage: multiLauncherShot ? Math.min(MULTI_LAUNCHER_DAMAGE, incoming.damage) : settings[incoming.kind].damage,
            duration: multiLauncherShot ? 8 : settings[incoming.kind].duration,
            ownerId: connection.player.id,
            sentAt: now,
          };
          const key = roomKey(roomCode);
          const active = (recentProjectiles.get(key) ?? []).filter((item) => now - item.sentAt < item.duration * 1000);
          active.push(projectile);
          recentProjectiles.set(key, active.slice(-100));
          broadcast(roomCode, { type: "projectile-fired", projectile }, socket);
          return;
        }

        if (parsed.data.type === "trowel-wall") {
          const now = Date.now();
          const current = connection.player.state;
          const wallDx = current.x - parsed.data.wall.x;
          const wallDy = current.y - parsed.data.wall.y;
          const wallDz = current.z - parsed.data.wall.z;
          // One build every 4.5 seconds, within placement reach, while alive and equipped.
          if (
            current.health <= 0 ||
            current.tool !== "ClassicTrowel" ||
            now - connection.lastWallAt < 4_500 ||
            wallDx * wallDx + wallDy * wallDy + wallDz * wallDz > 12 * 12
          ) return;
          connection.lastWallAt = now;
          const key = roomKey(roomCode);
          const activeExisting = recentTrowelWalls.get(key) ?? [];
          const preferredId = parsed.data.wall.clientId;
          const wallId = preferredId && !activeExisting.some((item) => item.id === preferredId)
            ? preferredId
            : randomUUID();
          const wall = {
            ...parsed.data.wall,
            id: wallId,
            ownerId: connection.player.id,
            sentAt: now,
            destroyedBricks: [] as number[],
          };
          const active = (recentTrowelWalls.get(key) ?? []).filter(
            (item) => now - item.sentAt < 24_000,
          );
          active.push(wall);
          recentTrowelWalls.set(key, active.slice(-80));
          broadcast(roomCode, { type: "trowel-wall-built", wall }, socket);
          if (isRocketArenaRoom(roomCode)) void awardRocketArenaBadge(connection, "arena-builder");
          return;
        }

        if (parsed.data.type === "paint-splat") {
          const now = Date.now();
          const projectile = findProjectile(connection, parsed.data.splat.projectileId, "paintball");
          const splatPoint: [number, number, number] = [parsed.data.splat.x, parsed.data.splat.y, parsed.data.splat.z];
          if (connection.player.state.health <= 0 || !projectile || !projectileCanReach(projectile, splatPoint, now) || now - connection.lastPaintAt < 90) return;
          if (parsed.data.splat.targetId) {
            const target = connections.get(parsed.data.splat.targetId);
            const botTarget = botMapForRoom(roomCode).get(parsed.data.splat.targetId);
            if ((!target && !botTarget) || (target && target.roomCode !== roomCode) || parsed.data.splat.targetId === connection.player.id) return;
          }
          connection.lastPaintAt = now;
          const splat = {
            ...parsed.data.splat,
            id: randomUUID(),
            ownerId: connection.player.id,
            sentAt: now,
          };
          const key = roomKey(roomCode);
          const active = (recentPaintSplats.get(key) ?? []).filter(
            (item) => now - item.sentAt < 8_000,
          );
          active.push(splat);
          recentPaintSplats.set(key, active.slice(-100));
          if (splat.surfacePath) {
            const colors = recentPaintColors.get(key) ?? new Map<string, { surfacePath: string; color: number; sentAt: number }>();
            const paintColor = { surfacePath: splat.surfacePath, color: splat.color, sentAt: now };
            colors.set(splat.surfacePath, paintColor);
            while (colors.size > 1000) {
              const oldestPath = colors.keys().next().value as string | undefined;
              if (!oldestPath) break;
              colors.delete(oldestPath);
            }
            recentPaintColors.set(key, colors);
            broadcast(roomCode, { type: "paint-color-updated", paintColor });
          }
          broadcast(roomCode, { type: "paint-splat", splat });
          return;
        }

        if (parsed.data.type === "world-damage") {
          // Compatibility for older browser clients that report a blast through
          // world-damage rather than the newer `explosion` message. We only accept
          // it when it matches this player's own recent, unconsumed rocket/timebomb.
          const now = Date.now();
          const center: [number, number, number] = [
            parsed.data.damage.x,
            parsed.data.damage.y,
            parsed.data.damage.z,
          ];
          const candidates = (recentProjectiles.get(roomKey(roomCode)) ?? [])
            .filter((item) => item.ownerId === connection.player.id &&
              (item.kind === "rocket" || item.kind === "timebomb") &&
              !consumedProjectileIds.has(item.id) &&
              now - item.sentAt <= item.duration * 1000 + 1_500)
            .sort((a, b) => b.sentAt - a.sentAt);
          const projectile = candidates.find((item) => {
            const age = (now - item.sentAt) / 1000;
            if (item.kind === "rocket") return projectileCanReach(item, center, now);
            const distanceFromLaunch = Math.hypot(
              item.position[0] - center[0],
              item.position[1] - center[1],
              item.position[2] - center[2],
            );
            return age >= 3.5 && age <= item.duration + 1.5 && distanceFromLaunch <= 100;
          });
          if (!projectile || connection.player.state.health <= 0) return;
          consumedProjectileIds.add(projectile.id);
          connection.lastExplosionAt = now;
          applyExplosion(connection, {
            x: center[0],
            y: center[1],
            z: center[2],
            radius: Math.min(parsed.data.damage.radius, projectile.kind === "rocket" ? 5 : 14),
            damage: 100,
            kind: projectile.kind === "rocket" ? "rocket" : "timebomb",
            projectileId: projectile.id,
          });
          return;
        }

        if (!connection.authenticated) {
          send(socket, {
            type: "error",
            code: "CHAT_SIGNIN_REQUIRED",
            message: "Sign in to use chat.",
          });
          return;
        }
        const text = parsed.data.text.trim();
        const now = Date.now();
        if (!text || now - connection.lastChatAt < 900) return;
        connection.lastChatAt = now;
        const message: ChatMessage = {
          id: randomUUID(),
          authorId: connection.player.id,
          author: connection.player.displayName,
          authorColor: connection.player.nameColor ?? "#FFFFFF",
          text: text.slice(0, 240),
          sentAt: now,
        };
        const roomMessages = recentChat.get(roomKey(roomCode)) ?? [];
        roomMessages.push(message);
        if (roomMessages.length > MAX_CHAT_MESSAGES) roomMessages.shift();
        recentChat.set(roomKey(roomCode), roomMessages);
        for (const recipient of connections.values()) {
          if (recipient.roomCode === roomCode && recipient.authenticated) {
            send(recipient.socket, { type: "chat-message", message });
          }
        }
        const availableResponders = [...botMapForRoom(roomCode).values()].filter((bot) => bot.state.health > 0);
        if (availableResponders.length && Math.random() < 0.24) {
          const responder = availableResponders[Math.floor(Math.random() * availableResponders.length)]!;
          botSay(roomCode, responder.id, "response");
        }
      });

      socket.on("close", () => {
        connections.delete(player.id);
        sfothEntities.delete(player.id);
        lastDamagerByTarget.delete(player.id);
        broadcast(roomCode, { type: "player-left", id: player.id });
        adjustBots(roomCode);
        if (armorClaimedByRoom.get(roomKey(roomCode)) === player.id) {
          armorClaimedByRoom.delete(roomKey(roomCode));
          broadcast(roomCode, { type: "armor-claimed", playerId: null });
        }
        if (
          ![...connections.values()].some(
            (remaining) => remaining.roomCode === roomCode,
          )
        ) {
          recentChat.delete(roomKey(roomCode));
          recentWorldDamage.delete(roomKey(roomCode));
          recentTrowelWalls.delete(roomKey(roomCode));
          recentPaintSplats.delete(roomKey(roomCode));
          recentPaintColors.delete(roomKey(roomCode));
          recentProjectiles.delete(roomKey(roomCode));
          armorClaimedByRoom.delete(roomKey(roomCode));
          privateRoomEarningsDisabled.delete(roomKey(roomCode));
        }
      });
      socket.on("error", (error) => {
        logger.warn({ err: error, playerId: player.id }, "Multiplayer socket error");
      });
    })().catch((error: unknown) => {
      logger.error({ err: error }, "Could not initialize multiplayer connection");
      socket.close(1011, "Could not initialize multiplayer session");
    });
  });

  const heartbeat = setInterval(() => {
    for (const connection of connections.values()) {
      if (!connection.isAlive) {
        connection.socket.terminate();
        continue;
      }
      connection.isAlive = false;
      connection.socket.ping();
    }
  }, 30_000);
  heartbeat.unref();
  const projectileCleanupTicker = setInterval(() => {
    const now = Date.now();
    for (const [key, projectiles] of recentProjectiles.entries()) {
      const active = projectiles.filter((item) => now - item.sentAt < item.duration * 1000 + 2_000);
      const activeIds = new Set(active.map((item) => item.id));
      recentProjectiles.set(key, active.slice(-100));
      for (const id of [...damagedTargetsByProjectile.keys()]) {
        if (!activeIds.has(id)) damagedTargetsByProjectile.delete(id);
      }
    }
    if (consumedProjectileIds.size > 2000) consumedProjectileIds.clear();
  }, 15_000);
  projectileCleanupTicker.unref();
  logger.info("Crossroads bot simulation ready; rooms will initialize when a real player joins");
  const botTicker = setInterval(tickBots, 100);
  botTicker.unref();
  const botProjectileTicker = setInterval(tickBotProjectiles, 50);
  const sfothTicker = setInterval(tickSfoth, 100);
  botProjectileTicker.unref();
  const regenerationTicker = setInterval(tickHealthRegeneration, 1_000);
  regenerationTicker.unref();
  server.on("close", () => {
    if (activePrivateServerControls === privateServerControls) {
      activePrivateServerControls = null;
    }
    clearInterval(heartbeat);
    clearInterval(botTicker);
    clearInterval(botProjectileTicker);
    clearInterval(sfothTicker);
    clearInterval(projectileCleanupTicker);
    clearInterval(regenerationTicker);
    wss.close();
  });
}
