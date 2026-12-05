import * as THREE from 'three';

/**
 * Procedural 3D models for the Sword Fight on the Heights IV tools (version 2: bevelled blades, unique silhouettes,
 * glowing details). Swords use the engine's classic-sword frame: grip at the origin, blade pointing along +Y.
 * `userData.update(seconds)` on a model animates its glow (used for the weapon stand pickups).
 */
const mat = (color: number, extra: THREE.MeshPhongMaterialParameters = {}) => new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x888888, ...extra });
const glow = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); return m; };
const BEVEL = { bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 } as const;

function extrude(shape: THREE.Shape, depth: number): THREE.ExtrudeGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, ...BEVEL });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

/** A straight blade: flat base, parallel sides, angled tip. Optional serrations/flame teeth along the edges. */
function bladeShape(length: number, width: number, tip = 0.16, teeth = 0, toothDepth = 0.07): THREE.Shape {
  const shape = new THREE.Shape();
  const h = width / 2; const body = length * (1 - tip);
  shape.moveTo(-h, 0); shape.lineTo(h, 0);
  if (teeth > 0) {
    for (let i = 0; i < teeth; i += 1) {
      const y0 = (body * i) / teeth; const y1 = (body * (i + 1)) / teeth;
      shape.lineTo(h + toothDepth, y0 + (y1 - y0) * 0.55); shape.lineTo(h, y1);
    }
  } else shape.lineTo(h, body);
  shape.lineTo(0, length);
  if (teeth > 0) {
    for (let i = teeth - 1; i >= 0; i -= 1) {
      const y0 = (body * i) / teeth; const y1 = (body * (i + 1)) / teeth;
      shape.lineTo(-h, y1); shape.lineTo(-h - toothDepth, y0 + (y1 - y0) * 0.45);
    }
  } else shape.lineTo(-h, body);
  shape.closePath();
  return shape;
}

function heartShape(size: number): THREE.Shape {
  const s = size; const shape = new THREE.Shape();
  shape.moveTo(0, -0.9 * s);
  shape.bezierCurveTo(-1.1 * s, -0.15 * s, -1.0 * s, 0.85 * s, -0.5 * s, 0.85 * s);
  shape.bezierCurveTo(-0.2 * s, 0.85 * s, 0, 0.6 * s, 0, 0.45 * s);
  shape.bezierCurveTo(0, 0.6 * s, 0.2 * s, 0.85 * s, 0.5 * s, 0.85 * s);
  shape.bezierCurveTo(1.0 * s, 0.85 * s, 1.1 * s, -0.15 * s, 0, -0.9 * s);
  return shape;
}

function ghostShape(w: number, h: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(-w, -h);
  shape.lineTo(-w, h * 0.2);
  shape.bezierCurveTo(-w, h * 1.0, w, h * 1.0, w, h * 0.2);
  shape.lineTo(w, -h);
  for (let i = 0; i < 4; i += 1) shape.lineTo(w - ((2 * w) / 4) * (i + 0.5), i % 2 ? -h : -h * 0.55), shape.lineTo(w - ((2 * w) / 4) * (i + 1), -h);
  shape.closePath();
  const eye = (x: number) => { const p = new THREE.Path(); p.absellipse(x, h * 0.25, w * 0.22, h * 0.26, 0, Math.PI * 2, true, 0); return p; };
  shape.holes.push(eye(-w * 0.42), eye(w * 0.42));
  return shape;
}

interface SwordOptions {
  length: number; width: number; thickness?: number; blade: number; edge: number; guard: number; grip: number; pommel: number;
  bladeOpacity?: number; emissive?: number; teeth?: number; tip?: number;
  guardStyle?: 'plain' | 'wings' | 'claw' | 'horns'; guardWidth?: number;
}

