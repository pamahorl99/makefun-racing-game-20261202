// Rendering for Ember Coast Grand Prix: the track is pre-painted once onto an
// offscreen canvas (grass, kerbs, start line, scenery), then each frame draws
// that layer under the cars, particles and HUD. All art is drawn in code — no
// image files — so every car silhouette and track shape is original.

import { clamp, formatTime, makeRng, ordinal, TAU } from './rng.js';
import { TOTAL_LAPS } from './race.js';

const KMH_PER_PX = 0.45; // display scale: 640 px/s reads as ~288 km/h

// ---------------------------------------------------------------------------
// Track layer (pre-rendered once per track)
// ---------------------------------------------------------------------------

export function buildTrackLayer(track) {
  const samples = track.samples;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }
  const pad = 260;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;
  const w = Math.ceil(maxX - minX);
  const h = Math.ceil(maxY - minY);
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const g = layer.getContext('2d');
  const def = track.def;
  const rng = makeRng(1234 + track.def.controlPoints.length);

  // Grass with mown patches.
  g.fillStyle = def.grass;
  g.fillRect(0, 0, w, h);
  g.fillStyle = def.grassDark;
  for (let i = 0; i < 90; i += 1) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const r = rng.range(40, 170);
    g.beginPath();
    g.ellipse(x, y, r, r * 0.62, rng.range(0, Math.PI), 0, TAU);
    g.fill();
  }

  const path = () => {
    g.beginPath();
    g.moveTo(samples[0].x - minX, samples[0].y - minY);
    for (let i = 1; i < samples.length; i += 1) g.lineTo(samples[i].x - minX, samples[i].y - minY);
    g.closePath();
  };

  // Scenery per track, painted under the asphalt.
  if (def.decor === 'coast') {
    // Sea along the top edge and a sandy beach strip.
    const sea = g.createLinearGradient(0, 0, 0, 260);
    sea.addColorStop(0, '#1c5d7a');
    sea.addColorStop(1, '#2a7d9e');
    g.fillStyle = sea;
    g.fillRect(0, 0, w, 210);
    g.fillStyle = def.sand;
    g.fillRect(0, 210, w, 46);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 26; i += 1) {
      const x = rng.range(0, w);
      g.fillRect(x, rng.range(10, 190), rng.range(24, 90), 3);
    }
  } else if (def.decor === 'canyon') {
    g.fillStyle = '#8a5a34';
    for (let i = 0; i < 26; i += 1) {
      const x = rng.range(0, w);
      const y = rng.range(0, h);
      const r = rng.range(26, 90);
      g.beginPath();
      g.ellipse(x, y, r, r * 0.7, rng.range(0, Math.PI), 0, TAU);
      g.fill();
    }
  } else {
    // Harbor: concrete aprons and stacked containers.
    g.fillStyle = '#5d6b78';
    for (let i = 0; i < 8; i += 1) g.fillRect(rng.range(0, w - 200), rng.range(0, h - 120), 190, 110);
    const cols = ['#c65a3a', '#3a7dc6', '#c6a13a', '#4a9e5f'];
    for (let i = 0; i < 30; i += 1) {
      g.fillStyle = cols[i % cols.length];
      g.fillRect(rng.range(0, w - 60), rng.range(0, h - 30), 56, 26);
    }
  }

  // Trees (kept clear of the asphalt by a distance check, and off the sea).
  for (let i = 0; i < 130; i += 1) {
    const x = rng.range(30, w - 30);
    const y = rng.range(30, h - 30);
    if (def.decor === 'coast' && y < 270) continue;
    let near = false;
    for (let s = 0; s < samples.length; s += 12) {
      const dx = samples[s].x - minX - x;
      const dy = samples[s].y - minY - y;
      if (dx * dx + dy * dy < (track.halfWidth + 34) ** 2) { near = true; break; }
    }
    if (near) continue;
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.arc(x + 5, y + 6, 13, 0, TAU);
    g.fill();
    g.fillStyle = def.decor === 'canyon' ? '#4a7a2e' : '#1f6b2a';
    g.beginPath();
    g.arc(x, y, 13, 0, TAU);
    g.fill();
    g.fillStyle = '#2f8f3e';
    g.beginPath();
    g.arc(x - 4, y - 4, 8, 0, TAU);
    g.fill();
  }

  // Kerbs: red/white dashes straddling the asphalt edge.
  g.lineJoin = 'round';
  g.lineCap = 'round';
  path();
  g.strokeStyle = '#d8402e';
  g.lineWidth = track.width + 12;
  g.setLineDash([30, 30]);
  g.stroke();
  path();
  g.strokeStyle = '#f2ede2';
  g.lineWidth = track.width + 12;
  g.setLineDash([30, 30]);
  g.lineDashOffset = 30;
  g.stroke();
  g.setLineDash([]);

  // Asphalt.
  path();
  g.strokeStyle = '#3c414d';
  g.lineWidth = track.width;
  g.stroke();
  path();
  g.strokeStyle = '#454b59';
  g.lineWidth = track.width - 16;
  g.stroke();
  // Centre dashed line.
  path();
  g.strokeStyle = 'rgba(240,240,230,0.55)';
  g.lineWidth = 4;
  g.setLineDash([26, 34]);
  g.stroke();
  g.setLineDash([]);
  // Edge lines.
  path();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.stroke();

  // Start/finish: a checkered band across the track at distance 0.
  const start = track.at(0);
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const hw = track.halfWidth - 2;
  const cell = 11;
  for (let row = -2; row < 2; row += 1) {
    for (let col = 0; col < Math.floor((hw * 2) / cell); col += 1) {
      const across = -hw + col * cell;
      const along = row * cell;
      g.fillStyle = (row + col) % 2 === 0 ? '#111' : '#f5f5f5';
      const cx = start.x + Math.cos(start.angle) * along + nx * across - minX;
      const cy = start.y + Math.sin(start.angle) * along + ny * across - minY;
      g.save();
      g.translate(cx, cy);
      g.rotate(start.angle);
      g.fillRect(0, 0, cell, cell);
      g.restore();
    }
  }

  return { canvas: layer, minX, minY, w, h };
}

