import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Update 1.7 part 2: hand-built 3D models for every hat, hair, front, back, waist and shoulder accessory.
 *
 * Avatar space: origin at the feet, +Y up, +Z is the front. Head centre (0, 4.5, 0), head top y = 5.0,
 * torso centre (0, 3, 0) spanning x +-1, y 2..4, z +-0.5. Every builder is wrapped in try/catch so a bad
 * model can never stop an avatar from loading.
 */
export interface AccessoryContext {
  group: THREE.Group;
  /** Resolve the player's chosen colour for an item (falls back to the item's default). */
  color: (itemId: string, fallback: string) => string;
  /** Spinning parts (propeller cap) register here so the game loop can animate them. */
  propellers: THREE.Group[];
}
type Vec3 = [number, number, number];
type ColorLike = string | number;

export const ACCESSORY_DEFAULT_COLORS: Record<string, string> = {
  // hats
  'hat-tophat': '#292929', 'hat-fedora': '#6a422b', 'hat-crown': '#e3bd39', 'hat-cone': '#ff6a13', 'hat-pot': '#787e80',
  'hat-bunny-ears': '#ffffff', 'hat-shrine-bow': '#d73544', 'hat-rich': '#f2cf2b', 'hat-floppy-bow': '#6b513b', 'hat-censor': '#08090a',
  'hat-clockwork-shades': '#b5822f', 'hat-deer-horns': '#8a5d3a', 'hat-pink-princess': '#ee9dc9', 'hat-jumperwho-glasses': '#ff5d8f',
  'hat-nurse': '#f8f8f2', 'hat-cat-ears': '#25232a', 'hat-apple': '#dc282c', 'hat-hunter-snow-cap': '#597b5e', 'hat-chessboard': '#17191c',
  'hat-winter-cap': '#4b83c3', 'hat-propeller': '#dfb92f', 'hat-teapot': '#f2eee4',
  'hat-dice': '#1d1d22', 'hat-camp-larpblox': '#3f7d3a', 'hat-dominus-empyreus': '#1c1626', 'hat-domino-crown': '#1a1a1a',
  'hat-pumpkin': '#e8801f', 'hat-police': '#1b2a4a', 'hat-sir-larpsalot': '#b9c1c8', 'hat-larpblox-visor': '#f1f1f4',
  // hair
  'hair-miku': '#28c4ce', 'hair-lunar-rabbit': '#b8a1db', 'hair-shrine-maiden': '#3a2a22', 'hair-buzz': '#4b392d', 'hair-scene': '#30262f',
  'hair-ruru': '#e59bd0', 'hair-fan': '#673b96', 'hair-baldi': '#d9c83e', 'hair-shaggy': '#6b4a2f', 'hair-mullet': '#4a3426',
  'hair-mint-ice-cream': '#8fe3c4', 'hair-goku': '#141418', 'hair-brown-scene': '#5b3a26', 'hair-black-manga-hero': '#16161b',
  'hair-americas-sweetheart': '#c8913f', 'hair-father-time': '#f1f1f1', 'hair-ice-prince-horns': '#9fdcff',
  // back / waist
  'hat-sfoth-top-hat': '#9b1c14', 'hair-illumina': '#b9b7ea', 'back-sword-wings': '#e8ecf4',
  'back-angel-wings': '#f6f4ec', 'back-royal-cape': '#8e1f35', 'back-guitar': '#b9772f', 'back-adventure-backpack': '#6d7f3f',
  'waist-princess-skirt': '#f08cc0', 'waist-shrine-skirt': '#c4232f', 'waist-lunar-skirt': '#6c5aa8', 'waist-belt': '#5a3a22',
};

const shade = (value: ColorLike, factor: number): number => new THREE.Color(value as THREE.ColorRepresentation).multiplyScalar(factor).getHex();

function makeKit(root: THREE.Group) {
  const mat = (color: ColorLike, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, ...extra });
  const add = <T extends THREE.Object3D>(mesh: T, name: string, pos?: Vec3, rot?: Vec3): T => {
    mesh.name = `Catalog ${name}`;
    if (pos) mesh.position.set(...pos);
    if (rot) mesh.rotation.set(...rot);
    if ((mesh as unknown as { isMesh?: boolean }).isMesh) { (mesh as unknown as THREE.Mesh).castShadow = true; (mesh as unknown as THREE.Mesh).receiveShadow = true; }
    root.add(mesh);
    return mesh;
  };
  return {
    root, mat, add,
    box: (name: string, w: number, h: number, d: number, color: ColorLike, pos: Vec3, rot?: Vec3, extra?: THREE.MeshStandardMaterialParameters) =>
      add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, extra)), name, pos, rot),
    rbox: (name: string, w: number, h: number, d: number, color: ColorLike, pos: Vec3, rot?: Vec3, radius = 0.04) =>
      add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), mat(color)), name, pos, rot),
    cyl: (name: string, rt: number, rb: number, h: number, color: ColorLike, pos: Vec3, rot?: Vec3, seg = 20, extra?: THREE.MeshStandardMaterialParameters) =>
      add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, extra)), name, pos, rot),
    sph: (name: string, r: number, color: ColorLike, pos: Vec3, scale?: Vec3, extra?: THREE.MeshStandardMaterialParameters) => {
      const mesh = add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat(color, extra)), name, pos);
      if (scale) mesh.scale.set(...scale);
      return mesh;
    },
    dome: (name: string, r: number, color: ColorLike, pos: Vec3, scale: Vec3 = [1, 1, 1], thetaLength = Math.PI * 0.5) => {
      const mesh = add(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, thetaLength), mat(color, { side: THREE.DoubleSide })), name, pos);
      mesh.scale.set(...scale);
      return mesh;
    },
    cone: (name: string, r: number, h: number, color: ColorLike, pos: Vec3, rot?: Vec3, seg = 14, extra?: THREE.MeshStandardMaterialParameters) =>
      add(new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat(color, extra)), name, pos, rot),
    torus: (name: string, R: number, r: number, color: ColorLike, pos: Vec3, rot?: Vec3, arc = Math.PI * 2, extra?: THREE.MeshStandardMaterialParameters) =>
      add(new THREE.Mesh(new THREE.TorusGeometry(R, r, 8, 28, arc), mat(color, extra)), name, pos, rot),
    tube: (name: string, points: Vec3[], r: number, color: ColorLike, seg = 18, extra?: THREE.MeshStandardMaterialParameters) =>
      add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z))), seg, r, 8, false), mat(color, extra)), name),
    /** A flat picture (canvas drawn) facing +Z at `pos`. */
    picture: (name: string, w: number, h: number, canvasW: number, canvasH: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, pos: Vec3, rot?: Vec3) => {
      const canvas = document.createElement('canvas'); canvas.width = canvasW; canvas.height = canvasH;
      const g = canvas.getContext('2d');
      if (g) draw(g, canvasW, canvasH);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      return add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false })), name, pos, rot);
    },
    heart: (name: string, size: number, color: ColorLike, pos: Vec3, depth = 0.05, extra?: THREE.MeshStandardMaterialParameters) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, -1); shape.bezierCurveTo(-1.25, -0.1, -1.05, 1, 0, 0.55); shape.bezierCurveTo(1.05, 1, 1.25, -0.1, 0, -1);
      const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }); geometry.scale(size, size, 1); geometry.translate(0, 0, -depth / 2);
      return add(new THREE.Mesh(geometry, mat(color, extra)), name, pos);
    },
  };
}
type Kit = ReturnType<typeof makeKit>;

function pipTexture(pips: number, background: string, pipColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    g.fillStyle = background; g.fillRect(0, 0, 64, 64);
    g.fillStyle = pipColor;
    const spots: Record<number, Array<[number, number]>> = {
      1: [[32, 32]], 2: [[18, 18], [46, 46]], 3: [[16, 16], [32, 32], [48, 48]], 4: [[18, 18], [46, 18], [18, 46], [46, 46]],
      5: [[16, 16], [48, 16], [32, 32], [16, 48], [48, 48]], 6: [[18, 14], [46, 14], [18, 32], [46, 32], [18, 50], [46, 50]],
    };
    for (const [x, y] of spots[pips] ?? []) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const dieMaterials = (background: string, pipColor: string) => [3, 4, 1, 6, 2, 5].map((pips) => new THREE.MeshStandardMaterial({ map: pipTexture(pips, background, pipColor), roughness: 0.4 }));

function larpbloxMark(g: CanvasRenderingContext2D, w: number, h: number, fill = '#7752a5', ink = '#ffffff') {
  g.clearRect(0, 0, w, h);
  g.fillStyle = fill; g.beginPath(); g.moveTo(w * 0.5, h * 0.08); g.lineTo(w * 0.94, h * 0.9); g.lineTo(w * 0.06, h * 0.9); g.closePath(); g.fill();
  g.fillStyle = ink; g.font = `bold ${Math.round(h * 0.52)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('L', w * 0.5, h * 0.62);
}

type Builder = (kit: Kit, color: string, ctx: AccessoryContext, id: string) => void;
const HATS: Record<string, Builder> = {};
const HAIR: Record<string, Builder> = {};
const BODY: Record<string, Builder> = {}; // front / back / waist / shoulder

// ───────────────────────────── HATS ─────────────────────────────
HATS['hat-tophat'] = (k, c) => {
  k.cyl('Tophat Crown', 0.43, 0.47, 0.72, c, [0, 5.38, 0], undefined, 24);
  k.cyl('Tophat Top Rim', 0.455, 0.455, 0.05, shade(c, 1.15), [0, 5.75, 0], undefined, 24);
  k.cyl('Tophat Brim', 0.74, 0.74, 0.07, c, [0, 5.03, 0], undefined, 28);
  k.cyl('Tophat Band', 0.485, 0.485, 0.14, '#b32727', [0, 5.13, 0], undefined, 24);
};
HATS['hat-rich'] = (k, c) => {
  HATS['hat-tophat']!(k, c, undefined as never, '');
  k.cyl('Money Band', 0.49, 0.49, 0.16, '#2e9a47', [0, 5.13, 0]);
  for (const x of [-0.3, 0, 0.3]) k.picture('Dollar Sign', 0.3, 0.3, 64, 64, (g, w, h) => { g.fillStyle = '#2e9a47'; g.font = `bold ${h * 0.9}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', w / 2, h / 2); }, [x, 5.46, 0.455 * Math.cos(Math.asin(x / 0.47)) + 0.01]);
};
HATS['hat-fedora'] = (k, c) => {
  k.cyl('Fedora Crown', 0.36, 0.47, 0.44, c, [0, 5.22, 0], undefined, 24);
  k.box('Fedora Pinch', 0.1, 0.1, 0.55, shade(c, 0.7), [0, 5.45, 0]);
  k.cyl('Fedora Brim', 0.8, 0.8, 0.05, c, [0, 5.02, 0], [-0.05, 0, 0.0], 28);
  k.cyl('Fedora Band', 0.485, 0.485, 0.1, shade(c, 0.45), [0, 5.09, 0], undefined, 24);
};
HATS['hat-crown'] = (k, c) => {
  const metal = { metalness: 0.5, roughness: 0.3 };
  k.cyl('Crown Band', 0.53, 0.55, 0.3, c, [0, 5.15, 0], undefined, 24, metal);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    k.cone('Crown Point', 0.12, 0.42, c, [Math.sin(a) * 0.46, 5.5, Math.cos(a) * 0.46], undefined, 8, metal);
    k.sph('Crown Pearl', 0.055, '#ffffff', [Math.sin(a) * 0.46, 5.73, Math.cos(a) * 0.46]);
  }
  for (let i = 0; i < 4; i += 1) { const a = (i / 4) * Math.PI * 2 + 0.4; k.sph('Crown Gem', 0.065, i % 2 ? '#2f6fe0' : '#d62f45', [Math.sin(a) * 0.55, 5.15, Math.cos(a) * 0.55]); }
};
HATS['hat-cone'] = (k, c) => {
  k.cone('Traffic Cone', 0.5, 1.05, c, [0, 5.52, 0], undefined, 20);
  k.cyl('Cone Stripe Lower', 0.37, 0.46, 0.17, '#f6f6f2', [0, 5.3, 0], undefined, 20);
  k.cyl('Cone Stripe Upper', 0.26, 0.31, 0.15, '#f6f6f2', [0, 5.62, 0], undefined, 20);
  k.box('Cone Base', 1.15, 0.05, 1.15, shade(c, 0.9), [0, 5.0, 0]);
};
HATS['hat-pot'] = (k, c) => {
  k.cyl('Pot Body', 0.4, 0.52, 0.55, c, [0, 5.27, 0], undefined, 24, { metalness: 0.4, roughness: 0.4 });
  k.cyl('Pot Rim', 0.54, 0.54, 0.05, shade(c, 0.8), [0, 5.0, 0]);
  for (const s of [-1, 1]) k.torus('Pot Handle', 0.11, 0.03, shade(c, 0.6), [s * 0.5, 5.3, 0], [0, 0, 0]);
  k.sph('Pot Knob', 0.07, shade(c, 0.5), [0, 5.58, 0]);
};
HATS['hat-bunny-ears'] = (k, c, ctx, id) => {
  const inner = ctx.color(`${id}:inner`, '#ec9ba9');
  k.torus('Bunny Headband', 0.52, 0.04, shade(inner, 0.7), [0, 5.0, 0], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    k.sph('Bunny Ear', 0.16, '#ffffff', [s * 0.26, 5.72, -0.02], [0.85, 3.3, 0.5]).rotation.z = -s * 0.14;
    k.sph('Bunny Ear Inner', 0.11, inner, [s * 0.265, 5.72, 0.05], [0.7, 3.0, 0.3]).rotation.z = -s * 0.14;
  }
};
HATS['hat-shrine-bow'] = (k, c) => {
  // Reimu's big red ribbon: two wide loops with a white frilled edge, a knot, and two hanging tails.
  for (const s of [-1, 1]) {
    k.sph('Reimu Bow Loop', 0.5, c, [s * 0.46, 5.3, -0.3], [1, 0.6, 0.28]).rotation.z = -s * 0.32;
    k.torus('Reimu Bow Frill', 0.5, 0.035, '#ffffff', [s * 0.46, 5.3, -0.3], [0, 0, -s * 0.32]).scale.set(1, 0.6, 0.55);
    k.box('Reimu Bow Tail', 0.22, 0.7, 0.05, c, [s * 0.17, 4.95, -0.34], [0, 0, s * 0.18]);
    k.box('Reimu Bow Tail Edge', 0.05, 0.7, 0.055, '#ffffff', [s * 0.27, 4.95, -0.34], [0, 0, s * 0.18]);
  }
  k.sph('Reimu Bow Knot', 0.15, shade(c, 0.85), [0, 5.3, -0.3], [1, 1, 0.8]);
  k.box('Reimu Bow Yellow Tie', 0.12, 0.05, 0.05, '#f1c232', [0, 5.3, -0.2]);
};
HATS['hat-floppy-bow'] = (k, c) => {
  k.dome('Floppy Crown', 0.5, c, [0, 5.0, 0], [1.02, 0.8, 1.02], Math.PI * 0.55);
  k.cyl('Floppy Brim', 0.88, 0.8, 0.05, c, [0, 5.03, 0], [0.06, 0, 0.05], 28);
  for (const s of [-1, 1]) k.sph('Floppy Bow Loop', 0.27, '#35a853', [0.46 + s * 0.27, 5.28, 0.26], [1, 0.72, 0.36]).rotation.z = s * 0.5;
  k.sph('Floppy Bow Knot', 0.1, '#237a3c', [0.46, 5.28, 0.28]);
  k.box('Floppy Bow Tail', 0.14, 0.45, 0.04, '#35a853', [0.5, 4.98, 0.3], [0, 0, 0.2]);
};
HATS['hat-censor'] = (k, c) => {
  k.box('Censor Bar', 0.96, 0.2, 0.05, c, [0, 4.56, 0.535]);
  k.box('Censor Wrap', 1.04, 0.2, 0.9, c, [0, 4.56, -0.05]);
};
HATS['hat-clockwork-shades'] = (k, c) => {
  k.cyl('Goggle Strap', 0.53, 0.53, 0.1, '#3a2a1e', [0, 4.58, 0], undefined, 24);
  for (const s of [-1, 1]) {
    k.cyl('Goggle Rim', 0.2, 0.2, 0.09, c, [s * 0.25, 4.58, 0.52], [Math.PI / 2, 0, 0], 20, { metalness: 0.5, roughness: 0.35 });
    k.cyl('Goggle Lens', 0.155, 0.155, 0.1, '#1d2b36', [s * 0.25, 4.58, 0.53], [Math.PI / 2, 0, 0], 20, { metalness: 0.2, roughness: 0.1 });
    for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2; k.box('Goggle Gear Tooth', 0.05, 0.05, 0.05, c, [s * 0.25 + Math.cos(a) * 0.21, 4.58 + Math.sin(a) * 0.21, 0.55]); }
  }
  k.box('Goggle Bridge', 0.16, 0.05, 0.06, c, [0, 4.6, 0.53]);
};
HATS['hat-deer-horns'] = (k, c) => {
  for (const s of [-1, 1]) {
    k.tube('Antler Main', [[s * 0.28, 5.0, 0], [s * 0.4, 5.35, -0.03], [s * 0.62, 5.7, -0.06], [s * 0.7, 6.15, -0.06]], 0.085, c, 22);
    k.tube('Antler Tine 1', [[s * 0.42, 5.4, -0.03], [s * 0.62, 5.52, 0.05], [s * 0.82, 5.72, 0.1]], 0.055, c, 12);
    k.tube('Antler Tine 2', [[s * 0.6, 5.7, -0.06], [s * 0.4, 5.92, 0.0], [s * 0.34, 6.2, 0.05]], 0.05, c, 12);
    k.tube('Antler Tine 3', [[s * 0.7, 5.95, -0.06], [s * 0.9, 6.25, -0.02]], 0.045, c, 10);
    k.sph('Antler Base', 0.13, shade(c, 0.85), [s * 0.28, 5.02, 0], [1, 0.7, 1]);
  }
};
HATS['hat-pink-princess'] = (k, c) => {
  k.cone('Hennin', 0.34, 1.05, c, [0, 5.55, -0.12], [-0.22, 0, 0], 16);
  k.cyl('Hennin Band', 0.4, 0.4, 0.1, '#f6d36b', [0, 5.04, -0.02], [-0.22, 0, 0], 20, { metalness: 0.4, roughness: 0.4 });
  k.box('Hennin Veil', 0.55, 1.0, 0.025, '#ffffff', [0, 5.2, -0.5], [0.28, 0, 0], { transparent: true, opacity: 0.55 });
  k.sph('Hennin Gem', 0.07, '#ff3d7a', [0, 5.06, 0.38]);
  k.sph('Hennin Tip Bead', 0.07, '#f6d36b', [0, 6.07, -0.34]);
};
HATS['hat-jumperwho-glasses'] = (k, c) => {
  // The heart-shaped glasses from JumperWho's Minecraft skin: bold pink frames, translucent heart lenses.
  for (const s of [-1, 1]) {
    const frame = k.heart('Heart Glasses Frame', 0.25, c, [s * 0.27, 4.58, 0.545], 0.05); frame.scale.z = 1;
    k.heart('Heart Glasses Lens', 0.17, '#ffd3e1', [s * 0.27, 4.575, 0.575], 0.02, { transparent: true, opacity: 0.55, roughness: 0.1 });
    k.box('Heart Glasses Arm', 0.05, 0.05, 0.95, c, [s * 0.5, 4.62, 0.05]);
  }
  k.box('Heart Glasses Bridge', 0.14, 0.05, 0.05, c, [0, 4.64, 0.55]);
};
HATS['hat-nurse'] = (k, c) => {
  k.cyl('Nurse Cap', 0.5, 0.56, 0.3, c, [0, 5.15, 0], undefined, 24);
  k.box('Nurse Cap Top', 0.8, 0.04, 0.55, c, [0, 5.31, 0]);
  k.box('Nurse Cross V', 0.09, 0.26, 0.03, '#2e9a47', [0, 5.16, 0.56]);
  k.box('Nurse Cross H', 0.26, 0.09, 0.03, '#2e9a47', [0, 5.16, 0.56]);
};
HATS['hat-cat-ears'] = (k, c) => {
  for (const s of [-1, 1]) {
    k.cone('Cat Ear', 0.21, 0.46, c, [s * 0.3, 5.26, 0], [0, 0, -s * 0.28], 4);
    k.cone('Cat Ear Inner', 0.12, 0.3, '#f090b0', [s * 0.3, 5.24, 0.07], [0, 0, -s * 0.28], 4);
  }
};
HATS['hat-apple'] = (k, c) => {
  k.sph('Apple', 0.4, c, [0, 5.32, 0], [1, 0.88, 1]);
  k.sph('Apple Dimple', 0.17, shade(c, 0.6), [0, 5.62, 0], [1, 0.4, 1]);
  k.cyl('Apple Stem', 0.025, 0.035, 0.22, '#5a3a22', [0.02, 5.76, 0]);
  k.sph('Apple Leaf', 0.12, '#3d9a3a', [0.14, 5.78, 0], [1.6, 0.3, 0.8]).rotation.z = 0.4;
};
HATS['hat-hunter-snow-cap'] = (k, c) => {
  k.dome('Snow Cap Crown', 0.56, c, [0, 4.98, 0], [1.05, 1.0, 1.05], Math.PI * 0.55);
  k.cyl('Snow Cap Fur Band', 0.58, 0.6, 0.2, '#efe9dc', [0, 5.03, 0], undefined, 24);
  for (const s of [-1, 1]) k.rbox('Snow Cap Flap', 0.3, 0.6, 0.14, c, [s * 0.56, 4.62, 0], [0, 0, s * 0.08]);
  k.sph('Snow Cap Top Toggle', 0.07, '#3a2a1e', [0, 5.55, 0]);
};
HATS['hat-chessboard'] = (k, c) => {
  k.rbox('Chessboard Base', 1.0, 0.16, 1.0, c, [0, 5.1, 0]);
  k.picture('Chessboard Squares', 0.94, 0.94, 128, 128, (g, w, h) => { for (let x = 0; x < 8; x += 1) for (let y = 0; y < 8; y += 1) { g.fillStyle = (x + y) % 2 ? '#1a1a1a' : '#f3f1ea'; g.fillRect((x * w) / 8, (y * h) / 8, w / 8, h / 8); } }, [0, 5.185, 0], [-Math.PI / 2, 0, 0]);
  k.sph('Chessboard Pawn', 0.1, '#f3f1ea', [0.2, 5.3, 0.2]);
};
HATS['hat-winter-cap'] = (k, c) => {
  k.dome('Winter Cap Crown', 0.56, c, [0, 4.98, 0], [1.05, 1.1, 1.05], Math.PI * 0.55);
  k.cyl('Winter Cap Rim', 0.585, 0.585, 0.2, '#f4f4f0', [0, 5.0, 0], undefined, 24);
  for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; k.box('Winter Cap Rib', 0.04, 0.18, 0.03, '#d8d8d2', [Math.sin(a) * 0.595, 5.0, Math.cos(a) * 0.595], [0, a, 0]); }
  k.sph('Winter Cap Pom', 0.17, '#ffffff', [0, 5.66, 0]);
};
HATS['hat-propeller'] = (k, c, ctx) => {
  k.dome('Propeller Cap', 0.53, c, [0, 4.98, 0], [1.05, 0.9, 1.05], Math.PI * 0.55);
  k.cyl('Propeller Brim', 0.5, 0.5, 0.04, '#d33d32', [0, 4.98, 0.3], [0.1, 0, 0], 16);
  k.cyl('Propeller Mast', 0.035, 0.035, 0.2, '#555555', [0, 5.55, 0]);
  const spinner = new THREE.Group(); spinner.name = 'Catalog Propeller Spinner'; spinner.position.set(0, 5.68, 0);
  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.035, 0.2), new THREE.MeshStandardMaterial({ color: '#d33d32', roughness: 0.6 }));
  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 1.15), new THREE.MeshStandardMaterial({ color: '#0d69ac', roughness: 0.6 }));
  spinner.add(bladeA, bladeB); k.root.add(spinner); ctx.propellers.push(spinner);
};
HATS['hat-teapot'] = (k, c) => {
  k.sph('Teapot Body', 0.46, c, [0, 5.34, 0], [1, 0.82, 1], { roughness: 0.25 });
  k.cyl('Teapot Blue Band', 0.463, 0.463, 0.07, '#3b6fc7', [0, 5.3, 0]);
  k.sph('Teapot Lid', 0.2, c, [0, 5.72, 0], [1, 0.45, 1]);
  k.sph('Teapot Knob', 0.06, '#3b6fc7', [0, 5.82, 0]);
  k.tube('Teapot Spout', [[0.36, 5.2, 0], [0.58, 5.34, 0], [0.7, 5.62, 0]], 0.065, c);
  k.torus('Teapot Handle', 0.2, 0.045, c, [-0.45, 5.35, 0], [0, 0, 0], Math.PI * 1.5).rotation.z = Math.PI * 0.75;
};
// New hats
HATS['hat-dice'] = (k, c) => {
  k.sph('Dice Hat Dome', 0.5, c, [0, 5.1, 0], [1, 0.78, 1]);
  k.cyl('Dice Hat Brim', 0.7, 0.7, 0.05, c, [0, 5.01, 0], undefined, 28);
  k.cyl('Dice Hat Band', 0.505, 0.52, 0.14, '#f6f6f2', [0, 5.09, 0], undefined, 24);
  for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2; k.sph('Dice Hat Pip', 0.034, '#111111', [Math.sin(a) * 0.52, 5.09, Math.cos(a) * 0.52], [1, 1, 0.6]); }
  const die = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.34, 0.34, 2, 0.04), dieMaterials('#d62f2f', '#ffffff'));
  k.add(die, 'Dice Hat Die', [0.04, 5.55, 0], [0.45, 0.65, 0.2]);
};
HATS['hat-camp-larpblox'] = (k, c) => {
  k.dome('Camp Cap Crown', 0.54, c, [0, 4.97, 0], [1.04, 1.0, 1.04], Math.PI * 0.55);
  k.cyl('Camp Cap Brim', 0.46, 0.46, 0.04, shade(c, 0.75), [0, 4.96, 0.4], [0.08, 0, 0], 16);
  k.picture('Camp Larpblox Patch', 0.3, 0.3, 96, 96, (g, w, h) => larpbloxMark(g, w, h), [0, 5.2, 0.545], [-0.1, 0, 0]);
  k.sph('Camp Cap Button', 0.05, shade(c, 0.7), [0, 5.52, 0]);
};
HATS['hat-dominus-empyreus'] = (k, c) => {
  const gold = { metalness: 0.55, roughness: 0.28 };
  k.dome('Dominus Helm', 0.57, c, [0, 4.96, 0], [1.05, 1.05, 1.05], Math.PI * 0.56);
  k.torus('Dominus Gold Trim', 0.575, 0.04, '#f1c232', [0, 4.97, 0], [Math.PI / 2, 0, 0], Math.PI * 2, gold);
  k.cone('Dominus Crest', 0.15, 0.85, '#f1c232', [0, 5.75, -0.05], [-0.15, 0, 0], 12, gold);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) {
    k.box('Dominus Wing Feather', 0.9 - i * 0.14, 0.07, 0.16, i === 1 ? '#f1c232' : '#d99a1e', [s * (0.62 + i * 0.1), 5.25 + i * 0.2, -0.18], [0, s * 0.35, s * (0.25 + i * 0.22)], { metalness: 0.5, roughness: 0.3 });
  }
  k.sph('Dominus Gem', 0.1, '#35e0ff', [0, 5.18, 0.53], undefined, { emissive: '#0aa7c4', emissiveIntensity: 1.2 });
  for (let i = 0; i < 5; i += 1) { const a = Math.PI + (i - 2) * 0.35; k.cone('Dominus Ember Spike', 0.07, 0.34, i % 2 ? '#ff7a1a' : '#ffb13d', [Math.sin(a) * 0.52, 5.2, Math.cos(a) * 0.52], [Math.cos(a) * 0.6 - 0.3, 0, -Math.sin(a) * 0.6], 6, { emissive: '#ff5a00', emissiveIntensity: 0.6 }); }
};
HATS['hat-domino-crown'] = (k, c) => {
  k.cyl('Domino Crown Base', 0.54, 0.54, 0.1, '#d9a62e', [0, 5.03, 0], undefined, 24, { metalness: 0.5, roughness: 0.35 });
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const face = new THREE.CanvasTexture((() => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const g = cv.getContext('2d'); if (g) { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, 64, 128); g.fillStyle = '#f4f4f0'; g.fillRect(4, 62, 56, 4); const t = (n: number, oy: number) => { const s: Array<[number, number]>[] = [[], [[32, 32]], [[16, 16], [48, 48]], [[16, 16], [32, 32], [48, 48]], [[16, 16], [48, 16], [16, 48], [48, 48]], [[16, 16], [48, 16], [32, 32], [16, 48], [48, 48]], [[16, 12], [48, 12], [16, 32], [48, 32], [16, 52], [48, 52]]]; for (const [x, y] of s[n] ?? []) { g.beginPath(); g.arc(x, y + oy, 5.5, 0, Math.PI * 2); g.fill(); } }; t((i % 6) + 1, 0); t(((i + 3) % 6) + 1, 64); } return cv; })());
    face.colorSpace = THREE.SRGBColorSpace;
    const tile = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.58, 0.09), [0, 1, 2, 3, 4, 5].map((n) => new THREE.MeshStandardMaterial(n === 4 ? { map: face, roughness: 0.4 } : { color: '#1a1a1a', roughness: 0.5 })));
    tile.rotation.order = 'YXZ';
    k.add(tile, 'Domino Crown Tile', [Math.sin(a) * 0.52, 5.34, Math.cos(a) * 0.52], [-0.16, a, 0]);
  }
  void c;
};
HATS['hat-pumpkin'] = (k, c) => {
  for (const x of [-0.28, 0, 0.28]) k.sph('Pumpkin Lobe', 0.4, shade(c, x === 0 ? 1 : 0.92), [x, 5.3, 0], [0.8, 0.82, 0.95]);
  k.cyl('Pumpkin Stem', 0.07, 0.1, 0.24, '#4d7a2a', [0, 5.72, 0], [0, 0, 0.2]);
  k.picture('Pumpkin Face', 0.62, 0.5, 128, 100, (g, w, h) => {
    g.fillStyle = '#ffd24a'; g.shadowColor = '#ff9a1a'; g.shadowBlur = 8;
    for (const x of [0.28, 0.72]) { g.beginPath(); g.moveTo(w * x, h * 0.18); g.lineTo(w * (x + 0.11), h * 0.48); g.lineTo(w * (x - 0.11), h * 0.48); g.closePath(); g.fill(); }
    g.beginPath(); g.moveTo(w * 0.2, h * 0.64); g.lineTo(w * 0.35, h * 0.58); g.lineTo(w * 0.42, h * 0.76); g.lineTo(w * 0.5, h * 0.6); g.lineTo(w * 0.58, h * 0.76); g.lineTo(w * 0.65, h * 0.58); g.lineTo(w * 0.8, h * 0.64); g.lineTo(w * 0.7, h * 0.88); g.lineTo(w * 0.3, h * 0.88); g.closePath(); g.fill();
  }, [0, 5.28, 0.37]);
};
HATS['hat-police'] = (k, c) => {
  k.cyl('Police Cap Crown', 0.48, 0.56, 0.36, c, [0, 5.17, 0], undefined, 24);
  k.cyl('Police Cap Top', 0.62, 0.55, 0.1, c, [0, 5.4, 0], undefined, 24);
  k.cyl('Police Cap Band', 0.565, 0.565, 0.09, '#0b0d12', [0, 5.06, 0], undefined, 24);
  k.cyl('Police Cap Cord', 0.575, 0.575, 0.03, '#e3bd39', [0, 5.13, 0], undefined, 24);
  k.cyl('Police Cap Visor', 0.5, 0.5, 0.035, '#0b0d12', [0, 5.0, 0.38], [0.12, 0, 0], 18);
  k.box('Police Badge', 0.2, 0.22, 0.03, '#e3bd39', [0, 5.22, 0.575], [-0.12, 0, 0], { metalness: 0.5, roughness: 0.35 });
  k.sph('Police Badge Star', 0.05, '#fff3b0', [0, 5.22, 0.6]);
};
HATS['hat-sir-larpsalot'] = (k, c) => {
  const steel = { metalness: 0.55, roughness: 0.32 };
  k.dome('Knight Helm Dome', 0.6, c, [0, 4.92, 0], [1.05, 1.05, 1.05], Math.PI * 0.6);
  k.cyl('Knight Helm Brow', 0.62, 0.62, 0.1, shade(c, 0.85), [0, 4.9, 0], undefined, 24, steel);
  k.box('Knight Nasal Guard', 0.09, 0.45, 0.06, c, [0, 4.62, 0.56], undefined, steel);
  for (const s of [-1, 1]) k.rbox('Knight Cheek Plate', 0.12, 0.55, 0.62, c, [s * 0.58, 4.5, 0.02]);
  k.box('Knight Crest Ridge', 0.08, 0.14, 0.9, shade(c, 0.8), [0, 5.55, 0], undefined, steel);
  k.tube('Knight Plume', [[0, 5.6, 0.4], [0, 5.95, 0.1], [0, 6.0, -0.35], [0, 5.55, -0.65]], 0.1, '#c4281c', 16);
  for (const x of [-0.3, 0.3]) k.sph('Knight Rivet', 0.04, '#e3e7ea', [x, 5.35, 0.45]);
};
HATS['hat-larpblox-visor'] = (k, c) => {
  k.cyl('Visor Band', 0.52, 0.52, 0.14, '#7752a5', [0, 4.95, 0], undefined, 24);
  const brim = k.cyl('Visor Brim', 0.5, 0.5, 0.035, c, [0, 4.94, 0.42], [0.1, 0, 0], 20); brim.scale.set(1.05, 1, 0.8);
  k.picture('Visor Mark', 0.2, 0.2, 80, 80, (g, w, h) => larpbloxMark(g, w, h, '#ffffff', '#7752a5'), [0, 4.96, 0.535]);
};

