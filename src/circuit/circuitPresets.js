/**
 * Curated 2D Logic Circuit presets — ready to test live in 2D and convert directly to 3D Dominoes!
 */
export const CIRCUIT_PRESETS = [
  {
    id: 'preset-half-adder',
    name: '1-Bit Half Adder (XOR + AND)',
    description: 'Classic binary adder: toggles A and B compute SUM (A ⊕ B) and CARRY (A ∧ B).',
    nodes: [
      { id: 'inA', type: 'INPUT', x: 140, y: 180, label: 'A', state: { value: 1 } },
      { id: 'inB', type: 'INPUT', x: 140, y: 320, label: 'B', state: { value: 0 } },
      { id: 'gXor', type: 'XOR', x: 380, y: 180, label: 'XOR' },
      { id: 'gAnd', type: 'AND', x: 380, y: 320, label: 'AND' },
      { id: 'outSum', type: 'OUTPUT', x: 600, y: 180, label: 'SUM' },
      { id: 'outCar', type: 'OUTPUT', x: 600, y: 320, label: 'CARRY' },
    ],
    wires: [
      { fromNode: 'inA', fromPin: 'Q', toNode: 'gXor', toPin: 'A' },
      { fromNode: 'inB', fromPin: 'Q', toNode: 'gXor', toPin: 'B' },
      { fromNode: 'inA', fromPin: 'Q', toNode: 'gAnd', toPin: 'A' },
      { fromNode: 'inB', fromPin: 'Q', toNode: 'gAnd', toPin: 'B' },
      { fromNode: 'gXor', fromPin: 'Q', toNode: 'outSum', toPin: 'D' },
      { fromNode: 'gAnd', fromPin: 'Q', toNode: 'outCar', toPin: 'D' },
    ],
  },
  {
    id: 'preset-mux',
    name: '2:1 Multiplexer (Data Selector)',
    description: 'Select switch S routes either input D0 or D1 to output Y.',
    nodes: [
      { id: 'd0', type: 'INPUT', x: 140, y: 150, label: 'D0', state: { value: 1 } },
      { id: 'd1', type: 'INPUT', x: 140, y: 250, label: 'D1', state: { value: 0 } },
      { id: 'sel', type: 'INPUT', x: 140, y: 350, label: 'S', state: { value: 0 } },
      { id: 'mux1', type: 'MUX', x: 390, y: 250, label: 'MUX' },
      { id: 'outY', type: 'OUTPUT', x: 610, y: 250, label: 'Y' },
    ],
    wires: [
      { fromNode: 'd0', fromPin: 'Q', toNode: 'mux1', toPin: 'D0' },
      { fromNode: 'd1', fromPin: 'Q', toNode: 'mux1', toPin: 'D1' },
      { fromNode: 'sel', fromPin: 'Q', toNode: 'mux1', toPin: 'S' },
      { fromNode: 'mux1', fromPin: 'Y', toNode: 'outY', toPin: 'D' },
    ],
  },
  {
    id: 'preset-demux',
    name: '1:2 Demultiplexer (Signal Router)',
    description: 'Routes data signal D to either Y0 (S=0) or Y1 (S=1).',
    nodes: [
      { id: 'inD', type: 'INPUT', x: 140, y: 190, label: 'D', state: { value: 1 } },
      { id: 'inS', type: 'INPUT', x: 140, y: 310, label: 'S', state: { value: 1 } },
      { id: 'dmux', type: 'DEMUX', x: 390, y: 250, label: 'DEMUX' },
      { id: 'out0', type: 'OUTPUT', x: 610, y: 190, label: 'Y0' },
      { id: 'out1', type: 'OUTPUT', x: 610, y: 310, label: 'Y1' },
    ],
    wires: [
      { fromNode: 'inD', fromPin: 'Q', toNode: 'dmux', toPin: 'D' },
      { fromNode: 'inS', fromPin: 'Q', toNode: 'dmux', toPin: 'S' },
      { fromNode: 'dmux', fromPin: 'Y0', toNode: 'out0', toPin: 'D' },
      { fromNode: 'dmux', fromPin: 'Y1', toNode: 'out1', toPin: 'D' },
    ],
  },
  {
    id: 'preset-latch',
    name: 'SR Memory Latch (1-Bit State)',
    description: 'Persistent 1-bit memory — compiles directly into a 3D brass Memory Rocker!',
    nodes: [
      { id: 'inS', type: 'INPUT', x: 140, y: 190, label: 'SET', state: { value: 1 } },
      { id: 'inR', type: 'INPUT', x: 140, y: 310, label: 'RST', state: { value: 0 } },
      { id: 'sr', type: 'SR_LATCH', x: 390, y: 250, label: 'LATCH', state: { q: 0 } },
      { id: 'outQ', type: 'OUTPUT', x: 620, y: 190, label: 'Q' },
      { id: 'outQn', type: 'OUTPUT', x: 620, y: 310, label: 'Q̄' },
    ],
    wires: [
      { fromNode: 'inS', fromPin: 'Q', toNode: 'sr', toPin: 'S' },
      { fromNode: 'inR', fromPin: 'Q', toNode: 'sr', toPin: 'R' },
      { fromNode: 'sr', fromPin: 'Q', toNode: 'outQ', toPin: 'D' },
      { fromNode: 'sr', fromPin: 'QN', toNode: 'outQn', toPin: 'D' },
    ],
  },
  {
    id: 'preset-ram',
    name: '4×1-Bit Addressable RAM',
    description: '4 memory cells addressed by A1:A0 with Write Enable (WE) — compiles into a 4-Rocker 3D Domino RAM!',
    nodes: [
      { id: 'a0', type: 'INPUT', x: 130, y: 130, label: 'A0', state: { value: 1 } },
      { id: 'a1', type: 'INPUT', x: 130, y: 215, label: 'A1', state: { value: 0 } },
      { id: 'din', type: 'INPUT', x: 130, y: 300, label: 'DIN', state: { value: 1 } },
      { id: 'we', type: 'INPUT', x: 130, y: 385, label: 'WE', state: { value: 0 } },
      { id: 'ram1', type: 'RAM', x: 410, y: 255, label: 'RAM 4×1', state: { mem: [0, 1, 0, 1], addr: 1 } },
      { id: 'dout', type: 'OUTPUT', x: 660, y: 255, label: 'DOUT' },
    ],
    wires: [
      { fromNode: 'a0', fromPin: 'Q', toNode: 'ram1', toPin: 'A0' },
      { fromNode: 'a1', fromPin: 'Q', toNode: 'ram1', toPin: 'A1' },
      { fromNode: 'din', fromPin: 'Q', toNode: 'ram1', toPin: 'DIN' },
      { fromNode: 'we', fromPin: 'Q', toNode: 'ram1', toPin: 'WE' },
      { fromNode: 'ram1', fromPin: 'DOUT', toNode: 'dout', toPin: 'D' },
    ],
  },
];