/** Common sword body. Returns the group and the y of the blade's base so callers can add details. */
function buildSword(o: SwordOptions): { root: THREE.Group; baseY: number } {
  const root = new THREE.Group();
  const baseY = 0.5; const t = o.thickness ?? 0.07; const opacity = o.bladeOpacity ?? 1;
  const bladeMat = mat(o.blade, { transparent: opacity < 1, opacity, emissive: o.emissive ?? 0x000000 });
  const blade = mesh(extrude(bladeShape(o.length, o.width, o.tip ?? 0.16, o.teeth ?? 0), t), bladeMat, 0, baseY, 0);
  blade.name = 'Blade'; root.add(blade);
  // Bright edge bevel strip and a darker fuller groove down the middle.
  const edgeMat = mat(o.edge, { transparent: opacity < 1, opacity, emissive: o.emissive ?? 0x000000 });
  root.add(mesh(new THREE.BoxGeometry(o.width * 0.16, o.length * 0.72, t * 1.25), edgeMat, 0, baseY + o.length * 0.4, 0));
  for (const side of [-1, 1]) root.add(mesh(new THREE.BoxGeometry(0.012, o.length * 0.8, t * 1.1), edgeMat, side * o.width * 0.46, baseY + o.length * 0.42, 0));
  const gw = o.guardWidth ?? o.width * 2.8; const guardMat = mat(o.guard);
  const style = o.guardStyle ?? 'plain';
  if (style === 'wings') {
    for (const side of [-1, 1]) for (let i = 0; i < 3; i += 1) {
      const feather = mesh(new THREE.BoxGeometry(gw * (0.5 - i * 0.1), 0.05, 0.12), guardMat, side * gw * (0.24 + i * 0.03), baseY - 0.02 + i * 0.1, 0);
      feather.rotation.z = -side * (0.28 + i * 0.16); root.add(feather);
    }
    root.add(mesh(new THREE.BoxGeometry(0.2, 0.14, 0.2), guardMat, 0, baseY - 0.03, 0));
  } else if (style === 'claw') {
    for (const side of [-1, 1]) {
      const claw = mesh(new THREE.ConeGeometry(0.075, gw * 0.75, 6), guardMat, side * gw * 0.3, baseY - 0.02, 0.05);
      claw.rotation.z = side * (Math.PI / 2 + 0.55); root.add(claw);
    }
    root.add(mesh(new THREE.BoxGeometry(gw * 0.45, 0.11, 0.17), guardMat, 0, baseY - 0.03, 0));
  } else if (style === 'horns') {
    for (const side of [-1, 1]) {
      const horn = mesh(new THREE.ConeGeometry(0.07, gw * 0.7, 6), guardMat, side * gw * 0.3, baseY + 0.1, 0);
      horn.rotation.z = -side * 1.05; root.add(horn);
    }
    root.add(mesh(new THREE.BoxGeometry(gw * 0.5, 0.1, 0.16), guardMat, 0, baseY - 0.03, 0));
  } else root.add(mesh(new THREE.BoxGeometry(gw, 0.1, 0.16), guardMat, 0, baseY - 0.02, 0));
  // Wrapped grip (stacked ribs) and a faceted pommel.
  const gripMat = mat(o.grip, { shininess: 25 });
  for (let i = 0; i < 6; i += 1) {
    const rib = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 8), gripMat, 0, 0.06 + i * 0.065, 0);
    rib.scale.set(1 + (i % 2) * 0.12, 1, 1 + (i % 2) * 0.12);
    root.add(rib);
  }
  root.add(mesh(new THREE.OctahedronGeometry(0.1), mat(o.pommel, { shininess: 120 }), 0, -0.04, 0));
  return { root, baseY };
}

type Animated = THREE.Group & { userData: { update?: (seconds: number) => void } };
const animated = (group: THREE.Group, update: (seconds: number) => void): THREE.Group => { (group as Animated).userData.update = update; return group; };

function buildGhostwalker(): THREE.Group {
  const { root, baseY } = buildSword({ length: 1.7, width: 0.28, blade: 0xeef3ff, edge: 0xffffff, guard: 0xdfe6f5, grip: 0x8a93a8, pommel: 0xdfe6f5, bladeOpacity: 0.7, emissive: 0x2a3c66, guardStyle: 'wings', guardWidth: 0.95 });
  const face = mesh(extrude(ghostShape(0.2, 0.22), 0.06), mat(0xf4f7ff, { transparent: true, opacity: 0.9, emissive: 0x4a6aa8 }), 0, baseY - 0.02, 0.1);
  root.add(face);
  const aura = mesh(new THREE.PlaneGeometry(0.7, 2.0), glow(0x9fc4ff, 0.14), 0, baseY + 0.95, 0); aura.name = 'Aura'; root.add(aura);
  const wisps = [0, 1, 2, 3].map((i) => { const w = mesh(new THREE.SphereGeometry(0.055, 8, 6), glow(0xcfe0ff, 0.6), 0, 0, 0); root.add(w); return { w, i }; });
  return animated(root, (t) => wisps.forEach(({ w, i }) => { w.position.set(Math.sin(t * 1.4 + i * 1.6) * 0.36, baseY + 0.4 + ((t * 0.5 + i * 0.25) % 1) * 1.5, Math.cos(t * 1.4 + i * 1.6) * 0.14); }));
}

