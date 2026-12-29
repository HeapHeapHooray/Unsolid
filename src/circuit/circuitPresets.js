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
