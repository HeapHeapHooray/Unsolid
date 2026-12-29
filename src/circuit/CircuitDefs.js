/**
 * Standard 2D Logic Circuit component definitions (IEEE-style schematic symbols,
 * pins, categories, and default states).
 */
export const CIRCUIT_PARTS = [
  // I/O
  {
    type: 'INPUT',
    name: 'Input Switch',
    short: 'IN',
    category: 'Inputs & Outputs',
    role: 'Clickable 0 / 1 binary toggle',
    color: '#c56a2d',
    width: 72,
    height: 44,
    inputs: [],
    outputs: [{ id: 'Q', label: '' }],
    defaultState: () => ({ value: 0 }),
  },
  {
    type: 'CLOCK',
    name: 'Clock (CLK)',
    short: 'CLK',
    category: 'Inputs & Outputs',
    role: 'Periodic 0/1 oscillator when running',
    color: '#a8521f',
    width: 76,
    height: 44,
    inputs: [],
    outputs: [{ id: 'Q', label: '' }],
    defaultState: () => ({ value: 0 }),
  },
  {
    type: 'OUTPUT',
    name: 'Output Lamp',
    short: 'OUT',
    category: 'Inputs & Outputs',
    role: 'Displays 0 / 1 (compiles to Goal Bell)',
    color: '#2d8a57',
    width: 72,
    height: 44,
    inputs: [{ id: 'D', label: '' }],
    outputs: [],
    defaultState: () => ({ value: 0 }),
  },

  // Basic Logic Gates
  {
    type: 'NOT',
    name: 'NOT Gate',
    short: 'NOT',
    category: 'Logic Gates',
    role: 'Inverts input (Q = ¬A)',
    color: '#b83b3b',
    width: 78,
    height: 48,
    inputs: [{ id: 'A', label: 'A' }],
    outputs: [{ id: 'Q', label: 'Q' }],
    defaultState: () => ({}),
  },
  {
    type: 'AND',
    name: 'AND Gate',
    short: 'AND',
    category: 'Logic Gates',
    role: 'High only when both A & B are 1',
    color: '#34639c',
    width: 84,
    height: 56,
    inputs: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }],
    outputs: [{ id: 'Q', label: 'Q' }],
    defaultState: () => ({}),
  },
  {
    type: 'OR',
    name: 'OR Gate',
    short: 'OR',
    category: 'Logic Gates',
    role: 'High when A or B (or both) is 1',
    color: '#b86832',
    width: 84,
    height: 56,
    inputs: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }],
    outputs: [{ id: 'Q', label: 'Q' }],
    defaultState: () => ({}),
  },
  {
    type: 'NAND',
    name: 'NAND Gate',
    short: 'NAND',
    category: 'Logic Gates',
    role: 'Universal gate: ¬(A ∧ B)',
    color: '#6b4796',
    width: 88,
    height: 56,
    inputs: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }],
    outputs: [{ id: 'Q', label: 'Q' }],
    defaultState: () => ({}),
  },
  {
    type: 'XOR',
    name: 'XOR Gate',
    short: 'XOR',
    category: 'Logic Gates',
    role: 'High when A and B differ (A ⊕ B)',
    color: '#2b7a78',
    width: 88,
    height: 56,
    inputs: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }],
    outputs: [{ id: 'Q', label: 'Q' }],
    defaultState: () => ({}),
  },

  // Routing / Multiplexing
  {
    type: 'MUX',
    name: '2:1 Multiplexer',
    short: 'MUX',
    category: 'Routing & Special',
    role: 'Selects D0 (S=0) or D1 (S=1)',
    color: '#3b6e8c',
    width: 96,
    height: 84,
    inputs: [
      { id: 'D0', label: 'D0' },
      { id: 'D1', label: 'D1' },
      { id: 'S', label: 'S' },
    ],
    outputs: [{ id: 'Y', label: 'Y' }],
    defaultState: () => ({}),
  },
  {
    type: 'DEMUX',
    name: '1:2 Demultiplexer',
    short: 'DEMUX',
    category: 'Routing & Special',
    role: 'Routes D to Y0 (S=0) or Y1 (S=1)',
    color: '#2e6f73',
    width: 96,
    height: 76,
    inputs: [
      { id: 'D', label: 'D' },
      { id: 'S', label: 'S' },
    ],
    outputs: [
      { id: 'Y0', label: 'Y0' },
      { id: 'Y1', label: 'Y1' },
    ],
    defaultState: () => ({}),
  },

  // Memory
  {
    type: 'SR_LATCH',
    name: 'SR Memory Latch',
    short: 'LATCH',
    category: 'Memory',
    role: '1-bit persistent state (SET / RESET)',
    color: '#24787c',
    width: 102,
    height: 76,
    inputs: [
      { id: 'S', label: 'S' },
      { id: 'R', label: 'R' },
    ],
    outputs: [
      { id: 'Q', label: 'Q' },
      { id: 'QN', label: 'Q̄' },
    ],
    defaultState: () => ({ q: 0 }),
  },
  {
    type: 'RAM',
    name: 'RAM (4×1-Bit)',
    short: 'RAM 4×1',
    category: 'Memory',
    role: '4 addressable 1-bit cells (A0, A1, DIN, WE → DOUT)',
    color: '#4c4f7a',
    width: 132,
    height: 112,
    inputs: [
      { id: 'A0', label: 'A0' },
      { id: 'A1', label: 'A1' },
      { id: 'DIN', label: 'DIN' },
      { id: 'WE', label: 'WE' },
    ],
    outputs: [{ id: 'DOUT', label: 'OUT' }],
    defaultState: () => ({ mem: [0, 1, 0, 1], addr: 0 }),
  },
];

export const CIRCUIT_PART_MAP = Object.fromEntries(CIRCUIT_PARTS.map((p) => [p.type, p]));

export function getCircuitPartDef(type) {
  return CIRCUIT_PART_MAP[type] || null;
}

/**
 * Computes exact schematic pin coordinates relative to node center (node.x, node.y).
 */
export function getPinLocalPos(def, kind, index) {
  const list = kind === 'in' ? def.inputs : def.outputs;
  const count = list.length;
  const x = kind === 'in' ? -def.width / 2 : def.width / 2;
  const span = def.height - 20;
  const y = count <= 1 ? 0 : -span / 2 + (span * index) / (count - 1);
  return { x, y };
}
