import * as THREE from 'three';

export const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Shared physical constants for dominoes
export const DOMINO_W = 0.42;
export const DOMINO_H = 1.00;
export const DOMINO_D = 0.15;
export const DOMINO_SPACING = 0.54;

export function vecLenSq(v) {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

export function vecLen(v) {
  return Math.hypot(v.x, v.y, v.z);
}

/**
 * Converts a local (lx, ly, lz) coordinate inside a part placed at (x, z, rotation)
 * to world coordinates matching Three.js & Rapier3D Y-up right-handed rotation.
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
 * Computes a world quaternion {x, y, z, w} for a part rotation + optional extra local Y / X / Z Euler.
 */
const _qAxisY = new THREE.Vector3(0, 1, 0);
const _eTilt = new THREE.Euler();
const _qTilt = new THREE.Quaternion();
export function localToWorldQuat(part, extraY = 0, extraX = 0, extraZ = 0) {
  const qPart = new THREE.Quaternion().setFromAxisAngle(_qAxisY, part.rotation + extraY);
  if (extraX !== 0 || extraZ !== 0) {
    _eTilt.set(extraX, 0, extraZ, 'XYZ');
    _qTilt.setFromEuler(_eTilt);
    qPart.multiply(_qTilt);
  }
  return { x: qPart.x, y: qPart.y, z: qPart.z, w: qPart.w };
}

/**
 * Syncs a Three.js Object3D's position & quaternion to a Rapier3D PhysicsBody.
 */
export function syncMeshToBody(mesh, body) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}

/**
 * Measures how upright a PhysicsBody is: 1.0 = straight up, 0.0 = lying flat.
 */
const _tmpQ = new THREE.Quaternion();
const _tmpUp = new THREE.Vector3();
const _tmpAxis = new THREE.Vector3();
export function getBodyUpDot(body) {
  _tmpQ.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
  _tmpUp.set(0, 1, 0).applyQuaternion(_tmpQ);
  return _tmpUp.y;
}

/**
 * Preserves kinetic energy along a domino's actual instantaneous fall direction
 * once it has genuinely tipped past unstable equilibrium (> 15 deg) and before
 * hitting the floor (< 74 deg), preventing solver/friction dissipation from
 * stalling long chains, curves, splitters, bridges, or oscillators.
 */
export function applyKineticPreservation(body, targetOmega = 7.4) {
  _tmpQ.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
  _tmpUp.set(0, 1, 0).applyQuaternion(_tmpQ);
  const upY = _tmpUp.y;
  if (upY >= 0.965 || upY <= 0.28) return;

  _tmpAxis.crossVectors(WORLD_UP, _tmpUp);
  const axisLen = _tmpAxis.length();
  if (axisLen < 1e-4) return;
  _tmpAxis.divideScalar(axisLen);

  const curOmega =
    body.angularVelocity.x * _tmpAxis.x +
    body.angularVelocity.y * _tmpAxis.y +
    body.angularVelocity.z * _tmpAxis.z;

  if (curOmega < targetOmega) {
    const boost = Math.min(targetOmega - curOmega, 2.2);
    body.setAngularVelocity(
      body.angularVelocity.x + _tmpAxis.x * boost,
      body.angularVelocity.y + _tmpAxis.y * boost,
      body.angularVelocity.z + _tmpAxis.z * boost
    );
  }
}

/**
 * Keeps a domino locked upright and immune to floor/baseplate jitter until
 * explicitly struck by an actively moving pusher, marble, hammer, or falling domino.
 *
 * - Face & diagonal strikes tip the domino cleanly along its facing axis.
 * - Near-90 deg lateral strikes push a free domino strictly laterally (not forward),
 *   and are ignored on one-way hinged dominoes.
 * - When forwardOnly=true (Hinged Domino diode), only forward/diagonal strikes along +localZ trigger it.
 */