// ───────────────────────────── HAIR ─────────────────────────────
type HairOptions = { r?: number; y?: number; scale?: Vec3; theta?: number; nape?: boolean };
/** Hair dome sits above the face (equator at y 4.86) so the forehead and eyes stay visible; a nape band covers the sides and back. */
const hairCap = (k: Kit, c: ColorLike, o: HairOptions = {}) => {
  const dome = k.dome('Hair Cap', o.r ?? 0.58, c, [0, o.y ?? 4.84, 0], o.scale ?? [1.07, 0.82, 1.09], o.theta ?? Math.PI * 0.55);
  if (o.nape !== false) {
    const nape = new THREE.Mesh(new THREE.CylinderGeometry(0.575, 0.58, 0.5, 26, 1, true, 1.05, Math.PI * 2 - 2.1), k.mat(c, { side: THREE.DoubleSide }));
    k.add(nape, 'Hair Nape', [0, 4.62, 0]);
  }
  return dome;
};
/** A row of short bangs along the hairline. They stay above the eyes (bottom edge >= y 4.72). */
const fringe = (k: Kit, c: ColorLike, count: number, width: number, length: number, _y = 4.84, z = 0.54, tilt = 0.18) => {
  const drop = Math.min(length, 0.24);
  for (let i = 0; i < count; i += 1) {
    const x = count === 1 ? 0 : -width / 2 + (i * width) / (count - 1);
    k.box('Hair Fringe', width / count + 0.05, drop, 0.08, c, [x, 4.97 - drop / 2, z], [tilt, 0, (i - count / 2) * 0.05]);
  }
};
const spike = (k: Kit, c: ColorLike, angle: number, lean: number, len: number, radius = 0.17, baseY = 4.95, ring = 0.32) =>
  k.cone('Hair Spike', radius, len, c, [Math.sin(angle) * ring, baseY + len * 0.45, Math.cos(angle) * ring], [Math.cos(angle) * lean, 0, -Math.sin(angle) * lean], 5);

HAIR['hair-miku'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 7, 0.9, 0.36);
  for (const s of [-1, 1]) {
    k.tube('Miku Twin Tail', [[s * 0.62, 4.9, -0.05], [s * 0.86, 4.1, -0.1], [s * 0.98, 3.0, -0.14], [s * 0.94, 1.7, -0.1]], 0.17, c, 20);
    k.cone('Miku Twin Tail Tip', 0.17, 0.5, c, [s * 0.94, 1.38, -0.1], [Math.PI, 0, 0], 10);
    k.sph('Miku Hair Tie', 0.14, '#2b3a4a', [s * 0.64, 4.88, -0.04]); k.sph('Miku Hair Clip', 0.07, '#e8e8f0', [s * 0.64, 4.88, 0.08]);
  }
  k.box('Miku Hair Back', 1.0, 0.7, 0.12, c, [0, 4.3, -0.55]);
};
HAIR['hair-lunar-rabbit'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 8, 0.98, 0.4);
  k.box('Reisen Hair Back', 1.28, 2.5, 0.14, c, [0, 3.35, -0.58]); k.cone('Reisen Hair Tip', 0.64, 0.5, c, [0, 1.85, -0.58], [Math.PI, 0, 0], 4).scale.z = 0.12;
  for (const s of [-1, 1]) k.box('Reisen Side Lock', 0.18, 1.25, 0.16, c, [s * 0.6, 4.05, 0.3], [0, 0, s * 0.05]);
};
HAIR['hair-shrine-maiden'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 6, 0.9, 0.34); k.box('Reimu Hair Back', 1.2, 1.1, 0.15, c, [0, 4.15, -0.57]);
  for (const s of [-1, 1]) { k.box('Reimu Sidelock', 0.22, 1.0, 0.2, c, [s * 0.62, 4.2, 0.28]); k.sph('Reimu Sidelock Tie', 0.1, '#d73544', [s * 0.62, 4.72, 0.28], [1, 0.8, 1]); }
};
HAIR['hair-buzz'] = (k, c) => { hairCap(k, c, { r: 0.54, scale: [1.05, 0.62, 1.07], y: 4.9, nape: false }); };
HAIR['hair-scene'] = (k, c) => {
  hairCap(k, c); k.box('Scene Sweep', 1.1, 0.3, 0.3, c, [0.12, 4.9, 0.45], [0.2, 0, -0.32]);
  for (const s of [-1, 1]) k.box('Scene Side Layer', 0.15, 1.0, 0.55, c, [s * 0.56, 4.2, 0.02], [0, 0, s * 0.08]);
  k.box('Scene Back Layer', 1.15, 0.9, 0.16, c, [0, 4.3, -0.56]); k.box('Scene Back Layer Low', 0.9, 0.5, 0.12, shade(c, 0.9), [0, 3.7, -0.56]);
  k.box('Scene Streak', 0.14, 0.7, 0.1, '#e84fa0', [-0.32, 4.55, 0.56], [0.1, 0, 0.1]);
};
HAIR['hair-ruru'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 7, 0.92, 0.36);
  for (const s of [-1, 1]) { k.sph('Ruru Bun', 0.27, c, [s * 0.45, 5.18, -0.12]); k.sph('Ruru Bow', 0.12, '#fbe4fb', [s * 0.45, 5.2, 0.18], [1.5, 0.7, 0.5]); k.sph('Ruru Bow Knot', 0.05, '#e59bd0', [s * 0.45, 5.2, 0.2]); k.box('Ruru Side Lock', 0.16, 0.9, 0.14, c, [s * 0.6, 4.2, 0.3]); }
  k.box('Ruru Hair Back', 1.05, 1.5, 0.14, c, [0, 3.95, -0.56]);
};
HAIR['hair-fan'] = (k, c) => {
  hairCap(k, c, { scale: [1.06, 0.95, 1.08] });
  for (let i = 0; i < 9; i += 1) spike(k, i === 4 ? '#ffffff' : c, (i / 9) * Math.PI * 2, 0.35 + (i % 3) * 0.12, 0.36 + (i % 3) * 0.08, 0.13, 5.0, 0.34);
  fringe(k, c, 5, 0.8, 0.26, 4.86, 0.53, 0.3);
};
HAIR['hair-baldi'] = (k, c) => { k.tube('Baldi Single Hair', [[0.0, 5.0, 0], [0.05, 5.28, 0], [0.02, 5.5, 0], [0.12, 5.62, 0]], 0.02, c, 10); };
HAIR['hair-shaggy'] = (k, c) => {
  hairCap(k, c, { scale: [1.1, 1.02, 1.12] });
  for (let i = 0; i < 16; i += 1) { const a = (i / 16) * Math.PI * 2; if (Math.cos(a) > 0.3 && Math.abs(Math.sin(a)) < 0.55) continue; const len = 0.4 + ((i * 7) % 5) * 0.1; k.box('Shaggy Lock', 0.24, len, 0.16, c, [Math.sin(a) * 0.6, 4.56 - len / 2 + 0.2, Math.cos(a) * 0.6], [0, a, ((i % 3) - 1) * 0.12]); }
  fringe(k, c, 6, 0.9, 0.32, 4.86, 0.55, 0.25);
};
HAIR['hair-mullet'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 6, 0.9, 0.3);
  for (const s of [-1, 1]) k.box('Mullet Side', 0.12, 0.45, 0.5, c, [s * 0.56, 4.5, 0.0]);
  k.box('Mullet Back', 0.95, 1.5, 0.2, c, [0, 3.85, -0.58], [0.08, 0, 0]); k.cone('Mullet Back Tip', 0.48, 0.4, c, [0, 3.0, -0.62], [Math.PI, 0, 0], 4).scale.z = 0.3;
};
HAIR['hair-mint-ice-cream'] = (k, c) => {
  k.sph('Mint Swirl Base', 0.6, c, [0, 5.0, 0], [1, 0.55, 1]);
  k.sph('Mint Swirl Mid', 0.47, shade(c, 1.06), [0.03, 5.32, 0], [1, 0.6, 1]);
  k.sph('Mint Swirl Top', 0.33, shade(c, 1.1), [0, 5.62, 0], [1, 0.65, 1]);
  k.cone('Mint Swirl Tip', 0.17, 0.4, shade(c, 1.12), [0.03, 5.95, 0], [0, 0, -0.35], 10);
  for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; k.sph('Chocolate Drip', 0.1, '#5a3320', [Math.sin(a) * 0.58, 4.82 - (i % 2) * 0.08, Math.cos(a) * 0.58], [0.8, 1.6, 0.8]); }
  for (let i = 0; i < 10; i += 1) k.box('Sprinkle', 0.03, 0.03, 0.09, ['#ff5d8f', '#ffd24a', '#5d9bff', '#ffffff'][i % 4]!, [Math.sin(i * 1.3) * 0.45, 5.05 + (i % 4) * 0.15, Math.cos(i * 1.3) * 0.45], [i, i * 2, 0]);
  k.sph('Mint Cherry', 0.09, '#d62f45', [0.12, 6.0, 0]);
};
HAIR['hair-goku'] = (k, c) => {
  hairCap(k, c, { scale: [1.07, 1.0, 1.09] });
  const ring: Array<[number, number, number]> = [[0, 0.5, 1.1], [0.7, 0.55, 1.2], [1.4, 0.5, 1.0], [2.1, 0.6, 1.25], [2.8, 0.5, 1.0], [3.5, 0.55, 1.15], [4.2, 0.5, 0.95], [4.9, 0.55, 1.1], [5.6, 0.5, 1.2]];
  for (const [a, lean, len] of ring) spike(k, c, a, lean, len, 0.2, 4.98, 0.3);
  for (const [x, lean] of [[-0.34, 0.12], [0, 0], [0.34, -0.12]] as Array<[number, number]>) k.cone('Goku Bang', 0.16, 0.62, c, [x, 4.82, 0.56], [Math.PI - 0.15, 0, lean], 5);
  spike(k, c, 0, 0.1, 1.5, 0.24, 5.1, 0.05);
};
HAIR['hair-brown-scene'] = (k, c) => {
  hairCap(k, c); k.box('Brown Scene Sweep', 1.15, 0.34, 0.3, c, [0.1, 4.88, 0.46], [0.25, 0, -0.38]);
  k.box('Brown Scene Sweep 2', 0.9, 0.26, 0.26, shade(c, 1.12), [0.18, 4.74, 0.5], [0.2, 0, -0.42]);
  for (const s of [-1, 1]) k.box('Brown Scene Long Side', 0.16, 1.5, 0.5, c, [s * 0.57, 3.95, 0.02], [0, 0, s * 0.06]);
  k.box('Brown Scene Back', 1.18, 1.3, 0.16, c, [0, 4.0, -0.57]);
  for (let i = 0; i < 4; i += 1) k.box('Brown Scene Layer Tip', 0.2, 0.34, 0.12, c, [-0.45 + i * 0.3, 3.25, -0.57]);
};
HAIR['hair-black-manga-hero'] = (k, c) => {
  hairCap(k, c, { scale: [1.07, 1.0, 1.09] });
  for (let i = 0; i < 9; i += 1) { const a = (i / 9) * Math.PI * 2; spike(k, c, a, 0.7, 0.65 + (i % 3) * 0.14, 0.17, 4.98, 0.34); }
  for (const s of [-1, 1]) { k.cone('Manga Hero Long Bang', 0.12, 0.85, c, [s * 0.3, 4.55, 0.58], [Math.PI, 0, s * 0.06], 5); k.cone('Manga Hero Side Bang', 0.1, 0.55, c, [s * 0.56, 4.7, 0.36], [Math.PI, 0, 0], 5); }
  k.cone('Manga Hero Ahoge', 0.1, 0.5, c, [0, 5.35, 0.12], [0.2, 0, 0], 5);
};
HAIR['hair-americas-sweetheart'] = (k, c) => {
  hairCap(k, c); k.box('Sweetheart Side Part', 0.5, 0.12, 0.45, shade(c, 1.15), [-0.22, 4.98, 0.4], [0.3, 0, 0.35]);
  fringe(k, c, 6, 0.95, 0.3, 4.86, 0.53, 0.28);
  k.box('Sweetheart Back', 1.3, 1.5, 0.2, c, [0, 3.95, -0.57]);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i += 1) k.sph('Sweetheart Curl', 0.2, c, [s * (0.62 + (i % 2) * 0.1), 4.4 - i * 0.34, -0.02 - (i % 2) * 0.06]);
  for (let i = 0; i < 4; i += 1) k.sph('Sweetheart Back Curl', 0.22, c, [-0.45 + i * 0.3, 3.15, -0.6]);
};
HAIR['hair-father-time'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 5, 0.8, 0.22, 4.86, 0.53, 0.25);
  for (const s of [-1, 1]) { k.box('Father Time Side Hair', 0.16, 1.1, 0.5, c, [s * 0.57, 4.0, 0.0]); k.box('Father Time Eyebrow', 0.28, 0.07, 0.07, c, [s * 0.2, 4.72, 0.54]); k.box('Father Time Mustache', 0.3, 0.1, 0.09, c, [s * 0.14, 4.3, 0.55], [0, 0, -s * 0.2]); }
  k.box('Father Time Back Hair', 1.2, 1.7, 0.18, c, [0, 3.85, -0.57]);
  k.cone('Father Time Beard', 0.52, 1.5, c, [0, 3.45, 0.42], [Math.PI, 0, 0], 12).scale.z = 0.55;
  k.sph('Father Time Beard Top', 0.42, c, [0, 4.1, 0.38], [1, 0.4, 0.55]);
};
HAIR['hair-ice-prince-horns'] = (k, c) => {
  const ice = { transparent: true, opacity: 0.88, emissive: '#5ab9f0', emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.1 };
  k.torus('Ice Prince Circlet', 0.54, 0.035, '#dfe9f2', [0, 4.95, 0], [Math.PI / 2, 0, 0], Math.PI * 2, { metalness: 0.6, roughness: 0.25 });
  k.sph('Ice Prince Circlet Gem', 0.07, '#7be4ff', [0, 4.97, 0.54], undefined, { emissive: '#35c9ff', emissiveIntensity: 1 });
  for (const s of [-1, 1]) {
    const segs: Array<[Vec3, Vec3, number, number]> = [[[s * 0.3, 5.12, 0], [0, 0, -s * 0.3], 0.14, 0.4], [[s * 0.45, 5.45, 0], [0, 0, -s * 0.5], 0.11, 0.42], [[s * 0.6, 5.8, 0], [0, 0, -s * 0.35], 0.085, 0.44], [[s * 0.66, 6.18, 0], [0, 0, -s * 0.1], 0.06, 0.4]];
    for (const [p, r, rad, h] of segs) k.cone('Ice Horn Segment', rad, h, c, p, r, 6, ice);
    k.cone('Ice Horn Shard', 0.05, 0.26, shade(c, 1.1), [s * 0.4, 5.3, 0.1], [0.4, 0, -s * 0.9], 5, ice);
  }
};

