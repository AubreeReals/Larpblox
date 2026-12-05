/**
 * Sword Fight on the Heights IV bot route graph.
 *
 * The map is a 690-stud tower, so SFOTH bots do not steer locally like Crossroads bots. Instead the walkable
 * surfaces of the map are sampled into a graph of standing spots, joined by walk / jump / drop links, plus the
 * map's own transport: teleport gates, launch pads, the elevator and the Vortex. Bots run Dijkstra over this
 * graph and follow the route kinematically, so they can climb the whole tower the same way players do.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface PlacePart {
  name: string; path: string[]; position: number[]; rotation: number[]; size: number[];
  canCollide: boolean; transparency: number; tag?: string; className: string; truss?: boolean;
}
interface Geo { position: number[]; rotation: number[]; size: number[] }
interface PlaceFeatures {
  launchPads: Geo[]; gates: Array<{ a: Geo; b: Geo }>;
  elevator: (Geo & { levels: number[]; speed: number; wait: number }) | null;
  vortex: { from: Geo; to: Geo } | null;
}
interface PlaceJson { parts: PlacePart[]; features: PlaceFeatures; spawns: Array<{ position: number[]; size: number[] }> }

export type NavEdgeKind = "walk" | "jump" | "drop" | "teleport" | "launch" | "ride" | "vortex";
export interface NavEdge {
  to: number;
  cost: number;
  kind: NavEdgeKind;
  /** Seconds the scripted move takes (launch / vortex / teleport). */
  time: number;
  /** Launch pads: height of the pad's surface the arc starts from. */
  fromY?: number;
}
export interface NavResult { dist: Float64Array; prev: Int32Array; prevEdge: Int32Array }

export interface SfothNav {
  nodes: Float32Array; // x,y,z triples (y = standing surface)
  count: number;
  edges: NavEdge[][];
  elevatorNodes: number[]; // one per elevator level, same order as `elevator.levels`
  elevator: { x: number; z: number; levels: number[]; speed: number; wait: number } | null;
  nearest: (x: number, y: number, z: number, maxDistance?: number, yTolerance?: number) => number;
  /** Closest standing spot at or below (x, y, z) within `maxHorizontal` studs sideways; -1 if there is none. */
  nearestBelow: (x: number, y: number, z: number, maxHorizontal?: number) => number;
  dijkstra: (start: number) => NavResult;
  route: (result: NavResult, goal: number) => number[];
  elevatorHeightAt: (seconds: number) => number;
}

const GRAVITY = 196.2;
const NODE_SPACING = 6;
const CELL = 12;
const MAX_NODES = 14_000;
export const LAUNCH_HOLD = 0.2;
export const LAUNCH_SPEED = 200;

/** Height above the pad and time (seconds) of a launch arc that lands on a surface `rise` studs above the pad. */
export function launchArc(rise: number): { time: number } | null {
  const apex = LAUNCH_HOLD * LAUNCH_SPEED + (LAUNCH_SPEED * LAUNCH_SPEED) / (2 * GRAVITY);
  if (rise > apex - 2) return null;
  const down = Math.sqrt((2 * (apex - rise)) / GRAVITY);
  return { time: LAUNCH_HOLD + LAUNCH_SPEED / GRAVITY + down };
}
/** Position along a launch arc (height above the pad) at time t seconds, t in [0, time]. */
export function launchHeightAt(t: number): number {
  if (t <= LAUNCH_HOLD) return LAUNCH_SPEED * t;
  const u = t - LAUNCH_HOLD;
  return LAUNCH_HOLD * LAUNCH_SPEED + LAUNCH_SPEED * u - 0.5 * GRAVITY * u * u;
}

export function loadSfothPlace(): PlaceJson | null {
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), "artifacts/crossroads-2006/public/game/sfoth-place.json"),
    resolve(process.cwd(), "../crossroads-2006/public/game/sfoth-place.json"),
    resolve(moduleDir, "../../../crossroads-2006/public/game/sfoth-place.json"),
    resolve(moduleDir, "../../../../artifacts/crossroads-2006/public/game/sfoth-place.json"),
  ];
  for (const candidate of candidates) {
    try { return JSON.parse(readFileSync(candidate, "utf8")) as PlaceJson; } catch { /* try the next candidate */ }
  }
  return null;
}

interface Box { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; part: PlacePart }

