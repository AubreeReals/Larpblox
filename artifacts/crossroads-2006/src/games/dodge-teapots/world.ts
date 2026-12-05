import * as THREE from 'three';
import type { CrossroadsPartData } from '@/game/types';
import type { DodgeTeapotsSourceMap } from './place';
import { toDodgeTeapotsPart } from './place';
import { DODGE_TEAPOTS_LEVEL_DECAY_SECONDS, DODGE_TEAPOTS_LEVEL_GAIN, DODGE_TEAPOTS_LEVEL_START, DODGE_TEAPOTS_ROUND_SECONDS, TEAPOT_VARIANTS, type TeapotVariant } from './rules';

export interface TeapotRuntimePart {
  data: CrossroadsPartData;
  mesh: THREE.Mesh;
  halfX: number;
  halfY: number;
  halfZ: number;
  removed: boolean;
}

export interface DodgeTeapotsHudState {
  level: number;
  wins: number;
  mapName: string;
  roundSecondsRemaining: number;
}

interface TeapotHazard {
  mesh: THREE.Group;
  variant: TeapotVariant;
  velocity: number;
  position: THREE.Vector3;
  age: number;
  bounces: number;
}

export interface DodgeTeapotsWorldContext {
  scene: THREE.Scene;
  maps: readonly DodgeTeapotsSourceMap[];
  mapIndex: number;
  roundStartedAt: number;
  baseParts: readonly TeapotRuntimePart[];
  mapParts: readonly TeapotRuntimePart[];
  addPart: (data: CrossroadsPartData) => TeapotRuntimePart;
  removePart: (part: TeapotRuntimePart) => void;
  playerPosition: THREE.Vector3;
  playerVelocity: THREE.Vector3;
  halfHeight: number;
  isAlive: () => boolean;
  getHealth: () => number;
  setHealth: (health: number) => void;
  respawnAt: (position: THREE.Vector3) => void;
  reportWin: (mapIndex: number, level: number) => void;
  notice: (text: string) => void;
  updateHud: (state: DodgeTeapotsHudState) => void;
}

export interface DodgeTeapotsWorld {
  update: (dt: number) => void;
  dispose: () => void;
}

const WIN_POSITION = new THREE.Vector3(-127.19145, 6.4, -24.37564);
const WIN_EXTENTS = new THREE.Vector3(4.2, 5.6, 4.2);
const POT_SPAWN_HEIGHT = 68;
const PLAYER_HIT_RADIUS = 3.15;
const VARIANTS: TeapotVariant[] = ['normal', 'ghost', 'metal', 'neon', 'bouncy', 'giant'];
const POT_COLORS = new Map<TeapotVariant, THREE.MeshStandardMaterial>();

function makeTeapot(variant: TeapotVariant): THREE.Group {
  const properties = TEAPOT_VARIANTS[variant];
  const group = new THREE.Group();
  const bodyMaterial = POT_COLORS.get(variant) ?? new THREE.MeshStandardMaterial({
    color: properties.color,
    roughness: variant === 'metal' ? 0.24 : 0.52,
    metalness: variant === 'metal' ? 0.78 : 0.04,
    emissive: properties.neon ? properties.color : 0x000000,
    emissiveIntensity: properties.neon ? 0.7 : 0,
    transparent: properties.ghost,
    opacity: properties.ghost ? 0.54 : 1,
  });
  POT_COLORS.set(variant, bodyMaterial);
  const trim = new THREE.MeshStandardMaterial({
    color: variant === 'metal' ? 0xe1e6eb : 0xf1d98d,
    roughness: 0.35,
    metalness: variant === 'metal' ? 0.7 : 0.12,
    transparent: properties.ghost,
    opacity: properties.ghost ? 0.56 : 1,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), bodyMaterial);
  body.scale.set(0.72, 0.62, 0.72);
  body.position.y = 0.05;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.12, 12), trim);
  lid.position.y = 0.61;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), trim);
  knob.position.y = 0.72;
  const spout = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.58, 8), bodyMaterial);
  spout.position.set(0.8, 0.15, 0);
  spout.rotation.z = -Math.PI / 2.4;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.08, 8, 14, Math.PI), trim);
  handle.position.set(-0.68, 0.14, 0);
  handle.rotation.z = Math.PI / 2;
  for (const mesh of [body, lid, knob, spout, handle]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.scale.setScalar(properties.scale);
  group.userData.variant = variant;
  return group;
}

function touchingPart(x: number, z: number, part: CrossroadsPartData): boolean {
  return Math.abs(x - part.position[0]) <= part.size[0] / 2 + 0.25
    && Math.abs(z - part.position[2]) <= part.size[2] / 2 + 0.25;
}

function floorAt(x: number, z: number, parts: readonly TeapotRuntimePart[]): number | null {
  let highest: number | null = null;
  for (const part of parts) {
    if (!part.data.canCollide || part.data.transparency > 0.95 || !touchingPart(x, z, part.data)) continue;
    const top = part.data.position[1] + part.data.size[1] / 2;
    if (highest === null || top > highest) highest = top;
  }
  return highest;
}

