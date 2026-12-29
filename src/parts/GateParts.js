import * as THREE from 'three';
import { createLabelBadge } from '../engine/SceneManager.js';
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
  createStaticBox,
  createArrowChevron,
  tagPartGroup,
} from './PartUtils.js';

/**
 * 1. Splitter / OR Merge Guide (1-to-2 fan-out forward, 2-to-1 OR merge backward).
 */
export function createSplitterPart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const base = new THREE.Group();
  base.position.set(data.x, 0, data.z);
  base.rotation.y = data.rotation;

  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.045, 1.72), MATERIALS.woodLight);
  plate.position.y = 0.0225;
  plate.receiveShadow = true;
  base.add(plate);

  // Decorative Y-track inlays
  const lineMat = new THREE.MeshBasicMaterial({ color: '#9c7853' });
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.6), lineMat);
  stem.position.set(0, 0.025, -0.42);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.85), lineMat);
  armL.position.set(-0.32, 0.025, 0.25);
  armL.rotation.y = -0.5;
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.85), lineMat);
  armR.position.set(0.32, 0.025, 0.25);
  armR.rotation.y = 0.5;
  base.add(stem, armL, armR);

  // Central brass divider fin between the two branches prevents cross-talk during 2-to-1 merges!
  const dividerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.78), MATERIALS.brass);
  dividerMesh.position.set(0, 0.40, 0.34);
  dividerMesh.castShadow = true;
  base.add(dividerMesh);

  const arrow = createArrowChevron('#c56a2d', 0.62);
  arrow.position.set(0, 0.052, -0.74);
  base.add(arrow);
  root.add(base);

  // Calibrated 5-domino Y assembly: wide inner gap (0.24) + divider fin prevents branch cross-talk!
  const resettable = Boolean(data.props?.resettable);
  const specs = [
    { lx: 0, lz: -0.54, extraY: 0, width: 0.72 },
    { lx: -0.32, lz: -0.02, extraY: -0.26, width: 0.40 },
    { lx: 0.32, lz: -0.02, extraY: 0.26, width: 0.40 },
    { lx: -0.46, lz: 0.52, extraY: 0, width: 0.42 },
    { lx: 0.46, lz: 0.52, extraY: 0, width: 0.42 },
  ];

  const tiles = specs.map((s) => {
    const mesh = createDominoMesh({
      width: s.width,
      color: resettable ? '#e5b95c' : '#f7f1e3',
      accentColor: resettable ? '#3a2c1c' : '#c56a2d',
      metalness: resettable ? 0.42 : 0.06,
    });
    root.add(mesh);
    const uprightPos = localToWorldPos(data, s.lx, 0.045 + DOMINO_H / 2, s.lz);
    const uprightQuat = localToWorldQuat(data, s.extraY);
    const body = createDominoBody(physics, data, {
      lx: s.lx,
      ly: 0.045 + DOMINO_H / 2,
      lz: s.lz,
      extraY: s.extraY,
      width: s.width,
    });
    const guard = attachArmGuard(body, uprightPos, uprightQuat, { strikeImpulse: 2.6 });
    syncMeshToBody(mesh, body);
    return { mesh, body, guard, uprightPos, uprightQuat, toppled: false, resetTimer: 0, glow: 0 };
  });

  // Thin static baseplate + central divider fin collider
  const baseBody = createStaticBox(physics, data, { lx: 0, ly: 0.0225, lz: 0, sx: 1.72, sy: 0.045, sz: 1.72 });
  const dividerBody = createStaticBox(physics, data, { lx: 0, ly: 0.40, lz: 0.34, sx: 0.08, sy: 0.72, sz: 0.78 });

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let groupIdleTimer = 0;
  let anyToppled = false;

  return {
    id: data.id,
    type: 'splitter',
    data,
    root,
    bodies: [baseBody, dividerBody, ...tiles.map((t) => t.body)],
    stepPhysics(dt, _simTime, opts) {
      let newlyToppled = false;
      for (const t of tiles) {
        if (t.guard.armed) {
          t.guard.lockIfArmed();
          continue;
        }
        if (opts?.preserveEnergy) {
          applyKineticPreservation(t.body, 8.2);
        }
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          anyToppled = true;
          newlyToppled = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 1.05);
          callbacks?.onDominoToppled?.(data.id);
        }
      }
      // Reset all splitter tiles together as a group after the wave finishes passing!
      if (resettable && anyToppled) {
        groupIdleTimer = newlyToppled ? 0 : groupIdleTimer + dt;
        if (groupIdleTimer > 0.72) {
          for (const t of tiles) {
            t.guard.rearm();
            t.toppled = false;
            syncMeshToBody(t.mesh, t.body);
          }
          anyToppled = false;
          groupIdleTimer = 0;
        }
      }
    },
    postPhysics() {
      for (const t of tiles) t.guard.lockIfArmed();
    },
    syncVisuals(dt) {
      for (const t of tiles) {
        if (!t.guard.armed && !t.body.isSleeping) {
          syncMeshToBody(t.mesh, t.body);
        }
        if (t.glow > 0) {
          t.glow = Math.max(0, t.glow - dt * 2.0);
          t.mesh.userData.glowMaterial.emissive.set('#e59332');
          t.mesh.userData.glowMaterial.emissiveIntensity = t.glow * 0.6;
        }
      }
    },
  };
}

