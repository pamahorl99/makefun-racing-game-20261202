// Title menu, pause and results screens for Ember Coast Grand Prix.
// The menu lets the player pick one of three original tracks and one of four
// original cars with the mouse or keyboard, then start the race. Layout is
// computed from the canvas size so the click regions main.js uses are the same
// rectangles drawn here.

import { CARS } from './cars.js';
import { TRACKS, buildTrack } from './tracks.js';
import { formatTime, ordinal } from './rng.js';
import { TOTAL_LAPS } from './race.js';

// Built geometry for the menu thumbnails (computed once, reused every frame).
const TRACK_GEOMS = TRACKS.map((t) => buildTrack(t));

/** Clickable rectangles for the menu, in canvas pixels. */
export function menuRegions(viewW, viewH) {
  const regions = { tracks: [], cars: [], start: null };
  const trackW = 300;
  const trackH = 118;
  const gap = 20;
  const totalW = TRACKS.length * trackW + (TRACKS.length - 1) * gap;
  const x0 = (viewW - totalW) / 2;
  const y0 = 218;
  TRACKS.forEach((t, i) => {
    regions.tracks.push({ x: x0 + i * (trackW + gap), y: y0, w: trackW, h: trackH, index: i });
  });
  const carW = 210;
  const carH = 96;
  const totalCarW = CARS.length * carW + (CARS.length - 1) * gap;
  const cx0 = (viewW - totalCarW) / 2;
  const cy0 = 396;
  CARS.forEach((c, i) => {
    regions.cars.push({ x: cx0 + i * (carW + gap), y: cy0, w: carW, h: carH, index: i });
  });
  regions.start = { x: viewW / 2 - 130, y: 540, w: 260, h: 62 };
  return regions;
}

