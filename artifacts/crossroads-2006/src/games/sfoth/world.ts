import * as THREE from 'three';
import type { CrossroadsPartData } from '@/game/types';
import type { SfothFeatures, SfothGeo } from './features';
import {
  SFOTH_FOG, SFOTH_LAUNCH_SPEED, SFOTH_LAUNCH_TIME, SFOTH_SAFE_RADIUS, SFOTH_SKY_BOTTOM, SFOTH_SKY_MID,
  SFOTH_SKY_TOP, SFOTH_VORTEX_CARRY_SECONDS, SFOTH_VORTEX_TARGET,
} from './rules';

/** The slice of the engine's RuntimePart that the SFOTH world needs. */
export interface SfothWorldPart {
  data: CrossroadsPartData;
  mesh: THREE.Mesh;
  halfX: number;
  halfY: number;
  halfZ: number;
}

/** Same shape as the engine's ladder zones, so Truss pillars can be climbed like ladders. */
export interface SfothLadderZone {
  normalX: number; normalZ: number; centerX: number; centerZ: number; centerAlong: number;
  minAlong: number; maxAlong: number; minY: number; maxY: number;
}

export interface SfothWorldContext<P extends SfothWorldPart = SfothWorldPart> {
  scene: THREE.Scene;
  camera: THREE.Camera;
  features: SfothFeatures;
  parts: readonly P[];
  indexPart: (part: P) => void;
  unindexPart: (part: P) => void;
  playerPosition: THREE.Vector3;
  playerVelocity: THREE.Vector3;
  halfHeight: number;
  radius: number;
  isAlive: () => boolean;
  ladderZones: SfothLadderZone[];
  setGrounded: (grounded: boolean) => void;
  selfDamage: (amount: number) => void;
  requestHeal: () => void;
  /** Asks the server to fire the death-plate trigger for everyone in the room. */
  requestPlates: () => void;
  notice: (text: string) => void;
}

export interface SfothWorld {
  update: (dt: number, elapsed: number) => void;
  isInSafeZone: () => boolean;
  dispose: () => void;
}

// Plate/pad colours from the original place (Roblox BrickColor ids 26, 37 and 21).
const COLOR_BLACK = 0x1b2a35;
const COLOR_PAD_ON = 0x4b974b;
const COLOR_PAD_OFF = 0xc4281c;
const PLATE_TICK_MS = 200;
const PLATE_CYCLE_TICKS = 125;
const BLADE_SPEED = 1.1;
const BLADE_HIT_COOLDOWN = 1;
const HEAL_PAD_COOLDOWN = 30;
const PLATE_TRIGGER_COOLDOWN = 15;
const GATE_COOLDOWN = 1.5;

type Rot = CrossroadsPartData['rotation'];

function ownMaterial(mesh: THREE.Mesh): THREE.MeshLambertMaterial {
  const material = (mesh.material as THREE.MeshLambertMaterial).clone();
  mesh.material = material;
  return material;
}