export function attachArmGuard(body, uprightPos, uprightQuat, {
  strikeImpulse = 2.4,
  forwardOnly = false,
  canUnarm = null,
  onUnarm = null,
} = {}) {
  const state = { armed: true };
  body.userData = { ...(body.userData || {}), isDomino: true, armed: true };

  // Precompute this domino's upright local +Z (forward) and +X (lateral) axes in XZ plane
  const _uQ = new THREE.Quaternion(uprightQuat.x, uprightQuat.y, uprightQuat.z, uprightQuat.w);
  const _fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(_uQ);
  const fwdLen = Math.hypot(_fwd.x, _fwd.z) || 1;
  const fwdX = _fwd.x / fwdLen;
  const fwdZ = _fwd.z / fwdLen;
  const latX = fwdZ;
  const latZ = -fwdX;

  function lockUpright() {
    if (body.lockQuiet) {
      body.lockQuiet(uprightPos, uprightQuat);
    } else {
      body.setPosition(uprightPos.x, uprightPos.y, uprightPos.z);
      body.setQuaternion(uprightQuat.x, uprightQuat.y, uprightQuat.z, uprightQuat.w);
      body.setVelocity(0, 0, 0);
      body.setAngularVelocity(0, 0, 0);
      body.zeroForces();
    }
  }

  // Start immediately asleep at exact upright pose (zero solver cost while armed!)
  lockUpright();
  body.userData._reSleepArmed = () => {
    if (state.armed) lockUpright();
  };

  function unarm(dirX = 0, dirZ = 0, impulseMag = strikeImpulse) {
    if (!state.armed) return false;
    state.armed = false;
    body.userData.armed = false;
    body.wake?.();
    if (impulseMag > 0 && (dirX !== 0 || dirZ !== 0)) {
      const len = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / len;
      const nz = dirZ / len;
      body.applyImpulseAtOffset(nx * impulseMag, 0.04, nz * impulseMag, 0, 0.32, 0);
    }
    onUnarm?.();
    return true;
  }

  function rearm() {
    state.armed = true;
    body.userData.armed = true;
    lockUpright();
  }

  body.addEventListener('collide', (e) => {
    if (!state.armed) return;
    if (canUnarm && !canUnarm()) return;
    const other = e.body;
    if (!other) return;
    const oud = other.userData || {};

    // Ignore ground plane, baseplates, bridge stairs, walls, and stationary upright dominoes
    if (oud.isStructure) return;
    if (oud.isDomino && oud.armed) return;

    // Use pre-impact velocities (captured before Rapier's solver bounces the striker) when faster
    const vUse = vecLenSq(other.preVelocity || other.velocity) >= vecLenSq(other.velocity)
      ? (other.preVelocity || other.velocity)
      : other.velocity;
    const wUse = vecLenSq(other.preAngularVelocity || other.angularVelocity) >= vecLenSq(other.angularVelocity)
      ? (other.preAngularVelocity || other.angularVelocity)
      : other.angularVelocity;

    const speedSq = vecLenSq(vUse) + vecLenSq(wUse) * 0.25;
    if (oud.isStriker) {
      if (speedSq < 0.18) return;
    } else if (oud.isDomino) {
      if (speedSq < 0.28 && getBodyUpDot(other) > 0.94) return;
    } else if (speedSq < 0.45) {
      return;
    }

    // Compute actual strike direction from the impacting body's moving upper half (v + w x up*0.45)
    _tmpQ.set(other.quaternion.x, other.quaternion.y, other.quaternion.z, other.quaternion.w);
    _tmpUp.set(0, 0.45, 0).applyQuaternion(_tmpQ);
    const tipVx = vUse.x + (wUse.y * _tmpUp.z - wUse.z * _tmpUp.y);
    const tipVz = vUse.z + (wUse.x * _tmpUp.y - wUse.y * _tmpUp.x);
    const tipLen = Math.hypot(tipVx, tipVz);

    const posDx = body.position.x - other.position.x;
    const posDz = body.position.z - other.position.z;
    const posLen = Math.hypot(posDx, posDz);

    let nx, nz;
    if (tipLen > 0.45) {
      nx = tipVx / tipLen;
      nz = tipVz / tipLen;
    } else if (posLen > 1e-4) {
      nx = posDx / posLen;
      nz = posDz / posLen;
    } else {
      return;
    }

    const dotVelFwd = tipLen > 0.45 ? (tipVx / tipLen) * fwdX + (tipVz / tipLen) * fwdZ : -9;
    const dotPosFwd = posLen > 1e-4 ? (posDx / posLen) * fwdX + (posDz / posLen) * fwdZ : -9;
    const dotFwd = nx * fwdX + nz * fwdZ;
    const dotLat = nx * latX + nz * latZ;

    // One-way diode (Hinged Domino): accepts forward & diagonal hits while blocking backward waves!
    if (forwardOnly) {
      if (Math.max(dotVelFwd, dotPosFwd) < 0.12) return;
      unarm(fwdX, fwdZ, strikeImpulse);
      return;
    }

    // Free domino: forward/diagonal hits tip along facing axis; near-90 deg T-bones tip laterally!
    if (Math.abs(dotFwd) >= 0.25) {
      const sign = dotFwd >= 0 ? 1 : -1;
      unarm(fwdX * sign, fwdZ * sign, strikeImpulse);
    } else {
      const sign = dotLat >= 0 ? 1 : -1;
      unarm(latX * sign, latZ * sign, strikeImpulse * 1.45);
    }
  });

  return {
    get armed() {
      return state.armed;
    },
    lockIfArmed() {
      // Zero WASM calls while body is already asleep at upright pose!
      if (state.armed && !body.isSleeping) lockUpright();
    },
    unarm,
    rearm,
  };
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

// Shared cached domino geometries so mechanism tiles reuse GPU buffers instead of allocating thousands
const _dominoGeoCache = new Map();
function getSharedDominoGeos(width, height, depth) {
  const key = `${width.toFixed(3)}|${height.toFixed(3)}|${depth.toFixed(3)}`;
  let entry = _dominoGeoCache.get(key);
  if (!entry) {
    const dotGeo = new THREE.CylinderGeometry(0.036, 0.036, depth + 0.01, 10);
    dotGeo.rotateX(Math.PI / 2);
    entry = {
      tileGeo: new THREE.BoxGeometry(width, height, depth),
      bandGeo: new THREE.BoxGeometry(width * 0.76, 0.032, depth + 0.008),
      dotGeo,
    };
    _dominoGeoCache.set(key, entry);
  }
  return entry;
}

const _bandMatCache = new Map();
function getSharedBandMat(accentColor) {
  let mat = _bandMatCache.get(accentColor);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.35,
      metalness: 0.55,
    });
    _bandMatCache.set(accentColor, mat);
  }
  return mat;
}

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
  const { tileGeo, bandGeo, dotGeo } = getSharedDominoGeos(width, height, depth);

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: new THREE.Color('#000000'),
    emissiveIntensity: 0,
  });

  const tile = new THREE.Mesh(tileGeo, bodyMat);
  tile.castShadow = true;
  tile.receiveShadow = true;
  group.add(tile);

  const bandMat = getSharedBandMat(accentColor);
  const band = new THREE.Mesh(bandGeo, bandMat);
  group.add(band);

  const dotTop = new THREE.Mesh(dotGeo, bandMat);
  dotTop.position.y = height * 0.24;
  const dotBot = new THREE.Mesh(dotGeo, bandMat);
  dotBot.position.y = -height * 0.24;
  group.add(dotTop, dotBot);

  group.userData.glowMaterial = bodyMat;
  return group;
}

/**
 * Helper to create a dynamic domino Rapier3D physics body placed at a local offset inside a part.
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
  startAsleep = true,
} = {}) {
  const pos = localToWorldPos(part, lx, ly, lz);
  const quat = localToWorldQuat(part, extraY);
  return physics.createBoxBody({
    hx: width / 2,
    hy: height / 2,
    hz: depth / 2,
    mass,
    position: pos,
    quaternion: quat,
    material: physics.materials.domino,
    linearDamping: 0.015,
    angularDamping: 0.02,
    trackCollisions: true,
    canSleep: true,
    startAsleep,
    userData: { isDomino: true },
  });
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
  return physics.createBoxBody({
    hx: sx / 2,
    hy: sy / 2,
    hz: sz / 2,
    mass: 0,
    position: pos,
    quaternion: quat,
    material: material || physics.materials.mechanism,
    trackCollisions: false,
    userData: { isStructure: true },
  });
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
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}
