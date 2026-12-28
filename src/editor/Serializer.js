import { getPartDef } from '../parts/PartRegistry.js';

let _nextIdCounter = 1;

export function generatePartId(prefix = 'p') {
  _nextIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${_nextIdCounter}`;
}

export function serializeBlueprint(parts, metadata = {}) {
  const payload = {
    format: 'unsolid-blueprint',
    version: 1,
    name: metadata.name || 'Custom Contraption',
    parts: parts.map((p) => ({
      id: p.id,
      type: p.type,
      x: Number(p.x.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      rotation: Number(p.rotation.toFixed(4)),
      ...(p.locked ? { locked: true } : {}),
      ...(p.props && Object.keys(p.props).length > 0 ? { props: p.props } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function deserializeBlueprint(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }

  const list = Array.isArray(parsed) ? parsed : parsed?.parts;
  if (!Array.isArray(list)) {
    throw new Error('Blueprint must contain a "parts" array.');
  }

  const validParts = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    if (!getPartDef(item.type)) continue;
    const x = Number(item.x);
    const z = Number(item.z);
    const rotation = Number(item.rotation || 0);
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(rotation)) continue;

    validParts.push({
      id: typeof item.id === 'string' && item.id ? item.id : generatePartId(item.type),
      type: item.type,
      x,
      z,
      rotation,
      locked: Boolean(item.locked),
      props: item.props && typeof item.props === 'object' ? { ...item.props } : {},
    });
  }

  return {
    name: parsed?.name || 'Imported Contraption',
    parts: validParts,
  };
}