const RAND_GATE_POOL = ['AND', 'OR', 'XOR', 'NAND', 'NOT', 'MUX', 'DEMUX', 'SR_LATCH'];
const RAND_COMB_POOL = ['AND', 'OR', 'XOR', 'NAND', 'NOT', 'MUX'];

const GATE_PINS = {
  INPUT:    { in: [], out: ['Q'] },
  OUTPUT:   { in: ['D'], out: [] },
  NOT:      { in: ['A'], out: ['Q'] },
  AND:      { in: ['A', 'B'], out: ['Q'] },
  OR:       { in: ['A', 'B'], out: ['Q'] },
  NAND:     { in: ['A', 'B'], out: ['Q'] },
  XOR:      { in: ['A', 'B'], out: ['Q'] },
  MUX:      { in: ['D0', 'D1', 'S'], out: ['Y'] },
  DEMUX:    { in: ['D', 'S'], out: ['Y0', 'Y1'] },
  SR_LATCH: { in: ['S', 'R'], out: ['Q', 'QN'] },
  RAM:      { in: ['A0', 'A1', 'DIN', 'WE'], out: ['DOUT'] },
};

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates a clean, layered, non-overlapping random 2D logic circuit DAG
 * with 2–4 inputs, 2–5 gates (including MUX/DEMUX/LATCH/RAM), and 1–3 outputs.
 */
