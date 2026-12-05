/**
 * Larpblox bot route graphs for Crossroads and Rocket Arena (Update 1.8).
 *
 * SFOTH bots have always run on a global route graph (sfothNav.ts). Crossroads and Rocket Arena bots used a small
 * local A* (a 36-cell box, 360-900 expansions) that gave up on anything far away or on another level, which is why
 * bots lingered around spawn and could not reach the Battle Armor, towers or the Hideout. This module gives each of
 * those two games its own graph, built from that game's own map, joined by the same kinds of moves the bot movement
 * code (moveBotOnMap) can actually perform: walk, step-jump, drop off a ledge, climb a ladder, ride a trampoline.
 *
 * It has no dependencies, so it can be unit-tested against the real map files.
 */

export interface NavPartInput {
  position: number[];
  size: number[];
  rotation: number[];
  name?: string;
  path?: string[];
}

export interface NavLadderInput {
  x: number; z: number; normalX: number; normalZ: number;
  tangentX: number; tangentZ: number; minAlong: number; maxAlong: number;
  minY: number; maxY: number;
}

export interface GameNavOptions {
  label: string;
  /** Bots never leave +/- bound studs from the origin. */
  bound: number;
  /** Distance between sampled standing spots. */
  spacing?: number;
  ladders?: ReadonlyArray<NavLadderInput>;
  /** True when standing here (feet at feetY) hurts: Rocket Arena's red lava. Such spots never become nodes. */
  isHazard?: (x: number, feetY: number, z: number) => boolean;
  /** Parts that launch whoever stands on them (Crossroads' trampolines). */
  isBouncer?: (part: NavPartInput) => boolean;
  /** Spawn pads as [x, standing surface y, z]; the graph's main reachable region is computed from them. */
  spawns?: ReadonlyArray<readonly [number, number, number]>;
  walkStep?: number;
  jumpUp?: number;
  maxDrop?: number;
}

export type NavLink = "walk" | "jump" | "drop" | "ladder" | "bounce";
export interface NavEdge { to: number; cost: number; link: NavLink }

export interface NavPathResult {
  /** Node indices from start to the end of the route (start included). */
  path: number[];
  /** False when the goal was not reachable and the route ends at the closest node that was. */
  reached: boolean;
}

export interface GameNav {
  label: string;
  count: number;
  xs: Float32Array;
  ys: Float32Array; // standing surface (feet) height
  zs: Float32Array;
  edges: NavEdge[][];
  /** 1 for every node a bot spawning at one of the spawn pads can walk to. */
  reachable: Uint8Array;
  reachableCount: number;
  /** The standing spot nearest to (x, y, z). y is a feet height; pass NaN to ignore height. */
  nearest: (x: number, y: number, z: number, maxDistance?: number, yTolerance?: number) => number;
  /** The standing spot a body at (x, y, z) is resting on or just above. */
  support: (x: number, feetY: number, z: number) => number;
  find: (start: number, goal: number, goalX: number, goalZ: number, goalFeetY?: number) => NavPathResult;
  /** A random node of the main reachable region that passes `accept`, or -1. */
  randomReachable: (accept?: (x: number, y: number, z: number, node: number) => boolean, tries?: number) => number;
}

interface Obb {
  part: NavPartInput;
  px: number; py: number; pz: number;
  hx: number; hy: number; hz: number;
  r: number[];
  top: number;
  flat: boolean;
  bouncer: boolean;
}

const CELL = 16;
const BODY_SAMPLE_HEIGHTS = [1.0, 2.1, 3.2, 4.3, 4.9];