export function pointIn(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function drawTrackThumb(g, track, x, y, w, h) {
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
  const scale = Math.min((w - 30) / (maxX - minX), (h - 52) / (maxY - minY));
  const ox = x + 15 + ((w - 30) - (maxX - minX) * scale) / 2;
  const oy = y + 8 + ((h - 52) - (maxY - minY) * scale) / 2;
  g.strokeStyle = '#e8e8e8';
  g.lineWidth = 7;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(ox + (samples[0].x - minX) * scale, oy + (samples[0].y - minY) * scale);
  for (let i = 1; i < samples.length; i += 1) {
    g.lineTo(ox + (samples[i].x - minX) * scale, oy + (samples[i].y - minY) * scale);
  }
  g.closePath();
  g.stroke();
  g.strokeStyle = '#ffd23e';
  g.lineWidth = 2;
  g.setLineDash([6, 6]);
  g.stroke();
  g.setLineDash([]);
}

export function drawMenu(g, viewW, viewH, sel, hover) {
  // Dusk gradient sky.
  const sky = g.createLinearGradient(0, 0, 0, viewH);
  sky.addColorStop(0, '#1d2b4a');
  sky.addColorStop(0.55, '#4a2b4a');
  sky.addColorStop(1, '#c65a2e');
  g.fillStyle = sky;
  g.fillRect(0, 0, viewW, viewH);
  // Sun + horizon glow, kept clear of the title on the left.
  g.fillStyle = '#ffb347';
  g.beginPath();
  g.arc(viewW - 150, 92, 40, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,179,71,0.25)';
  g.beginPath();
  g.arc(viewW - 150, 92, 76, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#241a20';
  g.fillRect(0, 660, viewW, viewH - 660);

  g.textAlign = 'center';
  g.fillStyle = '#ffd23e';
  g.font = '800 58px system-ui, sans-serif';
  g.fillText('EMBER COAST', viewW / 2, 92);
  g.fillStyle = '#ffffff';
  g.font = '800 58px system-ui, sans-serif';
  g.fillText('GRAND PRIX', viewW / 2, 150);
  g.fillStyle = '#ffb347';
  g.font = '700 19px system-ui, sans-serif';
  g.fillText('Three tracks. Four cars. One sunset. Three laps to glory.', viewW / 2, 188);

  const regions = menuRegions(viewW, viewH);
  g.textAlign = 'left';
  g.fillStyle = '#ffffff';
  g.font = '800 15px system-ui, sans-serif';
  g.fillText('CHOOSE YOUR TRACK', regions.tracks[0].x, 208);
  TRACKS.forEach((t, i) => {
    const r = regions.tracks[i];
    const selected = sel.trackIndex === i;
    const hot = hover && hover.kind === 'track' && hover.index === i;
    g.fillStyle = selected ? 'rgba(255,210,62,0.22)' : 'rgba(10,14,24,0.72)';
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, 12);
    g.fill();
    g.strokeStyle = selected ? '#ffd23e' : hot ? '#ffffff' : 'rgba(255,255,255,0.25)';
    g.lineWidth = selected ? 3 : 1.5;
    g.stroke();
    drawTrackThumb(g, TRACK_GEOMS[i], r.x, r.y, r.w, r.h);
    g.fillStyle = '#ffffff';
    g.font = '800 17px system-ui, sans-serif';
    g.fillText(t.name, r.x + 14, r.y + r.h - 12);
  });

  g.fillStyle = '#ffffff';
  g.font = '800 15px system-ui, sans-serif';
  g.fillText('CHOOSE YOUR CAR', regions.cars[0].x, 386);
  CARS.forEach((c, i) => {
    const r = regions.cars[i];
    const selected = sel.carIndex === i;
    const hot = hover && hover.kind === 'car' && hover.index === i;
    g.fillStyle = selected ? 'rgba(255,210,62,0.22)' : 'rgba(10,14,24,0.72)';
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, 12);
    g.fill();
    g.strokeStyle = selected ? '#ffd23e' : hot ? '#ffffff' : 'rgba(255,255,255,0.25)';
    g.lineWidth = selected ? 3 : 1.5;
    g.stroke();
    // Mini car top-down.
    g.save();
    g.translate(r.x + 34, r.y + 40);
    g.rotate(0.35);
    g.fillStyle = c.color;
    g.beginPath();
    g.roundRect(-20, -9, 40, 18, 7);
    g.fill();
    g.fillStyle = '#1b2432';
    g.beginPath();
    g.roundRect(-5, -6, 13, 12, 3);
    g.fill();
    g.restore();
    g.fillStyle = '#ffffff';
    g.font = '800 16px system-ui, sans-serif';
    g.fillText(c.name, r.x + 62, r.y + 32);
    g.fillStyle = '#c8d4e0';
    g.font = '600 12px system-ui, sans-serif';
    g.fillText(c.tagline, r.x + 62, r.y + 52);
    g.fillStyle = '#ffd23e';
    g.font = '700 11px system-ui, sans-serif';
    g.fillText(`TOP ${Math.round(c.topSpeed * 0.45)} km/h  ·  GRIP ${c.grip.toFixed(1)}`, r.x + 62, r.y + 74);
  });

  // Start button.
  const s = regions.start;
  const hotStart = hover && hover.kind === 'start';
  g.fillStyle = hotStart ? '#ffdf5e' : '#ffd23e';
  g.beginPath();
  g.roundRect(s.x, s.y, s.w, s.h, 14);
  g.fill();
  g.fillStyle = '#1a1206';
  g.font = '800 26px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('START RACE', viewW / 2, s.y + 41);
  g.textAlign = 'left';

  g.fillStyle = '#c8d4e0';
  g.font = '600 14px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('Drive: W A S D or Arrow keys  ·  Space: brake  ·  Shift: handbrake drift  ·  R: restart  ·  P: pause  ·  M: mute', viewW / 2, 648);
  g.fillText('3 laps · 6 cars · brake early, carry speed through the corners', viewW / 2, 672);
  g.textAlign = 'left';
}

