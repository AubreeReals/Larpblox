import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  getGetPublicPlayerProfileQueryKey,
  getListFriendRequestsQueryKey,
  useSendFriendRequest,
  type PlayerAppearance,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { CATALOG_ITEMS } from '@workspace/catalog/items';
import { CatalogAvatarPreview } from '@/components/CatalogAvatarPreview';
import LegacyHud, {
  type LegacyChatMessage,
  type ScoreboardPlayer,
} from '@/components/LegacyHud';
import LegacyMenu from '@/components/LegacyMenu';
import LoadingScreen from '@/components/LoadingScreen';
import { useToolInventory } from './inventory';
import { applyRetroPackPose, buildCatalogAccessories, makeEmoticonFaceTexture, makePyramidHeadGeometry } from './catalogModels';
import { clearRagdoll, stepRagdoll } from './ragdoll';
import { isTouchingRocketArenaLava } from '@/games/rocket-arena/rules';
import { createSfothWorld, type SfothWorld } from '@/games/sfoth/world';
import { TOOL_LABELS } from './toolMeta';
import type { SfothFeatures } from '@/games/sfoth/features';
import { applySfothAvatarFx, createSfothCombat, isRevealedByIllumina, type SfothCombat, type SfothFx } from '@/games/sfoth/combat';
import { buildSfothToolModel } from '@/games/sfoth/models';
import { SFOTH_EXTRA_TOOL_IDS, SFOTH_TOOL_DEFS, isSfothMeleeTool } from '@/games/sfoth/tools';
import { useSocial } from '@/lib/social';
import { publicAssetUrl } from '@/lib/publicAssetUrl';
import { useCrossroadsMultiplayer } from '@/hooks/useCrossroadsMultiplayer';
import { brickColorToHex } from './brickColors';
import type { CatalogAppearance, MultiplayerPlayer } from './multiplayer';
import type {
  CrossroadsPartData,
  CrossroadsPlaceData,
} from './types';
import {
  clearDebris,
  scatterBricks,
  scatterCharacter,
  scatterMinecraftParticles,
  updateDebris,
  type DebrisPiece,
} from './debris';
import './CrossroadsGame.css';

const EMOTE_OPTIONS = [
  { id: 'emote-point', name: 'Point' },
  { id: 'emote-cheer', name: 'Cheer' },
  { id: 'emote-edance', name: 'EDance' },
  { id: 'emote-wave', name: 'Wave' },
  { id: 'emote-sit', name: 'Sit' },
  { id: 'emote-reisen-overdrive', name: 'Reisen Overdrive' },
  { id: 'emote-source-ragdoll', name: 'Source Ragdoll' },
  { id: 'emote-virtual-insanity', name: 'Virtual Insanity' },
  { id: 'emote-caramell-dansen', name: 'CaramellDansen' },
  { id: 'emote-gangnam-style', name: 'Gangnam Style' },
  { id: 'emote-mannrobics', name: 'Mannrobics' },
  { id: 'emote-california-girls', name: 'California Girls' },
] as const;

const CROSSROADS_TOOLS = [
  'ClassicSword', 'Slingshot', 'Superball', 'ClassicTimebomb',
  'ClassicTrowel', 'PaintballGun', 'RocketLauncher',
] as const;
const TOOLS = [...CROSSROADS_TOOLS, 'RocketBoots', 'MultiLauncher', ...SFOTH_EXTRA_TOOL_IDS] as const;
/** Which game the held-tool models are being built for (SFOTH builds its own tools and skips the rest). */
let toolRackGame: LarpbloxGameId = 'crossroads';
type LarpbloxGameId = 'crossroads' | 'rocket-arena' | 'sfoth';
const DEFAULT_PLAYER_APPEARANCE: PlayerAppearance = {
  femaleBody: false,
  headColor: '#F5CD30',
  torsoColor: '#0D69AC',
  leftArmColor: '#F5CD30',
  rightArmColor: '#F5CD30',
  leftLegColor: '#287F47',
  rightLegColor: '#287F47',
};
const REGENERATION_GROUP_BY_ROOT: Record<string, string> = {
  LostTemple: 'Lost Temple',
  BlackrockCastle: 'Castle',
  'Overhead Ramp': 'Ramp and Trees',
  Trees: 'Ramp and Trees',
  Tower: 'Tower',
  Hideout: 'Hideout',
};
const DAMAGE_REGENERATION_DELAY = 15;
const ORIGINAL_REGENERATION_TIME = 800;
const ORIGINAL_REGENERATION_DELAY = 4;
const CHARACTER_HEIGHT = 5;
const HALF_HEIGHT = CHARACTER_HEIGHT / 2;
const PLAYER_RADIUS = 1.15;
const GRAVITY = 196.2;
const MULTI_LAUNCHER_DAMAGE = 24;
const MULTI_LAUNCHER_COOLDOWN_SECONDS = 12;
const ROCKET_BOOTS_THRUST_ACCELERATION = 300;
const PAINTBALL_GRAVITY = GRAVITY * 0.54;
const CELL_SIZE = 32;
const WALK_SPEED = 16;
const MAX_STEP_HEIGHT = 2.25;

type ToolName = (typeof TOOLS)[number];
export type GraphicsQuality = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type CameraMode = 'Default' | 'Follow';
export type GameControl = 'forward' | 'backward' | 'left' | 'right' | 'jump' | 'shiftLock';
export type KeyBindings = Record<GameControl, string>;

const GRAPHICS_QUALITY_STORAGE_KEY = 'larpblox.crossroads.graphicsQuality';
const AUTO_QUALITY_STORAGE_KEY = 'larpblox.crossroads.autoQuality';
function readAutoQuality(): boolean {
  try { return window.localStorage.getItem(AUTO_QUALITY_STORAGE_KEY) !== 'off'; } catch { return true; }
}
const CAMERA_MODE_STORAGE_KEY = 'larpblox.crossroads.cameraMode';
const GRAPHICS_PIXEL_RATIO_TARGETS = [0.55, 0.65, 0.75, 0.88, 1, 1.15, 1.35, 1.5, 1.75, 2] as const;

function readGraphicsQuality(): GraphicsQuality {
  if (typeof window === 'undefined') return 7;
  try {
    const raw = Number(window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY));
    if (Number.isInteger(raw) && raw >= 1 && raw <= 10) return raw as GraphicsQuality;
  } catch { /* Storage can be blocked; continue with hardware-aware defaults. */ }
  if (typeof navigator !== 'undefined') {
    const agent = `${navigator.userAgent} ${navigator.platform}`;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const cores = navigator.hardwareConcurrency || 8;
    if (/Windows/i.test(agent)) return (cores <= 4 || (memory !== undefined && memory <= 4)) ? 3 : 5;
    if (cores <= 4 || (memory !== undefined && memory <= 4)) return 4;
  }
  return 7;
}

function saveGraphicsQuality(value: GraphicsQuality): void {
  try { window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, String(value)); } catch { /* Optional preference. */ }
}

function readCameraMode(): CameraMode {
  if (typeof window === 'undefined') return 'Default';
  try { return window.localStorage.getItem(CAMERA_MODE_STORAGE_KEY) === 'Follow' ? 'Follow' : 'Default'; }
  catch { return 'Default'; }
}

function saveCameraMode(value: CameraMode): void {
  try { window.localStorage.setItem(CAMERA_MODE_STORAGE_KEY, value); } catch { /* Optional preference. */ }
}

const DEFAULT_KEY_BINDINGS: KeyBindings = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  shiftLock: 'ShiftLeft',
};

const BILLBOARD_DECALS = [
  { assetId: '1008743', position: [171, 36.4, 91.5] as const },
  { assetId: '1008744', position: [54.5, 8.8, -103] as const },
  { assetId: '1008745', position: [34, 32.8, 112.5] as const },
  { assetId: '1008748', position: [-127, 22, 39.5] as const },
];

interface RuntimePart {
  data: CrossroadsPartData;
  mesh: THREE.Mesh;
  removed: boolean;
  wallId?: string;
  wallBrickIndex?: number;
  expiresAt?: number;
  cellKeys: string[];
  halfX: number;
  halfY: number;
  halfZ: number;
}

interface AvatarDeathMaterialState {
  mesh: THREE.Mesh;
  original: THREE.Material | THREE.Material[];
  applied: THREE.Material[];
}

function tintAvatarForDeath(avatar: THREE.Group, tint: string, transparent = false): AvatarDeathMaterialState[] {
  const states: AvatarDeathMaterialState[] = [];
  avatar.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const original = object.material;
    const source = Array.isArray(original) ? original : [original];
    const applied = source.map((material) => {
      const clone = material.clone() as THREE.Material & { color?: THREE.Color; opacity?: number; transparent?: boolean; depthWrite?: boolean };
      if (clone.color) clone.color.set(tint);
      if (transparent) { clone.transparent = true; clone.opacity = 1; clone.depthWrite = false; }
      clone.needsUpdate = true;
      return clone;
    });
    object.material = Array.isArray(original) ? applied : applied[0]!;
    states.push({ mesh: object, original, applied });
  });
  return states;
}

function setAvatarDeathOpacity(states: readonly AvatarDeathMaterialState[], opacity: number): void {
  const value = THREE.MathUtils.clamp(opacity, 0, 1);
  for (const state of states) for (const material of state.applied) {
    const fadeMaterial = material as THREE.Material & { opacity?: number; transparent?: boolean; depthWrite?: boolean };
    if (typeof fadeMaterial.opacity === 'number') fadeMaterial.opacity = value;
    fadeMaterial.transparent = true;
    fadeMaterial.depthWrite = false;
  }
}

function restoreAvatarDeathMaterials(states: readonly AvatarDeathMaterialState[]): void {
  for (const state of states) {
    state.mesh.material = state.original;
    for (const material of state.applied) material.dispose();
  }
}

interface RemotePlayerVisual {
  avatar: THREE.Group;
  player: MultiplayerPlayer;
  appearanceKey: string;
  wasAlive: boolean;
  deathStartedAt: number | null;
  deathOriginY: number;
  deathEffectName?: string;
  deathMaterials?: AvatarDeathMaterialState[];
  deathScattered?: boolean;
}

interface CrossroadsGameProps {
  username: string | null;
  displayName: string;
  appearance?: PlayerAppearance;
  deathSoundPath?: string | null;
  deathEffect?: string;
  currency?: number;
  serverCode?: string;
  /** Reports the server (room) this player ended up in, so friends can join them. */
  onServerCode?: (code: string | null) => void;
  gameId?: LarpbloxGameId;
  maxFramerate?: number;
  onMaxFramerateChange?: (value: number) => void | Promise<void>;
  guest: boolean;
  localSinglePlayer?: boolean;
  catalogAppearance?: MultiplayerPlayer["catalogAppearance"];
  onLeaveGame: () => void;
}

interface Projectile {
  mesh: THREE.Group | THREE.Mesh;
  velocity: THREE.Vector3;
  id: string;
  kind: 'rocket' | 'pellet' | 'paintball' | 'superball' | 'timebomb';
  color?: number;
  damage: number;
  expiresAt: number;
  visualOnly?: boolean;
}

interface ArmedBomb {
  projectileId: string;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  detonatesAt: number;
  nextFlashAt: number;
  flash: boolean;
}

interface LadderZone {
  normalX: number;
  normalZ: number;
  centerX: number;
  centerZ: number;
  centerAlong: number;
  minAlong: number;
  maxAlong: number;
  minY: number;
  maxY: number;
}

interface RegenerationCycle {
  nextAt: number;
  restoreAt?: number;
}

interface Explosion {
  mesh: THREE.Mesh;
  expiresAt: number;
  duration?: number;
  visualKind?: 'core' | 'ring' | 'spark';
  targetScale?: number;
  velocity?: THREE.Vector3;
}

interface PaintSplatEffect {
  mesh: THREE.Mesh;
  expiresAt: number;
}

interface RendererLike {
  domElement: HTMLCanvasElement;
  setPixelRatio(ratio: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setClearColor(color: THREE.ColorRepresentation): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

interface DrawTriangle {
  depth: number;
  points: [number, number, number, number, number, number];
  color: string;
  opacity: number;
  image?: CanvasImageSource;
  uvs?: [number, number, number, number, number, number];
}

class CanvasFallbackRenderer implements RendererLike {
  readonly domElement: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private pixelRatio = 1;
  private clearColor = '#8caec0';

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser does not provide a 2D canvas.');
    this.domElement = canvas;
    this.context = context;
  }

  setPixelRatio(ratio: number) {
    this.pixelRatio = Math.max(0.5, Math.min(2, ratio));
  }

  setSize(width: number, height: number, updateStyle = true) {
    const pixelWidth = Math.max(1, Math.round(width * this.pixelRatio));
    const pixelHeight = Math.max(1, Math.round(height * this.pixelRatio));
    if (this.domElement.width !== pixelWidth || this.domElement.height !== pixelHeight) {
      this.domElement.width = pixelWidth;
      this.domElement.height = pixelHeight;
    }
    if (updateStyle) {
      this.domElement.style.width = `${width}px`;
      this.domElement.style.height = `${height}px`;
    }
  }

  setClearColor(color: THREE.ColorRepresentation) {
    this.clearColor = `#${new THREE.Color(color).getHexString()}`;
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const width = this.domElement.clientWidth || window.innerWidth;
    const height = this.domElement.clientHeight || window.innerHeight;
    const ctx = this.context;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.fillStyle =
      scene.background instanceof THREE.Color
        ? `#${scene.background.getHexString()}`
        : this.clearColor;
    ctx.fillRect(0, 0, width, height);

    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const camera3d = camera as THREE.PerspectiveCamera;
    const projectionView = new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    const frustum = new THREE.Frustum().setFromProjectionMatrix(projectionView);
    const cameraPosition = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const triangles: DrawTriangle[] = [];
    const localPoint = new THREE.Vector3();
    const worldPoint = new THREE.Vector3();
    const viewPoint = new THREE.Vector3();

    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !object.visible) return;
      const mesh = object;
      const geometry = mesh.geometry;
      const positions = geometry.getAttribute('position');
      const index = geometry.getIndex();
      const uvs = geometry.getAttribute('uv');
      const vertexCount = positions.count;
      if (vertexCount < 3) return;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (!frustum.intersectsObject(mesh)) return;

      const worldCoordinates = new Float32Array(vertexCount * 3);
      const screenCoordinates = new Float32Array(vertexCount * 2);
      const depths = new Float32Array(vertexCount);
      const visible = new Uint8Array(vertexCount);
      for (let vertex = 0; vertex < vertexCount; vertex += 1) {
        localPoint.fromBufferAttribute(positions, vertex);
        worldPoint.copy(localPoint).applyMatrix4(mesh.matrixWorld);
        const offset = vertex * 3;
        worldCoordinates[offset] = worldPoint.x;
        worldCoordinates[offset + 1] = worldPoint.y;
        worldCoordinates[offset + 2] = worldPoint.z;
        viewPoint.copy(worldPoint).applyMatrix4(camera.matrixWorldInverse);
        if (
          viewPoint.z > -camera3d.near ||
          viewPoint.z < -camera3d.far
        ) {
          continue;
        }
        const depth = -viewPoint.z;
        viewPoint.applyMatrix4(camera3d.projectionMatrix);
        if (Math.abs(viewPoint.x) > 1.6 || Math.abs(viewPoint.y) > 1.6) continue;
        screenCoordinates[vertex * 2] = (viewPoint.x * 0.5 + 0.5) * width;
        screenCoordinates[vertex * 2 + 1] = (0.5 - viewPoint.y * 0.5) * height;
        depths[vertex] = depth;
        visible[vertex] = 1;
      }

      const rawMaterial = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material;
      const material = rawMaterial as THREE.Material & {
        color?: THREE.Color;
        opacity?: number;
        emissive?: THREE.Color;
        emissiveIntensity?: number;
        side?: THREE.Side;
        map?: THREE.Texture;
      };
      const image = material.map?.image as CanvasImageSource | undefined;
      const color = material.color
        ? material.color.getHex()
        : 0xffffff;
      const red = (color >> 16) & 0xff;
      const green = (color >> 8) & 0xff;
      const blue = color & 0xff;
      const opacity = material.opacity ?? 1;
      const start = index ? 0 : 0;
      const triangleCount = index ? index.count / 3 : vertexCount / 3;
      for (let triangle = 0; triangle < triangleCount; triangle += 1) {
        const a = index ? index.getX(triangle * 3) : start + triangle * 3;
        const b = index ? index.getX(triangle * 3 + 1) : start + triangle * 3 + 1;
        const c = index ? index.getX(triangle * 3 + 2) : start + triangle * 3 + 2;
        if (!visible[a] || !visible[b] || !visible[c]) continue;

        const ai = a * 3;
        const bi = b * 3;
        const ci = c * 3;
        const abx = worldCoordinates[bi] - worldCoordinates[ai];
        const aby = worldCoordinates[bi + 1] - worldCoordinates[ai + 1];
        const abz = worldCoordinates[bi + 2] - worldCoordinates[ai + 2];
        const acx = worldCoordinates[ci] - worldCoordinates[ai];
        const acy = worldCoordinates[ci + 1] - worldCoordinates[ai + 1];
        const acz = worldCoordinates[ci + 2] - worldCoordinates[ai + 2];
        const normalX = aby * acz - abz * acy;
        const normalY = abz * acx - abx * acz;
        const normalZ = abx * acy - aby * acx;
        const centerX =
          (worldCoordinates[ai] + worldCoordinates[bi] + worldCoordinates[ci]) / 3;
        const centerY =
          (worldCoordinates[ai + 1] + worldCoordinates[bi + 1] + worldCoordinates[ci + 1]) / 3;
        const centerZ =
          (worldCoordinates[ai + 2] + worldCoordinates[bi + 2] + worldCoordinates[ci + 2]) / 3;
        const viewX = cameraPosition.x - centerX;
        const viewY = cameraPosition.y - centerY;
        const viewZ = cameraPosition.z - centerZ;
        const face = normalX * viewX + normalY * viewY + normalZ * viewZ;
        if (material.side === THREE.FrontSide && face <= 0) continue;
        if (material.side === THREE.BackSide && face >= 0) continue;

        const lightLength = Math.hypot(normalX, normalY, normalZ) || 1;
        const sunDot =
          (normalX * -0.42 + normalY * 0.81 + normalZ * -0.4) / lightLength;
        const shade = Math.min(
          1.12,
          Math.max(0.46, 0.52 + Math.max(0, sunDot) * 0.62 + Math.max(0, normalY / lightLength) * 0.08),
        );
        const emissive = material.emissive?.getHex() ?? 0;
        const emissiveFactor = material.emissiveIntensity ?? 0;
        const channel = (value: number, e: number) =>
          Math.min(255, Math.round(value * shade + e * emissiveFactor * 0.22));
        const fill = `rgb(${channel(red, (emissive >> 16) & 0xff)},${channel(green, (emissive >> 8) & 0xff)},${channel(blue, emissive & 0xff)})`;
        triangles.push({
          depth: (depths[a] + depths[b] + depths[c]) / 3,
          points: [
            screenCoordinates[a * 2],
            screenCoordinates[a * 2 + 1],
            screenCoordinates[b * 2],
            screenCoordinates[b * 2 + 1],
            screenCoordinates[c * 2],
            screenCoordinates[c * 2 + 1],
          ],
          color: fill,
          opacity,
          image,
          uvs:
            image && uvs
              ? [
                  uvs.getX(a),
                  uvs.getY(a),
                  uvs.getX(b),
                  uvs.getY(b),
                  uvs.getX(c),
                  uvs.getY(c),
                ]
              : undefined,
        });
      }
    });

    triangles.sort((a, b) => b.depth - a.depth);
    ctx.lineJoin = 'round';
    for (const triangle of triangles) {
      const points = triangle.points;
      ctx.globalAlpha = triangle.opacity;
      ctx.beginPath();
      ctx.moveTo(points[0], points[1]);
      ctx.lineTo(points[2], points[3]);
      ctx.lineTo(points[4], points[5]);
      ctx.closePath();
      if (triangle.image && triangle.uvs) {
        const source = triangle.image as {
          width?: number;
          height?: number;
          naturalWidth?: number;
          naturalHeight?: number;
          videoWidth?: number;
          videoHeight?: number;
        };
        const imageWidth = source.naturalWidth || source.videoWidth || source.width || 0;
        const imageHeight =
          source.naturalHeight || source.videoHeight || source.height || 0;
        const [u0, v0, u1, v1, u2, v2] = triangle.uvs;
        const sx0 = u0 * imageWidth;
        const sy0 = (1 - v0) * imageHeight;
        const sx1 = u1 * imageWidth;
        const sy1 = (1 - v1) * imageHeight;
        const sx2 = u2 * imageWidth;
        const sy2 = (1 - v2) * imageHeight;
        const determinant =
          sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
        if (imageWidth > 0 && imageHeight > 0 && Math.abs(determinant) > 0.001) {
          const [x0, y0, x1, y1, x2, y2] = points;
          const a =
            (x0 * (sy1 - sy2) + x1 * (sy2 - sy0) + x2 * (sy0 - sy1)) /
            determinant;
          const c =
            (x0 * (sx2 - sx1) + x1 * (sx0 - sx2) + x2 * (sx1 - sx0)) /
            determinant;
          const e =
            (x0 * (sx1 * sy2 - sx2 * sy1) +
              x1 * (sx2 * sy0 - sx0 * sy2) +
              x2 * (sx0 * sy1 - sx1 * sy0)) /
            determinant;
          const b =
            (y0 * (sy1 - sy2) + y1 * (sy2 - sy0) + y2 * (sy0 - sy1)) /
            determinant;
          const d =
            (y0 * (sx2 - sx1) + y1 * (sx0 - sx2) + y2 * (sx1 - sx0)) /
            determinant;
          const f =
            (y0 * (sx1 * sy2 - sx2 * sy1) +
              y1 * (sx2 * sy0 - sx0 * sy2) +
              y2 * (sx0 * sy1 - sx1 * sy0)) /
            determinant;
          ctx.save();
          ctx.clip();
          ctx.setTransform(this.pixelRatio * a, this.pixelRatio * b, this.pixelRatio * c, this.pixelRatio * d, this.pixelRatio * e, this.pixelRatio * f);
          ctx.drawImage(triangle.image, 0, 0);
          ctx.restore();
        } else {
          ctx.fillStyle = triangle.color;
          ctx.fill();
        }
      } else {
        ctx.fillStyle = triangle.color;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  dispose() {
    this.context.clearRect(0, 0, this.domElement.width, this.domElement.height);
  }
}

function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

function modelMatrix(rotation: CrossroadsPartData['rotation']): THREE.Matrix4 {
  return new THREE.Matrix4().set(
    rotation[0],
    rotation[1],
    rotation[2],
    0,
    rotation[3],
    rotation[4],
    rotation[5],
    0,
    rotation[6],
    rotation[7],
    rotation[8],
    0,
    0,
    0,
    0,
    1,
  );
}

function boundsFor(data: CrossroadsPartData) {
  const [sx, sy, sz] = data.size;
  const rotation = data.rotation;
  return {
    x:
      Math.abs(rotation[0]) * sx / 2 +
      Math.abs(rotation[1]) * sy / 2 +
      Math.abs(rotation[2]) * sz / 2,
    y:
      Math.abs(rotation[3]) * sx / 2 +
      Math.abs(rotation[4]) * sy / 2 +
      Math.abs(rotation[5]) * sz / 2,
    z:
      Math.abs(rotation[6]) * sx / 2 +
      Math.abs(rotation[7]) * sy / 2 +
      Math.abs(rotation[8]) * sz / 2,
  };
}

function makeRoundedBlock(
  name: string,
  material: THREE.Material,
  size: [number, number, number],
  position: [number, number, number],
): THREE.Mesh {
  const radius = Math.min(...size) * 0.075;
  const mesh = new THREE.Mesh(
    new RoundedBoxGeometry(size[0], size[1], size[2], 2, radius),
    material,
  );
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = false;
  return mesh;
}

function makeRoundedCylinderHeadGeometry(): THREE.BufferGeometry {
  // Classic Roblox-style head: rounded cylindrical sides and soft top/bottom
  // shoulders, constrained to exactly 1 × 1 × 1 world units.
  const profile = [
    new THREE.Vector2(0, -0.5),
    new THREE.Vector2(0.26, -0.5),
    new THREE.Vector2(0.42, -0.48),
    new THREE.Vector2(0.48, -0.43),
    new THREE.Vector2(0.5, -0.34),
    new THREE.Vector2(0.5, 0.34),
    new THREE.Vector2(0.48, 0.43),
    new THREE.Vector2(0.42, 0.48),
    new THREE.Vector2(0.26, 0.5),
    new THREE.Vector2(0, 0.5),
  ];
  const geometry = new THREE.LatheGeometry(profile, 24);
  geometry.computeVertexNormals();
  return geometry;
}

function applyAvatarTransparency(avatar: THREE.Object3D, amount: number) {
  const transparency = Math.max(0, Math.min(1, amount));
  avatar.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const tagged = material as THREE.Material & { userData: { larpbloxBaseOpacity?: number; larpbloxBaseTransparent?: boolean; larpbloxBaseDepthWrite?: boolean } };
      tagged.userData ??= {};
      if (tagged.userData.larpbloxBaseOpacity === undefined) tagged.userData.larpbloxBaseOpacity = tagged.opacity;
      if (tagged.userData.larpbloxBaseTransparent === undefined) tagged.userData.larpbloxBaseTransparent = tagged.transparent;
      if (tagged.userData.larpbloxBaseDepthWrite === undefined) tagged.userData.larpbloxBaseDepthWrite = tagged.depthWrite;
      tagged.opacity = (tagged.userData.larpbloxBaseOpacity ?? 1) * (1 - transparency);
      tagged.transparent = transparency > 0 || !!tagged.userData.larpbloxBaseTransparent;
      tagged.depthWrite = transparency === 0 ? (tagged.userData.larpbloxBaseDepthWrite ?? true) : false;
      tagged.needsUpdate = true;
    }
  });
}

function makeHeldTool(slot: number): THREE.Group {
  const toolId = TOOLS[slot] as string;
  // Every tool exists in every game (admins can hand any tool to anyone).
  if ((SFOTH_EXTRA_TOOL_IDS as readonly string[]).includes(toolId)) return buildSfothToolModel(toolId);
  const root = new THREE.Group();
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const phong = (color: number, shininess = 70, specular = 0x666666, extra: THREE.MeshPhongMaterialParameters = {}) => new THREE.MeshPhongMaterial({ color, shininess, specular, ...extra });
  const colors = {
    steel: phong(0xd3d8db, 90, 0x9aa3a8),
    brightSteel: phong(0xeef2f4, 110, 0xb8c2c8),
    darkSteel: lambert(0x45494c),
    gunmetal: phong(0x2b3034, 60, 0x555a5e),
    wood: lambert(0x6b442f),
    lightWood: lambert(0x8a5a34),
    leather: lambert(0x3b2a20),
    red: phong(0xc4281c, 50, 0x777777),
    blue: phong(0x0d69ac, 50, 0x777777),
    navy: phong(0x1f3f63, 50, 0x666666),
    yellow: lambert(0xf5cd30),
    gold: phong(0xd5a52e, 90, 0xffe29a),
    white: lambert(0xf4f6f7),
    black: lambert(0x15181a),
    rubber: lambert(0x23272a),
  };
  const addBox = (
    name: string,
    material: THREE.Material,
    size: [number, number, number],
    position: [number, number, number],
    rotationZ = 0,
  ) => {
    const mesh = makeRoundedBlock(name, material, size, position);
    mesh.rotation.z = rotationZ;
    root.add(mesh);
    return mesh;
  };
  /** Cylinder / cone. `axis` 'z' lays the cylinder along the barrel direction, 'y' leaves it upright. */
  const cyl = (name: string, rTop: number, rBottom: number, height: number, material: THREE.Material, position: [number, number, number], axis: 'y' | 'z' | 'x' = 'y', segments = 16) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, height, segments), material);
    mesh.name = name;
    mesh.position.set(...position);
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    root.add(mesh);
    return mesh;
  };
  const ball = (name: string, radius: number, material: THREE.Material, position: [number, number, number], scale: [number, number, number] = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    root.add(mesh);
    return mesh;
  };
  const ring = (name: string, radius: number, tube: number, material: THREE.Material, position: [number, number, number], axis: 'y' | 'z' | 'x' = 'z') => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 22), material);
    mesh.name = name;
    mesh.position.set(...position);
    if (axis === 'y') mesh.rotation.x = Math.PI / 2;
    if (axis === 'x') mesh.rotation.y = Math.PI / 2;
    root.add(mesh);
    return mesh;
  };
  const tube = (name: string, points: Array<[number, number, number]>, radius: number, material: THREE.Material, segments = 16) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, false), material);
    mesh.name = name;
    root.add(mesh);
    return mesh;
  };
  const cone = (name: string, radius: number, height: number, material: THREE.Material, position: [number, number, number], axis: 'y' | 'z' = 'z') => {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 16), material);
    mesh.name = name;
    mesh.position.set(...position);
    if (axis === 'z') mesh.rotation.x = Math.PI / 2;
    root.add(mesh);
    return mesh;
  };

  if (slot === 0) {
    // Sword: tapered double-edged blade with a fuller, winged crossguard, wrapped grip and jewelled pommel.
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.17, 0.52);
    bladeShape.lineTo(0.17, 0.52);
    bladeShape.lineTo(0.21, 1.2);
    bladeShape.lineTo(0.16, 1.62);
    bladeShape.lineTo(0.0, 2.0);
    bladeShape.lineTo(-0.16, 1.62);
    bladeShape.lineTo(-0.21, 1.2);
    bladeShape.closePath();
    const bladeGeometry = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.1, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.03, bevelThickness: 0.03 });
    bladeGeometry.translate(0, 0, -0.05);
    const blade = new THREE.Mesh(bladeGeometry, colors.brightSteel);
    blade.name = 'Sword blade';
    root.add(blade);
    addBox('Sword fuller', phong(0x8e989f, 40, 0x444444), [0.07, 1.28, 0.2], [0, 1.18, 0]);
    addBox('Sword ricasso', colors.steel, [0.26, 0.14, 0.17], [0, 0.56, 0]);
    addBox('Sword guard', colors.gold, [0.94, 0.15, 0.24], [0, 0.46, 0]);
    addBox('Sword guard left wing', colors.gold, [0.2, 0.26, 0.22], [-0.5, 0.52, 0], 0.5);
    addBox('Sword guard right wing', colors.gold, [0.2, 0.26, 0.22], [0.5, 0.52, 0], -0.5);
    ball('Sword guard boss', 0.13, colors.red, [0, 0.46, 0.13]);
    cyl('Sword grip', 0.085, 0.095, 0.62, colors.leather, [0, 0.1, 0]);
    for (let i = 0; i < 4; i += 1) ring(`Sword grip wrap ${i + 1}`, 0.1, 0.018, colors.gold, [0, -0.1 + i * 0.14, 0], 'y');
    ball('Sword pommel', 0.17, colors.gold, [0, -0.32, 0]);
    ball('Sword pommel gem', 0.07, phong(0x2f9bff, 100, 0xffffff, { emissive: 0x0a3a66 }), [0, -0.32, 0.14]);
    const trail = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.035, 5, 24, Math.PI * 0.76),
      new THREE.MeshBasicMaterial({ color: 0xeaf5ff, transparent: true, opacity: 0.48, depthWrite: false }),
    );
    trail.name = 'Sword trail';
    trail.position.set(0, 1.05, 0.16);
    trail.rotation.set(Math.PI / 2, 0, -0.52);
    trail.visible = false;
    root.add(trail);
  } else if (slot === 1) {
    // Slingshot: carved wooden Y-frame, leather grip wrap, rubber bands and a pouch loaded with a stone.
    tube('Slingshot handle', [[0, -0.28, 0], [0, 0.0, 0], [0, 0.32, 0]], 0.1, colors.lightWood);
    cyl('Slingshot wrap', 0.115, 0.115, 0.4, colors.leather, [0, -0.02, 0]);
    ball('Slingshot pommel', 0.12, colors.lightWood, [0, -0.3, 0]);
    tube('Slingshot left fork', [[0, 0.3, 0], [-0.1, 0.55, 0], [-0.3, 0.82, 0], [-0.4, 1.12, 0]], 0.085, colors.lightWood, 14);
    tube('Slingshot right fork', [[0, 0.3, 0], [0.1, 0.55, 0], [0.3, 0.82, 0], [0.4, 1.12, 0]], 0.085, colors.lightWood, 14);
    ball('Slingshot left tip', 0.1, colors.red, [-0.4, 1.14, 0]);
    ball('Slingshot right tip', 0.1, colors.red, [0.4, 1.14, 0]);
    const band = new THREE.Group();
    band.name = 'Slingshot band';
    band.position.set(0, 0, 0.02);
    const strap = (side: -1 | 1) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), colors.black);
      mesh.position.set(side * 0.2, 1.04, 0);
      mesh.rotation.z = side * -1.38;
      band.add(mesh);
    };
    strap(-1); strap(1);
    const pouch = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.2, 0.06, 2, 0.03), colors.leather);
    pouch.position.set(0, 0.99, 0);
    band.add(pouch);
    const stone = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), lambert(0x9aa1a6));
    stone.position.set(0, 1.03, 0.07);
    band.add(stone);
    root.add(band);
  } else if (slot === 2) {
    const superball = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 16, 12),
      new THREE.MeshLambertMaterial({ color: 0xc4281c }),
    );
    superball.name = 'Superball';
    superball.position.y = 0.72;
    root.add(superball);
  } else if (slot === 3) {
    // Time Bomb: glossy black shell, riveted belt, steel fuse cap, burning rope fuse and a live clock face.
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.74, 24, 18), phong(0x1b2229, 90, 0x7f8a92));
    shell.name = 'Timebomb';
    shell.position.y = 0.78;
    root.add(shell);
    ring('Timebomb belt', 0.745, 0.05, colors.darkSteel, [0, 0.78, 0], 'y');
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      ball(`Timebomb rivet ${i + 1}`, 0.045, colors.steel, [Math.cos(a) * 0.76, 0.78, Math.sin(a) * 0.76]);
    }
    cyl('Timebomb neck', 0.2, 0.26, 0.2, colors.steel, [0, 1.52, 0]);
    ring('Timebomb neck ring', 0.22, 0.04, colors.gold, [0, 1.62, 0], 'y');
    tube('Timebomb fuse', [[0, 1.62, 0], [0.04, 1.86, 0], [0.2, 2.02, 0], [0.38, 2.04, 0]], 0.04, lambert(0xc9a56a), 14);
    ball('Timebomb ember', 0.1, new THREE.MeshBasicMaterial({ color: 0xffa21f }), [0.4, 2.05, 0]);
    ball('Timebomb ember core', 0.05, new THREE.MeshBasicMaterial({ color: 0xfff2a8 }), [0.4, 2.05, 0]);
    // Clock face on the front (+Z).
    const face = cyl('Timebomb clock face', 0.36, 0.36, 0.06, colors.white, [0, 0.8, 0.77], 'z', 24);
    face.scale.set(1, 1, 1);
    const bezel = ring('Timebomb clock bezel', 0.37, 0.04, colors.gold, [0, 0.8, 0.79]);
    bezel.scale.set(1, 1, 1);
    addBox('Timebomb minute hand', colors.red, [0.05, 0.28, 0.03], [0, 0.93, 0.83]);
    const hourHand = addBox('Timebomb hour hand', colors.black, [0.05, 0.2, 0.03], [0.07, 0.76, 0.83], -1.1);
    hourHand.rotation.z = -1.1;
    ball('Timebomb clock pin', 0.045, colors.black, [0, 0.8, 0.84]);
    for (const [index, wire] of [colors.red, colors.blue].entries()) {
      tube(`Timebomb wire ${index + 1}`, [[index ? 0.08 : -0.08, 1.5, 0.12], [index ? 0.34 : -0.34, 1.34, 0.34], [index ? 0.3 : -0.3, 1.1, 0.64]], 0.028, wire, 10);
    }
  } else if (slot === 4) {
    // Trowel: turned wooden handle, steel ferrule, bent neck and a real pointed mason's blade with a centre ridge.
    cyl('Trowel handle', 0.1, 0.125, 0.86, colors.lightWood, [0, 0.1, 0]);
    ball('Trowel handle end', 0.13, colors.lightWood, [0, -0.33, 0]);
    ring('Trowel handle band', 0.115, 0.022, colors.darkSteel, [0, 0.05, 0], 'y');
    cyl('Trowel ferrule', 0.12, 0.1, 0.22, colors.steel, [0, 0.62, 0]);
    tube('Trowel neck', [[0, 0.7, 0], [0, 0.9, 0.0], [0, 1.0, 0.1]], 0.04, colors.darkSteel, 10);
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.1, 0.92);
    bladeShape.lineTo(0.1, 0.92);
    bladeShape.lineTo(0.4, 1.18);
    bladeShape.lineTo(0.0, 1.78);
    bladeShape.lineTo(-0.4, 1.18);
    bladeShape.closePath();
    const bladeGeometry = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.04, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.02, bevelThickness: 0.02 });
    bladeGeometry.translate(0, 0, 0.04);
    const blade = new THREE.Mesh(bladeGeometry, colors.brightSteel);
    blade.name = 'Trowel blade';
    root.add(blade);
    addBox('Trowel blade ridge', colors.steel, [0.06, 0.7, 0.07], [0, 1.3, 0.11]);
  } else if (slot === 5) {
    // Paintball gun: gunmetal receiver and rail, blue shrouded barrel with a dark bore, see-through hopper full of paint, CO2 tank, wooden grip.
    addBox('PaintballGun receiver', colors.gunmetal, [0.5, 0.42, 0.88], [0, 0.6, -0.12]);
    addBox('PaintballGun top rail', colors.darkSteel, [0.22, 0.08, 0.86], [0, 0.85, -0.12]);
    cyl('PaintballGun shroud', 0.17, 0.17, 0.42, colors.steel, [0, 0.64, 0.5], 'z');
    cyl('PaintballGun barrel', 0.1, 0.1, 0.95, colors.blue, [0, 0.64, 0.82], 'z');
    cyl('PaintballGun muzzle ring', 0.145, 0.145, 0.1, colors.steel, [0, 0.64, 1.28], 'z');
    cyl('PaintballGun bore', 0.06, 0.06, 0.04, colors.black, [0, 0.64, 1.34], 'z');
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.22, 0.46, 18), new THREE.MeshPhongMaterial({ color: 0xf5cd30, transparent: true, opacity: 0.72, shininess: 90, specular: 0xffffff }));
    hopper.name = 'PaintballGun hopper'; hopper.position.set(0, 1.18, -0.1); root.add(hopper);
    cyl('PaintballGun hopper lid', 0.31, 0.31, 0.06, colors.gunmetal, [0, 1.44, -0.1]);
    cyl('PaintballGun feed neck', 0.1, 0.1, 0.16, colors.gunmetal, [0, 0.93, -0.1]);
    const paints = [0xc4281c, 0x0d69ac, 0x4b974b, 0xf5cd30, 0xff7ac0, 0xffffff];
    paints.forEach((color, i) => ball(`PaintballGun paintball ${i + 1}`, 0.07, lambert(color), [Math.cos(i * 1.05) * 0.14, 1.1 + (i % 3) * 0.1, -0.1 + Math.sin(i * 1.05) * 0.14]));
    cyl('PaintballGun CO2 tank', 0.085, 0.085, 0.62, colors.steel, [0.0, 0.36, 0.42], 'z');
    cyl('PaintballGun CO2 cap', 0.095, 0.095, 0.08, colors.red, [0, 0.36, 0.76], 'z');
    cyl('PaintballGun valve', 0.05, 0.05, 0.12, colors.gold, [0, 0.45, 0.14]);
    addBox('PaintballGun grip', colors.wood, [0.2, 0.52, 0.24], [0, 0.18, -0.2], -0.14);
    ring('PaintballGun trigger guard', 0.13, 0.02, colors.darkSteel, [0, 0.36, 0.06], 'x');
    addBox('PaintballGun trigger', colors.steel, [0.06, 0.16, 0.06], [0, 0.4, 0.02]);
    addBox('PaintballGun sight', colors.red, [0.08, 0.12, 0.08], [0, 0.95, 0.4]);
  } else if (slot === 6 || slot === 8) {
    const multi = slot === 8;
    const prefix = multi ? 'MultiLauncher' : 'RocketLauncher';
    const tubeColor = multi ? colors.red : colors.navy;
    const bandColor = multi ? colors.darkSteel : colors.steel;
    const offsets = multi ? [-0.4, 0, 0.4] : [0];
    offsets.forEach((x, i) => {
      const y = multi && i === 1 ? 0.78 : 0.62;
      cyl(multi ? `${prefix} barrel ${i + 1}` : `${prefix} barrel`, 0.3, 0.3, 1.9, tubeColor, [x, y, 0.32], 'z', 20);
      cyl(`${prefix} muzzle ${i + 1}`, 0.35, 0.35, 0.16, colors.gunmetal, [x, y, 1.3], 'z', 20);
      cyl(`${prefix} bore ${i + 1}`, 0.24, 0.24, 0.04, colors.black, [x, y, 1.39], 'z', 20);
      cone(`${prefix} warhead ${i + 1}`, 0.22, 0.36, colors.red, [x, y, 1.38]);
      cone(`${prefix} warhead tip ${i + 1}`, 0.08, 0.12, colors.white, [x, y, 1.55]);
      cyl(`${prefix} exhaust ${i + 1}`, 0.34, 0.24, 0.36, colors.gunmetal, [x, y, -0.76], 'z', 20);
      for (const z of [-0.1, 0.5, 1.0]) ring(`${prefix} band ${i + 1}`, 0.31, 0.035, bandColor, [x, y, z], 'z');
      addBox(`${prefix} hazard stripe ${i + 1}`, colors.yellow, [0.16, 0.05, 0.4], [x, y + 0.3, 0.55]);
    });
    addBox(`${prefix} body`, colors.gunmetal, [multi ? 1.35 : 0.5, 0.5, 0.72], [0, multi ? 0.6 : 0.5, -0.22]);
    addBox(`${prefix} rear cap`, colors.darkSteel, [multi ? 1.2 : 0.5, 0.5, 0.16], [0, multi ? 0.6 : 0.5, -0.6]);
    addBox(`${prefix} shoulder pad`, colors.rubber, [multi ? 0.9 : 0.46, 0.46, 0.18], [0, multi ? 0.6 : 0.5, -0.98]);
    addBox(`${prefix} grip`, colors.wood, [0.2, 0.52, 0.22], [0, 0.0, -0.24], -0.1);
    ring(`${prefix} trigger guard`, 0.14, 0.022, colors.darkSteel, [0, 0.2, -0.06], 'x');
    addBox(`${prefix} front grip`, colors.wood, [0.18, 0.4, 0.18], [0, 0.04, 0.62]);
    if (multi) {
      addBox(`${prefix} carry handle`, colors.steel, [0.9, 0.08, 0.1], [0, 1.28, 0.1]);
      addBox(`${prefix} handle post left`, colors.steel, [0.08, 0.34, 0.1], [-0.44, 1.12, 0.1]);
      addBox(`${prefix} handle post right`, colors.steel, [0.08, 0.34, 0.1], [0.44, 1.12, 0.1]);
      addBox(`${prefix} front plate`, colors.gunmetal, [1.36, 0.78, 0.1], [0, 0.66, 0.95]);
    } else {
      addBox(`${prefix} sight rail`, colors.steel, [0.1, 0.1, 0.6], [0, 0.98, 0.1]);
      addBox(`${prefix} front sight`, colors.red, [0.08, 0.2, 0.08], [0, 1.02, 0.78]);
    }
  } else if (slot === 7) {
    // Rocket Boots: a pair of armoured boots, each with a heel thruster, glowing nozzle and status light.
    const boot = (side: -1 | 1, shell: THREE.Material, label: string) => {
      const x = side * 0.3;
      addBox(`RocketBoots ${label} shaft`, shell, [0.36, 0.66, 0.38], [x, 0.74, -0.08]);
      addBox(`RocketBoots ${label} foot`, shell, [0.36, 0.24, 0.72], [x, 0.26, 0.1]);
      addBox(`RocketBoots ${label} toe cap`, colors.steel, [0.38, 0.2, 0.2], [x, 0.26, 0.5]);
      addBox(`RocketBoots ${label} sole`, colors.rubber, [0.4, 0.1, 0.8], [x, 0.1, 0.1]);
      addBox(`RocketBoots ${label} cuff`, colors.brightSteel, [0.4, 0.12, 0.42], [x, 1.1, -0.08]);
      addBox(`RocketBoots ${label} strap`, colors.leather, [0.4, 0.07, 0.4], [x, 0.7, -0.08]);
      cyl(`RocketBoots ${label} thruster`, 0.13, 0.17, 0.3, colors.gunmetal, [x, 0.3, -0.42], 'y');
      cyl(`RocketBoots ${label} nozzle`, 0.19, 0.12, 0.14, colors.steel, [x, 0.1, -0.42], 'y');
      cyl(`RocketBoots ${label} glow`, 0.1, 0.1, 0.03, new THREE.MeshBasicMaterial({ color: 0xff9a2e }), [x, 0.02, -0.42], 'y');
      ball(`RocketBoots ${label} light`, 0.05, new THREE.MeshBasicMaterial({ color: 0xf5cd30 }), [x, 0.95, 0.12]);
    };
    boot(-1, colors.gunmetal, 'left');
    boot(1, colors.blue, 'right');
  }

  return root;
}