export function generateRandomCircuit() {
  const nodes = [];
  const wires = [];
  const snap20 = (v) => Math.round(v / 20) * 20;

  // Occasionally generate a random RAM-based circuit (~18% chance)
  const includeRam = Math.random() < 0.18;
  const numInputs = includeRam ? 4 : randInt(2, 4);
  const inputLabels = ['A', 'B', 'C', 'D'];
  const centerY = 260;

  function placeColumn(items, x, spacing) {
    const startY = centerY - ((items.length - 1) * spacing) / 2;
    items.forEach((item, idx) => {
      item.x = x;
      item.y = snap20(startY + idx * spacing);
    });
  }

  // Stage 0: Input switches (ensure at least one starts HIGH so wires light up immediately)
  const stage0 = [];
  let anyHigh = false;
  for (let i = 0; i < numInputs; i++) {
    const val = Math.random() < 0.55 ? 1 : 0;
    if (val) anyHigh = true;
    const node = {
      id: `r_in_${i}`,
      type: 'INPUT',
      x: 120,
      y: 0,
      label: inputLabels[i],
      state: { value: val },
    };
    stage0.push(node);
    nodes.push(node);
  }
  if (!anyHigh && stage0.length > 0) {
    stage0[randInt(0, stage0.length - 1)].state.value = 1;
  }
  placeColumn(stage0, 120, numInputs >= 4 ? 90 : 110);

  // Track available upstream output pins: { nodeId, pinId, used }
  const sources = stage0.map((n) => ({ nodeId: n.id, pinId: 'Q', used: 0 }));

  function pickDistinctSources(count, pool) {
    const chosen = [];
    const usedKeys = new Set();
    // Prioritize less-used upstream sources first so every input/gate participates
    const sorted = [...pool].sort((a, b) => a.used - b.used || (Math.random() - 0.5));
    for (const s of sorted) {
      if (chosen.length >= count) break;
      const key = `${s.nodeId}:${s.pinId}`;
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        s.used += 1;
        chosen.push(s);
      }
    }
    while (chosen.length < count) {
      const s = pick(pool);
      s.used += 1;
      chosen.push(s);
    }
    return chosen;
  }

  // Stage 1: Primary logic/routing/memory blocks
  const stage1 = [];
  const stage1Types = [];
  if (includeRam) {
    stage1Types.push('RAM');
    if (Math.random() < 0.6) stage1Types.push(pick(['AND', 'OR', 'XOR', 'NOT']));
  } else {
    const count1 = randInt(2, 3);
    for (let i = 0; i < count1; i++) {
      let t = pick(RAND_GATE_POOL);
      // Avoid 3-input MUX if only 2 inputs exist
      if (t === 'MUX' && numInputs < 3) t = pick(['AND', 'OR', 'XOR', 'NAND', 'DEMUX']);
      stage1Types.push(t);
    }
  }

  stage1Types.forEach((type, idx) => {
    const state =
      type === 'RAM'
        ? { mem: [0, 1, 2, 3].map(() => (Math.random() < 0.5 ? 1 : 0)), addr: 0 }
        : type === 'SR_LATCH'
          ? { q: Math.random() < 0.5 ? 1 : 0 }
          : {};
    const node = {
      id: `r_g1_${idx}`,
      type,
      x: 340,
      y: 0,
      label: type === 'RAM' ? 'RAM 4×1' : type === 'SR_LATCH' ? 'LATCH' : type,
      state,
    };
    stage1.push(node);
    nodes.push(node);

    const inPins = GATE_PINS[type].in;
    const picked = pickDistinctSources(inPins.length, sources);
    inPins.forEach((pinId, pIdx) => {
      wires.push({
        fromNode: picked[pIdx].nodeId,
        fromPin: picked[pIdx].pinId,
        toNode: node.id,
        toPin: pinId,
      });
    });
  });
  placeColumn(stage1, 340, stage1.some((n) => n.type === 'RAM') ? 150 : 120);

  // Collect Stage 1 outputs
  const stage1Outs = [];
  for (const n of stage1) {
    for (const pinId of GATE_PINS[n.type].out) {
      stage1Outs.push({ nodeId: n.id, pinId, used: 0 });
    }
  }

  // Stage 2: Optional combining layer (always included when stage1 has >= 2 outputs and not RAM-only)
  const stage2 = [];
  const addStage2 = !includeRam && stage1Outs.length >= 2 && Math.random() < 0.8;
  let finalPool = stage1Outs;

  if (addStage2) {
    const count2 = stage1Outs.length >= 3 ? randInt(1, 2) : 1;
    const combinedPool = [...stage1Outs, ...sources];
    for (let i = 0; i < count2; i++) {
      let type = pick(RAND_COMB_POOL);
      if (type === 'MUX' && combinedPool.length < 3) type = pick(['AND', 'OR', 'XOR', 'NAND']);
      const node = {
        id: `r_g2_${i}`,
        type,
        x: 560,
        y: 0,
        label: type,
        state: {},
      };
      stage2.push(node);
      nodes.push(node);

      const inPins = GATE_PINS[type].in;
      // Draw primarily from stage1Outs so stage 2 genuinely combines stage 1!
      const picked = pickDistinctSources(inPins.length, stage1Outs.length >= inPins.length ? stage1Outs : combinedPool);
      inPins.forEach((pinId, pIdx) => {
        wires.push({
          fromNode: picked[pIdx].nodeId,
          fromPin: picked[pIdx].pinId,
          toNode: node.id,
          toPin: pinId,
        });
      });
    }
    placeColumn(stage2, 560, 120);

    const stage2Outs = [];
    for (const n of stage2) {
      for (const pinId of GATE_PINS[n.type].out) {
        stage2Outs.push({ nodeId: n.id, pinId, used: 0 });
      }
    }
    // Include any unused stage1 outputs as extra outputs too (up to 3 total outputs)
    const unusedStage1 = stage1Outs.filter((s) => s.used === 0);
    finalPool = [...stage2Outs, ...unusedStage1].slice(0, 3);
  } else {
    finalPool = stage1Outs.slice(0, 3);
  }

  // Stage 3: Output Lamps
  const outX = addStage2 ? 760 : 580;
  const stageOut = finalPool.map((src, idx) => {
    const label = finalPool.length === 1 ? 'OUT' : `OUT${idx + 1}`;
    const node = {
      id: `r_out_${idx}`,
      type: 'OUTPUT',
      x: outX,
      y: 0,
      label,
      state: { value: 0 },
    };
    nodes.push(node);
    wires.push({
      fromNode: src.nodeId,
      fromPin: src.pinId,
      toNode: node.id,
      toPin: 'D',
    });
    return node;
  });
  placeColumn(stageOut, outX, 110);

  return {
    id: `random-${Date.now()}`,
    name: 'Random Circuit',
    nodes,
    wires,
  };
}
