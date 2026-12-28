import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  DOMINO_W,
  DOMINO_H,
  DOMINO_D,
  MATERIALS,
  localToWorldPos,
  localToWorldQuat,
  syncMeshToBody,
  getBodyUpDot,
  createDominoMesh,
  createDominoBody,
  createArrowChevron,
  tagPartGroup,
} from './PartUtils.js';

/**
 * Standard ivory domino tile — pure kinetic reactivity.
 */
export function createStandardDomino(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const mesh = createDominoMesh({
    color: data.locked ? '#ede4d4' : '#faf6ee',
    accentColor: data.locked ? '#8d7960' : '#c58b32',
  });
  root.add(mesh);

  const body = createDominoBody(physics, data, {
    lx: 0,
    ly: DOMINO_H / 2,
    lz: 0,
  });

  syncMeshToBody(mesh, body);
  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let toppled = false;
  let glow = 0;

  return {
    id: data.id,
    type: 'domino',
    data,
    root,
    bodies: [body],
    stepPhysics() {
      const up = getBodyUpDot(body);
      if (!toppled && up < 0.84) {
        toppled = true;
        glow = 1.0;
        audio?.playDominoClack(0.72, 1.0);
        callbacks?.onDominoToppled?.(data.id);
      }
    },
    syncVisuals(dt) {
      syncMeshToBody(mesh, body);
      if (glow > 0) {
        glow = Math.max(0, glow - dt * 1.9);
        const mat = mesh.userData.glowMaterial;
        mat.emissive.set('#e59332');
        mat.emissiveIntensity = glow * 0.65;
      }
    },
  };
}

/**
 * Hinged Resettable Domino — excitable/repeatable tile that tips to transmit a wave,
 * enters a brief refractory cooldown, then springs smoothly back upright.
 * Essential for clocks, loops, and Turing-equivalent iteration!
 */