function worldBox(part: PlacePart): Box {
  const r = part.rotation; const s = part.size; const p = part.position;
  const hx = (Math.abs(r[0]) * s[0] + Math.abs(r[1]) * s[1] + Math.abs(r[2]) * s[2]) / 2;
  const hy = (Math.abs(r[3]) * s[0] + Math.abs(r[4]) * s[1] + Math.abs(r[5]) * s[2]) / 2;
  const hz = (Math.abs(r[6]) * s[0] + Math.abs(r[7]) * s[1] + Math.abs(r[8]) * s[2]) / 2;
  return { minX: p[0] - hx, maxX: p[0] + hx, minY: p[1] - hy, maxY: p[1] + hy, minZ: p[2] - hz, maxZ: p[2] + hz, part };
}
const isAxisAligned = (r: number[]): boolean => [0, 3, 6].every((row) => [0, 1, 2].filter((c) => Math.abs(r[row + c]) > 0.99).length === 1 && [0, 1, 2].filter((c) => Math.abs(r[row + c]) < 0.01).length === 2);

export function buildSfothNav(place: PlaceJson): SfothNav {
  // Geometry that can block a bot: every solid part except the vanishing plates and the spinning blades.
  const solids: Box[] = [];
  for (const part of place.parts) {
    // Fully transparent parts still collide in SFOTH (the invisible east bridge). Tilted ramps are handled separately below.
    if (!part.canCollide || part.tag?.startsWith("plate:") || part.tag?.startsWith("blade:") || !isAxisAligned(part.rotation)) continue;
    solids.push(worldBox(part));
  }
  const boxHash = new Map<string, Box[]>();
  const boxKey = (cx: number, cz: number) => `${cx},${cz}`;
  for (const box of solids) {
    for (let cx = Math.floor(box.minX / CELL); cx <= Math.floor(box.maxX / CELL); cx += 1) {
      for (let cz = Math.floor(box.minZ / CELL); cz <= Math.floor(box.maxZ / CELL); cz += 1) {
        const key = boxKey(cx, cz);
        const list = boxHash.get(key); if (list) list.push(box); else boxHash.set(key, [box]);
      }
    }
  }
  const boxesNear = (x: number, z: number): Box[] => boxHash.get(boxKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  /** Is the column (x,z) from y0 to y1 free of geometry? */
  const columnClear = (x: number, z: number, y0: number, y1: number, pad = 0.9): boolean => {
    for (const box of boxesNear(x, z)) {
      if (box.maxX < x - pad || box.minX > x + pad || box.maxZ < z - pad || box.minZ > z + pad) continue;
      if (box.maxY > y0 && box.minY < y1) return false;
    }
    return true;
  };
  /** Highest solid surface under (x,z) that lies within [y - below, y + above], or null. */
  const surfaceNear = (x: number, z: number, y: number, below: number, above: number): number | null => {
    let best: number | null = null;
    for (const box of boxesNear(x, z)) {
      if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
      if (box.maxY >= y - below && box.maxY <= y + above && (best === null || box.maxY > best)) best = box.maxY;
    }
    return best;
  };

  // ---- Sample standing spots on the tops of axis-aligned parts ----
  let spacing = NODE_SPACING;
  let xs: number[] = []; let ys: number[] = []; let zs: number[] = [];
  let rampNode: boolean[] = [];
  const sample = () => {
    xs = []; ys = []; zs = []; rampNode = [];
    const seen = new Set<string>();
    for (const box of solids) {
      const part = box.part;
      if (!isAxisAligned(part.rotation)) continue;
      const w = box.maxX - box.minX; const d = box.maxZ - box.minZ;
      if (w < 1.2 || d < 1.2 || box.maxY - box.minY < 0.15) continue;
      const top = box.maxY;
      const inset = Math.min(1, Math.max(0, (Math.min(w, d) - 0.2) / 2));
      const cols = Math.max(1, Math.round((w - inset * 2) / spacing) + 1); const rows = Math.max(1, Math.round((d - inset * 2) / spacing) + 1);
      for (let i = 0; i < cols; i += 1) {
        for (let j = 0; j < rows; j += 1) {
          const x = cols === 1 ? (box.minX + box.maxX) / 2 : box.minX + inset + (i * (w - inset * 2)) / (cols - 1);
          const z = rows === 1 ? (box.minZ + box.maxZ) / 2 : box.minZ + inset + (j * (d - inset * 2)) / (rows - 1);
          if (!columnClear(x, z, top + 0.3, top + 4.7)) continue;
          const key = `${Math.round(x * 2)},${Math.round(top * 2)},${Math.round(z * 2)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          xs.push(x); ys.push(top); zs.push(z); rampNode.push(false);
        }
      }
    }
    // Tilted ramps: sample along their top surface.
    for (const part of place.parts) {
      if (!part.canCollide || part.tag || isAxisAligned(part.rotation)) continue;
      const r = part.rotation; const up = [r[1], r[4], r[7]];
      if (up[1] < 0.5) continue;
      const alongX = part.size[0] >= part.size[2];
      const along = alongX ? [r[0], r[3], r[6]] : [r[2], r[5], r[8]]; const across = alongX ? [r[2], r[5], r[8]] : [r[0], r[3], r[6]];
      const length = alongX ? part.size[0] : part.size[2]; const width = alongX ? part.size[2] : part.size[0];
      const steps = Math.max(1, Math.round((length - 2) / 5.5)); const cols = width >= 6 ? 2 : 1;
      for (let i = 0; i <= steps; i += 1) {
        for (let c = 0; c < cols; c += 1) {
          const la = steps === 0 ? 0 : -length / 2 + 1 + (i * (length - 2)) / steps;
          const lc = cols === 1 ? 0 : (c === 0 ? -1 : 1) * (width / 2 - 1.2);
          const x = part.position[0] + along[0] * la + across[0] * lc + up[0] * part.size[1] / 2;
          const y = part.position[1] + along[1] * la + across[1] * lc + up[1] * part.size[1] / 2;
          const z = part.position[2] + along[2] * la + across[2] * lc + up[2] * part.size[1] / 2;
          if (!columnClear(x, z, y + 0.5, y + 4.7, 0.8)) continue;
          xs.push(x); ys.push(y); zs.push(z); rampNode.push(true);
        }
      }
    }
  };
  sample();
  while (xs.length > MAX_NODES) { spacing *= 1.25; sample(); }

  // Extra nodes for the elevator platform at each level (it is not in the static solids once it moves).
  const elevatorFeature = place.features.elevator;
  const elevatorNodes: number[] = [];
  if (elevatorFeature) {
    for (const level of elevatorFeature.levels) {
      elevatorNodes.push(xs.length);
      xs.push(elevatorFeature.position[0]); ys.push(level + elevatorFeature.size[1] / 2); zs.push(elevatorFeature.position[2]); rampNode.push(false);
    }
  }
  const count = xs.length;
  const nodes = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) { nodes[i * 3] = xs[i]; nodes[i * 3 + 1] = ys[i]; nodes[i * 3 + 2] = zs[i]; }

  const nodeHash = new Map<string, number[]>();
  for (let i = 0; i < count; i += 1) {
    const key = boxKey(Math.floor(xs[i] / CELL), Math.floor(zs[i] / CELL));
    const list = nodeHash.get(key); if (list) list.push(i); else nodeHash.set(key, [i]);
  }
  const nodesAround = (x: number, z: number, radius: number): number[] => {
    const out: number[] = []; const r = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL); const cz = Math.floor(z / CELL);
    for (let dx = -r; dx <= r; dx += 1) for (let dz = -r; dz <= r; dz += 1) {
      const list = nodeHash.get(boxKey(cx + dx, cz + dz)); if (list) out.push(...list);
    }
    return out;
  };

  const edges: NavEdge[][] = Array.from({ length: count }, () => []);
  const link = (a: number, b: number, edge: Omit<NavEdge, "to">) => { edges[a].push({ ...edge, to: b }); };
  const elevatorSet = new Set(elevatorNodes);

  // ---- Walk / jump / drop links ----
  for (let a = 0; a < count; a += 1) {
    if (elevatorSet.has(a)) continue;
    const ax = xs[a]; const ay = ys[a]; const az = zs[a];
    for (const b of nodesAround(ax, az, 10.5)) {
      if (b === a || elevatorSet.has(b)) continue;
      const dx = xs[b] - ax; const dz = zs[b] - az; const dy = ys[b] - ay;
      const d = Math.hypot(dx, dz);
      if (d < 0.01 || d > 10.5) continue;
      const mx = ax + dx / 2; const mz = az + dz / 2;
      if ((rampNode[a] || rampNode[b]) && d <= 8.5 && Math.abs(dy) <= 4.2) {
        link(a, b, { cost: d * (1 + Math.abs(dy) * 0.05), kind: "walk", time: Math.hypot(d, dy) / 16 });
        continue;
      }
      if (d <= spacing * 1.5 && Math.abs(dy) <= 2.3) {
        const floor = surfaceNear(mx, mz, ay + dy / 2, 1.8, 1.8);
        if (floor !== null && columnClear(mx, mz, Math.max(ay, ys[b]) + 0.4, Math.max(ay, ys[b]) + 4.6, 0.7)) {
          link(a, b, { cost: d, kind: "walk", time: d / 16 });
          continue;
        }
      }
      if (Math.abs(dy) <= 2.3 && d <= 10) {
        // Same-height gap: a running jump across.
        if (columnClear(mx, mz, Math.max(ay, ys[b]) + 1.2, Math.max(ay, ys[b]) + 4.6, 0.7)) link(a, b, { cost: d * 1.4 + 4, kind: "jump", time: 0.7 });
      } else if (dy > 2.3 && dy <= 4.6 && d <= 9) {
        if (columnClear(mx, mz, Math.max(ay, ys[b]) + 1, Math.max(ay, ys[b]) + 4.6, 0.7)) link(a, b, { cost: d * 1.4 + 4, kind: "jump", time: 0.7 });
      }
    }
  }

  // ---- Falls: step off an edge and steer onto a lower surface (no fall damage in SFOTH) ----
  for (let a = 0; a < count; a += 1) {
    if (elevatorSet.has(a)) continue;
    const ax = xs[a]; const ay = ys[a]; const az = zs[a];
    const options: Array<{ b: number; score: number; d: number; dy: number }> = [];
    for (const b of nodesAround(ax, az, 18)) {
      if (b === a || elevatorSet.has(b)) continue;
      const dy = ys[b] - ay; if (dy > -2.3 || dy < -700) continue;
      const d = Math.hypot(xs[b] - ax, zs[b] - az);
      const fall = Math.sqrt((2 * Math.abs(dy)) / GRAVITY);
      if (d > Math.min(18, 6 + 12 * fall)) continue;
      options.push({ b, d, dy, score: d + Math.abs(dy) * 0.05 });
    }
    options.sort((p, q) => p.score - q.score);
    let added = 0;
    for (const o of options) {
      if (added >= 6) break;
      let clear = columnClear(xs[o.b], zs[o.b], ys[o.b] + 0.4, ys[o.b] + 4.6, 0.7);
      // Long steering falls must not pass through other geometry (short step-offs are always fine).
      for (let k = 1; clear && o.d > 7.5 && k < 8; k += 1) {
        const t = k / 8;
        const fy = ay + (ys[o.b] - ay) * t * t;
        clear = columnClear(ax + (xs[o.b] - ax) * t, az + (zs[o.b] - az) * t, fy + 0.3, fy + 5, 0.7);
      }
      if (!clear) continue;
      link(a, o.b, { cost: o.d + Math.min(40, Math.abs(o.dy)) * 0.3 + 2, kind: "drop", time: 0.3 + Math.sqrt((2 * Math.abs(o.dy)) / GRAVITY) });
      added += 1;
    }
  }

  const nearestBelowFn = (x: number, y: number, z: number, maxHorizontal = 60): number => {
    for (const radius of [maxHorizontal, maxHorizontal * 2, 400]) {
      let best = -1; let bestScore = Infinity;
      for (const i of nodesAround(x, z, radius)) {
        if (ys[i] > y + 2) continue;
        const score = Math.hypot(xs[i] - x, zs[i] - z) + (y - ys[i]) * 0.04;
        if (Math.hypot(xs[i] - x, zs[i] - z) <= radius && score < bestScore) { best = i; bestScore = score; }
      }
      if (best >= 0) return best;
    }
    return -1;
  };

  const nearestTo = (x: number, y: number, z: number, maxDistance = 14, yTolerance = 6): number => {
    let best = -1; let bestScore = Infinity;
    for (const i of nodesAround(x, z, maxDistance)) {
      const dy = ys[i] - y; if (Math.abs(dy) > yTolerance) continue;
      const score = Math.hypot(xs[i] - x, zs[i] - z) + Math.abs(dy) * 1.5;
      if (score < bestScore && score <= maxDistance) { best = i; bestScore = score; }
    }
    return best;
  };
  /** Nodes standing on or beside a trigger part (within `reach` studs horizontally, and near its height). */
  const nodesAtTrigger = (geo: Geo, reach: number, yMin: number, yMax: number): number[] => {
    const out: number[] = [];
    const radius = Math.max(geo.size[0], geo.size[2]) / 2 + reach;
    for (const i of nodesAround(geo.position[0], geo.position[2], radius)) {
      if (elevatorSet.has(i)) continue;
      const dy = ys[i] - geo.position[1];
      if (dy < yMin || dy > yMax) continue;
      if (Math.hypot(xs[i] - geo.position[0], zs[i] - geo.position[2]) <= radius) out.push(i);
    }
    return out;
  };

  // ---- Teleport gates ----
  for (const gate of place.features.gates) {
    for (const [from, to] of [[gate.a, gate.b], [gate.b, gate.a]] as const) {
      const r = to.rotation;
      const landing = nearestTo(to.position[0] - r[2] * 5, to.position[1] - to.size[1] / 2, to.position[2] - r[8] * 5, 16, 6);
      if (landing < 0) continue;
      for (const start of nodesAtTrigger(from, 2, -(from.size[1] / 2 + 1), from.size[1] / 2 + 0.8)) link(start, landing, { cost: 6, kind: "teleport", time: 0.3 });
    }
  }

  // ---- Launch pads ----
  for (const pad of place.features.launchPads) {
    const padTop = pad.position[1] + pad.size[1] / 2;
    const starts = nodesAtTrigger(pad, 0.5, -2.5, 3).filter((i) => Math.abs(ys[i] - padTop) < 1.5);
    if (!starts.length) continue;
    const candidates = nodesAround(pad.position[0], pad.position[2], 40)
      .filter((i) => !elevatorSet.has(i) && Math.hypot(xs[i] - pad.position[0], zs[i] - pad.position[2]) <= 38 && ys[i] - padTop > -90 && ys[i] - padTop < 135)
      .filter((i) => !starts.includes(i));
    // Keep a spread of landing spots instead of every node.
    const picked: number[] = [];
    candidates.sort((p, q) => Math.hypot(xs[p] - pad.position[0], zs[p] - pad.position[2]) - Math.hypot(xs[q] - pad.position[0], zs[q] - pad.position[2]));
    for (const c of candidates) {
      if (picked.length >= 60) break;
      if (picked.every((p) => Math.hypot(xs[p] - xs[c], zs[p] - zs[c], (ys[p] - ys[c]) * 0.5) > 7)) picked.push(c);
    }
    for (const start of starts) {
      for (const landing of picked) {
        const arc = launchArc(ys[landing] - padTop);
        if (!arc) continue;
        link(start, landing, { cost: 10 + arc.time * 3, kind: "launch", time: arc.time, fromY: padTop });
      }
    }
  }

  // ---- Elevator ----
  const hopList: Array<{ from: number; to: number; travel: number; total: number }> = [];
  let elevatorCycle = 0;
  if (elevatorFeature) {
    const levels = elevatorFeature.levels;
    elevatorNodes.forEach((node, index) => {
      const top = ys[node];
      for (const i of nodesAround(xs[node], zs[node], 16)) {
        if (elevatorSet.has(i)) continue;
        if (Math.abs(ys[i] - top) > 2.4 || Math.hypot(xs[i] - xs[node], zs[i] - zs[node]) > 15) continue;
        const d = Math.hypot(xs[i] - xs[node], zs[i] - zs[node]);
        link(i, node, { cost: d + 3, kind: "walk", time: d / 16 });
        link(node, i, { cost: d + 1, kind: "walk", time: d / 16 });
      }
      elevatorNodes.forEach((other, otherIndex) => {
        if (other === node) return;
        link(node, other, { cost: 4 + Math.abs(levels[index] - levels[otherIndex]) / 6, kind: "ride", time: Math.abs(levels[index] - levels[otherIndex]) / elevatorFeature.speed });
      });
    });
    const stops = [...levels, ...levels.slice(1, -1).reverse()];
    stops.forEach((from, i) => {
      const to = stops[(i + 1) % stops.length];
      const travel = Math.abs(to - from) / elevatorFeature.speed;
      hopList.push({ from, to, travel, total: travel + elevatorFeature.wait });
    });
    elevatorCycle = hopList.reduce((sum, hop) => sum + hop.total, 0);
  }
  const elevatorHeightAt = (seconds: number): number => {
    if (!elevatorFeature || !hopList.length || elevatorCycle <= 0) return 0;
    let t = seconds % elevatorCycle;
    for (const hop of hopList) {
      if (t < hop.travel) return hop.from + (hop.to - hop.from) * (hop.travel === 0 ? 1 : t / hop.travel);
      if (t < hop.total) return hop.to;
      t -= hop.total;
    }
    return hopList[0].from;
  };

  // ---- Vortex ----
  if (place.features.vortex) {
    const landing = nearestTo(19, 505.4, -15.9, 20, 8);
    if (landing >= 0) for (const start of nodesAtTrigger(place.features.vortex.from, 2, -(place.features.vortex.from.size[1] / 2 + 1), place.features.vortex.from.size[1] / 2 + 0.8)) link(start, landing, { cost: 12, kind: "vortex", time: 3 });
  }

  // ---- Truss climbing (the original's Truss pillars are climbable) ----
  for (const part of place.parts) {
    if (!part.truss) continue;
    const base = part.position[1] - part.size[1] / 2; const top = part.position[1] + part.size[1] / 2;
    const reach = Math.max(part.size[0], part.size[2]) / 2 + 4.5;
    const attached = nodesAround(part.position[0], part.position[2], reach).filter((i) => !elevatorSet.has(i)
      && Math.hypot(xs[i] - part.position[0], zs[i] - part.position[2]) <= reach
      && ys[i] >= base - 4.5 && ys[i] <= top + 3.5);
    for (const a of attached) for (const b of attached) {
      if (a === b) continue;
      const dy = Math.abs(ys[b] - ys[a]);
      if (dy < 2.5) continue;
      link(a, b, { cost: 4 + dy / 6, kind: "ride", time: dy / 10 });
    }
  }

  // ---- Search ----
  const dijkstra = (start: number): NavResult => {
    const dist = new Float64Array(count).fill(Infinity);
    const prev = new Int32Array(count).fill(-1);
    const prevEdge = new Int32Array(count).fill(-1);
    // Binary min-heap of [distance, node].
    const heapD: number[] = []; const heapN: number[] = [];
    const push = (d: number, n: number) => {
      let i = heapD.length; heapD.push(d); heapN.push(n);
      while (i > 0) { const p = (i - 1) >> 1; if (heapD[p] <= heapD[i]) break; [heapD[p], heapD[i]] = [heapD[i], heapD[p]]; [heapN[p], heapN[i]] = [heapN[i], heapN[p]]; i = p; }
    };
    const pop = (): [number, number] => {
      const topD = heapD[0]; const topN = heapN[0]; const lastD = heapD.pop()!; const lastN = heapN.pop()!;
      if (heapD.length) {
        heapD[0] = lastD; heapN[0] = lastN; let i = 0;
        for (;;) { const l = i * 2 + 1; const r = l + 1; let m = i;
          if (l < heapD.length && heapD[l] < heapD[m]) m = l; if (r < heapD.length && heapD[r] < heapD[m]) m = r;
          if (m === i) break; [heapD[m], heapD[i]] = [heapD[i], heapD[m]]; [heapN[m], heapN[i]] = [heapN[i], heapN[m]]; i = m; }
      }
      return [topD, topN];
    };
    if (start < 0 || start >= count) return { dist, prev, prevEdge };
    dist[start] = 0; push(0, start);
    while (heapD.length) {
      const [d, n] = pop();
      if (d > dist[n]) continue;
      const list = edges[n];
      for (let e = 0; e < list.length; e += 1) {
        const next = list[e].to; const nd = d + list[e].cost;
        if (nd < dist[next]) { dist[next] = nd; prev[next] = n; prevEdge[next] = e; push(nd, next); }
      }
    }
    return { dist, prev, prevEdge };
  };
  const route = (result: NavResult, goal: number): number[] => {
    if (goal < 0 || goal >= count || !Number.isFinite(result.dist[goal])) return [];
    const out: number[] = []; let n = goal;
    while (n >= 0) { out.push(n); n = result.prev[n]; }
    return out.reverse();
  };

  return {
    nodes, count, edges, elevatorNodes,
    elevator: elevatorFeature ? { x: elevatorFeature.position[0], z: elevatorFeature.position[2], levels: elevatorFeature.levels, speed: elevatorFeature.speed, wait: elevatorFeature.wait } : null,
    nearest: nearestTo, nearestBelow: nearestBelowFn, dijkstra, route, elevatorHeightAt,
  };
}