// ──────────────────── FRONT (torso) / BACK / WAIST / SHOULDER ────────────────────
const GOLD = { metalness: 0.6, roughness: 0.28 } as const;
const STEEL = { metalness: 0.55, roughness: 0.3 } as const;
/** Ellipse around the hips/torso: waist items follow the torso's 2 x 1 cross-section. */
const ring = (angle: number, rx: number, rz: number): Vec3 => [Math.cos(angle) * rx, 0, Math.sin(angle) * rz];

BODY['front-lapel-rose'] = (k) => {
  k.tube('Rose Stem', [[0.62, 3.2, 0.53], [0.6, 3.45, 0.54], [0.57, 3.62, 0.55]], 0.025, '#2e7d32', 8);
  k.sph('Rose Bloom', 0.13, '#c4122f', [0.57, 3.7, 0.57], [1, 1, 0.8]);
  for (let i = 0; i < 4; i += 1) { const a = (i / 4) * Math.PI * 2; k.sph('Rose Petal', 0.085, '#e0314b', [0.57 + Math.cos(a) * 0.1, 3.7 + Math.sin(a) * 0.1, 0.58], [1, 1, 0.6]); }
  k.sph('Rose Heart', 0.05, '#8d0b20', [0.57, 3.7, 0.62]);
  k.sph('Rose Leaf', 0.07, '#2e7d32', [0.7, 3.46, 0.55], [1.6, 0.5, 0.4]).rotation.z = 0.5;
};
BODY['front-larpblox-pin'] = (k) => {
  k.cyl('Pin Base', 0.14, 0.14, 0.03, '#2a2336', [0.6, 3.55, 0.52], [Math.PI / 2, 0, 0], 20);
  k.picture('Pin Mark', 0.22, 0.22, 80, 80, (g, w, h) => larpbloxMark(g, w, h), [0.6, 3.55, 0.54]);
};
BODY['front-golden-pocket-watch'] = (k) => {
  k.tube('Watch Chain', [[0.18, 3.62, 0.52], [0.34, 3.35, 0.56], [0.62, 3.1, 0.56], [0.7, 2.95, 0.56]], 0.018, '#e3bd39', 14, GOLD);
  k.cyl('Watch Case', 0.2, 0.2, 0.07, '#e3bd39', [0.7, 2.78, 0.58], [Math.PI / 2, 0, 0], 24, GOLD);
  k.torus('Watch Rim', 0.2, 0.03, '#f4d35e', [0.7, 2.78, 0.62], undefined, Math.PI * 2, GOLD);
  k.picture('Watch Face', 0.32, 0.32, 96, 96, (g, w, h) => {
    g.fillStyle = '#fbf7e8'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 3;
    for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(w / 2 + Math.sin(a) * w * 0.38, h / 2 - Math.cos(a) * w * 0.38); g.lineTo(w / 2 + Math.sin(a) * w * 0.45, h / 2 - Math.cos(a) * w * 0.45); g.stroke(); }
    g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2, h * 0.2); g.stroke(); g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w * 0.68, h * 0.58); g.stroke();
  }, [0.7, 2.78, 0.625]);
  k.sph('Watch Crown', 0.05, '#f4d35e', [0.7, 3.0, 0.58]);
};
BODY['front-rich-bill'] = (k) => {
  const bill = k.rbox('Larpbux Bill', 1.5, 0.74, 0.03, '#d4a62a', [0, 3.0, 0.53], [0, 0, 0.06], 0.02);
  bill.material = k.mat('#d4a62a', GOLD);
  k.picture('Larpbux Bill Print', 1.42, 0.68, 256, 124, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#f6dc7a'); grad.addColorStop(0.5, '#e3b93a'); grad.addColorStop(1, '#b98a1e'); g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7a5a10'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#7a5a10'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 54px Arial'; g.fillText('L$ 1000', w / 2, h * 0.45); g.font = 'bold 16px Arial'; g.fillText('LARPBUX  *  IHAVEMONEYANDWANTTOFLEX', w / 2, h * 0.82);
    g.beginPath(); g.arc(w * 0.12, h / 2, 20, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(w * 0.88, h / 2, 20, 0, Math.PI * 2); g.stroke();
  }, [0, 3.0, 0.55], [0, 0, 0.06]);
};
BODY['front-hologram-screens'] = (k) => {
  const screen = (x: number, y: number, z: number, ry: number, variant: number) =>
    k.picture('Hologram Screen', 0.95, 0.6, 192, 120, (g, w, h) => {
      g.fillStyle = 'rgba(40,200,255,0.18)'; g.fillRect(0, 0, w, h); g.strokeStyle = '#6fe6ff'; g.lineWidth = 3; g.strokeRect(3, 3, w - 6, h - 6); g.fillStyle = '#9ef1ff';
      for (let i = 0; i < 6; i += 1) g.fillRect(12, 14 + i * 16, 40 + ((i * 37 + variant * 23) % 90), 5);
      g.strokeStyle = '#6fe6ff'; g.beginPath(); for (let x2 = 0; x2 < 80; x2 += 8) g.lineTo(w - 90 + x2, h - 20 - ((x2 * 7 + variant * 11) % 40)); g.stroke();
      g.fillStyle = 'rgba(111,230,255,0.12)'; for (let y2 = 0; y2 < h; y2 += 6) g.fillRect(0, y2, w, 2);
    }, [x, y, z], [0, ry, 0]);
  screen(-0.95, 3.55, 0.95, 0.55, 1); screen(0, 3.95, 1.15, 0, 2); screen(0.95, 3.4, 0.95, -0.55, 3);
  k.sph('Hologram Emitter', 0.06, '#6fe6ff', [0, 3.5, 0.56], undefined, { emissive: '#35c9ff', emissiveIntensity: 1 });
};
BODY['front-pocket'] = (k) => {
  k.rbox('Chest Pocket', 0.52, 0.58, 0.03, '#3c5a8a', [0.52, 3.35, 0.52], undefined, 0.02);
  k.box('Pocket Flap Stitch', 0.52, 0.04, 0.035, '#7f98c2', [0.52, 3.6, 0.535]);
  k.cyl('Pocket Pen', 0.025, 0.025, 0.36, '#c4281c', [0.6, 3.62, 0.54]);
  k.cyl('Pocket Pen Clip', 0.012, 0.012, 0.16, '#d9d9d9', [0.64, 3.6, 0.56]);
};
BODY['front-japanese-school-bag'] = (k) => {
  k.rbox('Randoseru Body', 0.98, 1.1, 0.42, '#1b1b22', [0, 3.0, 0.76], undefined, 0.08);
  k.rbox('Randoseru Flap', 0.98, 0.7, 0.07, '#26262f', [0, 3.2, 0.99], undefined, 0.04);
  k.box('Randoseru Buckle', 0.16, 0.2, 0.04, '#e3bd39', [0, 3.0, 1.04], undefined, GOLD);
  for (const s of [-1, 1]) { k.box('Randoseru Strap', 0.16, 0.08, 0.85, '#1b1b22', [s * 0.62, 4.05, 0.38]); k.box('Randoseru Strap Down', 0.14, 1.1, 0.05, '#1b1b22', [s * 0.62, 3.5, 0.53]); }
  k.sph('Randoseru Charm', 0.07, '#d73544', [0.4, 2.55, 1.0]);
};
BODY['front-sword-prop'] = (k) => {
  k.box('Sword Prop Blade', 0.22, 0.05, 1.9, '#d9dfe3', [0, 3.15, -0.3], undefined, STEEL);
  k.cone('Sword Prop Tip', 0.11, 0.3, '#d9dfe3', [0, 3.15, -1.4], [-Math.PI / 2, 0, 0], 4, STEEL);
  k.box('Sword Prop Fuller', 0.05, 0.06, 1.5, '#9aa3a9', [0, 3.15, -0.3]);
  k.box('Sword Prop Guard', 0.9, 0.12, 0.12, '#e3bd39', [0, 3.15, 0.66], undefined, GOLD);
  k.cyl('Sword Prop Grip', 0.065, 0.065, 0.5, '#3a2a1e', [0, 3.15, 0.98], [Math.PI / 2, 0, 0]);
  k.sph('Sword Prop Pommel', 0.1, '#e3bd39', [0, 3.15, 1.26], undefined, GOLD);
  k.sph('Sword Prop Wound', 0.12, '#7a0f18', [0, 3.15, 0.52], [1.2, 1.2, 0.3]);
};

BODY['back-guitar'] = (k, c) => {
  const g = new THREE.Group(); g.name = 'Catalog Guitar'; g.position.set(0, 3.0, -0.78); g.rotation.z = -0.55; k.root.add(g);
  const sub = makeKit(g);
  sub.sph('Guitar Lower Bout', 0.52, c, [0, -0.2, 0], [1, 1.05, 0.26]); sub.sph('Guitar Upper Bout', 0.38, c, [0, 0.45, 0], [1, 0.95, 0.26]);
  sub.cyl('Guitar Soundhole', 0.17, 0.17, 0.05, '#1a120c', [0, 0.05, 0.14], [Math.PI / 2, 0, 0], 20);
  sub.box('Guitar Bridge', 0.4, 0.07, 0.05, '#3a2a1e', [0, -0.45, 0.14]);
  sub.box('Guitar Neck', 0.16, 1.4, 0.1, '#5a3a22', [0, 1.45, 0]); sub.box('Guitar Fretboard', 0.14, 1.2, 0.03, '#1a120c', [0, 1.4, 0.07]);
  sub.box('Guitar Headstock', 0.22, 0.34, 0.08, '#3a2a1e', [0, 2.3, 0]);
  for (let i = 0; i < 6; i += 1) sub.cyl('Guitar Tuner', 0.025, 0.025, 0.1, '#d9d9d9', [i < 3 ? -0.13 : 0.13, 2.22 + (i % 3) * 0.1, 0.0], [0, 0, Math.PI / 2], 8);
  sub.box('Guitar String Set', 0.08, 2.3, 0.02, '#e8e4d8', [0, 0.85, 0.16]);
};
BODY['back-swordpack'] = (k) => {
  k.cyl('Swordpack Quiver', 0.32, 0.26, 1.2, '#4a3426', [0, 3.2, -0.78], [0.12, 0, 0]);
  k.torus('Swordpack Strap Ring', 0.3, 0.035, '#2a1d14', [0, 3.6, -0.76], [Math.PI / 2 + 0.12, 0, 0]);
  for (const [i, a] of [-0.5, -0.17, 0.17, 0.5].entries()) {
    const g = new THREE.Group(); g.position.set(a * 0.45, 3.65, -0.8); g.rotation.z = -a * 0.55; g.rotation.x = 0.12; k.root.add(g); const s = makeKit(g);
    s.box('Quiver Blade', 0.1, 1.05, 0.035, i % 2 ? '#c9d2d8' : '#e1e7ea', [0, 0.7, 0], undefined, STEEL); s.cone('Quiver Blade Tip', 0.05, 0.18, '#e1e7ea', [0, 1.3, 0], undefined, 4, STEEL);
    s.box('Quiver Guard', 0.34, 0.07, 0.08, i % 2 ? '#e3bd39' : '#b32727', [0, 0.14, 0], undefined, GOLD); s.cyl('Quiver Grip', 0.04, 0.04, 0.28, '#3a2a1e', [0, 0.0, 0]);
  }
};
BODY['back-adventure-backpack'] = (k, c) => {
  k.rbox('Adventure Pack Body', 1.3, 1.65, 0.55, c, [0, 3.0, -0.8], undefined, 0.1);
  k.rbox('Adventure Pack Flap', 1.3, 0.55, 0.62, shade(c, 0.85), [0, 3.65, -0.8], undefined, 0.08);
  k.cyl('Adventure Bedroll', 0.27, 0.27, 1.5, '#c9a45c', [0, 4.1, -0.85], [0, 0, Math.PI / 2], 16);
  k.torus('Bedroll Strap', 0.28, 0.025, '#4a3426', [-0.35, 4.1, -0.85], [0, Math.PI / 2, 0]); k.torus('Bedroll Strap', 0.28, 0.025, '#4a3426', [0.35, 4.1, -0.85], [0, Math.PI / 2, 0]);
  for (const s of [-1, 1]) { k.rbox('Adventure Side Pocket', 0.3, 0.65, 0.34, shade(c, 0.9), [s * 0.74, 2.65, -0.78], undefined, 0.05); k.box('Adventure Shoulder Strap', 0.16, 0.08, 0.85, shade(c, 0.6), [s * 0.5, 3.95, -0.2]); }
  k.cyl('Adventure Mug', 0.1, 0.1, 0.18, '#aeb7bd', [0.5, 2.35, -1.12], undefined, 12, STEEL); k.sph('Adventure Buckle', 0.06, '#e3bd39', [0, 3.5, -1.12]);
};
BODY['back-windup-key'] = (k) => {
  k.cyl('Windup Shaft', 0.07, 0.07, 0.5, '#c9a24a', [0, 3.1, -0.72], [Math.PI / 2, 0, 0], 12, GOLD);
  k.cyl('Windup Collar', 0.14, 0.14, 0.08, '#c9a24a', [0, 3.1, -0.52], [Math.PI / 2, 0, 0], 16, GOLD);
  for (const s of [-1, 1]) { k.sph('Windup Paddle', 0.42, '#d9b45a', [s * 0.48, 3.1, -1.0], [1, 1.15, 0.12], GOLD); k.torus('Windup Paddle Hole', 0.2, 0.04, '#9a7a28', [s * 0.48, 3.1, -1.0], undefined, Math.PI * 2, GOLD); }
  k.sph('Windup Hub', 0.14, '#c9a24a', [0, 3.1, -1.0], undefined, GOLD);
};

const skirt = (k: Kit, name: string, top: number, bottom: number, height: number, y: number, c: ColorLike, zScale = 0.66) => {
  const mesh = k.cyl(name, top, bottom, height, c, [0, y, 0], undefined, 32);
  mesh.scale.z = zScale; return mesh;
};
BODY['waist-shrine-skirt'] = (k, c) => {
  skirt(k, 'Shrine Skirt', 1.06, 1.42, 0.95, 1.55, c, 0.7);
  skirt(k, 'Shrine Skirt Trim', 1.43, 1.43, 0.08, 1.12, '#ffffff', 0.7); skirt(k, 'Shrine Skirt Waistband', 1.06, 1.06, 0.12, 2.0, '#ffffff', 0.54);
};
BODY['waist-belt'] = (k, c) => {
  skirt(k, 'Belt', 1.04, 1.04, 0.2, 2.1, c, 0.54);
  k.box('Belt Buckle', 0.3, 0.22, 0.05, '#e3bd39', [0, 2.1, 0.55], undefined, GOLD); k.box('Belt Buckle Hole', 0.14, 0.1, 0.06, '#3a2a1e', [0, 2.1, 0.56]);
};
BODY['waist-studded-belts'] = (k) => {
  const belt = (y: number, tilt: number) => { const g = new THREE.Group(); g.position.set(0, y, 0); g.rotation.z = tilt; k.root.add(g); const s = makeKit(g); const m = s.cyl('Studded Belt', 1.04, 1.04, 0.2, '#1c1c20', [0, 0, 0], undefined, 32); m.scale.z = 0.54;
    for (let i = 0; i < 22; i += 1) { const [x, , z] = ring((i / 22) * Math.PI * 2, 1.06, 0.56); s.cone('Belt Stud', 0.035, 0.07, '#cfd5da', [x, 0, z], [Math.PI / 2 * Math.sign(z || 1), 0, -Math.PI / 2 * Math.sign(x) * (Math.abs(x) > Math.abs(z) * 1.6 ? 1 : 0)], 6, STEEL); } s.box('Belt Buckle', 0.26, 0.2, 0.05, '#cfd5da', [0, 0, 0.56], undefined, STEEL); };
  belt(2.12, 0); belt(1.85, -0.12);
};
BODY['waist-princess-skirt'] = (k, c) => {
  skirt(k, 'Princess Skirt', 1.06, 2.05, 1.35, 1.4, c, 0.85);
  skirt(k, 'Princess Skirt Frill', 2.07, 2.07, 0.1, 0.78, shade(c, 1.2), 0.85);
  skirt(k, 'Princess Skirt Sash', 1.06, 1.06, 0.18, 2.02, shade(c, 0.8), 0.54);
  k.sph('Princess Bow', 0.18, shade(c, 0.8), [0, 2.05, 0.6], [1.7, 0.8, 0.5]); k.sph('Princess Bow Knot', 0.07, shade(c, 0.6), [0, 2.05, 0.62]);
};
BODY['waist-bunny-tail'] = (k) => { k.sph('Bunny Tail', 0.3, '#ffffff', [0, 1.95, -0.72]); for (let i = 0; i < 6; i += 1) k.sph('Bunny Tail Fluff', 0.14, '#fdfdfd', [Math.sin(i * 1.05) * 0.2, 1.95 + Math.cos(i * 2.1) * 0.18, -0.75 - Math.cos(i * 1.05) * 0.1]); };
BODY['waist-cat-tail'] = (k) => {
  k.tube('Cat Tail', [[0, 1.95, -0.5], [0, 1.65, -1.05], [0.05, 2.1, -1.45], [0.2, 2.8, -1.4], [0.15, 3.2, -1.15]], 0.1, '#1f1f24', 22);
  k.sph('Cat Tail Tip', 0.11, '#f3f3f3', [0.15, 3.22, -1.14]);
};
BODY['waist-duck-float'] = (k) => {
  const tube = k.torus('Duck Float Ring', 1.12, 0.34, '#f6d43a', [0, 1.85, 0], [Math.PI / 2, 0, 0]); tube.scale.set(1, 0.58, 1);
  k.sph('Duck Float Head', 0.4, '#f6d43a', [0, 2.35, 0.98]); k.box('Duck Float Beak', 0.34, 0.12, 0.3, '#ff8a1f', [0, 2.28, 1.35], [0.15, 0, 0]);
  for (const s of [-1, 1]) k.sph('Duck Float Eye', 0.05, '#111111', [s * 0.16, 2.45, 1.3]);
  k.cone('Duck Float Tail', 0.22, 0.45, '#f6d43a', [0, 2.1, -0.95], [-1.1, 0, 0], 8);
};
BODY['waist-devil-tail'] = (k) => {
  k.tube('Devil Tail', [[0, 1.95, -0.5], [0, 1.45, -1.0], [0.2, 1.7, -1.45], [0.1, 2.3, -1.5]], 0.055, '#b3202b', 20);
  k.cone('Devil Tail Tip', 0.14, 0.3, '#b3202b', [0.1, 2.5, -1.5], [0, 0, 0], 4);
  for (const s of [-1, 1]) k.cone('Devil Tail Barb', 0.07, 0.18, '#b3202b', [0.1 + s * 0.1, 2.38, -1.5], [0, 0, -s * 0.9], 4);
};
BODY['waist-lunar-skirt'] = (k, c) => {
  skirt(k, 'Lunar Skirt', 1.06, 1.38, 0.9, 1.57, c, 0.68);
  for (let i = 0; i < 16; i += 1) { const [x, , z] = ring((i / 16) * Math.PI * 2, 1.2, 0.84); k.box('Lunar Pleat', 0.04, 0.88, 0.04, shade(c, 0.7), [x, 1.57, z]); }
  skirt(k, 'Lunar Skirt Trim', 1.39, 1.39, 0.08, 1.15, '#f2e9ff', 0.68); skirt(k, 'Lunar Skirt Band', 1.06, 1.06, 0.14, 2.0, '#f2e9ff', 0.54);
  k.sph('Lunar Moon Badge', 0.09, '#ffe27a', [0, 1.8, 0.66], [1, 1, 0.3]);
};
BODY['waist-patty-wagon'] = (k) => {
  const layer = (name: string, R: number, t: number, y: number, color: ColorLike, sy = 1) => { const m = k.torus(name, R, t, color, [0, y, 0], [Math.PI / 2, 0, 0]); m.scale.set(1, 0.62, sy); return m; };
  layer('Patty Wagon Bottom Bun', 1.18, 0.3, 1.5, '#d8a05a', 0.9); layer('Patty Wagon Patty', 1.2, 0.22, 1.82, '#5a3320', 0.9);
  layer('Patty Wagon Lettuce', 1.28, 0.1, 2.0, '#58b04a', 0.4); layer('Patty Wagon Cheese', 1.2, 0.08, 2.1, '#f2b134', 0.5);
  layer('Patty Wagon Top Bun', 1.16, 0.34, 2.36, '#e0a85e', 0.9);
  for (let i = 0; i < 14; i += 1) { const a = (i / 14) * Math.PI * 2; k.sph('Patty Wagon Sesame', 0.045, '#fff2cf', [Math.cos(a) * 1.26, 2.6, Math.sin(a) * 0.72], [1.4, 0.7, 1]); }
  for (const [x, z] of [[-1.15, 0.55], [1.15, 0.55], [-1.15, -0.55], [1.15, -0.55]] as Array<[number, number]>) { k.cyl('Patty Wagon Wheel', 0.3, 0.3, 0.22, '#1b1b1f', [x, 1.2, z], [0, 0, Math.PI / 2], 14); k.cyl('Patty Wagon Hub', 0.12, 0.12, 0.25, '#cfd5da', [x, 1.2, z], [0, 0, Math.PI / 2], 10); }
  for (const s of [-1, 1]) k.sph('Patty Wagon Headlight', 0.1, '#fff3b0', [s * 0.6, 1.62, 1.0], undefined, { emissive: '#ffe27a', emissiveIntensity: 0.8 });
};
BODY['waist-gold-bar-chain'] = (k) => {
  const pts: Vec3[] = [[0, 2.08, 0.56], [-0.6, 2.0, 0.5], [-1.1, 1.95, 0.25], [-1.35, 1.8, 0.0], [-1.42, 1.55, -0.05]];
  k.tube('Gold Chain', pts, 0.03, '#e3bd39', 24, GOLD);
  for (let i = 0; i < 12; i += 1) { const t = i / 11; const idx = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1))); const a = pts[idx]!; const b = pts[idx + 1]!; const f = t * (pts.length - 1) - idx; k.torus('Gold Chain Link', 0.045, 0.014, '#f4d35e', [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], [i * 0.9, i * 0.5, 0], Math.PI * 2, GOLD); }
  k.rbox('Gold Bar', 0.62, 0.34, 0.42, '#e3bd39', [-1.45, 1.3, -0.05], [0, 0.3, 0.15], 0.05).material = k.mat('#e3bd39', GOLD);
  k.picture('Gold Bar Stamp', 0.4, 0.2, 96, 48, (g, w, h) => { g.fillStyle = '#8a6a14'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('L$ 999', w / 2, h / 2); }, [-1.45, 1.3, 0.17], [0, 0.3, 0.15]);
};
BODY['shoulder-sir-meowsalot'] = (k) => {
  const g = new THREE.Group(); g.name = 'Catalog Sir Meowsalot'; g.position.set(1.18, 4.02, 0.02); k.root.add(g); const s = makeKit(g); const black = '#17171b';
  s.sph('Meowsalot Body', 0.3, black, [0, 0.3, 0], [1, 1.1, 0.9]); s.sph('Meowsalot Head', 0.26, black, [0, 0.78, 0.1]);
  for (const side of [-1, 1]) { s.cone('Meowsalot Ear', 0.09, 0.2, black, [side * 0.15, 1.04, 0.1], [0, 0, -side * 0.2], 4); s.sph('Meowsalot Eye', 0.045, '#f1d23a', [side * 0.1, 0.83, 0.34], [1, 1.2, 0.5]); s.sph('Meowsalot Paw', 0.07, black, [side * 0.1, 0.06, 0.24], [1, 0.7, 1.3]); s.box('Meowsalot Whisker', 0.22, 0.01, 0.01, '#e8e8e8', [side * 0.2, 0.72, 0.34]); }
  s.sph('Meowsalot Nose', 0.03, '#e891a8', [0, 0.74, 0.36]); s.box('Meowsalot Tie Knot', 0.09, 0.07, 0.05, '#f1d23a', [0, 0.5, 0.26]);
  s.cone('Meowsalot Tie', 0.07, 0.3, '#f1d23a', [0, 0.3, 0.26], [Math.PI, 0, 0], 4);
  s.tube('Meowsalot Tail', [[0, 0.1, -0.2], [0, 0.0, -0.45], [0.05, 0.35, -0.6], [0.0, 0.6, -0.55]], 0.045, black, 14);
};

