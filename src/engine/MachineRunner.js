import { FIXED_DT } from './PhysicsWorld.js';
import { getPartDef } from '../parts/PartRegistry.js';

/**
 * Manages instantiation, fixed-timestep execution, Reset, and telemetry
 * for the active machine blueprint.
 */
export class MachineRunner {
  constructor(sceneManager, physicsWorld, audioEngine) {
    this.sceneManager = sceneManager;
    this.physics = physicsWorld;
    this.audio = audioEngine;

    this.blueprint = []; // Canonical array of part data objects
    this.instances = []; // Live instantiated part controllers
    this.instanceById = new Map();

    this.running = false;
    this.speed = 1.0;
    this.preserveEnergy = false;
    this.simTime = 0;
    this.accumulator = 0;

    this.toppledCount = 0;
    this.totalBellHits = 0;
    this.bellHitsByLabel = {};
    this.onMetricsChange = null;
  }

  setBlueprint(parts) {
    this.blueprint = parts.map((p) => ({
      ...p,
      props: p.props ? { ...p.props } : {},
    }));
    this.reset();
  }

  getBlueprint() {
    return this.blueprint;
  }

  addPartData(partData) {
    this.blueprint.push({
      ...partData,
      props: partData.props ? { ...partData.props } : {},
    });
    if (!this.running) {
      this._instantiateSingle(this.blueprint[this.blueprint.length - 1]);
      this._emitMetrics();
    } else {
      this.reset();
    }
  }

  removePartById(id) {
    const idx = this.blueprint.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const [removed] = this.blueprint.splice(idx, 1);
    this.reset();
    return removed;
  }

  getInstanceById(id) {
    return this.instanceById.get(id) || null;
  }

  /**
   * Rebuilds the entire physical & visual machine cleanly from the saved blueprint.
   */
  reset(inputOverrides = null) {
    this.running = false;
    this.simTime = 0;
    this.accumulator = 0;
    this.toppledCount = 0;
    this.totalBellHits = 0;
    this.bellHitsByLabel = {};

    // Clear 3D scene machine group
    const group = this.sceneManager.machineGroup;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    this.physics.clearDynamic();
    this.instances = [];
    this.instanceById.clear();

    for (const part of this.blueprint) {
      const effectivePart = {
        ...part,
        props: { ...(part.props || {}) },
      };
      if (inputOverrides && (part.type === 'pusher' || part.type === 'clock_pusher')) {
        const lbl = effectivePart.props.label;
        if (lbl && Object.prototype.hasOwnProperty.call(inputOverrides, lbl)) {
          effectivePart.props.active = Boolean(inputOverrides[lbl]);
        }
      }
      this._instantiateSingle(effectivePart);
    }

    this._emitMetrics();
  }

  _instantiateSingle(partData) {
    const def = getPartDef(partData.type);
    if (!def) return null;

    const inst = def.factory(partData, {
      physics: this.physics,
      sceneGroup: this.sceneManager.machineGroup,
      audio: this.audio,
      callbacks: {
        onDominoToppled: () => {
          this.toppledCount += 1;
        },
        onBellHit: (_id, label, count) => {
          this.totalBellHits += 1;
          this.bellHitsByLabel[label] = count;
        },
      },
    });

    this.instances.push(inst);
    this.instanceById.set(partData.id, inst);
    return inst;
  }

  play() {
    this.running = true;
    this._emitMetrics();
  }

  pause() {
    this.running = false;
    this._emitMetrics();
  }

  togglePlay() {
    if (this.running) this.pause();
    else this.play();
    return this.running;
  }

  setSpeed(mult) {
    this.speed = mult;
  }

  setPreserveEnergy(enabled) {
    this.preserveEnergy = Boolean(enabled);
  }

  togglePreserveEnergy() {
    this.preserveEnergy = !this.preserveEnergy;
    return this.preserveEnergy;
  }

  /**
   * Advances simulation by a real-time frame delta (scaled by speed multiplier).
   */
  update(realDt) {
    const clampedDt = Math.min(realDt, 0.05);
    if (this.running) {
      this.accumulator += clampedDt * this.speed;
      // Scale sub-step budget with speed multiplier so 4x-16x run at full speed
      let steps = 0;
      const maxSteps = Math.min(160, Math.max(24, Math.ceil(this.speed * 8)));
      while (this.accumulator >= FIXED_DT && steps < maxSteps) {
        this.stepOnce(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps === maxSteps) this.accumulator = 0;
    }

    for (const inst of this.instances) {
      inst.syncVisuals?.(clampedDt * (this.running ? this.speed : 1));
    }

    if (this.running) {
      this._emitMetrics();
    }
  }

  /**
   * Single deterministic physics step (also used by fast headless LevelVerifier!).
   */
  stepOnce(dt = FIXED_DT) {
    this.simTime += dt;
    const stepOpts = { preserveEnergy: this.preserveEnergy };
    for (const inst of this.instances) {
      inst.stepPhysics?.(dt, this.simTime, stepOpts);
    }
    this.physics.step(dt);
    for (const inst of this.instances) {
      inst.postPhysics?.();
    }
  }

  getBellCounts() {
    const counts = {};
    for (const inst of this.instances) {
      if (inst.type === 'bell') {
        const lbl = inst.label || 'OUT';
        counts[lbl] = (counts[lbl] || 0) + inst.getHitCount();
      }
    }
    return counts;
  }

  _emitMetrics() {
    this.onMetricsChange?.({
      parts: this.blueprint.length,
      toppled: this.toppledCount,
      bells: this.totalBellHits,
      simTime: this.simTime,
      running: this.running,
    });
  }
}
