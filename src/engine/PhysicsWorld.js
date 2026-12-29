export const FIXED_DT = 1 / 120;

let RAPIER = null;
let _rapierReady = false;

const RAPIER_CANDIDATES = [
  '@dimforge/rapier3d-compat',
  'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/+esm',
  'https://cdn.skypack.dev/@dimforge/rapier3d-compat@0.14.0',
];

/**
 * Dynamically loads & initializes the Rapier3D WebAssembly binary once,
 * supporting both default and namespace ESM exports across CDNs.
 */
export async function initPhysicsEngine() {
  if (_rapierReady && RAPIER) return RAPIER;

  let lastErr = null;
  for (const spec of RAPIER_CANDIDATES) {
    try {
      const mod = await import(spec);
      const candidate =
        mod?.default && (typeof mod.default.init === 'function' || mod.default.World)
          ? mod.default
          : mod;
      if (typeof candidate?.init === 'function') {
        await candidate.init();
      }
      if (candidate?.World && candidate?.RigidBodyDesc && candidate?.ColliderDesc) {
        RAPIER = candidate;
        _rapierReady = true;
        return RAPIER;
      }
    } catch (err) {
      lastErr = err;
      console.warn(`Rapier3D load attempt failed (${spec}):`, err);
    }
  }
  throw lastErr || new Error('Unable to load @dimforge/rapier3d-compat WASM module');
}

const MATERIAL_PRESETS = {
  ground: { friction: 0.72, restitution: 0.04, frictionCombine: 'Max' },
  mechanism: { friction: 0.72, restitution: 0.05, frictionCombine: 'Max' },
  domino: { friction: 0.06, restitution: 0.25, frictionCombine: 'Min' },
  marble: { friction: 0.02, restitution: 0.22, frictionCombine: 'Min' },
  chute: { friction: 0.02, restitution: 0.15, frictionCombine: 'Min' },
};

/**
 * Thin, ergonomic JS facade over a Rapier3D WebAssembly RigidBody + Collider.
 * Keeps hot-loop position/quaternion/velocity synced cleanly with WASM.
 */
export class PhysicsBody {
  constructor(world, rb, collider, { mass = 0, isKinematic = false, userData = {} } = {}) {
    this._world = world;
    this.rb = rb;
    this.collider = collider;
    this.mass = mass;
    this.isKinematic = isKinematic;
    this.isDynamic = mass > 0 && !isKinematic;
    this.userData = { ...userData };

    this._collisionResponse = true;
    this._listeners = [];

    const t = rb.translation();
    const r = rb.rotation();
    this.position = { x: t.x, y: t.y, z: t.z };
    this.quaternion = { x: r.x, y: r.y, z: r.z, w: r.w };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.angularVelocity = { x: 0, y: 0, z: 0 };
    this.preVelocity = { x: 0, y: 0, z: 0 };
    this.preAngularVelocity = { x: 0, y: 0, z: 0 };
  }

  capturePreStepVelocity() {
    this.preVelocity.x = this.velocity.x;
    this.preVelocity.y = this.velocity.y;
    this.preVelocity.z = this.velocity.z;
    this.preAngularVelocity.x = this.angularVelocity.x;
    this.preAngularVelocity.y = this.angularVelocity.y;
    this.preAngularVelocity.z = this.angularVelocity.z;
  }

  get collisionResponse() {
    return this._collisionResponse;
  }

  set collisionResponse(enabled) {
    const next = Boolean(enabled);
    if (this._collisionResponse === next) return;
    this._collisionResponse = next;
    this.collider.setSensor(!next);
  }

  addEventListener(type, fn) {
    if (type === 'collide' && typeof fn === 'function') {
      this._listeners.push(fn);
    }
  }

  _emitCollide(otherBody) {
    if (this._listeners.length === 0) return;
    const evt = { body: otherBody };
    for (let i = 0; i < this._listeners.length; i++) {
      this._listeners[i](evt);
    }
  }

  setPosition(x, y, z) {
    this.position.x = x;
    this.position.y = y;
    this.position.z = z;
    this.rb.setTranslation({ x, y, z }, true);
  }

  /**
   * Moves a kinematic body smoothly so Rapier computes real swept contact velocity!
   */
  setKinematicPosition(x, y, z) {
    this.position.x = x;
    this.position.y = y;
    this.position.z = z;
    this.rb.setNextKinematicTranslation({ x, y, z });
  }

