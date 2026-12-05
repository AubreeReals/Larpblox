/**
 * Data shapes for the SFOTH (Sword Fight on the Heights IV) world features.
 * Produced by the place converter and stored under `features` in public/game/sfoth-place.json.
 */
export interface SfothGeo {
  position: [number, number, number];
  rotation: [number, number, number, number, number, number, number, number, number];
  size: [number, number, number];
}
export interface SfothGatePair { a: SfothGeo; b: SfothGeo }
export interface SfothElevator extends SfothGeo { levels: number[]; speed: number; wait: number }
export interface SfothVortex { from: SfothGeo; to: SfothGeo }
export interface SfothWeaponStand {
  tool: string;
  position: [number, number, number];
  handleColor: number;
  handleTransparency: number;
  meshScale: [number, number, number];
  sparkles: boolean;
}
export interface SfothFeatures {
  launchPads: SfothGeo[];
  gates: SfothGatePair[];
  elevator: SfothElevator | null;
  plates: Array<SfothGeo & { color: number; i: number }>;
  plateTrigger: SfothGeo | null;
  vortex: SfothVortex | null;
  healPads: SfothGeo[];
  wobbly: SfothGeo[];
  blades: Array<SfothGeo & { damage: number }>;
  skyPlates: Array<SfothGeo & { to: [number, number, number] }>;
  badgePlates: SfothGeo[];
  safePlate: SfothGeo | null;
  touchstoneLocus: SfothGeo | null;
  weaponStands: SfothWeaponStand[];
  armorStands: SfothGeo[];
}