function makeToolRack(): THREE.Group {
  const rack = new THREE.Group();
  rack.name = 'Held Tools';
  TOOLS.forEach((tool, slot) => {
    const model = makeHeldTool(slot);
    model.name = tool;
    model.visible = slot === 0;
    rack.add(model);
  });
  return rack;
}

function selectToolModel(rack: THREE.Group, slot: number) {
  rack.children.forEach((tool, index) => {
    tool.visible = index === slot;
  });
}

function applyPlayerAppearance(avatar: THREE.Group, appearance: PlayerAppearance): void {
  const colors: Array<[string, string]> = [
    ['Head', appearance.headColor],
    ['Torso', appearance.torsoColor],
    ['Left Arm Mesh', appearance.leftArmColor],
    ['Right Arm Mesh', appearance.rightArmColor],
    ['Left Leg Mesh', appearance.leftLegColor],
    ['Right Leg Mesh', appearance.rightLegColor],
  ];
  for (const [name, color] of colors) {
    const mesh = avatar.getObjectByName(name);
    if (mesh instanceof THREE.Mesh && !Array.isArray(mesh.material)) {
      const material = mesh.material as THREE.MeshLambertMaterial;
      material.color.set(color);
    }
  }
  avatar.userData.femaleBody = appearance.femaleBody;
}

function makeFemaleTorso(material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-0.83, 1);
  shape.lineTo(0.83, 1);
  shape.lineTo(0.76, 0.54);
  shape.lineTo(0.57, 0.08);
  shape.lineTo(0.62, -0.4);
  shape.lineTo(0.91, -1);
  shape.lineTo(-0.91, -1);
  shape.lineTo(-0.62, -0.4);
  shape.lineTo(-0.57, 0.08);
  shape.lineTo(-0.76, 0.54);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.86,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.035,
    bevelThickness: 0.035,
    steps: 1,
  });
  geometry.translate(0, 0, -0.43);
  const torso = new THREE.Mesh(geometry, material);
  torso.name = 'Torso';
  torso.position.set(0, 3, 0);
  return torso;
}

function findRemotePlayerHit(
  start: THREE.Vector3,
  end: THREE.Vector3,
  remotePlayers: Map<string, RemotePlayerVisual>,
): { playerId: string; point: THREE.Vector3; distance: number } | null {
  const segment = end.clone().sub(start);
  const lengthSquared = segment.lengthSq();
  if (lengthSquared < 0.0001) return null;
  let nearest:
    | { playerId: string; point: THREE.Vector3; distance: number }
    | null = null;

  for (const [playerId, visual] of remotePlayers) {
    if (visual.player.state.health <= 0) continue;
    const center = visual.avatar.position.clone().add(new THREE.Vector3(0, 2.5, 0));
    const amount = THREE.MathUtils.clamp(
      center.clone().sub(start).dot(segment) / lengthSquared,
      0,
      1,
    );
    const point = start.clone().addScaledVector(segment, amount);
    if (point.distanceTo(center) > 1.75) continue;
    const distance = point.distanceTo(start);
    if (!nearest || distance < nearest.distance) {
      nearest = { playerId, point, distance };
    }
  }
  return nearest;
}

function makePlayerNameplate(displayName: string, botLevel?: number): THREE.Group {
  const overhead = new THREE.Group();
  overhead.name = 'Player Overhead UI';
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 80;
  const context = canvas.getContext('2d');
  if (context) {
    context.font = 'bold 34px Tahoma, Verdana, sans-serif';
    const rank = botLevel ? `${"★".repeat(Math.max(1, Math.min(6, botLevel)))} ` : "";
    const text = `${rank}${displayName}`.slice(0, 28);
    const width = Math.min(300, context.measureText(text).width + 28);
    context.fillStyle = 'rgba(18, 24, 28, 0.76)';
    context.fillRect((canvas.width - width) / 2, 13, width, 52);
    context.strokeStyle = 'rgba(255,255,255,0.45)';
    context.lineWidth = 2;
    context.strokeRect((canvas.width - width) / 2, 13, width, 52);
    context.fillStyle = '#fff';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, 40, 280);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }),
  );
  sprite.name = 'Player nameplate';
  sprite.position.set(0, 6.1, 0);
  sprite.scale.set(5.8, 1.45, 1);
  overhead.add(sprite);

  // Health is hidden until the character has taken damage. There are no numbers,
  // and the fill stays left-anchored as it shrinks.
  const trackMaterial = new THREE.MeshBasicMaterial({ color: '#14231d', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
  const track = new THREE.Mesh(new RoundedBoxGeometry(2.22, 0.16, 0.035, 3, 0.045), trackMaterial);
  track.name = 'Player Health Bar Track';
  track.position.set(0, 5.27, 0.59);
  track.visible = false;
  overhead.add(track);
  const fillMaterial = new THREE.MeshBasicMaterial({ color: '#6ce889', transparent: true, depthTest: false, depthWrite: false });
  const fill = new THREE.Mesh(new RoundedBoxGeometry(2.08, 0.085, 0.045, 3, 0.035), fillMaterial);
  fill.name = 'Player Health Bar Fill';
  fill.position.set(0, 5.27, 0.625);
  fill.userData.baseWidth = 2.08;
  fill.visible = false;
  overhead.add(fill);
  return overhead;
}

function updatePlayerHealthBar(avatar: THREE.Group, health: number, armor: boolean): void {
  const track = avatar.getObjectByName('Player Health Bar Track');
  const fill = avatar.getObjectByName('Player Health Bar Fill');
  if (!(track instanceof THREE.Mesh) || !(fill instanceof THREE.Mesh)) return;
  const maximum = armor ? 200 : 100;
  const ratio = THREE.MathUtils.clamp(health / maximum, 0, 1);
  const damaged = health < maximum - 0.01 && health > 0;
  track.visible = damaged;
  fill.visible = damaged;
  if (!damaged) return;
  const baseWidth = typeof fill.userData.baseWidth === 'number' ? fill.userData.baseWidth : 2.08;
  fill.scale.x = Math.max(0.001, ratio);
  fill.position.x = -((baseWidth * (1 - ratio)) / 2);
  const material = fill.material;
  if (material instanceof THREE.MeshBasicMaterial) {
    material.color.setHSL(0.015 + ratio * 0.315, 0.78, 0.56);
  }
}

function makeChatBubble(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 440;
  canvas.height = 150;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = 'rgba(0, 0, 0, 0.18)';
    context.beginPath();
    context.roundRect(9, 8, 422, 114, 14);
    context.fill();
    context.fillStyle = '#fff';
    context.strokeStyle = '#303030';
    context.lineWidth = 4;
    context.beginPath();
    context.roundRect(5, 4, 422, 114, 14);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(54, 116);
    context.lineTo(72, 116);
    context.lineTo(55, 140);
    context.closePath();
    context.fill();
    context.stroke();
    context.font = 'bold 25px Tahoma, Verdana, sans-serif';
    context.fillStyle = '#222';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    const words = text.trim().slice(0, 120).split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length > 27 && line) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
      if (lines.length === 2) break;
    }
    if (line && lines.length < 3) lines.push(line);
    lines.slice(0, 3).forEach((content, index) => {
      context.fillText(content, 25, 39 + index * 31, 380);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const bubble = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  bubble.name = 'Chat bubble';
  bubble.position.set(0, 7.15, 0);
  bubble.scale.set(5.1, 1.75, 1);
  return bubble;
}

function disposePlayerAvatar(avatar: THREE.Group): void {
  avatar.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
      object.geometry?.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material instanceof THREE.SpriteMaterial) material.map?.dispose();
        material.dispose();
      }
    }
  });
}

const CATALOG_CLOTHING_COLORS: Record<string, string> = {
  'shirt-miku': '#454953', 'shirt-basic-black': '#202126', 'shirt-basic-white': '#f1f1ed', 'shirt-guest': '#111111',
  'shirt-tuxedo': '#252733', 'shirt-fan': '#673b96', 'shirt-flannel': '#4a2569', 'shirt-lunar-rabbit': '#e6e0ef',
  'shirt-sponge': '#f4f2eb', 'shirt-rich': '#f0c82e', 'shirt-aero': '#eceef0', 'shirt-shedletsky': '#f7f7f3',
  'shirt-ruru': '#ca96c6', 'shirt-vest': '#70459c', 'shirt-shrine-maiden': '#e64b55', 'shirt-bsod': '#1165c8', 'shirt-jumperwho': '#D98986',
  'pants-miku': '#272d36', 'pants-jeans': '#315da1', 'pants-black-jeans': '#20242a', 'pants-guest': '#111111',
  'pants-tuxedo': '#252733', 'pants-sponge': '#9d6a36', 'pants-fan': '#673b96', 'pants-socks-shorts': '#1a1a20',
  'pants-lunar-rabbit': '#332f46', 'pants-rich': '#d7b72b', 'pants-aero': '#e5e7e9', 'pants-shedletsky-short': '#9bc8ed',
  'pants-ruru': '#c58cc2', 'pants-shrine-maiden': '#e1d1d2', 'pants-shedletsky-shorts': '#9bc8ed', 'pants-bsod': '#1165c8', 'pants-jumperwho': '#F1BFCF',
};

const catalogAccessoryColor = (appearance: CatalogAppearance | undefined, itemId: string, fallback: string) => {
  const candidate = appearance?.accessoryColors?.[itemId];
  return typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate) ? candidate : fallback;
};

function makeCatalogFabricTexture(itemId: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const base = CATALOG_CLOTHING_COLORS[itemId] ?? '#4f6072';
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(25,25,30,.48)'; ctx.lineWidth = 7; ctx.strokeRect(4, 4, 248, 248);
  if (itemId.includes('flannel')) {
    ctx.fillStyle = 'rgba(26,14,38,.48)';
    for (let y = 0; y < 256; y += 48) ctx.fillRect(0, y, 256, 16);
    for (let x = 0; x < 256; x += 48) ctx.fillRect(x, 0, 16, 256);
  }
  if (itemId.includes('tuxedo') || itemId === 'shirt-rich') {
    ctx.fillStyle = '#f5f0e7'; ctx.beginPath(); ctx.moveTo(82, 0); ctx.lineTo(128, 60); ctx.lineTo(174, 0); ctx.lineTo(151, 0); ctx.lineTo(128, 29); ctx.lineTo(105, 0); ctx.closePath(); ctx.fill();
    if (itemId === 'shirt-rich') { ctx.fillStyle = '#239a45'; ctx.font = 'bold 29px sans-serif'; for (let y=36;y<250;y+=55) for (let x=14;x<248;x+=78) ctx.fillText('$',x,y); }
  }
  if (itemId.includes('fan')) { ctx.fillStyle = '#f0e9fb'; ctx.font = 'bold 72px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('L', 128, 158); ctx.font = 'bold 16px sans-serif'; ctx.fillText('LARPBLOX', 128, 186); }
  if (itemId.includes('miku')) {
    if (itemId.startsWith('shirt-')) {
      ctx.fillStyle = '#292d36'; ctx.fillRect(42, 0, 172, 30);
      ctx.fillStyle = '#e8e9ec'; ctx.beginPath(); ctx.moveTo(95, 0); ctx.lineTo(128, 52); ctx.lineTo(161, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#26d4d7'; ctx.beginPath(); ctx.moveTo(114, 32); ctx.lineTo(142, 32); ctx.lineTo(155, 164); ctx.lineTo(128, 190); ctx.lineTo(101, 164); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#137f8c'; ctx.fillRect(34, 210, 188, 18); ctx.fillRect(34, 236, 188, 8);
      ctx.fillStyle = '#20c5ca'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('01', 128, 70);
    } else {
      ctx.fillStyle = '#151b24'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = '#22cbd0'; ctx.fillRect(0, 18, 256, 13); ctx.fillRect(0, 230, 256, 16);
      ctx.fillStyle = '#e7f0f1'; ctx.fillRect(34, 52, 188, 5);
    }
  }
  if (itemId.includes('bsod')) { ctx.fillStyle='#e5f4ff'; ctx.font='bold 65px monospace'; ctx.textAlign='center'; ctx.fillText(':(',128,102); ctx.font='12px monospace'; ctx.fillText('LARPBLOX HIT A PROBLEM',128,132); ctx.fillText('ERROR: CROSSROADS',128,151); }
  if (itemId.includes('guest')) { ctx.fillStyle='#f4f4f4'; ctx.font='bold 25px sans-serif'; ctx.textAlign='center'; ctx.fillText('LARPBLOX',128,126); ctx.fillStyle='#8a8a8a'; ctx.fillRect(26,150,204,3); }
  if (itemId.includes('sponge')) {
    if (itemId.startsWith('shirt-')) {
      // SpongeBob's actual clothing layers: white collared shirt and red tie;
      // his yellow sponge body remains the avatar's skin, not a yellow shirt.
      ctx.fillStyle = '#d8d6cf'; ctx.beginPath(); ctx.moveTo(78, 0); ctx.lineTo(128, 43); ctx.lineTo(178, 0); ctx.lineTo(159, 0); ctx.lineTo(128, 23); ctx.lineTo(97, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d62938'; ctx.beginPath(); ctx.moveTo(116, 42); ctx.lineTo(140, 42); ctx.lineTo(146, 68); ctx.lineTo(128, 91); ctx.lineTo(110, 68); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f7f4eb'; ctx.fillRect(0, 220, 256, 36);
    } else {
      ctx.fillStyle = '#7a4b27'; ctx.fillRect(0, 0, 256, 160);
      ctx.fillStyle = '#e3bd5f'; ctx.fillRect(0, 10, 256, 13);
      ctx.fillStyle = '#33251e'; ctx.fillRect(0, 143, 256, 9);
      ctx.fillStyle = '#f5f3ea'; ctx.fillRect(0, 160, 256, 96);
      ctx.fillStyle = '#d72e3b'; ctx.fillRect(0, 176, 256, 8);
      ctx.fillStyle = '#1d4c8a'; ctx.fillRect(0, 192, 256, 8);
    }
  }
  if (itemId.includes('lunar')) { ctx.fillStyle='#f6d5ff'; ctx.font='bold 60px sans-serif';ctx.textAlign='center';ctx.fillText('☾',128,126); }
  if (itemId.includes('ruru')) { ctx.fillStyle='#fff1ff'; ctx.font='bold 54px sans-serif';ctx.textAlign='center';ctx.fillText('♡',128,126); }
  if (itemId.includes('shrine')) { ctx.fillStyle='#f3eee4';ctx.fillRect(112,0,32,256);ctx.fillStyle='#bb2c37';ctx.fillRect(0,184,256,72);ctx.fillStyle='#e9d2a9';ctx.fillRect(74,184,108,72); }
  if (itemId.includes('shedletsky') && itemId.startsWith('shirt-')) {
    ctx.fillStyle = '#111111'; ctx.textAlign = 'center'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('I', 65, 86);
    ctx.fillStyle = '#e62d3f'; ctx.font = 'bold 45px sans-serif'; ctx.fillText('♥', 128, 90);
    ctx.fillStyle = '#111111'; ctx.font = 'bold 17px sans-serif'; ctx.fillText('FRIED CHICKEN', 128, 122);
  }
  if (itemId.includes('shedletsky') && itemId.startsWith('pants-')) {
    ctx.fillStyle = 'rgba(235,248,255,.6)'; ctx.fillRect(18, 24, 220, 5); ctx.fillRect(18, 228, 220, 5);
  }
  if (itemId.includes('aero')) { ctx.fillStyle='#313942';ctx.font='bold 24px sans-serif';ctx.textAlign='center';ctx.fillText('AERO',128,132); }
  if (itemId === 'shirt-jumperwho') {
    // JumperWho's salmon sweater with a clear yellow neck bow.
    ctx.fillStyle = '#BE7472'; ctx.fillRect(0, 222, 256, 34);
    ctx.fillStyle = '#F4D44D'; ctx.beginPath(); ctx.ellipse(103, 44, 20, 14, -0.45, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(153, 44, 20, 14, 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(121, 34, 14, 22);
    ctx.strokeStyle = '#D9A09C'; ctx.lineWidth = 4;
    for (let x = 0; x < 256; x += 13) { ctx.beginPath(); ctx.moveTo(x, 228); ctx.lineTo(x, 254); ctx.stroke(); }
  }
  if (itemId === 'pants-jumperwho') {
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 9;
    [[48,84,70,108],[168,145,192,174],[83,198,103,218]].forEach(([x1,y1,x2,y2]) => { ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); });
    ctx.strokeStyle = 'rgba(177,111,137,.85)'; ctx.lineWidth = 3;
    [[42,80,65,104],[162,141,186,170],[78,194,98,214]].forEach(([x1,y1,x2,y2]) => { ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); });
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(20, 18, 216, 4);
  }
  if (itemId.includes('jeans')) { ctx.fillStyle='rgba(255,255,255,.18)';ctx.fillRect(124,0,7,256);ctx.fillRect(0,30,256,5); }
  if (itemId.includes('socks-shorts')) { ctx.fillStyle='#f3f3ed';ctx.fillRect(22,128,212,128);ctx.fillStyle='#191920';ctx.fillRect(22,128,212,48); }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function makeCatalogFaceTexture(itemId: string): THREE.CanvasTexture {
  // Redrawn for Update 1.7: every face now looks like the emoticon it is named after (see catalogModels.ts).
  return makeEmoticonFaceTexture(itemId);
}

function disposeCatalogObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry);
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of objectMaterials) {
        materials.add(material);
        const map = (material as THREE.MeshBasicMaterial).map;
        if (map && map.userData.larpbloxSharedAssetTexture !== true) textures.add(map);
      }
    }
  });
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
}

function removeCatalogOverlay(parent: THREE.Object3D, name: string): void {
  const overlay = parent.getObjectByName(name);
  if (!overlay || !overlay.parent) return;
  disposeCatalogObject(overlay);
  overlay.parent.remove(overlay);
}

type ClassicPanelRect = { x: number; y: number; width: number; height: number };
type ClassicBoxPanels = {
  positiveX: ClassicPanelRect;
  negativeX: ClassicPanelRect;
  top: ClassicPanelRect;
  bottom: ClassicPanelRect;
  front: ClassicPanelRect;
  back: ClassicPanelRect;
};

// Preserve the user's earlier real-classic-shirt test as part of the shared avatar pipeline.
const CLASSIC_ATLAS_SIZE = { width: 585, height: 559 } as const;
const CLASSIC_TORSO_PANELS: ClassicBoxPanels = {
  positiveX: { x: 361, y: 74, width: 64, height: 128 },
  negativeX: { x: 165, y: 74, width: 64, height: 128 },
  top: { x: 231, y: 8, width: 128, height: 64 },
  bottom: { x: 231, y: 204, width: 128, height: 64 },
  front: { x: 231, y: 74, width: 128, height: 128 },
  back: { x: 427, y: 74, width: 128, height: 128 },
};
const CLASSIC_ARM_PANELS: Record<'Left Arm' | 'Right Arm', ClassicBoxPanels> = {
  // Classic templates lay out the right arm as L / B / R / F at x=19/85/151/217.
  // The avatar's right arm sits at negative X, so its +X surface is the inner (L) side.
  // The left arm uses F / L / B / R at x=308/374/440/506.
  'Right Arm': {
    positiveX: { x: 19, y: 355, width: 64, height: 128 },
    negativeX: { x: 151, y: 355, width: 64, height: 128 },
    top: { x: 217, y: 289, width: 64, height: 64 },
    bottom: { x: 217, y: 485, width: 64, height: 64 },
    front: { x: 217, y: 355, width: 64, height: 128 },
    back: { x: 85, y: 355, width: 64, height: 128 },
  },
  'Left Arm': {
    positiveX: { x: 374, y: 355, width: 64, height: 128 },
    negativeX: { x: 506, y: 355, width: 64, height: 128 },
    top: { x: 308, y: 289, width: 64, height: 64 },
    bottom: { x: 308, y: 485, width: 64, height: 64 },
    front: { x: 308, y: 355, width: 64, height: 128 },
    back: { x: 440, y: 355, width: 64, height: 128 },
  },
};
const classicClothingBaseTextures = new Map<string, THREE.Texture>();
function getClassicClothingBaseTexture(url: string): THREE.Texture {
  const assetUrl = publicAssetUrl(url);
  const existing = classicClothingBaseTextures.get(assetUrl);
  if (existing) return existing;
  const texture = new THREE.TextureLoader().load(
    assetUrl,
    (loaded) => { loaded.colorSpace = THREE.SRGBColorSpace; loaded.anisotropy = 8; loaded.needsUpdate = true; },
    undefined,
    (error) => console.error(`[Larpblox] Could not load classic clothing texture ${assetUrl}`, error),
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.userData.larpbloxSharedAssetTexture = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  classicClothingBaseTextures.set(assetUrl, texture);
  return texture;
}
const CLASSIC_ASSET_URL_BY_ITEM: Record<string, string> = {
  'shirt-miku': '/game/clothing/hatsune-miku-shirt.png',
  'shirt-aero': '/game/clothing/Aeropostale-Shirt.png',
  'shirt-basic-black': '/game/clothing/Basic-Black-Shirt.png',
  'shirt-basic-white': '/game/clothing/Basic-White-Shirt.png',
  'shirt-guest': '/game/clothing/Larpblox-Guest-Shirt.png',
  'shirt-tuxedo': '/game/clothing/Tuxedo-Shirt.png',
  'shirt-fan': '/game/clothing/Larpblox-Fan-Shirt.png',
  'shirt-flannel': '/game/clothing/Larpblox-Flannel-Shirt.png',
  'shirt-lunar-rabbit': '/game/clothing/Lunar-Rabbit-Shirt.png',
  'shirt-sponge': '/game/clothing/Spongebob-Shirt.png',
  'shirt-rich': '/game/clothing/IHMAWTF-Shirt.png',
  'shirt-shedletsky': '/game/clothing/Shedletsky-Shirt.png',
  'shirt-ruru': '/game/clothing/Ruru-Chan-Sweater-Shirt.png',
  'shirt-vest': '/game/clothing/Larpblox-Vest-Shirt.png',
  'shirt-shrine-maiden': '/game/clothing/Shrine-Maiden-Shirt.png',
  'shirt-bsod': '/game/clothing/BSOD-Shirt.png',
  'shirt-jumperwho': '/game/clothing/Jumperwho-Shirt.png',
  'pants-miku': '/game/clothing/Hatsune-Miku-Pants.png',
  'pants-jeans': '/game/clothing/Basic-Jeans.png',
  'pants-black-jeans': '/game/clothing/Black-Jeans.png',
  'pants-guest': '/game/clothing/Larpblox-Guest-Pants.png',
  'pants-tuxedo': '/game/clothing/Tuxedo-Pants.png',
  'pants-sponge': '/game/clothing/Spongebob-Pants.png',
  'pants-fan': '/game/clothing/Larpblox-Fan-Pants.png',
  'pants-socks-shorts': '/game/clothing/Black-Shorts-Shoes-LongSocks-Pants.png',
  'pants-lunar-rabbit': '/game/clothing/Lunar-Rabbit-Pants.png',
  'pants-rich': '/game/clothing/IHMAWTF-Pants.png',
  'pants-aero': '/game/clothing/Aeropostale-Pants.png',
  'pants-ruru': '/game/clothing/Ruru-Chan-Pants.png',
  'pants-shrine-maiden': '/game/clothing/Shrine-Maiden-Pants.png',
  'pants-shedletsky-shorts': '/game/clothing/Shedletsky-Shorts.png',
  // Backward compatibility for profiles that still reference the retired duplicate ID.
  'pants-shedletsky-short': '/game/clothing/Shedletsky-Shorts.png',
  'pants-bsod': '/game/clothing/BSOD-Pants.png',
  'pants-jumperwho': '/game/clothing/Jumperwho-Pants.png',
  // Update 1.7 part 2b imports (file name = item id)
  'shirt-2009-yellow-dc-skater-hoodie': '/game/clothing/shirt-2009-yellow-dc-skater-hoodie.png',
  'shirt-blue-and-black-motorcycle': '/game/clothing/shirt-blue-and-black-motorcycle.png',
  'shirt-bomber-jacket': '/game/clothing/shirt-bomber-jacket.png',
  'shirt-cute-rabbit-shirt': '/game/clothing/shirt-cute-rabbit-shirt.png',
  'shirt-cute-white-dress': '/game/clothing/shirt-cute-white-dress.png',
  'shirt-final-destination-shirt': '/game/clothing/shirt-final-destination-shirt.png',
  'shirt-footnotes-gd': '/game/clothing/shirt-footnotes-gd.png',
  'shirt-game-theory-hoodie': '/game/clothing/shirt-game-theory-hoodie.png',
  'shirt-green-sweater-x-biege-dress': '/game/clothing/shirt-green-sweater-x-biege-dress.png',
  'shirt-loners-tie-shirt': '/game/clothing/shirt-loners-tie-shirt.png',
  'shirt-mountain-dew-top': '/game/clothing/shirt-mountain-dew-top.png',
  'shirt-pizza-guy-shirt': '/game/clothing/shirt-pizza-guy-shirt.png',
  'shirt-sans-sweater': '/game/clothing/shirt-sans-sweater.png',
  'shirt-sk4t0r-top': '/game/clothing/shirt-sk4t0r-top.png',
  'shirt-spring-storm-sweater': '/game/clothing/shirt-spring-storm-sweater.png',
  'shirt-team-gubby': '/game/clothing/shirt-team-gubby.png',
  'shirt-template-shirt': '/game/clothing/shirt-template-shirt.png',
  'shirt-troll-level-shirt': '/game/clothing/shirt-troll-level-shirt.png',
  'shirt-vibe-guy-sweater': '/game/clothing/shirt-vibe-guy-sweater.png',
  'shirt-egoism-is-when-guy-say-no': '/game/clothing/shirt-egoism-is-when-guy-say-no.png',
  'shirt-ipwn': '/game/clothing/shirt-ipwn.png',
  'shirt-silly': '/game/clothing/shirt-silly.png',
  'pants-brandons-skater-pants': '/game/clothing/pants-brandons-skater-pants.png',
  'pants-final-destination-pants': '/game/clothing/pants-final-destination-pants.png',
  'pants-grunge-winter-pants': '/game/clothing/pants-grunge-winter-pants.png',
  'pants-pizza-guy-pants': '/game/clothing/pants-pizza-guy-pants.png',
  'pants-sans-shorts': '/game/clothing/pants-sans-shorts.png',
  'pants-spring-storm-pants': '/game/clothing/pants-spring-storm-pants.png',
  'pants-template-pants': '/game/clothing/pants-template-pants.png',
  'pants-troll-level-pants': '/game/clothing/pants-troll-level-pants.png',
  'pants-vibe-guy-pants': '/game/clothing/pants-vibe-guy-pants.png',
};
/** T-shirts are standalone graphics drawn on the front of the torso, above the shirt. */
const TSHIRT_URL_BY_ITEM: Record<string, string> = {
  'tshirt-angry-face': '/game/clothing/tshirt-angry-face.png',
  'tshirt-bloxxer': '/game/clothing/tshirt-bloxxer.png',
  'tshirt-doggie-gd': '/game/clothing/tshirt-doggie-gd.png',
  'tshirt-mmmmmm-hot-dogs': '/game/clothing/tshirt-mmmmmm-hot-dogs.png',
  'tshirt-money': '/game/clothing/tshirt-money.png',
  'tshirt-osaka': '/game/clothing/tshirt-osaka.png',
};
const CLASSIC_LOWER_BODY_PANELS: Record<'Left Leg' | 'Right Leg', ClassicBoxPanels> = {
  'Right Leg': CLASSIC_ARM_PANELS['Right Arm'],
  'Left Leg': CLASSIC_ARM_PANELS['Left Arm'],
};
function classicAssetForItem(itemId: string, slot: 'shirt' | 'pants'): string | null {
  if ((slot === 'shirt' && itemId.startsWith('shirt-')) || (slot === 'pants' && itemId.startsWith('pants-'))) {
    return CLASSIC_ASSET_URL_BY_ITEM[itemId] ?? null;
  }
  return null;
}
function makeClassicClothingBox(
  size: [number, number, number], url: string, panels: ClassicBoxPanels, name: string,
): THREE.Mesh {
  // Atlas images are shared between avatars; each mesh remaps its own UVs instead
  // of making six GPU texture copies for each body part.
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  // BufferGeometry BoxGeometry has four UV vertices per face in +X,-X,+Y,-Y,+Z,-Z order.
  const rects = [panels.positiveX, panels.negativeX, panels.top, panels.bottom, panels.front, panels.back];
  for (let face = 0; face < rects.length; face += 1) {
    const rawRect = rects[face]!;
    // Crop a 1.5 px safety inset inside each garment panel. The classic atlas has
    // dark guide/border pixels on panel edges; sampling them makes thin template
    // lines appear on the avatar, especially when limbs rotate.
    const inset = 1.5;
    const rect = { x: rawRect.x + inset, y: rawRect.y + inset, width: rawRect.width - inset * 2, height: rawRect.height - inset * 2 };
    for (let corner = 0; corner < 4; corner += 1) {
      const index = face * 4 + corner;
      const u = uv.getX(index);
      const v = uv.getY(index);
      uv.setXY(
        index,
        (rect.x + u * rect.width) / CLASSIC_ATLAS_SIZE.width,
        1 - (rect.y + rect.height) / CLASSIC_ATLAS_SIZE.height + v * rect.height / CLASSIC_ATLAS_SIZE.height,
      );
    }
  }
  uv.needsUpdate = true;
  // Cut-out (alpha test) rather than blended transparency: no sorting and far less overdraw on every worn garment.
  const material = new THREE.MeshLambertMaterial({ map: getClassicClothingBaseTexture(url), alphaTest: 0.4, side: THREE.FrontSide });
  material.name = `Classic clothing atlas ${url.split('/').pop()}`;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeClassicFemaleTorsoGarment(baseTorso: THREE.Mesh, url: string, name: string): THREE.Mesh {
  // Preserve the tapered female torso silhouette instead of hiding it beneath a cube.
  // Project the same classic-clothing atlas panels according to each surface normal.
  let geometry = baseTorso.geometry.clone();
  if (geometry.index) geometry = geometry.toNonIndexed();
  geometry.scale(1.035, 1.035, 1.045);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const minX = bounds.min.x, maxX = bounds.max.x;
  const minY = bounds.min.y, maxY = bounds.max.y;
  const minZ = bounds.min.z, maxZ = bounds.max.z;
  const spanX = Math.max(0.001, maxX - minX);
  const spanY = Math.max(0.001, maxY - minY);
  const spanZ = Math.max(0.001, maxZ - minZ);
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i);
    let panel: ClassicBoxPanels[keyof ClassicBoxPanels];
    let u: number, v: number;
    const xNorm = THREE.MathUtils.clamp((x - minX) / spanX, 0, 1);
    const yNorm = THREE.MathUtils.clamp((y - minY) / spanY, 0, 1);
    const zNorm = THREE.MathUtils.clamp((z - minZ) / spanZ, 0, 1);
    if (Math.abs(nz) >= Math.abs(nx) && Math.abs(nz) >= Math.abs(ny)) {
      panel = nz >= 0 ? CLASSIC_TORSO_PANELS.front : CLASSIC_TORSO_PANELS.back;
      u = nz >= 0 ? xNorm : 1 - xNorm;
      v = yNorm;
    } else if (Math.abs(nx) >= Math.abs(ny)) {
      panel = nx >= 0 ? CLASSIC_TORSO_PANELS.positiveX : CLASSIC_TORSO_PANELS.negativeX;
      u = nx >= 0 ? zNorm : 1 - zNorm;
      v = yNorm;
    } else {
      panel = ny >= 0 ? CLASSIC_TORSO_PANELS.top : CLASSIC_TORSO_PANELS.bottom;
      u = ny >= 0 ? xNorm : 1 - xNorm;
      v = ny >= 0 ? 1 - zNorm : zNorm;
    }
    uv[i * 2] = (panel.x + u * panel.width) / CLASSIC_ATLAS_SIZE.width;
    uv[i * 2 + 1] = 1 - (panel.y + panel.height) / CLASSIC_ATLAS_SIZE.height + v * panel.height / CLASSIC_ATLAS_SIZE.height;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const material = new THREE.MeshLambertMaterial({ map: getClassicClothingBaseTexture(url), transparent: true, alphaTest: 0.025, side: THREE.DoubleSide });
  material.name = `Classic female clothing atlas ${url.split('/').pop()}`;
  const garment = new THREE.Mesh(geometry, material);
  garment.name = name;
  garment.position.copy(baseTorso.position);
  garment.rotation.copy(baseTorso.rotation);
  garment.scale.copy(baseTorso.scale);
  garment.castShadow = true;
  garment.receiveShadow = true;
  return garment;
}

function addLimbClothing(
  limb: THREE.Object3D | undefined,
  itemId: string,
  slot: 'shirt' | 'pants',
  label: string,
): void {
  if (!limb) return;
  const overlayName = `Catalog ${slot} overlay ${label}`;
  const group = new THREE.Group();
  group.name = overlayName;
  const classicUrl = classicAssetForItem(itemId, slot);
  const panels = slot === 'shirt'
    ? (label === 'Left Arm' || label === 'Right Arm' ? CLASSIC_ARM_PANELS[label] : CLASSIC_TORSO_PANELS)
    : (label === 'Left Leg' || label === 'Right Leg' ? CLASSIC_LOWER_BODY_PANELS[label] : null);
  if (classicUrl && panels && (label === 'Left Arm' || label === 'Right Arm' || label === 'Left Leg' || label === 'Right Leg')) {
    const garment = makeClassicClothingBox([1.045, 2.045, 1.045], classicUrl, panels, `${overlayName} classic UV garment`);
    garment.position.set(0, -1, 0);
    group.add(garment);
    limb.add(group);
    return;
  }
  const shedletskyShorts = slot === 'pants' && (itemId === 'pants-shedletsky-shorts' || itemId === 'pants-shedletsky-short');
  const color = slot === 'pants' && itemId === 'pants-sponge' ? '#f5f3ec'
    : slot === 'shirt' && itemId === 'shirt-shrine-maiden' ? '#f3efe6'
    : slot === 'shirt' && itemId === 'shirt-sponge' ? '#f4f2eb'
    : slot === 'shirt' && itemId === 'shirt-shedletsky' ? '#f7f7f3'
    : slot === 'shirt' && itemId === 'shirt-miku' ? '#252a34'
    : (CATALOG_CLOTHING_COLORS[itemId] ?? '#4f6072');
  const baseMaterial = new THREE.MeshLambertMaterial({ color });
  if (shedletskyShorts) {
    // These are shorts, not full trousers: leave the player's lower legs visible.
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(1.045, 0.74, 1.045), baseMaterial);
    shorts.name = `${overlayName} cropped blue shorts`;
    shorts.position.set(0, -0.36, 0); shorts.castShadow = true; shorts.receiveShadow = true; group.add(shorts);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.71), new THREE.MeshBasicMaterial({ map: makeCatalogFabricTexture(itemId), side: THREE.DoubleSide }));
    front.name = `${overlayName} shorts front`; front.position.set(0, -0.36, 0.528); group.add(front);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.71), new THREE.MeshBasicMaterial({ map: makeCatalogFabricTexture(itemId), side: THREE.DoubleSide }));
    back.name = `${overlayName} shorts back`; back.position.set(0, -0.36, -0.528); back.rotation.y = Math.PI; group.add(back);
    limb.add(group);
    return;
  }
  const shell = new THREE.Mesh(new THREE.BoxGeometry(1.035, 2.035, 1.035), baseMaterial);
  shell.name = `${overlayName} full garment shell`;
  shell.position.set(0, -1, 0);
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);
  if (slot === 'shirt' && itemId === 'shirt-miku') {
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(1.045, 0.14, 1.045), new THREE.MeshLambertMaterial({ color: '#22cbd0' }));
    cuff.name = `${overlayName} teal sleeve cuff`; cuff.position.set(0, -1.82, 0); group.add(cuff);
  }
  if (slot === 'shirt' && itemId === 'shirt-shrine-maiden') {
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(1.045, 0.15, 1.045), new THREE.MeshLambertMaterial({ color: '#d73e4d' }));
    cuff.name = `${overlayName} red shrine sleeve cuff`; cuff.position.set(0, -1.82, 0); group.add(cuff);
  }
  if (slot === 'pants' && itemId === 'pants-sponge') {
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(1.045, 0.72, 1.045), new THREE.MeshLambertMaterial({ color: '#9d6a36' }));
    shorts.name = `${overlayName} brown shorts wrap`;
    shorts.position.set(0, -0.35, 0);
    shorts.castShadow = true; shorts.receiveShadow = true; group.add(shorts);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.1, 1.05), new THREE.MeshLambertMaterial({ color: '#3b3027' }));
    belt.name = `${overlayName} shorts belt`; belt.position.set(0, -0.73, 0); group.add(belt);
  }

  const plainSleeveShirt = slot === 'shirt' && ['shirt-miku','shirt-shrine-maiden','shirt-sponge','shirt-shedletsky','shirt-jumperwho'].includes(itemId);
  if (!plainSleeveShirt) {
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.98),
      new THREE.MeshBasicMaterial({ map: makeCatalogFabricTexture(itemId), side: THREE.DoubleSide }),
    );
    front.name = `${overlayName} front fabric`;
    front.position.set(0, -1, 0.522);
    group.add(front);

    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(1.0, 1.98),
      new THREE.MeshBasicMaterial({ map: makeCatalogFabricTexture(itemId), side: THREE.DoubleSide }),
    );
    back.name = `${overlayName} back fabric`;
    back.position.set(0, -1, -0.522);
    back.rotation.y = Math.PI;
    group.add(back);
  }

  if (slot === 'pants' && (itemId === 'pants-jumperwho' || itemId === 'pants-sponge')) {
    const shoeColor = itemId === 'pants-jumperwho' ? '#f8f8f4' : '#17191d';
    const shoes = new THREE.Mesh(
      new THREE.BoxGeometry(1.045, 0.24, 1.08),
      new THREE.MeshLambertMaterial({ color: shoeColor }),
    );
    shoes.name = itemId === 'pants-jumperwho' ? `${overlayName} white shoes` : `${overlayName} black shoes`;
    shoes.position.set(0, -1.88, 0.015);
    shoes.castShadow = true;
    shoes.receiveShadow = true;
    group.add(shoes);
  }
  limb.add(group);
}