  setQuaternion(x, y, z, w) {
    this.quaternion.x = x;
    this.quaternion.y = y;
    this.quaternion.z = z;
    this.quaternion.w = w;
    this.rb.setRotation({ x, y, z, w }, true);
  }

  setVelocity(x, y, z) {
    this.velocity.x = x;
    this.velocity.y = y;
    this.velocity.z = z;
    if (this.isDynamic) {
      this.rb.setLinvel({ x, y, z }, true);
    }
  }

  setAngularVelocity(x, y, z) {
    this.angularVelocity.x = x;
    this.angularVelocity.y = y;
    this.angularVelocity.z = z;
    if (this.isDynamic) {
      this.rb.setAngvel({ x, y, z }, true);
    }
  }

  zeroForces() {
    if (this.isDynamic) {
      this.rb.resetForces(true);
      this.rb.resetTorques(true);
    }
  }

  /**
   * Applies an impulse at a point specified relative to this body's world center of mass.
   */
  applyImpulseAtOffset(ix, iy, iz, ox = 0, oy = 0, oz = 0) {
    if (!this.isDynamic) return;
    const t = this.rb.translation();
    this.rb.applyImpulseAtPoint(
      { x: ix, y: iy, z: iz },
      { x: t.x + ox, y: t.y + oy, z: t.z + oz },
      true
    );
    this.syncFromWasm();
  }

  syncFromWasm() {
    const t = this.rb.translation();
    const r = this.rb.rotation();
    this.position.x = t.x;
    this.position.y = t.y;
    this.position.z = t.z;
    this.quaternion.x = r.x;
    this.quaternion.y = r.y;
    this.quaternion.z = r.z;
    this.quaternion.w = r.w;
    if (this.isDynamic) {
      const v = this.rb.linvel();
      const w = this.rb.angvel();
      this.velocity.x = v.x;
      this.velocity.y = v.y;
      this.velocity.z = v.z;
      this.angularVelocity.x = w.x;
      this.angularVelocity.y = w.y;
      this.angularVelocity.z = w.z;
    }
  }
}

export class PhysicsWorld {
  constructor() {
    if (!_rapierReady) {
      throw new Error('Call await initPhysicsEngine() before constructing PhysicsWorld');
    }

    // Elevated gravity makes 1-unit tall dominoes fall at crisp real-world tempo
    this.world = new RAPIER.World({ x: 0, y: -28, z: 0 });
    this.world.integrationParameters.dt = FIXED_DT;
    this.eventQueue = new RAPIER.EventQueue(true);

    this.materials = {
      ground: 'ground',
      domino: 'domino',
      marble: 'marble',
      chute: 'chute',
      mechanism: 'mechanism',
    };

    this.dynamicBodies = new Set();
    this.managedBodies = new Set();
    this.bodyByColliderHandle = new Map();

    this._setupGround();
  }

