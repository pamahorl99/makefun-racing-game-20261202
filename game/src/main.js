// Ember Coast Grand Prix — main controller.
// Boot, game loop, keyboard/mouse input and the screen state machine
// (menu -> countdown -> racing -> results, with pause). The race itself lives
// in race.js, the drawing in render.js and screens.js.

import { CARS } from './cars.js';
import { TRACKS } from './tracks.js';
import { createRace, stepRace, playerRacer, TOTAL_LAPS } from './race.js';
import { buildTrackLayer, cameraFor, drawWorld, drawHud, Particles, KMH_PER_PX } from './render.js';
import { drawMenu, drawPause, drawResults, menuRegions, pointIn } from './screens.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { clamp } from './rng.js';

const VIEW_W = 1280;
const VIEW_H = 800;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = createAudio();
const particles = new Particles();

const app = {
  screen: 'menu', // menu | race | paused | results
  selection: { trackIndex: 0, carIndex: 0 },
  hover: null,
  race: null,
  layer: null,
  camera: null,
  frozen: false,
  resultsTimer: 0,
  fanfarePlayed: false,
  lastCount: 4,
};

const keys = new Set();
let mouse = { x: -1, y: -1 };

function newSeed() {
  return (Date.now() % 2147483647) >>> 0 || 7;
}

function beginRace(trackIndex, carIndex, seed) {
  const trackDef = TRACKS[trackIndex];
  app.race = createRace(trackDef, carIndex, seed ?? newSeed());
  app.layer = buildTrackLayer(app.race.track);
  app.camera = null;
  app.screen = 'race';
  app.resultsTimer = 0;
  app.fanfarePlayed = false;
  app.lastCount = 4;
  particles.list.length = 0;
}

function showMenu() {
  app.screen = 'menu';
  app.race = null;
  app.layer = null;
}

function freeze() {
  app.frozen = true;
}

app.beginRace = beginRace;
app.showMenu = showMenu;
app.freeze = freeze;

