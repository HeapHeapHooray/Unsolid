import { dominoLine, dominoArc, dominoPath, makePart } from './pathHelpers.js';
import { CAMPAIGN_LEVELS } from './levels.js';

const PI = Math.PI;
const HALF_PI = Math.PI / 2;

const halfAdderLevel = CAMPAIGN_LEVELS.find((l) => l.id === '2-4');

export const SHOWCASE_BLUEPRINTS = [
  {
    id: 'showcase-rube',
    name: 'Rube-Goldberg Marble Cascade',
    description: 'Dominoes launch a steel marble down a mahogany chute, climb an overpass bridge, and split into twin chimes.',
    parts: [
      makePart('pusher', -9.0, 0, HALF_PI, { props: { label: 'GO', delay: 0.25, active: true } }),
      ...dominoLine(-8.15, 0, -6.5, 0),
      makePart('marble_chute', -4.0, 0, HALF_PI),
      ...dominoLine(-1.5, 0, -0.2, 0),
      makePart('bridge', 2.4, 0, HALF_PI),
      ...dominoLine(5.05, 0, 5.6, 0),
      makePart('splitter', 6.7, 0, HALF_PI),
      ...dominoPath([[7.76, -0.56], [9.2, -2.0], [10.4, -2.8]]),
      ...dominoPath([[7.76, 0.56], [9.2, 2.0], [10.4, 2.8]]),
      makePart('bell', 11.0, -3.0, 0, { props: { label: 'HIGH', toneIndex: 3 } }),
      makePart('bell', 11.0, 3.0, 0, { props: { label: 'LOW', toneIndex: 0 } }),
    ],
  },
  {
    id: 'showcase-clock',
    name: 'Excitable Domino Oscillator',
    description: 'A self-sustaining ring of Hinged Resettable Dominoes that rings 4 harmonic bells in endless rhythm.',
    parts: [
      makePart('pusher', -6.8, -3.6, HALF_PI, { props: { label: 'START', delay: 0.25, active: true } }),
      ...dominoLine(-5.95, -3.6, -0.5, -3.6),
      ...dominoArc(0, 0, 3.6, -HALF_PI, -HALF_PI + PI * 2, {
        type: 'hinged_domino',
        spacing: 0.56,
        includeEnd: false,
      }),
      makePart('bell', 4.16, 0.25, 0, { props: { label: 'C', toneIndex: 0 } }),
      makePart('bell', -0.25, 4.16, 0, { props: { label: 'E', toneIndex: 1 } }),
      makePart('bell', -4.16, -0.25, 0, { props: { label: 'G', toneIndex: 2 } }),
      makePart('bell', 0.25, -4.16, 0, { props: { label: 'A', toneIndex: 3 } }),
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
    description: 'A Memory Rocker whose outputs rewrite its own state via Hinged Dominoes — alternating 0, 1, 0, 1 on every clock beat!',
    parts: [
      makePart('pusher', 0, -5.0, 0, { props: { label: 'CLK', delay: 0.25, repeatInterval: 2.9, active: true } }),
      ...dominoLine(0, -4.15, 0, -1.38, { type: 'hinged_domino' }),
      makePart('rocker', 0, 0, 0, { props: { initialState: 0 } }),

      // Resettable 3D Overpass Bridge at (4.4, 0.0) facing PI (runs South -> North over z=0!)
      // Tunnel along X at z = 0 carries OUT 0 straight west into SET (->1 at +1.62, 0)!
      makePart('bridge', 4.4, 0.0, PI, { props: { resettable: true } }),

      // OUT 0 (-0.85, 1.42) -> rings BIT 0 bell, loops around south & east, then passes UNDER bridge into SET (+1.62, 0)!
      ...dominoPath(
        [[-0.85, 1.42], [-1.5, 3.8], [0.0, 5.8], [6.8, 5.8], [7.2, 0.0], [1.62, 0.0]],
        { type: 'hinged_domino' }
      ),
      makePart('bell', -2.0, 3.8, 0, { props: { label: 'BIT 0', toneIndex: 0 } }),

      // OUT 1 (+0.85, 1.42) -> rings BIT 1 bell, enters Bridge South entry (4.4, 2.66), climbs OVER z=0 to (4.4, -2.66), loops north of CLK into RESET (-1.62, 0)!
      ...dominoPath(
        [[0.85, 1.42], [2.4, 3.2], [4.4, 3.4], [4.4, 2.66]],
        { type: 'hinged_domino' }
      ),
      ...dominoPath(
        [[4.4, -2.66], [4.4, -6.2], [-4.4, -6.2], [-4.8, 0.0], [-1.62, 0.0]],
        { type: 'hinged_domino' }
      ),
      makePart('bell', 2.4, 3.9, 0, { props: { label: 'BIT 1', toneIndex: 3 } }),
    ],
  },
];
