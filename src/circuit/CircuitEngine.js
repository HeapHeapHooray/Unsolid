import { getCircuitPartDef } from './CircuitDefs.js';

let _cid = 1;
export function genCircuitId(prefix = 'n') {
  _cid += 1;
  return `${prefix}_${Date.now().toString(36)}_${_cid}`;
}

/**
 * Pure 2D digital logic circuit graph & instant multi-pass simulator.
 * Handles combinational gates, MUX/DEMUX, SR Latches, Clocks, and 4x1 RAM.
 */
export class CircuitEngine {
  constructor() {
    this.nodes = [];
    this.wires = [];
    this.running = false;
    this.clockPhase = 0;
    this.clockAccum = 0;
    this.clockPeriod = 1.0; // seconds per half-cycle when running
    this.tickCount = 0;

    // Evaluated live pin values: nodeId -> { in: {pinId: 0|1}, out: {pinId: 0|1} }
    this.signals = new Map();
    this.onChange = null;
    this.onOutputRising = null;
  }

  load(data) {
    this.nodes = (data.nodes || []).map((n) => {
      const def = getCircuitPartDef(n.type);
      const baseState = def ? def.defaultState() : {};
      const state = { ...baseState, ...(n.state || {}) };
      if (Array.isArray(state.mem)) state.mem = [...state.mem];
      return {
        id: n.id || genCircuitId(n.type.toLowerCase()),
        type: n.type,
        x: n.x,
        y: n.y,
        label: n.label ?? def?.short ?? n.type,
        state,
      };
    });
    this.wires = (data.wires || []).map((w) => ({
      id: w.id || genCircuitId('w'),
      fromNode: w.fromNode,
      fromPin: w.fromPin,
      toNode: w.toNode,
      toPin: w.toPin,
    }));
    this.running = false;
    this.clockAccum = 0;
    this.tickCount = 0;
    this.evaluate(false);
    this.onChange?.();
  }

  clear() {
    this.nodes = [];
    this.wires = [];
    this.signals.clear();
    this.running = false;
    this.onChange?.();
  }

  addNode(type, x, y, label = null) {
    const def = getCircuitPartDef(type);
    if (!def) return null;

    let finalLabel = label;
    if (!finalLabel) {
      if (type === 'INPUT') {
        const count = this.nodes.filter((n) => n.type === 'INPUT').length;
        finalLabel = String.fromCharCode(65 + (count % 26));
      } else if (type === 'OUTPUT') {
        const count = this.nodes.filter((n) => n.type === 'OUTPUT').length;
        finalLabel = count === 0 ? 'OUT' : `OUT${count + 1}`;
      } else {
        finalLabel = def.short;
      }
    }

    const node = {
      id: genCircuitId(type.toLowerCase()),
      type,
      x,
      y,
      label: finalLabel,
      state: def.defaultState(),
    };
    this.nodes.push(node);
    this.evaluate(false);
    this.onChange?.();
    return node;
  }

  removeNode(nodeId) {
    const idx = this.nodes.findIndex((n) => n.id === nodeId);
    if (idx === -1) return false;
    this.nodes.splice(idx, 1);
    this.wires = this.wires.filter((w) => w.fromNode !== nodeId && w.toNode !== nodeId);
    this.signals.delete(nodeId);
    this.evaluate(false);
    this.onChange?.();
    return true;
  }

  addWire(fromNode, fromPin, toNode, toPin) {
    if (fromNode === toNode) return null;
    // Remove any existing wire driving the same input pin (single driver per input)
    this.wires = this.wires.filter((w) => !(w.toNode === toNode && w.toPin === toPin));
    const wire = {
      id: genCircuitId('w'),
      fromNode,
      fromPin,
      toNode,
      toPin,
    };
    this.wires.push(wire);
    this.evaluate(false);
    this.onChange?.();
    return wire;
  }

  removeWire(wireId) {
    const prevLen = this.wires.length;
    this.wires = this.wires.filter((w) => w.id !== wireId);
    if (this.wires.length !== prevLen) {
      this.evaluate(false);
      this.onChange?.();
      return true;
    }
    return false;
  }

