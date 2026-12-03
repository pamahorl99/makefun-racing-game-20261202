// Track definitions and geometry for Ember Coast Grand Prix.
//
// A track is a closed loop: a list of control points the designer places, smoothed
// with a Catmull-Rom spline and sampled into a dense polyline. The race logic never
// touches the control points again; it works on the samples (position, heading,
// cumulative distance), which also give the racing line, the minimap and the
// kerb/grass rendering their shape.

import { TAU, clamp, wrapDistance } from './rng.js';

const SAMPLE_SPACING = 9;

/** Catmull-Rom interpolation of one segment of a closed control-point ring. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Sample a closed control-point ring into evenly spaced points with headings. */
function sampleLoop(points, spacing) {
  const n = points.length;
  const dense = [];
  const stepsPerSegment = 24;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s += 1) {
      dense.push(catmullRom(p0, p1, p2, p3, s / stepsPerSegment));
    }
  }
  // Walk the dense polyline and keep points ~spacing apart.
  const samples = [];
  let carry = 0;
  let prev = dense[0];
  for (let i = 1; i <= dense.length; i += 1) {
    const p = dense[i % dense.length];
    const dx = p[0] - prev[0];
    const dy = p[1] - prev[1];
    const seg = Math.hypot(dx, dy);
    if (seg === 0) continue;
    carry += seg;
    while (carry >= spacing) {
      const over = carry - spacing;
      const t = 1 - over / seg;
      samples.push([prev[0] + dx * t, prev[1] + dy * t]);
      carry -= spacing;
      prev = [prev[0] + dx * t, prev[1] + dy * t];
    }
    prev = p;
  }
  // Heading and cumulative distance per sample.
  const count = samples.length;
  let total = 0;
  const out = samples.map(([x, y]) => ({ x, y, angle: 0, dist: 0 }));
  for (let i = 0; i < count; i += 1) {
    const a = out[i];
    const b = out[(i + 1) % count];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (i > 0) total += Math.hypot(a.x - out[i - 1].x, a.y - out[i - 1].y);
    a.dist = total;
  }
  // Close the loop: the last sample's distance to the first.
  const loopLen = total + Math.hypot(out[0].x - out[count - 1].x, out[0].y - out[count - 1].y);
  return { samples: out, length: loopLen };
}

// Track roster: three original circuits, each with its own shape, width and look.
export const TRACKS = [
  {
    id: 'ember-coast',
    name: 'Ember Coast',
    tagline: 'Sunset sweepers along the cliff road',
    width: 118,
    sky: '#1d2b4a',
    grass: '#2e5d33',
    grassDark: '#274e2c',
    sand: '#c9a86a',
    controlPoints: [
      [420, 900], [700, 560], [1150, 420], [1650, 460], [2050, 620],
      [2280, 980], [2140, 1330], [1760, 1520], [1300, 1420], [950, 1560],
      [560, 1440], [330, 1180],
    ],
    decor: 'coast',
    difficulty: 'Fast sweepers — brake late, carry speed',
  },
  {
    id: 'cinder-canyon',
    name: 'Cinder Canyon',
    tagline: 'A snake of S-bends through the red rock',
    width: 104,
    sky: '#3a2430',
    grass: '#7a4a2e',
    grassDark: '#6b3f27',
    sand: '#b98a5a',
    controlPoints: [
      [500, 800], [900, 480], [1250, 760], [1600, 470], [1980, 800],
      [2150, 1150], [1750, 1380], [1450, 1100], [1050, 1420], [620, 1240],
    ],
    decor: 'canyon',
    difficulty: 'Twisty — rhythm and early braking win',
  },
  {
    id: 'harbor-lights',
    name: 'Harbor Lights',
    tagline: 'Hairpins and a chicane under the cranes',
    width: 112,
    sky: '#20263f',
    grass: '#33523a',
    grassDark: '#2b4631',
    sand: '#8fa3b5',
    controlPoints: [
      [450, 700], [900, 500], [1500, 520], [2050, 700], [2250, 1050],
      [1900, 1350], [1950, 1620], [1300, 1560], [900, 1300], [1250, 1080],
      [950, 900], [520, 1050],
    ],
    decor: 'harbor',
    difficulty: 'Technical — the hairpin decides the race',
  },
];

/** Build the runtime geometry for a track definition. */
export function buildTrack(def) {
  const { samples, length } = sampleLoop(def.controlPoints, SAMPLE_SPACING);
  const count = samples.length;
  // Curvature ahead: used by the AI to pick a corner speed. Sampled every ~45 px.
  const cornerSpeed = samples.map((s, i) => {
    const ahead = samples[(i + 5) % count];
    const behind = samples[(i - 5 + count) % count];
    let turn = Math.abs(((ahead.angle - behind.angle + Math.PI * 3) % TAU) - Math.PI);
    turn = Math.min(turn, Math.PI);
    // Sharp turn -> low target speed (px/s); gentle -> near top speed.
    const sharpness = clamp(turn / 0.9, 0, 1);
    return { angle: s.angle, sharpness };
  });
  return {
    def,
    samples,
    length,
    count,
    width: def.width,
    halfWidth: def.width / 2,
    cornerSpeed,
    /** Sample at an unwrapped distance along the loop. */
    at(distance) {
      const d = wrapDistance(distance, length);
      // Binary search on cumulative distance.
      let lo = 0;
      let hi = count - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (samples[mid].dist <= d) lo = mid;
        else hi = mid - 1;
      }
      const a = samples[lo];
      const b = samples[(lo + 1) % count];
      const segLen = (b.dist - a.dist + length) % length || 1;
      const t = clamp((d - a.dist) / segLen, 0, 1);
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        angle: a.angle,
        sharpness: cornerSpeed[lo].sharpness,
        index: lo,
      };
    },
    /**
     * Nearest sample to (x, y), searching a window around `hint` (the car's last
     * known index). Cars move continuously, so the window almost always holds the
     * answer; a full scan is the fallback when a car is teleported or reset.
     */
    nearest(x, y, hint) {
      const window = 60;
      let best = -1;
      let bestD = Infinity;
      const scan = (from, to) => {
        for (let i = from; i <= to; i += 1) {
          const s = samples[((i % count) + count) % count];
          const dx = s.x - x;
          const dy = s.y - y;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = ((i % count) + count) % count;
          }
        }
      };
      if (Number.isFinite(hint)) scan(hint - window, hint + window);
      else scan(0, count - 1);
      if (best < 0 || bestD > (this.halfWidth + 260) ** 2) {
        // Too far from the hint window (or no hint): fall back to a full scan.
        bestD = Infinity;
        scan(0, count - 1);
      }
      const s = samples[best];
      const dx = x - s.x;
      const dy = y - s.y;
      // Signed lateral offset from the centreline (+ = left of travel direction).
      const lateral = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle);
      return { index: best, dist: s.dist, lateral, gap: Math.sqrt(bestD) };
    },
  };
}
