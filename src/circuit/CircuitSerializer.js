import { getCircuitPartDef } from './CircuitDefs.js';
import { genCircuitId } from './CircuitEngine.js';

/**
 * Serializes a 2D Logic Circuit (nodes + wires + live states) into formatted JSON.
 */
export function serializeCircuit(circuitEngine, metadata = {}) {
  const payload = {
    format: 'unsolid-circuit',
    version: 1,
    name: metadata.name || 'Custom Logic Circuit',
    nodes: (circuitEngine.nodes || []).map((n) => {
      const stateCopy = {};
      if (n.state && typeof n.state === 'object') {
        for (const [k, v] of Object.entries(n.state)) {
          stateCopy[k] = Array.isArray(v) ? [...v] : v;
        }
      }
      return {
        id: n.id,
        type: n.type,
        x: Math.round(n.x),
        y: Math.round(n.y),
        label: n.label,
        ...(Object.keys(stateCopy).length > 0 ? { state: stateCopy } : {}),
      };
    }),
    wires: (circuitEngine.wires || []).map((w) => ({
      fromNode: w.fromNode,
      fromPin: w.fromPin,
      toNode: w.toNode,
      toPin: w.toPin,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses and validates a 2D Logic Circuit JSON string.
 */
export function deserializeCircuit(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.nodes)) {
    throw new Error('Circuit JSON must contain a "nodes" array.');
  }

  const validNodes = [];
  const nodeMap = new Map();

  for (const item of parsed.nodes) {
    if (!item || typeof item !== 'object') continue;
    const def = getCircuitPartDef(item.type);
    if (!def) continue;
    const x = Number(item.x);
    const y = Number(item.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const id = typeof item.id === 'string' && item.id ? item.id : genCircuitId(item.type.toLowerCase());
    if (nodeMap.has(id)) continue;

    const baseState = def.defaultState();
    const state = { ...baseState, ...(item.state && typeof item.state === 'object' ? item.state : {}) };
    if (Array.isArray(state.mem)) {
      state.mem = [0, 1, 2, 3].map((i) => (state.mem[i] ? 1 : 0));
    }

    const node = {
      id,
      type: item.type,
      x,
      y,
      label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : def.short,
      state,
    };
    validNodes.push(node);
    nodeMap.set(id, { node, def });
  }

  const validWires = [];
  const seenInputs = new Set();
  const rawWires = Array.isArray(parsed.wires) ? parsed.wires : [];

  for (const w of rawWires) {
    if (!w || typeof w !== 'object') continue;
    if (w.fromNode === w.toNode) continue;
    const src = nodeMap.get(w.fromNode);
    const dst = nodeMap.get(w.toNode);
    if (!src || !dst) continue;

    const validOut = src.def.outputs.some((p) => p.id === w.fromPin);
    const validIn = dst.def.inputs.some((p) => p.id === w.toPin);
    if (!validOut || !validIn) continue;

    const inKey = `${w.toNode}:${w.toPin}`;
    if (seenInputs.has(inKey)) continue;
    seenInputs.add(inKey);

    validWires.push({
      id: genCircuitId('w'),
      fromNode: w.fromNode,
      fromPin: w.fromPin,
      toNode: w.toNode,
      toPin: w.toPin,
    });
  }

  return {
    name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Imported Logic Circuit',
    nodes: validNodes,
    wires: validWires,
  };
}
