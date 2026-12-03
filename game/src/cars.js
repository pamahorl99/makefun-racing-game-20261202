// Cars and arcade driving physics for Ember Coast Grand Prix.
//
// Four original cars, each with its own silhouette and handling character:
// top speed, acceleration, grip (how hard the car holds a line) and drift
// (how much it slides when the handbrake is pulled). The physics is a simple
// velocity-vector model: engine and brake forces act along the nose, steering
// rotates the nose, and lateral grip bleeds off sideways slide — low grip
// cars drift wide, high grip cars stick.

import { clamp, TAU } from './rng.js';

// Speeds are px/s in world space; 1 px ≈ 0.12 m, so 700 px/s reads as ~300 km/h
// on the HUD after the display scale in render.js.
export const CARS = [
  {
    id: 'vortex',
    name: 'Vortex GT',
    tagline: 'Balanced all-rounder',
    color: '#e8442e',
    dark: '#8f1d12',
    accent: '#ffd23e',
    topSpeed: 640,
    accel: 430,
    brake: 760,
    grip: 7.5,
    drift: 1.0,
    steer: 2.5,
    body: 'gt',
  },
  {
    id: 'comet',
    name: 'Comet RS',
    tagline: 'Fastest top speed',
    color: '#f5b81d',
    dark: '#9a6d05',
    accent: '#22242e',
    topSpeed: 715,
    accel: 390,
    brake: 700,
    grip: 5.8,
    drift: 1.25,
    steer: 2.35,
    body: 'dart',
  },
  {
    id: 'badger',
    name: 'Badger Rally',
    tagline: 'Hard launcher',
    color: '#2fae5f',
    dark: '#14663a',
    accent: '#e8f5e9',
    topSpeed: 590,
    accel: 520,
    brake: 820,
    grip: 8.6,
    drift: 0.85,
    steer: 2.7,
    body: 'rally',
  },
  {
    id: 'falcon',
    name: 'Falcon S',
    tagline: 'Maximum grip',
    color: '#7a5cff',
    dark: '#3d22a8',
    accent: '#bfe9ff',
    topSpeed: 615,
    accel: 450,
    brake: 780,
    grip: 10.5,
    drift: 0.7,
    steer: 2.9,
    body: 'wedge',
  },
];

// AI rival drivers: name, colour, skill (target-speed multiplier) and nerve
// (how late they brake). The player picks a car; the five rivals fill the grid.
export const RIVALS = [
  { name: 'Mara Voss', color: '#ff7ab8', dark: '#8f2c5c', skill: 0.985, nerve: 0.92, body: 'gt' },
  { name: 'Juno Park', color: '#3ec6e8', dark: '#146a80', skill: 0.965, nerve: 0.85, body: 'dart' },
  { name: 'Theo Lindt', color: '#ff9a3d', dark: '#8a4a08', skill: 0.95, nerve: 0.8, body: 'wedge' },
  { name: 'Aya Benali', color: '#c9f24b', dark: '#5d7a10', skill: 0.935, nerve: 0.78, body: 'rally' },
  { name: 'Rex Dalton', color: '#e8e8e8', dark: '#6d6d6d', skill: 0.92, nerve: 0.7, body: 'gt' },
];

/** A fresh car state on the grid. `angle` faces along the track. */
export function makeCarState(spec, x, y, angle) {
  return {
    spec,
    x,
    y,
    angle,
    vx: 0,
    vy: 0,
    // Track progress bookkeeping, filled in by race.js.
    trackIndex: 0,
    trackDist: 0,
    lateral: 0,
    offTrack: false,
    drifting: false,
    scraping: false,
    speed: 0,
  };
}

/**
 * One physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1,
 * handbrake bool }. `surface` is 'road' | 'off' (grass/dirt). Returns nothing;
 * mutates the car in place.
 */
export function stepCar(car, input, dt, surface) {
  const spec = car.spec;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let vF = car.vx * fx + car.vy * fy;
  let vL = car.vx * rx + car.vy * ry;

  const off = surface === 'off';
  const grip = spec.grip * (off ? 0.45 : 1) * (input.handbrake ? 0.32 : 1);
  const top = spec.topSpeed * (off ? 0.52 : 1);

  // Engine: strong at low speed, fading to nothing at top speed.
  if (input.throttle > 0 && vF < top) {
    const pull = 1 - Math.max(0, vF) / top;
    vF += spec.accel * input.throttle * (0.35 + 0.65 * pull) * dt;
  }
  // Brake, or reverse gently once stopped.
  if (input.brake > 0) {
    if (vF > 12) vF -= spec.brake * input.brake * dt;
    else vF -= 190 * input.brake * dt; // reverse
    if (vF < -130) vF = -130;
  }
  // Rolling drag and off-road drag.
  const drag = off ? 1.15 : 0.22;
  vF *= Math.exp(-drag * dt);
  vL *= Math.exp(-drag * dt * 0.4);

  // Steering: sharper at low speed, and it bites less the faster the car slides.
  const speedFactor = clamp(Math.abs(vF) / 260, 0, 1);
  const steerAuthority = spec.steer * (1.25 - 0.75 * speedFactor);
  const slidePenalty = clamp(1 - Math.abs(vL) / 320, 0.35, 1);
  const dir = vF >= 0 ? 1 : -1;
  car.angle += input.steer * steerAuthority * slidePenalty * dir * dt * (0.35 + 0.65 * speedFactor);
  car.angle = ((car.angle % TAU) + TAU) % TAU;

  // Lateral grip bleeds off sideways velocity; low grip keeps the slide alive.
  vL *= Math.exp(-grip * dt);
  car.drifting = Math.abs(vL) > 95 && Math.abs(vF) > 180;

  // Recompose the velocity vector from the (possibly rotated) frame.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  car.vx = nfx * vF + nrx * vL;
  car.vy = nfy * vF + nry * vL;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
}
