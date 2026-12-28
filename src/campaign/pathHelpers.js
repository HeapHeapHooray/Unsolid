import { DOMINO_SPACING } from '../parts/PartUtils.js';

let _seq = 1;
function mkId(prefix) {
  _seq += 1;
  return `${prefix}_${_seq}`;
}

/**
 * Generates an evenly spaced straight line of dominoes from (x1, z1) to (x2, z2).
 */
export function dominoLine(x1, z1, x2, z2, {
  type = 'domino',
  spacing = DOMINO_SPACING,
  locked = false,
  includeEnd = true,
  props = {},
} = {}) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.01) return [];
  const rot = Math.atan2(dx, dz);
  const count = Math.max(1, Math.round(dist / spacing));
  const out = [];
  const limit = includeEnd ? count : count - 1;
  for (let i = 0; i <= limit; i++) {
    const t = count === 0 ? 0 : i / count;
    out.push({
      id: mkId(type),
      type,
      x: Number((x1 + dx * t).toFixed(3)),
      z: Number((z1 + dz * t).toFixed(3)),
      rotation: Number(rot.toFixed(4)),
      locked,
      props: { ...props },
    });
  }
  return out;
}

/**
 * Generates a smooth arc of dominoes centered at (cx, cz) with radius r,
 * sweeping from startAngle to endAngle (0 = +X, PI/2 = +Z).
 */
export function dominoArc(cx, cz, radius, startAngle, endAngle, {
  type = 'domino',
  spacing = DOMINO_SPACING,
  locked = false,
  includeStart = true,
  includeEnd = true,
  props = {},
} = {}) {
  const arcLen = Math.abs(endAngle - startAngle) * radius;
  const steps = Math.max(2, Math.round(arcLen / spacing));
  const dir = endAngle >= startAngle ? 1 : -1;
  const out = [];
  for (let i = 0; i <= steps; i++) {
    if (i === 0 && !includeStart) continue;
    if (i === steps && !includeEnd) continue;
    const a = startAngle + ((endAngle - startAngle) * i) / steps;
    const x = cx + Math.cos(a) * radius;
    const z = cz + Math.sin(a) * radius;
    // Tangent along travel direction
    const tx = -Math.sin(a) * dir;
    const tz = Math.cos(a) * dir;
    const rot = Math.atan2(tx, tz);
    out.push({
      id: mkId(type),
      type,
      x: Number(x.toFixed(3)),
      z: Number(z.toFixed(3)),
      rotation: Number(rot.toFixed(4)),
      locked,
      props: { ...props },
    });
  }
  return out;
}

/**
 * Generates a smooth polyline with rounded corners (so domino waves turn cleanly!).
 */
export function dominoPath(points, {
  type = 'domino',
  spacing = DOMINO_SPACING,
  locked = false,
  props = {},
} = {}) {
  if (points.length < 2) return [];
  // Resample polyline at uniform arc-length intervals with subtle corner rounding
  const dense = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[i + 1];
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.max(2, Math.ceil(segLen / 0.12));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      dense.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
    }
  }
  dense.push(points[points.length - 1]);

  // Smooth interior points gently (Chaikin-style) so 90° turns curve gracefully for domino physics
  let smoothed = dense;
  for (let pass = 0; pass < 3; pass++) {
    const next = [smoothed[0]];
    for (let i = 1; i < smoothed.length - 1; i++) {
      next.push([
        smoothed[i - 1][0] * 0.25 + smoothed[i][0] * 0.5 + smoothed[i + 1][0] * 0.25,
        smoothed[i - 1][1] * 0.25 + smoothed[i][1] * 0.5 + smoothed[i + 1][1] * 0.25,
      ]);
    }
    next.push(smoothed[smoothed.length - 1]);
    smoothed = next;
  }

  // Sample at exact DOMINO_SPACING
  const sampled = [smoothed[0]];
  let accum = 0;
  for (let i = 1; i < smoothed.length; i++) {
    const prev = smoothed[i - 1];
    const cur = smoothed[i];
    const d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    accum += d;
    if (accum >= spacing) {
      sampled.push(cur);
      accum = 0;
    }
  }

  const out = [];
  for (let i = 0; i < sampled.length; i++) {
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    const rot = Math.atan2(next[0] - prev[0], next[1] - prev[1]);
    out.push({
      id: mkId(type),
      type,
      x: Number(sampled[i][0].toFixed(3)),
      z: Number(sampled[i][1].toFixed(3)),
      rotation: Number(rot.toFixed(4)),
      locked,
      props: { ...props },
    });
  }
  return out;
}

export function makePart(type, x, z, rotation = 0, { locked = false, props = {}, id = null } = {}) {
  return {
    id: id || mkId(type),
    type,
    x,
    z,
    rotation,
    locked,
    props: { ...props },
  };
}
