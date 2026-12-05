import * as THREE from 'three';

/**
 * Ragdoll death: the torso topples under gravity and bounces once on the floor, while every limb is a
 * spring-damped pendulum that swings loose, hangs toward the ground and gets flung when the body lands.
 * Everything runs off a small per-avatar state so local and remote players share the same code.
 */
interface LimbState { rx: number; rz: number; vx: number; vz: number }
interface RagdollState {
  startedAt: number; side: 1 | -1; theta: number; omega: number; landed: boolean; spin: number;
  limbs: Record<string, LimbState>;
}
const LIMB_NAMES = ['Left Arm', 'Right Arm', 'Left Leg', 'Right Leg'] as const;
const TOPPLE = Math.PI * 0.49; // lying angle of the torso
const FLOOR_DROP = 0.42;       // how far the torso sinks when lying down

export function stepRagdoll(avatar: THREE.Group, originY: number, startedAt: number, progress: number, dt: number, findPart: (name: string) => THREE.Object3D | undefined): void {
  let state = avatar.userData.__ragdoll as RagdollState | undefined;
  if (!state || state.startedAt !== startedAt) {
    state = {
      startedAt, side: Math.random() < 0.5 ? -1 : 1, theta: 0, omega: 1.2, landed: false, spin: (Math.random() - 0.5) * 0.9,
      limbs: Object.fromEntries(LIMB_NAMES.map((name) => [name, { rx: 0, rz: 0, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4 }])),
    };
    avatar.userData.__ragdoll = state;
  }
  const step = Math.min(dt, 0.05);
  // Torso: accelerate over like a falling plank, bounce off the floor once, then settle.
  state.omega += (state.landed ? 0 : 24) * step;
  state.theta += state.omega * step;
  if (state.theta >= TOPPLE) {
    state.theta = TOPPLE;
    if (!state.landed) {
      state.landed = true; state.omega = -state.omega * 0.3;
      for (const limb of Object.values(state.limbs)) { limb.vz += (Math.random() - 0.5) * 12; limb.vx += (Math.random() - 0.5) * 9; }
    } else state.omega = 0;
  } else if (state.landed) {
    state.omega += (TOPPLE - state.theta) * 40 * step - state.omega * 5 * step;
  }
  const lean = Math.min(1, state.theta / TOPPLE);
  avatar.rotation.z = state.side * state.theta;
  avatar.rotation.x = Math.sin(lean * Math.PI) * 0.16 * state.side + state.spin * lean * 0.3;
  avatar.position.y = originY - FLOOR_DROP * lean + (state.landed ? Math.abs(Math.sin(progress * 8)) * 0.14 * Math.exp(-(progress - 0.35) * 3.4) : 0);
  // Limbs: pendulums that want to hang toward the world floor, with soft joint limits.
  const rootZ = avatar.rotation.z;
  for (const name of LIMB_NAMES) {
    const limb = findPart(name); const s = state.limbs[name]!;
    if (!limb) continue;
    const isArm = name.includes('Arm');
    const targetZ = THREE.MathUtils.clamp(-rootZ * (isArm ? 1 : 0.6), isArm ? -2.5 : -1.1, isArm ? 2.5 : 1.1) + (name.startsWith('Left') ? 1 : -1) * (isArm ? 0.2 : 0.08) * lean;
    const targetX = Math.sin(progress * 3 + (isArm ? 0 : 2)) * 0.12 * lean + (isArm ? 0 : -0.25 * lean);
    s.vz += ((targetZ - s.rz) * 75 - s.vz * 6.5) * step; s.rz += s.vz * step;
    s.vx += ((targetX - s.rx) * 60 - s.vx * 6.0) * step; s.rx += s.vx * step;
    limb.rotation.z = s.rz; limb.rotation.x = s.rx;
  }
}

export function clearRagdoll(avatar: THREE.Group): void {
  delete avatar.userData.__ragdoll;
}
