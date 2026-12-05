import type {
  CrossroadsPartData,
  CrossroadsPlaceData,
  CrossroadsSpawnData,
} from '@/game/types';

export interface DodgeTeapotsSourcePart {
  name: string;
  path: string;
  className: string;
  position: [number, number, number];
  rotation: number[][];
  size: [number, number, number];
  color: [number, number, number];
  material: number;
  shape: number | null;
  transparency: number;
  reflectance: number;
  anchored: boolean;
  canCollide: boolean;
}

export interface DodgeTeapotsSourceMap {
  id: string;
  name: string;
  parts: DodgeTeapotsSourcePart[];
}

export interface DodgeTeapotsWorldData {
  schemaVersion: number;
  sourceModel: string;
  sourcePartCount: number;
  worldParts: DodgeTeapotsSourcePart[];
  maps: DodgeTeapotsSourceMap[];
  spawnPoints: DodgeTeapotsSourcePart[];
  landmarks: {
    win: DodgeTeapotsSourcePart;
    winner: DodgeTeapotsSourcePart;
  };
}

export interface DodgeTeapotsPlace extends CrossroadsPlaceData {
  sourceWorld: DodgeTeapotsWorldData;
  activeMapIndex: number;
}

const matrixToRotation = (matrix: number[][]): CrossroadsPartData['rotation'] => [
  matrix[0]?.[0] ?? 1, matrix[0]?.[1] ?? 0, matrix[0]?.[2] ?? 0,
  matrix[1]?.[0] ?? 0, matrix[1]?.[1] ?? 1, matrix[1]?.[2] ?? 0,
  matrix[2]?.[0] ?? 0, matrix[2]?.[1] ?? 0, matrix[2]?.[2] ?? 1,
];

export function toDodgeTeapotsPart(part: DodgeTeapotsSourcePart): CrossroadsPartData {
  const [red, green, blue] = part.color;
  return {
    name: part.name,
    path: part.path.split('/'),
    position: [...part.position],
    rotation: matrixToRotation(part.rotation),
    size: [...part.size],
    color: (Math.round(red * 255) << 16) | (Math.round(green * 255) << 8) | Math.round(blue * 255),
    brickColor: 194,
    material: part.material,
    shape: part.shape ?? 1,
    transparency: part.transparency,
    reflectance: part.reflectance,
    canCollide: part.canCollide,
    className: part.className,
  };
}

function toSpawn(part: DodgeTeapotsSourcePart): CrossroadsSpawnData {
  const [red, green, blue] = part.color;
  return {
    name: part.name,
    position: [...part.position],
    rotation: matrixToRotation(part.rotation),
    size: [...part.size],
    teamColor: (Math.round(red * 255) << 16) | (Math.round(green * 255) << 8) | Math.round(blue * 255),
    neutral: true,
    enabled: true,
  };
}

export function buildDodgeTeapotsPlace(
  world: DodgeTeapotsWorldData,
  mapIndex: number,
): DodgeTeapotsPlace {
  if (!world.maps.length || !world.spawnPoints.length) {
    throw new Error('The Teapots place file has no arenas or spawn points.');
  }
  const safeMapIndex = ((Math.floor(mapIndex) % world.maps.length) + world.maps.length) % world.maps.length;
  const activeMap = world.maps[safeMapIndex];
  const parts = [...world.worldParts, ...activeMap.parts].map(toDodgeTeapotsPart);
  const spawns = world.spawnPoints.map(toSpawn);
  const bounds: CrossroadsPlaceData['bounds'] = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  for (const part of parts) {
    const [x, y, z] = part.position;
    const [sx, sy, sz] = part.size;
    const r = part.rotation;
    const extent = [
      Math.abs(r[0]) * sx / 2 + Math.abs(r[1]) * sy / 2 + Math.abs(r[2]) * sz / 2,
      Math.abs(r[3]) * sx / 2 + Math.abs(r[4]) * sy / 2 + Math.abs(r[5]) * sz / 2,
      Math.abs(r[6]) * sx / 2 + Math.abs(r[7]) * sy / 2 + Math.abs(r[8]) * sz / 2,
    ];
    for (let axis = 0; axis < 3; axis += 1) {
      bounds[0][axis] = Math.min(bounds[0][axis], part.position[axis] - extent[axis]);
      bounds[1][axis] = Math.max(bounds[1][axis], part.position[axis] + extent[axis]);
    }
  }
  return {
    format: 'roblox-dodge-teapots-place-v1',
    sourcePlace: world.sourceModel,
    sourcePartCount: world.sourcePartCount,
    sourceScripts: [],
    topLevelModels: [activeMap.name],
    spawn: spawns[0]!,
    spawns,
    bounds,
    parts,
    sourceWorld: world,
    activeMapIndex: safeMapIndex,
  };
}