function catalogIds(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
  return typeof value === 'string' && value.length > 0 ? [value] : [];
}

function makeRoundedHeadFaceGeometry(width = 0.83, height = 0.58): THREE.BufferGeometry {
  // A UV-preserving curved panel that hugs the front of the rounded 1x1x1 head.
  // Using a custom grid keeps the left/right eye placement unmirrored, unlike a
  // partial CylinderGeometry whose generated U direction is easy to reverse.
  const segments = 32;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= 1; row += 1) {
    const y = (row - 0.5) * height;
    for (let column = 0; column <= segments; column += 1) {
      const u = column / segments;
      const x = (u - 0.5) * width;
      const z = Math.sqrt(Math.max(0, 0.25 - x * x)) + 0.009;
      positions.push(x, y, z);
      uvs.push(u, row);
    }
  }
  for (let column = 0; column < segments; column += 1) {
    const topLeft = column;
    const topRight = column + 1;
    const bottomLeft = segments + 1 + column;
    const bottomRight = bottomLeft + 1;
    indices.push(topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function applyCatalogAppearance(avatar: THREE.Group, look?: CatalogAppearance): void {
  const old = avatar.getObjectByName('Catalog Cosmetics');
  if (old) {
    disposeCatalogObject(old);
    avatar.remove(old);
  }
  // Garments live on limb pivots so the sleeves/trousers follow the animation and
  // are replaced cleanly whenever a player changes outfit.
  for (const name of ['Left Arm', 'Right Arm', 'Left Leg', 'Right Leg']) {
    const limb = avatar.getObjectByName(name);
    if (limb) {
      removeCatalogOverlay(limb, `Catalog shirt overlay ${name}`);
      removeCatalogOverlay(limb, `Catalog pants overlay ${name}`);
    }
  }
  const baseHead = avatar.getObjectByName('Head');
  if (baseHead instanceof THREE.Mesh) {
    baseHead.visible = true;
    const headId = typeof look?.equipped?.head === 'string' ? look.equipped.head : 'head-pill';
    const desiredShape = headId === 'head-pyramid' ? 'pyramid' : headId === 'head-sphere' ? 'sphere' : headId === 'head-big' ? 'big' : headId === 'head-peabrain' ? 'peabrain' : headId === 'head-rhombid' ? 'rhombid' : headId === 'head-square' ? 'square' : 'rounded-cylinder';
    if (baseHead.userData.catalogHeadShape !== desiredShape) {
      baseHead.geometry.dispose();
      baseHead.geometry = desiredShape === 'pyramid'
        ? makePyramidHeadGeometry()
        : desiredShape === 'sphere'
        ? new THREE.SphereGeometry(0.5, 24, 18)
        : desiredShape === 'big' || desiredShape === 'peabrain'
          // Big Head and Peabrain keep the rounded pill head (just scaled) instead of a blocky cube.
          ? (() => { const pill = makeRoundedCylinderHeadGeometry(); const factor = desiredShape === 'big' ? 2 : 0.5; pill.scale(factor, factor, factor); return pill; })()
            : desiredShape === 'rhombid'
              ? new THREE.OctahedronGeometry(0.68, 0)
              : desiredShape === 'square'
                ? new THREE.BoxGeometry(1, 1, 1)
                : makeRoundedCylinderHeadGeometry();
      baseHead.userData.catalogHeadShape = desiredShape;
    }
  }
  const defaultFace = avatar.getObjectByName('Face');
  if (defaultFace) {
    defaultFace.visible = !look?.equipped?.face;
    // The default face sits on the head centre, so scaling it with the head keeps it on the surface.
    defaultFace.scale.setScalar(look?.equipped?.head === 'head-big' ? 2 : look?.equipped?.head === 'head-peabrain' ? 0.5 : 1);
    const squareHead = look?.equipped?.head === 'head-square';
    for (const child of defaultFace.children) {
      if (child.name === 'Default Face Eye' && typeof child.userData.roundedFaceZ === 'number') {
        child.position.z = squareHead ? 0.512 : child.userData.roundedFaceZ;
      } else if (child.name === 'Default Face Mouth' && child instanceof THREE.Mesh) {
        const position = child.geometry.getAttribute('position') as THREE.BufferAttribute;
        const roundedZ = child.userData.roundedFaceZ as number[] | undefined;
        if (roundedZ && roundedZ.length === position.count) {
          for (let index = 0; index < position.count; index += 1) position.setZ(index, squareHead ? 0.512 : roundedZ[index]!);
          position.needsUpdate = true;
          child.geometry.computeVertexNormals();
        }
      }
    }
  }
  if (!look) {
    avatar.userData.catalogPropellers = [];
    return;
  }
  const group = new THREE.Group(); group.name = 'Catalog Cosmetics'; avatar.add(group);
  const propellerParts: THREE.Group[] = [];
  avatar.userData.catalogPropellers = propellerParts;
  const equipped = look.equipped ?? {};
  const makeMat = (color: string | number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
  const addMesh = (name:string, geometry:THREE.BufferGeometry, color:string|number, pos:[number,number,number], scale?:[number,number,number]) => {
    const mesh = new THREE.Mesh(geometry, makeMat(color)); mesh.name=name; mesh.position.set(...pos); if(scale)mesh.scale.set(...scale); mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  };
  const avatarPartColor = (name: string, fallback: string): string => {
    const part = avatar.getObjectByName(name);
    if (!(part instanceof THREE.Mesh)) return fallback;
    const material = Array.isArray(part.material) ? part.material[0] : part.material;
    if (!material || !(material as THREE.MeshStandardMaterial).color) return fallback;
    return `#${(material as THREE.MeshStandardMaterial).color.getHexString()}`;
  };
  const shirtId = equipped.shirt;
  if (shirtId) {
    const classicUrl = classicAssetForItem(shirtId, 'shirt');
    if (classicUrl) {
      // A closed atlas-mapped garment covers front, back, both sides, shoulders, and bottom.
      // Keep a slightly closer shell for the tapered female torso to avoid excessive overhang.
      const femaleBody = avatar.userData.femaleBody === true;
      const baseTorso = avatar.getObjectByName('Torso');
      const torsoGarment = femaleBody && baseTorso instanceof THREE.Mesh
        ? makeClassicFemaleTorsoGarment(baseTorso, classicUrl, `Catalog Shirt ${shirtId} Classic UV Female Torso`)
        : makeClassicClothingBox([2.045, 2.045, 1.045], classicUrl, CLASSIC_TORSO_PANELS, `Catalog Shirt ${shirtId} Classic UV Torso`);
      if (!(femaleBody && baseTorso instanceof THREE.Mesh)) torsoGarment.position.set(0, 3, 0);
      group.add(torsoGarment);
    } else {
      const shirtColor = CATALOG_CLOTHING_COLORS[shirtId] ?? '#4f6072';
      addMesh('Catalog Shirt Full Torso Shell', new THREE.BoxGeometry(2.035, 2.035, 1.035), shirtColor, [0, 3, 0]);
      const torsoFront = new THREE.Mesh(new THREE.PlaneGeometry(1.99, 1.985), new THREE.MeshBasicMaterial({ map: makeCatalogFabricTexture(shirtId), side: THREE.DoubleSide }));
      torsoFront.name = 'Catalog Shirt Torso Front'; torsoFront.position.set(0, 3, 0.522); group.add(torsoFront);
      const torsoBack = new THREE.Mesh(new THREE.PlaneGeometry(1.99, 1.985), new THREE.MeshBasicMaterial({ map: makeCatalogFabricTexture(shirtId), side: THREE.DoubleSide }));
      torsoBack.name = 'Catalog Shirt Torso Back'; torsoBack.position.set(0, 3, -0.522); torsoBack.rotation.y = Math.PI; group.add(torsoBack);
    }
    addLimbClothing(avatar.getObjectByName('Left Arm'), shirtId, 'shirt', 'Left Arm');
    addLimbClothing(avatar.getObjectByName('Right Arm'), shirtId, 'shirt', 'Right Arm');
  }
  const pantsId = equipped.pants;
  if (pantsId) {
    addLimbClothing(avatar.getObjectByName('Left Leg'), pantsId, 'pants', 'Left Leg');
    addLimbClothing(avatar.getObjectByName('Right Leg'), pantsId, 'pants', 'Right Leg');
  }
  const tshirtUrl = equipped.tshirt ? TSHIRT_URL_BY_ITEM[equipped.tshirt] : undefined;
  if (tshirtUrl) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 1.85),
      new THREE.MeshLambertMaterial({ map: getClassicClothingBaseTexture(tshirtUrl), transparent: true, alphaTest: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    decal.name = `Catalog T-Shirt ${equipped.tshirt}`;
    decal.position.set(0, 3, avatar.userData.femaleBody === true ? 0.56 : 0.535);
    group.add(decal);
  }
  const faceId = equipped.face ?? (equipped.head === 'head-pyramid' ? 'face-default' : null);
  const hatIds = catalogIds(equipped.hat).slice(0, 3);
  const isHerobrineHead = hatIds.includes('hat-herobrine-head');
  const isHeadless = equipped.head === 'headless-head';
  if (faceId && !isHerobrineHead && !isHeadless) {
    const squareHead = ['head-square', 'head-rhombid', 'head-pyramid'].includes(String(equipped.head ?? 'head-pill'));
    const faceScale = equipped.head === 'head-big' ? 2 : equipped.head === 'head-peabrain' ? 0.5 : equipped.head === 'head-rhombid' ? 1.1 : 1;
    const faceGeometry = squareHead
      ? new THREE.PlaneGeometry(0.83, 0.58)
      : makeRoundedHeadFaceGeometry(0.83, 0.58);
    const face = new THREE.Mesh(faceGeometry,new THREE.MeshBasicMaterial({map:makeCatalogFaceTexture(faceId),transparent:true,side:THREE.DoubleSide,depthWrite:false}));
    face.name='Catalog Face';
    face.position.set(0,4.5,squareHead ? (equipped.head === 'head-big' ? 1.016 : equipped.head === 'head-peabrain' ? 0.26 : equipped.head === 'head-rhombid' ? 0.56 : 0.516) : 0);
    face.scale.setScalar(faceScale);
    if (equipped.head === 'head-pyramid') { face.position.set(0, 4.34, 0.3); face.rotation.x = -0.43; face.scale.setScalar(0.62); }
    group.add(face);
  }
  if (baseHead) baseHead.visible = !isHerobrineHead && !isHeadless;
  if (defaultFace) defaultFace.visible = !faceId && !isHerobrineHead && !isHeadless;
  // Update 1.7 part 2: hand-built models for every hat, hair, front, back, waist and shoulder accessory.
  // Anything the new module does not know about falls through to the legacy builders below.
  const handledAccessories = buildCatalogAccessories(
    { group, color: (itemId, fallback) => catalogAccessoryColor(look, itemId, fallback), propellers: propellerParts },
    { hats: hatIds, hair: catalogIds(equipped.hair).slice(0, 3), front: catalogIds(equipped.front).slice(0, 2), back: catalogIds(equipped.back).slice(0, 2), waist: catalogIds(equipped.waist).slice(0, 2), shoulder: catalogIds(equipped.shoulder).slice(0, 2) },
  );
  for (const hatId of hatIds) {
    if (handledAccessories.has(hatId)) continue;
    const color = catalogAccessoryColor(look,hatId,({ 'hat-tophat':'#292929','hat-fedora':'#6a422b','hat-crown':'#e3bd39','hat-cone':'#ff6a00','hat-pot':'#787e80','hat-bunny-ears':'#ffffff','hat-shrine-bow':'#d73544','hat-rich':'#f2cf2b','hat-floppy-bow':'#6b513b','hat-censor':'#08090a','hat-clockwork-shades':'#1d252e','hat-deer-horns':'#8a5d3a','hat-pink-princess':'#ee9dc9','hat-jumperwho-glasses':'#292c34','hat-nurse':'#f8f8f2','hat-cat-ears':'#25232a','hat-apple':'#dc282c','hat-hunter-snow-cap':'#597b5e','hat-chessboard':'#17191c','hat-winter-cap':'#4B83C3','hat-propeller':'#dfb92f','hat-teapot':'#f2eee4' } as Record<string,string>)[hatId] ?? '#8156a7');
    if (hatId === 'hat-herobrine-head') {
      // A blocky Steve-sized head accessory with pale square eyes and dark hair.
      const skin = new THREE.MeshStandardMaterial({ color: '#d2b48c', roughness: 0.9 });
      const hair = new THREE.MeshStandardMaterial({ color: '#2b2827', roughness: 0.94 });
      const faceCanvas = document.createElement('canvas'); faceCanvas.width = 128; faceCanvas.height = 128;
      const faceCtx = faceCanvas.getContext('2d');
      if (faceCtx) {
        faceCtx.fillStyle = '#d2b48c'; faceCtx.fillRect(0, 0, 128, 128);
        faceCtx.fillStyle = '#2b2827'; faceCtx.fillRect(0, 0, 128, 22);
        faceCtx.fillStyle = '#ffffff'; faceCtx.fillRect(24, 51, 28, 18); faceCtx.fillRect(76, 51, 28, 18);
        faceCtx.fillStyle = '#111111'; faceCtx.fillRect(32, 54, 10, 13); faceCtx.fillRect(84, 54, 10, 13);
        faceCtx.fillStyle = '#3b3029'; faceCtx.fillRect(53, 83, 22, 6);
      }
      const faceTex = new THREE.CanvasTexture(faceCanvas); faceTex.colorSpace = THREE.SRGBColorSpace;
      const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.95 });
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.12, 1.12), [skin, skin, hair, skin, faceMat, hair]);
      head.name = 'Catalog Herobrine Reward Head'; head.position.set(0, 4.5, 0); head.castShadow = true; head.receiveShadow = true; group.add(head);
      addMesh('Catalog Herobrine Head Hair Cap', new THREE.BoxGeometry(1.13, 0.2, 1.13), '#2b2827', [0, 5.02, 0]);
    }
    else if(hatId==='hat-fedora'){
      addMesh('Catalog Fedora Wide Oval Brim',new THREE.CylinderGeometry(0.79,0.73,0.12,24),color,[0,5.1,0],[1.08,1,0.92]);
      addMesh('Catalog Fedora Tapered Crown',new THREE.CylinderGeometry(0.41,0.51,0.45,16),color,[0,5.37,0],[1.05,1,0.92]);
      addMesh('Catalog Fedora Pinch Ridge',new THREE.BoxGeometry(0.34,0.06,0.1),'#4a3324',[0,5.61,0.09]);
    } else if(hatId==='hat-tophat'||hatId==='hat-rich'){
      addMesh('Catalog Hat Brim',new THREE.CylinderGeometry(0.77,0.77,0.13,16),color,[0,5.1,0]);
      addMesh('Catalog Hat Crown',new THREE.CylinderGeometry(0.44,0.5,0.72,16),color,[0,5.45,0]);
      if(hatId==='hat-rich'){for(const x of [-0.38,0,0.38]){ const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;const context=canvas.getContext('2d');if(context){context.clearRect(0,0,64,64);context.fillStyle='#259847';context.font='bold 58px sans-serif';context.fillText('$',9,53);}const sign=new THREE.Mesh(new THREE.PlaneGeometry(0.22,0.35),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,side:THREE.DoubleSide}));sign.name='Catalog Money Symbol';sign.position.set(x,5.44,0.455);group.add(sign);}}
    } else if(hatId==='hat-crown'){
      addMesh('Catalog Crown Base',new THREE.CylinderGeometry(0.62,0.68,0.23,12),color,[0,5.12,0]);
      for(let i=0;i<5;i++){const a=(i/5)*Math.PI*2;addMesh('Catalog Crown Point',new THREE.ConeGeometry(0.14,0.48,5),color,[Math.cos(a)*0.48,5.42,Math.sin(a)*0.48]);}
    } else if(hatId==='hat-cone') {
      addMesh('Catalog Cone Hat',new THREE.ConeGeometry(0.62,1.05,12),color,[0,5.48,0]);
      addMesh('Catalog Cone Reflective Stripe',new THREE.CylinderGeometry(0.43,0.49,0.12,12), '#f5f4e9',[0,5.26,0]);
      addMesh('Catalog Cone Dark Base',new THREE.CylinderGeometry(0.63,0.63,0.1,12),'#343434',[0,4.99,0]);
    }
    else if(hatId==='hat-pot'){addMesh('Catalog Stove Pot Body',new THREE.CylinderGeometry(0.56,0.53,0.46,16),color,[0,5.3,0]);addMesh('Catalog Stove Pot Rim',new THREE.CylinderGeometry(0.6,0.6,0.08,16),color,[0,5.06,0]);addMesh('Catalog Pot Lid',new THREE.CylinderGeometry(0.52,0.52,0.07,16),'#9ca4aa',[0,5.56,0]);addMesh('Catalog Pot Lid Knob',new THREE.SphereGeometry(0.1,10,8),'#626b73',[0,5.66,0]);addMesh('Catalog Pot Handle',new THREE.TorusGeometry(0.26,0.045,8,16,Math.PI), '#4c555d',[0.68,5.33,0]);}
    else if(hatId==='hat-bunny-ears') {
      for(const x of [-0.3,0.3]) {
        const ear = addMesh('Catalog Blocky Bunny Ear',new RoundedBoxGeometry(0.3,1.05,0.24,2,0.035),'#ffffff',[x,5.54,0.015]);
        ear.rotation.z = x < 0 ? 0.09 : -0.09;
        const inner = addMesh('Catalog Blocky Bunny Ear Inner',new RoundedBoxGeometry(0.13,0.76,0.025,2,0.015),catalogAccessoryColor(look,`${hatId}:inner`,'#ec9ba9'),[x,5.56,0.148]);
        inner.rotation.z = x < 0 ? 0.09 : -0.09;
      }
    }
    else if(hatId==='hat-shrine-bow'||hatId==='hat-floppy-bow'){
      if(hatId==='hat-shrine-bow'){
        addMesh('Catalog Shrine Bow Left Loop',new THREE.SphereGeometry(0.34,14,10),color,[-0.38,5.22,0.02],[1.45,0.78,0.24]);
        addMesh('Catalog Shrine Bow Right Loop',new THREE.SphereGeometry(0.34,14,10),color,[0.38,5.22,0.02],[1.45,0.78,0.24]);
        addMesh('Catalog Shrine Bow Left Tail',new THREE.BoxGeometry(0.25,0.68,0.09),color,[-0.18,4.87,0.03],[1,1,1]);
        addMesh('Catalog Shrine Bow Right Tail',new THREE.BoxGeometry(0.25,0.68,0.09),color,[0.18,4.87,0.03],[1,1,1]);
        addMesh('Catalog Shrine Bow Knot',new THREE.SphereGeometry(0.15,12,8),'#b12131',[0,5.22,0.08]);
      } else if(hatId==='hat-floppy-bow'){
        // Wide floppy hat plus a separate large green ribbon tied at the neck.
        addMesh('Catalog Floppy Brim',new THREE.CylinderGeometry(1.18,1.04,0.12,24),color,[0,5.08,0]);
        addMesh('Catalog Floppy Hat Crown',new THREE.SphereGeometry(0.53,16,10),color,[0,5.32,0],[1.02,0.5,1.02]);
        const greenBow = '#35bd4b';
        addMesh('Catalog Neck Bow Left',new THREE.SphereGeometry(0.3,12,10),greenBow,[-0.23,3.78,0.58],[1.3,0.72,0.32]);
        addMesh('Catalog Neck Bow Right',new THREE.SphereGeometry(0.3,12,10),greenBow,[0.23,3.78,0.58],[1.3,0.72,0.32]);
        addMesh('Catalog Neck Bow Knot',new THREE.SphereGeometry(0.16,10,8),greenBow,[0,3.78,0.65]);
        addMesh('Catalog Neck Ribbon Tail Left',new THREE.BoxGeometry(0.16,0.48,0.08),greenBow,[-0.12,3.48,0.56],[1,1,1]);
        addMesh('Catalog Neck Ribbon Tail Right',new THREE.BoxGeometry(0.16,0.42,0.08),greenBow,[0.14,3.5,0.56],[1,1,1]);
      } else {
        addMesh('Catalog Bow Left',new THREE.SphereGeometry(0.34,12,9),color,[-0.35,5.2,0],[1.1,0.66,0.28]);
        addMesh('Catalog Bow Right',new THREE.SphereGeometry(0.34,12,9),color,[0.35,5.2,0],[1.1,0.66,0.28]);
        addMesh('Catalog Bow Knot',new THREE.SphereGeometry(0.17,10,8),color,[0,5.2,0.1]);
      }
    } else if(hatId==='hat-censor') addMesh('Catalog Face Censor',new THREE.BoxGeometry(1.04,0.24,0.1),color,[0,4.57,0.57]);
    else if(hatId==='hat-clockwork-shades'||hatId==='hat-jumperwho-glasses'){
      if (hatId === 'hat-jumperwho-glasses') {
        const heart = new THREE.Shape();
        heart.moveTo(0, 0.24);
        heart.bezierCurveTo(-0.12, 0.43, -0.43, 0.38, -0.42, 0.12);
        heart.bezierCurveTo(-0.4, -0.06, -0.15, -0.22, 0, -0.38);
        heart.bezierCurveTo(0.15, -0.22, 0.4, -0.06, 0.42, 0.12);
        heart.bezierCurveTo(0.43, 0.38, 0.12, 0.43, 0, 0.24);
        for (const x of [-0.27, 0.27]) {
          addMesh('Catalog JumperWho Heart Glass Frame', new THREE.ShapeGeometry(heart, 10), '#29232f', [x,5.08,0.16],[0.66,0.66,1]);
          addMesh('Catalog JumperWho Heart Lens', new THREE.ShapeGeometry(heart, 10), '#e5a7c5', [x,5.085,0.175],[0.48,0.48,1]);
        }
        addMesh('Catalog JumperWho Glass Bridge',new THREE.BoxGeometry(0.12,0.035,0.045),'#29232f',[0,5.11,0.18]);
      } else {
        for(const x of [-0.25,0.25])addMesh('Catalog Glass Lens',new THREE.BoxGeometry(0.37,0.2,0.06),'#242a31',[x,4.62,0.56]);
        addMesh('Catalog Glass Bridge',new THREE.BoxGeometry(0.18,0.05,0.06),color,[0,4.64,0.58]);
        addMesh('Catalog Glass Arms',new THREE.BoxGeometry(1.05,0.045,0.05),color,[0,4.66,0.53]);
      }
    } else if(hatId==='hat-deer-horns'){
      for(const side of [-1,1]){const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(side*0.3,5.0,0),new THREE.Vector3(side*0.52,5.3,0),new THREE.Vector3(side*0.56,5.65,0),new THREE.Vector3(side*0.8,5.73,0)]);addMesh('Catalog Deer Horn',new THREE.TubeGeometry(curve,12,0.08,6,false),color,[0,0,0]);const branch=new THREE.CatmullRomCurve3([new THREE.Vector3(side*0.52,5.34,0),new THREE.Vector3(side*0.8,5.45,0),new THREE.Vector3(side*0.83,5.64,0)]);addMesh('Catalog Deer Branch',new THREE.TubeGeometry(branch,8,0.055,6,false),color,[0,0,0]);}
    } else if(hatId==='hat-pink-princess') {addMesh('Catalog Princess Hat',new THREE.ConeGeometry(0.52,0.86,12),color,[0,5.4,0]);addMesh('Catalog Princess Brim',new THREE.CylinderGeometry(0.65,0.65,0.1,12),color,[0,5.08,0]);}
    else if(hatId==='hat-nurse') { addMesh('Catalog Nurse Cap',new THREE.BoxGeometry(0.9,0.16,0.72),color,[0,5.12,0]); addMesh('Catalog Nurse Cross Vertical',new THREE.BoxGeometry(0.12,0.43,0.035),'#35a85b',[0,5.23,0.38]); addMesh('Catalog Nurse Cross Horizontal',new THREE.BoxGeometry(0.35,0.12,0.035),'#35a85b',[0,5.24,0.38]); }
    else if(hatId==='hat-cat-ears') { for(const x of [-0.33,0.33]) { const ear=addMesh('Catalog Cat Ear',new THREE.ConeGeometry(0.25,0.68,3),color,[x,5.43,0]); ear.rotation.z=x<0?0.12:-0.12; addMesh('Catalog Cat Ear Inner',new THREE.ConeGeometry(0.12,0.43,3),'#df8798',[x,5.44,0.14]); } }
    else if(hatId==='hat-apple') { addMesh('Catalog Apple Fruit',new THREE.SphereGeometry(0.4,16,12),'#dc282c',[0,5.25,0],[1,0.92,0.95]); addMesh('Catalog Apple Stem',new THREE.CylinderGeometry(0.035,0.045,0.2,6),'#63402a',[0.03,5.65,0]); addMesh('Catalog Apple Leaf',new THREE.SphereGeometry(0.13,10,8),'#4b9c39',[0.16,5.67,0],[1.5,0.45,0.65]); }
    else if(hatId==='hat-hunter-snow-cap') { addMesh('Catalog Hunter Snow Cap Crown',new THREE.SphereGeometry(0.62,18,12),color,[0,5.17,0],[1.05,0.58,1.03]); addMesh('Catalog Hunter Snow Cap Brim',new THREE.BoxGeometry(0.94,0.12,0.85),'#384b3e',[0,5.02,0.05]); addMesh('Catalog Hunter Cap Ear Flap Left',new THREE.BoxGeometry(0.18,0.42,0.2),color,[-0.52,4.91,0]); addMesh('Catalog Hunter Cap Ear Flap Right',new THREE.BoxGeometry(0.18,0.42,0.2),color,[0.52,4.91,0]); }
    else if(hatId==='hat-chessboard') { addMesh('Catalog Chessboard Base',new THREE.BoxGeometry(0.96,0.1,0.96),'#22252a',[0,5.12,0]); for(let x=0;x<4;x++) for(let z=0;z<4;z++) if((x+z)%2===0) addMesh('Catalog Chessboard Tile',new THREE.BoxGeometry(0.23,0.035,0.23),'#f4f4f4',[(x-1.5)*0.23,5.19,(z-1.5)*0.23]); }
    else if(hatId==='hat-winter-cap') { addMesh('Catalog Winter Cap Dome',new THREE.SphereGeometry(0.57,18,12),color,[0,5.2,0],[1.05,0.82,1.03]); addMesh('Catalog Winter Cap White Rim',new THREE.CylinderGeometry(0.61,0.61,0.17,18),'#f6f5ef',[0,5.03,0]); addMesh('Catalog Winter Cap Pom-Pom',new THREE.SphereGeometry(0.16,12,10),'#f6f5ef',[0,5.76,0]); }
    else if(hatId==='hat-propeller') { addMesh('Catalog Propeller Cap Crown',new THREE.SphereGeometry(0.52,16,10),color,[0,5.16,0],[1.05,0.6,1.05]); addMesh('Catalog Propeller Cap Band',new THREE.CylinderGeometry(0.52,0.52,0.12,16),'#e6e3db',[0,5.08,0]); addMesh('Catalog Propeller Spindle',new THREE.CylinderGeometry(0.045,0.045,0.26,8),'#777777',[0,5.62,0]); const propeller = new THREE.Group(); propeller.name='Catalog Propeller Rotor'; const blade1=new THREE.Mesh(new THREE.BoxGeometry(0.86,0.07,0.16),new THREE.MeshLambertMaterial({color:'#e33d3d'})); const blade2=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.07,0.86),new THREE.MeshLambertMaterial({color:'#287bc6'})); propeller.add(blade1,blade2); propeller.position.set(0,5.77,0); avatar.add(propeller); propellerParts.push(propeller); }
    else if(hatId==='hat-teapot') { addMesh('Catalog Teapot Pot',new THREE.SphereGeometry(0.42,16,12),color,[0,5.23,0],[1,0.8,0.95]); addMesh('Catalog Teapot Lid',new THREE.CylinderGeometry(0.28,0.35,0.09,14),'#c9d2d2',[0,5.58,0]); addMesh('Catalog Teapot Knob',new THREE.SphereGeometry(0.08,8,6),'#c9d2d2',[0,5.67,0]); const spout=addMesh('Catalog Teapot Spout',new THREE.CylinderGeometry(0.09,0.15,0.54,10),color,[0.51,5.3,0]); spout.rotation.z=-0.85; addMesh('Catalog Teapot Handle',new THREE.TorusGeometry(0.24,0.045,8,16,Math.PI),'#d5dcdc',[-0.43,5.25,0]); }

    // Stack accessories on the same canonical head anchor. Do not offset multiple hats.
  }
  const backIds = catalogIds(equipped.back).slice(0, 2);
  for (const backId of backIds) {
    if (handledAccessories.has(backId)) continue;
    const backZ = -0.68;
    if (backId === 'back-angel-wings') {
      for (const side of [-1, 1]) {
        const wing = addMesh('Catalog Angel Wing', new THREE.SphereGeometry(0.55, 14, 10), '#f4f5f8', [side * 0.82, 3.55, backZ], [0.82, 1.45, 0.22]);
        wing.rotation.z = side * -0.38;
        for (let feather = 0; feather < 4; feather += 1) { const f = addMesh('Catalog Angel Wing Feather', new THREE.SphereGeometry(0.19, 10, 8), '#ffffff', [side * (0.55 + feather * 0.15), 3.16 + feather * 0.2, backZ - 0.02], [0.7, 1.4, 0.55]); f.rotation.z = side * -0.45; }
      }
    } else if (backId === 'back-flandre-wings') {
      const crystalColors = ['#54d9ec','#ea6bd4','#f2d44c','#8b79ee','#ed6a72','#65d18a'];
      for (const side of [-1, 1]) for (let index = 0; index < 3; index += 1) { const crystal = addMesh('Catalog Flandre Crystal Wing', new THREE.OctahedronGeometry(0.28, 0), crystalColors[index + (side > 0 ? 3 : 0)]!, [side * (0.62 + index * 0.31), 3.35 + index * 0.18, backZ - 0.04], [0.66, 1.85, 0.65]); crystal.rotation.z = side * -0.35; }
    } else if (backId === 'back-double-shotgun') {
      const body = addMesh('Catalog Double Barrel Shotgun Stock', new THREE.BoxGeometry(0.32, 0.5, 0.18), '#68442a', [0.02, 3.0, backZ - 0.05]); body.rotation.z = 0.12;
      for (const side of [-1, 1]) { const barrel = addMesh('Catalog Double Barrel Shotgun Barrel', new THREE.CylinderGeometry(0.075,0.075,1.35,10), '#444b54', [side * 0.1,3.68,backZ - 0.02]); barrel.rotation.x=Math.PI/2; barrel.rotation.z=0.08; }
      addMesh('Catalog Shotgun Receiver',new THREE.BoxGeometry(0.42,0.22,0.18),'#9b9fa2',[0,3.28,backZ-0.06]);
    } else if (backId === 'back-royal-cape') {
      const cape = addMesh('Catalog Royal Cape', new THREE.PlaneGeometry(1.65, 2.25), '#8d1834', [0,2.87,backZ]); cape.rotation.y = Math.PI; cape.material = new THREE.MeshStandardMaterial({ color:'#8d1834', side:THREE.DoubleSide, roughness:0.86 });
      addMesh('Catalog Cape Gold Clasp',new THREE.SphereGeometry(0.12,10,8),'#e7c45c',[0,3.85,-0.73]);
    } else if (backId === 'back-skateboard') {
      const board = addMesh('Catalog Back Skateboard Deck',new THREE.BoxGeometry(0.48,1.55,0.14),'#d6a65c',[0,3.0,backZ]); board.rotation.z=0.08;
      for (const y of [2.54,3.45]) { addMesh('Catalog Skateboard Truck',new THREE.BoxGeometry(0.55,0.1,0.12),'#555c65',[0,y,backZ-0.08]); for(const x of [-0.24,0.24]) addMesh('Catalog Skateboard Wheel',new THREE.CylinderGeometry(0.11,0.11,0.1,10),'#25272b',[x,y,backZ+0.02]).rotation.z=Math.PI/2; }
    } else if (backId === 'back-grey-block') {
      addMesh('Catalog Big Grey Back Block',new THREE.BoxGeometry(1.0,1.0,0.72),'#92979c',[0,3.3,backZ]);
    } else if (backId === 'back-mini-me') {
      // Mini-Me is cloned after cosmetics are assembled below so it inherits the
      // exact skin colors, body type, head/face, clothing overlays, hats and hair.
    }
  }

  const hairIds = catalogIds(equipped.hair).slice(0, 3);
  for (const hairId of hairIds) {
    if (handledAccessories.has(hairId)) continue;
    const color = catalogAccessoryColor(look,hairId,({'hair-miku':'#28c4ce','hair-lunar-rabbit':'#b8a1db','hair-shrine-maiden':'#29232b','hair-buzz':'#4b392d','hair-scene':'#30262f','hair-ruru':'#c78fc6','hair-fan':'#673b96','hair-baldi':'#d9c83e'} as Record<string,string>)[hairId] ?? '#463646');
    if(hairId==='hair-miku') {addMesh('Catalog Hair Cap',new THREE.SphereGeometry(0.57,16,12),color,[0,4.91,0],[1.08,0.84,1.06]);for(const x of [-0.6,0.6]){addMesh('Catalog Miku Pigtail',new THREE.CylinderGeometry(0.1,0.2,1.8,8),color,[x,4.0,0],[1,1,1]);addMesh('Catalog Miku Tie',new THREE.SphereGeometry(0.13,8,6),'#263a48',[x,4.6,0.12]);}}
    else if(hairId==='hair-buzz') addMesh('Catalog Buzz Cut',new THREE.SphereGeometry(0.56,16,10),color,[0,4.91,0],[1.08,0.58,1.06]);
    else if(hairId==='hair-baldi') addMesh('Catalog Single Hair Strand',new THREE.CylinderGeometry(0.025,0.04,0.95,6),color,[0.05,5.39,0]);
    else {addMesh('Catalog Hair Cap',new THREE.SphereGeometry(0.58,16,12),color,[0,4.88,0],[1.08,0.86,1.08]);for(let i=0;i<5;i++){const x=-0.4+i*0.2;addMesh('Catalog Hair Fringe',new THREE.ConeGeometry(0.16,0.42,5),color,[x,4.62,0.42]);}if(hairId==='hair-lunar-rabbit'){for(const x of [-0.58,0.58])addMesh('Catalog Long Side Lock',new THREE.CylinderGeometry(0.12,0.17,1.25,8),color,[x,4.13,0.1]);}if(hairId==='hair-shrine-maiden')addMesh('Catalog Hair Ribbon',new THREE.SphereGeometry(0.2,10,8),'#bd2738',[0,5.06,-0.3],[1.8,0.5,0.4]);if(hairId==='hair-scene'){addMesh('Catalog Scene Sweep',new THREE.BoxGeometry(0.9,0.35,0.8),color,[0.22,5.1,0]);}if(hairId==='hair-ruru'){for(const x of [-0.35,0.35])addMesh('Catalog Hair Bow',new THREE.SphereGeometry(0.14,8,8),'#f4dcf4',[x,4.98,0.3],[1.4,0.5,0.5]);}}

    // Hair accessories use a shared head anchor; equipped count must not drift the model.
  }

  if (catalogIds(equipped.back).includes('back-mini-me')) {
    const mini = new THREE.Group();
    mini.name = 'Catalog Mini-Me Display';
    mini.position.set(0, 2.0, -1.08);
    mini.scale.setScalar(0.22);
    const cloneCharacterNode = (source: THREE.Object3D): THREE.Object3D => {
      const cloned = source.clone(false);
      cloned.name = source.name;
      cloned.userData = { ...source.userData };
      if (source instanceof THREE.Mesh && cloned instanceof THREE.Mesh) {
        cloned.geometry = source.geometry.clone();
        const material = source.material;
        cloned.material = Array.isArray(material) ? material.map(item => item.clone()) : material.clone();
        cloned.castShadow = source.castShadow;
        cloned.receiveShadow = source.receiveShadow;
      }
      for (const child of source.children) {
        if (child.name === 'Held Tool Rack' || child.name === 'Catalog Mini-Me Display') continue;
        cloned.add(cloneCharacterNode(child));
      }
      return cloned;
    };
    for (const child of avatar.children) {
      if (child === group || child.name === 'Held Tool Rack' || child.name === 'Catalog Mini-Me Display') continue;
      mini.add(cloneCharacterNode(child));
    }
    for (const child of group.children) {
      if (child.name === 'Catalog Mini-Me Display') continue;
      mini.add(cloneCharacterNode(child));
    }
    group.add(mini);
  }
}

