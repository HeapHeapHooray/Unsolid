import { dominoLine, dominoBezier, dominoPath, makePart } from '../campaign/pathHelpers.js';

const PI = Math.PI;
const SPACING = 0.48;
const FILLET_R = 1.42;          // Smooth 90° turn radius (~19°/domino)
const TRACK_PITCH_BRIDGE = 6.2; // Vertical track pitch when adjacent row has a 3D bridge
const TRACK_PITCH_CLEAN = 3.8;  // Compact track pitch when rows have zero crossings
const MIN_LANE_SEP = 1.92;      // Minimum X separation between concurrent vertical segments / bridge & corner
const BRIDGE_HALF_SPAN = 2.90;  // Bridge center to entry/exit domino center (2.40 + 0.50)
const SCURVE_HALF_Z = 1.65;     // Half vertical span for short (< 3.9) S-curve jogs

// Conservative wave propagation speed (units/sec) for guaranteed race-free PWR / READ delays
const WAVE_SPEED = 4.6;

/**
 * Compiles a 2D digital logic schematic (CircuitEngine) into a complete, playable
 * 3D Rapier3D domino contraption (array of Unsolid part blueprints).
 *
 * Pipeline:
 *   1. Macro-expand high-level 2D blocks (XOR, NAND, MUX, DEMUX, SR_LATCH, 4x1 RAM)
 *      into physical domino primitives (pusher, clock_pusher, and_gate, or_merge, not_gate, rocker, bell).
 *   2. Insert binary splitter fan-out trees so every net is strictly 1-to-1.
 *   3. Topological layering (with cycle guard) + intermediate-layer pass-through vias.
 *   4. Pin-aware barycenter ordering & dynamic non-overlapping X placement.
 *   5. VCG-resolved, Left-Edge interval-packed VLSI channel routing with automatic 3D Overpass Bridges.
 *   6. Worst-case arrival timing for synchronized NOT power pushers & Memory READ strobes.
 */
