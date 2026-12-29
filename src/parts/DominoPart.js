import * as THREE from 'three';
import {
  DOMINO_W,
  DOMINO_H,
  DOMINO_D,
  MATERIALS,
  localToWorldPos,
  localToWorldQuat,
  syncMeshToBody,
  getBodyUpDot,
  applyKineticPreservation,
  attachArmGuard,
  createDominoMesh,
  createDominoBody,
  createArrowChevron,
  tagPartGroup,
} from './PartUtils.js';

/**
 * Standard ivory domino tile — pure kinetic reactivity.
 * Uses InstancedMesh batching + sleeping active-set physics so 10,000+ dominoes run at 60 FPS!
 */
export function createStandardDomino(data, ctx) {
  const { physics, sceneGroup, audio, callbacks, dominoBatch, activateDomino, deactivateDomino } = ctx;
  const baseColor = data.locked ? '#ede4d4' : '#faf6ee';

  const uprightPos = localToWorldPos(data, 0, DOMINO_H / 2, 0);
  const uprightQuat = localToWorldQuat(data);
  const body = createDominoBody(physics, data, {
    lx: 0,
    ly: DOMINO_H / 2,
    lz: 0,
    startAsleep: true,
  });

  // Use high-performance InstancedMesh slot when batch renderer is provided
  let root = null;
  let mesh = null;
  let batchSlot = -1;
  if (dominoBatch) {
    batchSlot = dominoBatch.addSlot(data.id, uprightPos, uprightQuat, baseColor);
  }
  if (batchSlot === -1) {
    root = new THREE.Group();
    mesh = createDominoMesh({
      color: baseColor,
      accentColor: data.locked ? '#8d7960' : '#c58b32',
    });
    root.add(mesh);
    syncMeshToBody(mesh, body);
    tagPartGroup(root, data.id);
    sceneGroup.add(root);
  }

  let toppled = false;
  let glow = 0;
  let restTimer = 0;
  let settled = false;

  const inst = {
    id: data.id,
    type: 'domino',
    data,
    root,
    bodies: [body],
    isLazyDomino: true,
    stepPhysics(dt, _simTime, opts) {
      if (guard.armed) {
        guard.lockIfArmed();
        return;
      }
      if (settled) return;

      if (opts?.preserveEnergy) {
        applyKineticPreservation(body, 7.6);
      }
      const up = getBodyUpDot(body);
      if (!toppled && up < 0.84) {
        toppled = true;
        glow = 1.0;
        audio?.playDominoClack(0.72, 1.0);
        callbacks?.onDominoToppled?.(data.id);
      }

      // Auto-sleep fallen dominoes once flat and motionless so solved waves cost 0 CPU/WASM!
      if (toppled && up < 0.42) {
        const v = body.velocity;
        const w = body.angularVelocity;
        const speedSq = v.x * v.x + v.y * v.y + v.z * v.z;
        const angSq = w.x * w.x + w.y * w.y + w.z * w.z;
        if (speedSq < 0.05 && angSq < 0.08) {
          restTimer += dt;
          if (restTimer >= 0.42) {
            settled = true;
            body.sleep();
            if (batchSlot !== -1) {
              dominoBatch.setTransform(batchSlot, body.position, body.quaternion);
            } else if (mesh) {
              syncMeshToBody(mesh, body);
            }
          }
        } else {
          restTimer = 0;
        }
      }
    },
    postPhysics() {
      guard.lockIfArmed();
    },
    syncVisuals(dt) {
      if (!settled && !guard.armed) {
        if (batchSlot !== -1) {
          dominoBatch.setTransform(batchSlot, body.position, body.quaternion);
        } else if (mesh) {
          syncMeshToBody(mesh, body);
        }
      }
      if (glow > 0) {
        glow = Math.max(0, glow - dt * 1.9);
        if (batchSlot !== -1) {
          dominoBatch.setGlowBlend(batchSlot, baseColor, '#f5a638', glow * 0.72);
        } else if (mesh) {
          const mat = mesh.userData.glowMaterial;
          mat.emissive.set('#e59332');
          mat.emissiveIntensity = glow * 0.65;
        }
      }
      // Remove from active loop once both physically settled and glow finished fading!
      if (settled && glow <= 0) {
        deactivateDomino?.(inst);
      }
    },
  };

  const guard = attachArmGuard(body, uprightPos, uprightQuat, {
    strikeImpulse: 2.4,
    onUnarm: () => {
      settled = false;
      restTimer = 0;
      activateDomino?.(inst);
    },
  });

  return inst;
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

  // Brass hinge knuckles on left & right + iron backstop lip on -Z (visualizing one-way diode!)
  const pinGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.56, 12);
  pinGeo.rotateZ(Math.PI / 2);
  const pin = new THREE.Mesh(pinGeo, MATERIALS.brass);
  pin.position.set(0, 0.095, 0);
  baseGroup.add(pin);

  const backstop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.06), MATERIALS.iron);
  backstop.position.set(0, 0.13, -0.14);
  baseGroup.add(backstop);

  // Subtle forward arrow on plate
  const arrow = createArrowChevron('#e0a63b', 0.55);
  arrow.position.set(0, 0.056, 0.14);
  baseGroup.add(arrow);
  root.add(baseGroup);

  // Dynamic hinged tile mesh — elevated pivot (y = 0.095) prevents bottom edge from binding on floor!
  const tileH = DOMINO_H - 0.08;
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

  // Dynamic domino body driven by exact analytical hinge kinematics (zero diagonal hinge-solver binding!)
  const anchorPos = localToWorldPos(data, 0, 0.095, 0);
  const uprightQuat = localToWorldQuat(data);
  const tileCenter = localToWorldPos(data, 0, 0.095 + tileH / 2, 0);

  const body = physics.createBoxBody({
    hx: DOMINO_W / 2,
    hy: tileH / 2,
    hz: DOMINO_D / 2,
    mass: 1.05,
    position: tileCenter,
    quaternion: uprightQuat,
    material: physics.materials.domino,
    linearDamping: 0.015,
    angularDamping: 0.02,
    trackCollisions: true,
    userData: { isDomino: true },
  });

  syncMeshToBody(tileMesh, body);
  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  // Excitable state machine: 'ready' -> 'falling' -> 'cooldown' -> 'resetting' -> 'ready'
  let state = 'ready';
  let timer = 0;
  let graceTimer = 0;
  let glow = 0;
  let theta = 0; // Hinge angle in radians (0 = upright, maxTheta = fallen forward)
  let omega = 0; // Angular speed around local +X hinge axis
  const maxTheta = 1.34; // ~77 deg forward swing
  const cooldownDuration = data.props?.cooldown ?? 0.44;
  const resetDuration = 0.30;

  const guard = attachArmGuard(body, tileCenter, uprightQuat, {
    strikeImpulse: 2.8,
    forwardOnly: true,
    canUnarm: () => state === 'ready' && graceTimer <= 0,
  });

  // World-space hinge rotation axis (local +X): positive omega tips cleanly forward (+localZ)
  const hingeAxisX = Math.cos(data.rotation);
  const hingeAxisZ = -Math.sin(data.rotation);

  const _qBase = new THREE.Quaternion(uprightQuat.x, uprightQuat.y, uprightQuat.z, uprightQuat.w);
  const _qTilt = new THREE.Quaternion();
  const _qPose = new THREE.Quaternion();
  const _localX = new THREE.Vector3(1, 0, 0);
  const _armVec = new THREE.Vector3();

  function applyHingePose(angle, angSpeed) {
    _qTilt.setFromAxisAngle(_localX, angle);
    _qPose.copy(_qBase).multiply(_qTilt);
    _armVec.set(0, tileH / 2, 0).applyQuaternion(_qPose);

    body.setQuaternion(_qPose.x, _qPose.y, _qPose.z, _qPose.w);
    body.setPosition(
      anchorPos.x + _armVec.x,
      anchorPos.y + _armVec.y,
      anchorPos.z + _armVec.z
    );

    const wx = hingeAxisX * angSpeed;
    const wz = hingeAxisZ * angSpeed;
    body.setAngularVelocity(wx, 0, wz);
    // Exact tangential CoM velocity v = w x r
    body.setVelocity(
      -wz * _armVec.y,
      wz * _armVec.x - wx * _armVec.z,
      wx * _armVec.y
    );
    body.zeroForces();
  }

  return {
    id: data.id,
    type: 'hinged_domino',
    data,
    root,
    bodies: [body],
    stepPhysics(dt, _simTime, opts) {
      if (graceTimer > 0) graceTimer -= dt;

      if (state === 'ready') {
        if (guard.armed) {
          guard.lockIfArmed();
          return;
        }
        // Triggered by a valid forward/diagonal strike!
        state = 'falling';
        timer = 0;
        theta = 0.04;
        omega = opts?.preserveEnergy ? 6.8 : 5.4;
        glow = 1.0;
        applyHingePose(theta, omega);
        audio?.playDominoClack(0.78, 1.18);
        callbacks?.onDominoToppled?.(data.id);
      } else if (state === 'falling') {
        const accel = opts?.preserveEnergy ? 28.0 : 18.0;
        const maxSpeed = opts?.preserveEnergy ? 10.5 : 8.2;
        omega = Math.min(maxSpeed, omega + accel * dt);
        theta += omega * dt;
        if (theta >= maxTheta) {
          theta = maxTheta;
          omega = 0;
          state = 'cooldown';
          timer = 0;
        }
        applyHingePose(theta, omega);
      } else if (state === 'cooldown') {
        timer += dt;
        applyHingePose(maxTheta, 0);
        if (timer >= cooldownDuration) {
          state = 'resetting';
          timer = 0;
          body.collisionResponse = false;
        }
      } else if (state === 'resetting') {
        timer += dt;
        const p = Math.min(timer / resetDuration, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        theta = maxTheta * (1 - ease);
        applyHingePose(theta, 0);

        if (p >= 1) {
          theta = 0;
          omega = 0;
          body.collisionResponse = true;
          guard.rearm();
          state = 'ready';
          graceTimer = 0.18;
        }
      }
    },
    postPhysics() {
      if (state === 'ready') {
        guard.lockIfArmed();
      } else {
        applyHingePose(theta, state === 'falling' ? omega : 0);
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
