import * as THREE from 'three';
import type { SfothWeaponStand } from './features';
import { buildSfothPickup } from './models';
import { SFOTH_FREEZE_TINT, SFOTH_GHOST_GRAVITY_SCALE, SFOTH_ILLUMINA_REVEAL_RADIUS, SFOTH_POISON_TINT, SFOTH_TOOL_DEFS } from './tools';

/** Status effects the server attaches to a player (timestamps are server epoch ms; gh is Ghostwalker power 0-9). */
export interface SfothFx { inv?: number; sh?: number; fr?: number; po?: number; gh?: number }

export interface SfothCombatContext {
  scene: THREE.Scene;
  stands: readonly SfothWeaponStand[];
  playerPosition: THREE.Vector3;
  playerVelocity: THREE.Vector3;
  isAlive: () => boolean;
  /** The local player's currently equipped tool and status effects. */
  getSelf: () => { tool: string; fx?: SfothFx } | null;
  hasTool: (tool: string) => boolean;
  sendPickup: (standId: string) => void;
  sendUse: (tool: string) => void;
  notice: (text: string) => void;
}

export interface SfothCombat {
  update: (dt: number, elapsed: number) => void;
  /** Extra horizontal velocity (knockback / leap) the engine should add to the player's movement. */
  drive: { x: number; z: number };
  gravityScale: () => number;
  isFrozen: () => boolean;
  startLeap: (forwardX: number, forwardZ: number, elapsed: number) => void;
  /** The classic lunge: a short upward hop. */
  startHop: (elapsed: number) => void;
  use: (tool: string) => void;
  dispose: () => void;
}

export const sfothStandId = (tool: string) => `stand-${tool}`;

/** Browser events the multiplayer hook raises for SFOTH server messages. */
export type SfothEventDetail =
  | { kind: 'stands'; taken: string[] }
  | { kind: 'knockback'; vx: number; vy: number; vz: number; ms: number }
  | { kind: 'teleport'; x: number; y: number; z: number }
  | { kind: 'notice'; text: string };

