import * as THREE from 'three';
import * as CANNON from 'cannon-es';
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

  const arrow = createArrowChevron('#c56a2d', 0.62);
  arrow.position.set(0, 0.052, -0.74);
  base.add(arrow);
  root.add(base);

  // Calibrated 5-domino Y assembly: wide entry tile reliably hits BOTH angled branches
  const specs = [
    { lx: 0, lz: -0.56, extraY: 0, width: 0.62 },
    { lx: -0.32, lz: -0.02, extraY: -0.44, width: DOMINO_W },
    { lx: 0.32, lz: -0.02, extraY: 0.44, width: DOMINO_W },
    { lx: -0.56, lz: 0.52, extraY: 0, width: DOMINO_W },
    { lx: 0.56, lz: 0.52, extraY: 0, width: DOMINO_W },
  ];

  const tiles = specs.map((s) => {
    const mesh = createDominoMesh({ width: s.width, color: '#f7f1e3', accentColor: '#c56a2d' });
    root.add(mesh);
    const body = createDominoBody(physics, data, {
      lx: s.lx,
      ly: 0.045 + DOMINO_H / 2,
      lz: s.lz,
      extraY: s.extraY,
      width: s.width,
    });
    syncMeshToBody(mesh, body);
    return { mesh, body, toppled: false, glow: 0 };
  });

  // Thin static baseplate collider
  const baseBody = createStaticBox(physics, data, { lx: 0, ly: 0.0225, lz: 0, sx: 1.72, sy: 0.045, sz: 1.72 });

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  return {
    id: data.id,
    type: 'splitter',
    data,
    root,
    bodies: [baseBody, ...tiles.map((t) => t.body)],
    stepPhysics() {
      for (const t of tiles) {
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 1.05);
          callbacks?.onDominoToppled?.(data.id);
        }
      }
    },
    syncVisuals(dt) {
      for (const t of tiles) {
        syncMeshToBody(t.mesh, t.body);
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
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const frame = new THREE.Group();
  frame.position.set(data.x, 0, data.z);
  frame.rotation.y = data.rotation;

  const bodies = [];
  const stepSpecs = [
    { z: -2.12, h: 0.06, d: 0.54 },
    { z: -1.59, h: 0.38, d: 0.54 },
    { z: -1.06, h: 0.70, d: 0.54 },
    { z: -0.53, h: 1.02, d: 0.36 },
    // Center arched deck (only top slab, wide open tunnel underneath!)
    { z: 0.0, h: 1.32, d: 0.78, deckOnly: true },
    { z: 0.53, h: 1.02, d: 0.36 },
    { z: 1.06, h: 0.70, d: 0.54 },
    { z: 1.59, h: 0.38, d: 0.54 },
    { z: 2.12, h: 0.06, d: 0.54 },
  ];

  // Build steps and side support piers (leaving z in [-0.72, +0.72], y < 1.15 completely open along X!)
  const bridgeWidth = 0.84;
  for (const s of stepSpecs) {
    if (s.deckOnly) {
      const slabH = 0.12;
      const slabY = s.h - slabH / 2;
      const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(bridgeWidth, slabH, 1.38), MATERIALS.slate);
      deckMesh.position.set(0, slabY, 0);
      deckMesh.castShadow = true;
      deckMesh.receiveShadow = true;
      frame.add(deckMesh);

      bodies.push(createStaticBox(physics, data, {
        lx: 0, ly: slabY, lz: 0, sx: bridgeWidth, sy: slabH, sz: 1.38,
      }));
    } else if (Math.abs(s.z) < 0.7) {
      // Suspended upper step slab (keeps tunnel wide open for ground dominoes!)
      const slabH = 0.12;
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

  // Calibrated dominoes along every step of the bridge
  const resettable = Boolean(data.props?.resettable);
  const tiles = stepSpecs.map((s) => {
    const mesh = createDominoMesh({
      color: resettable ? '#e5b95c' : '#eef2f5',
      accentColor: resettable ? '#3a2c1c' : '#4c6278',
      metalness: resettable ? 0.42 : 0.06,
    });
    root.add(mesh);
    const uprightPos = localToWorldPos(data, 0, s.h + DOMINO_H / 2, s.z);
    const uprightQuat = localToWorldQuat(data);
    const body = createDominoBody(physics, data, {
      lx: 0,
      ly: s.h + DOMINO_H / 2,
      lz: s.z,
    });
    syncMeshToBody(mesh, body);
    bodies.push(body);
    return { mesh, body, uprightPos, uprightQuat, toppled: false, resetTimer: 0, glow: 0 };
  });

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  return {
    id: data.id,
    type: 'bridge',
    data,
    root,
    bodies,
    stepPhysics(dt) {
      for (const t of tiles) {
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          t.resetTimer = 0;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 1.12);
          callbacks?.onDominoToppled?.(data.id);
        } else if (resettable && t.toppled) {
          t.resetTimer += dt;
          if (t.resetTimer > 0.75) {
            t.body.position.set(t.uprightPos.x, t.uprightPos.y, t.uprightPos.z);
            t.body.quaternion.copy(t.uprightQuat);
            t.body.velocity.set(0, 0, 0);
            t.body.angularVelocity.set(0, 0, 0);
            t.toppled = false;
            t.resetTimer = 0;
          }
        }
      }
    },
    syncVisuals(dt) {
      for (const t of tiles) {
        syncMeshToBody(t.mesh, t.body);
        if (t.glow > 0) {
          t.glow = Math.max(0, t.glow - dt * 2.0);
          t.mesh.userData.glowMaterial.emissive.set('#6aa3d6');
          t.mesh.userData.glowMaterial.emissiveIntensity = t.glow * 0.65;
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
  const entryMesh = createDominoMesh({ color: '#faf6ee', accentColor: '#5c4330' });
  const bridgeMesh = createDominoMesh({ color: '#fff3e8', accentColor: '#bd3f3b' });
  const exitMesh = createDominoMesh({ color: '#faf6ee', accentColor: '#5c4330' });
  const triggerMesh = createDominoMesh({ color: '#d44c47', accentColor: '#2c1816' });
  root.add(entryMesh, bridgeMesh, exitMesh, triggerMesh);

  const entryBody = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: -0.60 });
  const bridgeBody = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: 0.0 });
  const exitBody = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: 0.60 });
  // Crimson inhibit trigger domino at (-0.82, 0) rotated 90° so it topples along +X!
  const triggerBody = createDominoBody(physics, data, {
    lx: -0.82, ly: 0.05 + DOMINO_H / 2, lz: 0.0, extraY: Math.PI / 2,
  });

  // Kinematic barrier collider (lives tucked away when open, swings into z = -0.05 when closed!)
  const barrierBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: physics.materials.mechanism });
  barrierBody.addShape(new CANNON.Box(new CANNON.Vec3(0.46, 0.5, 0.14)));
  const openPos = localToWorldPos(data, -0.45, -5.0, -0.34); // Parked under board while open
  const closedPos = localToWorldPos(data, 0.0, 0.52, -0.04);
  barrierBody.position.set(openPos.x, openPos.y, openPos.z);
  barrierBody.quaternion.copy(localToWorldQuat(data));
  physics.addBody(barrierBody);

  bodies.push(entryBody, bridgeBody, exitBody, triggerBody, barrierBody);

  const tracked = [
    { mesh: entryMesh, body: entryBody, toppled: false, glow: 0 },
    { mesh: bridgeMesh, body: bridgeBody, toppled: false, glow: 0 },
    { mesh: exitMesh, body: exitBody, toppled: false, glow: 0 },
    { mesh: triggerMesh, body: triggerBody, toppled: false, glow: 0 },
  ];
  for (const t of tracked) syncMeshToBody(t.mesh, t.body);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let inhibited = false;
  let armAnim = 0;

  return {
    id: data.id,
    type: 'blocker',
    data,
    root,
    bodies,
    stepPhysics(dt) {
      for (const t of tracked) {
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 0.95);
          callbacks?.onDominoToppled?.(data.id);
        }
      }

      // When crimson inhibit trigger tips, swing barrier arm & sweep center bridge domino off track!
      if (!inhibited && getBodyUpDot(triggerBody) < 0.82) {
        inhibited = true;
        audio?.playLatchClick(0);

        // Physically fling the bridge tile sideways (+X) so it cannot carry the main signal
        const sideDir = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 1, 0, 0);
        bridgeBody.velocity.set(sideDir.x * 7.5, 3.2, sideDir.z * 7.5);
        bridgeBody.angularVelocity.set(sideDir.z * 8, 2, -sideDir.x * 8);

        // Lock solid guard bar across the center gap
        barrierBody.position.set(closedPos.x, closedPos.y, closedPos.z);
      }

      if (inhibited && armAnim < 1) {
        armAnim = Math.min(1, armAnim + dt * 9.5);
      }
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
  // Cocked backward (-1.05 rad around X), waiting for both pins!
  hammerPivot.rotation.x = -1.05;
  base.add(hammerPivot);

  // Badges
  const badgeA = createLabelBadge('A', { bg: '#2b5280', width: 0.36, height: 0.26, fontSize: 44 });
  badgeA.position.set(-0.62, 0.056, -0.92);
  const badgeB = createLabelBadge('B', { bg: '#2b5280', width: 0.36, height: 0.26, fontSize: 44 });
  badgeB.position.set(0.62, 0.056, -0.92);
  const badgeOut = createLabelBadge('AND', { bg: '#2c241d', width: 0.56, height: 0.26, fontSize: 38 });
  badgeOut.position.set(0, 0.056, 0.94);
  base.add(badgeA, badgeB, badgeOut);

  root.add(base);

  const bodies = [];
  bodies.push(createStaticBox(physics, data, { lx: 0, ly: 0.025, lz: 0, sx: 2.3, sy: 0.05, sz: 2.2 }));

  // Input dominoes A & B + Output domino
  const meshA = createDominoMesh({ color: '#e6eff8', accentColor: '#34639c' });
  const meshB = createDominoMesh({ color: '#e6eff8', accentColor: '#34639c' });
  const meshOut = createDominoMesh({ color: '#faf6ee', accentColor: '#cf9b3c' });
  root.add(meshA, meshB, meshOut);

  const bodyA = createDominoBody(physics, data, { lx: -0.62, ly: 0.05 + DOMINO_H / 2, lz: -0.58 });
  const bodyB = createDominoBody(physics, data, { lx: 0.62, ly: 0.05 + DOMINO_H / 2, lz: -0.58 });
  const bodyOut = createDominoBody(physics, data, { lx: 0, ly: 0.05 + DOMINO_H / 2, lz: 0.58 });
  bodies.push(bodyA, bodyB, bodyOut);

  const tracked = [
    { mesh: meshA, body: bodyA, toppled: false, glow: 0 },
    { mesh: meshB, body: bodyB, toppled: false, glow: 0 },
    { mesh: meshOut, body: bodyOut, toppled: false, glow: 0 },
  ];
  for (const t of tracked) syncMeshToBody(t.mesh, t.body);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let pinA = false;
  let pinB = false;
  let fired = false;
  let hammerAngle = -1.05;
  let hammerStruck = false;

  return {
    id: data.id,
    type: 'and_gate',
    data,
    root,
    bodies,
    stepPhysics(dt) {
      for (const t of tracked) {
        if (!t.toppled && getBodyUpDot(t.body) < 0.84) {
          t.toppled = true;
          t.glow = 1.0;
          audio?.playDominoClack(0.7, 1.04);
          callbacks?.onDominoToppled?.(data.id);
        }
      }

      if (!pinA && getBodyUpDot(bodyA) < 0.76) {
        pinA = true;
        audio?.playLatchClick(1);
      }
      if (!pinB && getBodyUpDot(bodyB) < 0.76) {
        pinB = true;
        audio?.playLatchClick(1);
      }

      if (pinA && pinB && !fired) {
        fired = true;
      }

      if (fired) {
        if (hammerAngle < 0.42) {
          hammerAngle = Math.min(0.42, hammerAngle + dt * 11.5);
          if (!hammerStruck && hammerAngle >= 0.08) {
            hammerStruck = true;
            audio?.playDominoClack(0.95, 0.85);
            // Physically strike the output domino forward along local +Z!
            const fwd = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 0, 0, 1);
            bodyOut.applyImpulse(
              new CANNON.Vec3(fwd.x * 5.2, 0.15, fwd.z * 5.2),
              new CANNON.Vec3(0, 0.34, 0)
            );
          }
        }
      } else if (pinA || pinB) {
        // Half-cocked anticipation tilt when 1 of 2 keys is engaged
        hammerAngle += (-0.82 - hammerAngle) * Math.min(1, dt * 10);
      }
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

  // Helper for compact self-resetting trigger/output domino paddles inside the Rocker
  function makePaddle(lx, lz, extraY, color, accentColor) {
    const mesh = createDominoMesh({ width: 0.4, height: 0.88, depth: 0.14, color, accentColor });
    root.add(mesh);
    const uprightPos = localToWorldPos(data, lx, 0.05 + 0.44, lz);
    const uprightQuat = localToWorldQuat(data, extraY);
    const body = createDominoBody(physics, data, {
      lx, ly: 0.05 + 0.44, lz, extraY, width: 0.4, height: 0.88, depth: 0.14, mass: 0.9,
    });
    syncMeshToBody(mesh, body);
    bodies.push(body);
    return {
      mesh,
      body,
      uprightPos,
      uprightQuat,
      state: 'ready',
      timer: 0,
      glow: 0,
    };
  }

  const padRead = makePaddle(0, -0.82, 0, '#f5efe2', '#2c241d');
  const padReset = makePaddle(-1.05, 0.0, Math.PI / 2, '#d9f0f0', '#24787c');
  const padSet = makePaddle(1.05, 0.0, -Math.PI / 2, '#fcedd4', '#c56a2d');
  const padOut0 = makePaddle(-0.85, 0.85, 0, '#d9f0f0', '#24787c');
  const padOut1 = makePaddle(0.85, 0.85, 0, '#fcedd4', '#c56a2d');
  const allPads = [padRead, padReset, padSet, padOut0, padOut1];

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  // Active routing marble animation state
  let routing = null; // { targetBit: 0 | 1, t: 0, firedOutput: false }

  function triggerPaddleReset(pad, dt, onFire) {
    if (pad.state === 'ready') {
      if (getBodyUpDot(pad.body) < 0.78) {
        pad.state = 'cooldown';
        pad.timer = 0;
        pad.glow = 1.0;
        audio?.playDominoClack(0.68, 1.08);
        onFire?.();
      }
    } else if (pad.state === 'cooldown') {
      pad.timer += dt;
      if (pad.timer > 0.52) {
        pad.body.position.set(pad.uprightPos.x, pad.uprightPos.y, pad.uprightPos.z);
        pad.body.quaternion.copy(pad.uprightQuat);
        pad.body.velocity.set(0, 0, 0);
        pad.body.angularVelocity.set(0, 0, 0);
        pad.state = 'grace';
        pad.timer = 0;
      }
    } else if (pad.state === 'grace') {
      pad.timer += dt;
      pad.body.velocity.scale(0.6, pad.body.velocity);
      pad.body.angularVelocity.scale(0.6, pad.body.angularVelocity);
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
    stepPhysics(dt) {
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
          outPad.body.applyImpulse(
            new CANNON.Vec3(fwd.x * 4.8, 0.1, fwd.z * 4.8),
            new CANNON.Vec3(0, 0.3, 0)
          );
          audio?.playMarbleImpact();
        }
        if (routing.t >= 1.15) {
          routing = null;
        }
      }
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