export function applyEmotePose(avatar: THREE.Group, emoteId: string, time: number): void {
  const leftArm = findCached(avatar, 'Left Arm');
  const rightArm = findCached(avatar, 'Right Arm');
  const leftLeg = findCached(avatar, 'Left Leg');
  const rightLeg = findCached(avatar, 'Right Leg');
  const torso = findCached(avatar, 'Torso Mesh') ?? findCached(avatar, 'Torso');
  const beat = Math.sin(time * 7.5);
  const fast = Math.sin(time * 10.5);
  const step = Math.sin(time * 6.6);
  const sway = Math.sin(time * 4.1);
  for (const limb of [leftArm, rightArm, leftLeg, rightLeg]) if (limb) limb.rotation.set(0, 0, 0);
  if (torso) { torso.position.y = 3; torso.rotation.set(0, 0, 0); }

  if (emoteId === 'emote-point') {
    if (rightArm) { rightArm.rotation.x = -1.0; rightArm.rotation.z = -1.38; }
    if (torso) torso.rotation.y = -0.12;
  } else if (emoteId === 'emote-cheer') {
    if (leftArm) { leftArm.rotation.x = -0.25; leftArm.rotation.z = 2.45; }
    if (rightArm) { rightArm.rotation.x = -0.25; rightArm.rotation.z = -2.45; }
    if (torso) torso.position.y = 3 + Math.abs(beat) * 0.18;
    if (leftLeg) leftLeg.rotation.x = Math.max(0, beat) * 0.25;
    if (rightLeg) rightLeg.rotation.x = Math.max(0, -beat) * 0.25;
  } else if (emoteId === 'emote-wave') {
    // Hold one arm over the head, waving through a small, visible side-to-side arc.
    if (rightArm) { rightArm.rotation.z = -2.42 + Math.sin(time * 10.5) * 0.24; rightArm.rotation.x = -0.22 + Math.sin(time * 7) * 0.12; }
    if (leftArm) { leftArm.rotation.z = 0.08; leftArm.rotation.x = 0.1; }
    if (torso) torso.rotation.z = Math.sin(time * 3.2) * 0.045;
  } else if (emoteId === 'emote-sit') {
    if (leftLeg) leftLeg.rotation.x = -1.2;
    if (rightLeg) rightLeg.rotation.x = -1.2;
    if (leftArm) leftArm.rotation.x = -0.35;
    if (rightArm) rightArm.rotation.x = -0.35;
    if (torso) { torso.rotation.x = -0.12; torso.position.y = 2.6; }
  } else if (emoteId === 'emote-source-ragdoll') {
    // Loose, intentionally uncoordinated Source-style physics-dummy flop.
    if (leftArm) { leftArm.rotation.x = Math.sin(time * 8.1) * 2.25; leftArm.rotation.y = Math.sin(time * 4.3) * 0.65; leftArm.rotation.z = 1.25 + Math.sin(time * 5.7) * 0.45; }
    if (rightArm) { rightArm.rotation.x = Math.sin(time * 7.3 + 1.7) * 2.35; rightArm.rotation.y = Math.cos(time * 5.1) * 0.58; rightArm.rotation.z = -1.28 - Math.cos(time * 4.9) * 0.42; }
    if (leftLeg) leftLeg.rotation.x = Math.sin(time * 9.1 + 0.8) * 1.2;
    if (rightLeg) rightLeg.rotation.x = Math.cos(time * 7.8 + 1.3) * 1.35;
    if (torso) { torso.rotation.z = Math.sin(time * 4.6) * 0.33; torso.rotation.x = Math.cos(time * 6.7) * 0.36; torso.rotation.y = Math.sin(time * 3.9) * 0.25; }
  } else if (emoteId === 'emote-virtual-insanity') {
    // Jazz-funk shuffle: low forward lean, alternating toe taps, loose shoulders
    // and a sideways glide illusion while the avatar stays in place.
    if (leftArm) { leftArm.rotation.x = -0.36 + Math.sin(time * 5.2) * 0.34; leftArm.rotation.z = 0.7 + beat * 0.24; }
    if (rightArm) { rightArm.rotation.x = -0.9 - Math.sin(time * 5.2) * 0.3; rightArm.rotation.z = -0.48 - beat * 0.2; }
    if (torso) { torso.rotation.x = -0.08 + Math.abs(sway) * 0.05; torso.rotation.z = sway * 0.22; torso.rotation.y = Math.sin(time * 2.6) * 0.28; }
    if (leftLeg) leftLeg.rotation.x = step * 0.48;
    if (rightLeg) rightLeg.rotation.x = -step * 0.48;
  } else if (emoteId === 'emote-edance') {
    if (leftArm) { leftArm.rotation.x = -0.85 + fast * 0.35; leftArm.rotation.z = 0.9 + beat * 0.2; }
    if (rightArm) { rightArm.rotation.x = -0.9 - fast * 0.35; rightArm.rotation.z = -0.9 - beat * 0.2; }
    if (leftLeg) leftLeg.rotation.x = Math.sin(time * 9) * 0.6;
    if (rightLeg) rightLeg.rotation.x = -Math.sin(time * 9) * 0.6;
    if (torso) { torso.position.y = 3 + Math.abs(fast) * 0.13; torso.rotation.z = beat * 0.22; }
  } else if (emoteId === 'emote-reisen-overdrive') {
    // Fast, anime-like overdrive dance with rapid opposing arm pumps and high knees.
    const sprintBeat = Math.sin(time * 12.8);
    if (leftArm) { leftArm.rotation.x = -0.6 + fast * 0.58; leftArm.rotation.z = 1.22 + beat * 0.24; }
    if (rightArm) { rightArm.rotation.x = -0.6 - fast * 0.58; rightArm.rotation.z = -1.22 - beat * 0.24; }
    if (leftLeg) leftLeg.rotation.x = Math.max(0, sprintBeat) * 1.05 - 0.12;
    if (rightLeg) rightLeg.rotation.x = Math.max(0, -sprintBeat) * 1.05 - 0.12;
    if (torso) { torso.rotation.z = Math.sin(time * 6.8) * 0.24; torso.rotation.y = Math.sin(time * 12.8) * 0.12; torso.position.y = 3 + Math.abs(sprintBeat) * 0.18; }
  } else if (emoteId === 'emote-caramell-dansen') {
    // Signature hands-by-head silhouette with a looping hip sway and alternating steps.
    const bounce = Math.sin(time * 6.6);
    if (leftArm) { leftArm.rotation.x = -0.18 + Math.sin(time * 6.6 + 0.4) * 0.18; leftArm.rotation.z = 2.28 + Math.sin(time * 3.3) * 0.16; }
    if (rightArm) { rightArm.rotation.x = -0.18 - Math.sin(time * 6.6 + 0.4) * 0.18; rightArm.rotation.z = -2.28 - Math.sin(time * 3.3) * 0.16; }
    if (leftLeg) leftLeg.rotation.x = Math.max(0, step) * 0.85;
    if (rightLeg) rightLeg.rotation.x = Math.max(0, -step) * 0.85;
    if (torso) { torso.rotation.z = Math.sin(time * 3.3) * 0.3; torso.rotation.y = Math.sin(time * 6.6) * 0.09; torso.position.y = 3 + Math.abs(bounce) * 0.1; }
  } else if (emoteId === 'emote-gangnam-style') {
    // Compact horse-riding pose: forearms forward and alternating rope-pull pulses.
    if (leftArm) { leftArm.rotation.x = -1.32 + Math.sin(time * 8) * 0.16; leftArm.rotation.z = 0.3 + Math.sin(time * 4) * 0.07; }
    if (rightArm) { rightArm.rotation.x = -1.32 - Math.sin(time * 8) * 0.16; rightArm.rotation.z = -0.3 - Math.sin(time * 4) * 0.07; }
    if (torso) { torso.position.y = 3 + Math.abs(Math.sin(time * 8)) * 0.14; torso.rotation.z = Math.sin(time * 4) * 0.11; torso.rotation.y = Math.sin(time * 4) * 0.07; }
    if (leftLeg) leftLeg.rotation.x = Math.sin(time * 8) * 0.66;
    if (rightLeg) rightLeg.rotation.x = -Math.sin(time * 8) * 0.66;
  } else if (emoteId === 'emote-mannrobics') {
    // Repetitive fitness-dance cadence: alternating arm curls, high steps, and a bounce.
    const pump = Math.sin(time * 5.6);
    if (leftArm) { leftArm.rotation.x = -0.82 + pump * 0.62; leftArm.rotation.z = 1.05; }
    if (rightArm) { rightArm.rotation.x = -0.82 - pump * 0.62; rightArm.rotation.z = -1.05; }
    if (leftLeg) leftLeg.rotation.x = Math.max(0, Math.sin(time * 5.6)) * 0.78;
    if (rightLeg) rightLeg.rotation.x = Math.max(0, Math.sin(time * 5.6 + Math.PI)) * 0.78;
    if (torso) { torso.position.y = 3 + Math.abs(pump) * 0.12; torso.rotation.z = Math.sin(time * 2.8) * 0.13; }
  } else if (emoteId === 'emote-california-girls') {
    // Pop-dance sway: one arm opens outward, the other gestures across the chest,
    // with a wider hip sway and light alternating steps.
    if (leftArm) { leftArm.rotation.x = -0.42 + Math.sin(time * 3.4) * 0.18; leftArm.rotation.z = 1.22 + Math.sin(time * 3.4) * 0.28; }
    if (rightArm) { rightArm.rotation.x = -0.72 + Math.cos(time * 3.4) * 0.2; rightArm.rotation.z = -0.78 + Math.sin(time * 3.4 + 1.1) * 0.28; }
    if (leftLeg) leftLeg.rotation.x = Math.sin(time * 4.2) * 0.42;
    if (rightLeg) rightLeg.rotation.x = -Math.sin(time * 4.2) * 0.42;
    if (torso) { torso.rotation.z = Math.sin(time * 3.4) * 0.24; torso.rotation.y = Math.cos(time * 3.4) * 0.18; torso.position.y = 3 + Math.abs(Math.sin(time * 3.4)) * 0.06; }
  } else {
    if (leftArm) { leftArm.rotation.x = -0.9 + Math.sin(time * 9) * 0.28; leftArm.rotation.z = 0.55 + beat * 0.12; }
    if (rightArm) { rightArm.rotation.x = -0.9 - Math.sin(time * 9) * 0.28; rightArm.rotation.z = -0.55 - beat * 0.12; }
    if (leftLeg) leftLeg.rotation.x = step * 0.45;
    if (rightLeg) rightLeg.rotation.x = -step * 0.45;
    if (torso) torso.rotation.z = beat * 0.15;
  }

  // Ease into the pose instead of snapping to it (and ease the torso bounce in with it).
  const blend = Math.min(1, Math.max(0, time) * 4.5);
  if (blend < 1) {
    for (const limb of [leftArm, rightArm, leftLeg, rightLeg]) if (limb) { limb.rotation.x *= blend; limb.rotation.y *= blend; limb.rotation.z *= blend; }
    if (torso) { torso.rotation.x *= blend; torso.rotation.y *= blend; torso.rotation.z *= blend; torso.position.y = 3 + (torso.position.y - 3) * blend; }
  }
}

/**
 * Cached avatar part lookup. Object3D.getObjectByName walks the whole subtree, and doing that
 * several times per player per frame (more so now that tool models are detailed) is a major cost.
 * Positive hits are validated cheaply (still attached under `root`); misses are remembered for 2 s.
 */
function findCached(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  const cache = ((root.userData.__nameCache ??= {}) as Record<string, { object: THREE.Object3D | null; at: number }>);
  const entry = cache[name];
  const now = performance.now();
  if (entry) {
    if (entry.object) {
      let node: THREE.Object3D | null = entry.object;
      while (node && node !== root) node = node.parent;
      if (node === root) return entry.object;
    } else if (now - entry.at < 2000) {
      return undefined;
    }
  }
  const found = root.getObjectByName(name) ?? null;
  cache[name] = { object: found, at: now };
  return found ?? undefined;
}

function syncSpawnForceField(avatar: THREE.Group, endsAt: number | undefined): void {
  const existing = avatar.userData.spawnForceField as THREE.Object3D | undefined;
  if (!existing && (typeof endsAt !== 'number' || Date.now() >= endsAt)) return;
  if (typeof endsAt !== 'number' || Date.now() >= endsAt) {
    if (existing) {
      delete avatar.userData.spawnForceField;
      avatar.remove(existing);
      existing.traverse(object => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => { if (material instanceof THREE.Material) material.dispose(); });
        }
      });
    }
    return;
  }
  if (existing) return;
  const field = new THREE.Group(); field.name = 'Spawn ForceField'; field.position.set(0, 2.5, 0);
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 20, 14),
    new THREE.MeshPhongMaterial({ color: 0x6cb9ff, emissive: 0x174e9c, transparent: true, opacity: 0.23, shininess: 100, side: THREE.DoubleSide, depthWrite: false }),
  );
  shell.name = 'ForceField Shell'; shell.scale.set(1.05, 2.55, 0.93); shell.renderOrder = 5; field.add(shell);
  const wire = new THREE.Mesh(
    new THREE.SphereGeometry(1.19, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x82caff, transparent: true, opacity: 0.25, wireframe: true, depthWrite: false }),
  );
  wire.name = 'ForceField Lattice'; wire.scale.copy(shell.scale); wire.renderOrder = 6; field.add(wire);
  avatar.add(field);
  avatar.userData.spawnForceField = field;
}

export function makeAvatar(appearance: PlayerAppearance = DEFAULT_PLAYER_APPEARANCE, catalogAppearance?: CatalogAppearance): THREE.Group {
  const avatar = new THREE.Group();
  const materials = {
    yellow: new THREE.MeshLambertMaterial({ color: appearance.headColor }),
    blue: new THREE.MeshLambertMaterial({ color: appearance.torsoColor }),
    green: new THREE.MeshLambertMaterial({ color: appearance.leftLegColor }),
    black: new THREE.MeshLambertMaterial({ color: 0x1b2a35 }),
  };

  const makeLimb = (
    name: string,
    material: THREE.Material,
    x: number,
    y: number,
  ) => {
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(x, y, 0);
    pivot.add(makeRoundedBlock(`${name} Mesh`, material, [1, 2, 1], [0, -1, 0]));
    avatar.add(pivot);
    return pivot;
  };

  // With the avatar facing +Z, its anatomical left side is +X (camera-facing).
  // The old placements inverted the anatomical labels, which also swapped the
  // source classic-shirt and classic-pants atlas panels on the rendered limbs.
  makeLimb('Left Leg', new THREE.MeshLambertMaterial({ color: appearance.leftLegColor }), 0.5, 2);
  makeLimb('Right Leg', new THREE.MeshLambertMaterial({ color: appearance.rightLegColor }), -0.5, 2);
  const torso = appearance.femaleBody
    ? makeFemaleTorso(materials.blue)
    : makeRoundedBlock('Torso', materials.blue, [2, 2, 1], [0, 3, 0]);
  avatar.add(torso);
  const armOffset = appearance.femaleBody ? 1.33 : 1.5;
  const leftArm = makeLimb('Left Arm', new THREE.MeshLambertMaterial({ color: appearance.leftArmColor }), armOffset, 3.8);
  const rightArm = makeLimb('Right Arm', new THREE.MeshLambertMaterial({ color: appearance.rightArmColor }), -armOffset, 3.8);
  const head = new THREE.Mesh(makeRoundedCylinderHeadGeometry(), materials.yellow);
  head.name = 'Head';
  head.position.set(0, 4.5, 0);
  head.userData.catalogHeadShape = 'rounded-cylinder';
  head.castShadow = false;
  avatar.add(head);
  applyPlayerAppearance(avatar, appearance);

  const face = new THREE.Group();
  face.name = 'Face';
  face.position.set(0, 4.5, 0);
  const eyeGeometry = new RoundedBoxGeometry(0.13, 0.17, 0.035, 2, 0.025);
  for (const x of [-0.28, 0.28]) {
    const eye = new THREE.Mesh(eyeGeometry, materials.black);
    eye.name = 'Default Face Eye';
    eye.position.set(x, 0.1, Math.sqrt(Math.max(0, 0.25 - x * x)) + 0.012);
    eye.userData.roundedFaceZ = eye.position.z;
    face.add(eye);
  }
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, -0.12, Math.sqrt(0.25 - 0.22 * 0.22) + 0.012),
    new THREE.Vector3(-0.12, -0.23, Math.sqrt(0.25 - 0.12 * 0.12) + 0.012),
    new THREE.Vector3(0, -0.26, 0.512),
    new THREE.Vector3(0.12, -0.23, Math.sqrt(0.25 - 0.12 * 0.12) + 0.012),
    new THREE.Vector3(0.22, -0.12, Math.sqrt(0.25 - 0.22 * 0.22) + 0.012),
  ]);
  const smile = new THREE.Mesh(
    new THREE.TubeGeometry(smileCurve, 14, 0.022, 5, false),
    materials.black,
  );
  smile.name = 'Default Face Mouth';
  smile.userData.roundedFaceZ = Array.from((smile.geometry.getAttribute('position') as THREE.BufferAttribute).array as ArrayLike<number>).filter((_, index) => index % 3 === 2);
  face.add(smile);
  avatar.add(face);

  applyCatalogAppearance(avatar, catalogAppearance);

  const heldTools = makeToolRack();
  heldTools.name = 'Held Tool Rack';
  heldTools.position.set(0.2, -1.22, 0.18);
  heldTools.rotation.z = -0.24;
  rightArm.add(heldTools);

  return avatar;
}

function makeMissile(): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 3.25, 10),
    new THREE.MeshLambertMaterial({ color: 0x0d69ac }),
  );
  body.rotation.x = Math.PI / 2;
  body.name = 'Rocket shaft';
  group.add(body);
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.44, 0.72, 10),
    new THREE.MeshLambertMaterial({ color: 0x694028 }),
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 1.96;
  nose.name = 'Rocket nose';
  group.add(nose);
  return group;
}

type VendorPointerLockCanvas = HTMLCanvasElement & {
  webkitRequestPointerLock?: () => void | Promise<void>;
};
type VendorPointerLockDocument = Document & {
  webkitPointerLockElement?: Element | null;
  webkitExitPointerLock?: () => void;
};

function getGamePointerLockElement(): Element | null {
  const currentDocument = document as VendorPointerLockDocument;
  return currentDocument.pointerLockElement ??
    currentDocument.webkitPointerLockElement ??
    null;
}

function exitGamePointerLock(): void {
  const currentDocument = document as VendorPointerLockDocument;
  if (typeof currentDocument.exitPointerLock === 'function') {
    currentDocument.exitPointerLock();
  } else {
    currentDocument.webkitExitPointerLock?.();
  }
}

function requestGamePointerLock(canvas: HTMLCanvasElement | null | undefined) {
  if (!canvas) return Promise.resolve(false);
  try {
    const compatibleCanvas = canvas as VendorPointerLockCanvas;
    const request =
      compatibleCanvas.requestPointerLock ??
      compatibleCanvas.webkitRequestPointerLock;
    if (!request) return Promise.resolve(false);
    const requestResult = request.call(compatibleCanvas);
    return new Promise<boolean>((resolve) => {
      let finished = false;
      const finish = (locked: boolean) => {
        if (finished) return;
        finished = true;
        resolve(locked);
      };
      if (requestResult && typeof requestResult.then === 'function') {
        void requestResult.catch(() => finish(false));
      }
      const startedAt = performance.now();
      const checkLock = () => {
        if (getGamePointerLockElement() === compatibleCanvas) {
          finish(true);
        } else if (performance.now() - startedAt >= 400) {
          finish(false);
        } else {
          window.setTimeout(checkLock, 20);
        }
      };
      checkLock();
    });
  } catch {
    return Promise.resolve(false);
  }
}

