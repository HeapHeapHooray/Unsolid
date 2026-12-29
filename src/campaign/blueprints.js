import { dominoLine, dominoBezier, dominoPath, makePart } from './pathHelpers.js';
import { CAMPAIGN_LEVELS } from './levels.js';

const PI = Math.PI;
const HALF_PI = Math.PI / 2;

const halfAdderLevel = CAMPAIGN_LEVELS.find((l) => l.id === '2-4');

export const SHOWCASE_BLUEPRINTS = [
  {
    id: 'showcase-rube',
    name: 'Rube-Goldberg Marble Cascade',
    description: 'Dominoes launch a steel marble down a mahogany chute, climb a 3D overpass bridge, and split into twin chimes.',
    parts: [
      makePart('pusher', -9.5, 0, HALF_PI, { props: { label: 'GO', delay: 0.25, active: true } }),
      ...dominoLine(-8.68, 0, -6.46, 0),
      // Marble Chute at (-4.0, 0) facing +X: entry (-5.92, 0), exit (-2.12, 0)
      makePart('marble_chute', -4.0, 0, HALF_PI),
      ...dominoLine(-1.58, 0, -0.52, 0),
      // 3D Bridge at (2.4, 0) facing +X: entry (0.0, 0), exit (4.8, 0)
      makePart('bridge', 2.4, 0, HALF_PI),
      ...dominoLine(5.32, 0, 5.92, 0),
      // Splitter at (7.0, 0) facing +X: entry (6.46, 0), exits (7.52, -0.46) & (7.52, +0.46)
      makePart('splitter', 7.0, 0, HALF_PI),
      ...dominoBezier([8.06, -0.46], [9.9, -0.46], [9.6, -2.6], [11.4, -2.6]),
      ...dominoBezier([8.06, 0.46], [9.9, 0.46], [9.6, 2.6], [11.4, 2.6]),
      makePart('bell', 12.02, -2.6, 0, { props: { label: 'HIGH', toneIndex: 3 } }),
      makePart('bell', 12.02, 2.6, 0, { props: { label: 'LOW', toneIndex: 0 } }),
    ],
  },

  {
    id: 'showcase-clock',
    name: 'Excitable Domino Oscillator',
    description: 'A self-sustaining racetrack of Hinged Resettable Dominoes that chimes two harmonic bells in endless rhythm.',
    parts: [
      makePart('pusher', -6.5, -3.46, HALF_PI, { props: { label: 'START', delay: 0.25, active: true } }),
      ...dominoLine(-5.68, -3.46, -3.06, -3.46, { type: 'hinged_domino' }),
      makePart('splitter', -2.0, -3.0, -HALF_PI, { props: { resettable: true } }),

      ...dominoPath([[-0.92, -3.0], [3.5, -3.0], [3.5, -1.08]], { type: 'hinged_domino', filletRadius: 1.6 }),
      makePart('splitter', 3.5, 0.0, 0, { props: { resettable: true } }),
      ...dominoLine(3.96, 1.06, 3.96, 1.58, { type: 'hinged_domino' }),
      makePart('bell', 3.96, 2.2, 0, { props: { label: 'DING', toneIndex: 0 } }),

      ...dominoPath([[3.04, 1.06], [3.04, 4.0], [-5.4, 4.0], [-5.4, 1.58]], {
        type: 'hinged_domino',
        filletRadius: 1.6,
      }),
      makePart('splitter', -5.4, 0.5, PI, { props: { resettable: true } }),
      // Facing PI: local (+0.46, +0.52) -> world (-5.86, -0.02) [outer bell], local (-0.46, +0.52) -> world (-4.94, -0.02) [inner loop]!
      ...dominoLine(-5.86, -0.56, -5.86, -1.08, { type: 'hinged_domino' }),
      makePart('bell', -5.86, -1.7, 0, { props: { label: 'DONG', toneIndex: 2 } }),
      ...dominoPath([[-4.94, -0.56], [-4.94, -2.54], [-3.06, -2.54]], {
        type: 'hinged_domino',
        filletRadius: 1.6,
      }),
    ],
  },

  {
    id: 'showcase-domino-and',
    name: 'Dominoes-Only AND Gate',
    description: 'True A ∧ B logic built purely from 132 standard dominoes — no AND gate, no Blocker, no Splitter! Uses symmetric domino forking and head-on backward-wave annihilation so only A=1 ∧ B=1 reaches OUT. Click Pushers A or B while paused to test all 4 cases!',
    parts: [
      // Inputs A (top) & B (right) + Output Bell OUT (bottom) — zero built-in logic gates!
      makePart('pusher', 0.0, -11.5, 0, { props: { label: 'A', delay: 0.25, active: true } }),
      makePart('pusher', 9.8, -0.84, -HALF_PI, { props: { label: 'B', delay: 0.25, active: true } }),
      makePart('bell', -1.8, 10.0, 0, { props: { label: 'OUT', toneIndex: 3 } }),

      // Stem from A -> Symmetric Pure-Domino Y-Fork at (0.0, -9.20)
      ...dominoLine(0.0, -10.68, 0.0, -9.20),

      // Right branch (A_fast): curves from (+0.28, -8.72, +19°) down into Junction 1 at (+5.0, -2.0)
      ...dominoPath([[0.28, -8.72], [1.10, -6.34], [5.0, -6.34], [5.0, -2.0]], { filletRadius: 1.65 }),

      // B enters Junction 1 at (+5.45, -1.74, -120°), launching a backward wave NORTH up A_fast when B=1!
      ...dominoPath([[8.98, -0.84], [7.01, -0.84], [5.45, -1.74]], { filletRadius: 1.5 }),

      // If B=0, A_fast continues past Junction 1 (+4.82, -1.53) -> enters Junction 2 at (-0.55, +4.76, -120°)
      // launching a backward wave NORTH up A_slow to annihilate it before OUT!
      ...dominoPath([[4.82, -1.53], [4.25, 0.0], [4.25, 5.66], [1.01, 5.66], [-0.55, 4.76]], { filletRadius: 1.6 }),

      // Left branch (A_slow): outer delay loop from (-0.28, -8.72, -19°) -> Junction 2 (-1.0, +4.5)
      ...dominoPath([[-0.28, -8.72], [-1.10, -6.34], [-10.5, -6.34], [-10.5, 1.5], [-1.0, 1.5], [-1.0, 4.5]], {
        filletRadius: 1.8,
      }),

      // Output leg: if A=1 & B=1, Junction 2 stays intact and A_slow continues straight into OUT!
      ...dominoPath([[-1.18, 4.97], [-1.80, 6.72], [-1.80, 9.38]], { filletRadius: 1.6 }),
    ],
  },

  {
    id: 'showcase-half-adder',
    name: '1-Bit Domino Half-Adder',
    description: 'True binary addition (A + B → SUM, CARRY). Shift+Click Pushers A or B while paused to toggle 0/1!',
    parts: [
      ...(halfAdderLevel?.fixedParts || []).map((p) => ({ ...p, locked: false })),
      ...(halfAdderLevel?.solutionParts || []).map((p) => ({ ...p, locked: false })),
    ],
  },

  {
    id: 'showcase-tflipflop',
    name: 'Turing Toggle Flip-Flop (0 ↔ 1)',
    description: 'A Memory Rocker whose outputs rewrite its own state via Hinged Dominoes and a Resettable 3D Bridge — alternating 0, 1, 0, 1 on every clock beat!',
    parts: [
      makePart('pusher', 0, -4.5, 0, { props: { label: 'CLK', delay: 0.25, repeatInterval: 7.4, active: true } }),
      ...dominoLine(0, -3.68, 0, -1.36, { type: 'hinged_domino' }),
      makePart('rocker', 0, 0, 0, { props: { initialState: 0 } }),

      // Resettable 3D Overpass Bridge at (6.4, 0.0) facing PI (runs South -> North over z=0!)
      makePart('bridge', 6.4, 0.0, PI, { props: { resettable: true } }),

      // OUT 0 (-0.85, 0.85) -> sweeps cleanly LEFT to Splitter A at (-2.5, 5.4) [5 full units clear of OUT 1!]
      ...dominoBezier([-0.85, 1.38], [-0.85, 3.1], [-2.5, 2.7], [-2.5, 4.32], { type: 'hinged_domino' }),
      makePart('splitter', -2.5, 5.4, 0, { props: { resettable: true } }),
      ...dominoLine(-2.96, 6.46, -2.96, 7.18, { type: 'hinged_domino' }),
      makePart('bell', -2.96, 7.8, 0, { props: { label: 'BIT 0', toneIndex: 0 } }),
      ...dominoPath([[-2.04, 6.46], [-2.04, 9.6], [9.4, 9.6], [9.4, 0.0], [1.58, 0.0]], {
        type: 'hinged_domino',
        filletRadius: 1.8,
      }),

      // OUT 1 (+0.85, 0.85) -> sweeps cleanly RIGHT to Splitter B at (+2.5, 5.4)
      ...dominoBezier([0.85, 1.38], [0.85, 3.1], [2.5, 2.7], [2.5, 4.32], { type: 'hinged_domino' }),
      makePart('splitter', 2.5, 5.4, 0, { props: { resettable: true } }),
      ...dominoLine(2.04, 6.46, 2.04, 7.18, { type: 'hinged_domino' }),
      makePart('bell', 2.04, 7.8, 0, { props: { label: 'BIT 1', toneIndex: 3 } }),
      ...dominoPath([[2.96, 6.46], [2.96, 8.2], [6.4, 8.2], [6.4, 2.92]], {
        type: 'hinged_domino',
        filletRadius: 1.6,
      }),
      ...dominoPath([[6.4, -2.92], [6.4, -6.6], [-4.8, -6.6], [-4.8, 0.0], [-1.58, 0.0]], {
        type: 'hinged_domino',
        filletRadius: 1.8,
      }),
    ],
  },
];