export function buildGameNav(inputParts: ReadonlyArray<NavPartInput>, options: GameNavOptions): GameNav {
  const spacing = options.spacing ?? 5;
  const bound = options.bound;
  const walkStep = options.walkStep ?? 2.3;
  const jumpUp = options.jumpUp ?? 5.0;
  const maxDrop = options.maxDrop ?? 48;
  const hazard = options.isHazard ?? (() => false);

  // ---- Oriented boxes, bucketed by ground cell ----
  const obbs: Obb[] = [];
  const buckets = new Map<string, Obb[]>();
  const bucketKey = (cx: number, cz: number) => `${cx},${cz}`;
  for (const part of inputParts) {
    const r = part.rotation.length >= 9 ? part.rotation : [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const obb: Obb = {
      part, r,
      px: part.position[0] ?? 0, py: part.position[1] ?? 0, pz: part.position[2] ?? 0,
      hx: Math.abs(part.size[0] ?? 0) / 2, hy: Math.abs(part.size[1] ?? 0) / 2, hz: Math.abs(part.size[2] ?? 0) / 2,
      top: (part.position[1] ?? 0) + Math.abs(part.size[1] ?? 0) / 2,
      flat: Math.abs(r[4] ?? 1) > 0.985,
      bouncer: options.isBouncer ? options.isBouncer(part) : false,
    };
    obbs.push(obb);
    const extentX = (Math.abs(r[0] ?? 1) * obb.hx + Math.abs(r[1] ?? 0) * obb.hy + Math.abs(r[2] ?? 0) * obb.hz);
    const extentZ = (Math.abs(r[6] ?? 0) * obb.hx + Math.abs(r[7] ?? 0) * obb.hy + Math.abs(r[8] ?? 1) * obb.hz);
    for (let cx = Math.floor((obb.px - extentX) / CELL); cx <= Math.floor((obb.px + extentX) / CELL); cx += 1) {
      for (let cz = Math.floor((obb.pz - extentZ) / CELL); cz <= Math.floor((obb.pz + extentZ) / CELL); cz += 1) {
        const key = bucketKey(cx, cz);
        const list = buckets.get(key);
        if (list) list.push(obb); else buckets.set(key, [obb]);
      }
    }
  }
  const near = (x: number, z: number): Obb[] => buckets.get(bucketKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];

  /** Local coordinates of a world point in a part's frame (matches the server's worldToLocal). */
  const local = (o: Obb, x: number, y: number, z: number) => {
    const dx = x - o.px; const dy = y - o.py; const dz = z - o.pz;
    const r = o.r;
    return {
      x: (r[0] ?? 1) * dx + (r[3] ?? 0) * dy + (r[6] ?? 0) * dz,
      y: (r[1] ?? 0) * dx + (r[4] ?? 1) * dy + (r[7] ?? 0) * dz,
      z: (r[2] ?? 0) * dx + (r[5] ?? 0) * dy + (r[8] ?? 1) * dz,
    };
  };
  const inside = (o: Obb, x: number, y: number, z: number): boolean => {
    const l = local(o, x, y, z);
    return Math.abs(l.x) < o.hx && Math.abs(l.y) < o.hy && Math.abs(l.z) < o.hz;
  };

  /** Flat tops (standing surfaces) at (x, z), highest first, within 0.45 studs merged. */
  const topsAt = (x: number, z: number): number[] => {
    const tops: number[] = [];
    for (const o of near(x, z)) {
      if (!o.flat) continue;
      const l = local(o, x, o.top, z);
      if (Math.abs(l.x) > o.hx || Math.abs(l.z) > o.hz) continue;
      tops.push(o.top);
    }
    tops.sort((a, b) => b - a);
    const merged: number[] = [];
    for (const t of tops) if (!merged.length || merged[merged.length - 1]! - t > 0.45) merged.push(t);
    return merged;
  };

  /** Is there room for a standing body (feet at feetY) at (x, z)? Samples a thin column of points. */
  const bodyClear = (x: number, feetY: number, z: number, radius = 0.75, from = 0): boolean => {
    for (const [ox, oz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]] as const) {
      const sx = x + ox; const sz = z + oz;
      const candidates = near(sx, sz);
      for (const height of BODY_SAMPLE_HEIGHTS) {
        if (height < from) continue;
        const sy = feetY + height;
        for (const o of candidates) if (inside(o, sx, sy, sz)) return false;
      }
    }
    return true;
  };
  /** Is the vertical column at (x, z) free of geometry between y0 and y1? */
  const columnClear = (x: number, z: number, y0: number, y1: number, radius = 0.75): boolean => {
    const steps = Math.max(1, Math.ceil((y1 - y0) / 1.6));
    for (const [ox, oz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]] as const) {
      const sx = x + ox; const sz = z + oz;
      const candidates = near(sx, sz);
      for (let i = 0; i <= steps; i += 1) {
        const sy = y0 + ((y1 - y0) * i) / steps;
        for (const o of candidates) if (inside(o, sx, sy, sz)) return false;
      }
    }
    return true;
  };

  // ---- Sample standing spots on a regular grid, one per distinct surface ----
  const cells = Math.floor(bound / spacing);
  const stride = cells * 2 + 1;
  const cellKey = (i: number, j: number) => (i + cells) * stride + (j + cells);
  const cellNodes = new Map<number, number[]>();
  const xsList: number[] = []; const ysList: number[] = []; const zsList: number[] = [];
  const bouncerNode: boolean[] = [];
  for (let i = -cells; i <= cells; i += 1) {
    for (let j = -cells; j <= cells; j += 1) {
      const x = i * spacing; const z = j * spacing;
      for (const top of topsAt(x, z)) {
        if (!bodyClear(x, top, z)) continue;
        if (hazard(x, top, z)) continue;
        const id = xsList.length;
        xsList.push(x); ysList.push(top); zsList.push(z);
        let onBouncer = false;
        for (const o of near(x, z)) {
          if (!o.bouncer || Math.abs(o.top - top) > 0.2) continue;
          const l = local(o, x, o.top, z);
          if (Math.abs(l.x) <= o.hx + 0.3 && Math.abs(l.z) <= o.hz + 0.3) { onBouncer = true; break; }
        }
        bouncerNode.push(onBouncer);
        const key = cellKey(i, j);
        const list = cellNodes.get(key);
        if (list) list.push(id); else cellNodes.set(key, [id]);
      }
    }
  }
  const count = xsList.length;
  const xs = Float32Array.from(xsList); const ys = Float32Array.from(ysList); const zs = Float32Array.from(zsList);
  const edges: NavEdge[][] = Array.from({ length: count }, () => []);

  // ---- Walk / step-jump / drop links between neighbouring cells ----
  const hasSurfaceNear = (x: number, z: number, y: number, tolerance: number): number | null => {
    let best: number | null = null;
    for (const top of topsAt(x, z)) if (Math.abs(top - y) <= tolerance && (best === null || Math.abs(top - y) < Math.abs(best - y))) best = top;
    return best;
  };
  for (let a = 0; a < count; a += 1) {
    const ax = xs[a]!; const ay = ys[a]!; const az = zs[a]!;
    const ci = Math.round(ax / spacing); const cj = Math.round(az / spacing);
    for (let di = -1; di <= 1; di += 1) {
      for (let dj = -1; dj <= 1; dj += 1) {
        if (!di && !dj) continue;
        const ni = ci + di; const nj = cj + dj;
        if (Math.abs(ni) > cells || Math.abs(nj) > cells) continue;
        const neighbours = cellNodes.get(cellKey(ni, nj));
        if (!neighbours) continue;
        for (const b of neighbours) {
          const bx = xs[b]!; const by = ys[b]!; const bz = zs[b]!;
          const dy = by - ay; const d = Math.hypot(bx - ax, bz - az);
          const mx = (ax + bx) / 2; const mz = (az + bz) / 2;
          if (Math.abs(dy) <= walkStep) {
            const midTop = hasSurfaceNear(mx, mz, (ay + by) / 2, Math.abs(dy) / 2 + 1.0);
            if (midTop === null || !bodyClear(mx, midTop, mz) || hazard(mx, midTop, mz)) continue;
            edges[a]!.push({ to: b, cost: d * (1 + Math.abs(dy) * 0.08), link: "walk" });
          } else if (dy > walkStep && dy <= jumpUp) {
            // A hop up onto a taller block: the space above the upper surface must be free, and there must be
            // ground under the middle of the hop (either level).
            if (!bodyClear(mx, by, mz) || hazard(mx, by, mz)) continue;
            if (hasSurfaceNear(mx, mz, ay, 0.8) === null && hasSurfaceNear(mx, mz, by, 0.8) === null) continue;
            edges[a]!.push({ to: b, cost: d * 1.3 + 3 + dy, link: "jump" });
          } else if (dy < -walkStep && dy >= -maxDrop) {
            // Walk off the ledge and fall onto the lower surface: free air beside the ledge and above the landing.
            if (!bodyClear(mx, ay, mz) || !columnClear(bx, bz, by + 1, ay + 4.9)) continue;
            edges[a]!.push({ to: b, cost: d + Math.min(40, -dy) * 0.25 + 1.5 + (-dy > 20 ? (-dy - 20) * 0.2 : 0), link: "drop" });
          }
        }
      }
    }
  }

  // ---- Fast lookup helpers ----
  const nodesAround = (x: number, z: number, radius: number): number[] => {
    const out: number[] = [];
    const ci = Math.round(x / spacing); const cj = Math.round(z / spacing);
    const reach = Math.ceil(radius / spacing);
    for (let di = -reach; di <= reach; di += 1) {
      for (let dj = -reach; dj <= reach; dj += 1) {
        const ni = ci + di; const nj = cj + dj;
        if (Math.abs(ni) > cells || Math.abs(nj) > cells) continue;
        const list = cellNodes.get(cellKey(ni, nj));
        if (list) for (const id of list) out.push(id);
      }
    }
    return out;
  };
  const nearest = (x: number, y: number, z: number, maxDistance = 12, yTolerance = 6): number => {
    let best = -1; let bestScore = Infinity;
    const ignoreY = Number.isNaN(y);
    for (const id of nodesAround(x, z, maxDistance)) {
      const dy = ignoreY ? 0 : ys[id]! - y;
      if (!ignoreY && Math.abs(dy) > yTolerance) continue;
      const horizontal = Math.hypot(xs[id]! - x, zs[id]! - z);
      if (horizontal > maxDistance) continue;
      const score = horizontal + Math.abs(dy) * 1.5;
      if (score < bestScore) { best = id; bestScore = score; }
    }
    return best;
  };
  const support = (x: number, feetY: number, z: number): number => {
    for (const radius of [6, 12, 24, 48]) {
      let best = -1; let bestScore = Infinity;
      for (const id of nodesAround(x, z, radius)) {
        const rise = ys[id]! - feetY;
        if (rise > 3.2) continue; // can't be standing on something far above its feet
        const horizontal = Math.hypot(xs[id]! - x, zs[id]! - z);
        if (horizontal > radius) continue;
        const score = horizontal + Math.max(0, -rise) * 0.35 + Math.max(0, rise) * 2;
        if (score < bestScore) { best = id; bestScore = score; }
      }
      if (best >= 0) return best;
    }
    return -1;
  };

  // ---- Ladders: join the ground at the foot to the surfaces at the top ----
  for (const ladder of options.ladders ?? []) {
    const baseX = ladder.x; const baseZ = ladder.z;
    const foot: number[] = []; const head: number[] = [];
    for (const id of nodesAround(baseX, baseZ, 9)) {
      const dx = xs[id]! - baseX; const dz = zs[id]! - baseZ;
      const horizontal = Math.hypot(dx, dz);
      if (horizontal > 9) continue;
      const y = ys[id]!;
      const side = dx * ladder.normalX + dz * ladder.normalZ;
      if (y >= ladder.minY - 4.5 && y <= ladder.minY + 2.2 && horizontal <= 6.5) foot.push(id);
      else if (y >= ladder.maxY - 2.5 && y <= ladder.maxY + 4.5 && Math.abs(side) <= 8) head.push(id);
    }
    const nearestTo = (list: number[], limit: number): number[] => list
      .map((id) => ({ id, d: Math.hypot(xs[id]! - baseX, zs[id]! - baseZ) }))
      .sort((p, q) => p.d - q.d).slice(0, limit).map((item) => item.id);
    for (const a of nearestTo(foot, 4)) {
      for (const b of nearestTo(head, 4)) {
        const rise = ys[b]! - ys[a]!;
        if (rise < 3) continue;
        edges[a]!.push({ to: b, cost: 6 + rise * 0.6, link: "ladder" });
        edges[b]!.push({ to: a, cost: 6 + rise * 0.5, link: "ladder" });
      }
    }
  }

  // ---- Trampolines: launch up, then steer onto a surface within reach on the way down ----
  const BOUNCE_VELOCITY = 95; const BOUNCE_GRAVITY = 45; const AIR_SPEED = 15;
  const bounceApex = (BOUNCE_VELOCITY * BOUNCE_VELOCITY) / (2 * BOUNCE_GRAVITY);
  for (let a = 0; a < count; a += 1) {
    if (!bouncerNode[a]) continue;
    const ax = xs[a]!; const ay = ys[a]!; const az = zs[a]!;
    const picks: Array<{ b: number; score: number }> = [];
    for (const b of nodesAround(ax, az, 34)) {
      if (b === a || bouncerNode[b]) continue;
      const rise = ys[b]! - ay;
      if (rise < 6 || rise > bounceApex - 8) continue; // only worth it to gain height
      const fall = Math.sqrt((2 * (bounceApex - rise)) / BOUNCE_GRAVITY);
      const reach = AIR_SPEED * fall * 0.8;
      const d = Math.hypot(xs[b]! - ax, zs[b]! - az);
      if (d < 3 || d > reach) continue;
      if (!columnClear(ax, az, ay + 3, Math.min(ay + bounceApex, ys[b]! + 8), 1.0)) continue;
      picks.push({ b, score: d - rise * 0.2 });
    }
    picks.sort((p, q) => p.score - q.score);
    const chosen: number[] = [];
    for (const pick of picks) {
      if (chosen.length >= 12) break;
      if (chosen.every((c) => Math.hypot(xs[c]! - xs[pick.b]!, zs[c]! - zs[pick.b]!, (ys[c]! - ys[pick.b]!) * 0.5) > 9)) chosen.push(pick.b);
    }
    for (const b of chosen) edges[a]!.push({ to: b, cost: 30 + Math.abs(ys[b]! - ay) * 0.2, link: "bounce" });
  }

  // ---- Which nodes can a freshly spawned bot reach? ----
  const reachable = new Uint8Array(count);
  let reachableCount = 0;
  {
    const queue: number[] = [];
    for (const [sx, sy, sz] of options.spawns ?? []) {
      const start = nearest(sx, sy, sz, 10, 4);
      if (start >= 0 && !reachable[start]) { reachable[start] = 1; queue.push(start); }
    }
    for (let head = 0; head < queue.length; head += 1) {
      for (const edge of edges[queue[head]!]!) if (!reachable[edge.to]) { reachable[edge.to] = 1; queue.push(edge.to); }
    }
    reachableCount = queue.length;
  }
  const reachableList = (() => { const out: number[] = []; for (let i = 0; i < count; i += 1) if (reachable[i]) out.push(i); return out; })();

  // ---- A* search ----
  const gScore = new Float64Array(count);
  const stamp = new Uint32Array(count);
  const closed = new Uint32Array(count);
  const cameFrom = new Int32Array(count);
  let generation = 0;
  const find = (start: number, goal: number, goalX: number, goalZ: number, goalFeetY = Number.NaN): NavPathResult => {
    if (start < 0 || start >= count) return { path: [], reached: false };
    generation += 1;
    const heapF: number[] = []; const heapN: number[] = [];
    const push = (f: number, n: number) => {
      let i = heapF.length; heapF.push(f); heapN.push(n);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p]! <= heapF[i]!) break;
        [heapF[p], heapF[i]] = [heapF[i]!, heapF[p]!]; [heapN[p], heapN[i]] = [heapN[i]!, heapN[p]!];
        i = p;
      }
    };
    const pop = (): number => {
      const top = heapN[0]!; const lastF = heapF.pop()!; const lastN = heapN.pop()!;
      if (heapF.length) {
        heapF[0] = lastF; heapN[0] = lastN; let i = 0;
        for (;;) {
          const l = i * 2 + 1; const r = l + 1; let m = i;
          if (l < heapF.length && heapF[l]! < heapF[m]!) m = l;
          if (r < heapF.length && heapF[r]! < heapF[m]!) m = r;
          if (m === i) break;
          [heapF[m], heapF[i]] = [heapF[i]!, heapF[m]!]; [heapN[m], heapN[i]] = [heapN[i]!, heapN[m]!];
          i = m;
        }
      }
      return top;
    };
    const heuristic = (n: number) => Math.hypot(xs[n]! - goalX, zs[n]! - goalZ) + (Number.isNaN(goalFeetY) ? 0 : Math.abs(ys[n]! - goalFeetY) * 0.15);
    gScore[start] = 0; stamp[start] = generation; cameFrom[start] = -1;
    push(heuristic(start), start);
    let best = start; let bestH = heuristic(start); let expansions = 0; let found = false;
    while (heapF.length && expansions < 60_000) {
      const n = pop();
      if (closed[n] === generation) continue;
      closed[n] = generation; expansions += 1;
      if (n === goal) { found = true; best = n; break; }
      const h = heuristic(n);
      if (h < bestH) { bestH = h; best = n; }
      for (const edge of edges[n]!) {
        const next = edge.to;
        if (closed[next] === generation) continue;
        const g = gScore[n]! + edge.cost;
        if (stamp[next] !== generation || g < gScore[next]!) {
          stamp[next] = generation; gScore[next] = g; cameFrom[next] = n;
          push(g + heuristic(next), next);
        }
      }
    }
    const path: number[] = [];
    for (let n = best; n >= 0; n = cameFrom[n]!) { path.push(n); if (path.length > 4000) break; }
    path.reverse();
    return { path, reached: found };
  };

  const randomReachable = (accept?: (x: number, y: number, z: number, node: number) => boolean, tries = 40): number => {
    if (!reachableList.length) return -1;
    for (let attempt = 0; attempt < tries; attempt += 1) {
      const node = reachableList[Math.floor(Math.random() * reachableList.length)]!;
      if (!accept || accept(xs[node]!, ys[node]!, zs[node]!, node)) return node;
    }
    return -1;
  };

  return { label: options.label, count, xs, ys, zs, edges, reachable, reachableCount, nearest, support, find, randomReachable };
}

/** Returns the link used to get from `from` to `to`, if they are directly joined. */
export function linkBetween(nav: GameNav, from: number, to: number): NavLink | null {
  for (const edge of nav.edges[from] ?? []) if (edge.to === to) return edge.link;
  return null;
}