export default function CrossroadsGame({
  username,
  displayName,
  appearance,
  deathSoundPath,
  deathEffect = "bricks",
  currency = 0,
  serverCode,
  onServerCode,
  gameId = 'crossroads',
  maxFramerate = 60,
  onMaxFramerateChange: saveMaxFramerate,
  guest,
  localSinglePlayer = false,
  catalogAppearance,
  onLeaveGame,
}: CrossroadsGameProps) {
  const queryClient = useQueryClient();
  const friendRequestMutation = useSendFriendRequest();
  const social = useSocial(!guest);
  const gameName = gameId === 'rocket-arena' ? 'Rocket Arena' : gameId === 'sfoth' ? 'Sword Fight on the Heights IV' : 'Crossroads';
  // Roblox-style inventory: one hotbar slot per carried tool (max 10); extras live in the backpack (` key).
  const { inventory, give: giveInventoryTool, take: takeInventoryTool, toHotbar, toBackpack, reorder: reorderHotbar } = useToolInventory(gameId);
  const activeTools = inventory.hotbar;
  const hotbarRef = useRef<readonly string[]>(inventory.hotbar);
  hotbarRef.current = inventory.hotbar;
  const selectedToolNameRef = useRef<string | null>(inventory.hotbar[0] ?? null);
  const multiplayer = useCrossroadsMultiplayer(
    true,
    serverCode,
    gameId,
    localSinglePlayer ? {
      displayName,
      appearance: appearance ?? DEFAULT_PLAYER_APPEARANCE,
      catalogAppearance,
    } : undefined,
  );
  useEffect(() => {
    onServerCode?.(multiplayer.roomCode);
    return () => onServerCode?.(null);
  }, [multiplayer.roomCode, onServerCode]);
  const selfCatalogSignature = JSON.stringify([multiplayer.self?.catalogAppearance?.equipped ?? {}, multiplayer.self?.catalogAppearance?.accessoryColors ?? {}, multiplayer.self?.catalogAppearance?.ownedItems ?? []]);
  const stableCatalogLook = useMemo(() => multiplayer.self?.catalogAppearance ?? null, [selfCatalogSignature]);
  const selfAppearanceSignature = JSON.stringify(multiplayer.self?.appearance ?? appearance ?? DEFAULT_PLAYER_APPEARANCE);
  const stableSelfAppearance = useMemo(() => multiplayer.self?.appearance ?? appearance ?? DEFAULT_PLAYER_APPEARANCE, [selfAppearanceSignature]);
  const multiplayerRef = useRef(multiplayer);
  multiplayerRef.current = multiplayer;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const localAvatarRef = useRef<THREE.Group | null>(null);
  const remotePlayersRef = useRef<Map<string, RemotePlayerVisual>>(new Map());
  const applyNetworkHealthRef = useRef<
    ((health: number, armor: boolean) => void) | null
  >(null);
  const lastNetworkHealthRef = useRef<number | null>(null);
  const appearanceRef = useRef(appearance ?? DEFAULT_PLAYER_APPEARANCE);
  appearanceRef.current = multiplayer.self?.appearance ?? appearance ?? DEFAULT_PLAYER_APPEARANCE;
  const killPlayerRef = useRef<(() => void) | null>(null);
  const keyStateRef = useRef<Set<string> | null>(null);
  const emoteEndsAtRef = useRef(0);
  const activeEmoteIdRef = useRef<string | null>(null);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [emotePreviewId, setEmotePreviewId] = useState<string>('emote-wave');
  const emoteWheelOpenRef = useRef(false);
  emoteWheelOpenRef.current = emoteWheelOpen;
  const [emoteNotice, setEmoteNotice] = useState('');

  useEffect(() => {
    if (!emoteNotice) return;
    const timeout = window.setTimeout(() => setEmoteNotice(''), 2600);
    return () => window.clearTimeout(timeout);
  }, [emoteNotice]);

  useEffect(() => {
    const avatar = localAvatarRef.current;
    if (avatar) applyCatalogAppearance(avatar, multiplayer.self?.catalogAppearance);
  }, [multiplayer.self?.catalogAppearance]);

  useEffect(() => {
    rocketBootFuelRef.current = 100;
    setRocketBootFuel(100);
    rocketBootsActiveRef.current = false;
    setRocketBootsActive(false);
  }, [gameId]);

  useEffect(() => {
    const networkState = multiplayer.self?.state;
    if (typeof networkState?.health !== 'number') return;
    const previousHealth = lastNetworkHealthRef.current;
    lastNetworkHealthRef.current = networkState.health;
    if (
      previousHealth !== null &&
      (networkState.health < previousHealth ||
        // SFOTH heals (MedKit, heal pads, Darkheart) come from the server; small regen ticks are ignored.
        (gameId === 'sfoth' && networkState.health - previousHealth >= 4))
    ) {
      applyNetworkHealthRef.current?.(networkState.health, networkState.armor);
    }
  }, [multiplayer.self?.state.health, multiplayer.self?.state.armor]);
  const pauseOpenRef = useRef(false);
  const shiftLockAllowedRef = useRef(true);
  const shiftLockActiveRef = useRef(false);
  const pointerUnlockRequestedRef = useRef(false);
  const mouseUnlockedByShiftRef = useRef(false);
  const sensitivityRef = useRef(1.4);
  const volumeRef = useRef(0.8);
  const maxFrameRateRef = useRef(maxFramerate);
  const keyBindingsRef = useRef<KeyBindings>({ ...DEFAULT_KEY_BINDINGS });
  const selectedSlotRef = useRef(0);
  const selectedToolIndex = () => TOOLS.indexOf((multiplayerRef.current.self?.state.tool ?? hotbarRef.current[Math.max(0, selectedSlotRef.current)] ?? TOOLS[0]) as (typeof TOOLS)[number]);
  /** The classic sword, or (in SFOTH) any melee sword: they share the same swing animation and lunge. */
  const isSwordTool = () => selectedToolIndex() === 0 || isSfothMeleeTool(TOOLS[selectedToolIndex()] ?? '');
  /** Update 1.8: SFOTH melee rules (server damage, lunge hop) apply to every sword in every game, including the plain Sword. */
  const usesSfothMelee = () => isSfothMeleeTool(TOOLS[selectedToolIndex()] ?? '');
  const [health, setHealth] = useState(100);
  const [maxHealth, setMaxHealth] = useState(100);
  const [selectedHotbarSlot, setSelectedHotbarSlot] = useState(0);
  const [rocketBootFuel, setRocketBootFuel] = useState(100);
  const [rocketBootsActive, setRocketBootsActive] = useState(false);
  const rocketBootFuelRef = useRef(100);
  const rocketBootsActiveRef = useRef(false);
  rocketBootsActiveRef.current = rocketBootsActive;
  const [notices, setNotices] = useState<string[]>([]);
  const dismissNotice = useCallback((notice: string) => setNotices(current => current.filter(item => item !== notice)), []);
  // The server supplies the actual attacker, victim, and cause; do not fabricate a
  // generic local kill message from score changes (which also misses bot KOs).
  const killFeed = multiplayer.killFeed.map((entry) => ({ id: entry.id, text: entry.text, at: entry.sentAt }));
  const [worldReady, setWorldReady] = useState(false);
  const [error, setError] = useState('');
  const [pointerLocked, setPointerLocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuSnapshots, setMenuSnapshots] = useState<Record<string, string>>({});
  const takeSnapshotsRef = useRef<() => Record<string, string>>(() => ({}));
  const snapshotRendererRef = useRef<THREE.WebGLRenderer | null>(null);
  useEffect(() => () => { snapshotRendererRef.current?.dispose(); snapshotRendererRef.current = null; }, []);
  const [volume, setVolume] = useState(0.8);
  const [sensitivity, setSensitivity] = useState(1.4);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(readGraphicsQuality);
  const graphicsQualityRef = useRef<GraphicsQuality>(graphicsQuality);
  // Auto quality: the game lowers its own render quality when frames run long and restores it when there is headroom.
  const [autoQuality, setAutoQuality] = useState(readAutoQuality);
  const autoQualityRef = useRef(autoQuality);
  autoQualityRef.current = autoQuality;
  const onAutoQualityChange = useCallback((enabled: boolean) => {
    setAutoQuality(enabled);
    try { window.localStorage.setItem(AUTO_QUALITY_STORAGE_KEY, enabled ? 'on' : 'off'); } catch { /* storage may be blocked */ }
  }, []);
  const [cameraMode, setCameraMode] = useState<CameraMode>(readCameraMode);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const [maxFrameRate, setMaxFrameRate] = useState(maxFramerate);
  const [friendRequestFeedback, setFriendRequestFeedback] = useState<{
    username: string;
    status: 'sending' | 'pending' | 'accepted' | 'error';
    message: string;
  } | null>(null);
  const [backgroundTransparency, setBackgroundTransparency] = useState(0);
  const [keyBindings, setKeyBindings] = useState<KeyBindings>({
    ...DEFAULT_KEY_BINDINGS,
  });
  const [scoreboardOpen, setScoreboardOpen] = useState(true);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [adminTargetId, setAdminTargetId] = useState('');
  const [adminBotName, setAdminBotName] = useState('Random');
  const [adminBotLevel, setAdminBotLevel] = useState('3');
  const [adminWalkSpeed, setAdminWalkSpeed] = useState('16');
  const [adminWeaponTool, setAdminWeaponTool] = useState<string>('RocketLauncher');
  const [adminHealthValue, setAdminHealthValue] = useState('100');
  const [adminTransparencyValue, setAdminTransparencyValue] = useState(0);
  const [adminJumpHeight, setAdminJumpHeight] = useState('52');
  const [adminToolCooldown, setAdminToolCooldown] = useState('1');
  const adminPanelOpenRef = useRef(false);
  adminPanelOpenRef.current = adminPanelOpen;
  const [fullscreen, setFullscreen] = useState(false);
  const [shiftLockEnabled, setShiftLockEnabled] = useState(true);
  const [shiftLockActive, setShiftLockActive] = useState(false);
  const [armorFound, setArmorFound] = useState(false);
  const lastObservedBadgesRef = useRef<string[] | null>(null);
  useEffect(() => {
    const badges = multiplayer.self?.badges;
    if (!badges) return;
    const previous = lastObservedBadgesRef.current;
    lastObservedBadgesRef.current = [...badges];
    if (!previous) return;
    const newlyUnlocked = badges.filter((badge) => !previous.includes(badge));
    if (!newlyUnlocked.length) return;
    // The HUD renders these as full achievement cards, not plain transient chat notices.
    const achievementNotices = newlyUnlocked.map((badge) => `ACHIEVEMENT::${badge}`);
    setNotices(current => [...current, ...achievementNotices].slice(-5));
  }, [multiplayer.self?.badges]);

  useEffect(() => {
    maxFrameRateRef.current = maxFramerate;
    setMaxFrameRate(maxFramerate);
  }, [maxFramerate]);

  const sendFriendRequest = useCallback(async (targetUsername: string) => {
    setFriendRequestFeedback({
      username: targetUsername,
      status: 'sending',
      message: 'Sending friend request…',
    });
    if (guest) {
      setFriendRequestFeedback({
        username: targetUsername,
        status: 'error',
        message: 'Sign in to send friend requests.',
      });
      return;
    }
    try {
      const result = await friendRequestMutation.mutateAsync({
        data: { username: targetUsername },
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getListFriendRequestsQueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: getGetPublicPlayerProfileQueryKey(targetUsername),
        }),
      ]);
      const status = result.status === 'accepted' ? 'accepted' : 'pending';
      setFriendRequestFeedback({
        username: targetUsername,
        status,
        message:
          status === 'accepted'
            ? `You and @${targetUsername} are now friends.`
            : `Friend request sent to @${targetUsername}.`,
      });
    } catch (error) {
      setFriendRequestFeedback({
        username: targetUsername,
        status: 'error',
        message:
          error instanceof Error ? error.message : 'Could not send friend request.',
      });
    }
  }, [friendRequestMutation, guest, queryClient]);

  const syncRemotePlayers = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const activePlayers = multiplayerRef.current.players.slice(0, 99);
    const activeIds = new Set(activePlayers.map((player) => player.id));

    for (const player of activePlayers) {
      const appearanceKey = JSON.stringify([player.appearance, player.catalogAppearance, player.transparency ?? 0]);
      let visual = remotePlayersRef.current.get(player.id);
      if (!visual || visual.appearanceKey !== appearanceKey) {
        if (visual) {
          restoreAvatarDeathMaterials(visual.deathMaterials ?? []);
          visual.deathMaterials = [];
          scene.remove(visual.avatar);
          disposePlayerAvatar(visual.avatar);
        }
        const avatar = makeAvatar(player.appearance, player.catalogAppearance);
        avatar.add(makePlayerNameplate(player.displayName, player.isBot ? player.botLevel : undefined));
        applyAvatarTransparency(avatar, player.transparency ?? 0);
        avatar.position.set(player.state.x, player.state.y - HALF_HEIGHT, player.state.z);
        avatar.rotation.y = player.state.yaw;
        avatar.visible = player.state.health > 0;
        scene.add(avatar);
        visual = { avatar, player, appearanceKey, wasAlive: player.state.health > 0, deathStartedAt: null, deathOriginY: avatar.position.y };
        remotePlayersRef.current.set(player.id, visual);
      } else {
        visual.player = player;
      }
      const toolRack = visual.avatar.getObjectByName('Held Tool Rack');
      if (toolRack instanceof THREE.Group) {
        const toolIndex = TOOLS.indexOf(player.state.tool as (typeof TOOLS)[number]);
        selectToolModel(toolRack, toolIndex < 0 ? 0 : toolIndex);
      }
    }

    for (const [id, visual] of remotePlayersRef.current) {
      if (activeIds.has(id)) continue;
      restoreAvatarDeathMaterials(visual.deathMaterials ?? []);
      visual.deathMaterials = [];
      scene.remove(visual.avatar);
      disposePlayerAvatar(visual.avatar);
      remotePlayersRef.current.delete(id);
    }
  }, []);

  useEffect(() => {
    syncRemotePlayers();
  }, [multiplayer.players, syncRemotePlayers]);

  useEffect(() => {
    const avatar = localAvatarRef.current;
    if (avatar) {
      applyPlayerAppearance(avatar, multiplayer.self?.appearance ?? appearance ?? DEFAULT_PLAYER_APPEARANCE);
      applyAvatarTransparency(avatar, multiplayer.self?.transparency ?? 0);
    }
  }, [multiplayer.self, appearance]);

  /** Draws each player's in-game model (a clone of the live avatar) onto a small offscreen canvas for the menu. */
  takeSnapshotsRef.current = () => {
    const pictures: Record<string, string> = {};
    try {
      let renderer = snapshotRendererRef.current;
      if (!renderer) {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(1);
        renderer.setSize(180, 240, false);
        snapshotRendererRef.current = renderer;
      }
      const scene = new THREE.Scene();
      scene.add(new THREE.AmbientLight(0xffffff, 0.95));
      const light = new THREE.DirectionalLight(0xffffff, 0.8);
      light.position.set(3, 6, 8);
      scene.add(light);
      const camera = new THREE.PerspectiveCamera(28, 180 / 240, 0.1, 100);
      camera.position.set(0, 3.1, 14.5);
      camera.lookAt(0, 3, 0);
      const targets: Array<[string, THREE.Group]> = [];
      const selfId = multiplayerRef.current.self?.id;
      if (selfId && localAvatarRef.current) targets.push([selfId, localAvatarRef.current]);
      for (const [id, visual] of remotePlayersRef.current) targets.push([id, visual.avatar]);
      for (const [id, avatar] of targets) {
        const clone = avatar.clone(true);
        clone.position.set(0, 0, 0);
        clone.rotation.set(0, 0.4, 0);
        clone.scale.set(1, 1, 1);
        clone.visible = true;
        const helpers: THREE.Object3D[] = [];
        clone.traverse((node) => { if ((node as THREE.Sprite).isSprite || /ForceField|Frozen|Sparkles/.test(node.name)) helpers.push(node); });
        helpers.forEach((node) => node.parent?.remove(node));
        scene.add(clone);
        renderer.setClearColor(0x000000, 0);
        renderer.render(scene, camera);
        pictures[id] = renderer.domElement.toDataURL('image/png');
        scene.remove(clone);
      }
    } catch {
      /* Without WebGL the menu falls back to initials. */
    }
    return pictures;
  };

  const changeMenuOpen = useCallback((open: boolean) => {
    pauseOpenRef.current = open;
    setMenuOpen(open);
    if (open) window.setTimeout(() => setMenuSnapshots(takeSnapshotsRef.current()), 40);
  }, []);

  const menuPlayers = useMemo(() => {
    const selfId = multiplayer.self?.id;
    return [...(multiplayer.self ? [multiplayer.self] : []), ...multiplayer.players].map((player) => ({
      id: player.id,
      name: player.displayName,
      subtitle: player.id === selfId ? 'You' : player.isBot ? `Bot${player.botLevel ? ` · ${player.botLevel}★` : ''}` : player.username ? `@${player.username}` : 'Player',
      isSelf: player.id === selfId,
      isBot: !!player.isBot,
    }));
  }, [multiplayer.self, multiplayer.players]);

  const onOpenMenu = useCallback(() => {
    changeMenuOpen(true);
    if (getGamePointerLockElement()) {
      pointerUnlockRequestedRef.current = true;
      exitGamePointerLock();
    }
  }, [changeMenuOpen]);

  const onBackpackToggle = useCallback((open: boolean) => {
    if (!open) return;
    keyStateRef.current?.clear();
    if (getGamePointerLockElement()) {
      pointerUnlockRequestedRef.current = true;
      exitGamePointerLock();
    }
  }, []);

  const onHotbarSelect = useCallback((slot: number) => {
    const bar = hotbarRef.current;
    if (bar.length === 0) return;
    const next = slot === selectedSlotRef.current ? -1 : Math.max(0, Math.min(bar.length - 1, slot));
    selectedSlotRef.current = next;
    setSelectedHotbarSlot(next);
    const selected = bar[Math.max(0, next)] ?? bar[0]!;
    selectedToolNameRef.current = next >= 0 ? selected : null;
    multiplayerRef.current.sendEquip(selected as (typeof TOOLS)[number]);
  }, []);

  // Keep the equipped tool selected when slots shift (a tool was gained, lost or rearranged).
  useEffect(() => {
    const bar = inventory.hotbar;
    const current = selectedSlotRef.current;
    const name = selectedToolNameRef.current;
    if (current < 0 || !name) {
      if (current >= bar.length) { selectedSlotRef.current = bar.length ? bar.length - 1 : -1; setSelectedHotbarSlot(selectedSlotRef.current); }
      return;
    }
    const index = bar.indexOf(name);
    if (index === current) return;
    if (index >= 0) {
      selectedSlotRef.current = index;
      setSelectedHotbarSlot(index);
      return;
    }
    // The equipped tool was taken away: fall back to the neighbouring slot, or to empty hands.
    const next = bar.length ? Math.min(current, bar.length - 1) : -1;
    selectedSlotRef.current = next;
    setSelectedHotbarSlot(next);
    selectedToolNameRef.current = next >= 0 ? bar[next]! : null;
    if (next >= 0) multiplayerRef.current.sendEquip(bar[next] as (typeof TOOLS)[number]);
  }, [inventory.hotbar]);

  const onRocketBootsToggle = useCallback(() => {
    const next = !rocketBootsActiveRef.current && rocketBootFuelRef.current > 1;
    if (next) {
      const bootsSlot = hotbarRef.current.indexOf('RocketBoots');
      if (bootsSlot >= 0 && selectedSlotRef.current !== bootsSlot) {
        selectedSlotRef.current = bootsSlot;
        selectedToolNameRef.current = 'RocketBoots';
        setSelectedHotbarSlot(bootsSlot);
        multiplayerRef.current.sendEquip('RocketBoots');
      }
    }
    rocketBootsActiveRef.current = next;
    setRocketBootsActive(next);
  }, []);

  const onChatSubmit = useCallback((message: string) => {
    if (guest && !localSinglePlayer) {
      setNotices(['Sign in to chat']);
      return;
    }
    multiplayerRef.current.sendChat(message);
  }, [guest, localSinglePlayer]);

  const onResume = useCallback(() => {
    changeMenuOpen(false);
    if (
      shiftLockActiveRef.current ||
      !mouseUnlockedByShiftRef.current
    ) {
      void requestGamePointerLock(canvasRef.current);
    }
  }, [changeMenuOpen]);

  const onReset = useCallback(() => {
    changeMenuOpen(false);
    killPlayerRef.current?.();
  }, [changeMenuOpen]);

  const onLeave = useCallback(() => {
    keyStateRef.current?.clear();
    changeMenuOpen(false);
    if (getGamePointerLockElement()) {
      pointerUnlockRequestedRef.current = true;
      exitGamePointerLock();
    }
    onLeaveGame();
  }, [changeMenuOpen, onLeaveGame]);

  const onVolumeChange = useCallback((value: number) => {
    const next = Math.max(0, Math.min(1, value));
    volumeRef.current = next;
    setVolume(next);
  }, []);

  const onSensitivityChange = useCallback((value: number) => {
    const next = Math.max(0.5, Math.min(3, value));
    sensitivityRef.current = next;
    setSensitivity(next);
  }, []);

  const onGraphicsQualityChange = useCallback((value: GraphicsQuality) => {
    const normalized = Math.max(1, Math.min(10, Math.round(Number(value)))) as GraphicsQuality;
    graphicsQualityRef.current = normalized;
    setGraphicsQuality(normalized);
    saveGraphicsQuality(normalized);
  }, []);

  const onCameraModeChange = useCallback((value: CameraMode) => {
    const normalized: CameraMode = value === 'Follow' ? 'Follow' : 'Default';
    cameraModeRef.current = normalized;
    setCameraMode(normalized);
    saveCameraMode(normalized);
  }, []);

  const onMaxFrameRateChange = useCallback((value: number) => {
    const next = [30, 60, 120, 240, 0].includes(value) ? value : 60;
    maxFrameRateRef.current = next;
    setMaxFrameRate(next);
    void saveMaxFramerate?.(next);
  }, [saveMaxFramerate]);

  const onBackgroundTransparencyChange = useCallback((value: number) => {
    setBackgroundTransparency(Math.max(0, Math.min(100, value)));
  }, []);

  const onKeyBindingChange = useCallback((action: GameControl, code: string) => {
    const previous = keyBindingsRef.current;
    const conflict = (Object.entries(previous) as [GameControl, string][]).find(
      ([otherAction, boundCode]) => otherAction !== action && boundCode === code,
    );
    const next = { ...previous, [action]: code };
    if (conflict) next[conflict[0]] = previous[action];
    keyBindingsRef.current = next;
    setKeyBindings(next);
  }, []);

  const onToggleFullscreen = useCallback(() => {
    type SafariDocument = Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void | Promise<void>;
    };
    type SafariElement = HTMLElement & {
      webkitRequestFullscreen?: () => void | Promise<void>;
    };
    const currentDocument = document as SafariDocument;
    const fullscreenElement =
      currentDocument.fullscreenElement ??
      currentDocument.webkitFullscreenElement ??
      null;
    if (fullscreenElement) {
      const exit =
        currentDocument.exitFullscreen?.bind(currentDocument) ??
        currentDocument.webkitExitFullscreen?.bind(currentDocument);
      if (!exit) {
        setNotices(['Could not exit fullscreen mode']);
        return;
      }
      void Promise.resolve(exit()).catch(() => {
        setNotices(['Could not exit fullscreen mode']);
      });
      return;
    }
    const root = document.documentElement as SafariElement;
    const enter =
      root.requestFullscreen?.bind(root) ??
      root.webkitRequestFullscreen?.bind(root);
    if (!enter) {
      setNotices(['Fullscreen is not available in this browser']);
      return;
    }
    void Promise.resolve(enter()).catch(() => {
      setNotices(['Fullscreen is not available in this browser']);
    });
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      const currentDocument = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      setFullscreen(
        Boolean(
          currentDocument.fullscreenElement ??
            currentDocument.webkitFullscreenElement,
        ),
      );
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    syncFullscreen();
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const onShiftLockToggle = useCallback(() => {
    const next = !shiftLockAllowedRef.current;
    shiftLockAllowedRef.current = next;
    setShiftLockEnabled(next);
    if (!next) {
      shiftLockActiveRef.current = false;
      setShiftLockActive(false);
      mouseUnlockedByShiftRef.current = true;
      const canvas = canvasRef.current;
      if (getGamePointerLockElement() === canvas) {
        pointerUnlockRequestedRef.current = true;
        exitGamePointerLock();
      }
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let animationFrame = 0;
    let renderer: RendererLike | undefined;
    let activeCanvas = canvas;
    const keyState = new Set<string>();
    keyStateRef.current = keyState;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const staticParts: RuntimePart[] = [];
    // Rocket Arena lava glows and pulses so the deadly red patches read clearly against the safe brown floor.
    const lavaMaterials: THREE.MeshStandardMaterial[] = [];
    const pickableMeshes: THREE.Mesh[] = [];
    const collisionGrid = new Map<string, RuntimePart[]>();
    const projectiles: Projectile[] = [];
    const explosions: Explosion[] = [];
    const processedServerExplosionIds = new Set<string>();
    const paintSplatEffects: PaintSplatEffect[] = [];
    const billboardTextures: THREE.Texture[] = [];
    const armedBombs: ArmedBomb[] = [];
    const regenerationTimers = new Map<string, number>();
    const regenerationCycles = new Map<string, RegenerationCycle>();
    const debrisPieces: DebrisPiece[] = [];
    const ladderZones: LadderZone[] = [];
    let bouncerParts: RuntimePart[] = [];
    const geometryCache = new Map<number, THREE.BufferGeometry>();
    const materialCache = new Map<string, THREE.Material>();
    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let avatar: THREE.Group;
    let avatarReady = false;
    let place: CrossroadsPlaceData;
    let spawnPosition = new THREE.Vector3();
    let playerPosition = new THREE.Vector3();
    let playerVelocity = new THREE.Vector3();
    let yaw = 0;
    let pitch = 0.13;
    let grounded = false;
    let lastFrame = performance.now();
    let appliedGraphicsQuality: GraphicsQuality | null = null;
    let elapsed = 0;
    const seenChatMessageIds = new Set<string>();
    const seenProjectileIds = new Set<string>();
    const seenWorldDamageIds = new Set<string>();
    const seenTrowelWallIds = new Set<string>();
    const seenTrowelWallDamageIds = new Set<string>();
    const appliedPaintColorPaths = new Map<string, number>();
    const seenPaintSplatIds = new Set<string>();
    const seenExplosionIds = new Set<string>();
    let nextNetworkUpdate = 0;
    let currentSpawnIndex = 0;
    let nextRocketAt = 0;
    let nextMultiLauncherAt = 0;
    let nextWallAt = 0;
    let nextSlingshotAt = 0;
    let nextSuperballAt = 0;
    let nextPaintballAt = 0;
    let nextBombAt = 0;
    let nextSwordAt = 0;
    let nextBouncerAt = 0;
    let nextArmorClaimAt = 0;
    let nextFuelUiAt = 0;
    let deathRespawnAt: number | null = null;
    let deathCollapseStartedAt: number | null = null;
    let deathAnimationStartedAt: number | null = null;
    let deathAnimationName = 'bricks';
    let deathAnimationOriginY = 0;
    let deathAnimationScattered = false;
    let deathMaterials: AvatarDeathMaterialState[] = [];
    let toolUseUntil = 0;
    let toolUseStartedAt = 0;
    let activeToolUseSlot = -1;
    let ladderClimbing = false;
    let cameraDistance = 15;
    let firstPerson = false;
    let lastPointerLocked = false;
    let selectedToolModel = -1;
    let swordSwingUntil = 0;
    let swordSwingStartedAt = 0;
    let lastSwordAttackAt = Number.NEGATIVE_INFINITY;
    let swordAttackKind: 'slash' | 'lunge' = 'slash';
    let landingAnimationUntil = 0;
    let audioContext: AudioContext | undefined;
    let armorClaim: RuntimePart | undefined;
    let sfothArmorPickups: RuntimePart[] = [];
    let armorCollected = false;
    let armorClaimedBy: string | null | undefined;
    let lastNoticed = '';
    let active = false;
    let healthValue = 100;
    let maximumHealth = 100;
    let resizeHandler: (() => void) | undefined;
    let heldTools: THREE.Group | undefined;
    let firstPersonTools: THREE.Group | undefined;
    let leftLeg: THREE.Group | undefined;
    let rightLeg: THREE.Group | undefined;
    let leftArm: THREE.Group | undefined;
    let rightArm: THREE.Group | undefined;
    let torsoMesh: THREE.Mesh | undefined;
    let headMesh: THREE.Mesh | undefined;
    let spinningHazard: RuntimePart | undefined;
    let sfothWorld: SfothWorld | undefined;
    let sfothCombat: SfothCombat | undefined;
    toolRackGame = gameId;
    let spinningHazardStartRotation: CrossroadsPartData['rotation'] | undefined;
    let nextHazardDamageAt = 0;

    const showNotice = (text: string) => {
      if (lastNoticed === text) return;
      lastNoticed = text;
      if (text.startsWith('ACHIEVEMENT::')) { setNotices(current => [...current, text].slice(-5)); return; }
      setNotices([text]);
      window.setTimeout(() => { setNotices((current) => current.filter((notice) => notice !== text)); if (lastNoticed === text) lastNoticed = ''; }, 2600);
    };

    const beginPlayerDeath = () => {
      if (deathRespawnAt !== null) return;
      deathRespawnAt = elapsed + 3.5;
      if (deathSoundPath) {
        const deathAudio = new Audio(
          `${import.meta.env.BASE_URL}api/storage${deathSoundPath}`,
        );
        void deathAudio.play().catch(() => undefined);
      }
      keyState.clear();
      playerVelocity.set(0, 0, 0);
      if (armorCollected) {
        armorCollected = false;
        setPlayerMaxHealth(100);
        setArmorFound(false);
      }
      if (avatarReady) {
        restoreAvatarDeathMaterials(deathMaterials);
        deathMaterials = [];
        deathAnimationName = multiplayerRef.current.self?.deathEffect ?? deathEffect ?? 'bricks';
        deathAnimationStartedAt = elapsed;
        deathAnimationOriginY = avatar.position.y;
        deathAnimationScattered = false;
        deathCollapseStartedAt = null;
        avatar.scale.set(1, 1, 1);
        avatar.rotation.x = 0;
        avatar.rotation.z = 0;
        if (deathAnimationName === 'collapse') {
          deathCollapseStartedAt = elapsed;
          avatar.visible = true;
        } else if (deathAnimationName === 'ragdoll') {
          avatar.visible = true;
        } else if (deathAnimationName === 'fade') {
          avatar.visible = true;
          deathMaterials = tintAvatarForDeath(avatar, '#ffffff', true);
        } else if (deathAnimationName === 'solidification') {
          avatar.visible = true;
          deathMaterials = tintAvatarForDeath(avatar, '#9299a3');
        } else if (deathAnimationName === 'ascension') {
          avatar.visible = true;
          deathMaterials = tintAvatarForDeath(avatar, '#fff1b6', true);
        } else if (deathAnimationName === 'minecraft') {
          avatar.visible = true;
          deathMaterials = tintAvatarForDeath(avatar, '#d83b3b');
        } else if (deathAnimationName === 'explosion') {
          spawnExplosionVisual(avatar.getWorldPosition(new THREE.Vector3()), 5.5, true);
          scatterCharacter(scene, debrisPieces, avatar, elapsed);
          avatar.visible = false;
          deathAnimationScattered = true;
        } else {
          // The original free brick-death animation remains the default.
          scatterCharacter(scene, debrisPieces, avatar, elapsed);
          avatar.visible = false;
          deathAnimationScattered = true;
        }
      }
      firstPerson = false;
      if (firstPersonTools) firstPersonTools.visible = false;
      if (getGamePointerLockElement()) {
        pointerUnlockRequestedRef.current = true;
        exitGamePointerLock();
      }
      showNotice('You died');
    };

    const setPlayerHealth = (next: number) => {
      const wasAlive = healthValue > 0;
      healthValue = Math.max(0, Math.min(maximumHealth, next));
      setHealth(healthValue);
      if (wasAlive && healthValue <= 0) beginPlayerDeath();
    };
    applyNetworkHealthRef.current = (nextHealth, hasArmor) => {
      if (hasArmor) {
        armorCollected = true;
        setPlayerMaxHealth(200);
        setArmorFound(true);
      } else if (nextHealth <= 0 && armorCollected) {
        armorCollected = false;
        setPlayerMaxHealth(100);
        setArmorFound(false);
      }
      setPlayerHealth(nextHealth);
    };

    const setPlayerMaxHealth = (next: number) => {
      maximumHealth = next;
      setMaxHealth(next);
    };

    const playRetroSound = (kind: 'sword' | 'shot' | 'bomb' | 'rocket' | 'wall' | 'explosion') => {
      if (volumeRef.current <= 0) return;
      const AudioContextConstructor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextConstructor) return;
      audioContext ??= new AudioContextConstructor();
      if (audioContext.state === 'suspended') void audioContext.resume();
      const sounds = {
        sword: [430, 180, 0.13],
        shot: [720, 260, 0.1],
        bomb: [320, 620, 0.18],
        rocket: [190, 65, 0.3],
        wall: [240, 125, 0.18],
        explosion: [110, 38, 0.35],
      } as const;
      const [startFrequency, endFrequency, duration] = sounds[kind];
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      oscillator.type = kind === 'explosion' || kind === 'rocket' ? 'sawtooth' : 'square';
      oscillator.frequency.setValueAtTime(startFrequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
      gain.gain.setValueAtTime(0.045 * volumeRef.current, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + duration);
    };

    const makePartMesh = (data: CrossroadsPartData) => {
      let geometry = geometryCache.get(data.shape);
      if (!geometry) {
        if (data.shape === 0) {
          geometry = new THREE.SphereGeometry(0.5, 12, 8);
        } else if (data.shape === 2) {
          geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
          geometry.rotateZ(Math.PI / 2);
        } else {
          geometry = new THREE.BoxGeometry(1, 1, 1);
        }
        geometryCache.set(data.shape, geometry);
      }
      const materialKey = `${data.color ?? data.brickColor}:${data.transparency}:${data.reflectance}`;
      let material = materialCache.get(materialKey);
      if (!material) {
        const partColor = data.color ?? brickColorToHex(data.brickColor);
        material = new THREE.MeshLambertMaterial({
          color: partColor,
          transparent: data.transparency > 0,
          opacity: 1 - data.transparency,
          depthWrite: data.transparency === 0,
          side: THREE.DoubleSide,
          emissive: data.reflectance > 0 ? partColor : 0,
          emissiveIntensity: data.reflectance * 0.16,
        });
        materialCache.set(materialKey, material);
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = data.name;
      mesh.position.fromArray(data.position);
      mesh.scale.fromArray(data.size);
      mesh.rotation.setFromRotationMatrix(modelMatrix(data.rotation));
      mesh.userData.crossroadsPart = true;
      mesh.userData.path = data.path;
      // Small trim pieces remain visible and receive shadows, but do not each
      // render into the shadow map. This removes most tiny static shadow casters
      // from the 1,650-part map while preserving major structure silhouettes.
      mesh.castShadow =
        data.transparency < 0.1 && Math.max(data.size[0], data.size[1], data.size[2]) >= 5.5;
      mesh.receiveShadow = true;
      return mesh;
    };

    const cellsFor = (part: RuntimePart) => {
      const [x, , z] = part.data.position;
      const minX = Math.floor((x - part.halfX) / CELL_SIZE);
      const maxX = Math.floor((x + part.halfX) / CELL_SIZE);
      const minZ = Math.floor((z - part.halfZ) / CELL_SIZE);
      const maxZ = Math.floor((z + part.halfZ) / CELL_SIZE);
      const keys: string[] = [];
      for (let gx = minX; gx <= maxX; gx += 1) {
        for (let gz = minZ; gz <= maxZ; gz += 1) {
          keys.push(`${gx},${gz}`);
        }
      }
      return keys;
    };

    const indexPart = (part: RuntimePart) => {
      part.cellKeys = cellsFor(part);
      for (const key of part.cellKeys) {
        const cell = collisionGrid.get(key);
        if (cell) cell.push(part);
        else collisionGrid.set(key, [part]);
      }
    };

    const unindexPart = (part: RuntimePart) => {
      for (const key of part.cellKeys) {
        const cell = collisionGrid.get(key);
        if (!cell) continue;
        const index = cell.indexOf(part);
        if (index >= 0) cell.splice(index, 1);
        if (cell.length === 0) collisionGrid.delete(key);
      }
      part.cellKeys = [];
    };

    const nearbyParts = (x: number, z: number, reach = 5) => {
      const unique = new Set<RuntimePart>();
      const minX = Math.floor((x - reach) / CELL_SIZE);
      const maxX = Math.floor((x + reach) / CELL_SIZE);
      const minZ = Math.floor((z - reach) / CELL_SIZE);
      const maxZ = Math.floor((z + reach) / CELL_SIZE);
      for (let gx = minX; gx <= maxX; gx += 1) {
        for (let gz = minZ; gz <= maxZ; gz += 1) {
          for (const part of collisionGrid.get(`${gx},${gz}`) ?? []) unique.add(part);
        }
      }
      return unique;
    };

    const localPoint = (
      part: RuntimePart,
      x: number,
      y: number,
      z: number,
    ): [number, number, number] => {
      const [cx, cy, cz] = part.data.position;
      const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = part.data.rotation;
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;
      return [
        r0 * dx + r3 * dy + r6 * dz,
        r1 * dx + r4 * dy + r7 * dz,
        r2 * dx + r5 * dy + r8 * dz,
      ];
    };

    const orientedBoxFaceAt = (
      part: RuntimePart,
      x: number,
      z: number,
      upperFace: boolean,
    ) => {
      const [cx, cy, cz] = part.data.position;
      const [sx, sy, sz] = part.data.size;
      const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = part.data.rotation;
      const axes = [
        { size: sx, worldX: r0, worldY: r3, worldZ: r6, index: 0 },
        { size: sy, worldX: r1, worldY: r4, worldZ: r7, index: 1 },
        { size: sz, worldX: r2, worldY: r5, worldZ: r8, index: 2 },
      ];
      let verticalAxis = axes[0];
      for (const axis of axes.slice(1)) {
        if (Math.abs(axis.worldY) > Math.abs(verticalAxis.worldY)) {
          verticalAxis = axis;
        }
      }
      // A plank-like part (a long thin ramp) walks on its thin axis, even when the tilt is near 45 degrees and the
      // long axis happens to point more vertically.
      const thinAxis = axes.reduce((thinnest, axis) => (axis.size < thinnest.size ? axis : thinnest));
      if (
        thinAxis !== verticalAxis &&
        Math.abs(thinAxis.worldY) > 0.52 &&
        axes.every((axis) => axis === thinAxis || axis.size >= thinAxis.size * 2)
      ) {
        verticalAxis = thinAxis;
      }
      if (Math.abs(verticalAxis.worldY) <= 0.52) return undefined;

      const faceDirection =
        Math.sign(verticalAxis.worldY) * (upperFace ? 1 : -1);
      const worldY =
        cy +
        (faceDirection * verticalAxis.size / 2 -
          verticalAxis.worldX * (x - cx) -
          verticalAxis.worldZ * (z - cz)) /
          verticalAxis.worldY;
      const local = localPoint(part, x, worldY, z);
      const halfSizes = [sx / 2, sy / 2, sz / 2];
      const horizontalReach = [
        PLAYER_RADIUS * Math.hypot(r0, r6),
        PLAYER_RADIUS * Math.hypot(r1, r7),
        PLAYER_RADIUS * Math.hypot(r2, r8),
      ];
      for (let index = 0; index < 3; index += 1) {
        if (index === verticalAxis.index) continue;
        if (
          Math.abs(local[index]) >
          halfSizes[index] + horizontalReach[index]
        ) {
          return undefined;
        }
      }
      return worldY;
    };

    const topSurfaceAt = (part: RuntimePart, x: number, z: number) => {
      const [cx, cy, cz] = part.data.position;
      const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = part.data.rotation;
      const [sx, sy, sz] = part.data.size;
      if (part.data.shape === 0) {
        const dx = x - cx;
        const dz = z - cz;
        const halfX = sx / 2 + PLAYER_RADIUS;
        const halfY = sy / 2;
        const halfZ = sz / 2 + PLAYER_RADIUS;
        const localX = r0 * dx + r6 * dz;
        const localY = r1 * dx + r7 * dz;
        const localZ = r2 * dx + r8 * dz;
        const a =
          (r3 / halfX) ** 2 +
          (r4 / halfY) ** 2 +
          (r5 / halfZ) ** 2;
        const b =
          (2 * r3 * localX) / (halfX * halfX) +
          (2 * r4 * localY) / (halfY * halfY) +
          (2 * r5 * localZ) / (halfZ * halfZ);
        const c =
          (localX / halfX) ** 2 +
          (localY / halfY) ** 2 +
          (localZ / halfZ) ** 2 -
          1;
        const discriminant = b * b - 4 * a * c;
        if (a <= 1e-8 || discriminant < 0) return undefined;
        return cy + (-b + Math.sqrt(discriminant)) / (2 * a);
      }
      if (part.data.shape === 2) {
        if (r4 <= 0.52) return undefined;
        const worldY =
          cy + (sy / 2 - r1 * (x - cx) - r7 * (z - cz)) / r4;
        const [localX, , localZ] = localPoint(part, x, worldY, z);
        const radiusX = sx / 2 + PLAYER_RADIUS;
        const radiusZ = sz / 2 + PLAYER_RADIUS;
        if ((localX / radiusX) ** 2 + (localZ / radiusZ) ** 2 > 1) {
          return undefined;
        }
        return worldY;
      }

      // Imported ramps can have local X or Z as their vertical axis.
      return orientedBoxFaceAt(part, x, z, true);
    };

    const isLadderCollisionPart = (part: RuntimePart) =>
      part.data.path.includes('Ladder') ||
      (part.data.path[0] === 'Hideout' &&
        part.data.path[1] === 'Model' &&
        part.data.path[2] === 'Model' &&
        part.data.name === 'Block' &&
        Math.abs(part.data.position[0] - 113.5) < 0.1);

    const canOccupy = (x: number, y: number, z: number) => {
      if (multiplayerRef.current.adminSettings.noclip) return true;
      for (const part of nearbyParts(x, z, PLAYER_RADIUS + 2)) {
        if (
          part.removed ||
          !part.data.canCollide ||
          (part.data.transparency >= 0.98 && gameId !== 'sfoth')
        ) {
          continue;
        }
        if (ladderClimbing && isLadderCollisionPart(part)) continue;
        const [lx, ly, lz] = localPoint(part, x, y, z);
        const [r0, r1, , r3, r4, , r6, r7] = part.data.rotation;
        const [sx, sy, sz] = part.data.size;
        const feet = y - HALF_HEIGHT;
        const top = topSurfaceAt(part, x, z);
        if (top !== undefined && feet >= top - 0.16) continue;

        const supportX =
          HALF_HEIGHT * Math.abs(r3) +
          PLAYER_RADIUS * Math.hypot(r0, r6);
        const supportY =
          HALF_HEIGHT * Math.abs(r4) +
          PLAYER_RADIUS * Math.hypot(r1, r7);
        const supportZ =
          HALF_HEIGHT * Math.abs(part.data.rotation[5]) +
          PLAYER_RADIUS * Math.hypot(part.data.rotation[2], part.data.rotation[8]);
        const intersectsPart =
          part.data.shape === 0
            ? (lx / (sx / 2 + supportX)) ** 2 +
                (ly / (sy / 2 + supportY)) ** 2 +
                (lz / (sz / 2 + supportZ)) ** 2 <
              1
            : part.data.shape === 2
              ? Math.abs(ly) < sy / 2 + supportY - 0.025 &&
                (lx / (sx / 2 + supportX)) ** 2 +
                  (lz / (sz / 2 + supportZ)) ** 2 <
                  1
              : Math.abs(lx) < sx / 2 + supportX &&
                Math.abs(ly) < sy / 2 + supportY - 0.025 &&
                Math.abs(lz) < sz / 2 + supportZ;
        if (intersectsPart) {
          return false;
        }
      }
      return true;
    };

    const tryStepUp = (x: number, y: number, z: number) => {
      if (multiplayerRef.current.adminSettings.noclip) return 0;
      if (!grounded || playerVelocity.y > 0) return 0;
      const feet = y - HALF_HEIGHT;
      let smallestRise = Infinity;
      for (const part of nearbyParts(x, z, PLAYER_RADIUS + 1)) {
        if (
          part.removed ||
          !part.data.canCollide ||
          (part.data.transparency >= 0.98 && gameId !== 'sfoth') ||
          (ladderClimbing && isLadderCollisionPart(part))
        ) {
          continue;
        }
        const top = topSurfaceAt(part, x, z);
        if (top === undefined) continue;
        const rise = top - feet;
        if (rise <= 0.03 || rise > MAX_STEP_HEIGHT || rise >= smallestRise) continue;
        const steppedCenterY = top + HALF_HEIGHT + 0.06;
        if (canOccupy(x, steppedCenterY, z)) smallestRise = rise;
      }
      return Number.isFinite(smallestRise) ? smallestRise : 0;
    };

    const updateGround = (previousY: number, nextY: number, x: number, z: number) => {
      if (multiplayerRef.current.adminSettings.noclip) return nextY;
      if (playerVelocity.y > 0) return nextY;
      const previousFeet = previousY - HALF_HEIGHT;
      const nextFeet = nextY - HALF_HEIGHT;
      let bestTop = -Infinity;
      let topPart: RuntimePart | undefined;
      for (const part of nearbyParts(x, z, PLAYER_RADIUS + 1)) {
        if (
          part.removed ||
          !part.data.canCollide ||
          (part.data.transparency >= 0.98 && gameId !== 'sfoth')
        ) {
          continue;
        }
        if (ladderClimbing && isLadderCollisionPart(part)) continue;
        const top = topSurfaceAt(part, x, z);
        if (top === undefined) continue;
        const crossedSurface =
          previousFeet >= top - 0.18 && nextFeet <= top + 0.04;
        const stepUp =
          grounded &&
          top > previousFeet &&
          top - previousFeet <= MAX_STEP_HEIGHT;
        if (crossedSurface || stepUp) {
          if (top > bestTop) {
            bestTop = top;
            topPart = part;
          }
        }
      }
      if (bestTop > -Infinity) {
        if (
          topPart?.data.name.toLowerCase().includes('bouncer') &&
          elapsed >= nextBouncerAt
        ) {
          playerVelocity.y = 200;
          grounded = false;
          nextBouncerAt = elapsed + 0.5;
          showNotice('Boing!');
        } else {
          playerVelocity.y = 0;
          grounded = true;
        }
        return bestTop + HALF_HEIGHT;
      }
      grounded = false;
      return nextY;
    };

    const addRuntimePart = (data: CrossroadsPartData, register = true) => {
      const mesh = makePartMesh(data);
      scene.add(mesh);
      pickableMeshes.push(mesh);
      const extent = boundsFor(data);
      const runtime: RuntimePart = {
        data,
        mesh,
        removed: false,
        cellKeys: [],
        halfX: extent.x,
        halfY: extent.y,
        halfZ: extent.z,
      };
      mesh.userData.runtimePart = runtime;
      staticParts.push(runtime);
      if (register) indexPart(runtime);
      return runtime;
    };

    const removeRuntimePart = (part: RuntimePart, breakApart = false) => {
      if (part.removed) return;
      if (breakApart) {
        scatterBricks(
          scene,
          debrisPieces,
          part.mesh,
          part.data.size,
          part.data.color ?? brickColorToHex(part.data.brickColor),
          elapsed,
        );
      }
      part.removed = true;
      scene.remove(part.mesh);
      unindexPart(part);
      const index = pickableMeshes.indexOf(part.mesh);
      if (index >= 0) pickableMeshes.splice(index, 1);
    };

    const restoreRuntimePart = (part: RuntimePart) => {
      if (!part.removed) return;
      part.removed = false;
      scene.add(part.mesh);
      indexPart(part);
      pickableMeshes.push(part.mesh);
    };

    const regenerationGroupForPart = (part: RuntimePart): string | undefined => {
      const root = part.data.path[0];
      const existingGroup = REGENERATION_GROUP_BY_ROOT[root];
      if (existingGroup) return existingGroup;
      // The converted Rocket Arena place groups its breakable arena bricks under
      // Regen/Cube. Match the authoritative server filter so clients scatter the
      // same parts without ever destroying lava, spawn markers, or huge supports.
      if (gameId === 'rocket-arena' && (root === 'Regen' || root === 'Cube')) {
        const size = part.data.size;
        if (Math.max(...size) <= 18 && Math.min(...size) < 12) return 'Rocket Arena';
      }
      return undefined;
    };

    const damageMapAt = (
      center: THREE.Vector3,
      radius: number,
      replicate = true,
      restoreDelay = DAMAGE_REGENERATION_DELAY,
    ) => {
      if (replicate) {
        multiplayerRef.current.sendWorldDamage({
          x: center.x,
          y: center.y,
          z: center.z,
          radius,
        });
      }
      const affectedGroups = new Set<string>();
      for (const part of staticParts) {
        if (part.removed) continue;
        const group = regenerationGroupForPart(part);
        if (!group) continue;
        const dx = Math.max(0, Math.abs(center.x - part.mesh.position.x) - part.halfX);
        const dy = Math.max(0, Math.abs(center.y - part.mesh.position.y) - part.halfY);
        const dz = Math.max(0, Math.abs(center.z - part.mesh.position.z) - part.halfZ);
        if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
        removeRuntimePart(part, true);
        affectedGroups.add(group);
      }
      for (const group of affectedGroups) {
        regenerationTimers.set(group, elapsed + restoreDelay);
      }
      if (affectedGroups.size > 0) showNotice('Map structures damaged');
    };

    const restoreGroup = (group: string) => {
      for (const part of staticParts) {
        if (
          part.removed &&
          regenerationGroupForPart(part) === group
        ) {
          restoreRuntimePart(part);
        }
      }
    };

    const nextOriginalRegenerationDelay = () =>
      ORIGINAL_REGENERATION_TIME * (1 - Math.random() * 0.8);

    const restoreRegeneratingSections = () => {
      for (const [group, restoreAt] of regenerationTimers) {
        if (elapsed < restoreAt || regenerationCycles.get(group)?.restoreAt !== undefined) continue;
        restoreGroup(group);
        regenerationTimers.delete(group);
        showNotice(`${group} regenerated`);
      }

      for (const [group, cycle] of regenerationCycles) {
        if (cycle.restoreAt !== undefined) {
          if (elapsed < cycle.restoreAt) continue;
          restoreGroup(group);
          regenerationTimers.delete(group);
          delete cycle.restoreAt;
          cycle.nextAt = elapsed + nextOriginalRegenerationDelay();
          showNotice(`${group} regenerated`);
          continue;
        }
        if (elapsed < cycle.nextAt) continue;
        for (const part of staticParts) {
          if (regenerationGroupForPart(part) === group) {
            removeRuntimePart(part);
          }
        }
        cycle.restoreAt = elapsed + ORIGINAL_REGENERATION_DELAY;
        const labels: Record<string, string> = {
          'Lost Temple': 'Regenerating Lost Temple...',
          Castle: 'Regenerating Blackrock Castle...',
          'Ramp and Trees': 'Regenerating Ramp and Trees...',
          Tower: 'Regenerating Tower...',
          Hideout: 'Regenerating Thieves Den...',
        };
        showNotice(labels[group] ?? `Regenerating ${group}...`);
      }
    };

    const getScreenRay = (clientX?: number, clientY?: number) => {
      const rect = activeCanvas.getBoundingClientRect();
      if (getGamePointerLockElement() === activeCanvas || clientX === undefined || clientY === undefined) {
        pointer.set(0, 0);
      } else {
        pointer.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1,
        );
      }
      raycaster.setFromCamera(pointer, camera);
      return raycaster.ray;
    };

    const aimHit = (clientX?: number, clientY?: number) => {
      getScreenRay(clientX, clientY);
      raycaster.far = 350;
      const intersections = raycaster.intersectObjects(pickableMeshes, false);
      return intersections[0];
    };

    const currentAimPoint = (clientX?: number, clientY?: number) => {
      const ray = getScreenRay(clientX, clientY);
      const hit = aimHit(clientX, clientY);
      return hit?.point ?? ray.origin.clone().addScaledVector(ray.direction, 160);
    };

    const spawnExplosionVisual = (position: THREE.Vector3, radius: number, isAdmin = false) => {
      const duration = isAdmin ? 0.95 : 0.45;
      const coreMaterial = new THREE.MeshBasicMaterial({ color: isAdmin ? 0xff5a18 : 0xffe18a, transparent: true, opacity: isAdmin ? 0.86 : 0.7, depthWrite: false });
      const core = new THREE.Mesh(new THREE.SphereGeometry(1, isAdmin ? 20 : 16, isAdmin ? 14 : 12), coreMaterial);
      core.position.copy(position); core.scale.setScalar(0.15); scene.add(core);
      explosions.push({ mesh: core, expiresAt: elapsed + duration, duration, visualKind: 'core', targetScale: isAdmin ? Math.max(8, radius * 2.2) : 8 });
      if (!isAdmin) return;
      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.075, 8, 28), ringMaterial);
      ring.position.copy(position); ring.rotation.x = Math.PI / 2; ring.scale.setScalar(0.25); scene.add(ring);
      explosions.push({ mesh: ring, expiresAt: elapsed + duration, duration, visualKind: 'ring', targetScale: Math.max(5.5, radius * 1.45) });
      for (let i = 0; i < 18; i += 1) {
        const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.12;
        const direction = new THREE.Vector3(Math.cos(angle), 0.25 + Math.random() * 1.1, Math.sin(angle)).normalize();
        const sparkMaterial = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffeaa0 : i % 3 === 1 ? 0xff6a22 : 0xf43d25, transparent: true, opacity: 0.95, depthWrite: false });
        const spark = new THREE.Mesh(new THREE.SphereGeometry(0.09 + Math.random() * 0.055, 6, 5), sparkMaterial);
        spark.position.copy(position); scene.add(spark);
        explosions.push({ mesh: spark, expiresAt: elapsed + 0.45 + Math.random() * 0.32, duration: 0.45 + Math.random() * 0.32, visualKind: 'spark', targetScale: 0.05, velocity: direction.multiplyScalar(4 + Math.random() * 8) });
      }
    };

    const explode = (
      position: THREE.Vector3,
      radius = 4,
      blastDamage = 100,
      kind: 'rocket' | 'timebomb' = 'rocket',
      projectileId?: string,
    ) => {
      playRetroSound('explosion');
      spawnExplosionVisual(position, radius, false);
      // Apply destruction immediately for client prediction; let the server validate
      // the projectile and broadcast authoritative world-damage/health events.
      damageMapAt(position, radius, false);
      if (projectileId) multiplayerRef.current.sendExplosion({ x: position.x, y: position.y, z: position.z, radius, damage: blastDamage, kind, projectileId });
      else multiplayerRef.current.sendWorldDamage({ x: position.x, y: position.y, z: position.z, radius });
    };

    const fireRocket = (target: THREE.Vector3) => {
      if (elapsed < nextRocketAt) {
        showNotice('Rocket is reloading');
        return;
      }
      nextRocketAt = elapsed + 3 * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const direction = target
        .clone()
        .sub(playerPosition.clone().add(new THREE.Vector3(0, 2, 0)))
        .normalize();
      const position = playerPosition
        .clone()
        .add(new THREE.Vector3(0, 2, 0))
        .addScaledVector(direction, 2.8);
      const missile = makeMissile();
      missile.position.copy(position);
      missile.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
      scene.add(missile);
      const velocity = direction.multiplyScalar(70);
      const projectileId = crypto.randomUUID();
      multiplayerRef.current.sendProjectile({
        id: projectileId,
        kind: 'rocket',
        position: [position.x, position.y, position.z],
        velocity: [velocity.x, velocity.y, velocity.z],
        damage: 100,
        duration: 10,
      });
      projectiles.push({
        mesh: missile,
        id: projectileId,
        velocity,
        kind: 'rocket',
        damage: 100,
        expiresAt: elapsed + 10,
      });
      playRetroSound('rocket');
    };

    const fireMultiLauncher = (target: THREE.Vector3) => {
      if (elapsed < nextMultiLauncherAt) { showNotice('Multi-Launcher is reloading'); return; }
      nextMultiLauncherAt = elapsed + MULTI_LAUNCHER_COOLDOWN_SECONDS * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const origin = playerPosition.clone().add(new THREE.Vector3(0, 2, 0));
      const forward = target.clone().sub(origin).normalize();
      const spread = [-0.20, -0.10, 0, 0.10, 0.20];
      for (const yawOffset of spread) {
        const direction = forward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yawOffset).normalize();
        const position = origin.clone().addScaledVector(direction, 2.8);
        const missile = makeMissile();
        missile.scale.setScalar(0.78);
        missile.position.copy(position);
        missile.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
        scene.add(missile);
        const velocity = direction.multiplyScalar(64);
        const projectileId = crypto.randomUUID();
        multiplayerRef.current.sendProjectile({ id: projectileId, kind: 'rocket', position: [position.x, position.y, position.z], velocity: [velocity.x, velocity.y, velocity.z], damage: MULTI_LAUNCHER_DAMAGE, duration: 8 });
        projectiles.push({ mesh: missile, id: projectileId, velocity, kind: 'rocket', damage: MULTI_LAUNCHER_DAMAGE, expiresAt: elapsed + 8 });
      }
      playRetroSound('rocket');
      showNotice('Multi-Launcher fired');
    };

    const fireSlingshot = (target: THREE.Vector3) => {
      if (elapsed < nextSlingshotAt) return;
      nextSlingshotAt = elapsed + 0.2 * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const head = playerPosition.clone().add(new THREE.Vector3(0, 2, 0));
      const delta = target.clone().sub(head);
      const horizontal = new THREE.Vector3(delta.x, 0, delta.z);
      const distance = Math.max(0.01, horizontal.length());
      const dx = distance - 5;
      const dy = delta.y;
      const speed = 85;
      const gravity = Math.abs(-9.81 * 20);
      const discriminant =
        speed ** 4 - gravity * (gravity * dx * dx + 2 * dy * speed * speed);
      let angle = Math.PI / 4;
      if (discriminant > 0 && dx > 0.01) {
        const root = Math.sqrt(discriminant);
        const lowArc = Math.atan((speed * speed - root) / (gravity * dx));
        angle = Math.max(0, lowArc);
      }
      const direction = horizontal.normalize();
      const launch = head.addScaledVector(direction, 5);
      const pellet = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 12, 10),
        new THREE.MeshLambertMaterial({ color: 0xa3a2a5 }),
      );
      pellet.position.copy(launch);
      scene.add(pellet);
      const velocity = new THREE.Vector3(
        direction.x * Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        direction.z * Math.cos(angle) * speed,
      );
      const projectileId = crypto.randomUUID();
      multiplayerRef.current.sendProjectile({
        id: projectileId,
        kind: 'pellet',
        position: [launch.x, launch.y, launch.z],
        velocity: [velocity.x, velocity.y, velocity.z],
        damage: 8,
        duration: 2,
      });
      projectiles.push({
        mesh: pellet,
        id: projectileId,
        velocity,
        kind: 'pellet',
        damage: 8,
        expiresAt: elapsed + 2,
      });
      playRetroSound('shot');
    };

    const fireSuperball = (target: THREE.Vector3) => {
      if (elapsed < nextSuperballAt) {
        showNotice('Superball is reloading');
        return;
      }
      nextSuperballAt = elapsed + 2 * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const direction = target
        .clone()
        .sub(playerPosition.clone().add(new THREE.Vector3(0, 2, 0)))
        .normalize();
      const ballColor = [0xc4281c, 0xf5cd30, 0x4b974b, 0x0d69ac][
        Math.floor(Math.random() * 4)
      ];
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(1, 16, 12),
        new THREE.MeshPhongMaterial({
          color: ballColor,
          shininess: 90,
          specular: 0xffffff,
        }),
      );
      ball.position
        .copy(playerPosition)
        .add(new THREE.Vector3(0, 2, 0))
        .addScaledVector(direction, 2);
      scene.add(ball);
      const velocity = direction.multiplyScalar(200).add(new THREE.Vector3(0, 10, 0));
      const projectileId = crypto.randomUUID();
      multiplayerRef.current.sendProjectile({
        id: projectileId,
        kind: 'superball',
        position: [ball.position.x, ball.position.y, ball.position.z],
        velocity: [velocity.x, velocity.y, velocity.z],
        damage: 40,
        duration: 5,
        color: ballColor,
      });
      projectiles.push({
        mesh: ball,
        id: projectileId,
        velocity,
        kind: 'superball',
        damage: 40,
        expiresAt: elapsed + 5,
      });
      playRetroSound('shot');
    };

    const firePaintball = (target: THREE.Vector3) => {
      if (elapsed < nextPaintballAt) return;
      nextPaintballAt = elapsed + 0.5 * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const head = playerPosition.clone().add(new THREE.Vector3(0, 2, 0));
      const direction = target.clone().sub(head).normalize();
      if (!Number.isFinite(direction.x) || direction.lengthSq() < 0.001) return;
      const colorPalette = [45, 119, 21, 24, 23, 105, 104].map((id) => brickColorToHex(id));
      const paintColor = colorPalette[Math.floor(Math.random() * colorPalette.length)];
      const position = head.clone().addScaledVector(direction, 8);
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 12, 10),
        new THREE.MeshLambertMaterial({ color: paintColor }),
      );
      ball.position.copy(position);
      scene.add(ball);
      const velocity = direction.multiplyScalar(100);
      const projectileId = crypto.randomUUID();
      multiplayerRef.current.sendProjectile({
        id: projectileId,
        kind: 'paintball',
        position: [position.x, position.y, position.z],
        velocity: [velocity.x, velocity.y, velocity.z],
        damage: 9,
        duration: 8,
        color: paintColor,
      });
      projectiles.push({
        mesh: ball,
        id: projectileId,
        velocity,
        kind: 'paintball',
        color: paintColor,
        damage: 9,
        expiresAt: elapsed + 8,
      });
      playRetroSound('shot');
    };

    const plantTimebomb = () => {
      if (elapsed < nextBombAt) {
        showNotice('Timebomb is reloading');
        return;
      }
      nextBombAt = elapsed + 6 * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const bombPosition = playerPosition
        .clone()
        .add(new THREE.Vector3(0, -1.2, 0))
        .addScaledVector(forward, 1.8);
      const material = new THREE.MeshLambertMaterial({ color: 0xc4281c });
      const bomb = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), material);
      bomb.name = 'ClassicTimebomb';
      bomb.position.copy(bombPosition);
      scene.add(bomb);
      const velocity = forward.multiplyScalar(8).add(new THREE.Vector3(0, 2.5, 0));
      const projectileId = crypto.randomUUID();
      multiplayerRef.current.sendProjectile({
        id: projectileId,
        kind: 'timebomb',
        position: [bombPosition.x, bombPosition.y, bombPosition.z],
        velocity: [velocity.x, velocity.y, velocity.z],
        damage: 0,
        duration: 6,
      });
      armedBombs.push({
        projectileId,
        mesh: bomb,
        position: bombPosition,
        velocity,
        detonatesAt: elapsed + 6,
        nextFlashAt: elapsed + 0.4,
        flash: false,
      });
      playRetroSound('bomb');
      showNotice('Timebomb planted');
    };

    const buildWall = () => {
      if (elapsed < nextWallAt) {
        showNotice('Wall tool is reloading');
        return;
      }
      nextWallAt = elapsed + 5 * Math.max(0.01, multiplayerRef.current.adminSettings.toolCooldownMultiplier);
      const rotationY = yaw;
      const right = new THREE.Vector3(Math.cos(rotationY), 0, -Math.sin(rotationY));
      const forward = new THREE.Vector3(Math.sin(rotationY), 0, Math.cos(rotationY));
      const wallBase = playerPosition
        .clone()
        .addScaledVector(forward, 7)
        .add(new THREE.Vector3(0, -HALF_HEIGHT, 0));
      const rotation: CrossroadsPartData['rotation'] = [
        Math.cos(rotationY),
        0,
        Math.sin(rotationY),
        0,
        1,
        0,
        -Math.sin(rotationY),
        0,
        Math.cos(rotationY),
      ];
      const palette = [
        0xc4281c, 0xf5cd30, 0x4b974b, 0x0d69ac, 0x957977,
        0x694028, 0xa3a2a5, 0xb4d2e4, 0x9b59b6, 0xda8541,
      ];
      const wallColor = palette[Math.floor(Math.random() * palette.length)];
      const wallId = crypto.randomUUID();
      multiplayerRef.current.sendTrowelWall({ x: wallBase.x, y: wallBase.y, z: wallBase.z, yaw: rotationY, color: wallColor, clientId: wallId });
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 12; column += 1) {
          const position = wallBase
            .clone()
            .addScaledVector(right, column - 5.5)
            .add(new THREE.Vector3(0, row + 0.5, 0))
            .addScaledVector(forward, 0.04);
          const brick = addRuntimePart({
            name: 'Wall Brick',
            path: ['Built by Player', 'ClassicTrowel'],
            position: position.toArray(),
            rotation,
            size: [1, 1, 1],
            color: wallColor,
            brickColor: 194,
            material: 256,
            shape: 1,
            transparency: 0,
            reflectance: 0,
            canCollide: true,
            className: 'Part',
          });
          brick.expiresAt = elapsed + 24;
          brick.wallId = wallId;
          brick.wallBrickIndex = row * 12 + column;
        }
      }
      playRetroSound('wall');
      showNotice('Wall placed');
    };

    const performToolAction = (clientX?: number, clientY?: number) => {
      const hotbarSlot = selectedSlotRef.current;
      if (hotbarSlot < 0) return;
      const selectedTool = multiplayerRef.current.self?.state.tool ?? hotbarRef.current[hotbarSlot] ?? hotbarRef.current[0];
      if (selectedTool === 'RocketBoots') {
        const nextActive = !rocketBootsActiveRef.current && rocketBootFuelRef.current > 1;
        rocketBootsActiveRef.current = nextActive;
        setRocketBootsActive(nextActive);
        showNotice(nextActive ? 'Rocket Boots engaged · hold jump to boost' : 'Rocket Boots disengaged');
        return;
      }
      const slot = TOOLS.indexOf(selectedTool as (typeof TOOLS)[number]);
      const hit = aimHit(clientX, clientY);
      const point = hit?.point ?? currentAimPoint(clientX, clientY);
      if (selectedTool === 'MultiLauncher') {
        fireMultiLauncher(point);
        activeToolUseSlot = 8;
        toolUseStartedAt = elapsed;
        toolUseUntil = elapsed + 0.5;
        return;
      }
      if (SFOTH_TOOL_DEFS[selectedTool]) {
        if (sfothCombat?.isFrozen()) return;
        const def = SFOTH_TOOL_DEFS[selectedTool];
        if (!def || elapsed < nextSwordAt) return;
        if (def.kind === 'utility') {
          nextSwordAt = elapsed + 0.4;
          sfothCombat?.use(selectedTool);
          activeToolUseSlot = selectedSlotRef.current;
          toolUseStartedAt = elapsed;
          toolUseUntil = elapsed + 0.3;
          return;
        }
        const lunge = elapsed - lastSwordAttackAt < def.windowSeconds;
        const duration = lunge ? 0.8 : 0.34;
        lastSwordAttackAt = elapsed;
        swordAttackKind = lunge ? 'lunge' : 'slash';
        swordSwingStartedAt = elapsed;
        swordSwingUntil = elapsed + duration;
        nextSwordAt = elapsed + (lunge ? 0.8 : 0.08);
        activeToolUseSlot = selectedSlotRef.current;
        toolUseStartedAt = elapsed;
        toolUseUntil = elapsed + duration;
        playRetroSound('sword');
        if (lunge && selectedTool === 'Illumina') sfothCombat?.startLeap(Math.sin(yaw), Math.cos(yaw), elapsed);
        else if (lunge) sfothCombat?.startHop(elapsed); // the original lunge is a short upward hop (10 studs/s for half a second)
        const localAvatar = localAvatarRef.current;
        if (localAvatar) {
          for (const visual of remotePlayersRef.current.values()) {
            if (visual.player.state.health > 0 && localAvatar.position.distanceTo(visual.avatar.position) <= def.reach + 0.5) {
              multiplayerRef.current.sendPlayerHit(visual.player.id, Math.max(1, lunge ? def.lunge : def.slash), selectedTool, undefined, undefined, lunge);
            }
          }
        }
        return;
      }
      if (slot === 0) {
        if (elapsed < nextSwordAt) return;
        const lunge = elapsed - lastSwordAttackAt < 0.2;
        const duration = lunge ? 0.8 : 0.34;
        lastSwordAttackAt = elapsed;
        swordAttackKind = lunge ? 'lunge' : 'slash';
        swordSwingStartedAt = elapsed;
        swordSwingUntil = elapsed + duration;
        nextSwordAt = elapsed + (lunge ? 0.8 : 0.08);
        activeToolUseSlot = slot;
        toolUseStartedAt = elapsed;
        toolUseUntil = elapsed + duration;
        playRetroSound('sword');
        showNotice(lunge ? 'Sword lunge' : 'Sword slash');
        const localAvatar = localAvatarRef.current;
        if (localAvatar) {
          for (const visual of remotePlayersRef.current.values()) {
            if (
              visual.player.state.health > 0 &&
              localAvatar.position.distanceTo(visual.avatar.position) <= 6
            ) {
              multiplayerRef.current.sendPlayerHit(
                visual.player.id,
                lunge ? 60 : 35,
                'ClassicSword',
              );
            }
          }
        }
        return;
      }
      activeToolUseSlot = slot;
      toolUseStartedAt = elapsed;
      toolUseUntil = elapsed + 0.42;
      if (slot === 1) {
        fireSlingshot(point);
        return;
      }
      if (slot === 2) {
        fireSuperball(point);
        return;
      }
      if (slot === 3) {
        plantTimebomb();
        return;
      }
      if (slot === 4) {
        buildWall();
        return;
      }
      if (slot === 5) {
        firePaintball(point);
        return;
      }
      if (slot === 6) {
        fireRocket(point);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || pauseOpenRef.current) return;
      if (getGamePointerLockElement() !== activeCanvas) {
        if (
          shiftLockActiveRef.current ||
          !mouseUnlockedByShiftRef.current
        ) {
          void requestGamePointerLock(activeCanvas).then((locked) => {
            if (locked) return;
            mouseUnlockedByShiftRef.current = true;
            showNotice('Drag to look · click to use tools');
            performToolAction(event.clientX, event.clientY);
          });
          return;
        }
        performToolAction(event.clientX, event.clientY);
        return;
      }
      performToolAction();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (pauseOpenRef.current) return;
      const sensitivity = sensitivityRef.current;
      const pointerLockedToGame = getGamePointerLockElement() === activeCanvas;
      const draggingToLook = (event.buttons & 1) !== 0 || (event.buttons & 2) !== 0;
      if (pointerLockedToGame || draggingToLook) {
        yaw -= event.movementX * 0.0038 * sensitivity;
        pitch = THREE.MathUtils.clamp(
          pitch + event.movementY * 0.0025 * sensitivity,
          -Math.PI / 2 + 0.015,
          Math.PI / 2 - 0.015,
        );
      }
    };

    const onPointerLockChange = () => {
      const locked = getGamePointerLockElement() === activeCanvas;
      setPointerLocked(locked);
      if (locked) pointerUnlockRequestedRef.current = false;
      const intentionalUnlock = pointerUnlockRequestedRef.current;
      if (!locked && intentionalUnlock) pointerUnlockRequestedRef.current = false;
      if (
        lastPointerLocked &&
        !locked &&
        !intentionalUnlock &&
        !pauseOpenRef.current &&
        healthValue > 0
      ) {
        changeMenuOpen(true);
        keyState.clear();
      }
      lastPointerLocked = locked;
      if (locked) showNotice(gameName);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.code === 'Escape' && adminPanelOpenRef.current) {
        event.preventDefault();
        setAdminPanelOpen(false);
        return;
      }
      if (event.code === 'Escape' && emoteWheelOpenRef.current) {
        event.preventDefault();
        setEmoteWheelOpen(false);
        return;
      }
      if ((event.code === 'Equal' || event.code === 'NumpadAdd') && multiplayerRef.current.adminAccess && !typingTarget(event.target)) {
        event.preventDefault();
        setAdminPanelOpen((current) => !current);
        return;
      }
      if (event.code === 'Escape') {
        event.preventDefault();
        if (pauseOpenRef.current) {
          changeMenuOpen(false);
          if (
            shiftLockActiveRef.current ||
            !mouseUnlockedByShiftRef.current
          ) {
            void requestGamePointerLock(activeCanvas);
          }
        } else {
          changeMenuOpen(true);
          if (getGamePointerLockElement()) exitGamePointerLock();
        }
        return;
      }
      if (event.code === 'Tab' && !pauseOpenRef.current) {
        event.preventDefault();
        setScoreboardOpen((current) => !current);
        return;
      }
      if (typingTarget(event.target)) return;
      if (pauseOpenRef.current) {
        // The game keeps running behind the menu, so movement keys still work (the menu no longer freezes you).
        const bound = keyBindingsRef.current;
        const movementKeys = [bound.forward, bound.backward, bound.left, bound.right, bound.jump, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        if (movementKeys.includes(event.code)) { keyState.add(event.code); event.preventDefault(); }
        return;
      }
      const shiftLockKey = keyBindingsRef.current.shiftLock;
      if (
        (event.code === shiftLockKey ||
          (shiftLockKey === 'ShiftLeft' && event.code === 'ShiftRight') ||
          (shiftLockKey === 'ShiftRight' && event.code === 'ShiftLeft')) &&
        !event.repeat &&
        shiftLockAllowedRef.current
      ) {
        shiftLockActiveRef.current = !shiftLockActiveRef.current;
        setShiftLockActive(shiftLockActiveRef.current);
        if (shiftLockActiveRef.current) {
          // Shift Lock aligns the character to the current view immediately.
          avatar.rotation.y = yaw;
          mouseUnlockedByShiftRef.current = false;
          pointerUnlockRequestedRef.current = false;
          void requestGamePointerLock(activeCanvas);
        } else if (getGamePointerLockElement() === activeCanvas) {
          mouseUnlockedByShiftRef.current = true;
          pointerUnlockRequestedRef.current = true;
          exitGamePointerLock();
        } else {
          mouseUnlockedByShiftRef.current = true;
        }
        showNotice(shiftLockActiveRef.current ? 'Shift Lock on' : 'Shift Lock off');
        event.preventDefault();
        return;
      }
      if (event.code === 'KeyG' && !event.repeat) {
        event.preventDefault();
        setEmoteWheelOpen((open) => !open);
        return;
      }
      if (event.code === 'KeyB' && !event.repeat) {
        const emoteId = catalogIds(multiplayerRef.current.self?.catalogAppearance?.equipped?.emote)[0];
        if (!emoteId) { showNotice('Equip an emote in Character first'); return; }
        activeEmoteIdRef.current = emoteId;
        emoteEndsAtRef.current = Date.now() + 3_800;
        const emoteName = emoteId.replace(/^emote-/, '').replaceAll('-', ' ');
        showNotice(`Playing ${emoteName}`);
        event.preventDefault();
        return;
      }
      if (event.code === 'KeyI') {
        event.preventDefault();
        if (firstPerson) return;
        cameraDistance = Math.max(0, cameraDistance - 2);
        if (cameraDistance <= 0.5) {
          firstPerson = true;
          cameraDistance = 0;
        }
        return;
      }
      if (event.code === 'KeyO') {
        event.preventDefault();
        if (firstPerson) {
          firstPerson = false;
          cameraDistance = 2;
        } else {
          cameraDistance = Math.min(48, cameraDistance + 2);
        }
        return;
      }
      if (
        Object.values(keyBindingsRef.current).includes(event.code) ||
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyC'].includes(event.code)
      ) {
        event.preventDefault();
        keyState.add(event.code);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      keyState.delete(event.code);
    };

    const onContextMenu = (event: Event) => event.preventDefault();

    const resetPlayer = () => {
      deathRespawnAt = null;
      deathCollapseStartedAt = null;
      deathAnimationStartedAt = null;
      deathAnimationScattered = false;
      restoreAvatarDeathMaterials(deathMaterials);
      deathMaterials = [];
      clearRagdoll(avatar);
      for (const limbName of ['Left Arm', 'Right Arm', 'Left Leg', 'Right Leg']) findCached(avatar, limbName)?.rotation.set(0, 0, 0);
      const availableSpawns = place.spawns.filter((spawn) => spawn.enabled);
      const spawnIndex = availableSpawns.length > 1
        ? Math.floor(Math.random() * availableSpawns.length)
        : 0;
      const spawn = availableSpawns[spawnIndex] ?? place.spawn;
      currentSpawnIndex = spawnIndex;
      spawnPosition.fromArray(spawn.position);
      const [x, y, z] = spawnPosition.toArray();
      const forwardX = -spawn.rotation[2];
      const forwardZ = -spawn.rotation[8];
      yaw = Math.atan2(forwardX, forwardZ);
      playerPosition.set(x, y + spawn.size[1] / 2 + HALF_HEIGHT + 0.15, z);
      multiplayerRef.current.sendRespawn({ x: playerPosition.x, y: playerPosition.y, z: playerPosition.z, yaw });
      playerVelocity.set(0, 0, 0);
      grounded = false;
      avatar.visible = true;
      avatar.scale.set(1, 1, 1);
      avatar.position.set(x, playerPosition.y - HALF_HEIGHT, z);
      avatar.rotation.set(0, yaw, 0);
      if (leftLeg) leftLeg.rotation.set(0, 0, 0);
      if (rightLeg) rightLeg.rotation.set(0, 0, 0);
      if (leftArm) leftArm.rotation.set(0, 0, 0);
      if (rightArm) rightArm.rotation.set(0, 0, 0);
      setPlayerHealth(maximumHealth);
      if (firstPerson) {
        firstPerson = false;
        cameraDistance = 15;
      }
      if (
        renderer &&
        (shiftLockActiveRef.current || !mouseUnlockedByShiftRef.current)
      ) {
        void requestGamePointerLock(renderer.domElement);
      }
    };

    const killPlayer = () => {
      keyState.clear();
      playerVelocity.set(0, 0, 0);
      multiplayerRef.current.sendReset();
      setPlayerHealth(0);
      if (getGamePointerLockElement()) exitGamePointerLock();
    };

    killPlayerRef.current = killPlayer;

    const buildPlace = async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}game/${gameId === 'rocket-arena' ? 'rocket-arena-place.json' : gameId === 'sfoth' ? 'sfoth-place.json' : 'crossroads-place.json'}`);
        if (!response.ok) throw new Error(`Map data request failed (${response.status})`);
        place = (await response.json()) as CrossroadsPlaceData;
        if (cancelled) return;

        const isRocketArenaPlace = gameId === 'rocket-arena';
        const importedLighting = isRocketArenaPlace ? place.lighting : undefined;
        // The original place's ambient values are Roblox-engine-specific. Use a
        // browser-friendly sky, warm key, soft cool fill, and real shadows instead
        // of treating imported ambient fields as a reason to disable all key light.
        const clearColor = isRocketArenaPlace ? 0x83bee8 : gameId === 'sfoth' ? 0xffd85c : importedLighting?.fogColor ?? 0x8caec0;
        scene = new THREE.Scene();
        sceneRef.current = scene;
        scene.background = new THREE.Color(clearColor);
        scene.fog = isRocketArenaPlace
          ? new THREE.Fog(0x83bee8, 620, 1650)
          : new THREE.Fog(0x8caec0, 470, 1080);
        camera = new THREE.PerspectiveCamera(68, 1, 0.1, 1400);
        scene.add(camera);
        try {
          renderer = new THREE.WebGLRenderer({
            canvas: activeCanvas,
            antialias: false,
            alpha: false,
            powerPreference: 'high-performance',
          });
        } catch {
          renderer = new CanvasFallbackRenderer(activeCanvas);
          showNotice('Software display active');
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, GRAPHICS_PIXEL_RATIO_TARGETS[graphicsQualityRef.current - 1]));
        if (renderer instanceof THREE.WebGLRenderer) {
          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = isRocketArenaPlace ? 1.12 : 1.08;
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFShadowMap;
        }
        renderer.setClearColor(clearColor);
        const hemisphereLight = new THREE.HemisphereLight(
          isRocketArenaPlace ? 0xc5e6ff : 0xe8f3ff,
          isRocketArenaPlace ? 0x5b4f4a : 0x716b60,
          isRocketArenaPlace ? 1.28 : 1.1,
        );
        scene.add(hemisphereLight);
        const ambientLight = new THREE.AmbientLight(0xffe8d0, isRocketArenaPlace ? 0.28 : 0.22);
        scene.add(ambientLight);
        const sunlight = new THREE.DirectionalLight(0xffe7c2, isRocketArenaPlace ? 1.55 : 1.5);
        sunlight.position.set(-300, 520, -200);
        sunlight.castShadow = renderer instanceof THREE.WebGLRenderer;
        sunlight.shadow.mapSize.set(1536, 1536);
        sunlight.shadow.camera.left = -300;
        sunlight.shadow.camera.right = 300;
        sunlight.shadow.camera.top = 300;
        sunlight.shadow.camera.bottom = -300;
        sunlight.shadow.camera.near = 1;
        sunlight.shadow.camera.far = 1200;
        sunlight.shadow.camera.updateProjectionMatrix();
        sunlight.shadow.bias = -0.00018;
        sunlight.shadow.normalBias = 0.025;
        scene.add(sunlight);
        scene.add(sunlight.target);
        const fillLight = new THREE.DirectionalLight(0x9acbff, isRocketArenaPlace ? 0.46 : 0.32);
        fillLight.position.set(180, 120, 280);
        scene.add(fillLight);

        for (const data of place.parts) {
          addRuntimePart(data);
        }
        for (const decal of BILLBOARD_DECALS) {
          const panel = staticParts.find(
            (part) =>
              part.data.path.includes('Billboard') &&
              Math.abs(part.data.position[0] - decal.position[0]) < 0.1 &&
              Math.abs(part.data.position[1] - decal.position[1]) < 0.1 &&
              Math.abs(part.data.position[2] - decal.position[2]) < 0.1 &&
              Math.abs(part.data.size[0] - 16) < 0.1 &&
              Math.abs(part.data.size[1] - 8) < 0.1,
          );
          if (!panel) continue;
          const texture = new THREE.TextureLoader().load(
            `${import.meta.env.BASE_URL}game/billboards/${decal.assetId}.png`,
          );
          texture.colorSpace = THREE.SRGBColorSpace;
          billboardTextures.push(texture);
          const image = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
              map: texture,
              side: THREE.DoubleSide,
              toneMapped: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
            }),
          );
          image.name = `Billboard decal ${decal.assetId}`;
          image.position.set(0, 0, -0.51);
          image.rotation.y = Math.PI;
          panel.mesh.add(image);
        }
        // Animate the original red spinner already present in the Crossroads place data.
        // This is the red Lost Temple beam at [135.5, 31.4, 50.5]. Do not create a
        // second synthetic spinner or rotate the unrelated bridge beam.
        spinningHazard = staticParts.find(
          (part) =>
            part.data.path.includes('LostTemple') &&
            Math.abs(part.data.position[0] - 135.5) < 0.15 &&
            Math.abs(part.data.position[1] - 31.4) < 0.15 &&
            Math.abs(part.data.position[2] - 50.5) < 0.15 &&
            Math.abs(part.data.size[0] - 21) < 0.15 &&
            Math.abs(part.data.size[1] - 1.2) < 0.15 &&
            Math.abs(part.data.size[2] - 1) < 0.15 &&
            part.data.color === 12855324,
        );
        if (spinningHazard) {
          spinningHazardStartRotation = [...spinningHazard.data.rotation] as
            CrossroadsPartData['rotation'];
          unindexPart(spinningHazard);
          const conservativeExtent =
            Math.hypot(spinningHazard.data.size[0], spinningHazard.data.size[2]) / 2 +
            PLAYER_RADIUS;
          spinningHazard.halfX = conservativeExtent;
          spinningHazard.halfZ = conservativeExtent;
          indexPart(spinningHazard);
        }
        if (gameId === 'sfoth' && place.features) {
          // SFOTH's launch pads, gates, elevator, plates, blades, vortex and sky live in games/sfoth/world.ts.
          sfothWorld = createSfothWorld({
            scene,
            camera,
            features: place.features as SfothFeatures,
            parts: staticParts,
            indexPart,
            unindexPart,
            playerPosition,
            playerVelocity,
            halfHeight: HALF_HEIGHT,
            radius: PLAYER_RADIUS,
            isAlive: () => healthValue > 0,
            ladderZones,
            setGrounded: (value) => { grounded = value; },
            selfDamage: (amount) => {
              multiplayerRef.current.sendSelfDamage(amount, 'hazard');
              setPlayerHealth(healthValue - amount);
            },
            requestHeal: () => multiplayerRef.current.sendWorldHeal(),
            requestPlates: () => multiplayerRef.current.sendSfothPlates(),
            notice: showNotice,
          });
        }
        // SFOTH tools (pickups, knock-back, leaps, status effects) work in every game; only SFOTH has weapon stands.
        sfothCombat = createSfothCombat({
          scene,
          stands: gameId === 'sfoth' && place.features ? (place.features as SfothFeatures).weaponStands : [],
          playerPosition,
          playerVelocity,
          isAlive: () => healthValue > 0,
          getSelf: () => { const self = multiplayerRef.current.self; return self ? { tool: self.state.tool, fx: self.fx } : null; },
          hasTool: (tool) => hotbarRef.current.includes(tool),
          sendPickup: (standId) => multiplayerRef.current.sendSfothPickup(standId),
          sendUse: (tool) => multiplayerRef.current.sendSfothUse(tool),
          notice: showNotice,
        });
        if (gameId === 'rocket-arena') {
          for (const part of staticParts) {
            if (part.data.path[0] !== 'Lava') continue;
            const lava = (part.mesh.material as THREE.MeshStandardMaterial).clone();
            lava.emissive = new THREE.Color('#ff3a00');
            part.mesh.material = lava;
            lavaMaterials.push(lava);
          }
        }
        const regenerationGroups = [...new Set(Object.values(REGENERATION_GROUP_BY_ROOT))];
        for (const group of regenerationGroups) {
          regenerationCycles.set(group, {
            nextAt: nextOriginalRegenerationDelay(),
          });
        }
        bouncerParts = staticParts.filter(
          (part) =>
            part.data.name === 'Bouncer' &&
            part.data.path.includes('PL3Trampoline'),
        );
        const ladderGroups = new Map<string, RuntimePart[]>();
        for (const part of staticParts) {
          const ladderIndex = part.data.path.indexOf('Ladder');
          const isHideoutLadderPart =
            part.data.path[0] === 'Hideout' &&
            part.data.path[1] === 'Model' &&
            part.data.path[2] === 'Model' &&
            part.data.name === 'Block' &&
            Math.abs(part.data.position[0] - 113.5) < 0.1;
          if (ladderIndex < 0 && !isHideoutLadderPart) continue;
          const key = isHideoutLadderPart
            ? 'Hideout/Model/Model'
            : part.data.path.slice(0, ladderIndex + 1).join('/');
          const group = ladderGroups.get(key);
          if (group) group.push(part);
          else ladderGroups.set(key, [part]);
        }
        for (const pathParts of ladderGroups.values()) {
          const ungroupedParts = new Set(pathParts);
          while (ungroupedParts.size > 0) {
            const seed = ungroupedParts.values().next().value as RuntimePart;
            const queue = [seed];
            const parts: RuntimePart[] = [];
            ungroupedParts.delete(seed);
            while (queue.length > 0) {
              const part = queue.shift()!;
              parts.push(part);
              for (const candidate of [...ungroupedParts]) {
                const dx = candidate.data.position[0] - part.data.position[0];
                const dy = candidate.data.position[1] - part.data.position[1];
                const dz = candidate.data.position[2] - part.data.position[2];
                if (Math.hypot(dx, dz) <= 8 && Math.abs(dy) <= 10) {
                  ungroupedParts.delete(candidate);
                  queue.push(candidate);
                }
              }
            }
            const first = parts[0];
          const normalLength = Math.hypot(
            first.data.rotation[2],
            first.data.rotation[8],
          );
          if (normalLength < 0.5) continue;
          const normalX = first.data.rotation[2] / normalLength;
          const normalZ = first.data.rotation[8] / normalLength;
          const tangentX = -normalZ;
          const tangentZ = normalX;
          let minNormal = Infinity;
          let maxNormal = -Infinity;
          let minAlong = Infinity;
          let maxAlong = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const part of parts) {
            const [x, y, z] = part.data.position;
            const normal = x * normalX + z * normalZ;
            const along = x * tangentX + z * tangentZ;
            const normalExtent =
              Math.abs(normalX) * part.halfX +
              Math.abs(normalZ) * part.halfZ;
            const alongExtent =
              Math.abs(tangentX) * part.halfX +
              Math.abs(tangentZ) * part.halfZ;
            minNormal = Math.min(minNormal, normal - normalExtent);
            maxNormal = Math.max(maxNormal, normal + normalExtent);
            minAlong = Math.min(minAlong, along - alongExtent);
            maxAlong = Math.max(maxAlong, along + alongExtent);
            minY = Math.min(minY, y - part.halfY);
            maxY = Math.max(maxY, y + part.halfY);
          }
          const centerNormal = (minNormal + maxNormal) / 2;
          const centerAlong = (minAlong + maxAlong) / 2;
            ladderZones.push({
              normalX,
              normalZ,
              centerX: normalX * centerNormal + tangentX * centerAlong,
              centerZ: normalZ * centerNormal + tangentZ * centerAlong,
              centerAlong,
              minAlong,
              maxAlong,
              minY,
              maxY,
            });
          }
        }

        const enabledSpawns = place.spawns.filter((spawn) => spawn.enabled);
        const initialSpawn = enabledSpawns.length
          ? enabledSpawns[Math.floor(Math.random() * enabledSpawns.length)]
          : place.spawn;
        const [sx, sy, sz] = initialSpawn.position;
        spawnPosition = new THREE.Vector3(sx, sy, sz);
        const forwardX = -initialSpawn.rotation[2];
        const forwardZ = -initialSpawn.rotation[8];
        yaw = Math.atan2(forwardX, forwardZ);
        playerPosition.set(
          sx,
          sy + initialSpawn.size[1] / 2 + HALF_HEIGHT + 0.15,
          sz,
        );
        avatar = makeAvatar(appearanceRef.current, multiplayerRef.current.self?.catalogAppearance);
        applyAvatarTransparency(avatar, multiplayerRef.current.self?.transparency ?? 0);
        localAvatarRef.current = avatar;
        heldTools = avatar.getObjectByName('Held Tool Rack') as THREE.Group;
        leftLeg = avatar.getObjectByName('Left Leg') as THREE.Group;
        rightLeg = avatar.getObjectByName('Right Leg') as THREE.Group;
        leftArm = avatar.getObjectByName('Left Arm') as THREE.Group;
        rightArm = avatar.getObjectByName('Right Arm') as THREE.Group;
        torsoMesh = avatar.getObjectByName('Torso') as THREE.Mesh;
        headMesh = avatar.getObjectByName('Head') as THREE.Mesh;
        avatar.traverse((object) => {
          if (object instanceof THREE.Mesh) object.castShadow = true;
        });
        scene.add(avatar);
        avatarReady = true;
        avatar.position.set(sx, playerPosition.y - HALF_HEIGHT, sz);
        avatar.rotation.y = yaw;
        firstPersonTools = makeToolRack();
        firstPersonTools.name = 'First Person Tools';
        firstPersonTools.position.set(0.48, -0.42, -1.3);
        firstPersonTools.scale.setScalar(0.42);
        firstPersonTools.visible = false;
        camera.add(firstPersonTools);
        armorClaim = staticParts.find((part) => part.data.path.includes('BattleArmorStand'));
        // SFOTH has two Battle Armor stands; either one can be claimed.
        if (gameId === 'sfoth') sfothArmorPickups = staticParts.filter((part) => part.data.name === 'BattleArmor' && part.data.path.includes('BattleArmorStand'));

        resizeHandler = () => {
          const width = window.innerWidth;
          const height = window.innerHeight;
          camera.aspect = width / Math.max(1, height);
          camera.updateProjectionMatrix();
          renderer?.setSize(width, height, false);
        };
        resizeHandler();
        window.addEventListener('resize', resizeHandler);
        active = true;
        setWorldReady(true);

        // Reuse scratch objects inside the render loop to avoid creating dozens of
        // short-lived vectors/matrices every frame (GC pauses are noticeable on browsers).
        const cameraEyePositionScratch = new THREE.Vector3();
        const cameraEyeOffsetScratch = new THREE.Vector3(0, 2.05, 0);
        const cameraLookDirectionScratch = new THREE.Vector3();
        const cameraLookTargetScratch = new THREE.Vector3();
        const cameraTargetScratch = new THREE.Vector3();
        const hazardSpinMatrixScratch = new THREE.Matrix4();
        const hazardBaseRotationMatrixScratch = spinningHazardStartRotation
          ? modelMatrix(spinningHazardStartRotation)
          : new THREE.Matrix4();
        const weaponPoseTargets: Array<THREE.Object3D | undefined> = [undefined, undefined];

        const autoPerf = { cap: 10, frames: 0, total: 0, windowStart: performance.now(), startedAt: performance.now(), lastChangeAt: 0, slow: 0, fast: 0, notices: 0 };

        const frame = (now: number) => {
          if (!active || cancelled || !renderer) return;
          const frameLimit = maxFrameRateRef.current;
          if (frameLimit > 0 && now - lastFrame < 1000 / frameLimit - 0.5) {
            animationFrame = requestAnimationFrame(frame);
            return;
          }
          const rawFrameMs = now - lastFrame;
          const dt = Math.min(0.045, Math.max(0.001, (now - lastFrame) / 1000));
          lastFrame = now;
          elapsed += dt;
          // ---- Auto quality: judge ~1.5 s windows of frame time against the frame-rate target ----
          if (autoQualityRef.current && document.visibilityState === 'visible' && rawFrameMs < 250) {
            autoPerf.frames += 1;
            autoPerf.total += rawFrameMs;
            if (now - autoPerf.windowStart >= 1500) {
              const average = autoPerf.total / Math.max(1, autoPerf.frames);
              const limit = maxFrameRateRef.current;
              const target = 1000 / (limit > 0 ? Math.min(limit, 60) : 60);
              const userQuality = graphicsQualityRef.current;
              if (now - autoPerf.startedAt > 5000 && now - autoPerf.lastChangeAt > 3000) {
                if (average > target * 1.5) {
                  autoPerf.slow += 1; autoPerf.fast = 0;
                  if (autoPerf.slow >= 2 && autoPerf.cap > 2) {
                    autoPerf.cap = Math.max(2, Math.min(autoPerf.cap, userQuality) - 1);
                    autoPerf.slow = 0; autoPerf.lastChangeAt = now;
                    if (autoPerf.notices < 3) { autoPerf.notices += 1; showNotice('Graphics lowered automatically to keep the game smooth'); }
                  }
                } else if (average < target * 1.15 && autoPerf.cap < userQuality) {
                  autoPerf.fast += 1; autoPerf.slow = 0;
                  if (autoPerf.fast >= 8) { autoPerf.cap += 1; autoPerf.fast = 0; autoPerf.lastChangeAt = now; }
                } else { autoPerf.slow = 0; autoPerf.fast = 0; }
              }
              autoPerf.frames = 0; autoPerf.total = 0; autoPerf.windowStart = now;
            }
          }
          for (const lava of lavaMaterials) {
            lava.emissiveIntensity = 0.55 + Math.sin(elapsed * 2.2) * 0.22;
            lava.color.setHSL(0.012 + Math.sin(elapsed * 1.3) * 0.008, 0.92, 0.4 + Math.sin(elapsed * 2.2) * 0.05);
          }
          const catalogPropellers = avatar.userData.catalogPropellers as THREE.Group[] | undefined;
          for (const propeller of catalogPropellers ?? []) propeller.rotation.y += dt * 8.5;
          if (deathCollapseStartedAt !== null && avatarReady) {
            const progress = Math.min(1, (elapsed - deathCollapseStartedAt) / 0.75);
            avatar.scale.y = Math.max(0.05, 1 - progress * 0.95);
            if (progress >= 1) { avatar.visible = false; deathCollapseStartedAt = null; }
          }
          if (deathAnimationStartedAt !== null && avatarReady && deathRespawnAt !== null) {
            const progress = Math.max(0, elapsed - deathAnimationStartedAt);
            if (deathAnimationName === 'ragdoll') {
              // Real ragdoll: torso topples and bounces, limbs swing loose as spring-damped pendulums.
              stepRagdoll(avatar, deathAnimationOriginY, deathAnimationStartedAt, progress, dt, (name) => findCached(avatar, name));
              if (progress >= 2.4) avatar.visible = false;
            } else if (deathAnimationName === 'fade') {
              setAvatarDeathOpacity(deathMaterials, 1 - progress / 1.25);
              if (progress >= 1.25) avatar.visible = false;
            } else if (deathAnimationName === 'solidification') {
              if (progress >= 2.8) avatar.visible = false;
            } else if (deathAnimationName === 'ascension') {
              const fade = Math.min(1, progress / 1.7);
              avatar.position.y = deathAnimationOriginY + Math.min(progress, 1.7) * 5.8;
              avatar.rotation.y += dt * 3.2;
              for (const [limbName, sign] of [['Left Arm', 1], ['Right Arm', -1]] as Array<[string, number]>) { const limb = findCached(avatar, limbName); if (limb) limb.rotation.z = sign * Math.min(1, progress * 2) * 2.2; }
              avatar.scale.setScalar(1 - fade * 0.25);
              setAvatarDeathOpacity(deathMaterials, 1 - fade);
              if (progress >= 1.7) avatar.visible = false;
            } else if (deathAnimationName === 'minecraft') {
              const fall = Math.min(1, progress / 0.42);
              avatar.rotation.z = fall * Math.PI * 0.48;
              avatar.position.y = deathAnimationOriginY - fall * 0.4;
              if (progress >= 0.55 && !deathAnimationScattered) {
                scatterMinecraftParticles(scene, debrisPieces, avatar, elapsed);
                avatar.visible = false;
                deathAnimationScattered = true;
              }
            }
          }
          const quality = (autoQualityRef.current ? Math.min(graphicsQualityRef.current, autoPerf.cap) : graphicsQualityRef.current) as GraphicsQuality;
          if (quality !== appliedGraphicsQuality) {
            appliedGraphicsQuality = quality;
            renderer.setPixelRatio(
              Math.min(window.devicePixelRatio || 1, GRAPHICS_PIXEL_RATIO_TARGETS[quality - 1]),
            );
            if (renderer instanceof THREE.WebGLRenderer) {
              const shadowsEnabled = quality >= (gameId === 'rocket-arena' ? 5 : 4);
              const shadowSize = quality >= 9 ? 2048 : quality >= 7 ? 1536 : quality >= 5 ? 1024 : quality >= 4 ? 768 : 512;
              renderer.shadowMap.enabled = shadowsEnabled;
              renderer.shadowMap.type = THREE.PCFShadowMap;
              if (sunlight.shadow.mapSize.x !== shadowSize || sunlight.shadow.mapSize.y !== shadowSize) {
                sunlight.shadow.map?.dispose();
                sunlight.shadow.map = null;
                sunlight.shadow.mapSize.set(shadowSize, shadowSize);
              }
              sunlight.castShadow = shadowsEnabled;
              sunlight.shadow.radius = quality >= 8 ? 2 : quality >= 6 ? 1 : 0;
              sunlight.intensity = (gameId === 'rocket-arena' ? 1.34 : 1.29) + quality * 0.03;
              hemisphereLight.intensity = (gameId === 'rocket-arena' ? 1.14 : 0.93) + quality * 0.024;
              ambientLight.intensity = (gameId === 'rocket-arena' ? 0.24 : 0.16) + quality * 0.009;
              fillLight.intensity = (gameId === 'rocket-arena' ? 0.36 : 0.13) + quality * 0.027;
              renderer.shadowMap.needsUpdate = true;
            }
            resizeHandler?.();
          }
          if (deathRespawnAt !== null && elapsed >= deathRespawnAt) {
            resetPlayer();
          }
          if (spinningHazard && spinningHazardStartRotation) {
            const spinMatrix = hazardSpinMatrixScratch
              .makeRotationY(elapsed * 1.1)
              .multiply(hazardBaseRotationMatrixScratch);
            const matrix = spinMatrix.elements;
            spinningHazard.data.rotation = [
              matrix[0],
              matrix[4],
              matrix[8],
              matrix[1],
              matrix[5],
              matrix[9],
              matrix[2],
              matrix[6],
              matrix[10],
            ] as CrossroadsPartData['rotation'];
            spinningHazard.mesh.rotation.setFromRotationMatrix(spinMatrix);
            if (healthValue > 0 && elapsed >= nextHazardDamageAt) {
              const [localX, localY, localZ] = localPoint(
                spinningHazard,
                playerPosition.x,
                playerPosition.y,
                playerPosition.z,
              );
              const rotation = spinningHazard.data.rotation;
              const reachX =
                HALF_HEIGHT * Math.abs(rotation[3]) +
                PLAYER_RADIUS * Math.hypot(rotation[0], rotation[6]);
              const reachY =
                HALF_HEIGHT * Math.abs(rotation[4]) +
                PLAYER_RADIUS * Math.hypot(rotation[1], rotation[7]);
              const reachZ =
                HALF_HEIGHT * Math.abs(rotation[5]) +
                PLAYER_RADIUS * Math.hypot(rotation[2], rotation[8]);
              const [sizeX, sizeY, sizeZ] = spinningHazard.data.size;
              if (
                Math.abs(localX) < sizeX / 2 + reachX + 0.5 &&
                Math.abs(localY) < sizeY / 2 + reachY + 0.75 &&
                Math.abs(localZ) < sizeZ / 2 + reachZ + 0.5
              ) {
                nextHazardDamageAt = elapsed + 0.75;
                multiplayerRef.current.sendSelfDamage(35, 'hazard');
                setPlayerHealth(healthValue - 35);
                showNotice('The spinning beam hit you');
              }
            }
          }

          sfothWorld?.update(dt, elapsed);
          sfothCombat?.update(dt, elapsed);

          const controlsEnabled = healthValue > 0 && !sfothCombat?.isFrozen();
          const bindings = keyBindingsRef.current;
          const forwardInput = controlsEnabled ? (
            (keyState.has(bindings.forward) || keyState.has('ArrowUp') ? 1 : 0) -
            (keyState.has(bindings.backward) || keyState.has('ArrowDown') ? 1 : 0)
          ) : 0;
          const sideInput = controlsEnabled ? (
            (keyState.has(bindings.left) || keyState.has('ArrowLeft') ? 1 : 0) -
            (keyState.has(bindings.right) || keyState.has('ArrowRight') ? 1 : 0)
          ) : 0;
          const moveLength = Math.hypot(forwardInput, sideInput) || 1;
          const normalizedForward = forwardInput / moveLength;
          const normalizedSide = sideInput / moveLength;
          const forwardX = Math.sin(yaw);
          const forwardZ = Math.cos(yaw);
          const rightX = Math.cos(yaw);
          const rightZ = -Math.sin(yaw);
          const swordLungeProgress =
            swordSwingUntil > elapsed && swordAttackKind === 'lunge'
              ? THREE.MathUtils.clamp((elapsed - swordSwingStartedAt) / 0.8, 0, 1)
              : 1;
          const swordLungeDrive =
            controlsEnabled &&
            isSwordTool() &&
            !usesSfothMelee() &&
            swordAttackKind === 'lunge'
              ? Math.sin(swordLungeProgress * Math.PI) * 18
              : 0;
          const effectiveWalkSpeed = multiplayerRef.current.adminSettings.walkSpeed || WALK_SPEED;
          const targetX =
            (forwardX * normalizedForward + rightX * normalizedSide) * effectiveWalkSpeed +
            forwardX * swordLungeDrive +
            (sfothCombat?.drive.x ?? 0);
          const targetZ =
            (forwardZ * normalizedForward + rightZ * normalizedSide) * effectiveWalkSpeed +
            forwardZ * swordLungeDrive +
            (sfothCombat?.drive.z ?? 0);
          ladderClimbing = false;
          let climbDirection = 0;
          let climbingLadder: LadderZone | undefined;
          if (controlsEnabled && forwardInput !== 0) {
            for (const ladder of ladderZones) {
              const tangentX = -ladder.normalZ;
              const tangentZ = ladder.normalX;
              const along =
                playerPosition.x * tangentX + playerPosition.z * tangentZ;
              const planeDistance =
                (playerPosition.x - ladder.centerX) * ladder.normalX +
                (playerPosition.z - ladder.centerZ) * ladder.normalZ;
              if (
                Math.abs(planeDistance) > 2.2 ||
                along < ladder.minAlong - 1.25 ||
                along > ladder.maxAlong + 1.25 ||
                playerPosition.y < ladder.minY - 1 ||
                playerPosition.y > ladder.maxY + HALF_HEIGHT + 1.5
              ) {
                continue;
              }
              const side = planeDistance < 0 ? -1 : 1;
              const centerNormal =
                ladder.centerX * ladder.normalX +
                ladder.centerZ * ladder.normalZ;
              const snappedNormal = centerNormal + side * 1.05;
              playerPosition.x =
                ladder.normalX * snappedNormal + tangentX * along;
              playerPosition.z =
                ladder.normalZ * snappedNormal + tangentZ * along;
              ladderClimbing = true;
              climbDirection = Math.sign(forwardInput);
              climbingLadder = ladder;
              break;
            }
          }
          const response = keyState.size ? Math.min(1, dt * 20) : Math.min(1, dt * 14);
          playerVelocity.x += (targetX - playerVelocity.x) * response;
          playerVelocity.z += (targetZ - playerVelocity.z) * response;
          if (ladderClimbing) {
            playerVelocity.x = 0;
            playerVelocity.z = 0;
            if (
              climbDirection < 0 &&
              climbingLadder &&
              playerPosition.y <= climbingLadder.minY + HALF_HEIGHT + 0.1
            ) {
              ladderClimbing = false;
            }
          }

          const noclipEnabled = multiplayerRef.current.adminSettings.noclip;
          let rocketBootsThrusting = false;
          if (gameId === 'rocket-arena' || multiplayerRef.current.self?.state.tool === 'RocketBoots') {
            const selectedRocketBoots = (multiplayerRef.current.self?.state.tool ?? hotbarRef.current[Math.max(0, selectedSlotRef.current)]) === 'RocketBoots';
            if (rocketBootsActiveRef.current && selectedRocketBoots && controlsEnabled && !noclipEnabled && keyState.has(keyBindingsRef.current.jump) && rocketBootFuelRef.current > 0) {
              rocketBootFuelRef.current = Math.max(0, rocketBootFuelRef.current - 25 * dt);
              rocketBootsThrusting = rocketBootFuelRef.current > 0;
              if (rocketBootFuelRef.current <= 0) { rocketBootsActiveRef.current = false; setRocketBootsActive(false); showNotice('Rocket Boots fuel empty'); }
            } else {
              rocketBootFuelRef.current = Math.min(100, rocketBootFuelRef.current + 14 * dt);
            }
            if (elapsed >= nextFuelUiAt) { setRocketBootFuel(Math.round(rocketBootFuelRef.current)); nextFuelUiAt = elapsed + 0.12; }
          }
          if (noclipEnabled && controlsEnabled) {
            const verticalInput = (keyState.has(keyBindingsRef.current.jump) ? 1 : 0) - ((keyState.has('KeyC') || keyState.has('c') || keyState.has('C')) ? 1 : 0);
            playerVelocity.y = verticalInput * Math.max(8, effectiveWalkSpeed);
            grounded = false;
            ladderClimbing = false;
          } else {
            if (controlsEnabled && !ladderClimbing && keyState.has(keyBindingsRef.current.jump) && grounded) {
              playerVelocity.y = multiplayerRef.current.adminSettings.jumpHeight;
              grounded = false;
            }
            if (ladderClimbing) {
              playerVelocity.y = climbDirection * 14;
              grounded = false;
            } else if (controlsEnabled) {
              playerVelocity.y -= GRAVITY * dt * (sfothCombat?.gravityScale() ?? 1);
            } else {
              playerVelocity.set(0, 0, 0);
            }
          }
          if (rocketBootsThrusting) {
            playerVelocity.y = Math.min(38, playerVelocity.y + ROCKET_BOOTS_THRUST_ACCELERATION * dt);
            grounded = false;
            ladderClimbing = false;
          }

          let stepRise = 0;
          let nextX = playerPosition.x + playerVelocity.x * dt;
          if (!canOccupy(nextX, playerPosition.y, playerPosition.z)) {
            stepRise = tryStepUp(nextX, playerPosition.y, playerPosition.z);
            if (stepRise === 0) {
              nextX = playerPosition.x;
              playerVelocity.x = 0;
            }
          }
          let nextZ = playerPosition.z + playerVelocity.z * dt;
          if (!canOccupy(nextX, playerPosition.y, nextZ)) {
            const zStep = tryStepUp(nextX, playerPosition.y, nextZ);
            stepRise = Math.max(stepRise, zStep);
            if (zStep === 0) {
              nextZ = playerPosition.z;
              playerVelocity.z = 0;
            }
          }

          const previousY = playerPosition.y;
          const wasGrounded = grounded;
          const impactVelocity = playerVelocity.y;
          let nextY = previousY + playerVelocity.y * dt;
          if (stepRise > 0) nextY = Math.max(nextY, previousY + stepRise);
          nextY = updateGround(previousY, nextY, nextX, nextZ);
          if (!wasGrounded && grounded && impactVelocity < -8) {
            landingAnimationUntil = elapsed + 0.22;
          }
          if (!noclipEnabled && playerVelocity.y > 0) {
            for (const part of nearbyParts(nextX, nextZ, PLAYER_RADIUS + 1)) {
              if (!part.data.canCollide || part.removed) continue;
              if (ladderClimbing && isLadderCollisionPart(part)) continue;
              const [lx, , lz] = localPoint(part, nextX, nextY, nextZ);
              const [sxPart, syPart, szPart] = part.data.size;
              const underside =
                part.data.shape === 1
                  ? orientedBoxFaceAt(part, nextX, nextZ, false)
                  : part.data.position[1] -
                    part.data.rotation[4] * syPart / 2;
              if (
                underside !== undefined &&
                Math.abs(lx) < sxPart / 2 + PLAYER_RADIUS &&
                Math.abs(lz) < szPart / 2 + PLAYER_RADIUS &&
                previousY + HALF_HEIGHT <= underside + 0.1 &&
                nextY + HALF_HEIGHT >= underside
              ) {
                nextY = underside - HALF_HEIGHT;
                playerVelocity.y = 0;
                break;
              }
            }
          }
          playerPosition.set(nextX, nextY, nextZ);
          if (
            controlsEnabled &&
            !noclipEnabled &&
            healthValue > 0 &&
            elapsed >= nextBouncerAt
          ) {
            for (const bouncer of bouncerParts) {
              if (bouncer.removed) continue;
              const [localX, localY, localZ] = localPoint(
                bouncer,
                playerPosition.x,
                playerPosition.y,
                playerPosition.z,
              );
              const [sizeX, sizeY, sizeZ] = bouncer.data.size;
              if (
                Math.abs(localX) > sizeX / 2 + PLAYER_RADIUS ||
                Math.abs(localY) > sizeY / 2 + HALF_HEIGHT ||
                Math.abs(localZ) > sizeZ / 2 + PLAYER_RADIUS
              ) {
                continue;
              }
              playerVelocity.y = 200;
              grounded = false;
              nextBouncerAt = elapsed + 0.5;
              showNotice('Boing!');
              break;
            }
          }

          const movementSpeed = Math.hypot(playerVelocity.x, playerVelocity.z);
          const walkStrength = ladderClimbing
            ? 0
            : grounded
              ? Math.min(1, movementSpeed / Math.max(1, effectiveWalkSpeed))
              : 0;
          avatar.position.set(
            playerPosition.x,
            playerPosition.y -
              HALF_HEIGHT +
              (grounded && Math.hypot(targetX, targetZ) > 0.1
                ? Math.abs(Math.sin(elapsed * 21)) * 0.065 * walkStrength
                : 0),
            playerPosition.z,
          );
          const moving =
            ladderClimbing || Math.hypot(targetX, targetZ) > 0.1;
          const facingYaw = shiftLockActiveRef.current
            ? yaw
            : ladderClimbing
              ? avatar.rotation.y
            : moving
              ? Math.atan2(targetX, targetZ)
              : avatar.rotation.y;
          const facingDelta = Math.atan2(
            Math.sin(facingYaw - avatar.rotation.y),
            Math.cos(facingYaw - avatar.rotation.y),
          );
          if (shiftLockActiveRef.current) {
            avatar.rotation.y = yaw;
          } else {
            avatar.rotation.y += facingDelta * Math.min(1, dt * 14);
          }
          const walkCycle = elapsed * (ladderClimbing ? 5.6 : 10.5);
          const stride = Math.sin(walkCycle) * walkStrength;
          const climbStride = Math.sin(walkCycle) * (ladderClimbing ? 0.38 : 0);
          const useProgress =
            toolUseUntil > elapsed
              ? THREE.MathUtils.clamp(
                  (elapsed - toolUseStartedAt) /
                    Math.max(0.01, toolUseUntil - toolUseStartedAt),
                  0,
                  1,
                )
              : 0;
          const useSwing = Math.sin(useProgress * Math.PI);
          const swordDuration = swordAttackKind === 'lunge' ? 0.8 : 0.34;
          const swordProgress =
            swordSwingUntil > elapsed
              ? THREE.MathUtils.clamp(
                  (elapsed - swordSwingStartedAt) / swordDuration,
                  0,
                  1,
                )
              : 1;
          const swordSwing =
            swordSwingUntil > elapsed ? Math.sin(swordProgress * Math.PI) : 0;
          let swordArc = 0;
          if (swordSwingUntil > elapsed) {
            if (swordProgress < 0.24) {
              swordArc = -1.05 * (swordProgress / 0.24);
            } else if (swordProgress < 0.72) {
              const t = (swordProgress - 0.24) / 0.48;
              const eased = t * t * (3 - 2 * t);
              swordArc = -1.05 + 2.48 * eased;
            } else {
              const t = (swordProgress - 0.72) / 0.28;
              const eased = t * t * (3 - 2 * t);
              swordArc = 1.43 * (1 - eased);
            }
          }
          const activeToolUse =
            activeToolUseSlot === selectedSlotRef.current ? useSwing : 0;
          const toolArmPitch =
            activeToolUse *
            (selectedToolIndex() === 1
              ? -0.42
              : selectedToolIndex() === 2
                ? -1.05
                : selectedToolIndex() === 3
                  ? -0.88
                  : selectedToolIndex() === 4
                    ? -0.72
                    : selectedToolIndex() === 5
                      ? 0.36
                      : 0);
          const fallPose =
            !grounded && !ladderClimbing
              ? Math.min(1, Math.abs(playerVelocity.y) / 38)
              : 0;
          const landingPose =
            landingAnimationUntil > elapsed
              ? THREE.MathUtils.clamp(
                  (landingAnimationUntil - elapsed) / 0.22,
                  0,
                  1,
                )
              : 0;
          const idleMotion = moving ? 0 : Math.sin(elapsed * 2.1) * 0.025;
          if (leftLeg) {
            leftLeg.rotation.x = ladderClimbing
              ? climbStride
              : stride * 0.72 + fallPose * 0.12 - landingPose * 0.2;
            leftLeg.rotation.z = sideInput * 0.035;
          }
          if (rightLeg) {
            rightLeg.rotation.x = ladderClimbing
              ? -climbStride
              : -stride * 0.72 - fallPose * 0.12 - landingPose * 0.2;
            rightLeg.rotation.z = sideInput * 0.035;
          }
          if (leftArm) {
            leftArm.rotation.x = ladderClimbing
              ? -climbStride
              : -stride * 0.58 +
                fallPose * 0.58 +
                landingPose * 0.25 +
                idleMotion;
            leftArm.rotation.z = ladderClimbing
              ? 0.38
              : -fallPose * 0.38 - landingPose * 0.18;
          }
          if (rightArm) {
            rightArm.rotation.x =
              ladderClimbing
                ? climbStride
                : stride * 0.58 +
                  toolArmPitch -
                  (isSwordTool() ? swordArc * 1.12 : 0) -
                  fallPose * 0.38 -
                  landingPose * 0.18 +
                  idleMotion;
            rightArm.rotation.y =
              isSwordTool()
                ? swordArc * 0.28
                : 0;
            rightArm.rotation.z = ladderClimbing
              ? -0.38
              : fallPose * 0.38 +
                landingPose * 0.18 +
                (isSwordTool() ? swordArc * 0.16 : 0);
          }
          if (torsoMesh) {
            torsoMesh.rotation.x =
              fallPose * 0.2 - landingPose * 0.12 + (ladderClimbing ? -0.08 : 0);
            torsoMesh.rotation.z = sideInput * 0.025 + stride * 0.018;
          }
          if (headMesh) {
            headMesh.rotation.x = -fallPose * 0.12 + landingPose * 0.08;
            headMesh.rotation.z = -sideInput * 0.012;
          }
          if (torsoMesh) torsoMesh.position.y = 3;
          // Animation pack: #SORETRO swaps walk / jump / fall for the stiff classic poses.
          if (!ladderClimbing && Date.now() >= emoteEndsAtRef.current && multiplayerRef.current.self?.catalogAppearance?.equipped?.pack === 'pack-soretro') {
            applyRetroPackPose({ leftArm, rightArm, leftLeg, rightLeg, torso: torsoMesh }, { moving, grounded, vy: playerVelocity.y, time: elapsed, strength: walkStrength, rightArmBusy: activeToolUse > 0 || swordSwing > 0 });
          }
          if (Date.now() < emoteEndsAtRef.current && localAvatarRef.current) {
            applyEmotePose(localAvatarRef.current, activeEmoteIdRef.current ?? catalogIds(multiplayerRef.current.self?.catalogAppearance?.equipped?.emote)[0] ?? 'emote-point', elapsed);
          }
          if (heldTools) {
            heldTools.position.z =
              0.1 +
              activeToolUse * (selectedToolIndex() === 5 ? 0.2 : 0.14);
          }
          if (firstPersonTools) {
            firstPersonTools.position.z =
              -1.3 +
              activeToolUse * (selectedToolIndex() === 5 ? 0.18 : 0.12) +
              Math.sin(walkCycle) * walkStrength * 0.018;
          }

          const renderToolIndex = Math.max(0, selectedToolIndex());
          if (heldTools && selectedToolModel !== renderToolIndex) {
            selectedToolModel = renderToolIndex;
            selectToolModel(heldTools, selectedToolModel);
            if (firstPersonTools) selectToolModel(firstPersonTools, selectedToolModel);
          }
          const activeWeapon = heldTools?.children[renderToolIndex];
          const firstPersonWeapon = firstPersonTools?.children[renderToolIndex];
          weaponPoseTargets[0] = activeWeapon;
          weaponPoseTargets[1] = firstPersonWeapon;
          for (const weapon of weaponPoseTargets) {
            if (!weapon) continue;
            weapon.rotation.z =
              isSwordTool()
                ? swordArc * 0.74
                : activeToolUse * (selectedToolIndex() === 2 ? -0.22 : 0.12);
            weapon.rotation.x =
              isSwordTool()
                ? swordArc * 0.2
                : activeToolUse * (selectedToolIndex() === 5 ? -0.16 : 0.08);
            const slingshotBand = weapon.getObjectByName('Slingshot band');
            if (slingshotBand) {
              slingshotBand.position.z = 0.02 - activeToolUse * 0.28;
            }
            const trail = weapon.getObjectByName('Sword trail');
            if (trail) {
              trail.visible =
                isSwordTool() &&
                !firstPerson &&
                swordSwing > 0.22;
            }
          }

          if (firstPerson) {
            // Custom death animations must remain visible to the local player.
            if (healthValue > 0) avatar.visible = false;
            if (firstPersonTools) firstPersonTools.visible = healthValue > 0;
            cameraEyePositionScratch.copy(playerPosition).add(cameraEyeOffsetScratch);
            camera.position.copy(cameraEyePositionScratch);
            cameraLookDirectionScratch.set(
              Math.sin(yaw) * Math.cos(pitch),
              -Math.sin(pitch),
              Math.cos(yaw) * Math.cos(pitch),
            );
            cameraLookTargetScratch.copy(cameraEyePositionScratch).addScaledVector(cameraLookDirectionScratch, 100);
            camera.lookAt(cameraLookTargetScratch);
          } else {
            // Death effects such as ragdoll, fade, solidification and ascension
            // animate the local avatar even though its health is already zero.
            if (healthValue > 0) avatar.visible = true;
            if (firstPersonTools) firstPersonTools.visible = false;
            const cameraHorizontal = Math.cos(pitch) * cameraDistance;
            const targetYaw = cameraModeRef.current === 'Follow' && !shiftLockActiveRef.current ? avatar.rotation.y : yaw;
            cameraTargetScratch.copy(playerPosition);
            cameraTargetScratch.y += 0.55;
            const shoulderOffset = shiftLockActiveRef.current ? 0.65 : 0;
            camera.position.set(
              playerPosition.x -
                Math.sin(targetYaw) * cameraHorizontal +
                Math.cos(targetYaw) * shoulderOffset,
              playerPosition.y + 1.6 + Math.sin(pitch) * cameraDistance,
              playerPosition.z -
                Math.cos(targetYaw) * cameraHorizontal -
                Math.sin(targetYaw) * shoulderOffset,
            );
            camera.lookAt(cameraTargetScratch);
          }

          for (const part of staticParts) {
            if (
              !part.removed &&
              part.expiresAt !== undefined &&
              elapsed >= part.expiresAt
            ) {
              removeRuntimePart(part);
            }
          }
          restoreRegeneratingSections();

          const worldDamageEvents = multiplayerRef.current.worldDamage;
          for (const damage of worldDamageEvents) {
            if (seenWorldDamageIds.has(damage.id)) continue;
            seenWorldDamageIds.add(damage.id);
            const age = Math.max(0, (Date.now() - damage.sentAt) / 1000);
            if (age >= DAMAGE_REGENERATION_DELAY) continue;
            damageMapAt(
              new THREE.Vector3(damage.x, damage.y, damage.z),
              damage.radius,
              false,
              Math.max(0.1, DAMAGE_REGENERATION_DELAY - age),
            );
          }

          const currentSelfId = multiplayerRef.current.self?.id;
          for (const wall of multiplayerRef.current.trowelWalls) {
            // Locally built walls are already predicted by buildWall(); don't double-create them.
            if (wall.ownerId === currentSelfId || seenTrowelWallIds.has(wall.id)) continue;
            seenTrowelWallIds.add(wall.id);
            const destroyed = new Set(wall.destroyedBricks);
            const rightX = Math.cos(wall.yaw);
            const rightZ = -Math.sin(wall.yaw);
            const forwardX = Math.sin(wall.yaw);
            const forwardZ = Math.cos(wall.yaw);
            const rotation: CrossroadsPartData['rotation'] = [
              Math.cos(wall.yaw), 0, Math.sin(wall.yaw),
              0, 1, 0,
              -Math.sin(wall.yaw), 0, Math.cos(wall.yaw),
            ];
            for (let row = 0; row < 4; row += 1) {
              for (let column = 0; column < 12; column += 1) {
                const index = row * 12 + column;
                if (destroyed.has(index)) continue;
                const runtime = addRuntimePart({
                  name: 'Wall Brick', path: ['Built by Player', 'ClassicTrowel', wall.id, String(index)],
                  position: [wall.x + rightX * (column - 5.5) + forwardX * 0.04, wall.y + row + 0.5, wall.z + rightZ * (column - 5.5) + forwardZ * 0.04],
                  rotation, size: [1, 1, 1], color: wall.color, brickColor: 194,
                  material: 256, shape: 1, transparency: 0, reflectance: 0,
                  canCollide: true, className: 'Part',
                });
                runtime.wallId = wall.id;
                runtime.wallBrickIndex = index;
                runtime.expiresAt = elapsed + Math.max(0.1, 24 - Math.max(0, (Date.now() - wall.sentAt) / 1000));
              }
            }
          }
          for (const wallDamage of multiplayerRef.current.trowelWallDamageEvents) {
            const eventKey = `${wallDamage.wallId}:${wallDamage.sentAt}:${wallDamage.brickIndices.join(',')}`;
            if (seenTrowelWallDamageIds.has(eventKey)) continue;
            seenTrowelWallDamageIds.add(eventKey);
            const indices = new Set(wallDamage.brickIndices);
            for (const part of staticParts) {
              if (part.wallId === wallDamage.wallId && part.wallBrickIndex !== undefined && indices.has(part.wallBrickIndex) && !part.removed) {
                removeRuntimePart(part, true);
              }
            }
          }

          for (const paintColor of multiplayerRef.current.paintColors) {
            if ((appliedPaintColorPaths.get(paintColor.surfacePath) ?? 0) >= paintColor.sentAt) continue;
            let applied = false;
            for (const part of staticParts) {
              const exactPath = `${part.data.path.join('/')}@${part.data.position.join(',')}`;
              if (part.removed || exactPath !== paintColor.surfacePath) continue;
              const material = part.mesh.material;
              if (material instanceof THREE.MeshLambertMaterial) {
                // Clone once per map brick because the imported map shares materials.
                if (part.mesh.userData.paintMaterial !== true) {
                  part.mesh.material = material.clone();
                  part.mesh.userData.paintMaterial = true;
                }
                const cloned = part.mesh.material as THREE.MeshLambertMaterial;
                cloned.color.setHex(paintColor.color);
                cloned.emissive.setHex(0x000000);
                applied = true;
              }
            }
            if (applied) appliedPaintColorPaths.set(paintColor.surfacePath, paintColor.sentAt);
          }

          for (const splat of multiplayerRef.current.paintSplats) {
            if (seenPaintSplatIds.has(splat.id)) continue;
            seenPaintSplatIds.add(splat.id);
            const age = Math.max(0, (Date.now() - splat.sentAt) / 1000);
            if (age >= 8) continue;
            const normal = new THREE.Vector3(splat.nx, splat.ny, splat.nz).normalize();
            const geometry = new THREE.CircleGeometry(0.62 + Math.random() * 0.28, 9);
            const material = new THREE.MeshBasicMaterial({ color: splat.color, side: THREE.DoubleSide, depthWrite: false });
            const decal = new THREE.Mesh(geometry, material);
            decal.position.set(splat.x, splat.y, splat.z).addScaledVector(normal, 0.035);
            decal.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.lengthSq() > 0.1 ? normal : new THREE.Vector3(0, 1, 0));
            scene.add(decal);
            paintSplatEffects.push({ mesh: decal, expiresAt: elapsed + Math.max(0.1, 8 - age) });
          }

          for (const event of multiplayerRef.current.explosions) {
            if (seenExplosionIds.has(event.id)) continue;
            seenExplosionIds.add(event.id);
            if (event.ownerId === multiplayerRef.current.self?.id) continue;
            const age = Math.max(0, (Date.now() - event.sentAt) / 1000);
            if (age >= 0.45) continue;
            const mesh = new THREE.Mesh(
              new THREE.SphereGeometry(1, 16, 12),
              new THREE.MeshBasicMaterial({ color: 0xffe18a, transparent: true, opacity: 0.7, depthWrite: false }),
            );
            mesh.position.set(event.x, event.y, event.z);
            mesh.scale.setScalar(0.15 + (age / 0.45) * 8);
            scene.add(mesh);
            explosions.push({ mesh, expiresAt: elapsed + (0.45 - age) });
          }

          for (const event of multiplayerRef.current.projectiles) {
            if (seenProjectileIds.has(event.id)) continue;
            seenProjectileIds.add(event.id);
            if (event.ownerId === multiplayerRef.current.self?.id) continue;
            const age = Math.max(0, (Date.now() - event.sentAt) / 1000);
            const remaining = event.duration - age;
            if (remaining <= 0) continue;
            const velocity = new THREE.Vector3(...event.velocity);
            const position = new THREE.Vector3(...event.position);
            position.addScaledVector(velocity, age);
            if (event.kind !== 'rocket') {
              position.y -= 0.5 * GRAVITY * age * age;
              velocity.y -= GRAVITY * age;
            }
            let mesh: THREE.Group | THREE.Mesh;
            if (event.kind === 'rocket') {
              mesh = makeMissile();
            } else if (event.kind === 'superball') {
              mesh = new THREE.Mesh(
                new THREE.SphereGeometry(1, 16, 12),
                new THREE.MeshPhongMaterial({
                  color: event.color ?? 0xc4281c,
                  shininess: 90,
                  specular: 0xffffff,
                }),
              );
            } else {
              mesh = new THREE.Mesh(
                new THREE.SphereGeometry(event.kind === 'timebomb' ? 1 : 0.5, 14, 10),
                new THREE.MeshLambertMaterial({
                  color: event.kind === 'timebomb' ? 0xc4281c : event.kind === 'paintball' ? (event.color ?? 0x8b8b8b) : 0xa3a2a5,
                }),
              );
            }
            mesh.position.copy(position);
            if (event.kind === 'rocket') {
              mesh.quaternion.setFromUnitVectors(
                new THREE.Vector3(0, 0, 1),
                velocity.clone().normalize(),
              );
            }
            scene.add(mesh);
            projectiles.push({
              mesh,
              id: event.id,
              velocity,
              kind: event.kind,
              color: event.color,
              damage: event.damage,
              expiresAt: elapsed + remaining,
              visualOnly: true,
            });
          }

          const armorOwnerId = multiplayerRef.current.armorClaimedBy;
          const selfPlayerId = multiplayerRef.current.self?.id;
          if (armorClaimedBy !== armorOwnerId) {
            armorClaimedBy = armorOwnerId;
            for (const part of staticParts) {
              if (!part.data.path.includes('BattleArmorStand')) continue;
              if (armorOwnerId) removeRuntimePart(part);
              else restoreRuntimePart(part);
            }
          }
          if (armorOwnerId === selfPlayerId && !armorCollected) {
            armorCollected = true;
            setArmorFound(true);
            setPlayerMaxHealth(200);
            setPlayerHealth(200);
            showNotice('You found Battle Armor!');
          }
          if (
            !armorOwnerId &&
            armorCollected &&
            healthValue <= 0
          ) {
            armorCollected = false;
            setArmorFound(false);
            setPlayerMaxHealth(100);
          }
          if (
            armorClaim &&
            !armorOwnerId &&
            healthValue > 0 &&
            elapsed >= nextArmorClaimAt &&
            (gameId === 'sfoth'
              ? sfothArmorPickups.some((pickup) => playerPosition.distanceTo(pickup.mesh.position) < 4.2)
              : playerPosition.distanceTo(armorClaim.mesh.position) < 4.2)
          ) {
            nextArmorClaimAt = elapsed + 0.8;
            multiplayerRef.current.claimArmor();
          }

          for (let index = projectiles.length - 1; index >= 0; index -= 1) {
            const projectile = projectiles[index];
            const previous = projectile.mesh.position.clone();
            if (projectile.kind !== 'rocket' && projectile.kind !== 'timebomb') projectile.velocity.y -= (projectile.kind === 'paintball' ? PAINTBALL_GRAVITY : GRAVITY) * dt;
            const next = previous.clone().addScaledVector(projectile.velocity, dt);
            const step = next.clone().sub(previous);
            const distance = step.length();
            let removeProjectile = false;
            let bounced = false;
            if (distance > 0.0001) {
              raycaster.set(previous, step.normalize());
              raycaster.far = distance + 0.25;
              const contact = raycaster.intersectObjects(pickableMeshes, false)[0];
              const playerContact = findRemotePlayerHit(
                previous,
                next,
                remotePlayersRef.current,
              );
              const playerHitBeforeMap =
                playerContact !== null &&
                playerContact.distance <= distance + 0.25 &&
                (!contact || playerContact.distance < contact.distance);
              if (playerHitBeforeMap && playerContact) {
                projectile.mesh.position.copy(playerContact.point);
                if (!projectile.visualOnly && projectile.kind === 'rocket') {
                  explode(playerContact.point, gameId === 'rocket-arena' ? 5 : 4, projectile.damage, 'rocket', projectile.id);
                } else if (!projectile.visualOnly && projectile.kind === 'paintball') {
                  multiplayerRef.current.sendPlayerHit(playerContact.playerId, 9, 'PaintballGun', projectile.id, playerContact.point.toArray() as [number, number, number]);
                  multiplayerRef.current.sendPaintSplat({
                    x: playerContact.point.x, y: playerContact.point.y, z: playerContact.point.z,
                    nx: 0, ny: 1, nz: 0, color: projectile.color ?? 0x8b8b8b,
                    projectileId: projectile.id, targetId: playerContact.playerId,
                  });
                } else if (!projectile.visualOnly) {
                  const weapon = projectile.kind === 'pellet' ? 'Slingshot' : 'Superball';
                  multiplayerRef.current.sendPlayerHit(playerContact.playerId, projectile.damage, weapon, projectile.id, playerContact.point.toArray() as [number, number, number]);
                }
                removeProjectile = true;
              } else if (contact && contact.distance <= distance + 0.25) {
                if (projectile.visualOnly && projectile.kind !== 'timebomb') {
                  projectile.mesh.position.copy(contact.point);
                  removeProjectile = true;
                } else if (!projectile.visualOnly && projectile.kind === 'rocket') {
                  projectile.mesh.position.copy(contact.point);
                  explode(contact.point, gameId === 'rocket-arena' ? 5 : 4, projectile.damage, 'rocket', projectile.id);
                  removeProjectile = true;
                } else if (!projectile.visualOnly && projectile.kind === 'paintball') {
                  projectile.mesh.position.copy(contact.point);
                  const normal = contact.face?.normal.clone().transformDirection(contact.object.matrixWorld).normalize() ?? new THREE.Vector3(0, 1, 0);
                  const runtimePart = contact.object.userData.runtimePart as RuntimePart | undefined;
                  const surfacePath = runtimePart ? `${runtimePart.data.path.join('/')}@${runtimePart.data.position.join(',')}` : undefined;
                  multiplayerRef.current.sendPaintSplat({
                    x: contact.point.x, y: contact.point.y, z: contact.point.z,
                    nx: normal.x, ny: normal.y, nz: normal.z,
                    color: projectile.color ?? 0x8b8b8b, projectileId: projectile.id,
                    ...(surfacePath ? { surfacePath } : {}),
                  });
                  removeProjectile = true;
                } else if (!projectile.visualOnly && projectile.kind === 'pellet') {
                  projectile.mesh.position.copy(contact.point);
                  removeProjectile = true;
                } else {
                  const normal = contact.face?.normal
                    .clone()
                    .transformDirection(contact.object.matrixWorld)
                    .normalize();
                  if (projectile.kind === 'superball' && normal) {
                    projectile.velocity.reflect(normal);
                    projectile.damage *= 0.5;
                    projectile.mesh.position
                      .copy(contact.point)
                      .addScaledVector(normal, 1.05);
                  } else {
                    projectile.damage *= 0.5;
                    projectile.mesh.position
                      .copy(contact.point)
                      .addScaledVector(normal ?? new THREE.Vector3(0, 1, 0), 0.6);
                  }
                  bounced = true;
                }
              }
            }
            if (!removeProjectile && !bounced) {
              projectile.mesh.position.copy(next);
              if (projectile.kind === 'rocket') {
                const direction = projectile.velocity.clone().normalize();
                projectile.mesh.quaternion.setFromUnitVectors(
                  new THREE.Vector3(0, 0, 1),
                  direction,
                );
              }
            }
            if (
              elapsed >= projectile.expiresAt ||
              projectile.mesh.position.y < -100
            ) {
              removeProjectile = true;
            }
            if (removeProjectile) {
              projectile.mesh.parent?.remove(projectile.mesh);
              if (projectile.mesh instanceof THREE.Group) {
                projectile.mesh.traverse((child) => {
                  if (!(child instanceof THREE.Mesh)) return;
                  child.geometry.dispose();
                  const materials = Array.isArray(child.material)
                    ? child.material
                    : [child.material];
                  materials.forEach((material) => material.dispose());
                });
              } else {
                projectile.mesh.geometry.dispose();
                const materials = Array.isArray(projectile.mesh.material)
                  ? projectile.mesh.material
                  : [projectile.mesh.material];
                materials.forEach((material) => material.dispose());
              }
              projectiles.splice(index, 1);
            }
          }

          for (let index = armedBombs.length - 1; index >= 0; index -= 1) {
            const bomb = armedBombs[index];
            bomb.velocity.y -= GRAVITY * dt;
            const previous = bomb.mesh.position.clone();
            const next = previous.clone().addScaledVector(bomb.velocity, dt);
            const step = next.clone().sub(previous);
            const distance = step.length();
            if (distance > 0.0001) {
              raycaster.set(previous, step.normalize());
              raycaster.far = distance + 1.05;
              const contact = raycaster.intersectObjects(pickableMeshes, false)[0];
              if (contact && contact.distance <= distance + 1.05) {
                const normal = contact.face?.normal
                  .clone()
                  .transformDirection(contact.object.matrixWorld)
                  .normalize() ?? new THREE.Vector3(0, 1, 0);
                bomb.mesh.position.copy(contact.point).addScaledVector(normal, 1.02);
                const impactSpeed = bomb.velocity.dot(normal);
                if (impactSpeed < 0) {
                  if (normal.y > 0.55) {
                    bomb.velocity.y =
                      Math.abs(impactSpeed) < 5 ? 0 : -impactSpeed * 0.12;
                    bomb.velocity.x *= 0.78;
                    bomb.velocity.z *= 0.78;
                  } else {
                    bomb.velocity.reflect(normal).multiplyScalar(0.16);
                  }
                }
              } else {
                bomb.mesh.position.copy(next);
              }
            }
            bomb.position.copy(bomb.mesh.position);
            if (elapsed >= bomb.detonatesAt) {
              scene.remove(bomb.mesh);
              bomb.mesh.geometry.dispose();
              (bomb.mesh.material as THREE.Material).dispose();
              armedBombs.splice(index, 1);
              explode(bomb.position, 12, 100, 'timebomb', bomb.projectileId);
              continue;
            }
            if (elapsed >= bomb.nextFlashAt) {
              bomb.flash = !bomb.flash;
              bomb.nextFlashAt = elapsed + 0.4;
              (bomb.mesh.material as THREE.MeshLambertMaterial).color.setHex(
                bomb.flash ? 0xc4281c : 0xf5cd30,
              );
            }
          }

          for (const networkExplosion of multiplayerRef.current.explosions) {
            if (processedServerExplosionIds.has(networkExplosion.id)) continue;
            processedServerExplosionIds.add(networkExplosion.id);
            if (processedServerExplosionIds.size > 128) processedServerExplosionIds.delete(processedServerExplosionIds.values().next().value as string);
            const isOwnExplosion = networkExplosion.ownerId === multiplayerRef.current.self?.id;
            const isAdminExplosion = networkExplosion.effectStyle === 'admin';
            if (isOwnExplosion && !isAdminExplosion) continue;
            if (Date.now() - networkExplosion.sentAt > 1600) continue;
            const center = new THREE.Vector3(networkExplosion.x, networkExplosion.y, networkExplosion.z);
            if (isAdminExplosion) playRetroSound('explosion');
            spawnExplosionVisual(center, networkExplosion.radius, isAdminExplosion);
          }
          for (let index = explosions.length - 1; index >= 0; index -= 1) {
            const effect = explosions[index];
            const duration = effect.duration ?? 0.45;
            const remaining = Math.max(0, effect.expiresAt - elapsed);
            const progress = Math.min(1, Math.max(0, 1 - remaining / duration));
            if (effect.velocity) effect.mesh.position.addScaledVector(effect.velocity, dt);
            if (effect.visualKind === 'ring') {
              effect.mesh.scale.setScalar(0.25 + progress * (effect.targetScale ?? 5));
              (effect.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * remaining / duration;
            } else if (effect.visualKind === 'spark') {
              effect.mesh.scale.setScalar(Math.max(0.001, 1 - progress));
              (effect.mesh.material as THREE.MeshBasicMaterial).opacity = 0.95 * remaining / duration;
            } else {
              effect.mesh.scale.setScalar(0.15 + progress * (effect.targetScale ?? 8));
              (effect.mesh.material as THREE.MeshBasicMaterial).opacity = (effect.targetScale && effect.targetScale > 8 ? 0.86 : 0.7) * remaining / duration;
            }
            if (remaining <= 0) {
              scene.remove(effect.mesh);
              effect.mesh.geometry.dispose();
              (effect.mesh.material as THREE.Material).dispose();
              explosions.splice(index, 1);
            }
          }

          updateDebris(debrisPieces, elapsed, dt, (x, z, maxY) => {
            let highestTop = -Infinity;
            for (const part of nearbyParts(x, z, 2)) {
              if (part.removed || !part.data.canCollide) continue;
              const top = topSurfaceAt(part, x, z);
              if (top !== undefined && top <= maxY && top > highestTop) {
                highestTop = top;
              }
            }
            return Number.isFinite(highestTop) ? highestTop : undefined;
          });

          for (const visual of remotePlayersRef.current.values()) {
            const target = visual.player.state;
            const remoteAvatar = visual.avatar;
            updatePlayerHealthBar(remoteAvatar, target.health, target.armor);
            if (target.health <= 0) {
              if (visual.wasAlive) {
                visual.wasAlive = false;
                visual.deathStartedAt = elapsed;
                visual.deathOriginY = remoteAvatar.position.y;
                visual.deathEffectName = visual.player.deathEffect ?? 'bricks';
                visual.deathScattered = false;
                restoreAvatarDeathMaterials(visual.deathMaterials ?? []);
                visual.deathMaterials = [];
                remoteAvatar.scale.set(1, 1, 1);
                remoteAvatar.rotation.x = 0;
                remoteAvatar.rotation.z = 0;
                clearRagdoll(remoteAvatar);
                for (const limbName of ['Left Arm', 'Right Arm', 'Left Leg', 'Right Leg']) findCached(remoteAvatar, limbName)?.rotation.set(0, 0, 0);
                if (visual.deathEffectName === 'collapse' || visual.deathEffectName === 'ragdoll') {
                  remoteAvatar.visible = true;
                } else if (visual.deathEffectName === 'fade') {
                  remoteAvatar.visible = true;
                  visual.deathMaterials = tintAvatarForDeath(remoteAvatar, '#ffffff', true);
                } else if (visual.deathEffectName === 'solidification') {
                  remoteAvatar.visible = true;
                  visual.deathMaterials = tintAvatarForDeath(remoteAvatar, '#9299a3');
                } else if (visual.deathEffectName === 'ascension') {
                  remoteAvatar.visible = true;
                  visual.deathMaterials = tintAvatarForDeath(remoteAvatar, '#fff1b6', true);
                } else if (visual.deathEffectName === 'minecraft') {
                  remoteAvatar.visible = true;
                  visual.deathMaterials = tintAvatarForDeath(remoteAvatar, '#d83b3b');
                } else {
                  if (visual.deathEffectName === 'explosion') spawnExplosionVisual(remoteAvatar.getWorldPosition(new THREE.Vector3()), 5.5, true);
                  scatterCharacter(scene, debrisPieces, remoteAvatar, elapsed);
                  remoteAvatar.visible = false;
                  visual.deathScattered = true;
                }
              }
              if (visual.deathStartedAt !== null) {
                const progress = Math.max(0, elapsed - visual.deathStartedAt);
                const effect = visual.deathEffectName ?? 'bricks';
                if (effect === 'ragdoll') {
                  stepRagdoll(remoteAvatar, visual.deathOriginY, visual.deathStartedAt, progress, dt, (name) => findCached(remoteAvatar, name));
                  if (progress >= 2.4) remoteAvatar.visible = false;
                } else if (effect === 'collapse') {
                  const duration = 0.82;
                  const fall = THREE.MathUtils.clamp(progress / duration, 0, 1);
                  remoteAvatar.rotation.z = fall * Math.PI * 0.48;
                  remoteAvatar.position.y = visual.deathOriginY - fall * 0.58;
                  remoteAvatar.scale.y = Math.max(0.015, 1 - fall * 0.985);
                  if (progress >= 0.82) remoteAvatar.visible = false;
                } else if (effect === 'fade') {
                  setAvatarDeathOpacity(visual.deathMaterials ?? [], 1 - progress / 1.25);
                  if (progress >= 1.25) remoteAvatar.visible = false;
                } else if (effect === 'solidification') {
                  if (progress >= 2.8) remoteAvatar.visible = false;
                } else if (effect === 'ascension') {
                  const fade = Math.min(1, progress / 1.7);
                  remoteAvatar.position.y = visual.deathOriginY + Math.min(progress, 1.7) * 5.8;
                  remoteAvatar.scale.setScalar(1 - fade * 0.25);
                  setAvatarDeathOpacity(visual.deathMaterials ?? [], 1 - fade);
                  if (progress >= 1.7) remoteAvatar.visible = false;
                } else if (effect === 'minecraft') {
                  const fall = Math.min(1, progress / 0.42);
                  remoteAvatar.rotation.z = fall * Math.PI * 0.48;
                  remoteAvatar.position.y = visual.deathOriginY - fall * 0.4;
                  if (progress >= 0.55 && !visual.deathScattered) {
                    scatterMinecraftParticles(scene, debrisPieces, remoteAvatar, elapsed);
                    remoteAvatar.visible = false;
                    visual.deathScattered = true;
                  }
                }
              }
              continue;
            }
            if (!visual.wasAlive) {
              visual.wasAlive = true;
              visual.deathStartedAt = null;
              restoreAvatarDeathMaterials(visual.deathMaterials ?? []);
              visual.deathMaterials = [];
              visual.deathEffectName = undefined;
              visual.deathScattered = false;
              remoteAvatar.visible = true;
              remoteAvatar.scale.set(1, 1, 1);
              remoteAvatar.rotation.x = 0;
              remoteAvatar.rotation.z = 0;
              const torso = findCached(remoteAvatar, 'Torso Mesh') ?? findCached(remoteAvatar, 'Torso');
              if (torso) { torso.position.y = 3; torso.rotation.set(0, 0, 0); }
              for (const limbName of ['Left Arm', 'Right Arm', 'Left Leg', 'Right Leg']) {
                const limb = findCached(remoteAvatar, limbName);
                if (limb) limb.rotation.set(0, 0, 0);
              }
            }
            const avatarPosition = remoteAvatar.position;
            const targetX = target.x;
            const targetY = target.y - HALF_HEIGHT;
            const targetZ = target.z;
            const dx = targetX - avatarPosition.x;
            const dy = targetY - avatarPosition.y;
            const dz = targetZ - avatarPosition.z;
            if (dx * dx + dy * dy + dz * dz > 1600) {
              avatarPosition.set(targetX, targetY, targetZ);
            } else {
              const followAlpha = Math.min(1, dt * 13);
              avatarPosition.x += dx * followAlpha;
              avatarPosition.y += dy * followAlpha;
              avatarPosition.z += dz * followAlpha;
            }
            const yawDelta = Math.atan2(
              Math.sin(target.yaw - visual.avatar.rotation.y),
              Math.cos(target.yaw - visual.avatar.rotation.y),
            );
            visual.avatar.rotation.y += yawDelta * Math.min(1, dt * 13);
            const gait = target.moving ? Math.sin(elapsed * 10.5) : 0;
            const attack = target.attacking
              ? 0.65 + Math.sin(elapsed * 18) * 0.3
              : 0;
            const leftLeg = findCached(visual.avatar, 'Left Leg');
            const rightLeg = findCached(visual.avatar, 'Right Leg');
            const leftArm = findCached(visual.avatar, 'Left Arm');
            const rightArm = findCached(visual.avatar, 'Right Arm');
            const remoteTorso = findCached(visual.avatar, 'Torso Mesh');
            if (remoteTorso) remoteTorso.position.y = 3;
            const toolRack = findCached(visual.avatar, 'Held Tool Rack');
            if (leftLeg) leftLeg.rotation.x = gait * 0.72;
            if (rightLeg) rightLeg.rotation.x = -gait * 0.72;
            if (leftArm) leftArm.rotation.x = -gait * 0.58;
            if (rightArm) {
              rightArm.rotation.x =
                gait * 0.58 - attack * (target.tool === 'ClassicSword' || (gameId === 'sfoth' && isSfothMeleeTool(target.tool)) ? 1.2 : 0.8);
              rightArm.rotation.y =
                target.attacking && (target.tool === 'ClassicSword' || (gameId === 'sfoth' && isSfothMeleeTool(target.tool)))
                  ? Math.sin(elapsed * 18) * 0.42
                  : 0;
            }
            if (!target.emoting && visual.player.catalogAppearance?.equipped?.pack === 'pack-soretro') {
              applyRetroPackPose({ leftArm, rightArm, leftLeg, rightLeg, torso: remoteTorso }, { moving: Math.abs(gait) > 0.02, grounded: true, vy: 0, time: elapsed, strength: 1, rightArmBusy: attack > 0.05 });
            }
            if (toolRack) {
              toolRack.position.z =
                0.1 + attack * (target.tool === 'RocketLauncher' ? 0.2 : 0.14);
            }
            if (target.emoting) {
              applyEmotePose(visual.avatar, visual.player.state.emoteId ?? catalogIds(visual.player.catalogAppearance?.equipped?.emote)[0] ?? 'emote-point', elapsed);
            }
          }

          for (const message of multiplayerRef.current.messages) {
            if (seenChatMessageIds.has(message.id)) continue;
            const age = Math.max(0, (Date.now() - message.sentAt) / 1000);
            if (age >= 4) {
              seenChatMessageIds.add(message.id);
              continue;
            }
            const avatar =
              multiplayerRef.current.self?.id === message.authorId
                ? localAvatarRef.current
                : remotePlayersRef.current.get(message.authorId)?.avatar;
            if (!avatar) continue;
            seenChatMessageIds.add(message.id);
            const previousBubble = avatar.userData.chatBubble as THREE.Sprite | undefined;
            if (previousBubble) {
              avatar.remove(previousBubble);
              const material = previousBubble.material as THREE.SpriteMaterial;
              material.map?.dispose();
              material.dispose();
              previousBubble.geometry.dispose();
            }
            const bubble = makeChatBubble(message.text);
            bubble.userData.expiresAt = elapsed + (4 - age);
            avatar.add(bubble);
            avatar.userData.chatBubble = bubble;
          }

          const illuminaHolders: THREE.Vector3[] = [];
          {
            if (multiplayerRef.current.self?.state.tool === 'Illumina' && localAvatarRef.current) illuminaHolders.push(localAvatarRef.current.position);
            for (const visual of remotePlayersRef.current.values()) if (visual.player.state.tool === 'Illumina') illuminaHolders.push(visual.avatar.position);
          }
          const decorateAvatar = (avatar: THREE.Group | null | undefined, protectionEndsAt: number | undefined, fxPlayer?: { fx?: SfothFx; transparency?: number } | null, isLocal = false) => {
            if (!avatar) return;
            {
              syncSpawnForceField(avatar, Math.max(protectionEndsAt ?? 0, fxPlayer?.fx?.sh ?? 0) || undefined);
              applySfothAvatarFx(avatar, fxPlayer?.transparency ?? 0, fxPlayer?.fx, { local: isLocal, revealed: isRevealedByIllumina(avatar.position, illuminaHolders) });
            }
            const bubble = avatar.userData.chatBubble as THREE.Sprite | undefined;
            if (bubble && elapsed >= Number(bubble.userData.expiresAt ?? Infinity)) {
              delete avatar.userData.chatBubble;
              avatar.remove(bubble);
              const material = bubble.material as THREE.SpriteMaterial;
              material.map?.dispose();
              material.dispose();
              bubble.geometry.dispose();
            }
          };
          decorateAvatar(localAvatarRef.current, multiplayerRef.current.self?.spawnProtectionEndsAt, multiplayerRef.current.self, true);
          for (const visual of remotePlayersRef.current.values()) decorateAvatar(visual.avatar, visual.player.spawnProtectionEndsAt, visual.player);

          for (let index = paintSplatEffects.length - 1; index >= 0; index -= 1) {
            const effect = paintSplatEffects[index];
            if (elapsed < effect.expiresAt) continue;
            scene.remove(effect.mesh);
            effect.mesh.geometry.dispose();
            (effect.mesh.material as THREE.Material).dispose();
            paintSplatEffects.splice(index, 1);
          }

          if (elapsed >= nextNetworkUpdate) {
            const selectedTool = hotbarRef.current[Math.max(0, selectedSlotRef.current)] ?? hotbarRef.current[0] ?? TOOLS[0];
            multiplayerRef.current.sendPlayerState({
              x: playerPosition.x,
              y: playerPosition.y,
              z: playerPosition.z,
              yaw,
              tool: selectedTool,
              health: healthValue,
              armor: armorCollected,
              moving: Math.hypot(playerVelocity.x, playerVelocity.z) > 0.1,
              attacking: toolUseUntil > elapsed || swordSwingUntil > elapsed,
              emoting: Date.now() < emoteEndsAtRef.current,
              emoteId: Date.now() < emoteEndsAtRef.current
                ? (activeEmoteIdRef.current ?? catalogIds(multiplayerRef.current.self?.catalogAppearance?.equipped?.emote)[0] ?? null)
                : null,
            });
            nextNetworkUpdate = elapsed + 0.12;
          }

          if (playerPosition.y < -30 && healthValue > 0) {
            multiplayerRef.current.sendSelfDamage(100, 'fall');
            setPlayerHealth(0);
          }
          // Rocket Arena's floor is lava: touching it is fatal (the map's lava slabs were purely decorative before).
          if (gameId === 'rocket-arena' && healthValue > 0 && !noclipEnabled && isTouchingRocketArenaLava(playerPosition.x, playerPosition.y - HALF_HEIGHT, playerPosition.z)) {
            multiplayerRef.current.sendSelfDamage(100, 'lava');
            setPlayerHealth(0);
            showNotice('You fell into the lava');
          }
          renderer.render(scene, camera);
          animationFrame = window.requestAnimationFrame(frame);
        };
        animationFrame = window.requestAnimationFrame(frame);
        activeCanvas.addEventListener('pointerdown', onPointerDown);
        activeCanvas.addEventListener('contextmenu', onContextMenu);
        window.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerlockchange', onPointerLockChange);
        document.addEventListener('webkitpointerlockchange', onPointerLockChange);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

      } catch (reason) {
        if (!cancelled) {
          const message = reason instanceof Error ? reason.message : `Could not load ${gameName}.`;
          setError(message);
        }
      }
    };

    void buildPlace();

    return () => {
      cancelled = true;
      active = false;
      window.cancelAnimationFrame(animationFrame);
      activeCanvas.removeEventListener('pointerdown', onPointerDown);
      activeCanvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('webkitpointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (getGamePointerLockElement() === activeCanvas) exitGamePointerLock();
      sceneRef.current = null;
      localAvatarRef.current = null;
      for (const visual of remotePlayersRef.current.values()) {
        visual.avatar.parent?.remove(visual.avatar);
        disposePlayerAvatar(visual.avatar);
      }
      remotePlayersRef.current.clear();
      clearDebris(debrisPieces);
      renderer?.dispose();
      for (const geometry of geometryCache.values()) geometry.dispose();
      for (const material of materialCache.values()) material.dispose();
      for (const projectile of projectiles) {
        projectile.mesh.parent?.remove(projectile.mesh);
      }
      for (const effect of explosions) {
        effect.mesh.geometry.dispose();
        (effect.mesh.material as THREE.Material).dispose();
      }
      for (const effect of paintSplatEffects) {
        effect.mesh.geometry.dispose();
        (effect.mesh.material as THREE.Material).dispose();
      }
      for (const bomb of armedBombs) {
        bomb.mesh.geometry.dispose();
        (bomb.mesh.material as THREE.Material).dispose();
      }
      sfothWorld?.dispose();
      sfothWorld = undefined;
      sfothCombat?.dispose();
      sfothCombat = undefined;
      killPlayerRef.current = null;
      keyStateRef.current = null;
      if (audioContext && audioContext.state !== 'closed') void audioContext.close();
    };
  }, []);

  const localPlayerName = multiplayer.self?.displayName ?? displayName ?? username ?? (guest ? 'Guest' : 'Player');
  const players: ScoreboardPlayer[] = [
    {
      name: localPlayerName,
      kos: multiplayer.self?.state.kos ?? 0,
      deaths: multiplayer.self?.state.deaths ?? 0,
      username,
      guest,
      isSelf: true,
    },
    ...multiplayer.players.map((player) => ({
      name: player.displayName,
      kos: player.state.kos,
      deaths: player.state.deaths,
      username: player.username,
      guest: player.guest,
      isSelf: false,
      isBot: player.isBot === true,
      botLevel: player.botLevel,
    })),
  ];
  // Messages from players you blocked are hidden (matched by the author's account username).
  const blockedAuthorIds = new Set(
    social.lookups.blocked.size === 0
      ? []
      : multiplayer.players.filter((player) => player.username && social.lookups.blocked.has(player.username.toLowerCase())).map((player) => player.id),
  );
  const chatMessages: LegacyChatMessage[] = multiplayer.messages
    .filter((message) => !blockedAuthorIds.has(message.authorId))
    .map((message) => ({
      id: message.id,
      author: message.author,
      text: message.text,
      authorColor: message.authorColor,
    }));
  const ownedEmoteIds = new Set(multiplayer.self?.catalogAppearance?.ownedItems ?? ['emote-point', 'emote-cheer', 'emote-edance', 'emote-wave', 'emote-sit']);
  const equippedEmoteIds = catalogIds(multiplayer.self?.catalogAppearance?.equipped?.emote).filter((id) => ownedEmoteIds.has(id)).slice(0, 8);
  useEffect(() => {
    if (!equippedEmoteIds.includes(emotePreviewId)) setEmotePreviewId(equippedEmoteIds[0] ?? 'emote-wave');
  }, [equippedEmoteIds.join('|'), emotePreviewId]);
  const previewEmoteItem = CATALOG_ITEMS.find((candidate) => candidate.id === emotePreviewId && candidate.slot === 'emote');
  const playCatalogEmote = (emoteId: string, name: string) => {
    if (!ownedEmoteIds.has(emoteId)) return;
    activeEmoteIdRef.current = emoteId;
    emoteEndsAtRef.current = Date.now() + 4_500;
    setEmoteNotice(`Playing ${name}`);
    setEmoteWheelOpen(false);
  };

  const crossroadsStyle = {
    '--crossroads-ui-opacity': String(
      0.92 - (backgroundTransparency / 90) * 0.78,
    ),
  } as CSSProperties;

  return (
    <main
      className="crossroads-game"
      aria-label={`Larpblox ${gameName}`}
      style={crossroadsStyle}
    >
      <canvas ref={canvasRef} className="crossroads-canvas" aria-label={`${gameName} game world`} />
      {!worldReady && !error && (
        <LoadingScreen title={gameName} />
      )}
      {error && (
        <div className="crossroads-error" role="alert" data-testid="status-map-error">
          Could not load the {gameName} place: {error}
        </div>
      )}
      <div className="crossroads-topline" aria-live="polite">
        <span className="crossroads-brand"><i aria-hidden="true" />LARPBLOX</span>
        <span className="crossroads-title">
          {gameName}{localSinglePlayer
            ? ' · Single-player'
            : multiplayer.status === 'connected'
            ? ` · ${multiplayer.players.length + 1}/10 players · L$ ${multiplayer.self?.currency ?? 0}`
            : multiplayer.status === 'connecting' || multiplayer.status === 'reconnecting'
              ? ' · Connecting to server…'
              : ' · Offline'}
        </span>
        <span className="crossroads-help">
          {pointerLocked
            ? `WASD move · SPACE jump · G emotes · SHIFT lock · I/O zoom · TAB players · ${guest && !localSinglePlayer ? 'guests cannot chat' : '/ chat'} · ${multiplayer.adminAccess ? '=/+ admin' : ''} · ESC menu`
            : `Click to play · drag to look · WASD move · SPACE jump · G emotes · I/O zoom · TAB players${multiplayer.adminAccess ? ' · =/+ admin' : ''}`}
        </span>
      </div>
      {multiplayer.status !== 'connected' && multiplayer.error && (
        <div className="crossroads-connection-error" role="status" aria-live="polite">
          {multiplayer.error}
        </div>
      )}
      {emoteWheelOpen && <section className="crossroads-emote-wheel" role="dialog" aria-modal="false" aria-labelledby="crossroads-emote-heading">
        <header><div><span>CHARACTER ACTIONS</span><h2 id="crossroads-emote-heading">Emote wheel</h2></div><button type="button" aria-label="Close emote wheel" onClick={() => setEmoteWheelOpen(false)}>×</button></header>
        <p>Choose an equipped emote. Equip up to eight in Character. Press G or Esc to close.</p>
        {equippedEmoteIds.length > 0 && previewEmoteItem && <div className="crossroads-emote-wheel__center-preview" aria-label={`Previewing ${previewEmoteItem.name}`}>
          <CatalogAvatarPreview look={stableCatalogLook} itemPreview={previewEmoteItem} appearance={stableSelfAppearance} className="emote-wheel-3d-preview" />
        </div>}
        <div className="crossroads-emote-wheel__grid">{EMOTE_OPTIONS.filter((emote) => equippedEmoteIds.includes(emote.id)).map((emote, index, all) => {
          const angle = (index / Math.max(1, all.length)) * Math.PI * 2 - Math.PI / 2;
          return <button type="button" key={emote.id} style={{ left: `${50 + Math.cos(angle) * 35}%`, top: `${56 + Math.sin(angle) * 33}%` }} onMouseEnter={() => setEmotePreviewId(emote.id)} onFocus={() => setEmotePreviewId(emote.id)} onClick={() => playCatalogEmote(emote.id, emote.name)} aria-label={`Play ${emote.name}`} className={emotePreviewId === emote.id ? 'is-previewing' : ''}>
            <span className="emote-wheel-choice-mark" aria-hidden="true">{index + 1}</span>
            <span>{emote.name}</span>
          </button>;
        })}</div>
        {equippedEmoteIds.length === 0 && <p className="crossroads-emote-wheel__empty">Equip an emote in Character to add it to this wheel.</p>}
      </section>}
      {emoteNotice && <div className="crossroads-emote-notice" role="status">{emoteNotice}</div>}
      <div
        className={`crossroads-crosshair${pointerLocked ? ' is-visible' : ''}${shiftLockActive ? ' is-shift-locked' : ''}`}
        aria-hidden="true"
      >
        +
      </div>
      {multiplayer.adminAccess && adminPanelOpen && <section className="crossroads-admin-panel" role="dialog" aria-modal="false" aria-labelledby="admin-panel-heading">
        <header className="crossroads-admin-panel__header"><div><span>SERVER CONTROLS</span><h2 id="admin-panel-heading">Admin Panel</h2><small>{multiplayer.adminAccess === 'moderator' ? 'Larpblox Moderator' : 'Private Server Owner'} · =/+ to toggle</small></div><button type="button" aria-label="Close admin panel" onClick={() => setAdminPanelOpen(false)}>×</button></header>
        <div className="crossroads-admin-panel__body">
          <div className="crossroads-admin-panel__section"><h3>Movement &amp; tools</h3><div className="admin-control-row"><span>Noclip <small>WASD / Space up / C down</small></span><button type="button" onClick={() => multiplayer.sendAdminCommand({command:'noclip',enabled:!multiplayer.adminSettings.noclip})}>{multiplayer.adminSettings.noclip?'Disable':'Enable'}</button></div>
            <label>Walkspeed <input type="number" min="1" max="80" value={adminWalkSpeed} onChange={e=>setAdminWalkSpeed(e.target.value)}/><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'walkspeed',value:Number(adminWalkSpeed)})}>Apply</button></label>
            <label>Jump height <input type="number" min="0" max="160" value={adminJumpHeight} onChange={e=>setAdminJumpHeight(e.target.value)}/><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'jumpheight',value:Number(adminJumpHeight)})}>Apply</button></label>
            <label>Tool cooldown multiplier <input type="number" min="0.01" max="5" step="0.01" value={adminToolCooldown} onChange={e=>setAdminToolCooldown(e.target.value)}/><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'toolcooldown',value:Number(adminToolCooldown)})}>Apply</button></label>
          </div>
          <div className="crossroads-admin-panel__section"><h3>Bots</h3><label>Bot name <select value={adminBotName} onChange={e=>setAdminBotName(e.target.value)}>{['Random','ItsAllYours','RuruChan','CaptainClark','CrossroadsCasualty','Apocalyptron','SneakAttackMerchant','GGFrigginEZ','Megaknight','TheVibeGuy','BucketBazard','Zoink','wPopoff','Builderman','ChatGiPiTee','LarpbloxEnjoyer','TimeToRip','KillerKyle','HatsuneMiku','Enfosi','YoMamaGuy','ozolog1','SprunkiFunki','AnotherCloudyDay','WaitForChild()','Bloxcalibur','Shedletsky','Guest-Maple','Guest-Copper','Guest-Quartz','Nooblet','BrickKid','GreenGlowstick','BlueChannel','PixelGuest','CrossroadsKid','Herobrine','SpawnCamper','Gearhead','RedBrick','TowerClimber','RivetRunner','Goy Destroyer','ShadowGuest','BlockMaster','VoidRunner','BrickLord','RuruFan','PaintballEnjoyer','SpawnPointEnjoyer'].map(name=><option key={name} value={name}>{name}</option>)}</select></label>
            <label>Bot stars <select value={adminBotLevel} onChange={e=>setAdminBotLevel(e.target.value)}>{[1,2,3,4,5,6].map(level=><option key={level} value={level}>{level} star{level===1?'':'s'}{level===6?' · secret-tier':''}</option>)}</select></label>
            <button type="button" className="admin-wide-action" onClick={()=>multiplayer.sendAdminCommand({command:'spawn-bot',botName:adminBotName,botLevel:Number(adminBotLevel)})}>Spawn selected bot</button>
            <div className="admin-button-grid"><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'freeze-bots'})}>Freeze bots</button><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'unfreeze-bots'})}>Unfreeze bots</button><button type="button" className="admin-danger" onClick={()=>multiplayer.sendAdminCommand({command:'remove-bots'})}>Remove all bots</button></div>
          </div>
          <div className="crossroads-admin-panel__section"><h3>Player actions</h3><label>Target player <select value={adminTargetId || multiplayer.self?.id || ''} onChange={e=>setAdminTargetId(e.target.value)}>{multiplayer.self && <option value={multiplayer.self.id}>{multiplayer.self.displayName} (you)</option>}{multiplayer.players.map(player=><option key={player.id} value={player.id}>{player.displayName}{player.isBot?' · BOT':''}</option>)}</select></label>
            <div className="admin-button-grid"><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'kill',targetId:adminTargetId || multiplayer.self?.id})}>Kill</button><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'heal',targetId:adminTargetId || multiplayer.self?.id})}>Heal</button><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'bring',targetId:adminTargetId || multiplayer.self?.id})}>Bring to me</button><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'explode',targetId:adminTargetId || multiplayer.self?.id})}>Explode</button><button type="button" className="admin-danger" onClick={()=>multiplayer.sendAdminCommand({command:'killall'})}>Kill all</button><button type="button" className="admin-danger" disabled={!adminTargetId && !multiplayer.self?.id || (adminTargetId || multiplayer.self?.id) === multiplayer.self?.id} onClick={()=>multiplayer.sendAdminCommand({command:'kick',targetId:adminTargetId || multiplayer.self?.id})}>Kick</button></div>
            <label>Weapon Giver <select value={adminWeaponTool} onChange={e=>setAdminWeaponTool(e.target.value)}>{TOOLS.map(tool=><option key={tool} value={tool}>{TOOL_LABELS[tool] ?? tool}</option>)}</select><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'weapon-giver',targetId:adminTargetId || multiplayer.self?.id,tool:adminWeaponTool}) && (!adminTargetId || adminTargetId === multiplayer.self?.id) && giveInventoryTool(adminWeaponTool)}>Give tool</button><button type="button" onClick={()=>takeInventoryTool(adminWeaponTool)}>Take tool</button></label>
            <label>Set health <input type="number" min="0" max="200" value={adminHealthValue} onChange={e=>setAdminHealthValue(e.target.value)}/><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'set-health',targetId:adminTargetId || multiplayer.self?.id,value:Number(adminHealthValue)})}>Apply</button></label>
            <label>Transparency <input type="range" min="0" max="1" step="0.05" value={adminTransparencyValue} onChange={e=>setAdminTransparencyValue(Number(e.target.value))}/><output>{Math.round(adminTransparencyValue*100)}%</output><button type="button" onClick={()=>multiplayer.sendAdminCommand({command:'transparency',targetId:adminTargetId || multiplayer.self?.id,value:adminTransparencyValue})}>Apply</button></label>
          </div>
          {multiplayer.adminNotice && <p className="crossroads-admin-panel__notice" role="status">{multiplayer.adminNotice}</p>}
        </div>
      </section>}
      {(gameId === 'rocket-arena' || multiplayer.self?.state.tool === 'RocketBoots') && <section className="rocket-boots-fuel" aria-label="Rocket Boots fuel"><div className="rocket-boots-fuel__title"><strong>ROCKET BOOTS</strong><span>{rocketBootFuel}%</span></div><div className="rocket-boots-fuel__track"><span style={{ width: `${rocketBootFuel}%` }} /></div><button type="button" disabled={rocketBootFuel <= 0} onClick={onRocketBootsToggle}>{rocketBootsActive ? 'Deactivate thrusters' : 'Activate thrusters'}</button><small>Select Rocket Boots in the hotbar. Fuel recharges while idle; hold Space to gain lift.</small></section>}
      <aside className="crossroads-kill-feed" aria-label="Kill feed" aria-live="polite">{killFeed.map(item => <div key={item.id} className="crossroads-kill-feed__item">{item.text}</div>)}</aside>
      <LegacyHud
        health={health}
        maxHealth={maxHealth}
        currency={multiplayer.self?.currency ?? currency}
        gameId={gameId}
        selectedHotbarSlot={selectedHotbarSlot}
        hotbarTools={inventory.hotbar}
        backpackTools={inventory.backpack}
        onMoveToHotbar={toHotbar}
        onMoveToBackpack={toBackpack}
        onReorderHotbar={reorderHotbar}
        onBackpackToggle={onBackpackToggle}
        friendUsernames={social.lookups.friends}
        bestFriendUsernames={social.lookups.bestFriends}
        followingUsernames={social.lookups.following}
        blockedUsernames={social.lookups.blocked}
        pendingBestFriendUsernames={social.lookups.pendingBestFriend}
        onSocialAction={social.perform}
        scoreboardPlayers={players}
        notices={notices}
        onDismissNotice={dismissNotice}
        chatMessages={chatMessages}
        scoreboardOpen={scoreboardOpen}
        chatEnabled={localSinglePlayer || !guest}
        onChatSubmit={onChatSubmit}
        onHotbarSelect={onHotbarSelect}
        onOpenMenu={onOpenMenu}
        onSendFriendRequest={sendFriendRequest}
        friendRequestFeedback={friendRequestFeedback}
      />
      <LegacyMenu
        gameName={gameName}
        open={menuOpen}
        volume={volume}
        sensitivity={sensitivity}
        shiftLockEnabled={shiftLockEnabled}
        graphicsQuality={graphicsQuality}
        cameraMode={cameraMode}
        fullscreen={fullscreen}
        keyBindings={keyBindings}
        maxFrameRate={maxFrameRate}
        backgroundTransparency={backgroundTransparency}
        onResume={onResume}
        onLeave={onLeave}
        onReset={onReset}
        onVolumeChange={onVolumeChange}
        onSensitivityChange={onSensitivityChange}
        onShiftLockToggle={onShiftLockToggle}
        onGraphicsQualityChange={onGraphicsQualityChange}
        autoQuality={autoQuality}
        onAutoQualityChange={onAutoQualityChange}
        onCameraModeChange={onCameraModeChange}
        onToggleFullscreen={onToggleFullscreen}
        onKeyBindingChange={onKeyBindingChange}
        onMaxFrameRateChange={onMaxFrameRateChange}
        onBackgroundTransparencyChange={onBackgroundTransparencyChange}
        players={menuPlayers}
        snapshots={menuSnapshots}
        serverCode={multiplayer.roomCode}
        guest={guest}
      />
    </main>
  );
}