export function createSfothCombat(ctx: SfothCombatContext): SfothCombat {
  const drive = { x: 0, z: 0 };
  const taken = new Set<string>();
  let knock: { vx: number; vz: number; until: number } | null = null;
  let leap: { startedAt: number; dx: number; dz: number } | null = null;
  let hop: { startedAt: number } | null = null;
  let nextPickupAt = 0;

  const root = new THREE.Group();
  root.name = 'SFOTH pickups';
  const pickups = ctx.stands.map((stand) => {
    const pickup = { ...buildSfothPickup(stand.tool), available: true };
    pickup.object.position.set(stand.position[0], stand.position[1] + 1.1, stand.position[2]);
    root.add(pickup.object);
    return { stand, id: sfothStandId(stand.tool), ...pickup };
  });
  ctx.scene.add(root);

  /** A taken stand stays visible as a faint hologram, so players can see what will respawn there. */
  const setPickupAvailable = (object: THREE.Object3D, available: boolean) => {
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const tagged = material as THREE.Material & { userData: { baseOpacity?: number; baseTransparent?: boolean } };
        tagged.userData ??= {};
        if (tagged.userData.baseOpacity === undefined) { tagged.userData.baseOpacity = tagged.opacity; tagged.userData.baseTransparent = tagged.transparent; }
        tagged.transparent = available ? !!tagged.userData.baseTransparent : true;
        tagged.opacity = available ? (tagged.userData.baseOpacity ?? 1) : (tagged.userData.baseOpacity ?? 1) * 0.2;
        tagged.depthWrite = available;
        tagged.needsUpdate = true;
      }
    });
  };

  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<SfothEventDetail>).detail;
    if (!detail) return;
    if (detail.kind === 'stands') { taken.clear(); detail.taken.forEach((id) => taken.add(id)); }
    else if (detail.kind === 'knockback') {
      knock = { vx: detail.vx, vz: detail.vz, until: performance.now() + detail.ms };
      ctx.playerVelocity.y = Math.max(ctx.playerVelocity.y, detail.vy);
    } else if (detail.kind === 'teleport') {
      ctx.playerPosition.set(detail.x, detail.y, detail.z);
      ctx.playerVelocity.set(0, 0, 0);
      ctx.notice('Touchstone: teleported to the SafePlate');
    } else if (detail.kind === 'notice') ctx.notice(detail.text);
  };
  window.addEventListener('larpblox:sfoth', onEvent);

  const update = (_dt: number, elapsed: number) => {
    const now = performance.now();
    for (const pickup of pickups) {
      const available = !taken.has(pickup.id);
      if (pickup.available !== available) { pickup.available = available; setPickupAvailable(pickup.object, available); }
      if (available) pickup.update(elapsed);
    }
    if (ctx.isAlive() && elapsed >= nextPickupAt) {
      for (const pickup of pickups) {
        if (taken.has(pickup.id) || ctx.hasTool(pickup.stand.tool)) continue;
        const dx = ctx.playerPosition.x - pickup.stand.position[0];
        const dz = ctx.playerPosition.z - pickup.stand.position[2];
        if (Math.hypot(dx, dz) <= 5 && Math.abs(ctx.playerPosition.y - pickup.stand.position[1]) <= 7) {
          ctx.sendPickup(pickup.id);
          nextPickupAt = elapsed + 0.6;
          break;
        }
      }
    }
    drive.x = 0; drive.z = 0;
    if (knock) {
      if (now < knock.until) { drive.x += knock.vx; drive.z += knock.vz; } else knock = null;
    }
    if (hop) {
      if (elapsed - hop.startedAt < 0.5) ctx.playerVelocity.y = Math.max(ctx.playerVelocity.y, 10);
      else hop = null;
    }
    if (leap) {
      // Illumina's lunge: a 0.25 s hop, then a 0.5 s flying leap forward.
      const t = elapsed - leap.startedAt;
      if (t < 0.25) ctx.playerVelocity.y = 80;
      else if (t < 0.75) { ctx.playerVelocity.y = 60; drive.x += leap.dx * 120; drive.z += leap.dz * 120; }
      else leap = null;
    }
  };

  return {
    update,
    drive,
    gravityScale: () => (ctx.getSelf()?.tool === 'Ghostwalker' ? SFOTH_GHOST_GRAVITY_SCALE : 1),
    isFrozen: () => { const fr = ctx.getSelf()?.fx?.fr; return typeof fr === 'number' && fr > Date.now(); },
    startLeap: (forwardX, forwardZ, elapsed) => { leap = { startedAt: elapsed, dx: forwardX, dz: forwardZ }; },
    startHop: (elapsed) => { hop = { startedAt: elapsed }; },
    use: (tool) => { if (SFOTH_TOOL_DEFS[tool]?.kind === 'utility') ctx.sendUse(tool); },
    dispose: () => {
      window.removeEventListener('larpblox:sfoth', onEvent);
      ctx.scene.remove(root);
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((material) => material.dispose());
      });
    },
  };
}

type Tagged = THREE.Material & { userData: { larpbloxBaseOpacity?: number; larpbloxBaseTransparent?: boolean; larpbloxBaseDepthWrite?: boolean; sfothBaseEmissive?: number } };

const SPARKLE_COUNT = 26;
function ensureSparkles(avatar: THREE.Group): THREE.Points {
  let sparkles = avatar.getObjectByName('SFOTH Sparkles') as THREE.Points | undefined;
  if (!sparkles) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKLE_COUNT * 3), 3));
    sparkles = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xfff3b0, size: 0.42, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    sparkles.name = 'SFOTH Sparkles';
    sparkles.frustumCulled = false;
    avatar.add(sparkles);
  }
  return sparkles;
}

/**
 * Applies SFOTH status effects to an avatar: ghost / cloak transparency (a fully transparent player is completely
 * hidden, name tag included), Illumina's sparkles on hidden players, ice and poison tint, and the frozen ice block.
 * Materials are re-applied every frame while an effect is active, because the engine resets them on every update.
 */