/**
 * 2. 3D Stepped Bridge / Overpass — carries one domino signal up and over a perpendicular track.
 * Tunnel clearance along X is 1.24 units tall (> 1.0 domino height) so ground waves pass cleanly under!
 */
export function createBridgePart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks, dominoBatch } = ctx;
  const root = new THREE.Group();

  const frame = new THREE.Group();
  frame.position.set(data.x, 0, data.z);
  frame.rotation.y = data.rotation;

  const bodies = [];
  // Gentle 5-step climb (dh = 0.23) on slim pedestals (d = 0.22) at 0.48 spacing:
  // Falling dominoes clear every riser corner by >50 deg and climb 100% reliably!
  const stepSpecs = [
    { z: -2.40, h: 0.04, d: 0.24 },
    { z: -1.92, h: 0.27, d: 0.22 },
    { z: -1.44, h: 0.50, d: 0.22 },
    { z: -0.96, h: 0.73, d: 0.22 },
    { z: -0.48, h: 0.96, d: 0.22, suspended: true },
    // Center arched deck (underside at y = 1.12, open tunnel z in [-0.37, +0.37])
    { z: 0.0, h: 1.20, d: 0.26, deckOnly: true },
    { z: 0.48, h: 0.96, d: 0.22, suspended: true },
    { z: 0.96, h: 0.73, d: 0.22 },
    { z: 1.44, h: 0.50, d: 0.22 },
    { z: 1.92, h: 0.27, d: 0.22 },
    { z: 2.40, h: 0.04, d: 0.24 },
  ];

  // Build slim step pedestals + suspended arch deck
  const bridgeWidth = 0.84;
  for (const s of stepSpecs) {
    if (s.deckOnly) {
      const slabH = 0.08;
      const slabY = s.h - slabH / 2;
      const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(bridgeWidth, slabH, 0.72), MATERIALS.slate);
      deckMesh.position.set(0, slabY, 0);
      deckMesh.castShadow = true;
      deckMesh.receiveShadow = true;
      frame.add(deckMesh);

      bodies.push(createStaticBox(physics, data, {
        lx: 0, ly: slabY, lz: 0, sx: bridgeWidth, sy: slabH, sz: 0.72,
      }));
    } else if (s.suspended) {
      const slabH = 0.08;
      const slabY = s.h - slabH / 2;
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(bridgeWidth, slabH, s.d), MATERIALS.woodMid);
      stepMesh.position.set(0, slabY, s.z);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      frame.add(stepMesh);
      bodies.push(createStaticBox(physics, data, {
        lx: 0, ly: slabY, lz: s.z, sx: bridgeWidth, sy: slabH, sz: s.d,
      }));
    } else {
      const block = new THREE.Mesh(new THREE.BoxGeometry(bridgeWidth, s.h, s.d), MATERIALS.woodMid);
      block.position.set(0, s.h / 2, s.z);
      block.castShadow = true;
      block.receiveShadow = true;
      frame.add(block);
      bodies.push(createStaticBox(physics, data, {
        lx: 0, ly: s.h / 2, lz: s.z, sx: bridgeWidth, sy: s.h, sz: s.d,
      }));
    }
  }

  // Brass handrails along the upper span
  const railGeo = new THREE.BoxGeometry(0.05, 0.06, 2.2);
  const railL = new THREE.Mesh(railGeo, MATERIALS.brass);
  railL.position.set(-bridgeWidth / 2 + 0.04, 1.48, 0);
  const railR = railL.clone();
  railR.position.x = bridgeWidth / 2 - 0.04;
  frame.add(railL, railR);

  // Tunnel clearance floor guide stripes along X
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#34639c', transparent: true, opacity: 0.35 });
  const underTrack = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.65), stripeMat);
  underTrack.rotation.x = -Math.PI / 2;
  underTrack.position.set(0, 0.01, 0);
  frame.add(underTrack);

  root.add(frame);

  // Calibrated dominoes along every step of the bridge (uses InstancedMesh batch when non-resettable!)
  const resettable = Boolean(data.props?.resettable);
  const tiles = stepSpecs.map((s) => {
    const uprightPos = localToWorldPos(data, 0, s.h + DOMINO_H / 2, s.z);
    const uprightQuat = localToWorldQuat(data);
    const body = createDominoBody(physics, data, {
      lx: 0,
      ly: s.h + DOMINO_H / 2,
      lz: s.z,
      startAsleep: true,
    });
    let mesh = null;
    let batchSlot = -1;
    if (!resettable && dominoBatch) {
      batchSlot = dominoBatch.addSlot(data.id, uprightPos, uprightQuat, '#eef2f5');
    }
    if (batchSlot === -1) {
      mesh = createDominoMesh({
        color: resettable ? '#e5b95c' : '#eef2f5',
        accentColor: resettable ? '#3a2c1c' : '#4c6278',
        metalness: resettable ? 0.42 : 0.06,
      });
      root.add(mesh);
      syncMeshToBody(mesh, body);
    }
    const guard = attachArmGuard(body, uprightPos, uprightQuat, { strikeImpulse: 2.8 });
    bodies.push(body);
    return { mesh, batchSlot, body, guard, uprightPos, uprightQuat, toppled: false, resetTimer: 0, glow: 0 };
  });

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let groupIdleTimer = 0;
  let anyToppled = false;

  return {
    id: data.id,
    type: 'bridge',
    data,
    root,
    bodies,
    stepPhysics(dt, _simTime, opts) {
      let newlyToppled = false;
      for (const t of tiles) {
        if (t.guard.armed) {
          t.guard.lockIfArmed();
          continue;
        }
        if (t.body.isSleeping && !resettable) continue;
        if (opts?.preserveEnergy) {
          applyKineticPreservation(t.body, 8.6);
        }
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          anyToppled = true;
          newlyToppled = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 1.12);
          callbacks?.onDominoToppled?.(data.id);
        }
      }
      // Reset all bridge tiles together after the wave has cleared the overpass!
      if (resettable && anyToppled) {
        groupIdleTimer = newlyToppled ? 0 : groupIdleTimer + dt;
        if (groupIdleTimer > 0.85) {
          for (const t of tiles) {
            t.guard.rearm();
            t.toppled = false;
            if (t.mesh) syncMeshToBody(t.mesh, t.body);
          }
          anyToppled = false;
          groupIdleTimer = 0;
        }
      }
    },
    postPhysics() {
      for (const t of tiles) t.guard.lockIfArmed();
    },
    syncVisuals(dt) {
      for (const t of tiles) {
        if (!t.guard.armed && !t.body.isSleeping) {
          if (t.batchSlot !== -1) {
            dominoBatch.setTransform(t.batchSlot, t.body.position, t.body.quaternion);
          } else if (t.mesh) {
            syncMeshToBody(t.mesh, t.body);
          }
        }
        if (t.glow > 0) {
          t.glow = Math.max(0, t.glow - dt * 2.0);
          if (t.batchSlot !== -1) {
            dominoBatch.setGlowBlend(t.batchSlot, '#eef2f5', '#6aa3d6', t.glow * 0.65);
          } else if (t.mesh) {
            t.mesh.userData.glowMaterial.emissive.set('#6aa3d6');
            t.mesh.userData.glowMaterial.emissiveIntensity = t.glow * 0.65;
          }
        }
      }
    },
  };
}

