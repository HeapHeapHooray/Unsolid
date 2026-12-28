import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { createLabelBadge } from '../engine/SceneManager.js';
import {
  DOMINO_H,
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
 * 1. Impulse Pusher — input signal generator (one-shot, periodic, or manual click).
 */
export function createPusherPart(data, ctx) {
  const { physics, sceneGroup, audio } = ctx;
  const root = new THREE.Group();

  const isClockDefault = data.type === 'clock_pusher';
  const label = data.props?.label ?? (isClockDefault ? 'CLK' : 'IN');
  const delay = data.props?.delay ?? 0.25;
  const repeatInterval = data.props?.repeatInterval ?? (isClockDefault ? 3.5 : 0);
  let active = data.props?.active !== false;

  const base = new THREE.Group();
  base.position.set(data.x, 0, data.z);
  base.rotation.y = data.rotation;

  // Walnut actuator housing
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.78), MATERIALS.woodDark);
  box.position.y = 0.31;
  box.castShadow = true;
  box.receiveShadow = true;
  base.add(box);

  // Brass top trim collar
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.07, 0.82), MATERIALS.brass);
  cap.position.y = 0.63;
  base.add(cap);

  // Periodic CLK ring halo around status lamp so clocks are visually distinct
  if (repeatInterval > 0) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.028, 10, 20),
      MATERIALS.brass
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.69, -0.18);
    base.add(ring);
  }

  // Active status jewel lamp
  const lampMat = new THREE.MeshStandardMaterial({
    color: active ? '#ff8b38' : '#46413c',
    emissive: active ? '#ff6d1f' : '#000000',
    emissiveIntensity: active ? 0.95 : 0,
    roughness: 0.25,
  });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), lampMat);
  lamp.position.set(0, 0.72, -0.18);
  base.add(lamp);

  // Input Label
  const displayLabel = active ? label : `${label} OFF`;
  const badge = createLabelBadge(displayLabel, {
    bg: active ? (repeatInterval > 0 ? '#8c3d12' : '#a64d19') : '#4a453f',
    width: 0.64,
    height: 0.26,
    fontSize: active ? 40 : 32,
  });
  badge.position.set(0, 0.675, 0.16);
  base.add(badge);

  // Direction indicator on workbench in front
  const arrow = createArrowChevron(active ? '#d66927' : '#857d73', 0.65);
  arrow.position.set(0, 0.015, 0.65);
  base.add(arrow);

  // Sliding brass plunger rod + striker head
  const plungerGroup = new THREE.Group();
  plungerGroup.position.set(0, 0.48, 0.34);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.58, 12), MATERIALS.steel);
  rod.rotation.x = Math.PI / 2;
  rod.position.z = -0.12;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 16), MATERIALS.copper);
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.18;
  head.castShadow = true;
  plungerGroup.add(rod, head);
  base.add(plungerGroup);

  root.add(base);

  // Housing static body + kinematic striker plunger body
  const housingBody = createStaticBox(physics, data, { lx: 0, ly: 0.31, lz: 0, sx: 0.76, sy: 0.62, sz: 0.78 });
  const plungerBody = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.KINEMATIC,
    material: physics.materials.mechanism,
  });
  plungerBody.userData = { isStriker: true };
  plungerBody.addShape(new CANNON.Box(new CANNON.Vec3(0.2, 0.22, 0.16)));
  const restPos = localToWorldPos(data, 0, 0.55, 0.42);
  plungerBody.position.set(restPos.x, restPos.y, restPos.z);
  plungerBody.quaternion.copy(localToWorldQuat(data));
  physics.addBody(plungerBody);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let nextFireTime = active ? delay : Infinity;
  let strokePhase = 'idle'; // 'idle' | 'extend' | 'retract'
  let strokeT = 0;

  function triggerPulse() {
    strokePhase = 'extend';
    strokeT = 0;
    audio?.playPusherSnap();
  }

  return {
    id: data.id,
    type: 'pusher',
    data,
    root,
    bodies: [housingBody, plungerBody],
    triggerPulse,
    setActive(val) {
      active = Boolean(val);
      nextFireTime = active ? delay : Infinity;
      lampMat.color.set(active ? '#ff8b38' : '#58534d');
      lampMat.emissive.set(active ? '#ff6d1f' : '#000000');
      lampMat.emissiveIntensity = active ? 0.95 : 0;
    },
    stepPhysics(dt, simTime) {
      if (active && simTime >= nextFireTime && strokePhase === 'idle') {
        triggerPulse();
        nextFireTime = repeatInterval > 0 ? simTime + repeatInterval : Infinity;
      }

      let ext = 0;
      let speedAlongZ = 0;
      if (strokePhase === 'extend') {
        strokeT += dt / 0.085;
        ext = Math.min(strokeT, 1);
        speedAlongZ = 0.54 / 0.085;
        if (strokeT >= 1) {
          strokePhase = 'retract';
          strokeT = 0;
        }
      } else if (strokePhase === 'retract') {
        strokeT += dt / 0.22;
        ext = 1 - Math.min(strokeT, 1);
        speedAlongZ = -0.54 / 0.22;
        if (strokeT >= 1) {
          strokePhase = 'idle';
          ext = 0;
        }
      }

      const curZ = 0.40 + ext * 0.62;
      const p = localToWorldPos(data, 0, 0.55, curZ);
      plungerBody.position.set(p.x, p.y, p.z);
      const fwd = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 0, 0, speedAlongZ);
      plungerBody.velocity.set(fwd.x, 0, fwd.z);
      plungerGroup.position.z = 0.32 + ext * 0.62;
    },
    syncVisuals() {},
  };
}