// ---------------------------------------------------------------------------
// Particles: dust, sparks and tyre smoke
// ---------------------------------------------------------------------------

export class Particles {
  constructor() {
    this.list = [];
  }

  spawnDust(x, y) {
    if (this.list.length > 320) return;
    this.list.push({ kind: 'dust', x, y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life: 0.7, max: 0.7, size: 9 + Math.random() * 8 });
  }

  spawnSparks(x, y) {
    if (this.list.length > 320) return;
    for (let i = 0; i < 3; i += 1) {
      this.list.push({ kind: 'spark', x, y, vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260, life: 0.35, max: 0.35, size: 2 + Math.random() * 2 });
    }
  }

  spawnSmoke(x, y) {
    if (this.list.length > 320) return;
    this.list.push({ kind: 'smoke', x, y, vx: (Math.random() - 0.5) * 24, vy: (Math.random() - 0.5) * 24, life: 0.9, max: 0.9, size: 7 + Math.random() * 6 });
  }

  update(dt) {
    for (const p of this.list) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += dt * 14;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }

  draw(g) {
    for (const p of this.list) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.kind === 'spark') {
        g.fillStyle = `rgba(255,${180 + Math.floor(60 * a)},40,${a})`;
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.kind === 'smoke') {
        g.fillStyle = `rgba(220,220,220,${a * 0.45})`;
        g.beginPath();
        g.arc(p.x, p.y, p.size, 0, TAU);
        g.fill();
      } else {
        g.fillStyle = `rgba(190,170,130,${a * 0.5})`;
        g.beginPath();
        g.arc(p.x, p.y, p.size, 0, TAU);
        g.fill();
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Draw one car top-down, facing +x before rotation. Body shapes differ per car. */
export function drawCar(g, car) {
  const spec = car.spec;
  g.save();
  g.translate(car.x, car.y);
  // Soft shadow.
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(3, 4, 24, 13, 0, 0, TAU);
  g.fill();
  g.rotate(car.angle);
  // Wheels.
  g.fillStyle = '#14161a';
  const wheelY = spec.body === 'rally' ? 12 : 11;
  g.fillRect(-15, -wheelY - 3, 11, 6);
  g.fillRect(-15, wheelY - 3, 11, 6);
  g.fillRect(12, -wheelY - 3, 11, 6);
  g.fillRect(12, wheelY - 3, 11, 6);
  // Body silhouette per car type.
  g.fillStyle = spec.color;
  g.strokeStyle = spec.dark;
  g.lineWidth = 2;
  if (spec.body === 'dart') {
    g.beginPath();
    g.moveTo(26, 0);
    g.lineTo(12, -10);
    g.lineTo(-20, -11);
    g.lineTo(-24, -7);
    g.lineTo(-24, 7);
    g.lineTo(-20, 11);
    g.lineTo(12, 10);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (spec.body === 'wedge') {
    g.beginPath();
    g.moveTo(25, -4);
    g.lineTo(25, 4);
    g.lineTo(-22, 12);
    g.lineTo(-25, 8);
    g.lineTo(-25, -8);
    g.lineTo(-22, -12);
    g.closePath();
    g.fill();
    g.stroke();
  } else if (spec.body === 'rally') {
    roundRect(g, -24, -12, 48, 24, 5);
    g.fill();
    g.stroke();
  } else {
    roundRect(g, -23, -11, 46, 22, 9);
    g.fill();
    g.stroke();
  }
  // Cabin / windshield.
  g.fillStyle = '#1b2432';
  if (spec.body === 'dart') {
    g.beginPath();
    g.moveTo(8, -7);
    g.lineTo(-6, -8);
    g.lineTo(-10, 0);
    g.lineTo(-6, 8);
    g.lineTo(8, 7);
    g.closePath();
    g.fill();
  } else {
    roundRect(g, -6, -8, 16, 16, 4);
    g.fill();
  }
  // Accent stripe and spoiler.
  g.fillStyle = spec.accent;
  g.fillRect(-22, -2, 42, 4);
  g.fillStyle = spec.dark;
  g.fillRect(-26, -12, 4, 24);
  // Headlights.
  g.fillStyle = '#fff6c9';
  g.fillRect(22, -8, 3, 4);
  g.fillRect(22, 4, 3, 4);
  g.restore();

  // Player marker.
  if (car.spec.isPlayer) {
    g.save();
    g.translate(car.x, car.y - 30);
    g.fillStyle = '#ffd23e';
    g.beginPath();
    g.moveTo(0, 8);
    g.lineTo(-7, -4);
    g.lineTo(7, -4);
    g.closePath();
    g.fill();
    g.restore();
  }
}

// ---------------------------------------------------------------------------
// Camera + world frame
// ---------------------------------------------------------------------------

export function cameraFor(player, viewW, viewH, dt, prev) {
  const speedNorm = clamp(player.speed / 640, 0, 1);
  const zoom = 0.92 - speedNorm * 0.22;
  const tx = player.x;
  const ty = player.y;
  const k = prev ? 1 - Math.exp(-6 * dt) : 1;
  const cx = prev ? prev.cx + (tx - prev.cx) * k : tx;
  const cy = prev ? prev.cy + (ty - prev.cy) * k : ty;
  return { cx, cy, zoom, w: viewW, h: viewH };
}

export function drawWorld(g, race, layer, camera, particles) {
  const { cx, cy, zoom, w, h } = camera;
  g.save();
  g.clearRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.scale(zoom, zoom);
  g.translate(-cx, -cy);
  g.drawImage(layer.canvas, layer.minX, layer.minY);
  particles.draw(g);
  // Draw back-to-front by progress so nearer cars overlap correctly (stable order).
  const sorted = [...race.racers].sort((a, b) => a.car.y - b.car.y);
  for (const racer of sorted) drawCar(g, racer.car);
  g.restore();
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(12,16,26,0.72)';
  roundRect(g, x, y, w, h, 10);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 1;
  g.stroke();
}

export function drawHud(g, race, viewW, viewH, speedKmh) {
  const player = race.racers.find((r) => r.isPlayer);
  const car = player.car;
  const lap = Math.min(player.lap, TOTAL_LAPS);
  const pos = player.position;

  // Top-left: lap + position.
  panel(g, 16, 16, 210, 92);
  g.fillStyle = '#ffd23e';
  g.font = '800 30px system-ui, sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(ordinal(pos), 30, 50);
  g.fillStyle = '#ffffff';
  g.font = '700 17px system-ui, sans-serif';
  g.fillText(`LAP ${lap} / ${TOTAL_LAPS}`, 30, 78);
  g.fillStyle = '#9fb4c8';
  g.font = '600 13px system-ui, sans-serif';
  g.fillText(trackName(race), 108, 50);

  // Top-right: times.
  panel(g, viewW - 246, 16, 230, 92);
  g.fillStyle = '#9fb4c8';
  g.font = '600 12px system-ui, sans-serif';
  g.fillText('TIME', viewW - 232, 38);
  g.fillStyle = '#ffffff';
  g.font = '700 17px system-ui, sans-serif';
  g.fillText(formatTime(race.time), viewW - 232, 60);
  g.fillStyle = '#9fb4c8';
  g.font = '600 12px system-ui, sans-serif';
  g.fillText(`BEST  ${formatTime(player.bestLap)}`, viewW - 232, 84);
  const last = player.lapTimes[player.lapTimes.length - 1];
  if (last !== undefined) {
    g.fillText(`LAST  ${formatTime(last)}`, viewW - 132, 84);
  }

  // Position tower (right edge).
  const towerX = viewW - 196;
  const towerY = 124;
  panel(g, towerX, towerY, 180, 6 * 26 + 18);
  const ordered = [...race.racers].sort((a, b) => a.position - b.position);
  ordered.forEach((r, i) => {
    const y = towerY + 22 + i * 26;
    g.fillStyle = r.spec.color;
    g.fillRect(towerX + 10, y - 9, 12, 12);
    g.fillStyle = r.isPlayer ? '#ffd23e' : '#ffffff';
    g.font = r.isPlayer ? '800 14px system-ui, sans-serif' : '600 14px system-ui, sans-serif';
    g.fillText(`${i + 1}`, towerX + 30, y + 2);
    g.fillStyle = r.isPlayer ? '#ffd23e' : '#dbe6f2';
    g.fillText(r.spec.name, towerX + 52, y + 2);
  });

  // Bottom-right: speed.
  panel(g, viewW - 216, viewH - 96, 200, 80);
  g.fillStyle = '#ffffff';
  g.font = '800 40px system-ui, sans-serif';
  g.textAlign = 'right';
  g.fillText(String(Math.round(speedKmh)), viewW - 66, viewH - 40);
  g.fillStyle = '#9fb4c8';
  g.font = '700 14px system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText('km/h', viewW - 58, viewH - 40);
  const speedNorm = clamp(car.speed / 640, 0, 1);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(g, viewW - 200, viewH - 30, 168, 8, 4);
  g.fill();
  g.fillStyle = speedNorm > 0.85 ? '#ff5a3c' : '#ffd23e';
  roundRect(g, viewW - 200, viewH - 30, 168 * speedNorm, 8, 4);
  g.fill();

  // Bottom-left: minimap.
  drawMinimap(g, race, 16, viewH - 156, 200, 140);

  // Centre messages.
  if (race.phase === 'countdown') {
    const n = Math.ceil(race.countdown);
    g.fillStyle = n <= 1 ? '#7CFC66' : '#ffffff';
    g.font = '800 110px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(n <= 0 ? 'GO!' : String(n), viewW / 2, viewH / 2 - 40);
  } else if (race.phase === 'racing' && player.wrongWayTime > 0.6) {
    g.fillStyle = Math.floor(performance.now() / 300) % 2 === 0 ? '#ff4b3e' : '#ffffff';
    g.font = '800 44px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('WRONG WAY!', viewW / 2, 150);
  } else if (race.message && race.messageTime > 0) {
    g.fillStyle = '#ffd23e';
    g.font = '800 52px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(race.message, viewW / 2, 150);
  }
  g.textAlign = 'left';

  // Speed streaks at high speed.
  if (speedNorm > 0.78) {
    const a = (speedNorm - 0.78) * 1.6;
    g.strokeStyle = `rgba(255,255,255,${a * 0.5})`;
    g.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      const y = ((i * 137 + Math.floor(performance.now() / 16) * 30) % (viewH + 120)) - 60;
      g.beginPath();
      g.moveTo(8, y);
      g.lineTo(52, y - 8);
      g.stroke();
      g.beginPath();
      g.moveTo(viewW - 8, y + 40);
      g.lineTo(viewW - 52, y + 32);
      g.stroke();
    }
  }
}

function trackName(race) {
  return race.trackDef.name.toUpperCase();
}

function drawMinimap(g, race, x, y, w, h) {
  panel(g, x, y, w, h);
  const samples = race.track.samples;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }
  const scale = Math.min((w - 24) / (maxX - minX), (h - 24) / (maxY - minY));
  const ox = x + 12 + ((w - 24) - (maxX - minX) * scale) / 2;
  const oy = y + 12 + ((h - 24) - (maxY - minY) * scale) / 2;
  const px = (wx) => ox + (wx - minX) * scale;
  const py = (wy) => oy + (wy - minY) * scale;
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(px(samples[0].x), py(samples[0].y));
  for (let i = 1; i < samples.length; i += 1) g.lineTo(px(samples[i].x), py(samples[i].y));
  g.closePath();
  g.stroke();
  for (const racer of race.racers) {
    g.fillStyle = racer.spec.color;
    g.beginPath();
    g.arc(px(racer.car.x), py(racer.car.y), racer.isPlayer ? 5 : 3.5, 0, TAU);
    g.fill();
    if (racer.isPlayer) {
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
}

export { KMH_PER_PX };