function buildVenomshank(): THREE.Group {
  const { root, baseY } = buildSword({ length: 2.6, width: 0.3, thickness: 0.08, blade: 0x2f9e44, edge: 0x9af2ae, guard: 0x16482a, grip: 0x14301c, pommel: 0xb6ff6a, emissive: 0x0b2a12, guardStyle: 'claw', guardWidth: 1.0, teeth: 5, tip: 0.14 });
  const drops = [0.35, 0.95, 1.55, 2.1].map((y, i) => { const d = mesh(new THREE.OctahedronGeometry(0.07), glow(0xb6ff6a, 0.95), i % 2 ? 0.1 : -0.1, baseY + y, 0.06); d.scale.y = 1.6; root.add(d); return d; });
  const head = mesh(new THREE.ConeGeometry(0.11, 0.26, 6), mat(0x14301c), 0, -0.2, 0); head.rotation.x = Math.PI; root.add(head);
  for (const side of [-1, 1]) root.add(mesh(new THREE.ConeGeometry(0.025, 0.14, 4), glow(0xd9ffa8), side * 0.05, -0.34, 0.04));
  return animated(root, (t) => drops.forEach((d, i) => { d.position.y = baseY + 2.2 - ((t * 0.6 + i * 0.25) % 1) * 1.9; d.visible = true; }));
}

function buildWindforce(): THREE.Group {
  const { root, baseY } = buildSword({ length: 2.0, width: 0.34, blade: 0x6f93bd, edge: 0xd6e8ff, guard: 0xf2f6ff, grip: 0x2c4670, pommel: 0xcfe4ff, emissive: 0x142840, guardStyle: 'wings', guardWidth: 1.25 });
  root.add(mesh(new THREE.OctahedronGeometry(0.1), glow(0x7fe8ff), 0, baseY + 0.02, 0.1));
  const swirls = [0, 1].map((i) => { const arc = mesh(new THREE.TorusGeometry(0.34 + i * 0.06, 0.018, 6, 20, Math.PI * 1.4), glow(0xcfe4ff, 0.7), 0, baseY + 0.9 + i * 0.5, 0); arc.rotation.x = Math.PI / 2; root.add(arc); return arc; });
  return animated(root, (t) => swirls.forEach((arc, i) => { arc.rotation.z = t * (2 + i); }));
}

function buildFirebrand(): THREE.Group {
  const { root, baseY } = buildSword({ length: 2.6, width: 0.32, thickness: 0.08, blade: 0x4b4b55, edge: 0xff5a1f, guard: 0x7a1710, grip: 0x4a0d0d, pommel: 0xff7a2a, emissive: 0x330c06, guardStyle: 'horns', guardWidth: 1.05, teeth: 6, tip: 0.14 });
  root.add(mesh(new THREE.BoxGeometry(0.06, 2.0, 0.09), glow(0xff6a1f, 0.9), 0, baseY + 1.1, 0));
  const outer = mesh(new THREE.ConeGeometry(0.24, 1.0, 7), glow(0xff8a2e, 0.8), 0, baseY + 2.65, 0);
  const inner = mesh(new THREE.ConeGeometry(0.13, 0.65, 6), glow(0xffe15c, 0.95), 0, baseY + 2.5, 0);
  root.add(outer, inner);
  const embers = [0, 1, 2, 3, 4].map((i) => { const e = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), glow(0xffb347), 0, 0, 0); root.add(e); return { e, i }; });
  return animated(root, (t) => {
    outer.scale.set(1 + Math.sin(t * 9) * 0.12, 1 + Math.sin(t * 7) * 0.18, 1 + Math.sin(t * 9) * 0.12);
    inner.scale.y = 1 + Math.sin(t * 11 + 1) * 0.2;
    embers.forEach(({ e, i }) => e.position.set(Math.sin(t * 2 + i * 1.3) * 0.28, baseY + 0.6 + ((t * 0.7 + i * 0.2) % 1) * 2.3, Math.cos(t * 2 + i * 1.3) * 0.12));
  });
}