/**
 * 3. Blocker Arm (Physical NOT / Inhibit Gate).
 * Main wave passes straight along +Z via a center bridge domino.
 * An INHIBIT wave arriving from -X trips the crimson barrier arm, which physically
 * sweeps away the center bridge domino and locks a solid guard bar across the track!
 */
export function createBlockerPart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const base = new THREE.Group();
  base.position.set(data.x, 0, data.z);
  base.rotation.y = data.rotation;

  const plate = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 2.1), MATERIALS.woodLight);
  plate.position.y = 0.025;
  plate.receiveShadow = true;
  base.add(plate);

  // Brass pivot post for the barrier arm at (-0.42, -0.34)
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.85, 14), MATERIALS.brass);
  post.position.set(-0.42, 0.44, -0.34);
  post.castShadow = true;
  base.add(post);

  // Port labels
  const stopBadge = createLabelBadge('STOP', { bg: '#9e2e2a', width: 0.68, height: 0.28, fontSize: 40 });
  stopBadge.position.set(-0.82, 0.056, 0.64);
  const inArrow = createArrowChevron('#5c4330', 0.55);
  inArrow.position.set(0, 0.056, -0.9);
  const outArrow = createArrowChevron('#5c4330', 0.55);
  outArrow.position.set(0, 0.056, 0.9);
  const sideArrow = createArrowChevron('#bd3f3b', 0.52);
  sideArrow.position.set(-1.02, 0.056, 0);
  sideArrow.rotation.y = Math.PI / 2;
  base.add(stopBadge, inArrow, outArrow, sideArrow);

  // Swinging crimson barrier arm (visual)
  const armPivot = new THREE.Group();
  armPivot.position.set(-0.42, 0.52, -0.34);
  const armBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 1.05), MATERIALS.crimson);
  armBar.position.set(0, 0, 0.45);
  armBar.castShadow = true;
  armPivot.add(armBar);
  // Open angle: tucked back alongside -X (angle = -0.18 rad)
  // Closed angle: swung across the center track (angle = +1.05 rad)
  armPivot.rotation.y = -0.18;
  base.add(armPivot);

  root.add(base);

  const bodies = [];
  bodies.push(createStaticBox(physics, data, { lx: 0, ly: 0.025, lz: 0, sx: 2.3, sy: 0.05, sz: 2.1 }));

  // Main track dominoes: Entry (-0.6), Bridge (0.0), Exit (+0.6)
  const resettable = Boolean(data.props?.resettable);
  const entryMesh = createDominoMesh({
    color: resettable ? '#e5b95c' : '#faf6ee',
    accentColor: resettable ? '#3a2c1c' : '#5c4330',
    metalness: resettable ? 0.42 : 0.06,
  });
  const bridgeMesh = createDominoMesh({
    color: resettable ? '#e8c474' : '#fff3e8',
    accentColor: '#bd3f3b',
    metalness: resettable ? 0.42 : 0.06,
  });
  const exitMesh = createDominoMesh({
    color: resettable ? '#e5b95c' : '#faf6ee',
    accentColor: resettable ? '#3a2c1c' : '#5c4330',
    metalness: resettable ? 0.42 : 0.06,
  });
  const triggerMesh = createDominoMesh({
    color: '#d44c47',
    accentColor: resettable ? '#e5b95c' : '#2c1816',
    metalness: resettable ? 0.28 : 0.06,
  });
  root.add(entryMesh, bridgeMesh, exitMesh, triggerMesh);

  const entryPos = localToWorldPos(data, 0, 0.05 + DOMINO_H / 2, -0.60);
  const bridgePos = localToWorldPos(data, 0, 0.05 + DOMINO_H / 2, 0.0);
  const exitPos = localToWorldPos(data, 0, 0.05 + DOMINO_H / 2, 0.60);
  const triggerPos = localToWorldPos(data, -0.82, 0.05 + DOMINO_H / 2, 0.0);
  const mainQuat = localToWorldQuat(data);
  const trigQuat = localToWorldQuat(data, Math.PI / 2);

  const entryBody = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: -0.60 });
  const bridgeBody = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: 0.0 });
  const exitBody = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: 0.60 });
  // Crimson inhibit trigger domino at (-0.82, 0) rotated 90° so it topples along +X!
  const triggerBody = createDominoBody(physics, data, {
    lx: -0.82, ly: 0.05 + DOMINO_H / 2, lz: 0.0, extraY: Math.PI / 2,
  });

  const entryGuard = attachArmGuard(entryBody, entryPos, mainQuat);
  const bridgeGuard = attachArmGuard(bridgeBody, bridgePos, mainQuat);
  const exitGuard = attachArmGuard(exitBody, exitPos, mainQuat);
  const triggerGuard = attachArmGuard(triggerBody, triggerPos, trigQuat);

  // Kinematic barrier collider (lives tucked away when open, swings into z = +0.06 to shield exitBody when closed!)
  const openPos = localToWorldPos(data, -0.45, -5.0, -0.34); // Parked under board while open
  const closedPos = localToWorldPos(data, 0.0, 0.54, 0.06);
  const barrierBody = physics.createBoxBody({
    hx: 0.58,
    hy: 0.52,
    hz: 0.16,
    mass: 0,
    type: 'kinematic',
    position: openPos,
    quaternion: localToWorldQuat(data),
    material: physics.materials.mechanism,
    trackCollisions: false,
    userData: { isStructure: true },
  });

  bodies.push(entryBody, bridgeBody, exitBody, triggerBody, barrierBody);

  const tracked = [
    { mesh: entryMesh, body: entryBody, guard: entryGuard, toppled: false, glow: 0 },
    { mesh: bridgeMesh, body: bridgeBody, guard: bridgeGuard, toppled: false, glow: 0 },
    { mesh: exitMesh, body: exitBody, guard: exitGuard, toppled: false, glow: 0 },
    { mesh: triggerMesh, body: triggerBody, guard: triggerGuard, toppled: false, glow: 0 },
  ];
  for (const t of tracked) syncMeshToBody(t.mesh, t.body);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let inhibited = false;
  let armAnim = 0;
  let anyActive = false;
  let idleTimer = 0;

  return {
    id: data.id,
    type: 'blocker',
    data,
    root,
    bodies,
    stepPhysics(dt, _simTime, opts) {
      let newlyActive = false;
      // Trigger inhibition IMMEDIATELY when crimson STOP tile is struck — before anything can bump bridge/exit!
      if (!inhibited && !triggerGuard.armed) {
        inhibited = true;
        anyActive = true;
        newlyActive = true;
        audio?.playLatchClick(0);

        // Sweep the center bridge tile cleanly laterally (+X, away from exit/bell) without colliding into exitBody
        bridgeGuard.unarm(0, 0, 0);
        bridgeBody.collisionResponse = false;
        const sideDir = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 1, 0, -0.15);
        bridgeBody.setVelocity(sideDir.x * 7.5, 2.8, sideDir.z * 7.5);
        bridgeBody.setAngularVelocity(sideDir.z * 6, 1.5, -sideDir.x * 8);

        // Lock solid guard bar across the gap right in front of exitBody
        barrierBody.setPosition(closedPos.x, closedPos.y, closedPos.z);
      }

      for (const t of tracked) {
        if (t.guard.armed) {
          t.guard.lockIfArmed();
          continue;
        }
        anyActive = true;
        if (opts?.preserveEnergy && !(inhibited && t.body === bridgeBody)) {
          applyKineticPreservation(t.body, 7.8);
        }
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          newlyActive = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 0.95);
          callbacks?.onDominoToppled?.(data.id);
        }
      }

      // Resettable / Hinged NOT gate: re-open guard arm & re-arm all 4 tiles after wave clears!
      if (resettable && anyActive) {
        idleTimer = newlyActive ? 0 : idleTimer + dt;
        if (idleTimer > 0.95) {
          inhibited = false;
          anyActive = false;
          idleTimer = 0;
          barrierBody.setPosition(openPos.x, openPos.y, openPos.z);
          bridgeBody.collisionResponse = true;
          for (const t of tracked) {
            t.guard.rearm();
            t.toppled = false;
          }
        }
      }

      if (inhibited && armAnim < 1) {
        armAnim = Math.min(1, armAnim + dt * 9.5);
      } else if (!inhibited && armAnim > 0) {
        armAnim = Math.max(0, armAnim - dt * 6.5);
      }
    },
    postPhysics() {
      for (const t of tracked) t.guard.lockIfArmed();
    },
    syncVisuals(dt) {
      for (const t of tracked) {
        syncMeshToBody(t.mesh, t.body);
        if (t.glow > 0) {
          t.glow = Math.max(0, t.glow - dt * 2.0);
          t.mesh.userData.glowMaterial.emissive.set(t.mesh === triggerMesh ? '#ff4a42' : '#e59332');
          t.mesh.userData.glowMaterial.emissiveIntensity = t.glow * 0.65;
        }
      }
      const ease = 1 - Math.pow(1 - armAnim, 3);
      armPivot.rotation.y = -0.18 + ease * 1.25;
    },
  };
}

