// Display names and per-game rules for tools. Tool *ids* match the server's TOOLS list.
export type LarpbloxGameId = 'crossroads' | 'rocket-arena' | 'sfoth';

export const TOOL_LABELS: Record<string, string> = {
  ClassicSword: 'Sword',
  Slingshot: 'Slingshot',
  Superball: 'Superball',
  ClassicTimebomb: 'Time Bomb',
  ClassicTrowel: 'Trowel',
  PaintballGun: 'Paintball Gun',
  RocketLauncher: 'Rocket Launcher',
  RocketBoots: 'Rocket Boots',
  MultiLauncher: 'Multi-Launcher',
  Ghostwalker: 'Ghostwalker',
  Venomshank: 'Venomshank',
  Windforce: 'Windforce',
  Firebrand: 'Firebrand',
  Illumina: 'Illumina',
  Darkheart: 'Darkheart',
  IceDagger: 'Ice Dagger',
  ShadowSphere: 'ShadowSphere',
  ShieldSphere: 'ShieldSphere',
  MedKit: 'MedKit',
  Touchstone: 'Touchstone',
};

/** Tools the admin panel's Weapon Giver offers in each game. */
export const ADMIN_TOOLS: Record<LarpbloxGameId, readonly string[]> = {
  crossroads: ['ClassicSword', 'Slingshot', 'Superball', 'ClassicTimebomb', 'ClassicTrowel', 'PaintballGun', 'RocketLauncher'],
  'rocket-arena': ['ClassicTrowel', 'RocketLauncher', 'RocketBoots', 'MultiLauncher', 'ClassicTimebomb'],
  sfoth: ['ClassicSword', 'Ghostwalker', 'Venomshank', 'Windforce', 'Firebrand', 'Illumina', 'Darkheart', 'IceDagger', 'ShadowSphere', 'ShieldSphere', 'MedKit', 'Touchstone'],
};

export const toolLabel = (tool: string): string => TOOL_LABELS[tool] ?? tool;

/** Starting loadout for each game, in hotbar order. */
export const DEFAULT_LOADOUTS: Record<LarpbloxGameId, readonly string[]> = {
  crossroads: ['ClassicSword', 'Slingshot', 'Superball', 'ClassicTimebomb', 'ClassicTrowel', 'PaintballGun', 'RocketLauncher'],
  'rocket-arena': ['ClassicTrowel', 'RocketLauncher', 'RocketBoots', 'MultiLauncher', 'ClassicTimebomb'],
  // SFOTH players spawn with the plain sword only; every other weapon is found around the map.
  sfoth: ['ClassicSword'],
};

export const GAME_DISPLAY_NAMES: Record<LarpbloxGameId, string> = {
  crossroads: 'Crossroads',
  'rocket-arena': 'Rocket Arena',
  sfoth: 'Sword Fight on the Heights IV',
};
