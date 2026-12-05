import * as THREE from 'three';

export interface DebrisPiece {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotationVelocity: THREE.Vector3;
  startedAt: number;
  expiresAt: number;
}

const debrisBox = new THREE.BoxGeometry(1, 1, 1);
const MAX_DEBRIS_PIECES = 360;
const DEBRIS_LIFETIME = 3.6;

function disposePiece(piece: DebrisPiece) {
  piece.mesh.parent?.remove(piece.mesh);
  const materials = Array.isArray(piece.mesh.material)
    ? piece.mesh.material
    : [piece.mesh.material];
  materials.forEach((material) => material.dispose());
}

function addPiece(
  scene: THREE.Scene,
  debris: DebrisPiece[],
  mesh: THREE.Mesh,
  elapsed: number,
  velocity: THREE.Vector3,
  lifetime = DEBRIS_LIFETIME,
) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  debris.push({
    mesh,
    velocity,
    rotationVelocity: new THREE.Vector3(
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14,
    ),
    startedAt: elapsed,
    expiresAt: elapsed + lifetime,
  });

  while (debris.length > MAX_DEBRIS_PIECES) {
    disposePiece(debris.shift()!);
  }
}

export function scatterBricks(
  scene: THREE.Scene,
  debris: DebrisPiece[],
  source: THREE.Mesh,
  size: [number, number, number],
  color: number,
  elapsed: number,
) {
  source.updateWorldMatrix(true, false);
  const origin = source.getWorldPosition(new THREE.Vector3());
  const orientation = source.getWorldQuaternion(new THREE.Quaternion());
  const count = Math.min(
    7,
    Math.max(2, Math.ceil(Math.cbrt(size[0] * size[1] * size[2]) * 0.8)),
  );

  for (let index = 0; index < count; index += 1) {
    const piece = new THREE.Mesh(
      debrisBox,
      new THREE.MeshLambertMaterial({
        color,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }),
    );
    const localOffset = new THREE.Vector3(
      (Math.random() - 0.5) * size[0] * 0.8,
      (Math.random() - 0.5) * size[1] * 0.8,
      (Math.random() - 0.5) * size[2] * 0.8,
    ).applyQuaternion(orientation);
    piece.position.copy(origin).add(localOffset);
    piece.quaternion.copy(orientation);
    piece.scale.set(
      0.55 + Math.random() * 0.3,
      0.55 + Math.random() * 0.3,
      0.55 + Math.random() * 0.3,
    );

    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 15,
      5 + Math.random() * 14,
      (Math.random() - 0.5) * 15,
    );
    addPiece(scene, debris, piece, elapsed, velocity);
  }
}

export function scatterCharacter(
  scene: THREE.Scene,
  debris: DebrisPiece[],
  avatar: THREE.Group,
  elapsed: number,
) {
  avatar.updateWorldMatrix(true, true);
  // Avatar body parts are meshes nested under named limb pivots. Include both
  // the actual mesh names and the classic clothing shells so local and remote
  // brick-death effects break apart the whole visible avatar, not only its head.
  const bodyPartNames = new Set([
    'Left Leg', 'Right Leg', 'Torso', 'Left Arm', 'Right Arm', 'Head',
    'Left Leg Mesh', 'Right Leg Mesh', 'Left Arm Mesh', 'Right Arm Mesh', 'Torso Mesh',
  ]);

  avatar.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const lowerName = object.name.toLowerCase();
    const isCatalogClothing = lowerName.includes('catalog shirt') || lowerName.includes('catalog pants');
    if (!bodyPartNames.has(object.name) && !isCatalogClothing) return;

    const fragment = object.clone();
    fragment.material = Array.isArray(object.material)
      ? object.material.map((material) => {
          const copy = material.clone();
          const fadeMaterial = copy as THREE.Material & {
            transparent: boolean;
            opacity: number;
            depthWrite: boolean;
          };
          fadeMaterial.transparent = true;
          fadeMaterial.opacity = 1;
          fadeMaterial.depthWrite = false;
          return copy;
        })
      : (() => {
          const copy = object.material.clone();
          const fadeMaterial = copy as THREE.Material & {
            transparent: boolean;
            opacity: number;
            depthWrite: boolean;
          };
          fadeMaterial.transparent = true;
          fadeMaterial.opacity = 1;
          fadeMaterial.depthWrite = false;
          return copy;
        })();
    fragment.position.copy(object.getWorldPosition(new THREE.Vector3()));
    fragment.quaternion.copy(object.getWorldQuaternion(new THREE.Quaternion()));
    fragment.scale.copy(object.getWorldScale(new THREE.Vector3()));
    fragment.rotation.x += (Math.random() - 0.5) * 0.18;
    fragment.rotation.z += (Math.random() - 0.5) * 0.18;

    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 13,
      7 + Math.random() * 11,
      (Math.random() - 0.5) * 13,
    );
    addPiece(scene, debris, fragment, elapsed, velocity);
  });
}