function buildIllumina(): THREE.Group {
  const { root, baseY } = buildSword({ length: 1.8, width: 0.3, blade: 0xe9edf6, edge: 0xffffff, guard: 0xe0b23a, grip: 0x2f3440, pommel: 0xffd45c, emissive: 0x303644, guardStyle: 'wings', guardWidth: 0.9 });
  const ring = mesh(new THREE.TorusGeometry(0.46, 0.075, 8, 28), glow(0xff9a2e), 0, baseY + 0.02, 0);
  const ringCore = mesh(new THREE.TorusGeometry(0.46, 0.035, 6, 28), glow(0xffe97a), 0, baseY + 0.02, 0.012);
  const outer = mesh(new THREE.TorusGeometry(0.58, 0.02, 6, 28), glow(0xffcf5c, 0.55), 0, baseY + 0.02, -0.01);
  root.add(ring, ringCore, outer);
  const sparks = [0, 1, 2, 3, 4, 5].map((i) => { const s = mesh(new THREE.OctahedronGeometry(0.05), glow(0xffffff), 0, 0, 0); root.add(s); return { s, i }; });
  return animated(root, (t) => {
    ring.rotation.z = t * 0.9; outer.rotation.z = -t * 0.6;
    sparks.forEach(({ s, i }) => { const a = t * 1.6 + i * 1.05; s.position.set(Math.cos(a) * 0.62, baseY + 0.02 + Math.sin(a) * 0.62, 0.05); s.scale.setScalar(0.6 + Math.abs(Math.sin(t * 4 + i)) * 0.8); });
  });
}