// ───────────────────────────── DISPATCH ─────────────────────────────
export interface AccessoryLists { hats: string[]; hair: string[]; front: string[]; back: string[]; waist: string[]; shoulder: string[] }

/** Builds every accessory we have a model for and returns the ids that were handled (so legacy code can skip them). */
export function buildCatalogAccessories(ctx: AccessoryContext, lists: AccessoryLists): Set<string> {
  const handled = new Set<string>();
  const run = (ids: string[], table: Record<string, Builder>) => {
    for (const id of ids) {
      const builder = table[id];
      if (!builder) continue;
      const root = new THREE.Group();
      root.name = `Catalog Accessory ${id}`;
      try {
        builder(makeKit(root), ctx.color(id, ACCESSORY_DEFAULT_COLORS[id] ?? '#8a8f98'), ctx, id);
        ctx.group.add(root);
        handled.add(id);
      } catch (error) {
        console.warn(`[catalog] could not build ${id}`, error);
        root.traverse((child) => { if (child instanceof THREE.Mesh) { child.geometry?.dispose?.(); } });
      }
    }
  };
  run(lists.hats, HATS); run(lists.hair, HAIR);
  run(lists.front, BODY); run(lists.back, BODY); run(lists.waist, BODY); run(lists.shoulder, BODY);
  return handled;
}

export const hasCatalogModel = (id: string): boolean => !!(HATS[id] ?? HAIR[id] ?? BODY[id]);

// ───────────────────────────── FACES (emoticons) ─────────────────────────────
/**
 * Faces are drawn like the emoticons they are named after: bold, readable strokes on a transparent
 * canvas laid over the head. Coordinates are in a 192 x 128 space (eyes ~y 46, mouth ~y 86).
 */
