import { FIXED_DT } from './PhysicsWorld.js';
import { DominoBatchRenderer } from './DominoBatchRenderer.js';
import { getPartDef } from '../parts/PartRegistry.js';

/**
 * Manages instantiation, InstancedMesh batching, active-set fixed-timestep execution,
 * Reset, and throttled telemetry for the active machine blueprint.
 */
export class MachineRunner {
  constructor(sceneManager, physicsWorld, audioEngine) {
    this.sceneManager = sceneManager;
    this.physics = physicsWorld;
    this.audio = audioEngine;

    this.blueprint = []; // Canonical array of part data objects
    this.instances = []; // Live instantiated part controllers
    this.alwaysStepInstances = []; // Mechanisms & hinged dominoes (always ticked)
    this.activeDominoes = new Set(); // ONLY currently awake/falling/glowing standard dominoes
    this.instanceById = new Map();
    this.dominoBatch = null;

    this.running = false;
    this.speed = 1.0;
    this.preserveEnergy = false;
    this.simTime = 0;
    this.accumulator = 0;
    this._metricsAccum = 0;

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
    const entry = this.blueprint[this.blueprint.length - 1];
    const neededSlots = entry.type === 'domino' ? 1 : (entry.type === 'bridge' && !entry.props?.resettable ? 11 : 0);
    if (!this.running && (neededSlots === 0 || (this.dominoBatch && this.dominoBatch.count + neededSlots <= this.dominoBatch.capacity))) {
      this._instantiateSingle(entry);
      this.dominoBatch?.flush();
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
    this._metricsAccum = 0;
    this.toppledCount = 0;
    this.totalBellHits = 0;
    this.bellHitsByLabel = {};

    // Clear 3D scene machine group & dispose previous instanced batch
    if (this.dominoBatch) {
      this.dominoBatch.dispose();
      this.dominoBatch = null;
    }
    const group = this.sceneManager.machineGroup;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    this.physics.clearDynamic();
    this.instances = [];
    this.alwaysStepInstances = [];
    this.activeDominoes.clear();
    this.instanceById.clear();

    const isLargeScene = this.blueprint.length > 1500;
    this.sceneManager.setPerformanceTier?.(isLargeScene);

    // Pre-allocate InstancedMesh batch for all standard dominoes + bridge dominoes (+ headroom for Sandbox placement)
    let batchSlots = 128;
    for (const part of this.blueprint) {
      if (part.type === 'domino') batchSlots += 1;
      else if (part.type === 'bridge' && !part.props?.resettable) batchSlots += 11;
    }
    this.dominoBatch = new DominoBatchRenderer(batchSlots, {
      enableShadows: !isLargeScene,
    });
    group.add(this.dominoBatch.group);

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

    this.dominoBatch.flush();
    this._emitMetrics();
  }

  _instantiateSingle(partData) {
    const def = getPartDef(partData.type);
    if (!def) return null;

    const inst = def.factory(partData, {
      physics: this.physics,
      sceneGroup: this.sceneManager.machineGroup,
      audio: this.audio,
      dominoBatch: this.dominoBatch,
      activateDomino: (dInst) => {
        this.activeDominoes.add(dInst);
      },
      deactivateDomino: (dInst) => {
        this.activeDominoes.delete(dInst);
      },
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
    if (!inst.isLazyDomino) {
      this.alwaysStepInstances.push(inst);
    }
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
   * Advances simulation by a real-time frame delta (scaled by speed multiplier)
   * with a frame-time budget guard so camera orbit & UI stay 60 FPS even at 16x speed.
   */
  update(realDt) {
    const clampedDt = Math.min(realDt, 0.05);
    if (this.running) {
      this.accumulator += clampedDt * this.speed;
      let steps = 0;
      const maxSteps = Math.min(160, Math.max(24, Math.ceil(this.speed * 8)));
      const tStart = performance.now();
      while (this.accumulator >= FIXED_DT && steps < maxSteps) {
        this.stepOnce(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
        // Keep UI & camera orbit silky smooth on huge scenes
        if ((steps & 3) === 0 && performance.now() - tStart > 12.0) {
          this.accumulator = 0;
          break;
        }
      }
      if (steps === maxSteps) this.accumulator = 0;
    }

    const visDt = clampedDt * (this.running ? this.speed : 1);
    for (let i = 0; i < this.alwaysStepInstances.length; i++) {
      this.alwaysStepInstances[i].syncVisuals?.(visDt);
    }
    for (const dInst of this.activeDominoes) {
      dInst.syncVisuals?.(visDt);
    }
    this.dominoBatch?.flush();

    if (this.running) {
      this._metricsAccum += clampedDt;
      if (this._metricsAccum >= 0.065) {
        this._metricsAccum = 0;
        this._emitMetrics();
      }
    }
  }

  /**
   * Single deterministic physics step (also used by fast headless LevelVerifier!).
   * Steps ONLY mechanisms + currently awake falling dominoes instead of all 10k parts!
   */
  stepOnce(dt = FIXED_DT) {
    this.simTime += dt;
    const stepOpts = { preserveEnergy: this.preserveEnergy };
    for (let i = 0; i < this.alwaysStepInstances.length; i++) {
      this.alwaysStepInstances[i].stepPhysics?.(dt, this.simTime, stepOpts);
    }
    for (const dInst of this.activeDominoes) {
      dInst.stepPhysics?.(dt, this.simTime, stepOpts);
    }
    this.physics.step(dt);
    for (let i = 0; i < this.alwaysStepInstances.length; i++) {
      this.alwaysStepInstances[i].postPhysics?.();
    }
    for (const dInst of this.activeDominoes) {
      dInst.postPhysics?.();
    }
  }

  getBellCounts() {
    const counts = {};
    for (const inst of this.alwaysStepInstances) {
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
