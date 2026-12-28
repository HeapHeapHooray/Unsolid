import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Shared physical constants for dominoes
export const DOMINO_W = 0.42;
export const DOMINO_H = 1.00;
export const DOMINO_D = 0.15;
export const DOMINO_SPACING = 0.54;

/**
 * Converts a local (lx, ly, lz) coordinate inside a part placed at (x, z, rotation)
 * to world coordinates matching Three.js & Cannon-es Y-up right-handed rotation.
 */
export function localToWorldPos(part, lx, ly, lz) {
  const c = Math.cos(part.rotation);
  const s = Math.sin(part.rotation);
  return {
    x: part.x + lx * c + lz * s,
    y: ly,
    z: part.z - lx * s + lz * c,
  };
}

/**
 * Computes a world CANNON.Quaternion for a part rotation + optional extra local Y / X / Z Euler.
 */
export function localToWorldQuat(part, extraY = 0, extraX = 0, extraZ = 0) {
  const qPart = new CANNON.Quaternion();
  qPart.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), part.rotation + extraY);
  if (extraX !== 0 || extraZ !== 0) {
    const qTilt = new CANNON.Quaternion();
    qTilt.setFromEuler(extraX, 0, extraZ);
    return qPart.mult(qTilt);
  }
  return qPart;
}

/**
 * Syncs a Three.js Object3D's position & quaternion to a Cannon-es Body.
 */
export function syncMeshToBody(mesh, body) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}

/**
 * Measures how upright a Cannon-es body is: 1.0 = straight up, 0.0 = lying flat.
 */
const _tmpQ = new THREE.Quaternion();
const _tmpUp = new THREE.Vector3();
export function getBodyUpDot(body) {
  _tmpQ.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
  _tmpUp.set(0, 1, 0).applyQuaternion(_tmpQ);
  return _tmpUp.y;
}

/**
 * Shared aesthetic materials for warm architectural craftsmanship.
 */
export const MATERIALS = {
  woodDark: new THREE.MeshStandardMaterial({ color: '#5c4330', roughness: 0.72, metalness: 0.06 }),
  woodMid: new THREE.MeshStandardMaterial({ color: '#9c7853', roughness: 0.68, metalness: 0.05 }),
  woodLight: new THREE.MeshStandardMaterial({ color: '#cbb18d', roughness: 0.7, metalness: 0.04 }),
  brass: new THREE.MeshStandardMaterial({ color: '#cf9b3c', roughness: 0.28, metalness: 0.78 }),
  copper: new THREE.MeshStandardMaterial({ color: '#c96c38', roughness: 0.34, metalness: 0.65 }),
  iron: new THREE.MeshStandardMaterial({ color: '#393634', roughness: 0.55, metalness: 0.52 }),
  steel: new THREE.MeshStandardMaterial({ color: '#bfc8d1', roughness: 0.22, metalness: 0.88 }),
  crimson: new THREE.MeshStandardMaterial({ color: '#bd3f3b', roughness: 0.42, metalness: 0.14 }),
  cobalt: new THREE.MeshStandardMaterial({ color: '#34639c', roughness: 0.42, metalness: 0.16 }),
  teal: new THREE.MeshStandardMaterial({ color: '#24787c', roughness: 0.42, metalness: 0.16 }),
  emerald: new THREE.MeshStandardMaterial({ color: '#2d8a57', roughness: 0.4, metalness: 0.16 }),
  slate: new THREE.MeshStandardMaterial({ color: '#5a6672', roughness: 0.62, metalness: 0.12 }),
};

/**
 * Builds a tactile domino Three.js mesh with subtle inlaid detail & glow-capable material.
 */
export function createDominoMesh({
  width = DOMINO_W,
  height = DOMINO_H,
  depth = DOMINO_D,
  color = '#faf5ea',
  accentColor = '#c58b32',
  metalness = 0.06,
  roughness = 0.44,
} = {}) {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
  });

  const tile = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), bodyMat);
  tile.castShadow = true;
  tile.receiveShadow = true;
  group.add(tile);

  // Subtle inlaid divider bar across center
  const bandMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.35,
    metalness: 0.55,
  });
  const band = new THREE.Mesh(new THREE.BoxGeometry(width * 0.76, 0.032, depth + 0.008), bandMat);
  group.add(band);

  // Two decorative inlaid dots
  const dotGeo = new THREE.CylinderGeometry(0.036, 0.036, depth + 0.01, 10);
  dotGeo.rotateX(Math.PI / 2);
  const dotTop = new THREE.Mesh(dotGeo, bandMat);
  dotTop.position.y = height * 0.24;
  const dotBot = new THREE.Mesh(dotGeo, bandMat);
  dotBot.position.y = -height * 0.24;
  group.add(dotTop, dotBot);

  group.userData.glowMaterial = bodyMat;
  return group;
}

/**
 * Helper to create a dynamic domino physics body placed at a local offset inside a part.
 */
export function createDominoBody(physics, part, {
  lx = 0,
  ly = DOMINO_H / 2,
  lz = 0,
  extraY = 0,
  width = DOMINO_W,
  height = DOMINO_H,
  depth = DOMINO_D,
  mass = 1.0,
} = {}) {
  const pos = localToWorldPos(part, lx, ly, lz);
  const quat = localToWorldQuat(part, extraY);
  const body = new CANNON.Body({
    mass,
    material: physics.materials.domino,
    linearDamping: 0.05,
    angularDamping: 0.08,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(width / 2, height / 2, depth / 2)));
  body.position.set(pos.x, pos.y, pos.z);
  body.quaternion.copy(quat);
  physics.addBody(body);
  return body;
}

/**
 * Adds a static box collider at a local offset inside a part.
 */
export function createStaticBox(physics, part, {
  lx = 0,
  ly = 0,
  lz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  extraY = 0,
  extraX = 0,
  extraZ = 0,
  material = null,
} = {}) {
  const pos = localToWorldPos(part, lx, ly, lz);
  const quat = localToWorldQuat(part, extraY, extraX, extraZ);
  const body = new CANNON.Body({
    mass: 0,
    material: material || physics.materials.mechanism,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
  body.position.set(pos.x, pos.y, pos.z);
  body.quaternion.copy(quat);
  physics.addBody(body);
  return body;
}

/**
 * Tags every mesh inside a Three.js Group with partId for raycasting selection/deletion.
 */
export function tagPartGroup(group, partId) {
  group.userData.partId = partId;
  group.traverse((child) => {
    child.userData.partId = partId;
  });
}

/**
 * Creates a small directional floor chevron indicator on a part's baseplate.
 */
export function createArrowChevron(color = '#c56a2d', scale = 1) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.22 * scale);
  shape.lineTo(0.16 * scale, -0.1 * scale);
  shape.lineTo(0.06 * scale, -0.1 * scale);
  shape.lineTo(0, 0.03 * scale);
  shape.lineTo(-0.06 * scale, -0.1 * scale);
  shape.lineTo(-0.16 * scale, -0.1 * scale);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2); // Lay flat on XZ plane pointing +Z
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}
