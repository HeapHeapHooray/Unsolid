import * as CANNON from 'cannon-es';

export const FIXED_DT = 1 / 120;

export class PhysicsWorld {
  constructor() {
    this.world = new CANNON.World();
    // Elevated gravity makes 1-unit tall dominoes fall at crisp real-world tempo
    this.world.gravity.set(0, -28, 0);
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;

    const solver = new CANNON.GSSolver();
    solver.iterations = 12;
    solver.tolerance = 0.001;
    this.world.solver = solver;

    // Materials
    this.materials = {
      ground: new CANNON.Material('ground'),
      domino: new CANNON.Material('domino'),
      marble: new CANNON.Material('marble'),
      mechanism: new CANNON.Material('mechanism'),
    };

    this._setupContactMaterials();
    this._setupGround();

    this.dynamicBodies = new Set();
    this.constraints = new Set();
  }

  _setupContactMaterials() {
    const { ground, domino, marble, mechanism } = this.materials;

    // High friction on ground keeps domino base planted while toppling
    this.world.addContactMaterial(new CANNON.ContactMaterial(domino, ground, {
      friction: 0.72,
      restitution: 0.04,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
    }));

    // Crisp low-friction domino-to-domino transfer so faces glide instead of binding
    this.world.addContactMaterial(new CANNON.ContactMaterial(domino, domino, {
      friction: 0.05,
      restitution: 0.28,
      contactEquationStiffness: 1e7,
      contactEquationRelaxation: 3,
    }));

    // Domino hitting wooden/brass mechanisms
    this.world.addContactMaterial(new CANNON.ContactMaterial(domino, mechanism, {
      friction: 0.32,
      restitution: 0.1,
    }));

    // Fast smooth rolling marbles
    this.world.addContactMaterial(new CANNON.ContactMaterial(marble, mechanism, {
      friction: 0.02,
      restitution: 0.2,
    }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(marble, ground, {
      friction: 0.04,
      restitution: 0.25,
    }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(marble, domino, {
      friction: 0.15,
      restitution: 0.25,
    }));
  }

  _setupGround() {
    this.groundBody = new CANNON.Body({
      mass: 0,
      material: this.materials.ground,
    });
    this.groundBody.userData = { isStructure: true };
    this.groundBody.addShape(new CANNON.Plane());
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);
  }

  addBody(body) {
    this.world.addBody(body);
    this.dynamicBodies.add(body);
    return body;
  }

  removeBody(body) {
    if (!body) return;
    this.world.removeBody(body);
    this.dynamicBodies.delete(body);
  }

  addConstraint(constraint) {
    this.world.addConstraint(constraint);
    this.constraints.add(constraint);
    return constraint;
  }

  removeConstraint(constraint) {
    if (!constraint) return;
    this.world.removeConstraint(constraint);
    this.constraints.delete(constraint);
  }

  clearDynamic() {
    for (const c of this.constraints) {
      this.world.removeConstraint(c);
    }
    this.constraints.clear();

    for (const b of this.dynamicBodies) {
      this.world.removeBody(b);
    }
    this.dynamicBodies.clear();
  }

  step(fixedDt = FIXED_DT) {
    this.world.step(fixedDt);
  }
}