export function makeEmoticonFaceTexture(itemId: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 256;
  const g = canvas.getContext('2d');
  if (g) {
    g.scale(2, 2); g.clearRect(0, 0, 192, 128);
    const INK = '#0a0a0c'; g.strokeStyle = INK; g.fillStyle = INK; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
    const L = 60, R = 132, EY = 48; // eye centres
    const dot = (x: number, y: number, r = 8) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    const oval = (x: number, y: number, rx: number, ry: number, fill = true, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); if (fill) g.fill(); else g.stroke(); };
    const line = (x1: number, y1: number, x2: number, y2: number, w = 7) => { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.lineWidth = 7; };
    const curve = (x1: number, y1: number, cx: number, cy: number, x2: number, y2: number, w = 7) => { g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke(); g.lineWidth = 7; };
    const smile = (y = 84, depth = 26, half = 32, w = 7) => curve(96 - half, y, 96, y + depth * 2, 96 + half, y, w);
    const frown = (y = 104, depth = 22, half = 28) => curve(96 - half, y, 96, y - depth * 2, 96 + half, y);
    const dots = () => { dot(L, EY); dot(R, EY); };
    // "D" mouth drawn as an outline, flat on top and round at the bottom, like the typed :D
    const outlineD = (cx: number, top: number, w: number, h: number) => { g.lineWidth = 8; g.beginPath(); g.moveTo(cx - w / 2, top); g.lineTo(cx + w / 2, top); g.lineTo(cx + w / 2, top + h * 0.45); g.quadraticCurveTo(cx + w / 2, top + h, cx, top + h); g.quadraticCurveTo(cx - w / 2, top + h, cx - w / 2, top + h * 0.45); g.closePath(); g.stroke(); g.lineWidth = 7; };
    const brows = (angry: boolean) => { if (angry) { line(36, 22, 76, 38, 9); line(156, 22, 116, 38, 9); } };
    const blush = () => { g.fillStyle = 'rgba(255,120,150,0.55)'; for (const x of [32, 160]) oval(x, 72, 11, 6); g.fillStyle = INK; };
    switch (itemId) {
      case 'face-o': dots(); g.lineWidth = 8; oval(96, 96, 9, 12, false); g.lineWidth = 7; break;
      case 'face-big-smile': dots(); outlineD(96, 74, 52, 40); break; // :D
      case 'face-sad': dots(); frown(100, 18, 24); break;
      case 'face-angry': dot(L, EY + 4, 7); dot(R, EY + 4, 7); brows(true); frown(100, 14, 26); break;
      case 'face-devilish': dot(L, EY + 4, 7); dot(R, EY + 4, 7); brows(true); smile(80, 16, 32); break;
      case 'face-happy-eyes': // ^_^
        for (const x of [L, R]) { g.lineWidth = 7; g.beginPath(); g.moveTo(x - 14, EY + 12); g.lineTo(x, EY - 8); g.lineTo(x + 14, EY + 12); g.stroke(); }
        line(70, 92, 122, 92, 9); break;
      case 'face-fumo': {
        // ᗜˬᗜ : two shield-shaped eyes (flat top, round bottom) and a tiny v mouth.
        const eye = (x: number) => { g.lineWidth = 7; g.beginPath(); g.moveTo(x - 18, EY - 14); g.lineTo(x + 18, EY - 14); g.lineTo(x + 18, EY + 4); g.quadraticCurveTo(x + 18, EY + 22, x, EY + 22); g.quadraticCurveTo(x - 18, EY + 22, x - 18, EY + 4); g.closePath(); g.stroke(); };
        eye(L - 4); eye(R + 4); g.lineWidth = 6; g.beginPath(); g.moveTo(88, 84); g.lineTo(96, 93); g.lineTo(104, 84); g.stroke(); break;
      }
      case 'face-unsure': dots(); line(66, 96, 126, 84, 7); break;
      case 'face-cat-sad': // :c with the opening facing down: an arch
        dots(); g.lineWidth = 7; g.beginPath(); g.arc(96, 104, 18, Math.PI, 0, false); g.stroke(); break;
      case 'face-smile': dots(); smile(84, 22, 30); break;
      case 'face-frown': dots(); frown(104, 20, 26); break;
      case 'face-xd': // X above D
        line(78, 12, 114, 50, 9); line(114, 12, 78, 50, 9); outlineD(96, 74, 54, 40); break;
      case 'face-epic': {
        for (const x of [L, R]) { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x, EY, 20, 16, 0, Math.PI, 0, false); g.lineTo(x + 20, EY + 14); g.lineTo(x - 20, EY + 14); g.closePath(); g.fill(); g.lineWidth = 4; g.stroke(); g.fillStyle = INK; dot(x + 8, EY - 4, 7); }
        g.fillStyle = '#8c1a42'; g.beginPath(); g.moveTo(44, 80); g.lineTo(148, 80); g.quadraticCurveTo(146, 124, 96, 124); g.quadraticCurveTo(48, 124, 44, 80); g.closePath(); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        g.fillStyle = '#ffb6d9'; g.beginPath(); g.ellipse(100, 120, 24, 14, 0, Math.PI, 0, true); g.fill(); g.fillStyle = INK; break;
      }
      case 'face-squint': g.lineWidth = 9; g.beginPath(); g.moveTo(38, EY - 14); g.lineTo(74, EY); g.lineTo(38, EY + 14); g.stroke(); g.beginPath(); g.moveTo(154, EY - 14); g.lineTo(118, EY); g.lineTo(154, EY + 14); g.stroke(); g.lineWidth = 7; dot(96, 88, 7); break;
      case 'face-0o': g.lineWidth = 6; oval(L - 4, EY - 4, 13, 20, false, -0.15); oval(R + 2, EY + 2, 9, 11, false, -0.2); g.lineWidth = 7; oval(98, 98, 8, 11); break;
      case 'face-colon3': dots(); g.lineWidth = 7; g.beginPath(); g.arc(80, 88, 16, 0.1 * Math.PI, 0.95 * Math.PI, false); g.stroke(); g.beginPath(); g.arc(112, 88, 16, 0.05 * Math.PI, 0.9 * Math.PI, false); g.stroke(); break;
      case 'face-money': {
        g.fillStyle = '#2a9d4b'; g.font = 'bold 58px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', L, EY + 2); g.fillText('$', R, EY + 2);
        g.fillStyle = INK; dot(96, 92, 6); break;
      }
      case 'face-friendly-pirate': {
        g.beginPath(); g.ellipse(L + 2, EY + 4, 24, 20, 0, 0, Math.PI * 2); g.fill(); line(L - 22, EY - 8, 100, 12, 9); // eyepatch + strap
        oval(R + 4, EY, 7, 11); for (const dy of [-8, 0, 8]) line(124, 70 + dy, 142, 66 + dy, 4); line(130, 62, 134, 92, 4); // stitches
        curve(78, 96, 96, 108, 114, 94, 6); break;
      }
      case 'face-nethack': { g.fillStyle = INK; g.font = 'bold 56px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('-@-@-', 96, EY + 2); line(70, 96, 122, 96, 9); break; }
      case 'face-hut-hut-hike': // //  <   with a dot and a bar
        line(30, 64, 44, 24, 6); line(52, 64, 66, 24, 6); line(150, 26, 118, 44, 7); line(118, 44, 150, 62, 7); dot(96, 80, 9); line(52, 104, 140, 104, 9); break;
      case 'face-april-fools': oval(64, 44, 26, 30); oval(136, 46, 11, 17); g.lineWidth = 16; g.beginPath(); g.moveTo(28, 82); g.quadraticCurveTo(46, 124, 96, 122); g.quadraticCurveTo(150, 120, 166, 80); g.stroke(); g.lineWidth = 7; break;
      case 'face-silence': oval(L, EY, 9, 15); oval(R, EY, 9, 15); g.lineWidth = 12; line(80, 86, 112, 110, 12); line(112, 86, 80, 110, 12); g.lineWidth = 7; break;
      case 'face-ghostface': {
        g.beginPath(); g.ellipse(L - 4, EY - 4, 8, 16, 0.15, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(R + 6, EY - 6, 7, 12, -0.1, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(30, 96); g.quadraticCurveTo(26, 82, 40, 88); g.quadraticCurveTo(52, 92, 62, 82); g.quadraticCurveTo(72, 70, 84, 84); g.quadraticCurveTo(96, 92, 108, 82); g.quadraticCurveTo(122, 72, 132, 84); g.quadraticCurveTo(142, 92, 156, 84); g.quadraticCurveTo(168, 82, 160, 100); g.quadraticCurveTo(150, 118, 124, 112); g.quadraticCurveTo(96, 108, 66, 112); g.quadraticCurveTo(38, 116, 30, 96); g.closePath(); g.fill(); break;
      }
      case 'face-rawr': oval(L, EY + 6, 8, 14); oval(R, EY + 6, 8, 14); line(34, 22, 74, 38, 10); line(158, 22, 118, 38, 10); g.lineWidth = 8; oval(96, 100, 12, 18, false); g.lineWidth = 7; break;
      case 'face-oh-deer': {
        oval(L, EY + 4, 8, 15); oval(R, EY + 4, 8, 15);
        for (const s of [-1, 1]) { const x = s < 0 ? L : R; line(x - 24, 22, x + 24, 22, 8); g.beginPath(); g.moveTo(x + s * 26, 38); g.lineTo(x - s * 14, 38); g.lineTo(x + s * 26, 28); g.closePath(); g.fill(); }
        g.beginPath(); g.moveTo(80, 76); g.quadraticCurveTo(96, 72, 112, 76); g.quadraticCurveTo(108, 92, 96, 92); g.quadraticCurveTo(84, 92, 80, 76); g.closePath(); g.fill(); smile(96, 12, 40, 8); break;
      }
      case 'face-colonp': { dots(); g.lineWidth = 8; g.beginPath(); g.moveTo(74, 80); g.lineTo(118, 80); g.stroke(); g.beginPath(); g.moveTo(94, 82); g.lineTo(94, 100); g.quadraticCurveTo(94, 114, 108, 114); g.quadraticCurveTo(118, 114, 118, 100); g.lineTo(118, 82); g.stroke(); g.lineWidth = 7; break; }
      case 'face-dash': line(50, EY, 76, EY, 9); line(116, EY, 142, EY, 9); line(56, 98, 136, 98, 9); break;
      case 'face-mysterious': g.beginPath(); g.ellipse(L + 6, EY - 4, 7, 12, -0.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(R - 6, EY - 4, 7, 12, 0.5, 0, Math.PI * 2); g.fill(); curve(46, 100, 80, 70, 100, 92, 8); curve(100, 92, 118, 110, 150, 84, 8); break;
      default: dots(); smile(84, 22, 30);
    }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

/** A four-sided pyramid head (apex up). Returns the geometry; the game decides where to put the face. */
export const makePyramidHeadGeometry = (): THREE.BufferGeometry => { const geometry = new THREE.ConeGeometry(0.8, 1.15, 4, 1); geometry.rotateY(Math.PI / 4); return geometry; };

// ───────────────────────────── ANIMATION PACKS ─────────────────────────────
export interface PackLimbs { leftArm?: THREE.Object3D | null; rightArm?: THREE.Object3D | null; leftLeg?: THREE.Object3D | null; rightLeg?: THREE.Object3D | null; torso?: THREE.Object3D | null }
export interface PackState { moving: boolean; grounded: boolean; vy: number; time: number; strength: number; rightArmBusy: boolean }

/**
 * #SORETRO: the stiff classic Roblox character animations. Straight-armed pendulum walk with the opposite
 * arm and leg swinging together, no idle sway, arms thrown straight up when jumping and flung up and out while falling.
 */
export function applyRetroPackPose(l: PackLimbs, s: PackState): void {
  const strength = Math.min(1.15, Math.max(0.6, s.strength || 1));
  const swing = s.moving ? Math.sin(s.time * 8.4) * strength : 0;
  if (!s.grounded) {
    const rising = s.vy > 0.5;
    const armZ = rising ? 2.85 : 2.45;
    if (l.leftArm) { l.leftArm.rotation.x = 0; l.leftArm.rotation.z = armZ; }
    if (l.rightArm && !s.rightArmBusy) { l.rightArm.rotation.x = 0; l.rightArm.rotation.z = -armZ; }
    if (l.leftLeg) { l.leftLeg.rotation.x = rising ? 0.08 : -0.1; l.leftLeg.rotation.z = rising ? 0.04 : 0.22; }
    if (l.rightLeg) { l.rightLeg.rotation.x = rising ? -0.08 : 0.1; l.rightLeg.rotation.z = rising ? -0.04 : -0.22; }
  } else {
    if (l.leftLeg) { l.leftLeg.rotation.x = swing * 0.95; l.leftLeg.rotation.z = 0; }
    if (l.rightLeg) { l.rightLeg.rotation.x = -swing * 0.95; l.rightLeg.rotation.z = 0; }
    if (l.leftArm) { l.leftArm.rotation.x = -swing * 0.9; l.leftArm.rotation.z = 0; }
    if (l.rightArm && !s.rightArmBusy) { l.rightArm.rotation.x = swing * 0.9; l.rightArm.rotation.z = 0; }
  }
  if (l.torso) { l.torso.rotation.x = 0; l.torso.rotation.z = 0; }
}

// ═════════════ Update 1.7 part 2b: rebuilt from the reference images ═════════════
Object.assign(ACCESSORY_DEFAULT_COLORS, {
  'hat-dice': '#141416', 'hat-camp-larpblox': '#a3a58a', 'hat-clockwork-shades': '#0c0c0e', 'hat-floppy-bow': '#d2a24c', 'hat-pot': '#7d8185',
  'hat-hunter-snow-cap': '#b08a4f', 'hat-pink-princess': '#ff74c2', 'hat-nurse': '#fbfbfb', 'hat-shrine-bow': '#d02a35', 'hat-dominus-empyreus-2': '#f6f6f8',
  'hat-burger-bob': '#d6853a', 'hat-riddling-skull': '#e7dcb4', 'hat-wintertime': '#f4f7ff', 'hat-installation-wizard': '#55c6e8', 'hat-pizza-worker': '#f4f4f1',
  'hat-imperial-shako': '#151517', 'hat-lbx-skater': '#5a3a22', 'hat-void-star': '#0c0c10', 'hat-pirate': '#141416', 'hat-punk-kid': '#4d3a2c', 'hat-ninja-headband': '#fbfbfb',
  'hair-ice-prince-horns': '#cdb592', 'hair-ice-princess': '#a89070', 'hair-larpblox-girl-bun': '#d6307a', 'hair-animazing': '#2fb4ea', 'hair-mad-scientist': '#f1f4f8',
  'hair-bacon': '#d99a2b', 'hair-powdered-wig': '#f2f2f2', 'hair-bacon-eggs': '#6a4630', 'hair-larpo-clown': '#b3201f', 'hair-black-red': '#101013', 'hair-auburn-scene': '#6a2a24',
  'hair-shrine-maiden': '#241a30', 'hair-ruru': '#e3d6a5', 'hair-americas-sweetheart': '#4a2c1e', 'hair-shaggy': '#3b2a20', 'hair-mint-ice-cream': '#8fe0b4', 'hair-miku': '#27c5cc',
});
const white = '#f6f6f4';
const pic = (k: Kit, name: string, w: number, h: number, pos: Vec3, draw: (g: CanvasRenderingContext2D, cw: number, ch: number) => void, rot?: Vec3) => k.picture(name, w, h, Math.round(w * 160), Math.round(h * 160), draw, pos, rot);

// ───── hats (existing items re-made to match the references) ─────
HATS['hat-dice'] = (k, c) => {
  // A black die-shaped top hat: square crown that flares wider at the top, white pips on every side, wide flat brim.
  const crown = k.cyl('Dice Crown', 0.58, 0.4, 0.8, c, [0, 5.4, 0], [0, Math.PI / 4, 0], 4); crown.scale.set(1, 1, 1);
  k.box('Dice Brim', 1.55, 0.05, 1.55, c, [0, 5.02, 0]);
  const pip = (x: number, y: number, z: number, ry: number) => k.sph('Dice Pip', 0.075, white, [x, y, z], [1, 1.35, 0.25]).rotation.y = ry;
  pip(-0.2, 5.62, 0.44, 0); pip(0, 5.4, 0.45, 0); pip(0.2, 5.18, 0.46, 0);
  pip(0.44, 5.5, -0.15, Math.PI / 2); pip(0.46, 5.25, 0.15, Math.PI / 2);
  pip(-0.44, 5.62, -0.2, Math.PI / 2); pip(-0.45, 5.4, 0, Math.PI / 2); pip(-0.46, 5.18, 0.2, Math.PI / 2); pip(-0.44, 5.62, 0.2, Math.PI / 2); pip(-0.46, 5.18, -0.2, Math.PI / 2);
};
HATS['hat-camp-larpblox'] = (k, c) => {
  k.cyl('Boonie Brim', 0.98, 0.9, 0.04, c, [0, 4.98, 0], [0.04, 0, 0], 32);
  k.torus('Boonie Brim Stitching', 0.93, 0.025, shade(c, 0.85), [0, 5.0, 0], [Math.PI / 2, 0, 0]);
  k.cyl('Boonie Crown', 0.56, 0.6, 0.38, c, [0, 5.18, 0], undefined, 28); k.cyl('Boonie Top', 0.5, 0.56, 0.06, shade(c, 0.95), [0, 5.4, 0]);
  k.cyl('Boonie Band', 0.605, 0.605, 0.1, shade(c, 0.8), [0, 5.07, 0]);
  pic(k, 'Boonie Logo', 0.62, 0.2, [0, 5.18, 0.605], (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c4281c'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); g.fillStyle = '#c4281c'; g.font = `bold ${h * 0.55}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LARPBLOX', w / 2, h / 2 + 2); });
  k.tube('Boonie Chin Cord', [[-0.6, 5.0, 0.05], [-0.52, 4.35, 0.32], [0, 3.95, 0.52], [0.52, 4.35, 0.32], [0.6, 5.0, 0.05]], 0.016, shade(c, 0.7), 24);
};
HATS['hat-chessboard'] = (k, c) => {
  const board = new THREE.Group(); board.position.set(0, 5.2, 0); board.rotation.x = -0.18; k.root.add(board); const b = makeKit(board);
  b.box('Chessboard Base', 1.5, 0.07, 1.5, '#e9e9e9', [0, 0, 0]);
  b.picture('Chessboard Squares', 1.46, 1.46, 256, 256, (g, w, h) => { for (let x = 0; x < 8; x += 1) for (let y = 0; y < 8; y += 1) { g.fillStyle = (x + y) % 2 ? '#8a8a8a' : '#fafafa'; g.fillRect((x * w) / 8, (y * h) / 8, w / 8, h / 8); } }, [0, 0.04, 0], [-Math.PI / 2, 0, 0]);
  const piece = (x: number, z: number, color: string, kind: 'king' | 'rook' | 'pawn' | 'knight') => {
    b.cyl('Chess Base', 0.1, 0.12, 0.06, color, [x, 0.09, z]); b.cyl('Chess Body', 0.06, 0.1, kind === 'pawn' ? 0.22 : 0.4, color, [x, kind === 'pawn' ? 0.22 : 0.3, z]);
    if (kind === 'king') { b.box('Chess Cross V', 0.04, 0.16, 0.04, color, [x, 0.62, z]); b.box('Chess Cross H', 0.12, 0.04, 0.04, color, [x, 0.64, z]); b.sph('Chess Crown', 0.08, color, [x, 0.52, z]); }
    else if (kind === 'rook') b.box('Chess Rook Top', 0.18, 0.1, 0.18, color, [x, 0.55, z]);
    else if (kind === 'knight') b.sph('Chess Horse Head', 0.1, color, [x + 0.04, 0.56, z], [1.2, 1.1, 0.8]); else b.sph('Chess Pawn Head', 0.08, color, [x, 0.38, z]);
  };
  piece(-0.45, -0.4, '#f2f2f2', 'rook'); piece(0.45, -0.45, '#f2f2f2', 'king'); piece(-0.1, 0.1, '#202226', 'king'); piece(0.35, 0.25, '#202226', 'pawn'); piece(-0.5, 0.45, '#f2f2f2', 'knight'); piece(0.5, 0.5, '#f2f2f2', 'rook');
  void c;
};
HATS['hat-clockwork-shades'] = (k, c) => {
  // Wrap-around black sunglasses with the maker's name on the right lens.
  const gloss = { roughness: 0.2, metalness: 0.2 };
  k.tube('Shades Arc', [[-0.6, 4.62, -0.3], [-0.52, 4.62, 0.3], [0, 4.6, 0.54], [0.52, 4.62, 0.3], [0.6, 4.62, -0.3]], 0.07, c, 26, gloss);
  for (const s of [-1, 1]) k.box('Shades Lens', 0.5, 0.24, 0.07, c, [s * 0.27, 4.57, 0.52], [0, -s * 0.28, 0], gloss);
  k.box('Shades Bridge', 0.12, 0.07, 0.07, c, [0, 4.64, 0.55]);
  pic(k, 'Shades Brand', 0.3, 0.07, [0.28, 4.5, 0.561], (g, w, h) => { g.fillStyle = '#e8e8e8'; g.font = `${h * 0.9}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('clockwork', w / 2, h / 2); }, [0, -0.28, 0]);
};
HATS['hat-floppy-bow'] = (k, c) => {
  k.dome('Floppy Crown', 0.52, c, [0, 5.0, 0], [1.1, 0.5, 1.1], Math.PI * 0.6);
  const brim = k.cyl('Floppy Brim', 0.9, 0.9, 0.04, c, [0, 5.03, 0.04], [0.06, 0, 0.04], 32); brim.scale.z = 0.82;
  const green = '#1f6b2f';
  for (const s of [-1, 1]) k.tube('Floppy Ribbon Strap', [[s * 0.55, 5.0, 0.04], [s * 0.6, 4.55, 0.12], [s * 0.5, 4.1, 0.34], [s * 0.2, 3.9, 0.58]], 0.03, green, 22);
  for (const s of [-1, 1]) { k.sph('Floppy Bow Loop', 0.24, green, [s * 0.27, 3.88, 0.6], [1, 0.62, 0.28]).rotation.z = s * 0.35; k.box('Floppy Bow Tail', 0.14, 0.62, 0.035, green, [s * 0.1, 3.52, 0.6], [0, 0, s * 0.18]); }
  k.sph('Floppy Bow Knot', 0.09, shade(green, 0.8), [0, 3.88, 0.62]);
};
HATS['hat-pot'] = (k, c) => {
  const pot = k.cyl('Tin Pot Body', 0.5, 0.5, 0.55, c, [0, 5.27, 0], undefined, 8, { metalness: 0.35, roughness: 0.45 });
  k.cyl('Tin Pot Rim', 0.58, 0.58, 0.06, shade(c, 0.85), [0, 5.0, 0], undefined, 8, { metalness: 0.35, roughness: 0.45 });
  k.cyl('Tin Pot Top', 0.43, 0.5, 0.05, shade(c, 1.1), [0, 5.56, 0], undefined, 8);
  k.box('Tin Pot Handle', 0.85, 0.07, 0.15, shade(c, 0.7), [-0.95, 5.32, 0], [0, 0, 0.06]); k.cyl('Tin Pot Handle Hole', 0.035, 0.035, 0.09, '#2a2c2e', [-1.28, 5.33, 0], [Math.PI / 2, 0, 0], 10);
  k.box('Tin Pot Handle Joint', 0.14, 0.2, 0.2, shade(c, 0.7), [-0.56, 5.3, 0]); void pot;
};
HATS['hat-pink-princess'] = (k, c) => {
  k.cone('Party Cone', 0.5, 1.15, c, [0, 5.6, 0], undefined, 24);
  k.cyl('Party Cone Base', 0.62, 0.62, 0.07, white, [0, 5.02, 0], undefined, 28);
  const streamer = k.box('Party Streamer', 0.42, 0.55, 0.03, '#d4177f', [-0.3, 5.95, -0.05], [0, 0.2, 0.55]); streamer.scale.set(1, 1, 1);
  k.box('Party Streamer 2', 0.3, 0.3, 0.03, '#d4177f', [-0.55, 5.6, -0.05], [0, 0.2, 0.9]);
};
HATS['hat-nurse'] = (k, c) => {
  // Folded paper-style cap: a square tapered shell with a bright front fold and a green cross.
  k.cyl('Nurse Cap Shell', 0.74, 0.5, 0.36, c, [0, 5.18, 0], [0, Math.PI / 4, 0], 4);
  k.box('Nurse Cap Back Fold', 0.9, 0.3, 0.05, shade(c, 0.92), [0, 5.28, -0.38], [-0.35, 0, 0]);
  k.box('Nurse Cap Front Fold', 0.9, 0.32, 0.05, c, [0, 5.24, 0.4], [0.3, 0, 0]);
  k.box('Nurse Cross V', 0.08, 0.24, 0.03, '#3a9a3a', [0, 5.2, 0.5], [0.3, 0, 0]); k.box('Nurse Cross H', 0.24, 0.08, 0.03, '#3a9a3a', [0, 5.2, 0.5], [0.3, 0, 0]);
};
HATS['hat-hunter-snow-cap'] = (k, c) => {
  k.dome('Snow Cap Crown', 0.56, c, [0, 4.98, 0], [1.08, 1.0, 1.08], Math.PI * 0.56);
  const fur = '#cdb98f';
  k.cyl('Snow Cap Fur Band', 0.6, 0.62, 0.26, fur, [0, 5.03, 0], undefined, 24);
  for (let i = 0; i < 18; i += 1) { const a = (i / 18) * Math.PI * 2; k.sph('Snow Cap Fur Tuft', 0.1, i % 2 ? shade(fur, 0.9) : fur, [Math.sin(a) * 0.6, 5.03 + ((i * 7) % 3) * 0.04, Math.cos(a) * 0.6], [1, 1.3, 1]); }
  for (const s of [-1, 1]) { k.rbox('Snow Cap Flap', 0.32, 0.62, 0.16, fur, [s * 0.58, 4.6, 0.02], [0, 0, s * 0.1], 0.07); k.box('Snow Cap Strap', 0.06, 0.34, 0.04, '#7a5a30', [s * 0.62, 4.28, 0.12]); }
  k.rbox('Snow Cap Top Fur', 0.9, 0.12, 0.9, shade(fur, 1.05), [0, 5.45, 0], undefined, 0.05);
};
HATS['hat-shrine-bow'] = (k, c) => {
  // Reimu's bow seen from the front: two wide frilled wings, a knot and two tails.
  const bow = new THREE.Group(); bow.position.set(0, 5.35, -0.3); bow.rotation.x = -0.12; k.root.add(bow); const b = makeKit(bow);
  for (const s of [-1, 1]) {
    b.sph('Reimu Bow Wing', 0.62, c, [s * 0.72, 0, 0], [1.1, 0.78, 0.16]).rotation.z = s * 0.08;
    const frill = b.torus('Reimu Bow Frill', 0.62, 0.05, white, [s * 0.72, 0, 0]); frill.scale.set(1.1, 0.78, 0.5);
    for (let i = 0; i < 5; i += 1) b.box('Reimu Bow Zigzag', 0.1, 0.03, 0.02, white, [s * (0.45 + i * 0.12), (i % 2 ? 0.1 : -0.1), 0.1], [0, 0, i % 2 ? 0.6 : -0.6]);
    b.box('Reimu Bow Tail', 0.3, 0.72, 0.03, c, [s * 0.2, -0.6, -0.02], [0, 0, s * 0.18]); b.box('Reimu Bow Tail Frill', 0.05, 0.72, 0.035, white, [s * 0.33, -0.6, -0.02], [0, 0, s * 0.18]);
  }
  b.sph('Reimu Bow Knot', 0.17, shade(c, 0.85), [0, 0, 0.02], [1, 0.9, 0.9]);
};
HATS['hat-dominus-empyreus'] = (k, c) => {
  // Renamed "Gilded Wingcrest": dark helm with swept golden wings (the original made-up model).
  const gold = { metalness: 0.55, roughness: 0.28 };
  k.dome('Wingcrest Helm', 0.57, c, [0, 4.96, 0], [1.05, 1.05, 1.05], Math.PI * 0.56);
  k.torus('Wingcrest Trim', 0.575, 0.04, '#f1c232', [0, 4.97, 0], [Math.PI / 2, 0, 0], Math.PI * 2, gold);
  k.cone('Wingcrest Crest', 0.15, 0.85, '#f1c232', [0, 5.75, -0.05], [-0.15, 0, 0], 12, gold);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) k.box('Wingcrest Feather', 0.9 - i * 0.14, 0.07, 0.16, i === 1 ? '#f1c232' : '#d99a1e', [s * (0.62 + i * 0.1), 5.25 + i * 0.2, -0.18], [0, s * 0.35, s * (0.25 + i * 0.22)], gold);
  k.sph('Wingcrest Gem', 0.1, '#35e0ff', [0, 5.18, 0.53], undefined, { emissive: '#0aa7c4', emissiveIntensity: 1.2 });
};

// ───── new hats ─────
HATS['hat-dominus-empyreus-2'] = (k, c) => {
  // White hooded helm, black void opening, silver ear discs and a fan of white feathers.
  k.sph('Empyreus Hood', 0.63, c, [0, 4.82, -0.04], [1.02, 1.05, 1.08]);
  k.cone('Empyreus Hood Peak', 0.3, 0.55, c, [0, 5.45, -0.28], [-0.5, 0, 0], 12);
  k.sph('Empyreus Void', 0.5, '#050507', [0, 4.62, 0.3], [0.9, 0.78, 0.5]);
  k.torus('Empyreus Hood Rim', 0.5, 0.05, shade(c, 0.9), [0, 4.62, 0.52], undefined, Math.PI * 2).scale.set(0.9, 0.78, 1);
  for (const s of [-1, 1]) {
    k.cyl('Empyreus Disc', 0.3, 0.3, 0.16, '#8c9096', [s * 0.66, 4.45, 0.16], [0, 0, Math.PI / 2], 24, { metalness: 0.5, roughness: 0.4 });
    k.cyl('Empyreus Disc Core', 0.18, 0.18, 0.18, '#2c2e32', [s * 0.68, 4.45, 0.16], [0, 0, Math.PI / 2], 20);
  }
  for (let i = 0; i < 5; i += 1) k.box('Empyreus Feather', 0.12, 0.62 - i * 0.05, 0.03, white, [0.56 + i * 0.12, 5.05 + i * 0.1, -0.32], [0.15, 0.2, -0.55 - i * 0.2]);
};
HATS['hat-burger-bob'] = (k) => {
  k.sph('Burger Bottom Bun', 0.5, '#e6c58a', [0, 5.08, 0], [1, 0.38, 1]); k.cyl('Burger Patty', 0.5, 0.5, 0.14, '#4a2a1c', [0, 5.24, 0], undefined, 24);
  k.box('Burger Cheese', 1.0, 0.04, 1.0, '#f2a21b', [0, 5.34, 0], [0, 0.55, 0]);
  for (let i = 0; i < 9; i += 1) { const a = (i / 9) * Math.PI * 2; k.sph('Burger Lettuce', 0.14, i % 2 ? '#5bb34a' : '#7ac35a', [Math.sin(a) * 0.5, 5.4, Math.cos(a) * 0.5], [1.5, 0.35, 1.5]); }
  for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2 + 0.4; k.sph('Burger Tomato', 0.17, '#d63a2f', [Math.sin(a) * 0.38, 5.45, Math.cos(a) * 0.38], [1, 0.3, 1]); }
  k.sph('Burger Top Bun', 0.54, '#d6853a', [0, 5.62, 0], [1, 0.62, 1]);
  for (let i = 0; i < 12; i += 1) { const a = i * 2.4; const r = 0.15 + (i % 4) * 0.1; k.sph('Burger Sesame', 0.04, '#fff3d6', [Math.sin(a) * r, 5.78 + 0.1 * (1 - r), Math.cos(a) * r], [1.4, 0.7, 1]); }
};
HATS['hat-riddling-skull'] = (k, c) => {
  k.dome('Skull Cranium', 0.62, c, [0, 4.82, 0], [1.02, 1.0, 1.05], Math.PI * 0.72);
  k.rbox('Skull Face Plate', 0.95, 0.62, 0.18, c, [0, 4.48, 0.46], undefined, 0.08);
  for (const s of [-1, 1]) { k.sph('Skull Eye Socket', 0.21, '#14110d', [s * 0.27, 4.58, 0.56], [1, 1.1, 0.35]); k.sph('Skull Cheek', 0.16, shade(c, 0.95), [s * 0.4, 4.3, 0.5], [1.2, 0.8, 0.7]); }
  k.cone('Skull Nose', 0.09, 0.2, '#14110d', [0, 4.38, 0.6], [Math.PI, 0, 0], 3);
  for (let i = 0; i < 8; i += 1) k.box('Skull Tooth', 0.09, 0.14, 0.07, '#efe7c6', [-0.33 + i * 0.094, 4.1, 0.55]);
  k.box('Skull Crack', 0.03, 0.4, 0.03, shade(c, 0.6), [0.15, 5.2, 0.5], [0.4, 0, 0.3]);
};
HATS['hat-wintertime'] = (k, c) => {
  k.dome('Wintertime Crown', 0.56, c, [0, 4.97, 0], [1.05, 1.0, 1.05], Math.PI * 0.55);
  for (const s of [-1, 1]) { const side = new THREE.Mesh(new THREE.SphereGeometry(0.575, 20, 12, s < 0 ? Math.PI * 0.55 : Math.PI * 1.55, Math.PI * 0.55, 0, Math.PI * 0.55), k.mat('#2a5aa8', { side: THREE.DoubleSide })); side.scale.set(1.05, 1.0, 1.05); k.add(side, 'Wintertime Panel', [0, 4.97, 0]); }
  k.cyl('Wintertime Bill', 0.5, 0.5, 0.04, '#111114', [0, 4.95, 0.4], [0.1, 0, 0], 20).scale.set(1.05, 1, 0.8); k.sph('Wintertime Button', 0.05, '#111114', [0, 5.55, 0]);
  pic(k, 'Wintertime Logo', 0.5, 0.22, [0, 5.18, 0.575], (g, w, h) => { g.fillStyle = '#1d3f86'; g.font = `bold ${h * 0.7}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#7aa7ff'; g.shadowBlur = 8; g.fillText('LARPBLOX', w / 2, h / 2); }, [-0.12, 0, 0]);
};
HATS['hat-installation-wizard'] = (k, c) => {
  k.cyl('Wizard Disc Brim', 0.9, 0.9, 0.035, '#f1f6ff', [0, 5.02, 0], undefined, 36); k.torus('Wizard Disc Edge', 0.9, 0.02, '#f08ad8', [0, 5.02, 0], [Math.PI / 2, 0, 0]); k.cyl('Wizard Disc Hole', 0.17, 0.17, 0.04, '#cfd8e6', [0, 5.03, 0], undefined, 20);
  k.cyl('Wizard Band', 0.4, 0.45, 0.14, '#8f6bd6', [0, 5.12, 0], undefined, 24);
  k.cone('Wizard Cone', 0.42, 1.05, c, [0.04, 5.72, -0.02], [-0.16, 0, 0.14], 20);
  for (let i = 0; i < 6; i += 1) k.sph('Wizard Star', 0.035, '#ffffff', [Math.sin(i * 1.9) * 0.2 + 0.05, 5.4 + (i % 3) * 0.22, Math.cos(i * 1.9) * 0.2 - 0.05], undefined, { emissive: '#ffffff', emissiveIntensity: 0.6 });
  k.box('Floppy Disk Body', 0.34, 0.34, 0.04, '#1f58b8', [0.05, 5.28, 0.46], [-0.15, 0, 0.12]);
  k.box('Floppy Disk Shutter', 0.17, 0.12, 0.045, '#c9d0d8', [0.06, 5.4, 0.47], [-0.15, 0, 0.12]); k.box('Floppy Disk Label', 0.24, 0.17, 0.045, '#f2f2ee', [0.04, 5.18, 0.47], [-0.15, 0, 0.12]);
};
HATS['hat-pizza-worker'] = (k, c) => {
  k.cyl('Toque Band', 0.5, 0.52, 0.34, c, [0, 5.16, 0], undefined, 24);
  for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; k.cyl('Toque Pleat', 0.17, 0.2, 0.62, shade(c, i % 2 ? 0.96 : 1), [Math.sin(a) * 0.3, 5.7, Math.cos(a) * 0.3], [Math.cos(a) * 0.12, 0, -Math.sin(a) * 0.12], 12); }
  k.sph('Toque Top', 0.45, c, [0, 6.0, 0], [1, 0.45, 1]);
  pic(k, 'Pizza Badge', 0.36, 0.3, [0, 5.14, 0.525], (g, w, h) => { g.fillStyle = '#c4281c'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.48, h * 0.46, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.4, h * 0.38, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#e8a33a'; g.beginPath(); g.moveTo(w * 0.5, h * 0.8); g.lineTo(w * 0.2, h * 0.28); g.lineTo(w * 0.8, h * 0.28); g.closePath(); g.fill(); g.fillStyle = '#c4281c'; for (const [x, y] of [[0.45, 0.4], [0.58, 0.45], [0.5, 0.6]]) { g.beginPath(); g.arc(w * x, h * y, 4, 0, Math.PI * 2); g.fill(); } });
};
HATS['hat-imperial-shako'] = (k, c) => {
  k.cyl('Shako Crown', 0.46, 0.47, 0.9, c, [0, 5.45, 0], undefined, 24); k.cyl('Shako Top', 0.5, 0.5, 0.05, shade(c, 1.4), [0, 5.9, 0], undefined, 24);
  k.cyl('Shako Gold Band', 0.485, 0.485, 0.1, '#d9a62e', [0, 5.1, 0], undefined, 24, { metalness: 0.5, roughness: 0.35 });
  k.cyl('Shako Peak', 0.5, 0.5, 0.035, c, [0, 5.0, 0.42], [0.1, 0, 0], 20).scale.set(1.05, 1, 0.85);
  k.sph('Shako Plume', 0.3, '#a8161c', [-0.12, 6.15, 0.2], [0.6, 1.4, 0.45]).rotation.z = 0.15;
  k.sph('Shako Cockade', 0.07, '#d9a62e', [-0.12, 5.78, 0.46]);
};
HATS['hat-lbx-skater'] = (k, c) => {
  k.dome('Skater Cap Crown', 0.55, c, [0, 4.98, 0], [1.05, 0.95, 1.07], Math.PI * 0.55); k.cyl('Skater Cap Bill', 0.5, 0.5, 0.04, '#17130f', [0, 4.96, 0.4], [0.12, 0, 0], 20).scale.set(1.05, 1, 0.85);
  k.sph('Skater Button', 0.05, '#e88a1c', [0, 5.5, 0]);
  for (const [x, y, rz] of [[-0.3, 5.28, 0.7], [-0.3, 5.28, -0.7], [-0.4, 5.08, 0.1], [-0.18, 5.4, 0.25]] as Array<[number, number, number]>) k.box('Skater Stitch', 0.07, 0.34, 0.03, '#e88a1c', [x, y, 0.5], [0.3, 0, rz]);
  pic(k, 'Skater Mark', 0.1, 0.1, [0.3, 4.97, 0.65], (g, w, h) => { g.fillStyle = '#ffffff'; g.font = `bold ${h}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(':', w / 2, h / 2); });
};
HATS['hat-void-star'] = (k, c) => {
  k.torus('Void Ring', 0.56, 0.04, c, [0, 5.0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 18; i += 1) { const a = (i / 18) * Math.PI * 2; const long = i % 3 === 0; k.cone('Void Spike', long ? 0.07 : 0.05, long ? 0.62 : 0.4, c, [Math.sin(a) * (0.66 + (long ? 0.18 : 0.08)), 5.0 + (i % 2) * 0.05, Math.cos(a) * (0.66 + (long ? 0.18 : 0.08))], [Math.cos(a) * 1.35, 0, -Math.sin(a) * 1.35], 5); }
  for (let i = 0; i < 4; i += 1) { const a = (i / 4) * Math.PI * 2 + 0.4; k.cone('Void Shard', 0.11, 0.7, '#1a1a22', [Math.sin(a) * 0.5, 5.35, Math.cos(a) * 0.5], [Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35], 4); }
};
HATS['hat-pirate'] = (k, c) => {
  k.dome('Tricorn Crown', 0.54, c, [0, 4.99, 0], [1.05, 0.85, 1.05], Math.PI * 0.55);
  k.box('Tricorn Front Brim', 1.0, 0.07, 0.55, c, [0, 5.18, 0.52], [-0.5, 0, 0]); k.box('Tricorn Left Brim', 0.55, 0.07, 1.0, c, [-0.6, 5.1, 0], [0, 0, -0.45]); k.box('Tricorn Right Brim', 0.55, 0.07, 1.0, c, [0.6, 5.1, 0], [0, 0, 0.45]);
  pic(k, 'Pirate Skull', 0.42, 0.42, [0, 5.2, 0.69], (g, w, h) => { g.fillStyle = '#e8e8e8'; g.beginPath(); g.arc(w / 2, h * 0.38, w * 0.26, 0, Math.PI * 2); g.fill(); g.fillRect(w * 0.36, h * 0.52, w * 0.28, h * 0.14); g.fillStyle = '#141416'; for (const x of [0.4, 0.6]) { g.beginPath(); g.arc(w * x, h * 0.38, w * 0.06, 0, Math.PI * 2); g.fill(); } g.strokeStyle = '#e8e8e8'; g.lineWidth = 7; g.beginPath(); g.moveTo(w * 0.15, h * 0.62); g.lineTo(w * 0.85, h * 0.92); g.moveTo(w * 0.85, h * 0.62); g.lineTo(w * 0.15, h * 0.92); g.stroke(); }, [-0.5, 0, 0]);
  k.tube('Pirate Feather', [[0.45, 5.15, 0.1], [0.62, 5.5, -0.05], [0.7, 5.85, -0.25]], 0.05, '#b8bcc0', 12); for (let i = 0; i < 5; i += 1) k.sph('Pirate Feather Fluff', 0.09, '#cfd2d6', [0.5 + i * 0.05, 5.25 + i * 0.13, 0.05 - i * 0.06], [1.2, 1.4, 0.6]);
};
HATS['hat-punk-kid'] = (k, c) => {
  k.dome('Flat Cap Crown', 0.57, c, [0, 4.97, 0], [1.1, 0.62, 1.1], Math.PI * 0.55); k.cyl('Flat Cap Peak', 0.46, 0.46, 0.04, shade(c, 0.8), [0, 4.97, 0.43], [0.1, 0, 0], 18).scale.set(1.05, 1, 0.7);
  k.box('Goggle Strap', 1.0, 0.1, 0.6, '#3a2a1e', [0, 5.06, 0.1]);
  const brass = { metalness: 0.5, roughness: 0.35 };
  for (const s of [-1, 1]) { k.cyl('Punk Goggle Rim', 0.19, 0.19, 0.1, '#b8893a', [s * 0.22, 5.13, 0.46], [Math.PI / 2 - 0.2, 0, 0], 18, brass); k.cyl('Punk Goggle Lens', 0.14, 0.14, 0.11, '#14161a', [s * 0.22, 5.13, 0.47], [Math.PI / 2 - 0.2, 0, 0], 18, { roughness: 0.15 }); }
  k.box('Punk Goggle Bridge', 0.14, 0.06, 0.07, '#b8893a', [0, 5.13, 0.46], undefined, brass); k.box('Punk Goggle Buckle', 0.1, 0.12, 0.05, '#b8893a', [0.58, 5.08, 0.26], [0, 0.6, 0], brass);
};
HATS['hat-ninja-headband'] = (k, c) => {
  k.cyl('Headband', 0.53, 0.53, 0.16, c, [0, 4.98, 0], undefined, 28); k.box('Headband Plate', 0.3, 0.13, 0.03, '#d4d6da', [0, 4.98, 0.54], undefined, { metalness: 0.5, roughness: 0.3 });
  k.tube('Headband Tail A', [[0.4, 4.95, -0.35], [0.7, 4.5, -0.6], [0.55, 3.9, -0.7], [0.7, 3.3, -0.55]], 0.05, c, 20); k.tube('Headband Tail B', [[0.3, 4.97, -0.4], [0.35, 4.4, -0.7], [0.1, 3.7, -0.75], [0.25, 3.0, -0.6]], 0.05, shade(c, 0.95), 20);
};

// ───── hair (existing styles corrected to the references + new styles) ─────
const antlers = (k: Kit, color: string, big: boolean) => {
  for (const s of [-1, 1]) {
    k.tube('Antler Main', [[s * 0.34, 5.02, -0.05], [s * 0.5, 5.4, -0.08], [s * 0.68, 5.85, -0.1], [s * 0.62, 6.3, -0.1]], 0.05, color, 20);
    k.tube('Antler Tine', [[s * 0.52, 5.45, -0.08], [s * 0.72, 5.62, 0.0], [s * 0.88, 5.95, 0.02]], 0.035, color, 12);
    k.tube('Antler Tine', [[s * 0.66, 5.8, -0.1], [s * 0.4, 5.98, -0.02], [s * 0.34, 6.3, 0.0]], 0.03, color, 12);
    if (big) k.tube('Antler Tine', [[s * 0.64, 6.15, -0.1], [s * 0.86, 6.4, -0.08]], 0.028, color, 10);
    k.cone('Antler Leaf', 0.06, 0.24, '#2f8f8a', [s * 0.38, 5.05, 0.18], [0.5, 0, -s * 1.1], 4); k.cone('Antler Leaf', 0.05, 0.2, '#2f8f8a', [s * 0.46, 5.0, 0.12], [0.4, 0, -s * 0.5], 4);
  }
  k.sph('Antler Skull Charm', 0.1, '#e9e6dc', [-0.4, 5.0, 0.25], [1, 0.9, 0.7]); k.sph('Antler Skull Eye', 0.025, '#222', [-0.43, 5.02, 0.32]);
};
const longHairBase = (k: Kit, c: ColorLike, length = 1.6, back = 1.25) => {
  hairCap(k, c); fringe(k, c, 7, 0.95, 0.3);
  k.box('Hair Back Panel', back, length, 0.17, c, [0, 4.55 - length / 2 + 0.2, -0.57]);
  for (const s of [-1, 1]) k.box('Hair Side Panel', 0.16, length * 0.7, 0.5, c, [s * 0.57, 4.45 - length * 0.35 + 0.2, -0.02]);
};
HAIR['hair-ice-prince-horns'] = (k, c) => { longHairBase(k, c, 0.9, 1.15); for (const s of [-1, 1]) k.box('Hair Side Lock', 0.14, 0.7, 0.14, shade(c, 0.9), [s * 0.55, 4.0, 0.3]); antlers(k, '#e9d6cc', true); };
HAIR['hair-ice-princess'] = (k, c) => { longHairBase(k, c, 1.25, 1.2); for (const s of [-1, 1]) k.box('Hair Side Lock', 0.15, 0.9, 0.14, shade(c, 0.9), [s * 0.55, 3.9, 0.3]); antlers(k, '#c9ced1', false); };
HAIR['hair-larpblox-girl-bun'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 7, 0.95, 0.3); k.box('Girl Bun Back', 1.2, 0.9, 0.18, c, [0, 4.15, -0.57]);
  for (const s of [-1, 1]) { k.box('Girl Bun Side', 0.2, 0.9, 0.3, c, [s * 0.58, 4.1, 0.1], [0, 0, s * 0.12]); k.cone('Girl Bun Ear Lock', 0.12, 0.42, shade(c, 1.1), [s * 0.2, 5.78, -0.1], [0, 0, -s * 0.2], 4); }
  k.sph('Girl Bun', 0.4, c, [0, 5.45, -0.12]); k.sph('Girl Bun Swirl', 0.28, shade(c, 1.12), [0, 5.55, -0.02], [1, 0.8, 1]);
};
HAIR['hair-animazing'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 8, 1.0, 0.3, 4.9);
  for (const s of [-1, 1]) { k.box('Animazing Side Lock', 0.2, 1.1, 0.14, c, [s * 0.58, 4.0, 0.3], [0, 0, s * 0.06]); k.cone('Animazing Lock Tip', 0.11, 0.35, '#8a4fc7', [s * 0.58, 3.3, 0.3], [Math.PI, 0, 0], 4); }
  k.box('Animazing Back', 1.2, 0.8, 0.16, shade(c, 0.85), [0, 4.2, -0.57]);
  for (let i = 0; i < 6; i += 1) k.cone('Animazing Layer Tip', 0.11, 0.3, i % 2 ? '#8a4fc7' : c, [-0.5 + i * 0.2, 3.75, -0.57], [Math.PI, 0, 0], 4);
};
HAIR['hair-mad-scientist'] = (k, c) => {
  hairCap(k, c, { scale: [1.1, 0.9, 1.12] });
  for (let i = 0; i < 14; i += 1) { const a = (i / 14) * Math.PI * 2; spike(k, i % 3 === 0 ? '#38c8f0' : c, a, 0.75 + (i % 3) * 0.2, 0.55 + (i % 4) * 0.16, 0.14, 4.98, 0.42); }
  const rim = { metalness: 0.4, roughness: 0.4 };
  for (const s of [-1, 1]) { k.cyl('Mad Goggle Rim', 0.2, 0.2, 0.12, '#1a2230', [s * 0.24, 5.2, 0.5], [Math.PI / 2 - 0.35, 0, 0], 18, rim); k.cyl('Mad Goggle Lens', 0.15, 0.15, 0.13, '#d11a22', [s * 0.24, 5.2, 0.51], [Math.PI / 2 - 0.35, 0, 0], 18, { emissive: '#7a0a10', emissiveIntensity: 0.6, roughness: 0.15 }); }
  k.box('Mad Goggle Bridge', 0.16, 0.07, 0.08, '#1a2230', [0, 5.2, 0.5]);
};
HAIR['hair-bacon'] = (k, c) => {
  hairCap(k, c, { scale: [1.1, 0.88, 1.12] });
  for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; if (Math.cos(a) > 0.3 && Math.abs(Math.sin(a)) < 0.5) continue; k.box('Bacon Strip', 0.2, 0.42 + (i % 3) * 0.12, 0.14, i % 2 ? '#a8651c' : c, [Math.sin(a) * 0.6, 4.55, Math.cos(a) * 0.6], [0, a, (i % 3 - 1) * 0.15]); }
  for (let i = 0; i < 5; i += 1) k.box('Bacon Top Strip', 0.12, 0.08, 0.9, i % 2 ? '#a8651c' : c, [-0.3 + i * 0.15, 5.38, 0], [0, 0, (i - 2) * 0.12]);
  fringe(k, i2c(c), 6, 0.9, 0.3);
};
const i2c = (c: ColorLike) => c;
HAIR['hair-powdered-wig'] = (k, c) => {
  hairCap(k, c, { scale: [1.12, 0.92, 1.14] }); k.cyl('Wig Top Roll', 0.2, 0.2, 1.0, shade(c, 0.97), [0, 5.3, 0.1], [0, 0, Math.PI / 2], 14).rotation.y = 0.0; fringe(k, c, 6, 0.95, 0.3);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i += 1) k.cyl('Wig Side Curl', 0.17, 0.17, 0.34, shade(c, 0.95), [s * 0.66, 4.58 - i * 0.34, -0.05], [Math.PI / 2, 0, 0], 14);
  k.box('Wig Back', 1.2, 0.8, 0.2, c, [0, 4.2, -0.58]);
};
HAIR['hair-bacon-eggs'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 7, 0.95, 0.3); k.box('Eggs Back', 1.15, 1.5, 0.17, c, [0, 3.95, -0.57]);
  for (const s of [-1, 1]) { k.box('Eggs Side Lock', 0.16, 1.1, 0.22, c, [s * 0.58, 4.0, 0.12], [0, 0, s * 0.1]); k.cone('Eggs Tip', 0.09, 0.3, shade(c, 0.85), [s * 0.58, 3.35, 0.12], [Math.PI, 0, 0], 4); }
  for (const s of [-1, 1]) k.sph('Bacon Bow Loop', 0.22, '#b5503a', [s * 0.26, 5.3, 0.0], [1.2, 0.55, 0.5]).rotation.z = s * 0.3;
  k.sph('Bacon Bow Knot', 0.08, '#8c3a28', [0, 5.3, 0]); k.sph('Fried Egg White', 0.17, '#fbfbf6', [0, 5.38, 0.02], [1.2, 0.3, 1]); k.sph('Fried Egg Yolk', 0.07, '#f0a31c', [0, 5.44, 0.02]);
};
HAIR['hair-larpo-clown'] = (k, c) => {
  for (const s of [-1, 1]) { k.sph('Clown Wig Tuft', 0.3, c, [s * 0.52, 5.0, 0], [1.1, 1, 1]); k.sph('Clown Wig Curl', 0.16, shade(c, 1.1), [s * 0.68, 4.8, 0]); }
  k.sph('Clown Wig Top', 0.35, c, [0, 5.15, -0.08], [1.25, 0.6, 1]); k.sph('Clown Nose', 0.11, '#d11a22', [0, 4.42, 0.56]);
  for (let i = 0; i < 16; i += 1) { const a = (i / 16) * Math.PI * 2; k.sph('Clown Ruffle', 0.14, i % 2 ? '#2f63b8' : '#3b74d6', [Math.sin(a) * 0.72, 3.9 + (i % 2) * 0.04, Math.cos(a) * 0.5], [1, 0.7, 1]); }
  k.torus('Clown Ruffle Stripe', 0.66, 0.03, '#ffffff', [0, 3.96, 0], [Math.PI / 2, 0, 0]).scale.set(1.0, 0.72, 1);
};
HAIR['hair-black-red'] = (k, c) => {
  hairCap(k, c, { scale: [1.09, 0.9, 1.11] }); fringe(k, c, 7, 1.0, 0.3); k.box('Black Red Back', 1.2, 1.9, 0.17, c, [0, 3.7, -0.57]); k.box('Black Red Swoop', 0.7, 0.34, 0.4, c, [-0.28, 4.88, 0.38], [0.3, 0, 0.5]);
  for (const s of [-1, 1]) k.box('Black Red Side', 0.16, 1.1, 0.5, c, [s * 0.57, 4.0, 0.02]);
  const band = k.torus('Red Hair Band', 0.57, 0.045, '#d3202a', [0, 5.0, 0], [Math.PI / 2 - 0.35, 0, 0]); band.scale.set(1.08, 1.1, 1);
};
HAIR['hair-auburn-scene'] = (k, c) => {
  hairCap(k, c, { scale: [1.1, 0.9, 1.12] });
  for (let i = 0; i < 11; i += 1) { const a = (i / 11) * Math.PI * 2; spike(k, i % 3 ? c : shade(c, 0.7), a, 0.55 + (i % 3) * 0.2, 0.55 + (i % 4) * 0.2, 0.16, 4.98, 0.38); }
  fringe(k, c, 7, 1.0, 0.3, 4.9, 0.54, 0.3); for (const s of [-1, 1]) k.box('Auburn Side', 0.16, 1.0, 0.5, c, [s * 0.57, 4.1, 0.02], [0, 0, s * 0.08]);
  k.box('Auburn Back', 1.2, 1.0, 0.17, c, [0, 4.1, -0.57]); for (let i = 0; i < 7; i += 1) k.cone('Auburn Tip', 0.1, 0.35, shade(c, 0.8), [-0.55 + i * 0.18, 3.5, -0.57], [Math.PI, 0, 0], 4);
};
HAIR['hair-shrine-maiden'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 8, 1.0, 0.3);
  k.box('Reimu Hair Back', 1.25, 2.1, 0.17, c, [0, 3.6, -0.57]); k.box('Reimu Hair Ends', 1.25, 0.6, 0.18, '#5b3a88', [0, 2.35, -0.57]);
  for (const s of [-1, 1]) { k.box('Reimu Sidelock', 0.2, 1.1, 0.2, c, [s * 0.6, 4.05, 0.28]); k.cyl('Reimu Sidelock Wrap', 0.14, 0.14, 0.3, '#d02a35', [s * 0.6, 4.4, 0.28], undefined, 12); const frill = k.cyl('Reimu Sidelock Frill', 0.2, 0.15, 0.1, white, [s * 0.6, 4.18, 0.28], undefined, 12); frill.scale.y = 1; }
};
HAIR['hair-ruru'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 8, 1.0, 0.3); const green = '#9ab88a';
  k.box('Ruru Back', 1.2, 1.2, 0.17, c, [0, 4.0, -0.57]); k.box('Ruru Back Green', 1.2, 0.5, 0.18, green, [0, 3.25, -0.57]);
  for (const s of [-1, 1]) { k.box('Ruru Side', 0.18, 0.9, 0.3, c, [s * 0.58, 4.1, 0.12]); k.box('Ruru Side Green', 0.19, 0.4, 0.31, green, [s * 0.58, 3.45, 0.12]); }
  const z = k.box('Ruru Zigzag Clip', 0.1, 0.34, 0.05, '#17191c', [0.5, 5.05, 0.3], [0, 0, 0.7]); z.scale.set(1, 1, 1); k.box('Ruru Zigzag Clip 2', 0.1, 0.24, 0.05, '#17191c', [0.62, 4.95, 0.3], [0, 0, -0.5]);
};
HAIR['hair-mint-ice-cream'] = (k, c) => {
  hairCap(k, c, { scale: [1.1, 0.9, 1.12] }); fringe(k, c, 7, 0.95, 0.3); k.box('Mint Back', 1.15, 1.3, 0.17, c, [0, 4.0, -0.57]);
  for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2; if (Math.cos(a) > 0.4) continue; k.cone('Mint Wave Tip', 0.14, 0.5, shade(c, 0.95), [Math.sin(a) * 0.62, 4.1, Math.cos(a) * 0.62], [Math.PI, 0, 0], 4); }
  k.cone('Chocolate Cone', 0.26, 0.85, '#6b4126', [0.02, 5.75, 0], [0, 0, -0.08], 14); k.torus('Cone Ring', 0.24, 0.05, '#4a2c18', [0.01, 5.35, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i += 1) k.box('Cone Waffle Line', 0.02, 0.6, 0.02, '#4a2c18', [Math.sin(i * 1.6) * 0.14, 5.78, Math.cos(i * 1.6) * 0.14], [0, i, 0.15]);
};
HAIR['hair-miku'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 8, 1.0, 0.3); k.box('Miku Hair Back', 1.1, 0.9, 0.14, c, [0, 4.2, -0.55]);
  for (const s of [-1, 1]) {
    k.tube('Miku Twin Tail', [[s * 0.66, 4.95, -0.05], [s * 0.95, 4.2, -0.1], [s * 1.08, 3.0, -0.14], [s * 1.0, 1.4, -0.1]], 0.22, c, 22); k.cone('Miku Twin Tail Tip', 0.22, 0.6, c, [s * 1.0, 1.0, -0.1], [Math.PI, 0, 0], 10);
    k.box('Miku Headphone Clip', 0.14, 0.34, 0.14, '#1b1b22', [s * 0.62, 5.08, 0.02], [0, 0, s * 0.35]); k.box('Miku Clip Red', 0.15, 0.1, 0.15, '#b3202b', [s * 0.7, 5.28, 0.02], [0, 0, s * 0.35]);
  }
};
HAIR['hair-americas-sweetheart'] = (k, c) => {
  hairCap(k, c); fringe(k, c, 6, 0.95, 0.3); k.sph('Sweetheart Top Pile', 0.5, c, [0, 5.3, -0.1], [1.1, 0.75, 1]);
  k.box('Sweetheart Back', 1.3, 2.3, 0.2, c, [0, 3.5, -0.57]); for (const s of [-1, 1]) k.box('Sweetheart Side', 0.16, 1.2, 0.3, c, [s * 0.58, 3.9, -0.1]);
  k.sph('Sweetheart Clip', 0.1, '#d62f45', [0.4, 5.45, 0.1]); k.sph('Sweetheart Clip Center', 0.04, '#ffffff', [0.4, 5.47, 0.19]); k.sph('Sweetheart Bow', 0.08, '#2a2f4a', [-0.45, 5.4, 0.1], [1.5, 0.8, 0.8]);
};
HAIR['hair-shaggy'] = (k, c) => {
  hairCap(k, c, { scale: [1.12, 0.95, 1.14] }); fringe(k, c, 6, 0.95, 0.3);
  const nape = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.6, 0.95, 26, 1, true, 0.9, Math.PI * 2 - 1.8), k.mat(c, { side: THREE.DoubleSide })); k.add(nape, 'Shaggy Bowl', [0, 4.3, 0]);
  k.box('Shaggy Back Flap', 1.15, 0.5, 0.2, c, [0, 3.95, -0.58]);
};

// ═════════════ Update 1.7 part 3: quality pass (checked with a software renderer) ═════════════
const jitter = (i: number) => (((i * 2654435761) >>> 0) % 997) / 997; // deterministic 0..1
/** One hair strand: a tapered, leaning ellipsoid hanging from (x, topY, z). */
const strand = (k: Kit, c: ColorLike, x: number, topY: number, z: number, len: number, w = 0.13, lean = 0, fwd = 0) => {
  // Low-poly ellipsoids: a hairstyle uses dozens of strands per player, so each one stays cheap.
  const m = k.add(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), k.mat(c)), 'Hair Strand', [x + Math.sin(lean) * len * 0.5, topY - len / 2, z + Math.sin(fwd) * len * 0.5]);
  m.scale.set(w, len / 2, w * 0.9); m.rotation.z = lean; m.rotation.x = fwd; return m;
};
const hairTip = (k: Kit, c: ColorLike, x: number, y: number, z: number, w: number, h: number) => { const m = k.add(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), k.mat(c)), 'Hair Tip', [x, y, z]); m.scale.set(w, h, w * 0.9); return m; };
/** Fills the back and crown of the head so hair has real volume instead of flat slabs. */
const hairMass = (k: Kit, c: ColorLike, o: { crown?: number; backY?: number } = {}) => {
  hairCap(k, c, { scale: [1.09, 0.88, 1.11] });
  k.sph('Hair Back Mass', 0.62, c, [0, o.backY ?? 4.55, -0.2], [1.02, 0.95, 0.78]);
  k.sph('Hair Crown Mass', 0.5, shade(c, 1.05), [0, 5.0 + (o.crown ?? 0), -0.05], [1.1, 0.6, 1.1]);
};
/** Hair hanging down the back: overlapping strands in two rows with natural length variation. */
const backCurtain = (k: Kit, c: ColorLike, count: number, len: number, o: { taper?: boolean; tip?: ColorLike; vary?: number; z?: number; spread?: number } = {}) => {
  const spread = o.spread ?? 0.58; const vary = o.vary ?? 0.28;
  for (let row = 0; row < 2; row += 1) for (let i = 0; i < count; i += 1) {
    const x = -spread + (i + row * 0.5) * ((spread * 2) / count); const l = len * (1 - vary / 2 + vary * jitter(i + row * 13)) * (row ? 0.92 : 1);
    strand(k, row ? shade(c, 0.92) : c, x, 4.62, (o.z ?? -0.46) - row * 0.1, l, 0.12 + (o.taper ? 0 : 0.015), (jitter(i * 3) - 0.5) * 0.08);
    if (o.tip) hairTip(k, o.tip, x, 4.62 - l + 0.08, (o.z ?? -0.46) - row * 0.1, 0.115, 0.14);
  }
};
const sideLocks = (k: Kit, c: ColorLike, len: number, o: { z?: number; x?: number; tip?: ColorLike } = {}) => {
  for (const s of [-1, 1]) for (let i = 0; i < 2; i += 1) {
    strand(k, c, s * ((o.x ?? 0.58) + i * 0.02), 4.7, (o.z ?? 0.1) + i * 0.12, len * (i ? 0.8 : 1), 0.1, s * 0.03);
    if (o.tip) hairTip(k, o.tip, s * ((o.x ?? 0.58) + i * 0.02), 4.7 - len * (i ? 0.8 : 1) + 0.06, (o.z ?? 0.1) + i * 0.12, 0.095, 0.13);
  }
};
/** Short bangs along the hairline: tapered points that stop above the eyes. */
const bangs = (k: Kit, c: ColorLike, count = 8, width = 1.0, drop = 0.22, sweep = 0) => {
  for (let i = 0; i < count; i += 1) {
    const x = -width / 2 + (i * width) / (count - 1); const d = drop * (0.8 + 0.4 * jitter(i + 5));
    k.cone('Hair Bang', 0.075, d, c, [x + sweep * (i - count / 2) * 0.02, 4.97 - d / 2, 0.55], [Math.PI + 0.12, 0, (i - count / 2) * 0.05 + sweep * 0.2], 5);
  }
};

HAIR['hair-lunar-rabbit'] = (k, c) => { hairMass(k, c); bangs(k, c, 9, 1.02, 0.24); backCurtain(k, c, 11, 2.3, { vary: 0.15 }); sideLocks(k, c, 1.5); };
HAIR['hair-shrine-maiden'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 9, 1.02, 0.24); backCurtain(k, c, 11, 2.1, { vary: 0.16, tip: '#5b3a88' });
  for (const s of [-1, 1]) { strand(k, c, s * 0.62, 4.75, 0.28, 1.15, 0.12); k.cyl('Reimu Sidelock Wrap', 0.15, 0.15, 0.3, '#d02a35', [s * 0.62, 4.45, 0.28], undefined, 12); k.cyl('Reimu Sidelock Frill', 0.21, 0.16, 0.1, white, [s * 0.62, 4.22, 0.28], undefined, 12); }
};
HAIR['hair-scene'] = (k, c) => {
  hairMass(k, c); k.cone('Scene Sweep', 0.28, 0.6, c, [0.22, 4.96, 0.42], [1.9, 0, -0.9], 5); k.cone('Scene Sweep', 0.22, 0.5, shade(c, 1.1), [-0.05, 4.97, 0.48], [1.8, 0, -0.7], 5);
  backCurtain(k, c, 9, 1.0, { taper: true, vary: 0.5 }); sideLocks(k, c, 1.0); k.box('Scene Streak', 0.12, 0.7, 0.08, '#e84fa0', [-0.32, 4.6, 0.58], [0.1, 0, 0.1]);
};
HAIR['hair-ruru'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 9, 1.02, 0.24); const green = '#9ab88a';
  backCurtain(k, c, 10, 0.85, { vary: 0.12 }); for (let i = 0; i < 10; i += 1) strand(k, green, -0.55 + i * 0.122, 3.95, -0.5, 0.45, 0.12);
  for (const s of [-1, 1]) { strand(k, c, s * 0.6, 4.7, 0.12, 0.85, 0.11); strand(k, green, s * 0.6, 3.95, 0.12, 0.4, 0.11); }
  k.box('Ruru Zigzag Clip', 0.1, 0.34, 0.05, '#17191c', [0.5, 5.05, 0.3], [0, 0, 0.7]); k.box('Ruru Zigzag Clip 2', 0.1, 0.24, 0.05, '#17191c', [0.62, 4.95, 0.3], [0, 0, -0.5]);
};
HAIR['hair-shaggy'] = (k, c) => {
  hairMass(k, c, { crown: 0.05 }); bangs(k, c, 8, 1.0, 0.24);
  for (let i = 0; i < 20; i += 1) { const a = (i / 20) * Math.PI * 2; if (Math.cos(a) > 0.35 && Math.abs(Math.sin(a)) < 0.5) continue; strand(k, c, Math.sin(a) * 0.6, 4.75, Math.cos(a) * 0.6, 0.55 + 0.4 * jitter(i), 0.13, (jitter(i + 3) - 0.5) * 0.3); }
};
HAIR['hair-mullet'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 8, 1.0, 0.22); for (const s of [-1, 1]) strand(k, c, s * 0.58, 4.7, 0.05, 0.5, 0.11);
  for (let i = 0; i < 9; i += 1) strand(k, c, -0.5 + i * 0.125, 4.4, -0.56, 1.5 - Math.abs(i - 4) * 0.12, 0.12, 0);
};
HAIR['hair-mint-ice-cream'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 8, 1.0, 0.22); backCurtain(k, c, 9, 1.0, { vary: 0.4 }); sideLocks(k, c, 0.8);
  k.cone('Chocolate Cone', 0.28, 0.9, '#6b4126', [0.02, 5.8, 0], [0, 0, -0.08], 14); k.torus('Cone Ring', 0.26, 0.05, '#4a2c18', [0.01, 5.38, 0], [Math.PI / 2, 0, 0]);
};
HAIR['hair-brown-scene'] = (k, c) => {
  hairMass(k, c); k.cone('Scene Sweep', 0.3, 0.65, c, [0.2, 4.97, 0.42], [1.9, 0, -0.9], 5); k.cone('Scene Sweep', 0.24, 0.5, shade(c, 1.12), [-0.1, 4.98, 0.48], [1.8, 0, -0.75], 5);
  backCurtain(k, c, 10, 1.25, { taper: true, vary: 0.55 }); sideLocks(k, c, 1.5);
  for (let i = 0; i < 7; i += 1) k.cone('Scene Spike', 0.1, 0.5, c, [-0.5 + i * 0.17, 5.2, -0.1 + (i % 2) * 0.12], [(i % 2) * 0.4 - 0.2, 0, (i - 3) * 0.12], 4);
};
HAIR['hair-americas-sweetheart'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 7, 0.96, 0.22); k.sph('Sweetheart Top Pile', 0.5, c, [0, 5.32, -0.1], [1.1, 0.75, 1]); backCurtain(k, c, 11, 2.35, { vary: 0.1 }); sideLocks(k, c, 1.2);
  k.sph('Sweetheart Clip', 0.1, '#d62f45', [0.4, 5.45, 0.1]); k.sph('Sweetheart Clip Center', 0.04, '#ffffff', [0.4, 5.47, 0.19]); k.sph('Sweetheart Bow', 0.08, '#2a2f4a', [-0.45, 5.4, 0.1], [1.5, 0.8, 0.8]);
};
HAIR['hair-father-time'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 6, 0.9, 0.2); backCurtain(k, c, 10, 1.9, { vary: 0.2 }); sideLocks(k, c, 1.1, { z: 0.0 });
  for (const s of [-1, 1]) { k.box('Father Time Eyebrow', 0.28, 0.07, 0.07, c, [s * 0.2, 4.72, 0.54]); k.box('Father Time Mustache', 0.3, 0.1, 0.09, c, [s * 0.14, 4.3, 0.55], [0, 0, -s * 0.2]); }
  for (let i = 0; i < 9; i += 1) { const x = -0.32 + i * 0.08; const len = 1.3 - Math.abs(i - 4) * 0.12 + jitter(i) * 0.2; strand(k, c, x, 4.2, 0.46 - Math.abs(i - 4) * 0.02, len, 0.12, 0); }
  k.sph('Father Time Beard Top', 0.44, c, [0, 4.1, 0.38], [1, 0.45, 0.55]);
};
HAIR['hair-ice-prince-horns'] = (k, c) => { hairMass(k, c); bangs(k, c, 8, 1.0, 0.22, 1); backCurtain(k, c, 9, 0.95, { vary: 0.35 }); sideLocks(k, c, 0.8); antlers(k, '#e9d6cc', true); };
HAIR['hair-ice-princess'] = (k, c) => { hairMass(k, c); bangs(k, c, 8, 1.0, 0.22, -1); backCurtain(k, c, 9, 1.35, { vary: 0.3 }); sideLocks(k, c, 1.0); antlers(k, '#c9ced1', false); };
HAIR['hair-larpblox-girl-bun'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 8, 1.0, 0.22); backCurtain(k, c, 9, 0.95, { taper: true }); sideLocks(k, c, 0.9);
  k.sph('Girl Bun', 0.42, c, [0, 5.5, -0.12]); k.sph('Girl Bun Swirl', 0.3, shade(c, 1.12), [0, 5.6, -0.02], [1, 0.8, 1]);
  for (const s of [-1, 1]) k.cone('Girl Bun Ear Lock', 0.13, 0.46, shade(c, 1.1), [s * 0.22, 5.85, -0.1], [0, 0, -s * 0.2], 4);
};
HAIR['hair-animazing'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 9, 1.04, 0.24, 1); backCurtain(k, c, 9, 0.9, { vary: 0.4, tip: '#8a4fc7' }); sideLocks(k, c, 1.25, { tip: '#8a4fc7', z: 0.25 });
};
HAIR['hair-bacon'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 7, 0.96, 0.22); backCurtain(k, c, 8, 0.7, { vary: 0.5 });
  for (let i = 0; i < 6; i += 1) k.box('Bacon Top Strip', 0.12, 0.08, 0.95, i % 2 ? '#a8651c' : c, [-0.34 + i * 0.136, 5.36, 0], [0, 0, (i - 2.5) * 0.1]);
  for (let i = 0; i < 8; i += 1) k.box('Bacon Stripe', 0.16, 0.05, 0.12, '#a8651c', [-0.5 + i * 0.14, 4.9 + (i % 2) * 0.1, 0.55]);
};
HAIR['hair-powdered-wig'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 6, 0.9, 0.2); k.cyl('Wig Top Roll', 0.18, 0.18, 1.0, shade(c, 0.97), [0, 5.38, 0.1], [0, 0, Math.PI / 2], 14);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) k.cyl('Wig Side Curl', 0.17, 0.17, 0.36, shade(c, 0.95), [s * 0.66, 4.62 - i * 0.32, -0.05], [Math.PI / 2, 0, 0], 14);
  for (let i = 0; i < 5; i += 1) k.sph('Wig Back Curl', 0.2, c, [-0.4 + i * 0.2, 4.1, -0.62]);
};
HAIR['hair-bacon-eggs'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 8, 1.0, 0.22); backCurtain(k, c, 10, 1.7, { taper: true, vary: 0.45 }); sideLocks(k, c, 1.1);
  for (const s of [-1, 1]) k.sph('Bacon Bow Loop', 0.24, '#b5503a', [s * 0.28, 5.36, 0.0], [1.2, 0.55, 0.5]).rotation.z = s * 0.3;
  k.sph('Bacon Bow Knot', 0.09, '#8c3a28', [0, 5.36, 0]); k.sph('Fried Egg White', 0.19, '#fbfbf6', [0, 5.45, 0.02], [1.2, 0.3, 1]); k.sph('Fried Egg Yolk', 0.08, '#f0a31c', [0, 5.52, 0.02]);
};
HAIR['hair-black-red'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 9, 1.04, 0.24, 1); backCurtain(k, c, 11, 2.0, { vary: 0.1 }); sideLocks(k, c, 1.2);
  const band = k.torus('Red Hair Band', 0.58, 0.05, '#d3202a', [0, 5.0, 0], [Math.PI / 2 - 0.35, 0, 0]); band.scale.set(1.08, 1.1, 1);
};
HAIR['hair-miku'] = (k, c) => {
  hairMass(k, c); bangs(k, c, 9, 1.04, 0.24); backCurtain(k, c, 9, 0.95, { vary: 0.2 });
  for (const s of [-1, 1]) {
    k.tube('Miku Twin Tail', [[s * 0.68, 4.95, -0.05], [s * 0.98, 4.2, -0.1], [s * 1.1, 3.0, -0.14], [s * 1.0, 1.4, -0.1]], 0.23, c, 22); k.cone('Miku Twin Tail Tip', 0.23, 0.6, c, [s * 1.0, 1.0, -0.1], [Math.PI, 0, 0], 10);
    k.box('Miku Headphone Clip', 0.14, 0.34, 0.14, '#1b1b22', [s * 0.62, 5.08, 0.02], [0, 0, s * 0.35]); k.box('Miku Clip Red', 0.15, 0.1, 0.15, '#b3202b', [s * 0.7, 5.28, 0.02], [0, 0, s * 0.35]);
  }
};
HAIR['hair-wig-keep'] = () => undefined; delete HAIR['hair-wig-keep'];

// ───── hats: fixes found by looking at renders ─────
HATS['hat-dice'] = (k, c) => {
  // Faces of the flared crown sit at distance d(y) from the centre; pips are placed exactly on them.
  const face = (y: number) => 0.28 + ((y - 5.0) / 0.8) * 0.13;
  k.cyl('Dice Crown', 0.58, 0.4, 0.8, c, [0, 5.4, 0], [0, Math.PI / 4, 0], 4); k.box('Dice Brim', 1.6, 0.05, 1.6, c, [0, 5.02, 0]);
  const pip = (lx: number, y: number, side: 'f' | 'b' | 'l' | 'r') => { const d = face(y) + 0.012; const p: Vec3 = side === 'f' ? [lx, y, d] : side === 'b' ? [lx, y, -d] : side === 'l' ? [-d, y, lx] : [d, y, lx]; const m = k.sph('Dice Pip', 0.075, white, p, [1, 1.3, 0.22]); m.rotation.y = side === 'l' || side === 'r' ? Math.PI / 2 : 0; };
  pip(-0.14, 5.62, 'f'); pip(0, 5.4, 'f'); pip(0.14, 5.18, 'f');
  pip(-0.12, 5.55, 'r'); pip(0.12, 5.25, 'r'); pip(-0.12, 5.55, 'l'); pip(0.12, 5.55, 'l'); pip(0, 5.4, 'l'); pip(-0.12, 5.25, 'l'); pip(0.12, 5.25, 'l');
  pip(-0.1, 5.5, 'b'); pip(0.1, 5.3, 'b');
};
HATS['hat-clockwork-shades'] = (k, c) => {
  const gloss = { roughness: 0.2, metalness: 0.2 };
  k.box('Shades Frame Top', 1.04, 0.07, 0.1, c, [0, 4.69, 0.5], undefined, gloss);
  for (const s of [-1, 1]) {
    k.box('Shades Lens', 0.48, 0.28, 0.07, c, [s * 0.26, 4.55, 0.51], [0, -s * 0.18, 0], gloss);
    k.box('Shades Temple', 0.06, 0.07, 0.95, c, [s * 0.53, 4.62, 0.02], [0, 0, 0], gloss);
    k.box('Shades Hinge', 0.09, 0.1, 0.1, shade(c, 1.6), [s * 0.52, 4.63, 0.5]);
  }
  k.box('Shades Bridge', 0.16, 0.08, 0.08, c, [0, 4.64, 0.52]); pic(k, 'Shades Brand', 0.3, 0.07, [0.27, 4.46, 0.55], (g, w, h) => { g.fillStyle = '#e8e8e8'; g.font = `${h * 0.9}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('clockwork', w / 2, h / 2); });
};
HATS['hat-pot'] = (k, c) => {
  k.cyl('Tin Pot Body', 0.5, 0.5, 0.58, c, [0, 5.29, 0], undefined, 12, { metalness: 0.35, roughness: 0.45 }); k.cyl('Tin Pot Rim', 0.58, 0.58, 0.07, shade(c, 0.85), [0, 5.0, 0], undefined, 12, { metalness: 0.35, roughness: 0.45 });
  k.cyl('Tin Pot Top', 0.43, 0.5, 0.05, shade(c, 1.1), [0, 5.6, 0], undefined, 12);
  k.rbox('Tin Pot Handle', 1.0, 0.1, 0.22, shade(c, 0.72), [-1.0, 5.32, 0], [0, 0, 0.06], 0.04); k.cyl('Tin Pot Handle Hole', 0.045, 0.045, 0.12, '#2a2c2e', [-1.38, 5.33, 0], [Math.PI / 2, 0, 0], 10);
  k.box('Tin Pot Handle Joint', 0.16, 0.26, 0.26, shade(c, 0.72), [-0.56, 5.3, 0]);
};
HATS['hat-shrine-bow'] = (k, c) => {
  const bow = new THREE.Group(); bow.position.set(0, 5.18, -0.42); bow.rotation.x = -0.2; k.root.add(bow); const b = makeKit(bow);
  for (const s of [-1, 1]) {
    b.sph('Reimu Bow Wing', 0.4, c, [s * 0.5, 0, 0], [1.25, 0.9, 0.18]).rotation.z = s * 0.1;
    const frill = b.torus('Reimu Bow Frill', 0.4, 0.045, white, [s * 0.5, 0, 0]); frill.scale.set(1.25, 0.9, 0.5);
    for (let i = 0; i < 4; i += 1) b.box('Reimu Bow Zigzag', 0.08, 0.025, 0.02, white, [s * (0.3 + i * 0.1), (i % 2 ? 0.07 : -0.07), 0.07], [0, 0, i % 2 ? 0.6 : -0.6]);
    b.box('Reimu Bow Tail', 0.24, 0.62, 0.03, c, [s * 0.14, -0.5, -0.02], [0, 0, s * 0.16]); b.box('Reimu Bow Tail Frill', 0.04, 0.62, 0.035, white, [s * 0.25, -0.5, -0.02], [0, 0, s * 0.16]);
  }
  b.sph('Reimu Bow Knot', 0.14, shade(c, 0.85), [0, 0, 0.02], [1, 0.9, 0.9]);
};
HATS['hat-floppy-bow'] = (k, c) => {
  k.dome('Floppy Crown', 0.56, c, [0, 5.0, 0], [1.1, 0.62, 1.1], Math.PI * 0.62);
  const brim = k.cyl('Floppy Brim', 1.0, 1.0, 0.05, c, [0, 5.03, 0.04], [0.06, 0, 0.05], 32); brim.scale.z = 0.85;
  k.torus('Floppy Brim Edge', 0.98, 0.03, shade(c, 0.85), [0, 5.04, 0.04], [Math.PI / 2 + 0.06, 0, 0]).scale.y = 0.85;
  const green = '#1f6b2f';
  for (const s of [-1, 1]) k.tube('Floppy Ribbon Strap', [[s * 0.55, 5.0, 0.04], [s * 0.62, 4.55, 0.12], [s * 0.52, 4.1, 0.34], [s * 0.22, 3.9, 0.58]], 0.035, green, 22);
  for (const s of [-1, 1]) { k.sph('Floppy Bow Loop', 0.27, green, [s * 0.3, 3.88, 0.6], [1, 0.62, 0.28]).rotation.z = s * 0.35; k.box('Floppy Bow Tail', 0.15, 0.7, 0.04, green, [s * 0.1, 3.5, 0.6], [0, 0, s * 0.18]); }
  k.sph('Floppy Bow Knot', 0.1, shade(green, 0.8), [0, 3.88, 0.62]);
};
HATS['hat-hunter-snow-cap'] = (k, c) => {
  const fur = '#cdb98f';
  k.dome('Snow Cap Crown', 0.57, c, [0, 4.98, 0], [1.1, 1.05, 1.1], Math.PI * 0.58);
  k.cyl('Snow Cap Fur Band', 0.62, 0.64, 0.3, fur, [0, 5.03, 0], undefined, 24);
  for (let i = 0; i < 22; i += 1) { const a = (i / 22) * Math.PI * 2; k.sph('Snow Cap Fur Tuft', 0.11, i % 2 ? shade(fur, 0.9) : fur, [Math.sin(a) * 0.63, 5.03 + (i % 3) * 0.05, Math.cos(a) * 0.63], [1, 1.3, 1]); }
  for (const s of [-1, 1]) { k.rbox('Snow Cap Flap', 0.34, 0.7, 0.2, fur, [s * 0.6, 4.55, 0.02], [0, 0, s * 0.12], 0.08); for (let i = 0; i < 3; i += 1) k.sph('Flap Fur', 0.1, shade(fur, 0.92), [s * 0.62, 4.28 - i * 0.06, 0.02 + (i - 1) * 0.1], [1, 1.2, 1]); }
  k.box('Snow Cap Chin Strap', 0.06, 0.06, 0.55, '#7a5a30', [0, 4.0, 0.3]);
};
HATS['hat-chessboard'] = (k, c) => {
  const board = new THREE.Group(); board.position.set(0, 5.12, 0); board.rotation.x = -0.1; k.root.add(board); const b = makeKit(board);
  b.box('Chessboard Base', 1.7, 0.1, 1.7, '#e9e9e9', [0, 0, 0]);
  b.picture('Chessboard Squares', 1.64, 1.64, 256, 256, (g, w, h) => { for (let x = 0; x < 8; x += 1) for (let y = 0; y < 8; y += 1) { g.fillStyle = (x + y) % 2 ? '#8a8a8a' : '#fafafa'; g.fillRect((x * w) / 8, (y * h) / 8, w / 8, h / 8); } }, [0, 0.055, 0], [-Math.PI / 2, 0, 0]);
  const piece = (x: number, z: number, color: string, kind: 'king' | 'rook' | 'pawn' | 'knight') => {
    b.cyl('Chess Base', 0.13, 0.15, 0.08, color, [x, 0.09, z]); b.cyl('Chess Body', 0.08, 0.13, kind === 'pawn' ? 0.28 : 0.5, color, [x, kind === 'pawn' ? 0.27 : 0.36, z]);
    if (kind === 'king') { b.box('Chess Cross V', 0.05, 0.2, 0.05, color, [x, 0.78, z]); b.box('Chess Cross H', 0.15, 0.05, 0.05, color, [x, 0.8, z]); b.sph('Chess Crown', 0.1, color, [x, 0.66, z]); }
    else if (kind === 'rook') b.box('Chess Rook Top', 0.22, 0.13, 0.22, color, [x, 0.68, z]); else if (kind === 'knight') b.sph('Chess Horse Head', 0.13, color, [x + 0.05, 0.72, z], [1.2, 1.1, 0.8]); else b.sph('Chess Pawn Head', 0.1, color, [x, 0.46, z]);
  };
  piece(-0.55, -0.5, '#f2f2f2', 'rook'); piece(0.55, -0.55, '#f2f2f2', 'king'); piece(-0.1, 0.1, '#202226', 'king'); piece(0.45, 0.3, '#202226', 'pawn'); piece(-0.6, 0.55, '#f2f2f2', 'knight'); piece(0.6, 0.6, '#f2f2f2', 'rook'); piece(-0.5, -0.1, '#202226', 'pawn');
  void c;
};
HATS['hat-pirate'] = (k, c) => {
  k.dome('Tricorn Crown', 0.56, c, [0, 4.99, 0], [1.05, 0.9, 1.05], Math.PI * 0.55);
  // Three brim panels folded up around the crown.
  for (const [i, ang] of [0, Math.PI * 2 / 3, -Math.PI * 2 / 3].entries()) {
    const g = new THREE.Group(); g.rotation.y = ang + (i === 0 ? 0 : 0); k.root.add(g); const p = makeKit(g);
    p.box('Tricorn Brim Panel', 1.05, 0.07, 0.62, c, [0, 5.14, 0.55], [-0.55, 0, 0]); p.box('Tricorn Brim Edge', 1.05, 0.05, 0.05, shade(c, 1.8), [0, 5.3, 0.77], [-0.55, 0, 0]);
  }
  k.torus('Tricorn Band', 0.58, 0.04, shade(c, 1.4), [0, 5.0, 0], [Math.PI / 2, 0, 0]);
  pic(k, 'Pirate Skull', 0.42, 0.42, [0, 5.2, 0.74], (g, w, h) => { g.fillStyle = '#e8e8e8'; g.beginPath(); g.arc(w / 2, h * 0.38, w * 0.26, 0, Math.PI * 2); g.fill(); g.fillRect(w * 0.36, h * 0.52, w * 0.28, h * 0.14); g.fillStyle = '#141416'; for (const x of [0.4, 0.6]) { g.beginPath(); g.arc(w * x, h * 0.38, w * 0.06, 0, Math.PI * 2); g.fill(); } g.strokeStyle = '#e8e8e8'; g.lineWidth = 7; g.beginPath(); g.moveTo(w * 0.15, h * 0.62); g.lineTo(w * 0.85, h * 0.92); g.moveTo(w * 0.85, h * 0.62); g.lineTo(w * 0.15, h * 0.92); g.stroke(); }, [-0.55, 0, 0]);
  k.tube('Pirate Feather', [[0.5, 5.2, 0.1], [0.72, 5.6, -0.05], [0.85, 6.0, -0.25]], 0.06, '#b8bcc0', 12); for (let i = 0; i < 6; i += 1) k.sph('Pirate Feather Fluff', 0.11, '#cfd2d6', [0.55 + i * 0.06, 5.3 + i * 0.13, 0.05 - i * 0.07], [1.2, 1.4, 0.6]);
};
HATS['hat-pizza-worker'] = (k, c) => {
  k.cyl('Toque Band', 0.5, 0.52, 0.3, c, [0, 5.15, 0], undefined, 24);
  for (let i = 0; i < 7; i += 1) { const a = (i / 7) * Math.PI * 2; k.cyl('Toque Pleat', 0.2, 0.17, 0.42, shade(c, i % 2 ? 0.95 : 1), [Math.sin(a) * 0.3, 5.5, Math.cos(a) * 0.3], [Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35], 12); }
  k.sph('Toque Puff', 0.62, c, [0, 5.78, 0], [1.05, 0.6, 1.05]);
  pic(k, 'Pizza Badge', 0.36, 0.3, [0, 5.14, 0.525], (g, w, h) => { g.fillStyle = '#c4281c'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.48, h * 0.46, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.4, h * 0.38, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#e8a33a'; g.beginPath(); g.moveTo(w * 0.5, h * 0.8); g.lineTo(w * 0.2, h * 0.28); g.lineTo(w * 0.8, h * 0.28); g.closePath(); g.fill(); });
};
HATS['hat-nurse'] = (k, c) => {
  // A folded boat-shaped cap: wide at the front and back, pinched at the sides.
  k.box('Nurse Cap Base', 0.9, 0.2, 0.7, c, [0, 5.08, 0]);
  k.box('Nurse Cap Front', 1.0, 0.36, 0.06, c, [0, 5.26, 0.4], [0.35, 0, 0]); k.box('Nurse Cap Back', 1.0, 0.36, 0.06, shade(c, 0.93), [0, 5.26, -0.4], [-0.35, 0, 0]);
  for (const s of [-1, 1]) k.cone('Nurse Cap Side Fold', 0.36, 0.34, shade(c, 0.97), [s * 0.5, 5.24, 0], [0, 0, -s * 1.15], 3);
  k.box('Nurse Cross V', 0.09, 0.26, 0.03, '#3a9a3a', [0, 5.26, 0.48], [0.35, 0, 0]); k.box('Nurse Cross H', 0.26, 0.09, 0.03, '#3a9a3a', [0, 5.26, 0.48], [0.35, 0, 0]);
};
HATS['hat-pink-princess'] = (k, c) => {
  k.cone('Party Cone', 0.5, 1.2, c, [0, 5.62, 0], undefined, 24); k.cyl('Party Cone Base', 0.64, 0.64, 0.08, white, [0, 5.02, 0], undefined, 28);
  k.tube('Party Streamer', [[0, 6.2, 0], [-0.25, 6.15, -0.1], [-0.55, 5.8, -0.1], [-0.6, 5.4, 0]], 0.07, '#d4177f', 16); k.sph('Party Streamer End', 1, '#d4177f', [-0.6, 5.32, 0], [0.16, 0.2, 0.06]);
};
HATS['hat-dominus-empyreus-2'] = (k, c) => {
  k.sph('Empyreus Hood', 0.62, c, [0, 4.8, -0.04], [1.02, 1.02, 1.08]); k.cone('Empyreus Hood Peak', 0.32, 0.6, c, [0, 5.4, -0.3], [-0.55, 0, 0], 12);
  k.sph('Empyreus Void', 0.5, '#050507', [0, 4.62, 0.3], [0.9, 0.78, 0.5]); k.torus('Empyreus Hood Rim', 0.5, 0.05, shade(c, 0.9), [0, 4.62, 0.52], undefined, Math.PI * 2).scale.set(0.9, 0.78, 1);
  for (const s of [-1, 1]) { k.cyl('Empyreus Disc', 0.3, 0.3, 0.16, '#8c9096', [s * 0.66, 4.45, 0.16], [0, 0, Math.PI / 2], 24, { metalness: 0.5, roughness: 0.4 }); k.cyl('Empyreus Disc Core', 0.18, 0.18, 0.18, '#2c2e32', [s * 0.68, 4.45, 0.16], [0, 0, Math.PI / 2], 20); }
  for (let i = 0; i < 7; i += 1) { const f = new THREE.Group(); f.position.set(0.5, 4.95, -0.3); f.rotation.z = -0.35 - i * 0.2; f.rotation.y = 0.35; k.root.add(f); const fk = makeKit(f); fk.sph('Empyreus Feather', 1, white, [0, 0.55 - i * 0.03, 0], [0.09, 0.62 - i * 0.04, 0.03]); }
};
HATS['hat-dominus-empyreus'] = (k, c) => {
  const gold = { metalness: 0.55, roughness: 0.28 };
  k.dome('Wingcrest Helm', 0.57, c, [0, 4.96, 0], [1.05, 1.05, 1.05], Math.PI * 0.56); k.torus('Wingcrest Trim', 0.575, 0.04, '#f1c232', [0, 4.97, 0], [Math.PI / 2, 0, 0], Math.PI * 2, gold);
  k.cone('Wingcrest Crest', 0.15, 0.85, '#f1c232', [0, 5.75, -0.05], [-0.15, 0, 0], 12, gold);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i += 1) { const f = new THREE.Group(); f.position.set(s * 0.5, 5.05, -0.15); f.rotation.z = -s * (0.55 + i * 0.22); f.rotation.y = s * 0.3; k.root.add(f); const fk = makeKit(f); fk.box('Wingcrest Feather', 0.16, 0.85 - i * 0.08, 0.04, i % 2 ? '#f1c232' : '#d99a1e', [0, 0.45, 0], undefined, gold); }
  k.sph('Wingcrest Gem', 0.11, '#35e0ff', [0, 5.18, 0.53], undefined, { emissive: '#0aa7c4', emissiveIntensity: 1.2 });
};
HATS['hat-larpblox-visor'] = (k, c) => {
  k.cyl('Visor Band', 0.53, 0.53, 0.16, '#7752a5', [0, 4.95, 0], undefined, 24); const brim = k.cyl('Visor Brim', 0.55, 0.55, 0.04, c, [0, 4.94, 0.45], [0.08, 0, 0], 24); brim.scale.set(1.0, 1, 0.9);
  pic(k, 'Visor Mark', 0.2, 0.2, [0, 4.96, 0.535], (g, w, h) => larpbloxMark(g, w, h, '#ffffff', '#7752a5'));
};
HATS['hat-imperial-shako'] = (k, c) => {
  k.cyl('Shako Crown', 0.46, 0.47, 0.9, c, [0, 5.45, 0], undefined, 24); k.cyl('Shako Top', 0.5, 0.5, 0.05, shade(c, 1.4), [0, 5.9, 0], undefined, 24);
  k.cyl('Shako Gold Band', 0.485, 0.485, 0.1, '#d9a62e', [0, 5.1, 0], undefined, 24, { metalness: 0.5, roughness: 0.35 }); k.cyl('Shako Peak', 0.5, 0.5, 0.035, c, [0, 5.0, 0.42], [0.1, 0, 0], 20).scale.set(1.05, 1, 0.85);
  k.sph('Shako Plume', 0.36, '#a8161c', [-0.12, 6.25, 0.2], [0.55, 1.5, 0.45]).rotation.z = 0.15; k.sph('Shako Cockade', 0.08, '#d9a62e', [-0.12, 5.8, 0.46]);
};
HATS['hat-installation-wizard'] = (k, c) => {
  k.cyl('Wizard Disc Brim', 0.95, 0.95, 0.035, '#f1f6ff', [0, 5.02, 0], undefined, 36); k.torus('Wizard Disc Edge', 0.95, 0.02, '#f08ad8', [0, 5.02, 0], [Math.PI / 2, 0, 0]); k.cyl('Wizard Band', 0.42, 0.47, 0.16, '#8f6bd6', [0, 5.13, 0], undefined, 24);
  k.cone('Wizard Cone', 0.46, 1.35, c, [0.06, 5.85, -0.04], [-0.2, 0, 0.16], 20);
  for (let i = 0; i < 7; i += 1) k.sph('Wizard Star', 0.04, '#ffffff', [Math.sin(i * 1.9) * 0.22 + 0.06, 5.4 + (i % 4) * 0.2, Math.cos(i * 1.9) * 0.22 - 0.05], undefined, { emissive: '#ffffff', emissiveIntensity: 0.6 });
  k.box('Floppy Disk Body', 0.38, 0.38, 0.045, '#1f58b8', [0.05, 5.3, 0.5], [-0.15, 0, 0.12]); k.box('Floppy Disk Shutter', 0.19, 0.14, 0.05, '#c9d0d8', [0.06, 5.44, 0.51], [-0.15, 0, 0.12]); k.box('Floppy Disk Label', 0.27, 0.19, 0.05, '#f2f2ee', [0.04, 5.2, 0.51], [-0.15, 0, 0.12]);
};

// ───── front / back / waist items: larger and bolder so they read on the body ─────
BODY['front-lapel-rose'] = (k) => {
  k.tube('Rose Stem', [[0.66, 3.05, 0.53], [0.62, 3.4, 0.56], [0.58, 3.66, 0.58]], 0.035, '#2e7d32', 8);
  k.sph('Rose Bloom', 0.2, '#c4122f', [0.58, 3.78, 0.6], [1, 1, 0.8]);
  for (let i = 0; i < 5; i += 1) { const a = (i / 5) * Math.PI * 2; k.sph('Rose Petal', 0.12, '#e0314b', [0.58 + Math.cos(a) * 0.15, 3.78 + Math.sin(a) * 0.15, 0.64], [1, 1, 0.6]); }
  k.sph('Rose Heart', 0.08, '#8d0b20', [0.58, 3.78, 0.7]); k.sph('Rose Leaf', 0.11, '#2e7d32', [0.76, 3.4, 0.56], [1.8, 0.5, 0.4]).rotation.z = 0.5;
};
BODY['front-larpblox-pin'] = (k) => { k.cyl('Pin Base', 0.22, 0.22, 0.05, '#2a2336', [0.6, 3.6, 0.52], [Math.PI / 2, 0, 0], 22); k.picture('Pin Mark', 0.34, 0.34, 96, 96, (g, w, h) => larpbloxMark(g, w, h), [0.6, 3.6, 0.56]); };
BODY['front-golden-pocket-watch'] = (k) => {
  k.tube('Watch Chain', [[0.18, 3.62, 0.52], [0.36, 3.3, 0.58], [0.66, 3.05, 0.58], [0.74, 2.9, 0.58]], 0.03, '#e3bd39', 14, GOLD);
  k.cyl('Watch Case', 0.3, 0.3, 0.1, '#e3bd39', [0.74, 2.6, 0.6], [Math.PI / 2, 0, 0], 24, GOLD); k.torus('Watch Rim', 0.3, 0.04, '#f4d35e', [0.74, 2.6, 0.66], undefined, Math.PI * 2, GOLD);
  k.picture('Watch Face', 0.48, 0.48, 96, 96, (g, w, h) => { g.fillStyle = '#fbf7e8'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 3; for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(w / 2 + Math.sin(a) * w * 0.38, h / 2 - Math.cos(a) * w * 0.38); g.lineTo(w / 2 + Math.sin(a) * w * 0.45, h / 2 - Math.cos(a) * w * 0.45); g.stroke(); } g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2, h * 0.2); g.stroke(); g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w * 0.68, h * 0.58); g.stroke(); }, [0.74, 2.6, 0.68]);
  k.sph('Watch Crown', 0.07, '#f4d35e', [0.74, 2.92, 0.6]);
};
BODY['front-pocket'] = (k) => {
  k.rbox('Chest Pocket', 0.7, 0.78, 0.05, '#3c5a8a', [0.52, 3.3, 0.53], undefined, 0.03); k.box('Pocket Flap Stitch', 0.7, 0.06, 0.055, '#9db4d8', [0.52, 3.64, 0.56]);
  k.cyl('Pocket Pen', 0.035, 0.035, 0.5, '#c4281c', [0.64, 3.62, 0.56]); k.cyl('Pocket Pen Clip', 0.016, 0.016, 0.22, '#d9d9d9', [0.69, 3.62, 0.59]);
};
BODY['front-sword-prop'] = (k) => {
  k.box('Sword Prop Blade', 0.3, 0.07, 2.4, '#d9dfe3', [0, 3.15, -0.3], undefined, STEEL); k.cone('Sword Prop Tip', 0.15, 0.4, '#d9dfe3', [0, 3.15, -1.7], [-Math.PI / 2, 0, 0], 4, STEEL); k.box('Sword Prop Fuller', 0.07, 0.08, 1.9, '#9aa3a9', [0, 3.15, -0.3]);
  k.box('Sword Prop Guard', 1.2, 0.16, 0.16, '#e3bd39', [0, 3.15, 0.72], undefined, GOLD); k.cyl('Sword Prop Grip', 0.09, 0.09, 0.62, '#3a2a1e', [0, 3.15, 1.1], [Math.PI / 2, 0, 0]); k.sph('Sword Prop Pommel', 0.14, '#e3bd39', [0, 3.15, 1.46], undefined, GOLD);
  k.sph('Sword Prop Wound', 0.16, '#7a0f18', [0, 3.15, 0.52], [1.2, 1.2, 0.3]);
};
BODY['front-rich-bill'] = (k) => {
  k.rbox('Larpbux Bill', 1.7, 0.9, 0.04, '#d4a62a', [0, 3.0, 0.54], [0, 0, 0.06], 0.02).material = k.mat('#d4a62a', GOLD);
  k.picture('Larpbux Bill Print', 1.62, 0.84, 256, 124, (g, w, h) => { const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#f6dc7a'); grad.addColorStop(0.5, '#e3b93a'); grad.addColorStop(1, '#b98a1e'); g.fillStyle = grad; g.fillRect(0, 0, w, h); g.strokeStyle = '#7a5a10'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#7a5a10'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 54px Arial'; g.fillText('L$ 1000', w / 2, h * 0.45); g.font = 'bold 16px Arial'; g.fillText('LARPBUX  *  IHAVEMONEYANDWANTTOFLEX', w / 2, h * 0.82); }, [0, 3.0, 0.57], [0, 0, 0.06]);
};
BODY['back-guitar'] = (k, c) => {
  const g = new THREE.Group(); g.name = 'Catalog Guitar'; g.position.set(0, 2.9, -0.85); g.rotation.z = -0.5; k.root.add(g); const sub = makeKit(g);
  sub.sph('Guitar Lower Bout', 0.62, c, [0, -0.25, 0], [1, 1.05, 0.28]); sub.sph('Guitar Upper Bout', 0.46, c, [0, 0.5, 0], [1, 0.95, 0.28]); sub.sph('Guitar Waist', 0.3, c, [0, 0.12, 0], [1, 1, 0.26]);
  sub.cyl('Guitar Soundhole', 0.2, 0.2, 0.06, '#1a120c', [0, 0.05, 0.17], [Math.PI / 2, 0, 0], 20); sub.box('Guitar Bridge', 0.5, 0.08, 0.06, '#3a2a1e', [0, -0.55, 0.17]);
  sub.box('Guitar Neck', 0.2, 1.6, 0.12, '#5a3a22', [0, 1.55, 0]); sub.box('Guitar Fretboard', 0.17, 1.4, 0.04, '#1a120c', [0, 1.5, 0.08]); sub.box('Guitar Headstock', 0.28, 0.42, 0.1, '#3a2a1e', [0, 2.55, 0]);
  for (let i = 0; i < 6; i += 1) sub.cyl('Guitar Tuner', 0.03, 0.03, 0.12, '#d9d9d9', [i < 3 ? -0.17 : 0.17, 2.45 + (i % 3) * 0.12, 0.0], [0, 0, Math.PI / 2], 8);
  sub.box('Guitar String Set', 0.1, 2.6, 0.02, '#e8e4d8', [0, 0.95, 0.19]);
  k.tube('Guitar Strap', [[0.8, 3.95, 0.1], [0.2, 3.7, 0.55], [-0.3, 3.0, 0.55], [-0.9, 2.1, 0.1]], 0.05, '#3a2a1e', 18);
};
BODY['back-swordpack'] = (k) => {
  k.cyl('Swordpack Quiver', 0.42, 0.34, 1.4, '#4a3426', [0, 3.2, -0.82], [0.1, 0, 0], 16); k.torus('Swordpack Strap Ring', 0.4, 0.05, '#2a1d14', [0, 3.75, -0.8], [Math.PI / 2 + 0.1, 0, 0]);
  for (const [i, a] of [-0.6, -0.2, 0.2, 0.6].entries()) {
    const g = new THREE.Group(); g.position.set(a * 0.5, 3.75, -0.84); g.rotation.z = -a * 0.5; g.rotation.x = 0.1; k.root.add(g); const s = makeKit(g);
    s.box('Quiver Blade', 0.16, 1.5, 0.05, i % 2 ? '#c9d2d8' : '#e1e7ea', [0, 0.95, 0], undefined, STEEL); s.cone('Quiver Blade Tip', 0.08, 0.26, '#e1e7ea', [0, 1.8, 0], undefined, 4, STEEL);
    s.box('Quiver Guard', 0.5, 0.1, 0.1, i % 2 ? '#e3bd39' : '#b32727', [0, 0.2, 0], undefined, GOLD); s.cyl('Quiver Grip', 0.055, 0.055, 0.36, '#3a2a1e', [0, 0.0, 0]);
  }
};
BODY['waist-belt'] = (k, c) => {
  skirt(k, 'Belt', 1.05, 1.05, 0.3, 2.1, c, 0.545); k.box('Belt Buckle', 0.46, 0.34, 0.07, '#e3bd39', [0, 2.1, 0.58], undefined, GOLD); k.box('Belt Buckle Hole', 0.22, 0.16, 0.08, '#3a2a1e', [0, 2.1, 0.59]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i += 1) k.cyl('Belt Hole', 0.025, 0.025, 0.04, '#241608', [s * (0.4 + i * 0.18), 2.1, 0.55], [Math.PI / 2, 0, 0], 8);
};


// ───────────── Update 1.8: Sword Fight on the Heights IV rewards ─────────────
HATS['hat-sfoth-top-hat'] = (k, c) => {
  k.cyl('SFOTH Hat Crown', 0.43, 0.47, 0.72, c, [0, 5.38, 0], undefined, 24);
  k.cyl('SFOTH Hat Marbling', 0.435, 0.475, 0.26, shade(c, 0.68), [0, 5.52, 0], undefined, 24);
  k.cyl('SFOTH Hat Top Rim', 0.455, 0.455, 0.05, shade(c, 1.15), [0, 5.75, 0], undefined, 24);
  k.cyl('SFOTH Hat Brim', 0.74, 0.74, 0.07, c, [0, 5.03, 0], undefined, 28);
  k.cyl('SFOTH Hat Gold Band', 0.49, 0.49, 0.14, '#e0b23a', [0, 5.13, 0], undefined, 24);
  for (const s of [-1, 1]) {
    const angle = s * 0.7;
    const dx = -Math.sin(angle); const dy = Math.cos(angle);
    k.box('SFOTH Hat Sword Blade', 0.075, 0.64, 0.04, '#f0d56a', [0, 5.42, 0.5], [0, 0, angle]);
    k.box('SFOTH Hat Sword Guard', 0.24, 0.05, 0.05, '#f0d56a', [-dx * 0.3, 5.42 - dy * 0.3, 0.5], [0, 0, angle]);
  }
};
HAIR['hair-illumina'] = (k, c) => {
  const pink = '#e7a6d6';
  hairMass(k, c);
  bangs(k, c, 9, 1.04, 0.26);
  backCurtain(k, c, 12, 2.0, { vary: 0.25, tip: pink });
  sideLocks(k, c, 1.1, { tip: pink });
  // Two big spiral ringlets: stacked rings that shrink toward the tip, alternating lavender and pink.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i += 1) {
      k.torus('Illumina Ringlet', 0.27 - i * 0.017, 0.085, i % 2 ? pink : shade(c, 1.06), [s * (0.8 + i * 0.012), 4.45 - i * 0.26, 0.28], [Math.PI / 2, 0, s * 0.12]);
    }
  }
};
BODY['back-sword-wings'] = (k, c) => {
  // Fire ring behind the shoulders, with four swords fanned out on each side.
  k.torus('Sword Wings Ring', 0.36, 0.07, '#ff9a2e', [0, 3.4, -0.62], [0, 0, 0], Math.PI * 2, { emissive: '#ff6a13', emissiveIntensity: 0.9 });
  k.torus('Sword Wings Ring Core', 0.36, 0.03, '#ffe97a', [0, 3.4, -0.63], [0, 0, 0], Math.PI * 2, { emissive: '#ffd45c', emissiveIntensity: 1 });
  const left: Array<[number, number, string, string]> = [[78, 2.0, '#5a1414', '#8a1c14'], [58, 2.3, '#b9c1c8', '#e0b23a'], [38, 2.5, '#6f93bd', '#f2f6ff'], [18, 2.2, '#eef3ff', '#dfe6f5']];
  const right: Array<[number, number, string, string]> = [[78, 2.1, '#18181d', '#6a1d3a'], [58, 1.4, '#9fe3ff', '#7fc8e8'], [38, 2.4, '#f2f4fa', '#e0b23a'], [18, 2.6, '#2f9e44', '#1c5a2a']];
  for (const [side, swords] of [[-1, left], [1, right]] as const) {
    for (const [degrees, length, blade, guard] of swords) {
      const theta = (degrees * Math.PI) / 180;
      const dir: Vec3 = [side * Math.sin(theta), Math.cos(theta), 0];
      const base: Vec3 = [side * 0.3, 3.4, -0.66];
      const at = (distance: number): Vec3 => [base[0] + dir[0] * distance, base[1] + dir[1] * distance, base[2]];
      const rot: Vec3 = [0, 0, -side * theta];
      k.box('Sword Wings Blade', 0.16, length, 0.05, blade, at(0.34 + length / 2), rot);
      k.box('Sword Wings Fuller', 0.05, length * 0.8, 0.065, shade(blade, 1.2), at(0.34 + length / 2), rot);
      k.box('Sword Wings Guard', 0.42, 0.07, 0.09, guard, at(0.3), rot);
      k.box('Sword Wings Grip', 0.07, 0.3, 0.07, '#3a2a22', at(0.12), rot);
      k.sph('Sword Wings Pommel', 0.07, guard, at(0));
    }
  }
};