/**
 * 4. Dual-Latch AND Gate (Timing-Tolerant Physical AND).
 * Two side inputs A (-0.65, -0.6) and B (+0.65, -0.6) each release one catch pin.
 * Only when BOTH pins unlock (in any order!) does the brass hammer drop and topple the output!
 */
export function createAndGatePart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const base = new THREE.Group();
  base.position.set(data.x, 0, data.z);
  base.rotation.y = data.rotation;

  const plate = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 2.2), MATERIALS.woodLight);
  plate.position.y = 0.025;
  plate.receiveShadow = true;
  base.add(plate);

  // Brass arch frame holding the weighted release hammer
  const pillarGeo = new THREE.BoxGeometry(0.12, 1.32, 0.14);
  const pL = new THREE.Mesh(pillarGeo, MATERIALS.iron);
  pL.position.set(-0.92, 0.68, 0.05);
  pL.castShadow = true;
  const pR = pL.clone();
  pR.position.x = 0.92;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.12, 0.16), MATERIALS.iron);
  beam.position.set(0, 1.32, 0.05);
  beam.castShadow = true;
  base.add(pL, pR, beam);

  // Two cobalt latch indicator flags on the crossbar
  const flagMatA = MATERIALS.cobalt.clone();
  const flagMatB = MATERIALS.cobalt.clone();
  const catchA = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.18), flagMatA);
  catchA.position.set(-0.62, 1.15, 0.05);
  const catchB = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.18), flagMatB);
  catchB.position.set(0.62, 1.15, 0.05);
  base.add(catchA, catchB);

  // Suspended brass striker hammer
  const hammerPivot = new THREE.Group();
  hammerPivot.position.set(0, 1.24, 0.05);
  const hammerArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.1), MATERIALS.brass);
  hammerArm.position.set(0, -0.34, 0);
  const hammerHead = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.36, 14), MATERIALS.brass);
  hammerHead.rotation.z = Math.PI / 2;
  hammerHead.position.set(0, -0.68, 0);
  hammerHead.castShadow = true;
  hammerPivot.add(hammerArm, hammerHead);
  // Cocked backward (+1.05 rad around +X swings hanging hammer head to -Z), waiting for both pins!
  hammerPivot.rotation.x = 1.05;
  base.add(hammerPivot);

  // Badges
  const badgeA = createLabelBadge('A', { bg: '#2b5280', width: 0.36, height: 0.26, fontSize: 44 });
  badgeA.position.set(-0.62, 0.056, -0.92);
  const badgeB = createLabelBadge('B', { bg: '#2b5280', width: 0.36, height: 0.26, fontSize: 44 });
  badgeB.position.set(0.62, 0.056, -0.92);
  const badgeOut = createLabelBadge('AND', { bg: '#2c241d', width: 0.56, height: 0.26, fontSize: 38 });
  badgeOut.position.set(0, 0.056, 0.94);
  base.add(badgeA, badgeB, badgeOut);

  // Central brass divider between A and B inputs so one side can never bounce laterally into the other!
  const midDivider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.86), MATERIALS.brass);
  midDivider.position.set(0, 0.42, -0.58);
  midDivider.castShadow = true;
  base.add(midDivider);

  root.add(base);

  const bodies = [];
  bodies.push(createStaticBox(physics, data, { lx: 0, ly: 0.025, lz: 0, sx: 2.3, sy: 0.05, sz: 2.2 }));
  bodies.push(createStaticBox(physics, data, { lx: 0, ly: 0.42, lz: -0.58, sx: 0.08, sy: 0.76, sz: 0.86 }));

  // Input dominoes A & B + Output domino (brass styling when hinged/resettable!)
  const resettable = Boolean(data.props?.resettable);
  const meshA = createDominoMesh({
    color: resettable ? '#e5b95c' : '#e6eff8',
    accentColor: '#34639c',
    metalness: resettable ? 0.42 : 0.06,
  });
  const meshB = createDominoMesh({
    color: resettable ? '#e5b95c' : '#e6eff8',
    accentColor: '#34639c',
    metalness: resettable ? 0.42 : 0.06,
  });
  const meshOut = createDominoMesh({
    color: resettable ? '#e5b95c' : '#faf6ee',
    accentColor: resettable ? '#3a2c1c' : '#cf9b3c',
    metalness: resettable ? 0.42 : 0.06,
  });
  root.add(meshA, meshB, meshOut);

  const posA = localToWorldPos(data, -0.62, 0.05 + DOMINO_H / 2, -0.58);
  const posB = localToWorldPos(data, 0.62, 0.05 + DOMINO_H / 2, -0.58);
  const posOut = localToWorldPos(data, 0, 0.05 + DOMINO_H / 2, 0.58);
  const qMain = localToWorldQuat(data);

  const bodyA = createDominoBody(physics, data, { lx: -0.62, ly: 0.05 + DOMINO_H / 2, lz: -0.58 });
  const bodyB = createDominoBody(physics, data, { lx: 0.62, ly: 0.05 + DOMINO_H / 2, lz: -0.58 });
  const bodyOut = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: 0.58 });
  bodies.push(bodyA, bodyB, bodyOut);

  const guardA = attachArmGuard(bodyA, posA, qMain);
  const guardB = attachArmGuard(bodyB, posB, qMain);
  // Output domino can ONLY be struck by the AND gate's own weighted brass hammer!
  const guardOut = attachArmGuard(bodyOut, posOut, qMain, { canUnarm: () => false });

  const tracked = [
    { mesh: meshA, body: bodyA, guard: guardA, toppled: false, glow: 0 },
    { mesh: meshB, body: bodyB, guard: guardB, toppled: false, glow: 0 },
    { mesh: meshOut, body: bodyOut, guard: guardOut, toppled: false, glow: 0 },
  ];
  for (const t of tracked) syncMeshToBody(t.mesh, t.body);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let pinA = false;
  let pinB = false;
  let fired = false;
  let hammerAngle = 1.05; // +1.05 = cocked back (-Z), -0.42 = swung forward (+Z) striking output!
  let hammerStruck = false;
  let resetTimer = 0;

  return {
    id: data.id,
    type: 'and_gate',
    data,
    root,
    bodies,
    stepPhysics(dt, _simTime, opts) {
      for (const t of tracked) {
        if (t.guard.armed) {
          t.guard.lockIfArmed();
          continue;
        }
        if (opts?.preserveEnergy) {
          applyKineticPreservation(t.body, 7.8);
        }
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 1.04);
          callbacks?.onDominoToppled?.(data.id);
        }
      }

      if (!pinA && !guardA.armed && getBodyUpDot(bodyA) < 0.80) {
        pinA = true;
        audio?.playLatchClick(1);
      }
      if (!pinB && !guardB.armed && getBodyUpDot(bodyB) < 0.80) {
        pinB = true;
        audio?.playLatchClick(1);
      }

      if (pinA && pinB && !fired) {
        fired = true;
        resetTimer = 0;
      }

      if (fired) {
        if (hammerAngle > -0.42) {
          hammerAngle = Math.max(-0.42, hammerAngle - dt * 11.5);
          if (!hammerStruck && hammerAngle <= -0.08) {
            hammerStruck = true;
            audio?.playDominoClack(0.95, 0.85);
            // Explicitly unarm & strike the output domino forward along local +Z!
            const fwd = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 0, 0, 1);
            guardOut.unarm(fwd.x, fwd.z, 3.2);
          }
        } else if (resettable) {
          resetTimer += dt;
          if (resetTimer > 0.95) {
            pinA = false;
            pinB = false;
            fired = false;
            hammerStruck = false;
            resetTimer = 0;
            for (const t of tracked) {
              t.guard.rearm();
              t.toppled = false;
            }
          }
        }
      } else if (pinA || pinB) {
        // Half-cocked anticipation tilt when 1 of 2 keys is engaged
        hammerAngle += (0.78 - hammerAngle) * Math.min(1, dt * 10);
      } else if (hammerAngle < 1.05) {
        // Smoothly re-cock hammer back upright after a resettable fire!
        hammerAngle = Math.min(1.05, hammerAngle + dt * 5.5);
      }
    },
    postPhysics() {
      for (const t of tracked) t.guard.lockIfArmed();
    },
    syncVisuals(dt) {
      for (const t of tracked) {
        syncMeshToBody(t.mesh, t.body);
        if (t.glow > 0) {
          t.glow = Math.max(0, t.glow - dt * 2.0);
          t.mesh.userData.glowMaterial.emissive.set('#4c8ad4');
          t.mesh.userData.glowMaterial.emissiveIntensity = t.glow * 0.65;
        }
      }
      hammerPivot.rotation.x = hammerAngle;
      catchA.position.y = pinA ? 1.28 : 1.15;
      flagMatA.emissive.set(pinA ? '#4da3ff' : '#000000');
      flagMatA.emissiveIntensity = pinA ? 0.7 : 0;

      catchB.position.y = pinB ? 1.28 : 1.15;
      flagMatB.emissive.set(pinB ? '#4da3ff' : '#000000');
      flagMatB.emissiveIntensity = pinB ? 0.7 : 0;
    },
  };
}