export function drawPause(g, viewW, viewH) {
  g.fillStyle = 'rgba(8,10,18,0.62)';
  g.fillRect(0, 0, viewW, viewH);
  g.textAlign = 'center';
  g.fillStyle = '#ffffff';
  g.font = '800 54px system-ui, sans-serif';
  g.fillText('PAUSED', viewW / 2, viewH / 2 - 10);
  g.fillStyle = '#c8d4e0';
  g.font = '600 18px system-ui, sans-serif';
  g.fillText('P to resume  ·  R to restart  ·  Esc for the menu', viewW / 2, viewH / 2 + 30);
  g.textAlign = 'left';
}

/** Results table after the race: standings, best laps and total times. */
export function drawResults(g, viewW, viewH, race) {
  g.fillStyle = 'rgba(8,10,18,0.68)';
  g.fillRect(0, 0, viewW, viewH);
  const player = race.racers.find((r) => r.isPlayer);
  const ordered = [...race.racers].sort((a, b) => a.position - b.position);
  const panelX = viewW / 2 - 330;
  const panelY = 110;
  const panelW = 660;
  const panelH = 130 + ordered.length * 44;
  g.fillStyle = 'rgba(12,16,26,0.92)';
  g.beginPath();
  g.roundRect(panelX, panelY, panelW, panelH, 16);
  g.fill();
  g.strokeStyle = 'rgba(255,210,62,0.6)';
  g.lineWidth = 2;
  g.stroke();

  g.textAlign = 'center';
  g.fillStyle = player.position === 1 ? '#ffd23e' : '#ffffff';
  g.font = '800 40px system-ui, sans-serif';
  g.fillText(player.position === 1 ? 'YOU WIN!' : `YOU FINISHED ${ordinal(player.position).toUpperCase()}`, viewW / 2, panelY + 56);
  g.fillStyle = '#c8d4e0';
  g.font = '600 16px system-ui, sans-serif';
  g.fillText(`${race.trackDef.name}  ·  ${TOTAL_LAPS} laps  ·  Your best lap ${formatTime(player.bestLap)}`, viewW / 2, panelY + 86);

  const y0 = panelY + 122;
  g.textAlign = 'left';
  ordered.forEach((r, i) => {
    const y = y0 + i * 44;
    if (r.isPlayer) {
      g.fillStyle = 'rgba(255,210,62,0.16)';
      g.fillRect(panelX + 16, y - 26, panelW - 32, 38);
    }
    g.fillStyle = r.spec.color;
    g.fillRect(panelX + 30, y - 16, 14, 14);
    g.fillStyle = r.isPlayer ? '#ffd23e' : '#ffffff';
    g.font = '800 18px system-ui, sans-serif';
    g.fillText(`${i + 1}`, panelX + 56, y);
    g.fillStyle = r.isPlayer ? '#ffd23e' : '#dbe6f2';
    g.font = '700 18px system-ui, sans-serif';
    g.fillText(r.isPlayer ? 'YOU' : r.spec.name, panelX + 96, y);
    g.fillStyle = '#9fb4c8';
    g.font = '600 15px system-ui, sans-serif';
    g.fillText(`Best ${formatTime(r.bestLap)}`, panelX + 300, y);
    g.fillStyle = r.finished ? '#ffffff' : '#9fb4c8';
    g.font = '700 15px system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillText(r.finished ? formatTime(r.finishTime) : `LAP ${Math.min(r.lap, TOTAL_LAPS)}/3`, panelX + panelW - 30, y);
    g.textAlign = 'left';
  });

  g.textAlign = 'center';
  g.fillStyle = '#c8d4e0';
  g.font = '600 16px system-ui, sans-serif';
  g.fillText('Press R to race again  ·  Esc for track & car select', viewW / 2, panelY + panelH + 40);
  g.textAlign = 'left';
}