function hash2(a: number, b: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function rotationFromMatrix(matrix: THREE.Matrix4): Rot {
  const e = matrix.elements;
  return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
}

function matrixFromRotation(rotation: readonly number[]): THREE.Matrix4 {
  const r = rotation;
  return new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
}

function makeSkyDome(): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(900, 24, 16);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const top = new THREE.Color(SFOTH_SKY_TOP);
  const mid = new THREE.Color(SFOTH_SKY_MID);
  const bottom = new THREE.Color(SFOTH_SKY_BOTTOM);
  const scratch = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    const t = THREE.MathUtils.clamp(position.getY(i) / 900, -1, 1);
    // Orange overhead fading to yellow at and below the horizon.
    if (t >= 0.35) scratch.copy(mid).lerp(top, (t - 0.35) / 0.65);
    else if (t >= 0) scratch.copy(bottom).lerp(mid, t / 0.35);
    else scratch.copy(bottom);
    colors[i * 3] = scratch.r;
    colors[i * 3 + 1] = scratch.g;
    colors[i * 3 + 2] = scratch.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const dome = new THREE.Mesh(geometry, material);
  dome.name = 'SFOTH sky';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

export function createSfothWorld<P extends SfothWorldPart>(ctx: SfothWorldContext<P>): SfothWorld {
  const { features, playerPosition: pos, playerVelocity: vel, halfHeight, radius } = ctx;

  ctx.scene.fog = new THREE.Fog(SFOTH_FOG, 520, 1250);
  const sky = makeSkyDome();
  ctx.scene.add(sky);

  /** True when the player's box overlaps the (possibly rotated) part, grown by `margin`. */
  const touching = (geo: SfothGeo, margin = 0.3): boolean => {
    const r = geo.rotation;
    const dx = pos.x - geo.position[0];
    const dy = pos.y - geo.position[1];
    const dz = pos.z - geo.position[2];
    const lx = r[0] * dx + r[3] * dy + r[6] * dz;
    const ly = r[1] * dx + r[4] * dy + r[7] * dz;
    const lz = r[2] * dx + r[5] * dy + r[8] * dz;
    const ex = Math.abs(r[0]) * radius + Math.abs(r[3]) * halfHeight + Math.abs(r[6]) * radius;
    const ey = Math.abs(r[1]) * radius + Math.abs(r[4]) * halfHeight + Math.abs(r[7]) * radius;
    const ez = Math.abs(r[2]) * radius + Math.abs(r[5]) * halfHeight + Math.abs(r[8]) * radius;
    return Math.abs(lx) < geo.size[0] / 2 + ex + margin
      && Math.abs(ly) < geo.size[1] / 2 + ey + margin
      && Math.abs(lz) < geo.size[2] / 2 + ez + margin;
  };

  const partsByTag = (prefix: string) => ctx.parts.filter((part) => part.data.tag?.startsWith(prefix));

  // ---- Truss pillars are climbable (one ladder plane per face) ----
  for (const part of ctx.parts) {
    if (!part.data.truss) continue;
    const [cx, cy, cz] = part.data.position;
    const [sx, sy, sz] = part.data.size;
    const faces: Array<[number, number, number, number, number, number]> = [
      // normalX, normalZ, centerX, centerZ, minAlong, maxAlong  (along = player . (-normalZ, normalX))
      [1, 0, cx + sx / 2, cz, cz - sz / 2, cz + sz / 2],
      [-1, 0, cx - sx / 2, cz, -cz - sz / 2, -cz + sz / 2],
      [0, 1, cx, cz + sz / 2, -cx - sx / 2, -cx + sx / 2],
      [0, -1, cx, cz - sz / 2, cx - sx / 2, cx + sx / 2],
    ];
    for (const [normalX, normalZ, centerX, centerZ, minAlong, maxAlong] of faces) {
      const tangentX = -normalZ; const tangentZ = normalX;
      ctx.ladderZones.push({ normalX, normalZ, centerX, centerZ, centerAlong: centerX * tangentX + centerZ * tangentZ, minAlong, maxAlong, minY: cy - sy / 2, maxY: cy + sy / 2 });
    }
  }

  // ---- Elevator (deterministic from the wall clock so every player sees the same position) ----
  const elevatorPart = ctx.parts.find((part) => part.data.tag === 'elevator');
  const elevator = features.elevator;
  const stops = elevator ? [...elevator.levels, ...elevator.levels.slice(1, -1).reverse()] : [];
  const hops = stops.map((from, i) => {
    const to = stops[(i + 1) % stops.length];
    const travel = Math.abs(to - from) / (elevator?.speed ?? 20);
    return { from, to, travel, total: travel + (elevator?.wait ?? 2) };
  });
  const cycleSeconds = hops.reduce((sum, hop) => sum + hop.total, 0);
  const elevatorHeightAt = (seconds: number): number => {
    if (hops.length === 0 || cycleSeconds <= 0) return elevatorPart?.data.position[1] ?? 0;
    let t = seconds % cycleSeconds;
    for (const hop of hops) {
      if (t < hop.travel) return hop.from + (hop.to - hop.from) * (hop.travel === 0 ? 1 : t / hop.travel);
      if (t < hop.total) return hop.to;
      t -= hop.total;
    }
    return hops[0].from;
  };
  let elevatorY = elevatorPart ? elevatorHeightAt(Date.now() / 1000) : 0;
  if (elevatorPart) {
    elevatorPart.data.position[1] = elevatorY;
    elevatorPart.mesh.position.y = elevatorY;
  }

  // ---- Blades ----
  const blades = partsByTag('blade:').map((part, i) => {
    const base = matrixFromRotation(part.data.rotation);
    ctx.unindexPart(part);
    // Each bar spins like a windmill about the Z axis through its centre (the hubs sit at its two ends along Z),
    // so it sweeps the X/Y plane. Index it with the widest reach that sweep can cover.
    const reach = Math.hypot(part.data.size[0], part.data.size[1]) / 2 + radius;
    part.halfX = reach;
    part.halfY = reach;
    part.halfZ = part.data.size[2] / 2 + radius;
    ctx.indexPart(part);
    return { part, base, damage: features.blades[i]?.damage ?? 20, nextHitAt: 0 };
  });
  const spinMatrix = new THREE.Matrix4();
  const spinBase = new THREE.Matrix4();

  // ---- Conveyor belts: the long ramps carry you along at 80 studs/s (alternating lanes go up and down) ----
  const conveyors = ctx.parts.filter((part) => part.data.conveyor);

  // ---- Wobbly platforms: spring-mounted, they sink and bob while someone stands on them ----
  const wobblies = partsByTag('wobbly:').map((part) => ({ part, baseY: part.data.position[1], offset: 0, velocity: 0 }));

  // ---- Phantom (death) plates ----
  const plates = partsByTag('plate:').map((part) => {
    const material = ownMaterial(part.mesh);
    return { part, material, baseColor: part.data.color, lastState: -1 };
  });
  const triggerPart = ctx.parts.find((part) => part.data.tag === 'plateTrigger');
  const triggerMaterial = triggerPart ? ownMaterial(triggerPart.mesh) : null;
  let triggerTick: number | null = null;
  let triggerReadyAt = 0;
  let pendingTriggerTick: number | null = null;
  const onPlates = (event: Event) => {
    const detail = (event as CustomEvent<{ kind?: string; tick?: number }>).detail;
    if (detail?.kind === 'plates' && typeof detail.tick === 'number') pendingTriggerTick = detail.tick;
  };
  window.addEventListener('larpblox:sfoth', onPlates);
  const plateStateAt = (index: number, tick: number): number => {
    if (triggerTick !== null) {
      const since = tick - triggerTick;
      if (since >= 0 && since <= 47) return 3 + since;
    }
    const cycle = Math.floor(tick / PLATE_CYCLE_TICKS);
    const phase = tick - cycle * PLATE_CYCLE_TICKS;
    const start = hash2(index, cycle) % 75;
    const state = phase - start;
    return state >= 1 && state <= 50 ? (state === 50 ? 0 : state) : 0;
  };
  const applyPlateState = (plate: (typeof plates)[number], state: number) => {
    if (plate.lastState === state) return;
    plate.lastState = state;
    const transparency = state >= 25 ? 1 : state >= 20 ? 0.8 : state >= 15 ? 0.6 : state >= 10 ? 0.4 : state >= 5 ? 0.2 : 0;
    plate.material.color.setHex(state === 4 ? COLOR_BLACK : plate.baseColor);
    plate.material.transparent = transparency > 0;
    plate.material.opacity = 1 - transparency;
    plate.material.depthWrite = transparency === 0;
    plate.part.mesh.visible = transparency < 1;
    plate.part.data.transparency = transparency;
    plate.part.data.canCollide = state < 25;
  };

  // ---- Heal pads ----
  const healParts = ctx.parts.filter((part) => features.healPads.some((pad) => pad.position[0] === part.data.position[0] && pad.position[1] === part.data.position[1] && pad.position[2] === part.data.position[2]));
  const healPads = features.healPads.map((geo) => {
    const part = healParts.find((candidate) => candidate.data.position[0] === geo.position[0] && candidate.data.position[1] === geo.position[1] && candidate.data.position[2] === geo.position[2]);
    const material = part ? ownMaterial(part.mesh) : null;
    material?.color.setHex(COLOR_PAD_ON);
    return { geo, material, offUntil: 0 };
  });

  // ---- Simple trigger state ----
  let launchUntil = 0;
  let gateReadyAt = 0;
  let vortex: { startedAt: number; from: THREE.Vector3 } | null = null;
  const vortexTarget = new THREE.Vector3(...SFOTH_VORTEX_TARGET);

  const teleport = (x: number, y: number, z: number) => {
    pos.set(x, y, z);
    vel.set(0, 0, 0);
    ctx.setGrounded(false);
  };

  const update = (dt: number, elapsed: number) => {
    const alive = ctx.isAlive();
    const clockSeconds = Date.now() / 1000;
    sky.position.copy(ctx.camera.position);

    // Elevator: move the platform and carry anyone standing on it.
    if (elevatorPart) {
      const nextY = elevatorHeightAt(clockSeconds);
      const dy = nextY - elevatorY;
      const [sx, sy, sz] = elevatorPart.data.size;
      const top = elevatorY + sy / 2;
      const feet = pos.y - halfHeight;
      const onPlatform = alive && vel.y <= 0.5
        && Math.abs(pos.x - elevatorPart.data.position[0]) < sx / 2 + radius - 0.3
        && Math.abs(pos.z - elevatorPart.data.position[2]) < sz / 2 + radius - 0.3
        && feet > top - 0.6 && feet < top + 0.9;
      elevatorY = nextY;
      elevatorPart.data.position[1] = nextY;
      elevatorPart.mesh.position.y = nextY;
      if (onPlatform) pos.y += dy;
    }

    // Conveyor belts: slide the player along the belt's surface (the belt's velocity is in world space).
    if (alive) {
      for (const belt of conveyors) {
        const d = belt.data;
        const [cx, cy, cz] = d.position; const [sx, sy, sz] = d.size; const r = d.rotation;
        const fx = pos.x - cx; const fy = pos.y - halfHeight - cy; const fz = pos.z - cz;
        const lx = r[0] * fx + r[3] * fy + r[6] * fz;
        const ly = r[1] * fx + r[4] * fy + r[7] * fz;
        const lz = r[2] * fx + r[5] * fy + r[8] * fz;
        if (Math.abs(lx) > sx / 2 + radius - 0.2 || Math.abs(lz) > sz / 2 + radius - 0.2) continue;
        if (ly < sy / 2 - 1.0 || ly > sy / 2 + 1.4 || vel.y > 6) continue;
        const [bx, , bz] = d.conveyor as [number, number, number];
        const nextX = pos.x + bx * dt; const nextZ = pos.z + bz * dt;
        // Height of the belt's top surface under the new position (plane through the top centre).
        const upX = r[1]; const upY = r[4]; const upZ = r[7];
        if (upY < 0.3) continue;
        const topX = cx + upX * sy / 2; const topY = cy + upY * sy / 2; const topZ = cz + upZ * sy / 2;
        const surface = topY - (upX * (nextX - topX) + upZ * (nextZ - topZ)) / upY;
        pos.set(nextX, surface + halfHeight + 0.03, nextZ);
        vel.y = Math.min(vel.y, 0);
        ctx.setGrounded(true);
        break;
      }
    }

    // Wobbly platforms.
    for (const wobbly of wobblies) {
      const [wx, , wz] = wobbly.part.data.position;
      const [sx, sy, sz] = wobbly.part.data.size;
      const top = wobbly.baseY + wobbly.offset + sy / 2;
      const feet = pos.y - halfHeight;
      const standing = alive && vel.y <= 1
        && Math.abs(pos.x - wx) < sx / 2 + radius - 0.3 && Math.abs(pos.z - wz) < sz / 2 + radius - 0.3
        && feet > top - 0.9 && feet < top + 1.2;
      const before = wobbly.offset;
      const step = Math.min(0.05, Math.max(0.001, dt));
      wobbly.velocity += (-50 * wobbly.offset - 4 * wobbly.velocity + (standing ? -60 : 0)) * step;
      wobbly.offset += wobbly.velocity * step;
      wobbly.part.data.position[1] = wobbly.baseY + wobbly.offset;
      wobbly.part.mesh.position.y = wobbly.baseY + wobbly.offset;
      if (standing) pos.y += wobbly.offset - before;
    }

    // Spinning blades.
    for (const blade of blades) {
      spinMatrix.makeRotationZ(clockSeconds * BLADE_SPEED).multiply(spinBase.copy(blade.base));
      blade.part.data.rotation = rotationFromMatrix(spinMatrix);
      blade.part.mesh.rotation.setFromRotationMatrix(spinMatrix);
      if (alive && elapsed >= blade.nextHitAt) {
        const geo: SfothGeo = { position: blade.part.data.position, rotation: blade.part.data.rotation, size: blade.part.data.size };
        if (touching(geo, 0.4)) {
          blade.nextHitAt = elapsed + BLADE_HIT_COOLDOWN;
          ctx.selfDamage(blade.damage);
          ctx.notice('A spinning blade hit you');
        }
      }
    }

    // Phantom plates (shared clock so everyone sees the same plates fade).
    const tick = Math.floor(Date.now() / PLATE_TICK_MS);
    for (let i = 0; i < plates.length; i += 1) applyPlateState(plates[i], plateStateAt(i, tick));
    if (pendingTriggerTick !== null) {
      // The server fired the trigger for the whole room.
      triggerTick = pendingTriggerTick;
      pendingTriggerTick = null;
      triggerReadyAt = elapsed + PLATE_TRIGGER_COOLDOWN;
      triggerMaterial?.color.setHex(COLOR_BLACK);
      ctx.notice('The floor begins to vanish...');
    }
    if (triggerPart && triggerMaterial && elapsed >= triggerReadyAt) {
      if (triggerMaterial.color.getHex() !== COLOR_PAD_OFF) triggerMaterial.color.setHex(COLOR_PAD_OFF);
      if (alive && touching({ position: triggerPart.data.position, rotation: triggerPart.data.rotation, size: triggerPart.data.size })) {
        triggerReadyAt = elapsed + 1; // the server applies the real 15 s cooldown
        ctx.requestPlates();
      }
    }

    if (!alive) { vortex = null; return; }

    // Vortex carry (overrides normal movement).
    if (vortex) {
      const t = elapsed - vortex.startedAt;
      if (t >= SFOTH_VORTEX_CARRY_SECONDS) {
        vortex = null;
      } else {
        const k = THREE.MathUtils.smoothstep(t / 1.2, 0, 1);
        pos.lerpVectors(vortex.from, vortexTarget, k);
        vel.set(0, 0, 0);
        ctx.setGrounded(false);
        return;
      }
    } else if (features.vortex && touching(features.vortex.from)) {
      const exit = features.vortex.to.position;
      teleport(exit[0] - 5, exit[1], exit[2]);
      vortex = { startedAt: elapsed, from: pos.clone() };
      return;
    }

    // Launch pads: BodyVelocity of 200 for 0.2 s.
    if (elapsed < launchUntil) {
      vel.y = SFOTH_LAUNCH_SPEED;
      ctx.setGrounded(false);
    } else {
      for (const pad of features.launchPads) {
        if (touching(pad)) {
          launchUntil = elapsed + SFOTH_LAUNCH_TIME;
          vel.y = SFOTH_LAUNCH_SPEED;
          ctx.setGrounded(false);
          break;
        }
      }
    }

    // Teleport gates.
    if (elapsed >= gateReadyAt) {
      for (const pair of features.gates) {
        const ends: Array<[SfothGeo, SfothGeo]> = [[pair.a, pair.b], [pair.b, pair.a]];
        const hit = ends.find(([enter]) => touching(enter));
        if (hit) {
          const exit = hit[1];
          const r = exit.rotation;
          teleport(exit.position[0] - r[2] * 5, exit.position[1], exit.position[2] - r[8] * 5);
          gateReadyAt = elapsed + GATE_COOLDOWN;
          break;
        }
      }
    }

    // Sky teleporter plate.
    for (const plate of features.skyPlates) {
      if (touching(plate)) {
        teleport(plate.to[0], plate.to[1] + 7, plate.to[2]);
        break;
      }
    }

    // Heal pads (the server validates and applies the heal).
    for (const pad of healPads) {
      if (elapsed >= pad.offUntil) {
        if (pad.material && pad.material.color.getHex() !== COLOR_PAD_ON) pad.material.color.setHex(COLOR_PAD_ON);
        if (touching(pad.geo)) {
          pad.offUntil = elapsed + HEAL_PAD_COOLDOWN;
          pad.material?.color.setHex(COLOR_PAD_OFF);
          ctx.requestHeal();
          ctx.notice('Healed!');
        }
      }
    }
  };

  const isInSafeZone = (): boolean => {
    const plate = features.safePlate;
    return !!plate && pos.distanceTo(new THREE.Vector3(...plate.position)) <= SFOTH_SAFE_RADIUS;
  };

  const dispose = () => {
    window.removeEventListener('larpblox:sfoth', onPlates);
    ctx.scene.remove(sky);
    sky.geometry.dispose();
    (sky.material as THREE.Material).dispose();
  };

  return { update, isInSafeZone, dispose };
}