/**
 * 2. Goal Bell — resonant brass output sensor that counts domino/marble strikes.
 */
export function createBellPart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const label = data.props?.label ?? 'OUT';
  const toneIndex = data.props?.toneIndex ?? 0;

  const base = new THREE.Group();
  base.position.set(data.x, 0, data.z);
  base.rotation.y = data.rotation;

  // Emerald wooden pedestal
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.1, 20), MATERIALS.emerald);
  plinth.position.y = 0.05;
  plinth.receiveShadow = true;
  base.add(plinth);

  // Brass arch stand
  const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.32, 10), MATERIALS.iron);
  postL.position.set(-0.36, 0.72, 0);
  const postR = postL.clone();
  postR.position.x = 0.36;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 0.1), MATERIALS.iron);
  topBar.position.set(0, 1.36, 0);
  base.add(postL, postR, topBar);

  // Swinging bell assembly
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 1.32, 0);
  const bellMat = MATERIALS.brass.clone();
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.34, 20), bellMat);
  dome.position.set(0, -0.26, 0);
  dome.castShadow = true;
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), MATERIALS.iron);
  clapper.position.set(0, -0.45, 0);
  // Target strike paddle extending down into domino-hit height (y = 0.45)
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 8), MATERIALS.brass);
  stem.position.set(0, -0.68, 0);
  const paddle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.09, 18), MATERIALS.emerald);
  paddle.position.set(0, -0.86, 0);
  bellPivot.add(dome, clapper, stem, paddle);
  base.add(bellPivot);

  // Expanding chime ripple ring on floor
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#2fb86c',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.56, 28), ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.02;
  base.add(ringMesh);

  // Label badge
  const badge = createLabelBadge(label, { bg: '#1e663f', width: 0.62, height: 0.26, fontSize: 40 });
  badge.position.set(0, 0.11, 0.54);
  base.add(badge);

  root.add(base);

  // Static target strike cylinder body (listens for collisions!)
  const sensorBody = new CANNON.Body({
    mass: 0,
    material: physics.materials.mechanism,
  });
  sensorBody.userData = { isStructure: true };
  sensorBody.addShape(new CANNON.Cylinder(0.32, 0.32, 0.92, 12));
  sensorBody.position.set(data.x, 0.52, data.z);
  physics.addBody(sensorBody);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let hitCount = 0;
  let lastHitTime = -99;
  let currentSimTime = 0;
  let swingEnergy = 0;
  let swingPhase = 0;
  let ripple = 0;

  sensorBody.addEventListener('collide', (e) => {
    const other = e.body;
    if (!other || other.mass <= 0 || other.userData?.armed) return;
    const speed = other.velocity.length() + other.angularVelocity.length() * 0.45;
    if (speed < 0.75) return;
    if (currentSimTime - lastHitTime < 0.36) return;

    lastHitTime = currentSimTime;
    hitCount += 1;
    swingEnergy = 1.0;
    swingPhase = 0;
    ripple = 1.0;
    audio?.playBellChime(toneIndex + (hitCount - 1));
    callbacks?.onBellHit?.(data.id, label, hitCount, currentSimTime);
  });

  return {
    id: data.id,
    type: 'bell',
    data,
    root,
    bodies: [sensorBody],
    label,
    getHitCount: () => hitCount,
    stepPhysics(_dt, simTime) {
      currentSimTime = simTime;
    },
    syncVisuals(dt) {
      if (swingEnergy > 0.005) {
        swingPhase += dt * 16;
        swingEnergy *= Math.exp(-dt * 2.6);
        bellPivot.rotation.z = Math.sin(swingPhase) * 0.45 * swingEnergy;
        bellMat.emissive.set('#46db82');
        bellMat.emissiveIntensity = swingEnergy * 0.75;
      } else {
        bellPivot.rotation.z = 0;
        bellMat.emissiveIntensity = hitCount > 0 ? 0.16 : 0;
        if (hitCount > 0) bellMat.emissive.set('#2a9e5d');
      }

      if (ripple > 0) {
        ripple = Math.max(0, ripple - dt * 1.45);
        const s = 1 + (1 - ripple) * 2.4;
        ringMesh.scale.set(s, s, 1);
        ringMat.opacity = ripple * 0.65;
      } else {
        ringMat.opacity = 0;
      }
    },
  };
}

