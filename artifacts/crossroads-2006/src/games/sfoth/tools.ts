/**
 * Display + behaviour data for every Sword Fight on the Heights IV tool.
 * Numbers mirror api-server/src/lib/sfothData.ts (the server decides the actual damage).
 */
export type SfothToolKind = 'melee' | 'utility';

export interface SfothToolDef {
  id: string;
  name: string;
  kind: SfothToolKind;
  /** Melee only: how close (studs) an opponent must be to be hit. */
  reach: number;
  /** Melee only: a second click within this many seconds of the first becomes a lunge. */
  windowSeconds: number;
  slash: number;
  lunge: number;
  blurb: string;
}

export const SFOTH_EXTRA_TOOL_IDS = [
  'Ghostwalker', 'Venomshank', 'Windforce', 'Firebrand', 'Illumina', 'Darkheart', 'IceDagger',
  'ShadowSphere', 'ShieldSphere', 'MedKit', 'Touchstone',
] as const;

export const SFOTH_TOOL_DEFS: Record<string, SfothToolDef> = {
  ClassicSword: { id: 'ClassicSword', name: 'Sword', kind: 'melee', reach: 5.5, windowSeconds: 0.2, slash: 10, lunge: 20, blurb: 'The plain old sword everybody spawns with.' },
  Ghostwalker: { id: 'Ghostwalker', name: 'Ghostwalker', kind: 'melee', reach: 5.5, windowSeconds: 0.2, slash: 15, lunge: 30, blurb: 'Gets stronger and more see-through with every knockout, and makes you float.' },
  Venomshank: { id: 'Venomshank', name: 'Venomshank', kind: 'melee', reach: 7.5, windowSeconds: 2, slash: 10, lunge: 20, blurb: 'A long poisoned blade. Its venom keeps hurting after the hit.' },
  Windforce: { id: 'Windforce', name: 'Windforce', kind: 'melee', reach: 6.5, windowSeconds: 0.2, slash: 18, lunge: 36, blurb: 'Blows opponents away on every hit.' },
  Firebrand: { id: 'Firebrand', name: 'Firebrand', kind: 'melee', reach: 7.5, windowSeconds: 4, slash: 12, lunge: 25, blurb: 'A blazing sword. Its heat makes you immune to the Ice Dagger.' },
  Illumina: { id: 'Illumina', name: 'Illumina', kind: 'melee', reach: 5.5, windowSeconds: 0.2, slash: 20, lunge: 40, blurb: 'Reveals invisible players nearby, and its lunge is a flying leap.' },
  Darkheart: { id: 'Darkheart', name: 'Darkheart', kind: 'melee', reach: 5.5, windowSeconds: 0.2, slash: 16, lunge: 32, blurb: 'Heals you as you hurt others and shatters whoever it finishes.' },
  IceDagger: { id: 'IceDagger', name: 'Ice Dagger', kind: 'melee', reach: 4, windowSeconds: 0.2, slash: 10, lunge: 15, blurb: 'After 3 seconds equipped, one hit freezes a target solid. Then they shatter.' },
  ShadowSphere: { id: 'ShadowSphere', name: 'ShadowSphere', kind: 'utility', reach: 0, windowSeconds: 0, slash: 0, lunge: 0, blurb: 'Click to turn invisible for 6 seconds.' },
  ShieldSphere: { id: 'ShieldSphere', name: 'ShieldSphere', kind: 'utility', reach: 0, windowSeconds: 0, slash: 0, lunge: 0, blurb: 'Click for an 8 second ForceField.' },
  MedKit: { id: 'MedKit', name: 'MedKit', kind: 'utility', reach: 0, windowSeconds: 0, slash: 0, lunge: 0, blurb: 'Click to heal to full. One use.' },
  Touchstone: { id: 'Touchstone', name: 'Touchstone', kind: 'utility', reach: 0, windowSeconds: 0, slash: 0, lunge: 0, blurb: 'Click to teleport to the SafePlate.' },
};

export const isSfothMeleeTool = (tool: string): boolean => SFOTH_TOOL_DEFS[tool]?.kind === 'melee';
export const SFOTH_ILLUMINA_REVEAL_RADIUS = 32;
/** Ghostwalker cancels 70% of gravity (original BodyForce). */
export const SFOTH_GHOST_GRAVITY_SCALE = 0.3;
export const SFOTH_FREEZE_TINT = 0x9fe3ff;
export const SFOTH_POISON_TINT = 0x6fd36f;