export function createHingedDomino(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  // Static floor hinge base
  const baseGroup = new THREE.Group();
  baseGroup.position.set(data.x, 0, data.z);
  baseGroup.rotation.y = data.rotation;

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.42), MATERIALS.iron);
  plate.position.y = 0.025;
  plate.receiveShadow = true;
  baseGroup.add(plate);

  // Brass hinge knuckles on left & right
  const pinGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.56, 12);
  pinGeo.rotateZ(Math.PI / 2);
  const pin = new THREE.Mesh(pinGeo, MATERIALS.brass);
  pin.position.set(0, 0.08, 0);
  baseGroup.add(pin);

  // Subtle forward arrow on plate
  const arrow = createArrowChevron('#e0a63b', 0.55);
  arrow.position.set(0, 0.056, 0.14);
  baseGroup.add(arrow);
  root.add(baseGroup);

  // Dynamic hinged tile mesh
  const tileH = DOMINO_H - 0.04;
  const tileMesh = createDominoMesh({
    width: DOMINO_W,
    height: tileH,
    depth: DOMINO_D,
    color: '#dfa73d',
    accentColor: '#3a2c1c',
    metalness: 0.48,
    roughness: 0.34,
  });
  root.add(tileMesh);

  // Static anchor body for the hinge
  const anchorPos = localToWorldPos(data, 0, 0.06, 0);
  const uprightQuat = localToWorldQuat(data);
  const anchorBody = new CANNON.Body({ mass: 0 });
  anchorBody.position.set(anchorPos.x, anchorPos.y, anchorPos.z);
  anchorBody.quaternion.copy(uprightQuat);
  physics.addBody(anchorBody);

  // Dynamic domino body hinged at its bottom edge
  const tileCenter = localToWorldPos(data, 0, 0.06 + tileH / 2, 0);
  const body = new CANNON.Body({
    mass: 1.05,
    material: physics.materials.domino,
    linearDamping: 0.04,
    angularDamping: 0.08,
  });
  body.addShape(new CANNON.Box(new CANNON.Vec3(DOMINO_W / 2, tileH / 2, DOMINO_D / 2)));
  body.position.set(tileCenter.x, tileCenter.y, tileCenter.z);
  body.quaternion.copy(uprightQuat);
  physics.addBody(body);

  const hinge = new CANNON.HingeConstraint(anchorBody, body, {
    pivotA: new CANNON.Vec3(0, 0, 0),
    axisA: new CANNON.Vec3(1, 0, 0),
    pivotB: new CANNON.Vec3(0, -tileH / 2, 0),
    axisB: new CANNON.Vec3(1, 0, 0),
    collideConnected: false,
  });
  physics.addConstraint(hinge);

  syncMeshToBody(tileMesh, body);
  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  // Excitable state machine: 'ready' -> 'falling' -> 'cooldown' -> 'resetting' -> 'ready'
  let state = 'ready';
  let timer = 0;
  let graceTimer = 0;
  let glow = 0;
  let resetStartQuat = new CANNON.Quaternion();
  const cooldownDuration = data.props?.cooldown ?? 0.48;
  const resetDuration = 0.32;

  const _qFrom = new THREE.Quaternion();
  const _qTo = new THREE.Quaternion(uprightQuat.x, uprightQuat.y, uprightQuat.z, uprightQuat.w);
  const _qCur = new THREE.Quaternion();
  const _localOffset = new THREE.Vector3();

  return {
    id: data.id,
    type: 'hinged_domino',
    data,
    root,
    bodies: [anchorBody, body],
    stepPhysics(dt) {
      if (graceTimer > 0) graceTimer -= dt;

      if (state === 'ready') {
        const up = getBodyUpDot(body);
        // Gentle stabilizing detent near vertical so slight table vibrations never false-fire
        if (up > 0.992 && body.angularVelocity.lengthSquared() < 0.15) {
          body.angularVelocity.scale(0.85, body.angularVelocity);
        }
        if (graceTimer <= 0 && up < 0.78) {
          state = 'falling';
          timer = 0;
          glow = 1.0;
          audio?.playDominoClack(0.78, 1.18);
          callbacks?.onDominoToppled?.(data.id);
        }
      } else if (state === 'falling') {
        timer += dt;
        const up = getBodyUpDot(body);
        if (up < 0.25 || timer > 0.24) {
          state = 'cooldown';
          timer = 0;
        }
      } else if (state === 'cooldown') {
        timer += dt;
        body.angularVelocity.scale(0.88, body.angularVelocity);
        if (timer >= cooldownDuration) {
          state = 'resetting';
          timer = 0;
          resetStartQuat.copy(body.quaternion);
          hinge.disable();
          body.collisionResponse = false;
          body.type = CANNON.Body.KINEMATIC;
          body.velocity.set(0, 0, 0);
          body.angularVelocity.set(0, 0, 0);
        }
      } else if (state === 'resetting') {
        timer += dt;
        const p = Math.min(timer / resetDuration, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        _qFrom.set(resetStartQuat.x, resetStartQuat.y, resetStartQuat.z, resetStartQuat.w);
        _qCur.slerpQuaternions(_qFrom, _qTo, ease);
        body.quaternion.set(_qCur.x, _qCur.y, _qCur.z, _qCur.w);

        // Keep bottom edge anchored to hinge pivot during kinematic slerp
        _localOffset.set(0, tileH / 2, 0).applyQuaternion(_qCur);
        body.position.set(
          anchorPos.x + _localOffset.x,
          anchorPos.y + _localOffset.y,
          anchorPos.z + _localOffset.z
        );

        if (p >= 1) {
          body.type = CANNON.Body.DYNAMIC;
          body.updateMassProperties();
          body.collisionResponse = true;
          body.position.set(tileCenter.x, tileCenter.y, tileCenter.z);
          body.quaternion.copy(uprightQuat);
          body.velocity.set(0, 0, 0);
          body.angularVelocity.set(0, 0, 0);
          hinge.enable();
          state = 'ready';
          graceTimer = 0.22;
        }
      }
    },
    syncVisuals(dt) {
      syncMeshToBody(tileMesh, body);
      const mat = tileMesh.userData.glowMaterial;
      if (state === 'resetting') {
        mat.emissive.set('#44b5b8');
        mat.emissiveIntensity = 0.45;
      } else if (glow > 0) {
        glow = Math.max(0, glow - dt * 1.8);
        mat.emissive.set('#ffae34');
        mat.emissiveIntensity = glow * 0.72;
      } else {
        mat.emissiveIntensity = 0;
      }
    },
  };
}