/**
 * 3. Marble Chute Relay — falling domino releases a steel marble down an inclined
 * brass-and-mahogany rail track to strike an output domino at high speed!
 */
export function createMarbleChutePart(data, ctx) {
  const { physics, sceneGroup, audio, callbacks } = ctx;
  const root = new THREE.Group();

  const frame = new THREE.Group();
  frame.position.set(data.x, 0, data.z);
  frame.rotation.y = data.rotation;

  // Sloped chute geometry: z from -1.45 (y=1.18) to +1.45 (y=0.22)
  const chuteLen = 3.05;
  const slopeAngle = Math.atan2(0.96, 2.9); // ~0.32 rad downhill along +Z
  const chuteMidY = 0.70;

  const trough = new THREE.Group();
  trough.position.set(0, chuteMidY, 0);
  trough.rotation.x = slopeAngle;

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, chuteLen), MATERIALS.woodDark);
  floorMesh.castShadow = true;
  floorMesh.receiveShadow = true;
  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, chuteLen), MATERIALS.brass);
  railL.position.set(-0.26, 0.10, 0);
  const railR = railL.clone();
  railR.position.x = 0.26;
  trough.add(floorMesh, railL, railR);
  frame.add(trough);

  // Support legs
  const legBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.15, 0.18), MATERIALS.woodMid);
  legBack.position.set(0, 0.575, -1.32);
  legBack.castShadow = true;
  const legFront = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.18), MATERIALS.woodMid);
  legFront.position.set(0, 0.13, 1.32);
  frame.add(legBack, legFront);

  // Small brass release gate pin at top of chute (both visual and real kinematic stopper!)
  const gatePin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.08), MATERIALS.copper);
  gatePin.position.set(0, 1.32, -0.98);
  frame.add(gatePin);

  root.add(frame);

  // Physics bodies for the chute floor & side rails
  const bodies = [];
  bodies.push(createStaticBox(physics, data, {
    lx: 0, ly: chuteMidY, lz: 0, sx: 0.56, sy: 0.08, sz: chuteLen, extraX: slopeAngle,
  }));
  bodies.push(createStaticBox(physics, data, {
    lx: -0.26, ly: chuteMidY + 0.12, lz: 0, sx: 0.06, sy: 0.26, sz: chuteLen, extraX: slopeAngle,
  }));
  bodies.push(createStaticBox(physics, data, {
    lx: 0.26, ly: chuteMidY + 0.12, lz: 0, sx: 0.06, sy: 0.26, sz: chuteLen, extraX: slopeAngle,
  }));
  // Backstop behind the perched marble
  bodies.push(createStaticBox(physics, data, {
    lx: 0, ly: 1.40, lz: -1.52, sx: 0.56, sy: 0.38, sz: 0.08,
  }));

  // Kinematic release gate holding the live dynamic steel marble until triggered!
  const gatePinBody = new CANNON.Body({
    mass: 0,
    type: CANNON.Body.KINEMATIC,
    material: physics.materials.mechanism,
  });
  gatePinBody.userData = { isStructure: true };
  gatePinBody.addShape(new CANNON.Box(new CANNON.Vec3(0.22, 0.16, 0.05)));
  const pinClosedPos = localToWorldPos(data, 0, 1.32, -0.98);
  const pinOpenPos = localToWorldPos(data, 0, 2.8, -0.98);
  gatePinBody.position.set(pinClosedPos.x, pinClosedPos.y, pinClosedPos.z);
  gatePinBody.quaternion.copy(localToWorldQuat(data));
  physics.addBody(gatePinBody);
  bodies.push(gatePinBody);

  // Release trigger domino at z = -1.92 & output domino at z = +1.88
  const inMesh = createDominoMesh({ color: '#faf6ee', accentColor: '#c96c38' });
  const outMesh = createDominoMesh({ color: '#faf6ee', accentColor: '#c96c38' });
  root.add(inMesh, outMesh);

  const inPos = localToWorldPos(data, 0, DOMINO_H / 2, -1.92);
  const outPos = localToWorldPos(data, 0, DOMINO_H / 2, 1.88);
  const qChute = localToWorldQuat(data);
  const inBody = createDominoBody(physics, data, { lx: 0, ly: DOMINO_H / 2, lz: -1.92 });
  const outBody = createDominoBody(physics, data, { lx: 0, ly: DOMINO_H / 2, lz: 1.88 });
  const inGuard = attachArmGuard(inBody, inPos, qChute);
  const outGuard = attachArmGuard(outBody, outPos, qChute);
  bodies.push(inBody, outBody);

  // Always-dynamic steel marble perched against the brass release gate pin!
  const marbleRadius = 0.20;
  const marbleMesh = new THREE.Mesh(new THREE.SphereGeometry(marbleRadius, 20, 20), MATERIALS.steel);
  marbleMesh.castShadow = true;
  root.add(marbleMesh);

  const marblePos = localToWorldPos(data, 0, 1.38, -1.24);
  const marbleBody = new CANNON.Body({
    mass: 2.2,
    material: physics.materials.marble,
    linearDamping: 0.015,
    angularDamping: 0.015,
  });
  marbleBody.userData = { isStriker: true };
  marbleBody.addShape(new CANNON.Sphere(marbleRadius));
  marbleBody.position.set(marblePos.x, marblePos.y, marblePos.z);
  physics.addBody(marbleBody);
  bodies.push(marbleBody);

  syncMeshToBody(inMesh, inBody);
  syncMeshToBody(outMesh, outBody);
  syncMeshToBody(marbleMesh, marbleBody);

  tagPartGroup(root, data.id);
  sceneGroup.add(root);

  let released = false;
  let inToppled = false;
  let outToppled = false;
  let inGlow = 0;
  let outGlow = 0;

  return {
    id: data.id,
    type: 'marble_chute',
    data,
    root,
    bodies,
    stepPhysics(_dt, _simTime, opts) {
      inGuard.lockIfArmed();
      outGuard.lockIfArmed();
      if (opts?.preserveEnergy) {
        if (!inGuard.armed) applyKineticPreservation(inBody, 7.6);
        if (!outGuard.armed) applyKineticPreservation(outBody, 7.6);
      }
      if (!inToppled && !inGuard.armed && getBodyUpDot(inBody) < 0.84) {
        inToppled = true;
        inGlow = 1.0;
        audio?.playDominoClack(0.75, 1.0);
        callbacks?.onDominoToppled?.(data.id);
      }
      if (!outToppled && !outGuard.armed && getBodyUpDot(outBody) < 0.84) {
        outToppled = true;
        outGlow = 1.0;
        audio?.playDominoClack(0.82, 0.94);
        callbacks?.onDominoToppled?.(data.id);
      }

      if (!released && !inGuard.armed && getBodyUpDot(inBody) < 0.88) {
        released = true;
        gatePin.visible = false;
        gatePinBody.position.set(pinOpenPos.x, pinOpenPos.y, pinOpenPos.z);
        const fwd = localToWorldPos({ x: 0, z: 0, rotation: data.rotation }, 0, 0, 1);
        marbleBody.velocity.set(fwd.x * 2.8, 0, fwd.z * 2.8);
        audio?.playMarbleImpact();
      }
    },
    postPhysics() {
      inGuard.lockIfArmed();
      outGuard.lockIfArmed();
    },
    syncVisuals(dt) {
      syncMeshToBody(inMesh, inBody);
      syncMeshToBody(outMesh, outBody);
      syncMeshToBody(marbleMesh, marbleBody);
      if (inGlow > 0) {
        inGlow = Math.max(0, inGlow - dt * 2.0);
        inMesh.userData.glowMaterial.emissive.set('#e59332');
        inMesh.userData.glowMaterial.emissiveIntensity = inGlow * 0.65;
      }
      if (outGlow > 0) {
        outGlow = Math.max(0, outGlow - dt * 2.0);
        outMesh.userData.glowMaterial.emissive.set('#e59332');
        outMesh.userData.glowMaterial.emissiveIntensity = outGlow * 0.65;
      }
    },
  };
}