export function compileCircuitToDominoes(circuitEngine) {
  const srcNodes = circuitEngine.nodes || [];
  const srcWires = circuitEngine.wires || [];

  if (srcNodes.length === 0) {
    return { parts: [], stats: { gates: 0, bridges: 0, dominoes: 0, totalParts: 0, width: 0, depth: 0, droppedCycles: 0 } };
  }

  // =========================================================================
  // STAGE 1: Macro Expansion into Physical Domino Primitives
  // =========================================================================
  let uid = 0;
  const prims = [];
  const primMap = new Map();

  function addPrim(kind, label = '', props = {}, hintY = 0) {
    uid += 1;
    const node = {
      id: `p_${uid}`,
      kind, // 'pusher' | 'clock_pusher' | 'and_gate' | 'or_merge' | 'not_gate' | 'rocker' | 'bell' | 'splitter' | 'via'
      label,
      props: { ...props },
      hintY,
      inputs: {}, // pinName -> { srcId, srcPin }
      layer: 0,
      x: 0,
      z: 0,
    };
    prims.push(node);
    primMap.set(node.id, node);
    return node;
  }

  const wireDriver = new Map();
  for (const w of srcWires) {
    wireDriver.set(`${w.toNode}:${w.toPin}`, { fromNode: w.fromNode, fromPin: w.fromPin });
  }

  const outRef = new Map();
  const pendingBindings = [];

  function bind2dInput(targetPrim, targetPin, node2dId, pin2dId) {
    const drv = wireDriver.get(`${node2dId}:${pin2dId}`);
    if (!drv) return false;
    pendingBindings.push({ targetPrim, targetPin, src2dNode: drv.fromNode, src2dPin: drv.fromPin });
    return true;
  }

  function linkPrim(targetPrim, targetPin, srcPrim, srcPin = 'OUT') {
    if (!srcPrim) return;
    targetPrim.inputs[targetPin] = { srcId: srcPrim.id, srcPin };
  }

  let bellToneIdx = 0;
  const sorted2d = [...srcNodes].sort((a, b) => a.y - b.y || a.x - b.x);

  for (const n of sorted2d) {
    const hy = n.y;
    switch (n.type) {
      case 'INPUT': {
        const p = addPrim('pusher', n.label || 'IN', {
          label: n.label || 'IN',
          active: Boolean(n.state?.value),
          delay: 0.25,
          repeatInterval: 0,
        }, hy);
        outRef.set(`${n.id}:Q`, { srcId: p.id, srcPin: 'OUT' });
        break;
      }

      case 'CLOCK': {
        const p = addPrim('clock_pusher', n.label || 'CLK', {
          label: n.label || 'CLK',
          active: true,
          delay: 0.25,
          repeatInterval: 7.5,
        }, hy);
        outRef.set(`${n.id}:Q`, { srcId: p.id, srcPin: 'OUT' });
        break;
      }

      case 'OUTPUT': {
        const p = addPrim('bell', n.label || 'OUT', {
          label: n.label || 'OUT',
          toneIndex: bellToneIdx++,
        }, hy);
        bind2dInput(p, 'IN', n.id, 'D');
        break;
      }

      case 'NOT': {
        const p = addPrim('not_gate', 'NOT', {}, hy);
        bind2dInput(p, 'STOP', n.id, 'A');
        outRef.set(`${n.id}:Q`, { srcId: p.id, srcPin: 'OUT' });
        break;
      }

      case 'AND': {
        const p = addPrim('and_gate', 'AND', {}, hy);
        bind2dInput(p, 'A', n.id, 'A');
        bind2dInput(p, 'B', n.id, 'B');
        outRef.set(`${n.id}:Q`, { srcId: p.id, srcPin: 'OUT' });
        break;
      }

      case 'OR': {
        const p = addPrim('or_merge', 'OR', {}, hy);
        bind2dInput(p, 'A', n.id, 'A');
        bind2dInput(p, 'B', n.id, 'B');
        outRef.set(`${n.id}:Q`, { srcId: p.id, srcPin: 'OUT' });
        break;
      }

      case 'NAND': {
        const pAnd = addPrim('and_gate', 'AND', {}, hy);
        const pNot = addPrim('not_gate', 'NOT', {}, hy);
        bind2dInput(pAnd, 'A', n.id, 'A');
        bind2dInput(pAnd, 'B', n.id, 'B');
        linkPrim(pNot, 'STOP', pAnd, 'OUT');
        outRef.set(`${n.id}:Q`, { srcId: pNot.id, srcPin: 'OUT' });
        break;
      }

      case 'XOR': {
        // Race-free canonical SOP: OR( AND(A, NOT(B)), AND(NOT(A), B) )
        const notA = addPrim('not_gate', '¬A', {}, hy - 20);
        const notB = addPrim('not_gate', '¬B', {}, hy + 20);
        const and1 = addPrim('and_gate', 'A∧¬B', {}, hy - 15);
        const and2 = addPrim('and_gate', '¬A∧B', {}, hy + 15);
        const orOut = addPrim('or_merge', 'XOR', {}, hy);

        bind2dInput(notA, 'STOP', n.id, 'A');
        bind2dInput(notB, 'STOP', n.id, 'B');
        bind2dInput(and1, 'A', n.id, 'A');
        linkPrim(and1, 'B', notB, 'OUT');
        linkPrim(and2, 'A', notA, 'OUT');
        bind2dInput(and2, 'B', n.id, 'B');
        linkPrim(orOut, 'A', and1, 'OUT');
        linkPrim(orOut, 'B', and2, 'OUT');

        outRef.set(`${n.id}:Q`, { srcId: orOut.id, srcPin: 'OUT' });
        break;
      }

      case 'MUX': {
        // 2:1 Multiplexer: Y = OR( AND(D0, NOT(S)), AND(D1, S) )
        const notS = addPrim('not_gate', '¬S', {}, hy - 10);
        const and0 = addPrim('and_gate', 'D0∧¬S', {}, hy - 20);
        const and1 = addPrim('and_gate', 'D1∧S', {}, hy + 20);
        const orY = addPrim('or_merge', 'MUX', {}, hy);

        bind2dInput(notS, 'STOP', n.id, 'S');
        bind2dInput(and0, 'A', n.id, 'D0');
        linkPrim(and0, 'B', notS, 'OUT');
        bind2dInput(and1, 'A', n.id, 'D1');
        bind2dInput(and1, 'B', n.id, 'S');
        linkPrim(orY, 'A', and0, 'OUT');
        linkPrim(orY, 'B', and1, 'OUT');

        outRef.set(`${n.id}:Y`, { srcId: orY.id, srcPin: 'OUT' });
        break;
      }

      case 'DEMUX': {
        // 1:2 Demultiplexer: Y0 = AND(D, NOT(S)), Y1 = AND(D, S)
        const notS = addPrim('not_gate', '¬S', {}, hy);
        const and0 = addPrim('and_gate', 'Y0', {}, hy - 25);
        const and1 = addPrim('and_gate', 'Y1', {}, hy + 25);

        bind2dInput(notS, 'STOP', n.id, 'S');
        bind2dInput(and0, 'A', n.id, 'D');
        linkPrim(and0, 'B', notS, 'OUT');
        bind2dInput(and1, 'A', n.id, 'D');
        bind2dInput(and1, 'B', n.id, 'S');

        outRef.set(`${n.id}:Y0`, { srcId: and0.id, srcPin: 'OUT' });
        outRef.set(`${n.id}:Y1`, { srcId: and1.id, srcPin: 'OUT' });
        break;
      }

      case 'SR_LATCH': {
        const rock = addPrim('rocker', 'LATCH', {
          initialState: n.state?.q ? 1 : 0,
          autoReadPusher: true,
        }, hy);
        bind2dInput(rock, 'SET', n.id, 'S');
        bind2dInput(rock, 'RESET', n.id, 'R');

        outRef.set(`${n.id}:Q`, { srcId: rock.id, srcPin: 'OUT1' });
        outRef.set(`${n.id}:QN`, { srcId: rock.id, srcPin: 'OUT0' });
        break;
      }

      case 'RAM': {
        // 4x1-Bit Addressable Domino RAM:
        // 2-to-4 decoder -> optional Write Enable gating -> 4 Memory Rockers (with local synchronized RD strobes) -> 4-way OR tree
        const mem = Array.isArray(n.state?.mem) ? n.state.mem : [0, 0, 0, 0];
        const hasWE = wireDriver.has(`${n.id}:WE`);

        const notA0 = addPrim('not_gate', '¬A0', {}, hy - 60);
        const notA1 = addPrim('not_gate', '¬A1', {}, hy - 20);
        bind2dInput(notA0, 'STOP', n.id, 'A0');
        bind2dInput(notA1, 'STOP', n.id, 'A1');

        const sel = [];
        for (let i = 0; i < 4; i++) {
          const cy = hy + (i - 1.5) * 90;
          const g = addPrim('and_gate', `SEL${i}`, {}, cy);
          if (i & 1) bind2dInput(g, 'A', n.id, 'A0');
          else linkPrim(g, 'A', notA0, 'OUT');
          if (i & 2) bind2dInput(g, 'B', n.id, 'A1');
          else linkPrim(g, 'B', notA1, 'OUT');
          sel.push(g);
        }

        let weSet = null;
        let weRst = null;

        if (hasWE) {
          const notDin = addPrim('not_gate', '¬DIN', {}, hy + 220);
          bind2dInput(notDin, 'STOP', n.id, 'DIN');

          weSet = addPrim('and_gate', 'W_SET', {}, hy + 180);
          bind2dInput(weSet, 'A', n.id, 'WE');
          bind2dInput(weSet, 'B', n.id, 'DIN');

          weRst = addPrim('and_gate', 'W_RST', {}, hy + 260);
          bind2dInput(weRst, 'A', n.id, 'WE');
          linkPrim(weRst, 'B', notDin, 'OUT');
        }

        const rockers = [];
        for (let i = 0; i < 4; i++) {
          const cy = hy + (i - 1.5) * 90;
          const r = addPrim('rocker', `M${i}`, {
            initialState: mem[i] ? 1 : 0,
            autoReadPusher: false,
            ramGroup: n.id,
          }, cy);

          if (hasWE) {
            const rstGate = addPrim('and_gate', `R${i}`, {}, cy - 24);
            linkPrim(rstGate, 'A', sel[i], 'OUT');
            linkPrim(rstGate, 'B', weRst, 'OUT');
            linkPrim(r, 'RESET', rstGate, 'OUT');

            // Local synchronized READ strobe pusher directly on RD_i's B pin (eliminates board-wide strobe routing!)
            const rdGate = addPrim('and_gate', `RD${i}`, {
              localBPusher: true,
              ramGroup: n.id,
              localBLabel: 'RD',
            }, cy);
            linkPrim(rdGate, 'A', sel[i], 'OUT');
            linkPrim(r, 'READ', rdGate, 'OUT');

            const setGate = addPrim('and_gate', `S${i}`, {}, cy + 24);
            linkPrim(setGate, 'A', sel[i], 'OUT');
            linkPrim(setGate, 'B', weSet, 'OUT');
            linkPrim(r, 'SET', setGate, 'OUT');
          } else {
            linkPrim(r, 'READ', sel[i], 'OUT');
          }
          rockers.push(r);
        }

        const or01 = addPrim('or_merge', 'OR01', {}, hy - 90);
        linkPrim(or01, 'A', rockers[0], 'OUT1');
        linkPrim(or01, 'B', rockers[1], 'OUT1');

        const or23 = addPrim('or_merge', 'OR23', {}, hy + 90);
        linkPrim(or23, 'A', rockers[2], 'OUT1');
        linkPrim(or23, 'B', rockers[3], 'OUT1');

        const orOut = addPrim('or_merge', 'DOUT', {}, hy);
        linkPrim(orOut, 'A', or01, 'OUT');
        linkPrim(orOut, 'B', or23, 'OUT');

        outRef.set(`${n.id}:DOUT`, { srcId: orOut.id, srcPin: 'OUT' });
        break;
      }
    }
  }

  for (const b of pendingBindings) {
    const resolved = outRef.get(`${b.src2dNode}:${b.src2dPin}`);
    if (resolved) {
      b.targetPrim.inputs[b.targetPin] = { srcId: resolved.srcId, srcPin: resolved.srcPin };
    }
  }

  // =========================================================================
  // STAGE 2: Break Feedback Cycles (DAG Guard) & Insert Fan-Out Splitters
  // =========================================================================
  let droppedCycles = 0;
  {
    const state = new Map();
    function dfs(nodeId) {
      state.set(nodeId, 1);
      const node = primMap.get(nodeId);
      if (node) {
        for (const [pin, ref] of Object.entries(node.inputs)) {
          const st = state.get(ref.srcId) || 0;
          if (st === 1) {
            delete node.inputs[pin];
            droppedCycles += 1;
          } else if (st === 0) {
            dfs(ref.srcId);
          }
        }
      }
      state.set(nodeId, 2);
    }
    for (const p of prims) {
      if (!state.get(p.id)) dfs(p.id);
    }
  }

  const fanoutMap = new Map();
  for (const p of prims) {
    for (const [pin, ref] of Object.entries(p.inputs)) {
      const key = `${ref.srcId}:${ref.srcPin}`;
      if (!fanoutMap.has(key)) fanoutMap.set(key, []);
      fanoutMap.get(key).push({ dstPrim: p, dstPin: pin });
    }
  }

  for (const [key, sinks] of fanoutMap.entries()) {
    if (sinks.length <= 1) continue;
    const [srcId, srcPin] = key.split(':');
    const srcNode = primMap.get(srcId);
    sinks.sort((a, b) => a.dstPrim.hintY - b.dstPrim.hintY);

    function buildSplitTree(driveId, drivePin, targetSinks) {
      if (targetSinks.length === 1) {
        targetSinks[0].dstPrim.inputs[targetSinks[0].dstPin] = { srcId: driveId, srcPin: drivePin };
        return;
      }
      const mid = Math.ceil(targetSinks.length / 2);
      const leftSinks = targetSinks.slice(0, mid);
      const rightSinks = targetSinks.slice(mid);
      const avgY = targetSinks.reduce((acc, s) => acc + s.dstPrim.hintY, 0) / targetSinks.length;
      const sp = addPrim('splitter', 'Y', {}, avgY);
      sp.inputs.IN = { srcId: driveId, srcPin: drivePin };
      buildSplitTree(sp.id, 'OUT0', leftSinks);
      buildSplitTree(sp.id, 'OUT1', rightSinks);
    }

    buildSplitTree(srcNode.id, srcPin, sinks);
  }

  // =========================================================================
  // STAGE 3: Topological Layering + Intermediate Pass-Through Vias
  // =========================================================================
  const layerMemo = new Map();
  function computeLayer(nodeId) {
    if (layerMemo.has(nodeId)) return layerMemo.get(nodeId);
    const node = primMap.get(nodeId);
    if (!node) return 0;
    const inRefs = Object.values(node.inputs);
    if (inRefs.length === 0) {
      layerMemo.set(nodeId, 0);
      return 0;
    }
    let maxParent = 0;
    for (const ref of inRefs) {
      maxParent = Math.max(maxParent, computeLayer(ref.srcId));
    }
    const l = maxParent + 1;
    layerMemo.set(nodeId, l);
    return l;
  }

  let maxLayer = 0;
  for (const p of prims) {
    p.layer = computeLayer(p.id);
    if (p.layer > maxLayer) maxLayer = p.layer;
  }

  if (maxLayer === 0 && prims.some((p) => p.kind === 'bell')) {
    maxLayer = 1;
  }
  for (const p of prims) {
    if (p.kind === 'bell') p.layer = maxLayer;
  }

  // Insert virtual 'via' pass-through nodes on edges spanning > 1 layer
  const originalPrims = [...prims];
  for (const dst of originalPrims) {
    for (const [pin, ref] of Object.entries(dst.inputs)) {
      const src = primMap.get(ref.srcId);
      if (!src) continue;
      const span = dst.layer - src.layer;
      if (span <= 1) continue;

      let prevId = src.id;
      let prevPin = ref.srcPin;
      for (let l = src.layer + 1; l < dst.layer; l++) {
        const t = (l - src.layer) / span;
        const via = addPrim('via', '', {}, src.hintY * (1 - t) + dst.hintY * t);
        via.layer = l;
        via.inputs.IN = { srcId: prevId, srcPin: prevPin };
        prevId = via.id;
        prevPin = 'OUT';
      }
      dst.inputs[pin] = { srcId: prevId, srcPin: prevPin };
    }
  }

  const numLayers = maxLayer + 1;
  const layers = Array.from({ length: numLayers }, () => []);
  for (const p of prims) layers[p.layer].push(p);
  for (const row of layers) row.sort((a, b) => a.hintY - b.hintY);

  const outEdgesByNode = new Map();
  const inEdgesByNode = new Map();
  for (const p of prims) {
    outEdgesByNode.set(p.id, []);
    inEdgesByNode.set(p.id, []);
  }
  for (const dst of prims) {
    for (const [dstPin, ref] of Object.entries(dst.inputs)) {
      const edge = { srcId: ref.srcId, srcPin: ref.srcPin, dstId: dst.id, dstPin };
      outEdgesByNode.get(ref.srcId)?.push(edge);
      inEdgesByNode.get(dst.id)?.push(edge);
    }
  }

  // =========================================================================
  // STAGE 4: Pin-Aware Barycenter Ordering & Non-Overlapping X Placement
  // =========================================================================
  function getNodeWidthPads(kind) {
    switch (kind) {
      case 'rocker':       return { left: 4.1, right: 4.1 };
      case 'not_gate':     return { left: 3.8, right: 1.7 };
      case 'and_gate':
      case 'or_merge':
      case 'splitter':     return { left: 1.7, right: 1.7 };
      case 'via':          return { left: 1.15, right: 1.15 };
      default:             return { left: 1.35, right: 1.35 };
    }
  }

  function assignRowX(row) {
    const gap = 0.85;
    let cursor = 0;
    const rawX = [];
    for (let i = 0; i < row.length; i++) {
      const pads = getNodeWidthPads(row[i].kind);
      if (i === 0) {
        rawX.push(0);
        cursor = pads.right;
      } else {
        const x = cursor + gap + pads.left;
        rawX.push(x);
        cursor = x + pads.right;
      }
    }
    if (row.length === 0) return;
    const minEdge = rawX[0] - getNodeWidthPads(row[0].kind).left;
    const maxEdge = rawX[row.length - 1] + getNodeWidthPads(row[row.length - 1].kind).right;
    const centerShift = (minEdge + maxEdge) / 2;
    for (let i = 0; i < row.length; i++) {
      row[i].x = Number((rawX[i] - centerShift).toFixed(3));
    }
  }

  function getSrcPort(node, pin) {
    const x = node.x;
    const z = node.z;
    switch (node.kind) {
      case 'pusher':
      case 'clock_pusher':
        return { px: x, pz: z + 0.82, laneX: x, fanOut: false };
      case 'and_gate':
        return { px: x, pz: z + 1.12, laneX: x, fanOut: false };
      case 'or_merge':
        return { px: x, pz: z + 1.08, laneX: x, fanOut: false };
      case 'not_gate':
        return { px: x, pz: z + 1.14, laneX: x, fanOut: false };
      case 'via':
        return { px: x, pz: z, laneX: x, fanOut: false };
      case 'splitter': {
        const s = pin === 'OUT0' ? -1 : 1;
        return { px: x + s * 0.46, pz: z + 1.06, laneX: x + s * 1.02, fanOut: true };
      }
      case 'rocker': {
        const s = pin === 'OUT0' ? -1 : 1;
        return { px: x + s * 0.85, pz: z + 1.38, laneX: x + s * 1.08, fanOut: true };
      }
      default:
        return { px: x, pz: z + 1.0, laneX: x, fanOut: false };
    }
  }

  function getDstPort(node, pin) {
    const x = node.x;
    const z = node.z;
    switch (node.kind) {
      case 'bell':
        return { px: x, pz: z - 0.62, laneX: x, mode: 'straight' };
      case 'splitter':
        return { px: x, pz: z - 1.08, laneX: x, mode: 'straight' };
      case 'via':
        return { px: x, pz: z, laneX: x, mode: 'straight' };
      case 'and_gate': {
        const s = pin === 'A' ? -1 : 1;
        return { px: x + s * 0.62, pz: z - 1.12, laneX: x + s * 1.02, mode: 'fanin' };
      }
      case 'or_merge': {
        const s = pin === 'A' ? -1 : 1;
        return { px: x + s * 0.46, pz: z - 1.06, laneX: x + s * 1.02, mode: 'fanin' };
      }
      case 'not_gate':
        return { px: x - 1.36, pz: z, laneX: x - 3.12, mode: 'side' };
      case 'rocker':
        if (pin === 'READ') return { px: x, pz: z - 1.36, laneX: x, mode: 'straight' };
        if (pin === 'RESET') return { px: x - 1.58, pz: z, laneX: x - 3.36, mode: 'side' };
        return { px: x + 1.58, pz: z, laneX: x + 3.36, mode: 'side' };
      default:
        return { px: x, pz: z - 1.0, laneX: x, mode: 'straight' };
    }
  }

  for (const row of layers) assignRowX(row);

  // 4 pin-aware barycenter sweeps align SET/RESET, splitter branches, and A/B pins cleanly!
  for (let pass = 0; pass < 4; pass++) {
    for (let l = 1; l < numLayers; l++) {
      const row = layers[l];
      const bary = new Map();
      for (const node of row) {
        const inc = inEdgesByNode.get(node.id) || [];
        if (inc.length === 0) {
          bary.set(node.id, node.x);
        } else {
          const sum = inc.reduce((acc, e) => acc + getSrcPort(primMap.get(e.srcId), e.srcPin).laneX, 0);
          bary.set(node.id, sum / inc.length);
        }
      }
      row.sort((a, b) => (bary.get(a.id) - bary.get(b.id)) || (a.hintY - b.hintY));
      assignRowX(row);
    }

    for (let l = numLayers - 2; l >= 0; l--) {
      const row = layers[l];
      const bary = new Map();
      for (const node of row) {
        const out = outEdgesByNode.get(node.id) || [];
        if (out.length === 0) {
          bary.set(node.id, node.x);
        } else {
          const sum = out.reduce((acc, e) => acc + getDstPort(primMap.get(e.dstId), e.dstPin).laneX, 0);
          bary.set(node.id, sum / out.length);
        }
      }
      row.sort((a, b) => (bary.get(a.id) - bary.get(b.id)) || (a.hintY - b.hintY));
      assignRowX(row);
    }
  }

  // =========================================================================
  // STAGE 5: VCG-Resolved Left-Edge Packed VLSI Channel Planning & Layer Z
  // =========================================================================
  const channelPlans = [];

  for (let l = 0; l < numLayers - 1; l++) {
    const rawEdges = [];
    for (const dst of layers[l + 1]) {
      for (const [dstPin, ref] of Object.entries(dst.inputs)) {
        const src = primMap.get(ref.srcId);
        if (!src || src.layer !== l) continue;
        const sp = getSrcPort(src, ref.srcPin);
        const dp = getDstPort(dst, dstPin);
        rawEdges.push({
          id: `${src.id}:${ref.srcPin}->${dst.id}:${dstPin}`,
          src,
          srcPin: ref.srcPin,
          dst,
          dstPin,
          sx: sp.laneX,
          dx: dp.laneX,
        });
      }
    }

    const straightEdges = [];
    const bentEdges = [];
    for (const e of rawEdges) {
      if (Math.abs(e.sx - e.dx) < 0.06) straightEdges.push(e);
      else bentEdges.push(e);
    }

    // Build Vertical Constraint Graph (VCG): if |A.sx - B.dx| < MIN_LANE_SEP, A must lie above B
    const vcgAdj = new Map(bentEdges.map((e) => [e.id, new Set()]));
    const vcgRev = new Map(bentEdges.map((e) => [e.id, new Set()]));
    const inDeg = new Map(bentEdges.map((e) => [e.id, 0]));
    for (const a of bentEdges) {
      for (const b of bentEdges) {
        if (a === b) continue;
        if (Math.abs(a.sx - b.dx) < MIN_LANE_SEP && !vcgAdj.get(a.id).has(b.id)) {
          vcgAdj.get(a.id).add(b.id);
          vcgRev.get(b.id).add(a.id);
          inDeg.set(b.id, inDeg.get(b.id) + 1);
        }
      }
    }

    const edgeById = new Map(bentEdges.map((e) => [e.id, e]));
    const queue = bentEdges.filter((e) => inDeg.get(e.id) === 0);
    queue.sort((a, b) => Math.min(a.sx, a.dx) - Math.min(b.sx, b.dx));

    const hops = [];
    const placedIds = new Set();

    while (queue.length > 0) {
      const cur = queue.shift();
      placedIds.add(cur.id);
      hops.push({ kind: 'single', edge: cur, x1: cur.sx, x2: cur.dx, preds: new Set(vcgRev.get(cur.id)) });
      for (const nxtId of vcgAdj.get(cur.id)) {
        const d = inDeg.get(nxtId) - 1;
        inDeg.set(nxtId, d);
        if (d === 0) {
          queue.push(edgeById.get(nxtId));
          queue.sort((a, b) => Math.min(a.sx, a.dx) - Math.min(b.sx, b.dx));
        }
      }
    }

    // Break any VCG cycles cleanly with free-X doglegs
    const remaining = bentEdges.filter((e) => !placedIds.has(e.id));
    if (remaining.length > 0) {
      const usedX = rawEdges.flatMap((e) => [e.sx, e.dx]);
      function pickFreeX(preferX) {
        for (let step = 0; step < 80; step++) {
          const sign = step % 2 === 0 ? 1 : -1;
          const offset = Math.ceil(step / 2) * 1.25;
          const cand = Number((preferX + sign * offset).toFixed(2));
          if (usedX.every((ux) => Math.abs(ux - cand) >= 2.15)) {
            usedX.push(cand);
            return cand;
          }
        }
        const fallback = Math.max(...usedX) + 2.5;
        usedX.push(fallback);
        return fallback;
      }

      const cycleTops = [];
      const cycleBots = [];
      const lastRem = remaining[remaining.length - 1];
      for (let i = 0; i < remaining.length; i++) {
        const e = remaining[i];
        if (i === remaining.length - 1) {
          const validPreds = new Set([...vcgRev.get(e.id)].filter((pid) => placedIds.has(pid)));
          hops.push({ kind: 'single', edge: e, x1: e.sx, x2: e.dx, preds: validPreds });
        } else {
          const freeX = pickFreeX((e.sx + e.dx) / 2);
          e.doglegX = freeX;
          cycleTops.push({ kind: 'dogleg_top', edge: e, x1: e.sx, x2: freeX, preds: new Set() });
          cycleBots.push({
            kind: 'dogleg_bot',
            edge: e,
            x1: freeX,
            x2: e.dx,
            preds: new Set([...placedIds, lastRem.id]),
          });
        }
      }
      hops.unshift(...cycleTops);
      hops.push(...cycleBots);
    }

    // Left-Edge interval packing: share horizontal track rows for horizontally disjoint hops (>= 2.15 X gap)!
    const rows = [];
    const edgeTopRow = new Map();
    const doglegTopIds = new Set(hops.filter((h) => h.kind === 'dogleg_top').map((h) => h.edge.id));

    for (const h of hops) {
      let minRow = 0;
      if (h.kind === 'dogleg_bot') {
        minRow = Math.max(minRow, (edgeTopRow.get(h.edge.id) ?? 0) + 1);
        for (const pid of h.preds) {
          if (edgeTopRow.has(pid)) minRow = Math.max(minRow, edgeTopRow.get(pid) + 1);
        }
      } else if (h.kind === 'single') {
        for (const pid of h.preds) {
          if (edgeTopRow.has(pid)) minRow = Math.max(minRow, edgeTopRow.get(pid) + 1);
        }
        for (const dtId of doglegTopIds) {
          if (edgeTopRow.has(dtId)) minRow = Math.max(minRow, edgeTopRow.get(dtId) + 1);
        }
      }

      const lo = Math.min(h.x1, h.x2) - 2.15;
      const hi = Math.max(h.x1, h.x2) + 2.15;
      let chosen = -1;
      for (let r = minRow; r < rows.length; r++) {
        const fits = rows[r].every((ex) => {
          const elo = Math.min(ex.x1, ex.x2) - 2.15;
          const ehi = Math.max(ex.x1, ex.x2) + 2.15;
          return hi <= elo || lo >= ehi;
        });
        if (fits) {
          chosen = r;
          break;
        }
      }
      if (chosen === -1) {
        chosen = Math.max(minRow, rows.length);
        while (rows.length <= chosen) rows.push([]);
      }
      h.row = chosen;
      rows[chosen].push(h);
      if (h.kind === 'single' || h.kind === 'dogleg_top') {
        edgeTopRow.set(h.edge.id, chosen);
      }
    }

    const numRows = rows.length;
    const trackIdxOf = new Map();
    for (const h of hops) {
      const eid = h.edge.id;
      const prev = trackIdxOf.get(eid) || { top: 0, bot: 0 };
      if (h.kind === 'single') trackIdxOf.set(eid, { top: h.row, bot: h.row });
      else if (h.kind === 'dogleg_top') trackIdxOf.set(eid, { top: h.row, bot: prev.bot });
      else trackIdxOf.set(eid, { top: prev.top, bot: h.row });
    }

    const verticalSpans = [];
    for (const e of straightEdges) {
      verticalSpans.push({ ownerId: e.id, part: 'straight', x: e.sx, idxMin: -1, idxMax: numRows });
    }
    for (const e of bentEdges) {
      const ti = trackIdxOf.get(e.id);
      verticalSpans.push({ ownerId: e.id, part: 'upper', x: e.sx, idxMin: -1, idxMax: ti.top });
      if (e.doglegX !== undefined) {
        verticalSpans.push({ ownerId: e.id, part: 'mid', x: e.doglegX, idxMin: ti.top, idxMax: ti.bot });
      }
      verticalSpans.push({ ownerId: e.id, part: 'lower', x: e.dx, idxMin: ti.bot, idxMax: numRows });
    }

    // Per-row crossing detection for adaptive Z spacing
    const rowHasBridge = new Array(numRows).fill(false);
    const crossingsBySpan = new Map();
    for (const sp of verticalSpans) {
      const hits = [];
      for (let r = 0; r < numRows; r++) {
        if (r <= sp.idxMin || r >= sp.idxMax) continue;
        const crossed = rows[r].some((h) => {
          const lo = Math.min(h.x1, h.x2) + 0.35;
          const hi = Math.max(h.x1, h.x2) - 0.35;
          return sp.x > lo && sp.x < hi;
        });
        if (crossed) {
          hits.push(r);
          rowHasBridge[r] = true;
        }
      }
      crossingsBySpan.set(sp, hits);
    }

    const topPad = layers[l].some((n) => n.kind === 'splitter' || n.kind === 'rocker') ? 2.6 : 1.5;
    const botPad = layers[l + 1].some((n) => n.kind === 'not_gate' || n.kind === 'rocker' || n.props?.localBPusher)
      ? 2.95
      : (layers[l + 1].some((n) => n.kind === 'and_gate' || n.kind === 'or_merge') ? 2.5 : 1.5);

    const rowOffsets = [];
    let channelHeight = 1.2;
    if (numRows > 0) {
      let zCur = rowHasBridge[0] ? 4.0 : 2.2;
      rowOffsets.push(zCur);
      for (let r = 1; r < numRows; r++) {
        const step = (rowHasBridge[r - 1] || rowHasBridge[r]) ? TRACK_PITCH_BRIDGE : TRACK_PITCH_CLEAN;
        zCur += step;
        rowOffsets.push(zCur);
      }
      channelHeight = zCur + (rowHasBridge[numRows - 1] ? 4.0 : 2.2);
    }

    channelPlans.push({
      layer: l,
      straightEdges,
      bentEdges,
      rows,
      trackIdxOf,
      verticalSpans,
      crossingsBySpan,
      rowHasBridge,
      rowOffsets,
      topPad,
      botPad,
      channelHeight,
    });
  }

  // Assign centered Z coordinates to every layer row
  const layerZ = [0];
  for (let l = 0; l < numLayers - 1; l++) {
    const p = channelPlans[l];
    layerZ.push(layerZ[l] + p.topPad + p.channelHeight + p.botPad);
  }
  const zOffset = -layerZ[layerZ.length - 1] / 2;
  for (let l = 0; l < numLayers; l++) {
    layerZ[l] = Number((layerZ[l] + zOffset).toFixed(3));
    for (const p of layers[l]) p.z = layerZ[l];
  }

  // =========================================================================
  // STAGE 6: Worst-Case Arrival Timing (Race-Free PWR & Memory READ Delays)
  // =========================================================================
  const arrivalOut = new Map();

  for (let l = 0; l < numLayers; l++) {
    for (const p of layers[l]) {
      let maxInTime = 0;
      const entries = Object.entries(p.inputs);

      for (const [pin, ref] of entries) {
        const src = primMap.get(ref.srcId);
        if (!src) continue;
        const srcT = arrivalOut.get(src.id) ?? 0.25;
        const sp = getSrcPort(src, ref.srcPin);
        const dp = getDstPort(p, pin);
        const dist = Math.abs(p.z - src.z) + Math.abs(dp.laneX - sp.laneX) + (dp.mode === 'side' ? 2.0 : 0);
        const tArr = srcT + dist / WAVE_SPEED;
        if (tArr > maxInTime) maxInTime = tArr;
      }

      if (p.kind === 'pusher' || p.kind === 'clock_pusher') {
        arrivalOut.set(p.id, p.props?.delay ?? 0.25);
      } else if (p.kind === 'not_gate') {
        const pwrDelay = entries.length > 0 ? Number((maxInTime + 0.95).toFixed(2)) : 0.35;
        p.props.pwrDelay = pwrDelay;
        arrivalOut.set(p.id, pwrDelay + 0.55);
      } else if (p.kind === 'rocker') {
        if (p.props?.autoReadPusher) {
          const readDelay = entries.length > 0 ? Number((maxInTime + 1.05).toFixed(2)) : 0.45;
          p.props.readDelay = readDelay;
          arrivalOut.set(p.id, readDelay + 0.72);
        } else {
          arrivalOut.set(p.id, maxInTime + 0.72);
        }
      } else if (p.kind === 'and_gate') {
        arrivalOut.set(p.id, maxInTime + 0.55);
      } else if (p.kind === 'or_merge' || p.kind === 'splitter') {
        arrivalOut.set(p.id, maxInTime + 0.45);
      } else if (p.kind === 'via') {
        arrivalOut.set(p.id, maxInTime);
      } else {
        arrivalOut.set(p.id, maxInTime + 0.2);
      }
    }
  }

  // Synchronize RAM local RD strobe pushers to fire strictly AFTER SET/RESET writes finish flipping every cell!
  for (const p of prims) {
    if (p.props?.localBPusher && p.props?.ramGroup) {
      let maxWriteArrival = 0.6;
      for (const r of prims) {
        if (r.kind === 'rocker' && r.props?.ramGroup === p.props.ramGroup) {
          for (const pin of ['SET', 'RESET']) {
            const ref = r.inputs[pin];
            if (!ref) continue;
            const src = primMap.get(ref.srcId);
            if (!src) continue;
            const dist = Math.abs(r.z - src.z) + Math.abs(r.x - src.x) + 4.0;
            const tArr = (arrivalOut.get(src.id) ?? 0.25) + dist / WAVE_SPEED;
            if (tArr > maxWriteArrival) maxWriteArrival = tArr;
          }
        }
      }
      // Also ensure RD fires after its own SEL_i input arrives
      const selRef = p.inputs.A;
      if (selRef) {
        const selSrc = primMap.get(selRef.srcId);
        if (selSrc) {
          const dist = Math.abs(p.z - selSrc.z) + Math.abs(p.x - selSrc.x);
          maxWriteArrival = Math.max(maxWriteArrival, (arrivalOut.get(selSrc.id) ?? 0.25) + dist / WAVE_SPEED);
        }
      }
      p.props.localBDelay = Number((maxWriteArrival + 1.05).toFixed(2));
    }
  }

  // =========================================================================
  // STAGE 7: Emit Physical 3D Parts, Domino Paths & Overpass Bridges
  // =========================================================================
  const parts = [];
  let gateCount = 0;
  let bridgeCount = 0;
  let dominoCount = 0;

  function emitDominoes(arr) {
    for (const d of arr) {
      parts.push(d);
      dominoCount += 1;
    }
  }

  for (const p of prims) {
    switch (p.kind) {
      case 'pusher':
      case 'clock_pusher':
        parts.push(makePart(p.kind, p.x, p.z, 0, {
          props: {
            label: p.props.label || p.label || 'IN',
            active: p.props.active !== false,
            delay: p.props.delay ?? 0.25,
            repeatInterval: p.props.repeatInterval ?? 0,
          },
        }));
        break;

      case 'bell':
        parts.push(makePart('bell', p.x, p.z, 0, {
          props: {
            label: p.props.label || p.label || 'OUT',
            toneIndex: p.props.toneIndex ?? 0,
          },
        }));
        break;

      case 'and_gate':
        parts.push(makePart('and_gate', p.x, p.z, 0));
        if (p.props?.localBPusher) {
          const bx = Number((p.x + 0.62).toFixed(3));
          parts.push(makePart('pusher', bx, Number((p.z - 1.96).toFixed(3)), 0, {
            props: {
              label: p.props.localBLabel || 'RD',
              active: true,
              delay: p.props.localBDelay ?? 1.5,
              repeatInterval: 0,
            },
          }));
          emitDominoes([makePart('domino', bx, Number((p.z - 1.12).toFixed(3)), 0)]);
        }
        gateCount += 1;
        break;

      case 'or_merge':
        parts.push(makePart('splitter', p.x, p.z, PI));
        gateCount += 1;
        break;

      case 'splitter':
        parts.push(makePart('splitter', p.x, p.z, 0));
        gateCount += 1;
        break;

      case 'not_gate':
        parts.push(makePart('blocker', p.x, p.z, 0));
        parts.push(makePart('pusher', p.x, Number((p.z - 1.98).toFixed(3)), 0, {
          props: {
            label: 'PWR',
            active: true,
            delay: p.props.pwrDelay ?? 0.85,
            repeatInterval: 0,
          },
        }));
        emitDominoes([makePart('domino', p.x, Number((p.z - 1.14).toFixed(3)), 0)]);
        gateCount += 1;
        break;

      case 'rocker':
        parts.push(makePart('rocker', p.x, p.z, 0, {
          props: { initialState: p.props.initialState ? 1 : 0 },
        }));
        if (p.props?.autoReadPusher) {
          parts.push(makePart('pusher', p.x, Number((p.z - 2.20).toFixed(3)), 0, {
            props: {
              label: 'RD',
              active: true,
              delay: p.props.readDelay ?? 1.1,
              repeatInterval: 0,
            },
          }));
          emitDominoes([makePart('domino', p.x, Number((p.z - 1.36).toFixed(3)), 0)]);
        }
        gateCount += 1;
        break;

      case 'via':
        break;
    }
  }

  function emitVerticalWithBridges(x, zA, zB, bridgeZs, includeStart = true) {
    const sortedB = [...bridgeZs].sort((a, b) => a - b);
    let curZ = zA;
    let incStart = includeStart;
    for (const bz of sortedB) {
      const segEnd = bz - BRIDGE_HALF_SPAN;
      if (segEnd - curZ >= 0.08) {
        emitDominoes(dominoLine(x, curZ, x, segEnd, { spacing: SPACING, includeStart: incStart }));
      } else if (Math.abs(segEnd - curZ) < 0.08 && incStart) {
        emitDominoes([makePart('domino', x, Number(segEnd.toFixed(3)), 0)]);
      }
      parts.push(makePart('bridge', x, Number(bz.toFixed(3)), 0));
      bridgeCount += 1;
      curZ = bz + BRIDGE_HALF_SPAN;
      incStart = true;
    }
    if (zB - curZ >= 0.08) {
      emitDominoes(dominoLine(x, curZ, x, zB, { spacing: SPACING, includeStart: incStart }));
    } else if (Math.abs(zB - curZ) < 0.08 && incStart) {
      emitDominoes([makePart('domino', x, Number(zB.toFixed(3)), 0)]);
    }
  }

  for (const plan of channelPlans) {
    const chTop = Number((layerZ[plan.layer] + plan.topPad).toFixed(3));
    const chBot = Number((layerZ[plan.layer + 1] - plan.botPad).toFixed(3));
    const trackZ = plan.rowOffsets.map((off) => Number((chTop + off).toFixed(3)));

    function getBridgeZs(ownerId, part) {
      const sp = plan.verticalSpans.find((s) => s.ownerId === ownerId && s.part === part);
      if (!sp) return [];
      const idxs = plan.crossingsBySpan.get(sp) || [];
      return idxs.map((idx) => trackZ[idx]).sort((a, b) => a - b);
    }

    function emitTopTransition(e) {
      const sp = getSrcPort(e.src, e.srcPin);
      const incStart = e.src.kind !== 'via';
      if (sp.fanOut) {
        const midZ = (sp.pz + chTop) / 2;
        emitDominoes(
          dominoBezier([sp.px, sp.pz], [sp.px, midZ], [sp.laneX, midZ], [sp.laneX, chTop], {
            spacing: SPACING,
            includeStart: incStart,
          })
        );
      } else {
        emitDominoes(dominoLine(sp.px, sp.pz, sp.laneX, chTop, { spacing: SPACING, includeStart: incStart }));
      }
    }

    function emitBotTransition(e) {
      const dp = getDstPort(e.dst, e.dstPin);
      if (dp.mode === 'fanin') {
        const midZ = (chBot + dp.pz) / 2;
        emitDominoes(
          dominoBezier([dp.laneX, chBot], [dp.laneX, midZ], [dp.px, midZ], [dp.px, dp.pz], {
            spacing: SPACING,
            includeStart: false,
          })
        );
      } else if (dp.mode === 'side') {
        emitDominoes(
          dominoPath([[dp.laneX, chBot], [dp.laneX, dp.pz], [dp.px, dp.pz]], {
            spacing: SPACING,
            filletRadius: 1.45,
            includeStart: false,
          })
        );
      } else {
        emitDominoes(dominoLine(dp.laneX, chBot, dp.px, dp.pz, { spacing: SPACING, includeStart: false }));
      }
    }

    function emitHop(x1, x2, zStart, zEnd, zTrack, upperBridges, lowerBridges, incStart) {
      if (Math.abs(x2 - x1) < 3.9) {
        const sTop = Number((zTrack - SCURVE_HALF_Z).toFixed(3));
        const sBot = Number((zTrack + SCURVE_HALF_Z).toFixed(3));
        emitVerticalWithBridges(x1, zStart, sTop, upperBridges, incStart);
        emitDominoes(
          dominoBezier([x1, sTop], [x1, zTrack], [x2, zTrack], [x2, sBot], {
            spacing: SPACING,
            includeStart: false,
          })
        );
        emitVerticalWithBridges(x2, sBot, zEnd, lowerBridges, false);
        return;
      }

      let midStart = zStart;
      let midIncStart = incStart;
      if (upperBridges.length > 0) {
        let curZ = zStart;
        let ic = incStart;
        for (const bz of upperBridges) {
          const segEnd = bz - BRIDGE_HALF_SPAN;
          if (segEnd - curZ >= 0.08) {
            emitDominoes(dominoLine(x1, curZ, x1, segEnd, { spacing: SPACING, includeStart: ic }));
          }
          parts.push(makePart('bridge', x1, Number(bz.toFixed(3)), 0));
          bridgeCount += 1;
          curZ = bz + BRIDGE_HALF_SPAN;
          ic = true;
        }
        midStart = curZ;
        midIncStart = true;
      }

      const midEnd = lowerBridges.length > 0 ? lowerBridges[0] - BRIDGE_HALF_SPAN : zEnd;
      emitDominoes(
        dominoPath([[x1, midStart], [x1, zTrack], [x2, zTrack], [x2, midEnd]], {
          spacing: SPACING,
          filletRadius: FILLET_R,
          includeStart: midIncStart,
        })
      );

      if (lowerBridges.length > 0) {
        for (let i = 0; i < lowerBridges.length; i++) {
          const bz = lowerBridges[i];
          parts.push(makePart('bridge', x2, Number(bz.toFixed(3)), 0));
          bridgeCount += 1;
          const nextEnd = i + 1 < lowerBridges.length ? lowerBridges[i + 1] - BRIDGE_HALF_SPAN : zEnd;
          const curZ = bz + BRIDGE_HALF_SPAN;
          if (nextEnd - curZ >= 0.08) {
            emitDominoes(dominoLine(x2, curZ, x2, nextEnd, { spacing: SPACING, includeStart: true }));
          }
        }
      }
    }

    for (const e of plan.straightEdges) {
      emitTopTransition(e);
      emitVerticalWithBridges(e.sx, chTop, chBot, getBridgeZs(e.id, 'straight'), false);
      emitBotTransition(e);
    }

    for (const e of plan.bentEdges) {
      emitTopTransition(e);
      const ti = plan.trackIdxOf.get(e.id);
      if (e.doglegX === undefined) {
        emitHop(e.sx, e.dx, chTop, chBot, trackZ[ti.top], getBridgeZs(e.id, 'upper'), getBridgeZs(e.id, 'lower'), false);
      } else {
        const z1 = trackZ[ti.top];
        const z2 = trackZ[ti.bot];
        const nextRowBridge = plan.rowHasBridge[ti.top] || (ti.top + 1 < plan.rowHasBridge.length && plan.rowHasBridge[ti.top + 1]);
        // z1 + 2.80 leaves >= 0.50 exact straight lead into any next-row bridge entry (z1 + 6.2 - 2.90 = z1 + 3.30)!
        const splitZ = Number((z1 + (nextRowBridge ? 2.80 : TRACK_PITCH_CLEAN / 2)).toFixed(3));
        const midBridges = getBridgeZs(e.id, 'mid');
        const midUpper = midBridges.filter((bz) => bz < splitZ);
        const midLower = midBridges.filter((bz) => bz >= splitZ);

        emitHop(e.sx, e.doglegX, chTop, splitZ, z1, getBridgeZs(e.id, 'upper'), midUpper, false);
        emitHop(e.doglegX, e.dx, splitZ, chBot, z2, midLower, getBridgeZs(e.id, 'lower'), false);
      }
      emitBotTransition(e);
    }
  }

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const pt of parts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  const width = parts.length ? Math.ceil(maxX - minX + 6) : 0;
  const depth = parts.length ? Math.ceil(maxZ - minZ + 6) : 0;

  return {
    parts,
    stats: {
      gates: gateCount,
      bridges: bridgeCount,
      dominoes: dominoCount,
      totalParts: parts.length,
      width,
      depth,
      droppedCycles,
    },
  };
}
