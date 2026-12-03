// The track: a closed Catmull-Rom spline through the control points, resampled to
// even 8-unit steps so "distance along the track" is just an index. Every query a car
// needs — where am I on the track, how far off the centreline, what is the corner
// ahead — is answered from this table.
import { BAY, TRACK_HALF, TRACK_POINTS, TRACK_WIDTH } from './config.js';

/** Metres between resampled centreline points. */
const SPACING = 8;
/** How far either side of the last known sample a nearest-point search looks. */
const SEARCH_WINDOW = 48;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function insideBay(x, y) {
  const dx = (x - BAY.x) / BAY.rx;
  const dy = (y - BAY.y) / BAY.ry;
  return dx * dx + dy * dy < 1;
}

/** Build the sampled centreline once. Returns the track object every module shares. */
export function buildTrack() {
  const n = TRACK_POINTS.length;
  // Dense spline samples first, then walk them and emit a point every SPACING units.
  const dense = [];
  const DIV = 40;
  for (let i = 0; i < n; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    for (let k = 0; k < DIV; k += 1) dense.push(catmullRom(p0, p1, p2, p3, k / DIV));
  }
  const pts = [];
  let carry = 0;
  for (let i = 0; i < dense.length; i += 1) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    let seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (carry + seg >= SPACING) {
      const t = (SPACING - carry) / seg;
      const x = a[0] + (b[0] - a[0]) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      pts.push({ x, y, angle: 0, overWater: insideBay(x, y) });
      // Restart the walk from the emitted point.
      dense[i] = [x, y];
      seg = Math.hypot(b[0] - x, b[1] - y);
      carry = 0;
      // Recompute `a` for the next loop pass.
      a[0] = x;
      a[1] = y;
    }
    carry += seg;
  }
  const count = pts.length;
  for (let i = 0; i < count; i += 1) {
    const a = pts[(i - 1 + count) % count];
    const b = pts[(i + 1) % count];
    pts[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  // Curvature: heading change per unit, signed. |curv| above ~0.004 is a real corner.
  for (let i = 0; i < count; i += 1) {
    const a = pts[(i - 4 + count) % count];
    const b = pts[(i + 4) % count];
    let d = b.angle - a.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    pts[i].curv = d / (8 * SPACING);
  }
  return {
    pts,
    count,
    length: count * SPACING,
    spacing: SPACING,
    width: TRACK_WIDTH,
    half: TRACK_HALF,
  };
}

/** Wrap a distance into [0, length). */
export function wrapS(track, s) {
  let v = s % track.length;
  if (v < 0) v += track.length;
  return v;
}

/** Centreline point (with heading) at distance s along the track. */
export function pointAt(track, s) {
  const i = Math.floor(wrapS(track, s) / track.spacing) % track.count;
  return track.pts[i];
}

/**
 * Where (x, y) sits against the track: distance along it, signed metres off the
 * centreline (positive = left of the driving direction), and the sample index.
 * `hint` is the caller's last index, so the search stays local and cheap.
 */
export function locate(track, x, y, hint) {
  let best = -1;
  let bestD2 = Infinity;
  for (let k = -SEARCH_WINDOW; k <= SEARCH_WINDOW; k += 1) {
    const i = (((hint + k) % track.count) + track.count) % track.count;
    const p = track.pts[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const p = track.pts[best];
  // Signed lateral offset: cross product of the track direction and the offset.
  const dx = x - p.x;
  const dy = y - p.y;
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { index: best, s: best * track.spacing, lateral: dx * nx + dy * ny, dist: Math.sqrt(bestD2), point: p };
}

/** Heading change over the next `ahead` units from s: how sharp the corner ahead is. */
export function curvatureAhead(track, s, ahead) {
  const a = pointAt(track, s + ahead * 0.35).angle;
  const b = pointAt(track, s + ahead).angle;
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