function buildDarkheart(): THREE.Group {
  const { root, baseY } = buildSword({ length: 1.85, width: 0.27, blade: 0x15151b, edge: 0x7a1d40, guard: 0x2a0d18, grip: 0x0b0b10, pommel: 0xb0204c, emissive: 0x16050b, guardStyle: 'horns', guardWidth: 0.85, teeth: 3 });
  const heart = mesh(extrude(heartShape(0.17), 0.08), glow(0xd1215a), 0, baseY + 0.03, 0.06); heart.rotation.z = Math.PI; root.add(heart);
  const heartGlow = mesh(extrude(heartShape(0.22), 0.02), glow(0xff3d7a, 0.4), 0, baseY + 0.03, 0.04); heartGlow.rotation.z = Math.PI; root.add(heartGlow);
  const runes = [0.3, 0.7, 1.1, 1.5].map((y) => { const r = mesh(new THREE.BoxGeometry(0.1, 0.035, 0.085), glow(0xd1215a, 0.85), 0, baseY + y, 0); root.add(r); return r; });
  return animated(root, (t) => { const k = 1 + Math.sin(t * 3.2) * 0.09; heart.scale.set(k, k, 1); heartGlow.scale.set(k * 1.08, k * 1.08, 1); runes.forEach((r, i) => { (r.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.abs(Math.sin(t * 2 + i)) * 0.5; }); });
}

function buildIceDagger(): THREE.Group {
  const { root, baseY } = buildSword({ length: 1.0, width: 0.3, thickness: 0.08, blade: 0x9fe3ff, edge: 0xe8fbff, guard: 0x6fbfe0, grip: 0x2d5f78, pommel: 0xbdeeff, bladeOpacity: 0.86, emissive: 0x1c5a78, guardStyle: 'plain', guardWidth: 0.6, tip: 0.3 });
  for (const [x, h, tilt] of [[-0.17, 0.55, 0.28], [0.17, 0.62, -0.3], [0, 0.8, 0]] as const) {
    const shard = mesh(new THREE.OctahedronGeometry(0.1), mat(0xcdf4ff, { transparent: true, opacity: 0.85, emissive: 0x2a7fa8 }), x, baseY + 0.12, 0);
    shard.scale.set(0.9, h * 5, 0.5); shard.rotation.z = tilt; root.add(shard);
  }
  for (let i = 0; i < 3; i += 1) { const arm = mesh(new THREE.BoxGeometry(0.2, 0.035, 0.035), glow(0xe8fbff), 0, -0.08, 0); arm.rotation.z = (i * Math.PI) / 3; root.add(arm); }
  const glints = [0, 1, 2].map((i) => { const g = mesh(new THREE.OctahedronGeometry(0.04), glow(0xffffff), 0, 0, 0.06); root.add(g); return { g, i }; });
  return animated(root, (t) => glints.forEach(({ g, i }) => { g.position.set(Math.sin(t * 1.3 + i * 2) * 0.12, baseY + 0.3 + ((t * 0.5 + i * 0.33) % 1) * 0.8, 0.06); g.scale.setScalar(0.5 + Math.abs(Math.sin(t * 5 + i))); }));
}

function buildShadowSphere(): THREE.Group {
  const root = new THREE.Group();
  const core = mesh(new THREE.SphereGeometry(0.2, 12, 10), glow(0x7a4cff, 0.9), 0, 0.6, 0);
  const orb = mesh(new THREE.SphereGeometry(0.4, 18, 14), mat(0x140a26, { transparent: true, opacity: 0.86, emissive: 0x1d0f3a }), 0, 0.6, 0);
  root.add(core, orb);
  const rings = [0.4, -0.5, 1.1].map((tilt) => { const ring = mesh(new THREE.TorusGeometry(0.52, 0.026, 6, 28), glow(0x9b6bff, 0.9), 0, 0.6, 0); ring.rotation.set(Math.PI / 2 + tilt, 0, tilt); root.add(ring); return ring; });
  const wisps = [0, 1, 2, 3, 4].map((i) => { const w = mesh(new THREE.SphereGeometry(0.045, 8, 6), glow(0x0b0518, 0.95), 0, 0, 0); root.add(w); return { w, i }; });
  return animated(root, (t) => {
    rings.forEach((r, i) => { r.rotation.z += 0.02 * (i + 1); });
    wisps.forEach(({ w, i }) => { const a = t * 1.8 + i * 1.25; w.position.set(Math.cos(a) * 0.62, 0.6 + Math.sin(a * 1.3) * 0.4, Math.sin(a) * 0.62); });
    core.scale.setScalar(1 + Math.sin(t * 3) * 0.15);
  });
}

function buildShieldSphere(): THREE.Group {
  const root = new THREE.Group();
  const orb = mesh(new THREE.SphereGeometry(0.42, 18, 14), mat(0x8ad0ff, { transparent: true, opacity: 0.5, emissive: 0x1a4a78 }), 0, 0.6, 0);
  const core = mesh(new THREE.OctahedronGeometry(0.14), glow(0xffffff, 0.95), 0, 0.6, 0);
  root.add(orb, core);
  const bands = [[0, 0xffd45c], [Math.PI / 2, 0xffffff], [Math.PI / 4, 0xffd45c]].map(([tilt, color]) => { const b = mesh(new THREE.TorusGeometry(0.47, 0.03, 6, 28), glow(color as number), 0, 0.6, 0); b.rotation.set(Math.PI / 2, tilt as number, 0); root.add(b); return b; });
  return animated(root, (t) => { bands.forEach((b, i) => { b.rotation.y += 0.012 * (i + 1); }); core.rotation.y = t; core.scale.setScalar(1 + Math.sin(t * 2.5) * 0.12); });
}

function buildMedKit(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.BoxGeometry(0.9, 0.62, 0.36), mat(0xf4f4f4), 0, 0.55, 0));
  root.add(mesh(new THREE.BoxGeometry(0.94, 0.08, 0.4), mat(0xd9d9d9), 0, 0.88, 0));
  root.add(mesh(new THREE.BoxGeometry(0.94, 0.08, 0.4), mat(0xd9d9d9), 0, 0.22, 0));
  for (const z of [0.185, -0.185]) {
    root.add(mesh(new THREE.BoxGeometry(0.44, 0.13, 0.02), glow(0xd22a22), 0, 0.55, z));
    root.add(mesh(new THREE.BoxGeometry(0.13, 0.44, 0.02), glow(0xd22a22), 0, 0.55, z));
  }
  for (const x of [-0.3, 0.3]) root.add(mesh(new THREE.BoxGeometry(0.07, 0.7, 0.4), mat(0x8a8f94), x, 0.55, 0));
  const handle = mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 14, Math.PI), mat(0x555a60), 0, 0.92, 0); root.add(handle);
  const pulse = mesh(new THREE.SphereGeometry(0.06, 8, 6), glow(0x6dff8a), 0.36, 0.75, 0.19); root.add(pulse);
  return animated(root, (t) => { pulse.scale.setScalar(1 + Math.abs(Math.sin(t * 3)) * 0.8); });
}