  toggleInput(nodeId) {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node || (node.type !== 'INPUT' && node.type !== 'CLOCK')) return;
    node.state.value = node.state.value ? 0 : 1;
    this.evaluate(true);
    this.onChange?.();
  }

  toggleRamCell(nodeId, index) {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== 'RAM' || !Array.isArray(node.state.mem)) return;
    node.state.mem[index] = node.state.mem[index] ? 0 : 1;
    this.evaluate(true);
    this.onChange?.();
  }

  stepClock() {
    this.clockPhase = this.clockPhase ? 0 : 1;
    this.tickCount += 1;
    for (const n of this.nodes) {
      if (n.type === 'CLOCK') {
        n.state.value = this.clockPhase;
      }
    }
    this.evaluate(true);
    this.onChange?.();
  }

  update(dt, speed = 1) {
    if (!this.running) return;
    this.clockAccum += dt * Math.min(speed, 8);
    if (this.clockAccum >= this.clockPeriod) {
      this.clockAccum = 0;
      this.stepClock();
    }
  }

  getWireValue(wire) {
    const sig = this.signals.get(wire.fromNode);
    return sig?.out?.[wire.fromPin] ? 1 : 0;
  }

  getNodeSignal(nodeId) {
    return this.signals.get(nodeId) || { in: {}, out: {} };
  }

  /**
   * Multi-pass relaxation evaluation so combinational chains & memory elements settle cleanly.
   */
  evaluate(triggerAudio = false) {
    const prevOutputs = new Map();
    for (const n of this.nodes) {
      if (n.type === 'OUTPUT') {
        prevOutputs.set(n.id, n.state.value ? 1 : 0);
      }
      if (!this.signals.has(n.id)) {
        this.signals.set(n.id, { in: {}, out: {} });
      }
    }

    // Build fast lookup: toNode:toPin -> wire
    const inWireMap = new Map();
    for (const w of this.wires) {
      inWireMap.set(`${w.toNode}:${w.toPin}`, w);
    }

    // Seed initial outputs for I/O and stateful elements
    for (const n of this.nodes) {
      const sig = this.signals.get(n.id);
      if (n.type === 'INPUT' || n.type === 'CLOCK') {
        sig.out.Q = n.state.value ? 1 : 0;
      } else if (n.type === 'SR_LATCH') {
        const q = n.state.q ? 1 : 0;
        sig.out.Q = q;
        sig.out.QN = q ? 0 : 1;
      } else if (n.type === 'RAM') {
        const addr = n.state.addr || 0;
        sig.out.DOUT = n.state.mem?.[addr] ? 1 : 0;
      }
    }

    // Relax up to 16 passes until fixed point
    for (let iter = 0; iter < 16; iter++) {
      let changed = false;

      for (const n of this.nodes) {
        const def = getCircuitPartDef(n.type);
        if (!def) continue;
        const sig = this.signals.get(n.id);

        // Read all input pins from driving wires
        for (const pin of def.inputs) {
          const w = inWireMap.get(`${n.id}:${pin.id}`);
          const val = w ? (this.signals.get(w.fromNode)?.out?.[w.fromPin] ? 1 : 0) : 0;
          sig.in[pin.id] = val;
        }

        const prevOut = { ...sig.out };
        const I = sig.in;

        switch (n.type) {
          case 'INPUT':
          case 'CLOCK':
            sig.out.Q = n.state.value ? 1 : 0;
            break;
          case 'OUTPUT':
            n.state.value = I.D ? 1 : 0;
            break;
          case 'NOT':
            sig.out.Q = I.A ? 0 : 1;
            break;
          case 'AND':
            sig.out.Q = I.A && I.B ? 1 : 0;
            break;
          case 'OR':
            sig.out.Q = I.A || I.B ? 1 : 0;
            break;
          case 'NAND':
            sig.out.Q = I.A && I.B ? 0 : 1;
            break;
          case 'XOR':
            sig.out.Q = (I.A ^ I.B) ? 1 : 0;
            break;
          case 'MUX':
            sig.out.Y = I.S ? (I.D1 ? 1 : 0) : (I.D0 ? 1 : 0);
            break;
          case 'DEMUX':
            sig.out.Y0 = !I.S && I.D ? 1 : 0;
            sig.out.Y1 = I.S && I.D ? 1 : 0;
            break;
          case 'SR_LATCH': {
            if (I.S && !I.R) n.state.q = 1;
            else if (I.R && !I.S) n.state.q = 0;
            const q = n.state.q ? 1 : 0;
            sig.out.Q = q;
            sig.out.QN = q ? 0 : 1;
            break;
          }
          case 'RAM': {
            const addr = ((I.A1 ? 2 : 0) | (I.A0 ? 1 : 0)) & 3;
            n.state.addr = addr;
            if (!Array.isArray(n.state.mem)) n.state.mem = [0, 0, 0, 0];
            if (I.WE) {
              n.state.mem[addr] = I.DIN ? 1 : 0;
            }
            sig.out.DOUT = n.state.mem[addr] ? 1 : 0;
            break;
          }
        }

        for (const pin of def.outputs) {
          if (sig.out[pin.id] !== prevOut[pin.id]) {
            changed = true;
          }
        }
      }

      if (!changed) break;
    }

    if (triggerAudio) {
      for (const n of this.nodes) {
        if (n.type === 'OUTPUT' && n.state.value && !prevOutputs.get(n.id)) {
          this.onOutputRising?.(n);
        }
      }
    }
  }
}
