import { dominoLine, dominoBezier, dominoPath, makePart } from './pathHelpers.js';

const PI = Math.PI;
const HALF_PI = Math.PI / 2;

export const CAMPAIGN_LEVELS = [
  // =========================================================================
  // CHAPTER 1: REACTIVITY (CAUSE & EFFECT)
  // =========================================================================
  {
    id: '1-1',
    chapter: 'Chapter 1 · Reactivity',
    title: '1.1 First Spark',
    subtitle: 'Bridge a gap to transmit kinetic potential energy',
    description:
      'Place a line of Standard Dominoes from the Impulse Pusher (IN) to the Goal Bell (OUT). Try the Domino Brush tool to paint a smooth chain in one stroke, then press Play or Test Level!',
    concept:
      'Every standing domino stores potential energy in unstable equilibrium. Reactivity is the transformation of a tiny trigger into a propagating wave of cause and effect.',
    hint: 'Select "Domino Brush" on the left palette, click right in front of the copper Pusher arrow, and drag straight across to the emerald Goal Bell.',
    allowedParts: ['domino'],
    duration: 3.6,
    fixedParts: [
      makePart('pusher', -4.5, 0, HALF_PI, { locked: true, props: { label: 'IN', delay: 0.25, active: true } }),
      makePart('bell', 4.5, 0, 0, { locked: true, props: { label: 'OUT', toneIndex: 0 } }),
    ],
    solutionParts: [
      ...dominoLine(-3.68, 0, 3.88, 0),
    ],
    testCases: [
      {
        name: 'IN = 1',
        expectLabel: 'OUT rings',
        inputs: { IN: true },
        expect: { OUT: { min: 1 } },
      },
    ],
  },

  {
    id: '1-2',
    chapter: 'Chapter 1 · Reactivity',
    title: '1.2 The Fork',
    subtitle: 'Fan out a single signal into two parallel actions',
    description:
      'A single Impulse Pusher must ring BOTH Goal Bells (L and R). Place a Y-Splitter to copy the falling domino wave into two independent tracks.',
    concept:
      'Synergy begins when one event multiplies into many. Unlike conserved water, a domino wave amplifies from each tile’s stored gravitational energy — enabling signal fan-out (COPY).',
    hint: 'Place a Y-Splitter at the center facing +Z (downward toward the bells), feed it from IN, and paint smooth domino curves from its two exits to L and R.',
    allowedParts: ['domino', 'splitter'],
    duration: 4.8,
    fixedParts: [
      makePart('pusher', 0, -5.0, 0, { locked: true, props: { label: 'IN', delay: 0.25, active: true } }),
      makePart('bell', -3.0, 4.5, 0, { locked: true, props: { label: 'L', toneIndex: 0 } }),
      makePart('bell', 3.0, 4.5, 0, { locked: true, props: { label: 'R', toneIndex: 2 } }),
    ],
    solutionParts: [
      ...dominoLine(0, -4.18, 0, -1.58),
      makePart('splitter', 0, -0.5, 0),
      ...dominoBezier([-0.46, 0.56], [-0.46, 2.3], [-3.0, 2.2], [-3.0, 3.88]),
      ...dominoBezier([0.46, 0.56], [0.46, 2.3], [3.0, 2.2], [3.0, 3.88]),
    ],
    testCases: [
      {
        name: 'IN = 1',
        expectLabel: 'L & R both ring',
        inputs: { IN: true },
        expect: { L: { min: 1 }, R: { min: 1 } },
      },
    ],
  },

  {
    id: '1-3',
    chapter: 'Chapter 1 · Reactivity',
    title: '1.3 The Overpass',
    subtitle: 'Cross two independent signals in 3D without interference',
    description:
      'Signal A (North → South) must ring ONLY Bell A, and Signal B (West → East) must ring ONLY Bell B — even when both fire! Use a 3D Overpass Bridge at the intersection.',
    concept:
      'Complex machines need signals to cross without colliding. Stepping into the third dimension lets independent causal chains share the same workbench cleanly.',
    hint: 'Place a 3D Overpass Bridge at (0, 0) facing +Z so Signal A climbs up and over, then paint Signal B straight through the arched tunnel underneath!',
    allowedParts: ['domino', 'bridge'],
    duration: 5.2,
    fixedParts: [
      makePart('pusher', 0, -5.5, 0, { locked: true, props: { label: 'A', delay: 0.2, active: true } }),
      makePart('bell', 0, 5.5, 0, { locked: true, props: { label: 'OUT A', toneIndex: 0 } }),
      makePart('pusher', -5.5, 0, HALF_PI, { locked: true, props: { label: 'B', delay: 0.2, active: true } }),
      makePart('bell', 5.5, 0, 0, { locked: true, props: { label: 'OUT B', toneIndex: 3 } }),
    ],
    solutionParts: [
      makePart('bridge', 0, 0, 0),
      ...dominoLine(0, -4.68, 0, -2.92),
      ...dominoLine(0, 2.92, 0, 4.88),
      ...dominoLine(-4.68, 0, 4.88, 0),
    ],
    testCases: [
      {
        name: 'A=1, B=0',
        expectLabel: 'OUT A only',
        inputs: { A: true, B: false },
        expect: { 'OUT A': { min: 1 }, 'OUT B': { max: 0 } },
      },
      {
        name: 'A=0, B=1',
        expectLabel: 'OUT B only',
        inputs: { A: false, B: true },
        expect: { 'OUT A': { max: 0 }, 'OUT B': { min: 1 } },
      },
      {
        name: 'A=1, B=1',
        expectLabel: 'Both ring',
        inputs: { A: true, B: true },
        expect: { 'OUT A': { min: 1 }, 'OUT B': { min: 1 } },
      },
    ],
  },

  // =========================================================================
  // CHAPTER 2: LOGIC FROM MOTION (COMBINATIONAL SYNERGY)
  // =========================================================================
  {
    id: '2-1',
    chapter: 'Chapter 2 · Logic From Motion',
    title: '2.1 Either Way (OR)',
    subtitle: 'Merge two causal streams into a Boolean OR gate',
    description:
      'Ring Goal Bell OUT whenever Pusher A fires, Pusher B fires, or both fire — and keep it silent when neither fires. Rotate a Y-Splitter 180° (press R four times) to act as a 2-to-1 Merge!',
    concept:
      'Geometry is logic: reversing a fan-out junction turns spatial convergence into Boolean disjunction (A OR B).',
    hint: 'Rotate a Y-Splitter 180° so its two branches face toward A and B, and its single stem points toward OUT.',
    allowedParts: ['domino', 'splitter'],
    duration: 4.8,
    fixedParts: [
      makePart('pusher', -3.0, -5.0, 0, { locked: true, props: { label: 'A', delay: 0.2, active: true } }),
      makePart('pusher', 3.0, -5.0, 0, { locked: true, props: { label: 'B', delay: 0.2, active: true } }),
      makePart('bell', 0, 4.5, 0, { locked: true, props: { label: 'OUT', toneIndex: 1 } }),
    ],
    solutionParts: [
      makePart('splitter', 0, 0.5, PI),
      ...dominoBezier([-3.0, -4.18], [-3.0, -2.3], [-0.46, -2.3], [-0.46, -0.56]),
      ...dominoBezier([3.0, -4.18], [3.0, -2.3], [0.46, -2.3], [0.46, -0.56]),
      ...dominoLine(0, 1.58, 0, 3.88),
    ],
    testCases: [
      { name: 'A=0, B=0', expectLabel: 'OUT silent', inputs: { A: false, B: false }, expect: { OUT: { max: 0 } } },
      { name: 'A=1, B=0', expectLabel: 'OUT rings', inputs: { A: true, B: false }, expect: { OUT: { min: 1 } } },
      { name: 'A=0, B=1', expectLabel: 'OUT rings', inputs: { A: false, B: true }, expect: { OUT: { min: 1 } } },
      { name: 'A=1, B=1', expectLabel: 'OUT rings', inputs: { A: true, B: true }, expect: { OUT: { min: 1 } } },
    ],
  },

  {
    id: '2-2',
    chapter: 'Chapter 2 · Logic From Motion',
    title: '2.2 The Guard (NOT / Inhibit)',
    subtitle: 'Invert a signal through physical interference',
    description:
      'Power Pusher CLK always fires (after a 1.1s delay). Input A fires early (0.2s). Use a Blocker Arm so that OUT rings when A = 0, but Input A sweeps the bridge away and blocks CLK when A = 1!',
    concept:
      'Negation (NOT) cannot arise from passive propagation alone — it requires an energy source (CLK) that a control signal can actively inhibit. Timing + interference create inversion.',
    hint: 'Place a Blocker Arm at (0, 0) facing +Z. Connect CLK straight into the top of the Blocker and out to OUT. Connect A from the left into the crimson STOP trigger.',
    allowedParts: ['domino', 'blocker'],
    duration: 4.8,
    fixedParts: [
      makePart('pusher', 0, -5.0, 0, { locked: true, props: { label: 'CLK', delay: 1.1, active: true } }),
      makePart('pusher', -4.5, 0, HALF_PI, { locked: true, props: { label: 'A', delay: 0.2, active: true } }),
      makePart('bell', 0, 4.5, 0, { locked: true, props: { label: 'OUT', toneIndex: 2 } }),
    ],
    solutionParts: [
      makePart('blocker', 0, 0, 0),
      ...dominoLine(0, -4.18, 0, -1.14),
      ...dominoLine(0, 1.14, 0, 3.88),
      ...dominoLine(-3.68, 0, -1.36, 0),
    ],
    testCases: [
      { name: 'A=0 (CLK=1)', expectLabel: 'OUT rings (1)', inputs: { CLK: true, A: false }, expect: { OUT: { min: 1 } } },
      { name: 'A=1 (CLK=1)', expectLabel: 'OUT blocked (0)', inputs: { CLK: true, A: true }, expect: { OUT: { max: 0 } } },
    ],
  },

  {
    id: '2-3',
    chapter: 'Chapter 2 · Logic From Motion',
    title: '2.3 Two Keys (AND)',
    subtitle: 'Require cooperative synergy from both inputs',
    description:
      'Goal Bell OUT must ring ONLY when BOTH Pusher A and Pusher B fire! Notice A fires early (0.2s) and B fires later (0.85s) — use a Dual-Latch AND Gate so the first key waits patiently for the second.',
    concept:
      'Synergy in its purest logical form: neither input alone can cross the threshold. Mechanical twin-pin catches accumulate state so AND works regardless of arrival timing.',
    hint: 'Place a Dual-Latch (AND) at (0, 0) facing +Z. Route A to its left input (A), B to its right input (B), and its front exit straight to OUT.',
    allowedParts: ['domino', 'and_gate'],
    duration: 5.0,
    fixedParts: [
      makePart('pusher', -2.5, -5.0, 0, { locked: true, props: { label: 'A', delay: 0.2, active: true } }),
      makePart('pusher', 2.5, -5.0, 0, { locked: true, props: { label: 'B', delay: 0.85, active: true } }),
      makePart('bell', 0, 4.5, 0, { locked: true, props: { label: 'OUT', toneIndex: 4 } }),
    ],
    solutionParts: [
      makePart('and_gate', 0, 0, 0),
      ...dominoBezier([-2.5, -4.18], [-2.5, -2.4], [-0.62, -2.6], [-0.62, -1.12]),
      ...dominoBezier([2.5, -4.18], [2.5, -2.4], [0.62, -2.6], [0.62, -1.12]),
      ...dominoLine(0, 1.12, 0, 3.88),
    ],
    testCases: [
      { name: 'A=0, B=0', expectLabel: 'OUT = 0', inputs: { A: false, B: false }, expect: { OUT: { max: 0 } } },
      { name: 'A=1, B=0', expectLabel: 'OUT = 0', inputs: { A: true, B: false }, expect: { OUT: { max: 0 } } },
      { name: 'A=0, B=1', expectLabel: 'OUT = 0', inputs: { A: false, B: true }, expect: { OUT: { max: 0 } } },
      { name: 'A=1, B=1', expectLabel: 'OUT = 1', inputs: { A: true, B: true }, expect: { OUT: { min: 1 } } },
    ],
  },

  {
    id: '2-4',
    chapter: 'Chapter 2 · Logic From Motion',
    title: '2.4 Half Adder',
    subtitle: 'Compute 1-bit binary addition purely with falling dominoes',
    description:
      'Add binary inputs A + B! Ring SUM when exactly ONE input fires (XOR), and ring CARRY only when BOTH inputs fire (AND). Split A and B, compute CARRY = A AND B, and add a delay coil on the OR track so CARRY wins the race to block SUM!',
    concept:
      'By composing Fan-Out, OR, AND, INHIBIT, and physical time-delay coils, falling tiles perform true binary arithmetic — the exact building block inside every CPU ALU.',
    hint: 'Click "Reference" to study how CARRY rushes straight to the Blocker STOP port while the OR signal winds through a delay loop to guarantee SUM = 0 when 1 + 1!',
    allowedParts: ['domino', 'splitter', 'and_gate', 'blocker', 'bridge'],
    duration: 14.0,
    fixedParts: [
      makePart('pusher', -3.5, -12.0, 0, { locked: true, props: { label: 'A', delay: 0.2, active: true } }),
      makePart('pusher', 3.5, -12.0, 0, { locked: true, props: { label: 'B', delay: 0.2, active: true } }),
      makePart('bell', 3.5, 14.4, 0, { locked: true, props: { label: 'SUM', toneIndex: 1 } }),
      makePart('bell', -4.0, 14.4, 0, { locked: true, props: { label: 'CARRY', toneIndex: 4 } }),
    ],
    solutionParts: [
      // Splitters right under A (-3.5, -10.0) and B (3.5, -10.0)
      makePart('domino', -3.5, -11.12, 0),
      makePart('splitter', -3.5, -10.0, 0),
      makePart('domino', 3.5, -11.12, 0),
      makePart('splitter', 3.5, -10.0, 0),

      // 3D Bridge at (0.0, -2.5) facing +Z:
      //   entry (0, -5.42), exit (0, +0.42), underpass tunnel along X at z = -2.5!
      makePart('bridge', 0.0, -2.5, 0),

      // Dual-Latch AND at (-3.5, 0.2): A=(-4.12, -0.92), B=(-2.88, -0.92), Out=(-3.5, +0.78)
      makePart('and_gate', -3.5, 0.2, 0),
      ...dominoBezier([-3.96, -8.94], [-3.96, -5.0], [-4.12, -4.5], [-4.12, -0.92]),
      ...dominoPath([[3.04, -8.94], [3.04, -2.5], [-2.88, -2.5], [-2.88, -0.92]], { filletRadius: 1.5 }),

      // AND output (-3.5, 0.78) -> bridge domino (-3.5, 1.44) [clear of AND plate 1.30 & Splitter plate 1.74!] -> Splitter at (-3.5, 2.6) [entry (-3.5, 2.06)]
      makePart('domino', -3.5, 1.44, 0),
      makePart('splitter', -3.5, 2.6, 0),
      // CARRY branch (-3.96, 3.66) -> CARRY Bell (-4.0, 14.4)
      ...dominoBezier([-3.96, 3.66], [-3.96, 8.6], [-4.0, 9.2], [-4.0, 13.78]),
      // Fast INHIBIT branch (-3.04, 3.66) -> straight East into Blocker STOP at (2.14, 12.6)!
      ...dominoPath([[-3.04, 3.66], [-3.04, 12.6], [2.14, 12.6]], { filletRadius: 1.8 }),

      // A_right (-3.04, -8.94) -> Bridge -> OR_left (3.04, 3.64)
      ...dominoBezier([-3.04, -8.94], [-3.04, -6.8], [0.0, -7.5], [0.0, -5.42]),
      ...dominoBezier([0.0, 0.42], [0.0, 2.4], [3.04, 1.7], [3.04, 3.64]),
      // B_right (3.96, -8.94) -> smooth outer loop East -> OR_right (3.96, 3.64)
      ...dominoPath([[3.96, -8.94], [3.96, -5.0], [8.5, -5.0], [8.5, 1.6], [3.96, 1.6], [3.96, 3.64]], { filletRadius: 1.6 }),

      // Reversed Splitter (OR Merge) at (3.5, 4.7) facing PI -> exits (3.5, 5.78)
      makePart('splitter', 3.5, 4.7, PI),
      // Visible physical Delay U-Loop on OR output -> guarantees CARRY locks Blocker first when 1 + 1!
      ...dominoPath([[3.5, 5.78], [3.5, 7.2], [12.0, 7.2], [12.0, 10.0], [3.5, 10.0], [3.5, 11.46]], { filletRadius: 1.4 }),

      // Blocker Arm at (3.5, 12.6) facing +Z: IN (3.5, 11.46), STOP (2.14, 12.6), OUT (3.5, 13.20) -> domino (3.5, 13.78) -> SUM Bell (3.5, 14.4)
      makePart('blocker', 3.5, 12.6, 0),
      makePart('domino', 3.5, 13.78, 0),
    ],
    testCases: [
      { name: '0 + 0', expectLabel: 'SUM=0, CARRY=0', inputs: { A: false, B: false }, expect: { SUM: { max: 0 }, CARRY: { max: 0 } } },
      { name: '1 + 0', expectLabel: 'SUM=1, CARRY=0', inputs: { A: true, B: false }, expect: { SUM: { min: 1 }, CARRY: { max: 0 } } },
      { name: '0 + 1', expectLabel: 'SUM=1, CARRY=0', inputs: { A: false, B: true }, expect: { SUM: { min: 1 }, CARRY: { max: 0 } } },
      { name: '1 + 1', expectLabel: 'SUM=0, CARRY=1', inputs: { A: true, B: true }, expect: { SUM: { max: 0 }, CARRY: { min: 1 } } },
    ],
  },

  // =========================================================================
  // CHAPTER 3: MEMORY, RHYTHM & UNIVERSALITY (TURING EQUIVALENCE)
  // =========================================================================
  {
    id: '3-1',
    chapter: 'Chapter 3 · Rhythm & Universality',
    title: '3.1 The Heartbeat (Clock)',
    subtitle: 'Escape one-shot decay with self-resetting hinged dominoes',
    description:
      'Standard dominoes topple once and stop. Use Hinged Dominoes (which spring back upright after firing!) to build a closed feedback loop that strikes Goal Bell BEAT at least 3 times from ONE starting push!',
    concept:
      'Combinational logic finishes in one wave. True computing requires iteration and time: an excitable loop of resettable elements sustains energy indefinitely — a mechanical clock.',
    hint: 'Feed IN into a closed racetrack of Hinged Dominoes around the board, and branch off into the BEAT bell using a Y-Splitter (or press Reference to study a clean oscillator!).',
    allowedParts: ['hinged_domino', 'domino', 'splitter'],
    duration: 11.0,
    fixedParts: [
      makePart('pusher', -6.5, -3.46, HALF_PI, { locked: true, props: { label: 'IN', delay: 0.25, active: true } }),
      makePart('bell', 3.46, 2.2, 0, { locked: true, props: { label: 'BEAT', toneIndex: 0 } }),
    ],
    solutionParts: [
      ...dominoLine(-5.68, -3.46, -3.06, -3.46, { type: 'hinged_domino' }),
      makePart('splitter', -2.0, -3.0, -HALF_PI, { props: { resettable: true } }),
      ...dominoPath([[-0.92, -3.0], [3.0, -3.0], [3.0, -1.08]], { type: 'hinged_domino', filletRadius: 1.6 }),
      makePart('splitter', 3.0, 0.0, 0, { props: { resettable: true } }),
      ...dominoLine(3.46, 1.06, 3.46, 1.58, { type: 'hinged_domino' }),
      ...dominoPath([[2.54, 1.06], [2.54, 3.4], [-5.4, 3.4], [-5.4, -2.54], [-3.06, -2.54]], {
        type: 'hinged_domino',
        filletRadius: 1.6,
      }),
    ],
    testCases: [
      {
        name: 'Single Pulse',
        expectLabel: 'BEAT rings ≥ 3×',
        inputs: { IN: true },
        expect: { BEAT: { min: 3 } },
      },
    ],
  },

  {
    id: '3-2',
    chapter: 'Chapter 3 · Rhythm & Universality',
    title: '3.2 Remembering (1-Bit Latch)',
    subtitle: 'Store a bit in physical tilt and route a future signal conditionally',
    description:
      'The Memory Rocker starts in State 0 (tilted left). SET may fire early (0.2s) to flip it to State 1. Later (1.8s), READ queries the Rocker! Connect SET, READ, OUT 0 → ZERO, and OUT 1 → ONE.',
    concept:
      'Memory is reactivity decoupled from time: a past event leaves a physical posture (tilt) that steers a future impulse down a different path.',
    hint: 'Connect READ straight into the top of the Memory Rocker, SET from the right into →1, OUT 0 down-left to ZERO, and OUT 1 down-right to ONE.',
    allowedParts: ['domino', 'hinged_domino'],
    duration: 5.8,
    fixedParts: [
      makePart('rocker', 0, 0, 0, { locked: true, props: { initialState: 0 } }),
      makePart('pusher', 0, -5.0, 0, { locked: true, props: { label: 'READ', delay: 1.8, active: true } }),
      makePart('pusher', 5.0, 0, -HALF_PI, { locked: true, props: { label: 'SET', delay: 0.2, active: true } }),
      makePart('bell', -3.0, 5.2, 0, { locked: true, props: { label: 'ZERO', toneIndex: 0 } }),
      makePart('bell', 3.0, 5.2, 0, { locked: true, props: { label: 'ONE', toneIndex: 3 } }),
    ],
    solutionParts: [
      ...dominoLine(0, -4.18, 0, -1.36),
      ...dominoLine(4.18, 0, 1.58, 0),
      ...dominoBezier([-0.85, 1.38], [-0.85, 3.0], [-3.0, 2.9], [-3.0, 4.58]),
      ...dominoBezier([0.85, 1.38], [0.85, 3.0], [3.0, 2.9], [3.0, 4.58]),
    ],
    testCases: [
      {
        name: 'SET=0, READ=1',
        expectLabel: 'Routes to ZERO',
        inputs: { SET: false, READ: true },
        expect: { ZERO: { min: 1 }, ONE: { max: 0 } },
      },
      {
        name: 'SET=1, READ=1',
        expectLabel: 'Routes to ONE',
        inputs: { SET: true, READ: true },
        expect: { ZERO: { max: 0 }, ONE: { min: 1 } },
      },
    ],
  },

  {
    id: '3-3',
    chapter: 'Chapter 3 · Rhythm & Universality',
    title: '3.3 The Halting Machine',
    subtitle: 'Combine rhythm, memory, and feedback into Turing control flow',
    description:
      'CLK pulses READ every 4.8s. Build a self-modifying feedback loop: on Beat 1 (State 0), OUT 0 must ring WORK *and* loop cleanly back to flip SET (→1)! On Beat 2 (State 1), OUT 1 rings HALT!',
    concept:
      'When a machine’s own output rewrites the state that controls its next cycle, you cross the threshold into universal (Turing-equivalent) computation: conditional loops that act, remember, and halt.',
    hint: 'Connect CLK → READ using Hinged Dominoes. Split OUT 0: left branch rings WORK, right branch loops around the bottom-right straight into SET (→1). Connect OUT 1 → HALT!',
    allowedParts: ['domino', 'hinged_domino', 'splitter', 'marble_chute'],
    duration: 9.8,
    fixedParts: [
      makePart('rocker', 0, 0, 0, { locked: true, props: { initialState: 0 } }),
      makePart('pusher', 0, -4.5, 0, { locked: true, props: { label: 'CLK', delay: 0.25, repeatInterval: 4.8, active: true } }),
      makePart('bell', -3.2, 7.0, 0, { locked: true, props: { label: 'WORK', toneIndex: 1 } }),
      makePart('bell', 2.2, 4.7, 0, { locked: true, props: { label: 'HALT', toneIndex: 4 } }),
    ],
    solutionParts: [
      ...dominoLine(0, -3.68, 0, -1.36, { type: 'hinged_domino' }),
      // Bridge tile from Rocker OUT 0 (-0.85, 0.85) -> Splitter entry (-0.85, 1.91)!
      makePart('hinged_domino', -0.85, 1.38, 0),
      makePart('splitter', -0.85, 2.45, 0, { props: { resettable: true } }),
      ...dominoBezier([-1.31, 3.51], [-1.31, 5.2], [-3.2, 4.8], [-3.2, 6.38], { type: 'hinged_domino' }),
      ...dominoPath([[-0.39, 3.51], [-0.39, 6.0], [5.4, 6.0], [5.4, 0.0], [1.58, 0.0]], {
        type: 'hinged_domino',
        filletRadius: 1.8,
      }),
      ...dominoBezier([0.85, 1.38], [0.85, 2.9], [2.2, 2.5], [2.2, 4.08]),
    ],
    testCases: [
      {
        name: '2-Beat Halting Run',
        expectLabel: 'WORK=1× then HALT=1×',
        inputs: { CLK: true },
        expect: { WORK: { min: 1, max: 1 }, HALT: { min: 1 } },
      },
    ],
  },
];