export function applySfothAvatarFx(
  avatar: THREE.Group,
  baseTransparency: number,
  fx: SfothFx | undefined,
  options: { local: boolean; revealed: boolean },
): void {
  const now = Date.now();
  let transparency = baseTransparency;
  let tint: number | null = null;
  const cloaked = !!fx?.inv && fx.inv > now;
  const frozen = !!fx?.fr && fx.fr > now;
  if (fx?.gh !== undefined) transparency = Math.max(transparency, 0.2 + 0.8 * (Math.min(9, fx.gh) / 9));
  if (cloaked) transparency = 1;
  const invisible = transparency >= 0.98;
  const sparkling = invisible && options.revealed;
  if (frozen) { tint = SFOTH_FREEZE_TINT; transparency = Math.max(0, Math.min(transparency, 0.35)); }
  else if (fx?.po && fx.po > now) tint = SFOTH_POISON_TINT;

  // Completely invisible players are hidden outright (so the name tag and the held tool vanish too).
  const hide = invisible && !sparkling && !frozen;
  if (hide) { avatar.visible = false; avatar.userData.sfothHidden = true; }
  else if (avatar.userData.sfothHidden) { avatar.visible = true; avatar.userData.sfothHidden = false; }

  const sparkles = avatar.getObjectByName('SFOTH Sparkles') as THREE.Points | undefined;
  if (sparkling) {
    const points = ensureSparkles(avatar);
    points.visible = true;
    const position = points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const t = performance.now() / 1000;
    for (let i = 0; i < SPARKLE_COUNT; i += 1) {
      position.setXYZ(i, Math.sin(t * 1.3 + i * 1.7) * 1.15, 0.3 + ((t * 0.45 + i * 0.043) % 1) * 5.4, Math.cos(t * 1.1 + i * 2.3) * 0.55);
    }
    position.needsUpdate = true;
  } else if (sparkles) sparkles.visible = false;

  const active = transparency !== baseTransparency || tint !== null;
  if (active || avatar.userData.sfothFxActive) {
    avatar.userData.sfothFxActive = active;
    avatar.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || mesh.name === 'ForceField Shell' || mesh.name === 'ForceField Lattice' || mesh.name === 'Frozen Block') return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const tagged = material as Tagged;
        tagged.userData ??= {};
        if (tagged.userData.larpbloxBaseOpacity === undefined) tagged.userData.larpbloxBaseOpacity = tagged.opacity;
        if (tagged.userData.larpbloxBaseTransparent === undefined) tagged.userData.larpbloxBaseTransparent = tagged.transparent;
        if (tagged.userData.larpbloxBaseDepthWrite === undefined) tagged.userData.larpbloxBaseDepthWrite = tagged.depthWrite;
        const nextTransparent = transparency > 0 || !!tagged.userData.larpbloxBaseTransparent;
        if (tagged.transparent !== nextTransparent) tagged.needsUpdate = true;
        tagged.opacity = (tagged.userData.larpbloxBaseOpacity ?? 1) * (1 - transparency);
        tagged.transparent = nextTransparent;
        tagged.depthWrite = transparency === 0 ? (tagged.userData.larpbloxBaseDepthWrite ?? true) : false;
        const emissive = (tagged as THREE.MeshLambertMaterial).emissive;
        if (emissive) {
          if (tagged.userData.sfothBaseEmissive === undefined) tagged.userData.sfothBaseEmissive = emissive.getHex();
          emissive.setHex(tint !== null ? tint : tagged.userData.sfothBaseEmissive ?? 0x000000);
          if (tint !== null) emissive.multiplyScalar(0.55);
        }
      }
    });
  }
  const block = avatar.getObjectByName('Frozen Block');
  if (frozen && !block) {
    const ice = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 6.2, 2.4),
      new THREE.MeshPhongMaterial({ color: 0xbdeeff, emissive: 0x2a6f90, transparent: true, opacity: 0.5, shininess: 120, depthWrite: false }),
    );
    ice.name = 'Frozen Block';
    ice.position.set(0, 3, 0);
    ice.renderOrder = 4;
    avatar.add(ice);
  } else if (!frozen && block) {
    avatar.remove(block);
    const mesh = block as THREE.Mesh;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
}

/** Is `position` within Illumina's reveal radius of any Illumina holder? */
export function isRevealedByIllumina(position: THREE.Vector3, holders: readonly THREE.Vector3[]): boolean {
  return holders.some((holder) => holder.distanceTo(position) <= SFOTH_ILLUMINA_REVEAL_RADIUS);
}