export function updateDebris(
  debris: DebrisPiece[],
  elapsed: number,
  dt: number,
  groundAt: (x: number, z: number, maxY: number) => number | undefined,
) {
  for (let index = debris.length - 1; index >= 0; index -= 1) {
    const piece = debris[index];
    piece.velocity.y -= 112 * dt;
    piece.mesh.position.addScaledVector(piece.velocity, dt);
    piece.mesh.rotation.x += piece.rotationVelocity.x * dt;
    piece.mesh.rotation.y += piece.rotationVelocity.y * dt;
    piece.mesh.rotation.z += piece.rotationVelocity.z * dt;
    piece.velocity.x *= Math.max(0, 1 - dt * 0.2);
    piece.velocity.z *= Math.max(0, 1 - dt * 0.2);

    const ground = groundAt(
      piece.mesh.position.x,
      piece.mesh.position.z,
      piece.mesh.position.y + 0.15,
    );
    const halfHeight = Math.max(
      piece.mesh.scale.x,
      piece.mesh.scale.y,
      piece.mesh.scale.z,
    ) * 0.5;
    if (ground !== undefined && piece.mesh.position.y - halfHeight < ground) {
      piece.mesh.position.y = ground + halfHeight;
      if (piece.velocity.y < -2) piece.velocity.y *= -0.28;
      else piece.velocity.y = 0;
      piece.velocity.x *= 0.72;
      piece.velocity.z *= 0.72;
      piece.rotationVelocity.multiplyScalar(0.72);
    }

    const remaining = piece.expiresAt - elapsed;
    if (remaining <= 0) {
      disposePiece(piece);
      debris.splice(index, 1);
      continue;
    }
    if (remaining < 0.9) {
      const opacity = remaining / 0.9;
      const materials = Array.isArray(piece.mesh.material)
        ? piece.mesh.material
        : [piece.mesh.material];
      materials.forEach((material) => {
        const fadeMaterial = material as THREE.Material & { opacity: number };
        fadeMaterial.opacity = opacity;
      });
    }
  }
}

export function clearDebris(debris: DebrisPiece[]) {
  debris.forEach(disposePiece);
  debris.length = 0;
}


/** Minecraft-style square pixels burst away after the red-tinted avatar falls over. */
export function scatterMinecraftParticles(
  scene: THREE.Scene,
  debris: DebrisPiece[],
  avatar: THREE.Group,
  elapsed: number,
) {
  avatar.updateWorldMatrix(true, true);
  const origin = avatar.getWorldPosition(new THREE.Vector3());
  const palette = ['#d83b3b', '#a9252e', '#79252a', '#f1c2a0', '#e8d6b0'];
  for (let index = 0; index < 28; index += 1) {
    const size = 0.07 + Math.random() * 0.13;
    const color = palette[Math.floor(Math.random() * palette.length)]!;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.98, depthWrite: false }),
    );
    mesh.position.copy(origin).add(new THREE.Vector3(
      (Math.random() - 0.5) * 1.6,
      (Math.random() - 0.5) * 3.6,
      (Math.random() - 0.5) * 0.8,
    ));
    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 9,
      3 + Math.random() * 9,
      (Math.random() - 0.5) * 9,
    );
    addPiece(scene, debris, mesh, elapsed, velocity, 1.3 + Math.random() * 0.45);
  }
}