function hudState(level: number, wins: number, mapName: string, remaining: number): DodgeTeapotsHudState {
  return {
    level,
    wins,
    mapName,
    roundSecondsRemaining: Math.max(0, remaining),
  };
}

export function createDodgeTeapotsWorld(ctx: DodgeTeapotsWorldContext): DodgeTeapotsWorld {
  const hazards: TeapotHazard[] = [];
  const spawnPoint = ctx.baseParts.find((part) => part.data.className === 'SpawnLocation')?.data.position
    ?? [117.8, 2.8, -20.9];
  const spawnPosition = new THREE.Vector3(spawnPoint[0], spawnPoint[1] + ctx.halfHeight + 0.65, spawnPoint[2]);
  const initialMapParts = [...ctx.mapParts];
  const mapParts: TeapotRuntimePart[] = [...initialMapParts];
  let activeMapIndex = ctx.mapIndex;
  let level = DODGE_TEAPOTS_LEVEL_START;
  let wins = 0;
  let roundNumber = Math.floor(Math.max(0, Date.now() - ctx.roundStartedAt) / (DODGE_TEAPOTS_ROUND_SECONDS * 1000));
  let roundEndAt = ctx.roundStartedAt + (roundNumber + 1) * DODGE_TEAPOTS_ROUND_SECONDS * 1000;
  let lastWinAt = 0;
  let lastHudSecond = -1;
  let nextSpawnAt = 1.5;
  let lastLevelActivityAt = 0;
  let wonThisRound = false;
  let disposed = false;

  const currentMapName = () => ctx.maps[activeMapIndex]?.name ?? 'Classic';
  const currentMapSource = () => ctx.maps[activeMapIndex];
  const updateHud = (now: number) => {
    const remaining = Math.ceil((roundEndAt - now) / 1000);
    const wholeSecond = Math.floor(now / 1000);
    if (wholeSecond === lastHudSecond) return;
    lastHudSecond = wholeSecond;
    ctx.updateHud(hudState(level, wins, currentMapName(), remaining));
  };

  const removeHazard = (hazard: TeapotHazard) => {
    const index = hazards.indexOf(hazard);
    if (index >= 0) hazards.splice(index, 1);
    ctx.scene.remove(hazard.mesh);
  };

  const setMap = (index: number) => {
    const nextIndex = ((index % ctx.maps.length) + ctx.maps.length) % ctx.maps.length;
    if (nextIndex === activeMapIndex) return;
    for (const part of mapParts) ctx.removePart(part);
    mapParts.length = 0;
    activeMapIndex = nextIndex;
    const map = ctx.maps[activeMapIndex];
    if (!map) return;
    for (const part of map.parts) mapParts.push(ctx.addPart(toDodgeTeapotsPart(part)));
    for (const hazard of [...hazards]) removeHazard(hazard);
    level = DODGE_TEAPOTS_LEVEL_START;
    wonThisRound = false;
    lastLevelActivityAt = 0;
    ctx.respawnAt(spawnPosition);
    ctx.notice(`Next arena: ${map.name}`);
  };

  const spawnHazard = (now: number) => {
    const source = currentMapSource();
    if (!source || mapParts.length === 0) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
    for (const part of mapParts) {
      const data = part.data;
      if (data.name === 'SpawnZone' || data.className === 'SpawnLocation' || !data.canCollide) continue;
      minX = Math.min(minX, data.position[0] - data.size[0] / 2);
      maxX = Math.max(maxX, data.position[0] + data.size[0] / 2);
      minZ = Math.min(minZ, data.position[2] - data.size[2] / 2);
      maxZ = Math.max(maxZ, data.position[2] + data.size[2] / 2);
      maxY = Math.max(maxY, data.position[1] + data.size[1] / 2);
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minZ)) return;
    const variant = VARIANTS[Math.floor(Math.random() * VARIANTS.length)]!;
    const properties = TEAPOT_VARIANTS[variant];
    const mesh = makeTeapot(variant);
    const x = minX + Math.random() * Math.max(4, maxX - minX);
    const z = minZ + Math.random() * Math.max(4, maxZ - minZ);
    const y = Math.max(maxY, 24) + POT_SPAWN_HEIGHT;
    mesh.position.set(x, y, z);
    ctx.scene.add(mesh);
    hazards.push({
      mesh,
      variant,
      velocity: 8 + Math.random() * 3,
      position: new THREE.Vector3(x, y, z),
      age: 0,
      bounces: properties.bounce > 0 ? 1 : 0,
    });
    const interval = Math.max(0.8, 5.7 - Math.min(38, level - 3) * 0.12);
    nextSpawnAt = now + interval * (0.72 + Math.random() * 0.56);
  };

  const tryWin = (now: number) => {
    if (!ctx.isAlive() || now - lastWinAt < 1.2) return;
    const p = ctx.playerPosition;
    if (Math.abs(p.x - WIN_POSITION.x) > WIN_EXTENTS.x
      || Math.abs(p.z - WIN_POSITION.z) > WIN_EXTENTS.z
      || Math.abs(p.y - WIN_POSITION.y) > WIN_EXTENTS.y) return;
    lastWinAt = now;
    lastLevelActivityAt = now;
    level += DODGE_TEAPOTS_LEVEL_GAIN;
    wins += 1;
    wonThisRound = true;
    ctx.reportWin(activeMapIndex, level);
    ctx.notice(`${currentMapName()} cleared! Level ${level}`);
    ctx.respawnAt(spawnPosition);
  };

  ctx.updateHud(hudState(level, wins, currentMapName(), Math.ceil((roundEndAt - Date.now()) / 1000)));
  ctx.notice(`Arena: ${currentMapName()} · Level ${level}`);

  return {
    update(dt) {
      if (disposed) return;
      const now = Date.now();
      const elapsed = Math.max(0, (now - ctx.roundStartedAt) / 1000);
      const nextRound = Math.floor(elapsed / DODGE_TEAPOTS_ROUND_SECONDS);
      if (nextRound !== roundNumber) {
        roundNumber = nextRound;
        roundEndAt = ctx.roundStartedAt + (roundNumber + 1) * DODGE_TEAPOTS_ROUND_SECONDS * 1000;
        setMap(roundNumber % ctx.maps.length);
        wins = 0;
        wonThisRound = false;
        ctx.notice('New round started · Level 3');
      }
      const roundMap = roundNumber % ctx.maps.length;
      if (roundMap !== activeMapIndex) setMap(roundMap);

      if (ctx.isAlive()) {
        tryWin(now);
        if (!wonThisRound && lastLevelActivityAt > 0 && now - lastLevelActivityAt >= DODGE_TEAPOTS_LEVEL_DECAY_SECONDS * 1000) {
          level = Math.max(DODGE_TEAPOTS_LEVEL_START, level - 1);
          lastLevelActivityAt = now;
          ctx.notice(`Teapot level lowered to ${level}`);
        }
        if (elapsed >= nextSpawnAt) spawnHazard(elapsed);
      }

      for (const hazard of [...hazards]) {
        hazard.age += dt;
        const properties = TEAPOT_VARIANTS[hazard.variant];
        hazard.velocity += 28 * properties.gravity * dt;
        hazard.position.y -= hazard.velocity * dt;
        hazard.mesh.position.copy(hazard.position);
        hazard.mesh.rotation.x += dt * (hazard.variant === 'bouncy' ? 2.8 : 0.75);
        hazard.mesh.rotation.y += dt * 1.8;

        if (ctx.isAlive() && !properties.ghost) {
          const dx = hazard.position.x - ctx.playerPosition.x;
          const dy = hazard.position.y - (ctx.playerPosition.y - ctx.halfHeight * 0.35);
          const dz = hazard.position.z - ctx.playerPosition.z;
          const hitRadius = PLAYER_HIT_RADIUS * properties.scale;
          if (dx * dx + dy * dy + dz * dz < hitRadius * hitRadius) {
            const previousHealth = ctx.getHealth();
            ctx.setHealth(Math.max(0, previousHealth - properties.damage));
            if (properties.neon && ctx.isAlive()) ctx.setHealth(Math.max(0, ctx.getHealth() - 10));
            if (previousHealth > 30 && ctx.getHealth() <= 30) ctx.notice('Close call!');
            if (properties.bounce > 0 && hazard.bounces > 0) {
              hazard.bounces -= 1;
              hazard.velocity *= -properties.bounce;
              hazard.position.y = ctx.playerPosition.y + ctx.halfHeight + 1;
            } else {
              removeHazard(hazard);
              ctx.notice(`${hazard.variant[0]!.toUpperCase()}${hazard.variant.slice(1)} teapot hit`);
              continue;
            }
          }
        }

        const floor = floorAt(hazard.position.x, hazard.position.z, mapParts);
        if (floor !== null && hazard.position.y <= floor + 0.8) {
          if (properties.bounce > 0 && hazard.bounces > 0) {
            hazard.bounces -= 1;
            hazard.velocity = -Math.abs(hazard.velocity) * properties.bounce;
            hazard.position.y = floor + 1;
          } else {
            removeHazard(hazard);
          }
        } else if (hazard.position.y < -20 || hazard.age > 24) {
          removeHazard(hazard);
        }
      }
      updateHud(now);
    },
    dispose() {
      disposed = true;
      for (const hazard of [...hazards]) removeHazard(hazard);
      for (const part of mapParts) {
        if (!initialMapParts.includes(part)) ctx.removePart(part);
      }
      mapParts.length = 0;
      for (const material of POT_COLORS.values()) material.dispose();
      POT_COLORS.clear();
    },
  };
}
