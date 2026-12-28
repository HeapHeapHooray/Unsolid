const DEFAULT_SPACING = 0.48;

let _seq = 1;
function mkId(prefix) {
  _seq += 1;
  return `${prefix}_${_seq}`;
}

function sampleDenseCurve(curve, {
  type = 'domino',
  spacing = DEFAULT_SPACING,
  locked = false,
  includeStart = true,
  includeEnd = true,
  props = {},
} = {}) {
  const cumLen = [0];
  for (let i = 1; i < curve.length; i++) {
    const d = Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]);
    cumLen.push(cumLen[i - 1] + d);
  }
  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 0.001) return [];

  // Prevent overlapping double-spawns on very short spans
  if (totalLen < spacing * 0.68) {
    const pStart = curve[0];
    const pEnd = curve[curve.length - 1];
    const mx = (pStart[0] + pEnd[0]) / 2;
    const mz = (pStart[1] + pEnd[1]) / 2;
    const rot = Math.atan2(pEnd[0] - pStart[0], pEnd[1] - pStart[1]);
    return [{
      id: mkId(type),
      type,
      x: Number(mx.toFixed(3)),
      z: Number(mz.toFixed(3)),
      rotation: Number(rot.toFixed(4)),
      locked,
      props: { ...props },
    }];
  }

  function sampleAt(dist) {
    const clamped = Math.max(0, Math.min(totalLen, dist));
    let lo = 0;
    let hi = cumLen.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= clamped) lo = mid;
      else hi = mid;
    }
    const segLen = cumLen[hi] - cumLen[lo];
    const t = segLen > 1e-6 ? (clamped - cumLen[lo]) / segLen : 0;
    return [
      curve[lo][0] + (curve[hi][0] - curve[lo][0]) * t,
      curve[lo][1] + (curve[hi][1] - curve[lo][1]) * t,
    ];
  }

  const count = Math.max(1, Math.round(totalLen / spacing));
  const out = [];
  const startIdx = includeStart ? 0 : 1;
  const endIdx = includeEnd ? count : count - 1;

  for (let i = startIdx; i <= endIdx; i++) {
    const s = (i / count) * totalLen;
    const p = sampleAt(s);
    const pBack = sampleAt(Math.max(0, s - 0.12));
    const pFwd = sampleAt(Math.min(totalLen, s + 0.12));
    const rot = Math.atan2(pFwd[0] - pBack[0], pFwd[1] - pBack[1]);

    out.push({
      id: mkId(type),
      type,
      x: Number(p[0].toFixed(3)),
      z: Number(p[1].toFixed(3)),
      rotation: Number(rot.toFixed(4)),
      locked,
      props: { ...props },
    });
  }
  return out;
}

/**
 * Generates an evenly spaced straight line of dominoes from (x1, z1) to (x2, z2).
 */
export function dominoLine(x1, z1, x2, z2, opts = {}) {
  return sampleDenseCurve([[x1, z1], [x2, z2]], opts);
}

/**
 * Generates a smooth cubic Bezier S-curve of dominoes from p0 to p3 with control handles p1, p2.
 */
export function dominoBezier(p0, p1, p2, p3, opts = {}) {
  const curve = [];
  const steps = 80;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const z = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    curve.push([x, z]);
  }
  return sampleDenseCurve(curve, opts);
}

/**
 * Generates a smooth polyline with true constant-curvature circular-arc corner fillets
 * so domino waves take every 90-degree turn cleanly (<= 20 deg/step) and hit exact endpoints!
 */
export function dominoPath(points, {
  filletRadius = 1.8,
  ...rest
} = {}) {
  if (!points || points.length < 2) return [];
  const n = points.length;
  const curve = [points[0]];

  for (let i = 1; i < n - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    let u1x = prev[0] - curr[0];
    let u1z = prev[1] - curr[1];
    const len1 = Math.hypot(u1x, u1z);

    let u2x = next[0] - curr[0];
    let u2z = next[1] - curr[1];
    const len2 = Math.hypot(u2x, u2z);

    if (len1 < 0.01 || len2 < 0.01) continue;
    u1x /= len1;
    u1z /= len1;
    u2x /= len2;
    u2z /= len2;

    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z));
    const angle = Math.acos(dot);
    if (angle > Math.PI - 0.05) {
      curve.push(curr);
      continue;
    }

    const halfAng = angle / 2;
    const lim1 = len1 * (i === 1 ? 0.88 : 0.48);
    const lim2 = len2 * (i === n - 2 ? 0.88 : 0.48);
    const maxD = Math.min(lim1, lim2);
    const R = Math.min(filletRadius, maxD * Math.tan(halfAng));
    const d = R / Math.tan(halfAng);

    const pA = [curr[0] + u1x * d, curr[1] + u1z * d];
    const pB = [curr[0] + u2x * d, curr[1] + u2z * d];

    const bx = u1x + u2x;
    const bz = u1z + u2z;
    const bLen = Math.hypot(bx, bz);
    if (bLen < 1e-5) {
      curve.push(curr);
      continue;
    }

    const cx = curr[0] + (bx / bLen) * (R / Math.sin(halfAng));
    const cz = curr[1] + (bz / bLen) * (R / Math.sin(halfAng));
    const a1 = Math.atan2(pA[1] - cz, pA[0] - cx);
    const a2 = Math.atan2(pB[1] - cz, pB[0] - cx);
    const da = ((a2 - a1 + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

    const arcSteps = 18;
    for (let s = 0; s <= arcSteps; s++) {
      const a = a1 + da * (s / arcSteps);
      curve.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]);
    }
  }

  curve.push(points[n - 1]);
  return sampleDenseCurve(curve, rest);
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