  _setupGround() {
    // Large solid workbench slab whose top surface lies exactly at y = 0
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0);
    const rb = this.world.createRigidBody(rbDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(450, 0.5, 450)
      .setFriction(0.72)
      .setRestitution(0.04)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max);
    const col = this.world.createCollider(colDesc, rb);
    this.groundBody = new PhysicsBody(this.world, rb, col, {
      mass: 0,
      userData: { isStructure: true },
    });
    this.bodyByColliderHandle.set(col.handle, this.groundBody);
  }

  _buildBodyDesc({ mass = 0, type = 'auto', position, quaternion, linearDamping = 0.015, angularDamping = 0.02 }) {
    let rbDesc;
    const isKinematic = type === 'kinematic';
    if (isKinematic) {
      rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased();
    } else if (mass > 0) {
      rbDesc = RAPIER.RigidBodyDesc.dynamic()
        .setLinearDamping(linearDamping)
        .setAngularDamping(angularDamping)
        .setCanSleep(false);
    } else {
      rbDesc = RAPIER.RigidBodyDesc.fixed();
    }

    if (position) {
      rbDesc.setTranslation(position.x, position.y, position.z);
    }
    if (quaternion) {
      rbDesc.setRotation({
        x: quaternion.x,
        y: quaternion.y,
        z: quaternion.z,
        w: quaternion.w,
      });
    }
    return { rbDesc, isKinematic };
  }

  _configureCollider(colDesc, { mass = 0, material = 'mechanism', trackCollisions = false }) {
    const preset = MATERIAL_PRESETS[material] || MATERIAL_PRESETS.mechanism;
    colDesc.setFriction(preset.friction).setRestitution(preset.restitution);
    if (preset.frictionCombine === 'Min') {
      colDesc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
    } else if (preset.frictionCombine === 'Max') {
      colDesc.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max);
    }
    if (mass > 0) {
      colDesc.setMass(mass);
    }
    if (trackCollisions) {
      colDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    }
    return colDesc;
  }

  _registerBody(rbDesc, colDesc, { mass = 0, isKinematic = false, userData = {} }) {
    const rb = this.world.createRigidBody(rbDesc);
    const col = this.world.createCollider(colDesc, rb);
    const body = new PhysicsBody(this.world, rb, col, { mass, isKinematic, userData });
    this.managedBodies.add(body);
    if (body.isDynamic) {
      this.dynamicBodies.add(body);
    }
    this.bodyByColliderHandle.set(col.handle, body);
    return body;
  }

  createBoxBody({
    hx, hy, hz,
    mass = 0,
    type = 'auto',
    position = { x: 0, y: 0, z: 0 },
    quaternion = { x: 0, y: 0, z: 0, w: 1 },
    material = 'mechanism',
    linearDamping = 0.015,
    angularDamping = 0.02,
    trackCollisions = false,
    userData = {},
  }) {
    const { rbDesc, isKinematic } = this._buildBodyDesc({
      mass, type, position, quaternion, linearDamping, angularDamping,
    });
    const colDesc = this._configureCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz), {
      mass: isKinematic ? 0 : mass,
      material,
      trackCollisions,
    });
    return this._registerBody(rbDesc, colDesc, { mass, isKinematic, userData });
  }

  createSphereBody({
    radius,
    mass = 1.0,
    position = { x: 0, y: 0, z: 0 },
    material = 'marble',
    linearDamping = 0.015,
    angularDamping = 0.015,
    trackCollisions = true,
    userData = {},
  }) {
    const { rbDesc, isKinematic } = this._buildBodyDesc({
      mass, type: 'auto', position, linearDamping, angularDamping,
    });
    const colDesc = this._configureCollider(RAPIER.ColliderDesc.ball(radius), {
      mass,
      material,
      trackCollisions,
    });
    return this._registerBody(rbDesc, colDesc, { mass, isKinematic, userData });
  }

  createCylinderBody({
    radius,
    height,
    mass = 0,
    position = { x: 0, y: 0, z: 0 },
    material = 'mechanism',
    trackCollisions = true,
    userData = {},
  }) {
    const { rbDesc, isKinematic } = this._buildBodyDesc({
      mass, type: 'auto', position,
    });
    // Rapier Cylinder takes (halfHeight, radius)
    const colDesc = this._configureCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius), {
      mass,
      material,
      trackCollisions,
    });
    return this._registerBody(rbDesc, colDesc, { mass, isKinematic, userData });
  }

  removeBody(body) {
    if (!body || !this.managedBodies.has(body)) return;
    this.bodyByColliderHandle.delete(body.collider.handle);
    this.dynamicBodies.delete(body);
    this.managedBodies.delete(body);
    this.world.removeRigidBody(body.rb);
  }

  clearDynamic() {
    for (const body of this.managedBodies) {
      this.bodyByColliderHandle.delete(body.collider.handle);
      this.world.removeRigidBody(body.rb);
    }
    this.dynamicBodies.clear();
    this.managedBodies.clear();
  }

  step(fixedDt = FIXED_DT) {
    // Capture pre-impact velocities before Rapier resolves collision bounces
    for (const body of this.managedBodies) {
      body.capturePreStepVelocity();
    }

    this.world.integrationParameters.dt = fixedDt;
    this.world.step(this.eventQueue);

    // Sync updated poses/velocities from WASM for all dynamic bodies
    for (const body of this.dynamicBodies) {
      body.syncFromWasm();
    }

    // Drain WASM collision events and dispatch to interested bodies (dominoes, bells)
    this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      if (!started) return;
      const b1 = this.bodyByColliderHandle.get(handle1);
      const b2 = this.bodyByColliderHandle.get(handle2);
      if (!b1 || !b2) return;
      if (!b1.collisionResponse || !b2.collisionResponse) return;
      if (b1.userData.isStructure && b2.userData.isStructure) return;

      b1._emitCollide(b2);
      b2._emitCollide(b1);
    });
  }
}