function buildTouchstone(): THREE.Group {
  const root = new THREE.Group();
  root.add(mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.16, 10), mat(0x3a3f44), 0, 0.08, 0));
  const crystals = [[0, 0.62, 0, 0.3, 1.5], [-0.24, 0.42, 0.1, 0.17, 1.3], [0.24, 0.4, -0.06, 0.16, 1.2]].map(([x, y, z, r, sy]) => {
    const c = mesh(new THREE.OctahedronGeometry(r), mat(0x2fd6a0, { emissive: 0x0d5a42, transparent: true, opacity: 0.93 }), x, y, z); c.scale.y = sy; root.add(c); return c;
  });
  const core = mesh(new THREE.OctahedronGeometry(0.14), glow(0xcffff0, 0.95), 0, 0.62, 0); core.scale.y = 1.5; root.add(core);
  const rune = mesh(new THREE.TorusGeometry(0.44, 0.022, 6, 24), glow(0x7fffd0, 0.85), 0, 0.2, 0); rune.rotation.x = Math.PI / 2; root.add(rune);
  return animated(root, (t) => { crystals[0].rotation.y = t * 0.8; core.rotation.y = -t * 1.4; rune.rotation.z = t * 0.7; core.scale.y = 1.5 + Math.sin(t * 3) * 0.2; });
}

const BUILDERS: Record<string, () => THREE.Group> = {
  Ghostwalker: buildGhostwalker, Venomshank: buildVenomshank, Windforce: buildWindforce, Firebrand: buildFirebrand,
  Illumina: buildIllumina, Darkheart: buildDarkheart, IceDagger: buildIceDagger,
  ShadowSphere: buildShadowSphere, ShieldSphere: buildShieldSphere, MedKit: buildMedKit, Touchstone: buildTouchstone,
};

/** The held model for one of the SFOTH extra tools (an empty group for anything else). */
export function buildSfothToolModel(tool: string): THREE.Group {
  const build = BUILDERS[tool];
  let group: THREE.Group;
  try { group = build ? build() : new THREE.Group(); } catch { group = new THREE.Group(); }
  group.name = tool;
  return group;
}

/**
 * A hovering, spinning pickup. The caller positions `object` (on the stand); only the inner `bob` group moves, so the
 * weapon always stays at the stand's height.
 */
export function buildSfothPickup(tool: string): { object: THREE.Group; update: (seconds: number) => void } {
  const holder = new THREE.Group();
  const bob = new THREE.Group();
  const model = buildSfothToolModel(tool);
  const isSword = ['Ghostwalker', 'Venomshank', 'Windforce', 'Firebrand', 'Illumina', 'Darkheart', 'IceDagger'].includes(tool);
  model.scale.setScalar(isSword ? 2.2 : 2.6);
  model.position.y = isSword ? -1.4 : -1.5;
  const tilt = new THREE.Group();
  if (isSword) tilt.rotation.z = Math.PI / 6;
  tilt.add(model);
  bob.add(tilt);
  holder.add(bob);
  const halo = mesh(new THREE.RingGeometry(2.3, 2.9, 28), glow(0xffe97a, 0.4), 0, -1.55, 0);
  halo.rotation.x = -Math.PI / 2;
  holder.add(halo);
  const beam = mesh(new THREE.CylinderGeometry(1.9, 2.3, 9, 16, 1, true), glow(0xffe97a, 0.09), 0, 2.6, 0);
  holder.add(beam);
  const animate = (model as THREE.Group & { userData: { update?: (seconds: number) => void } }).userData.update;
  return {
    object: holder,
    update: (seconds: number) => {
      tilt.rotation.y = seconds * 1.6;
      bob.position.y = Math.sin(seconds * 2.1) * 0.35;
      halo.scale.setScalar(1 + Math.sin(seconds * 3) * 0.06);
      animate?.(seconds);
    },
  };
}