/**
 * 5. Bistable Memory Rocker (1-Bit Read/Write Latch & Conditional Router).
 * - SET (+X) flips state to 1 (tilts diverter beam right).
 * - RESET (-X) flips state to 0 (tilts diverter beam left).
 * - READ (-Z) releases a steel routing marble onto the tilted beam, physically
 *   sending a wave out either OUT 0 (-X/+Z) or OUT 1 (+X/+Z)!
 * All trigger paddles & output tiles self-reset so it works inside Turing loops!
 */
export function createRockerPart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const initialState = data.props?.initialState ? 1 : 0;
  let bitState = initialState;

  const base = new THREE.Group();
  base.position.set(data.x, 0, data.z);
  base.rotation.y = data.rotation;

  const plate = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.05, 2.6), MATERIALS.woodLight);
  plate.position.y = 0.025;
  plate.receiveShadow = true;
  base.add(plate);

  // Central brass pedestal for the rocker seesaw
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.72, 16), MATERIALS.iron);
  stand.position.set(0, 0.38, 0.02);
  stand.castShadow = true;
  base.add(stand);

  // Two angled exit chute trays leading to OUT 0 (-0.85, +0.92) and OUT 1 (+0.85, +0.92)
  const chuteGeo = new THREE.BoxGeometry(0.44, 0.08, 1.05);
  const chuteL = new THREE.Mesh(chuteGeo, MATERIALS.woodMid);
  chuteL.position.set(-0.62, 0.34, 0.42);
  chuteL.rotation.set(0.28, -0.35, 0.14);
  chuteL.receiveShadow = true;

  const chuteR = new THREE.Mesh(chuteGeo, MATERIALS.woodMid);
  chuteR.position.set(0.62, 0.34, 0.42);
  chuteR.rotation.set(0.28, 0.35, -0.14);
  chuteR.receiveShadow = true;
  base.add(chuteL, chuteR);

  // Tilting Diverter Seesaw Beam (visual + flag)
  const beamPivot = new THREE.Group();
  beamPivot.position.set(0, 0.76, 0.02);
  const beamMat = MATERIALS.teal.clone();
  const beamBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.36), beamMat);
  beamBar.castShadow = true;
  // Side guard rails on the rocker beam
  const rimF = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.04), MATERIALS.brass);
  rimF.position.set(0, 0.08, 0.16);
  const rimB = rimF.clone();
  rimB.position.z = -0.16;

  // Vertical state pennant flag on top
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.52, 10), MATERIALS.brass);
  mast.position.set(0, 0.28, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    color: bitState ? '#e0962b' : '#25878c',
    emissive: bitState ? '#d47c15' : '#1b7a80',
    emissiveIntensity: 0.4,
    roughness: 0.35,
  });
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.06), flagMat);
  flag.position.set(0, 0.5, 0);
  beamPivot.add(beamBar, rimF, rimB, mast, flag);
  // Tilt: state 0 tilts LEFT down (+0.38 rad around Z), state 1 tilts RIGHT down (-0.38 rad around Z)
  let beamAngle = bitState ? -0.38 : 0.38;
  beamPivot.rotation.z = beamAngle;
  base.add(beamPivot);

  // Port Labels
  const bRead = createLabelBadge('READ', { bg: '#2c241d', width: 0.62, height: 0.25, fontSize: 38 });
  bRead.position.set(0, 0.056, -1.12);
  const bReset = createLabelBadge('→0', { bg: '#1f6b6e', width: 0.44, height: 0.25, fontSize: 42 });
  bReset.position.set(-1.14, 0.056, -0.45);
  const bSet = createLabelBadge('→1', { bg: '#b86c1f', width: 0.44, height: 0.25, fontSize: 42 });
  bSet.position.set(1.14, 0.056, -0.45);
  const bOut0 = createLabelBadge('OUT 0', { bg: '#1f6b6e', width: 0.66, height: 0.25, fontSize: 36 });
  bOut0.position.set(-0.85, 0.056, 1.15);
  const bOut1 = createLabelBadge('OUT 1', { bg: '#b86c1f', width: 0.66, height: 0.25, fontSize: 36 });
  bOut1.position.set(0.85, 0.056, 1.15);
  base.add(bRead, bReset, bSet, bOut0, bOut1);

  // Routing marble mesh (animates physically down the chosen chute during a READ pulse!)
  const marbleMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), MATERIALS.steel);
  marbleMesh.castShadow = true;
  marbleMesh.visible = false;
  base.add(marbleMesh);

  root.add(base);

  const bodies = [];
  bodies.push(createStaticBox(physics, data, { lx: 0, ly: 0.025, lz: 0, sx: 2.8, sy: 0.05, sz: 2.6 }));
  // Solid central pedestal collider separates SET/RESET/READ paddles physically
  bodies.push(createStaticBox(physics, data, { lx: 0, ly: 0.38, lz: 0.02, sx: 0.42, sy: 0.72, sz: 0.42 }));

  // Helper for compact self-resetting trigger/output domino paddles inside the Rocker
  function makePaddle(lx, lz, extraY, color, accentColor, {
    forwardOnly = true,
    ghostOnCooldown = false,
    outputOnly = false,
  } = {}) {
    const mesh = createDominoMesh({ width: 0.4, height: 0.88, depth: 0.14, color, accentColor });
    root.add(mesh);
    const uprightPos = localToWorldPos(data, lx, 0.05 + 0.44, lz);
    const uprightQuat = localToWorldQuat(data, extraY);
    const body = createDominoBody(physics, data, {
      lx, ly: 0.05 + 0.44, lz, extraY, width: 0.4, height: 0.88, depth: 0.14, mass: 0.9,
    });
    const pad = {
      mesh,
      body,
      guard: null,
      uprightPos,
      uprightQuat,
      ghostOnCooldown,
      state: 'ready',
      timer: 0,
      glow: 0,
    };
    pad.guard = attachArmGuard(body, uprightPos, uprightQuat, {
      strikeImpulse: 2.3,
      forwardOnly,
      // Output paddles can ONLY be fired by the Rocker's own routing marble — never stray bumps!
      canUnarm: () => !outputOnly && pad.state === 'ready',
    });
    syncMeshToBody(mesh, body);
    bodies.push(body);
    return pad;
  }

  const padRead = makePaddle(0, -0.82, 0, '#f5efe2', '#2c241d', { forwardOnly: true, ghostOnCooldown: true });
  const padReset = makePaddle(-1.05, 0.0, Math.PI / 2, '#d9f0f0', '#24787c', { forwardOnly: true, ghostOnCooldown: true });
  const padSet = makePaddle(1.05, 0.0, -Math.PI / 2, '#fcedd4', '#c56a2d', { forwardOnly: true, ghostOnCooldown: true });
  const padOut0 = makePaddle(-0.85, 0.85, 0, '#d9f0f0', '#24787c', { outputOnly: true });
  const padOut1 = makePaddle(0.85, 0.85, 0, '#fcedd4', '#c56a2d', { outputOnly: true });
  const allPads = [padRead, padReset, padSet, padOut0, padOut1];

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  // Active routing marble animation state
  let routing = null; // { targetBit: 0 | 1, t: 0, firedOutput: false }

  function triggerPaddleReset(pad, dt, onFire) {
    if (pad.state === 'ready') {
      if (pad.guard.armed) {
        pad.guard.lockIfArmed();
        return;
      }
      if (getBodyUpDot(pad.body) < 0.82) {
        pad.state = 'cooldown';
        pad.timer = 0;
        pad.glow = 1.0;
        if (pad.ghostOnCooldown) {
          pad.body.collisionResponse = false;
        }
        audio?.playDominoClack(0.68, 1.08);
        onFire?.();
      }
    } else if (pad.state === 'cooldown') {
      pad.timer += dt;
      if (pad.timer > 0.56) {
        pad.body.collisionResponse = true;
        pad.guard.rearm();
        pad.state = 'grace';
        pad.timer = 0;
      }
    } else if (pad.state === 'grace') {
      pad.timer += dt;
      pad.guard.lockIfArmed();
      if (pad.timer > 0.22) {
        pad.state = 'ready';
      }
    }
  }

  return {
    id: data.id,
    type: 'rocker',
    data,
    root,
    bodies,
    getBitState: () => bitState,
    stepPhysics(dt, _simTime, opts) {
      if (opts?.preserveEnergy) {
        for (const pad of allPads) {
          if (!pad.guard.armed && pad.state === 'ready') {
            applyKineticPreservation(pad.body, 7.8);
          }
        }
      }
      triggerPaddleReset(padSet, dt, () => {
        bitState = 1;
        audio?.playLatchClick(1);
      });
      triggerPaddleReset(padReset, dt, () => {
        bitState = 0;
        audio?.playLatchClick(0);
      });
      triggerPaddleReset(padRead, dt, () => {
        if (!routing) {
          routing = { targetBit: bitState, t: 0, firedOutput: false };
          audio?.playMarbleImpact();
        }
      });
      triggerPaddleReset(padOut0, dt, () => {
        callbacks?.onDominoToppled?.(data.id);
      });
      triggerPaddleReset(padOut1, dt, () => {
        callbacks?.onDominoToppled?.(data.id);
      });

      // Advance routing marble physically down the selected tilted chute
      if (routing) {
        routing.t += dt / 0.28;
        if (!routing.firedOutput && routing.t >= 0.92) {
          routing.firedOutput = true;
          const outPad = routing.targetBit === 0 ? padOut0 : padOut1;
          const fwd = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 0, 0, 1);
          outPad.guard.unarm(fwd.x, fwd.z, 2.9);
          audio?.playMarbleImpact();
        }
        if (routing.t >= 1.15) {
          routing = null;
        }
      }
    },
    postPhysics() {
      for (const pad of allPads) pad.guard.lockIfArmed();
    },
    syncVisuals(dt) {
      for (const pad of allPads) {
        syncMeshToBody(pad.mesh, pad.body);
        if (pad.glow > 0) {
          pad.glow = Math.max(0, pad.glow - dt * 2.2);
          pad.mesh.userData.glowMaterial.emissive.set('#e59332');
          pad.mesh.userData.glowMaterial.emissiveIntensity = pad.glow * 0.65;
        }
      }

      const targetAngle = bitState ? -0.38 : 0.38;
      beamAngle += (targetAngle - beamAngle) * Math.min(1, dt * 14);
      beamPivot.rotation.z = beamAngle;

      flagMat.color.set(bitState ? '#e0962b' : '#25878c');
      flagMat.emissive.set(bitState ? '#d47c15' : '#1b7a80');

      if (routing) {
        marbleMesh.visible = true;
        const p = Math.min(routing.t, 1);
        const dir = routing.targetBit === 0 ? -1 : 1;
        const mx = dir * p * 0.82;
        const my = 0.95 - p * 0.56 + Math.sin(p * Math.PI) * 0.06;
        const mz = 0.02 + p * 0.72;
        marbleMesh.position.set(mx, my, mz);
      } else {
        marbleMesh.visible = false;
      }
    },
  };
}
