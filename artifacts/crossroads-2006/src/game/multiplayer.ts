import type { PlayerAppearance } from "@workspace/api-client-react";

export type GameTool =
  | "ClassicSword"
  | "Slingshot"
  | "Superball"
  | "ClassicTimebomb"
  | "ClassicTrowel"
  | "PaintballGun"
  | "RocketLauncher"
  | "RocketBoots"
  | "MultiLauncher"
  | "Ghostwalker"
  | "Venomshank"
  | "Windforce"
  | "Firebrand"
  | "Illumina"
  | "Darkheart"
  | "IceDagger"
  | "ShadowSphere"
  | "ShieldSphere"
  | "MedKit"
  | "Touchstone";

export interface MultiplayerPlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  tool: GameTool;
  health: number;
  kos: number;
  deaths: number;
  armor: boolean;
  moving: boolean;
  attacking: boolean;
  swordLunging?: boolean;
  /** True while the player's selected catalog emote is playing. */
  emoting?: boolean;
  /** ID of the owned catalog emote currently being performed. */
  emoteId?: string | null;
}

export type ClientMultiplayerPlayerState = Omit<
  MultiplayerPlayerState,
  "kos" | "deaths"
>;

export interface CatalogAppearance {
  equipped: Partial<Record<"head" | "face" | "shirt" | "tshirt" | "pants" | "death" | "pack" | "icon", string | null>> & Partial<Record<"hat" | "hair" | "front" | "back" | "waist" | "shoulder" | "emote", string | string[] | null>>;
  accessoryColors: Record<string, string>;
  /** Server-synchronized inventory used by the in-game emote wheel. */
  ownedItems?: string[];
}

export type AdminAccess = "moderator" | "server-owner" | null;
export interface AdminSettings {
  noclip: boolean;
  walkSpeed: number;
  jumpHeight: number;
  toolCooldownMultiplier: number;
}
export interface MultiplayerKillFeedEntry {
  id: string;
  text: string;
  sentAt: number;
}

export interface MultiplayerPlayer {
  id: string;
  username: string | null;
  displayName: string;
  guest: boolean;
  appearance: PlayerAppearance;
  state: MultiplayerPlayerState;
  /** Populated only for server-simulated NPC participants. */
  isBot?: boolean;
  /** Bot difficulty tier from 1 (casual) through 6 (near-perfect). */
  botLevel?: number;
  gender?: "male" | "female";
  currency?: number;
  badges?: string[];
  nameColor?: string;
  deathEffect?: string;
  deathSoundPath?: string | null;
  /** Admin-set character opacity: 0 is opaque, 1 is invisible. */
  transparency?: number;
  spawnProtectionEndsAt?: number;
  /** SFOTH status effects (server epoch ms; gh is Ghostwalker power 0-9). */
  fx?: { inv?: number; sh?: number; fr?: number; po?: number; gh?: number };
  catalogAppearance?: CatalogAppearance;
}

export interface MultiplayerChatMessage {
  id: string;
  authorId: string;
  author: string;
  text: string;
  authorColor?: string;
  sentAt: number;
}

export interface MultiplayerProjectile {
  id: string;
  ownerId: string;
  kind: "rocket" | "pellet" | "paintball" | "superball" | "timebomb";
  position: [number, number, number];
  velocity: [number, number, number];
  damage: number;
  duration: number;
  color?: number;
  sentAt: number;
}

export interface MultiplayerWorldDamage {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  sentAt: number;
}

export interface MultiplayerTrowelWall {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
  sentAt: number;
  destroyedBricks: number[];
}

export interface MultiplayerTrowelWallDamage {
  wallId: string;
  brickIndices: number[];
  sentAt: number;
}

export interface MultiplayerExplosion {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  damage: number;
  kind: "rocket" | "timebomb";
  projectileId: string;
  sentAt: number;
  effectStyle?: "admin" | "normal";
}

export type MultiplayerStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting";
