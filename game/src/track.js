// Ember Circuit — the Cinder Loop track.
// One job: turn the control points into a sampled racing line and answer every
// question the physics, AI and renderer ask about it: where is the road, how far
// along the lap is a point, where is the start line, where are the boost pads.

import { TRACK_POINTS, TRACK_SAMPLES, TRACK_WIDTH, BOOST_SPOTS, clamp } from './config.js';

// Closed Catmull-Rom spline through the control points.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function sampleSpline(points, count) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < count; i += 1) {
    const u = (i / count) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = points[(seg - 1 + n) % n], p1 = points[seg];
    const p2 = points[(seg + 1) % n], p3 = points[(seg + 2) % n];
    out.push(catmullRom(p0, p1, p2, p3, t));
  }
  return out;
}

// Evenly re-space the samples so progress is measured in metres, not in spline
// parameter: lap fractions, AI lookahead and the minimap all read true distance.
function resampleEven(points, count) {
  const cum = [0];
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1], b = points[i % points.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[points.length];
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const target = (i / count) * total;
    let lo = 0;
    while (lo < points.length - 1 && cum[lo + 1] < target) lo += 1;
    const segLen = cum[lo + 1] - cum[lo] || 1;
    const f = (target - cum[lo]) / segLen;
    const a = points[lo], b = points[(lo + 1) % points.length];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return { samples: out, length: total };
}

const raw = sampleSpline(TRACK_POINTS, TRACK_SAMPLES * 2);
const { samples, length } = resampleEven(raw, TRACK_SAMPLES);

// Heading of the racing line at each sample, from its neighbours.
const headings = samples.map((_, i) => {
  const a = samples[(i - 2 + TRACK_SAMPLES) % TRACK_SAMPLES];
  const b = samples[(i + 2) % TRACK_SAMPLES];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
});

// Curvature ahead of a sample, as the largest heading change in the next stretch:
// the AI brakes on this, and the renderer paints the corner chevrons from it.
const curvature = samples.map((_, i) => {
  let max = 0;
  for (let k = 1; k <= 40; k += 1) {
    const d = Math.abs(((headings[(i + k) % TRACK_SAMPLES] - headings[i] + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (d > max) max = d;
  }
  return max;
});

export const track = {
  samples,
  headings,
  curvature,
  length,
  count: TRACK_SAMPLES,
  halfWidth: TRACK_WIDTH / 2,
  // Boost pads: centre sample + world position, laid on the racing line.
  boosts: BOOST_SPOTS.map((frac) => {
    const i = Math.floor(frac * TRACK_SAMPLES) % TRACK_SAMPLES;
    return { index: i, x: samples[i][0], y: samples[i][1], angle: headings[i], radius: 46 };
  }),
};

// Nearest sample to a world point. A coarse grid keeps this cheap: the samples are
// bucketed into 200-unit cells and only nearby cells are scanned.
const CELL = 200;
const grid = new Map();
samples.forEach((p, i) => {
  const key = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
  if (!grid.has(key)) grid.set(key, []);
  grid.get(key).push(i);
});

export function nearestSample(x, y) {
  const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  let best = 0, bestD = Infinity;
  for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
    for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
      const cell = grid.get(`${gx},${gy}`);
      if (!cell) continue;
      for (const i of cell) {
        const dx = samples[i][0] - x, dy = samples[i][1] - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed lateral offset from the racing line: positive is to the left of travel.
export function lateralOffset(x, y, index) {
  const s = samples[index], h = headings[index];
  const dx = x - s[0], dy = y - s[1];
  return -Math.sin(h) * dx + Math.cos(h) * dy;
}

export function pointAt(index, lateral) {
  const i = ((Math.round(index) % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES;
  const s = samples[i], h = headings[i];
  return { x: s[0] + -Math.sin(h) * lateral, y: s[1] + Math.cos(h) * lateral, angle: h };
}

// How far along the lap (0..1) a sample index is.
export function lapFraction(index) {
  return ((index % TRACK_SAMPLES) + TRACK_SAMPLES) % TRACK_SAMPLES / TRACK_SAMPLES;
}

// Forward progress between two sample indices, in samples, handling the wrap.
export function progressDelta(from, to) {
  let d = (to - from) % TRACK_SAMPLES;
  if (d < -TRACK_SAMPLES / 2) d += TRACK_SAMPLES;
  if (d > TRACK_SAMPLES / 2) d -= TRACK_SAMPLES;
  return d;
}

export function clampToTrack(x, y) {
  const n = nearestSample(x, y);
  const lat = clamp(lateralOffset(x, y, n.index), -track.halfWidth + 14, track.halfWidth - 14);
  return pointAt(n.index, lat);
}
