export interface CrossroadsPartData {
  name: string;
  path: string[];
  position: [number, number, number];
  rotation: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  size: [number, number, number];
  color: number;
  brickColor: number;
  material: number;
  shape: number;
  transparency: number;
  reflectance: number;
  canCollide: boolean;
  className: string;
  /** Optional gameplay tag set by the place converter (e.g. SFOTH 'elevator', 'plate:3', 'blade:0'). */
  tag?: string;
  /** SFOTH: this block was a climbable Truss in the original place. */
  truss?: boolean;
  /** SFOTH conveyor belt: world-space velocity (studs/s) applied to anyone standing on top. */
  conveyor?: [number, number, number];
}

export interface CrossroadsSpawnData {
  name: string;
  position: [number, number, number];
  rotation: CrossroadsPartData['rotation'];
  size: [number, number, number];
  teamColor: number;
  neutral: boolean;
  enabled: boolean;
}

export interface CrossroadsLightingData {
  ambient: number;
  outdoorAmbient: number;
  brightness: number;
  fogColor: number;
  fogStart: number;
  fogEnd: number;
  globalShadows: boolean;
}

export interface CrossroadsPlaceData {
  format: string;
  sourcePlace: string;
  sourcePartCount: number;
  sourceScripts: string[];
  topLevelModels: string[];
  spawn: CrossroadsSpawnData;
  spawns: CrossroadsSpawnData[];
  lighting?: CrossroadsLightingData;
  bounds: [[number, number, number], [number, number, number]];
  parts: CrossroadsPartData[];
  /** Optional per-game gameplay data (SFOTH world features). */
  features?: unknown;
}