function readPlayerInput() {
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  return {
    throttle: up ? 1 : 0,
    brake: (down ? 1 : 0) || (keys.has('Space') ? 1 : 0),
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    handbrake: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

function drainEvents() {
  if (!app.race) return;
  for (const ev of app.race.events) {
    if (ev.type === 'lap' && ev.racer.isPlayer) audio.lapChime();
    if (ev.type === 'finish' && ev.racer.isPlayer) audio.finishFanfare();
    if (ev.type === 'scrape') audio.scrape();
  }
  app.race.events.length = 0;
}

function spawnRaceParticles(dt) {
  if (!app.race) return;
  for (const racer of app.race.racers) {
    const car = racer.car;
    if (car.speed < 60) continue;
    const bx = car.x - Math.cos(car.angle) * 22;
    const by = car.y - Math.sin(car.angle) * 22;
    if (car.offTrack) particles.spawnDust(bx, by);
    if (car.drifting) particles.spawnSmoke(bx, by);
    if (car.scraping) {
      const sx = car.x + -Math.sin(car.angle) * Math.sign(car.lateral) * 12;
      const sy = car.y + Math.cos(car.angle) * Math.sign(car.lateral) * 12;
      particles.spawnSparks(sx, sy);
    }
  }
}

function update(dt) {
  if (app.screen === 'race' && app.race && !app.frozen) {
    const race = app.race;
    // Countdown beeps.
    if (race.phase === 'countdown') {
      const n = Math.ceil(race.countdown);
      if (n !== app.lastCount && n >= 0) {
        app.lastCount = n;
        audio.countBeep(n <= 1);
      }
    }
    stepRace(race, readPlayerInput(), dt);
    drainEvents();
    spawnRaceParticles(dt);
    particles.update(dt);
    const player = playerRacer(race);
    audio.update(clamp(player.car.speed / 640, 0, 1), player.car.drifting, race.phase === 'racing');
    app.camera = cameraFor(player.car, VIEW_W, VIEW_H, dt, app.camera);
    if (race.phase === 'finished' && !app.fanfarePlayed) {
      app.fanfarePlayed = true;
      app.resultsTimer = 1.6;
    }
    if (app.resultsTimer > 0) {
      app.resultsTimer -= dt;
      if (app.resultsTimer <= 0) app.screen = 'results';
    }
  } else if (app.screen === 'results' || app.screen === 'paused') {
    particles.update(dt);
  }
}

function render() {
  if (app.screen === 'menu') {
    drawMenu(ctx, VIEW_W, VIEW_H, app.selection, app.hover);
    return;
  }
  if (!app.race || !app.layer) return;
  const player = playerRacer(app.race);
  if (!app.camera) app.camera = cameraFor(player.car, VIEW_W, VIEW_H, 1, null);
  drawWorld(ctx, app.race, app.layer, app.camera, particles);
  if (app.screen === 'race' || app.screen === 'paused') {
    drawHud(ctx, app.race, VIEW_W, VIEW_H, player.car.speed * KMH_PER_PX);
    if (app.screen === 'paused') drawPause(ctx, VIEW_W, VIEW_H);
  } else if (app.screen === 'results') {
    drawResults(ctx, VIEW_W, VIEW_H, app.race);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!app.frozen) update(dt);
  render();
  if (!app.frozen) requestAnimationFrame(frame);
}

// ---- Input ---------------------------------------------------------------

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

canvas.addEventListener('mousemove', (event) => {
  mouse = canvasPos(event);
  if (app.screen !== 'menu') {
    app.hover = null;
    return;
  }
  const regions = menuRegions(VIEW_W, VIEW_H);
  app.hover = null;
  for (const r of regions.tracks) {
    if (pointIn(r, mouse.x, mouse.y)) app.hover = { kind: 'track', index: r.index };
  }
  for (const r of regions.cars) {
    if (pointIn(r, mouse.x, mouse.y)) app.hover = { kind: 'car', index: r.index };
  }
  if (pointIn(regions.start, mouse.x, mouse.y)) app.hover = { kind: 'start' };
});

canvas.addEventListener('click', (event) => {
  audio.unlock();
  if (app.screen !== 'menu') return;
  const p = canvasPos(event);
  const regions = menuRegions(VIEW_W, VIEW_H);
  for (const r of regions.tracks) {
    if (pointIn(r, p.x, p.y)) {
      app.selection.trackIndex = r.index;
      return;
    }
  }
  for (const r of regions.cars) {
    if (pointIn(r, p.x, p.y)) {
      app.selection.carIndex = r.index;
      return;
    }
  }
  if (pointIn(regions.start, p.x, p.y)) {
    beginRace(app.selection.trackIndex, app.selection.carIndex);
  }
});

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  audio.unlock();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'KeyM') {
    audio.toggleMute();
    return;
  }
  if (app.screen === 'menu') {
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      const d = event.code === 'ArrowLeft' ? -1 : 1;
      app.selection.trackIndex = (app.selection.trackIndex + d + TRACKS.length) % TRACKS.length;
    }
    if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
      const d = event.code === 'ArrowUp' ? -1 : 1;
      app.selection.carIndex = (app.selection.carIndex + d + CARS.length) % CARS.length;
    }
    if (event.code === 'Enter') beginRace(app.selection.trackIndex, app.selection.carIndex);
    return;
  }
  if (event.code === 'KeyP' && (app.screen === 'race' || app.screen === 'paused')) {
    app.screen = app.screen === 'race' ? 'paused' : 'race';
    return;
  }
  if (event.code === 'KeyR' && app.screen !== 'menu') {
    beginRace(app.selection.trackIndex, app.selection.carIndex);
    return;
  }
  if (event.code === 'Escape') {
    showMenu();
  }
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

// ---- Boot ----------------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  app.screen = stageShot(shot, app);
  render();
} else {
  requestAnimationFrame(frame);
}
