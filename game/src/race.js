// Race state: grid, laps, positions, AI drivers and car-to-car contact.
//
// The race is 3 laps around one track with 6 cars. Progress is the unwrapped
// distance each car has travelled along the centreline, so positions, laps and
// the finish order all fall out of one number. A lap only counts once the car
// has passed the halfway point, so crossing the line backwards never scores.

import { buildTrack } from './tracks.js';
import { makeCarState, stepCar, CARS, RIVALS } from './cars.js';
import { clamp, makeRng, wrapDistance, angleDiff } from './rng.js';

export const TOTAL_LAPS = 3;
const STEP = 1 / 60;

function gridSlot(track, slot) {
  // Two columns behind the start line, slot 0 on pole.
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const back = 40 + row * 58;
  const side = (col === 0 ? -1 : 1) * 30;
  const p = track.at(-back);
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * side, y: p.y + ny * side, angle: p.angle };
}

/** Build a race. `carIndex` picks the player's car, `seed` fixes the rivals. */
export function createRace(trackDef, carIndex, seed) {
  const track = buildTrack(trackDef);
  const rng = makeRng(seed);
  const playerSpec = CARS[carIndex];
  const racers = [];
  // Player starts last (P6) so the race is a fight through the field.
  const order = [...RIVALS];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const grid = [playerSpec, ...order.map((r) => r)];
  const specs = grid.map((g, i) => (i === 0
    ? { ...playerSpec, name: 'YOU', isPlayer: true }
    : { ...order[i - 1], name: order[i - 1].name, isPlayer: false, topSpeed: 615, accel: 440, brake: 760, grip: 8.2, drift: 1.0, steer: 2.6, body: order[i - 1].body }));
  // Rivals get a spread of pace so the field stays close but not identical.
  specs.forEach((s, i) => {
    if (i === 0) return;
    const spread = 0.97 + 0.05 * rng.next();
    s.topSpeed = Math.round(615 * spread);
    s.skill = order[i - 1].skill;
    s.nerve = order[i - 1].nerve;
  });
  for (let slot = 0; slot < 6; slot += 1) {
    // Grid order: rivals first, player last — slot 5 is the back of the grid.
    const specIndex = slot === 5 ? 0 : slot + 1;
    const spec = specs[specIndex];
    const pos = gridSlot(track, slot);
    const car = makeCarState(spec, pos.x, pos.y, pos.angle);
    const near = track.nearest(car.x, car.y, 0);
    car.trackIndex = near.index;
    car.trackDist = near.dist;
    racers.push({
      spec,
      car,
      isPlayer: specIndex === 0,
      progress: 0, // unwrapped distance travelled since the start line
      lap: 1,
      lapStart: 0,
      lapTimes: [],
      bestLap: Infinity,
      finished: false,
      finishTime: null,
      position: slot + 1,
      wrongWay: false,
      wrongWayTime: 0,
      // AI state
      aiOffset: (rng.next() * 2 - 1) * 26,
      aiOffsetTarget: 0,
      aiOffsetTimer: 0,
      lastLapFlag: false,
    });
  }
  return {
    track,
    trackDef,
    racers,
    seed,
    rng,
    time: 0,
    phase: 'countdown', // countdown | racing | finished
    countdown: 3.6,
    message: null,
    messageTime: 0,
    events: [], // { type, racer, time } drained by the renderer/audio each frame
    winner: null,
  };
}

export function playerRacer(race) {
  return race.racers.find((r) => r.isPlayer);
}

/** Steering + throttle for an AI driver chasing a point on the racing line. */
export function aiDrive(race, racer, dt) {
  const { track, time } = race;
  const rng = race.rng;
  const car = racer.car;
  const spec = racer.spec;
  // Vary the lateral offset slowly so rivals don't all sit on one line.
  racer.aiOffsetTimer -= dt;
  if (racer.aiOffsetTimer <= 0) {
    racer.aiOffsetTimer = 2 + rng.next() * 3;
    racer.aiOffsetTarget = (rng.next() * 2 - 1) * (track.halfWidth - 34);
  }
  racer.aiOffset += (racer.aiOffsetTarget - racer.aiOffset) * Math.min(1, dt * 0.5);

  const speed = car.speed;
  const lookAhead = clamp(60 + speed * 0.55, 60, 340);
  const target = track.at(car.trackDist + lookAhead);
  // Rubber-banding: a rival far behind the player pushes a little harder,
  // one far ahead eases off, so the field stays close for a whole race.
  const player = playerRacer(race);
  let rubber = 1;
  if (player && !racer.isPlayer) {
    const gap = player.progress - racer.progress;
    rubber = clamp(1 + gap / 2600, 0.96, 1.06);
  }
  // Target speed from the sharpest corner in the lookahead window.
  let sharp = target.sharpness;
  for (let d = 40; d <= lookAhead; d += 40) {
    sharp = Math.max(sharp, track.at(car.trackDist + d).sharpness);
  }
  const cornerSpeed = (spec.topSpeed * (1 - 0.62 * sharp)) * (spec.skill ?? 1) * rubber;
  // Don't ram the car ahead: cap speed to just above its speed when close.
  let capSpeed = cornerSpeed;
  for (const other of race.racers) {
    if (other === racer) continue;
    const dx = other.car.x - car.x;
    const dy = other.car.y - car.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 78 && dist > 1) {
      const ahead = (dx * Math.cos(car.angle) + dy * Math.sin(car.angle)) / dist;
      if (ahead > 0.55) capSpeed = Math.min(capSpeed, other.car.speed + 26);
    }
  }
  const tx = target.x + -Math.sin(target.angle) * racer.aiOffset;
  const ty = target.y + Math.cos(target.angle) * racer.aiOffset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(car.angle, wantAngle) * 2.2, -1, 1);
  const throttle = speed < capSpeed ? 1 : 0;
  const brake = speed > capSpeed * 1.08 ? 1 : 0;
  return { throttle, brake, steer, handbrake: false };
}

/** Keep cars from overlapping: push them apart and shed only the closing speed. */
function separateCars(race) {
  const cars = race.racers.map((r) => r.car);
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 36;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        // Shed half the closing speed along the contact normal; never touch
        // the rest of the velocity, so a bump costs a little, not everything.
        const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (closing < 0) {
          const impulse = -closing * 0.5;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
        }
      }
    }
  }
}

/** Advance the race by `dt` seconds. `playerInput` drives the player's car. */
export function stepRace(race, playerInput, dt) {
  // Fixed-step the physics so replays and screenshots are deterministic.
  let remaining = dt;
  while (remaining > 0) {
    const h = Math.min(STEP, remaining);
    stepRaceOnce(race, playerInput, h);
    remaining -= h;
  }
}

/** One fixed physics step (exported for the deterministic screenshot staging). */
export function stepRaceOnce(race, playerInput, dt) {
  const { track } = race;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.events.push({ type: 'go', time: race.time });
    }
    return;
  }
  if (race.phase !== 'racing') return;
  race.time += dt;

  for (const racer of race.racers) {
    const car = racer.car;
    const input = racer.isPlayer ? playerInput : aiDrive(race, racer, dt);
    const near = track.nearest(car.x, car.y, car.trackIndex);
    // Signed progress along the centreline since last frame.
    let delta = near.dist - car.trackDist;
    const half = track.length / 2;
    if (delta > half) delta -= track.length;
    if (delta < -half) delta += track.length;
    // A car that is far off the line (spun, cut a corner) snaps back gradually.
    if (Math.abs(near.lateral) > track.halfWidth + 120) {
      delta = clamp(delta, -40 * dt * 60 * 0.016, 40 * dt * 60 * 0.016);
    }
    car.trackDist = near.dist;
    car.trackIndex = near.index;
    car.lateral = near.lateral;
    car.offTrack = Math.abs(near.lateral) > track.halfWidth - 6;
    racer.progress += delta;
    racer.wrongWay = delta < -2 && car.speed > 60;
    if (racer.wrongWay) racer.wrongWayTime += dt;
    else racer.wrongWayTime = 0;

    stepCar(car, input, dt, car.offTrack ? 'off' : 'road');

    // Scrape: pushed past the edge of the world (well outside the track).
    const prevScrape = car.scraping;
    car.scraping = Math.abs(near.lateral) > track.halfWidth + 26 && car.speed > 120;
    if (car.scraping && !prevScrape) {
      race.events.push({ type: 'scrape', racer, time: race.time });
    }

    // Lap counting: a lap completes when progress passes a whole lap length,
    // and only after the car passed the halfway point of that lap.
    const lapFloat = racer.progress / track.length;
    const lapNow = Math.floor(lapFloat) + 1;
    if (lapNow > racer.lap && racer.progress > (racer.lap - 0.5) * track.length) {
      const lapTime = race.time - racer.lapStart;
      racer.lapTimes.push(lapTime);
      if (lapTime < racer.bestLap) racer.bestLap = lapTime;
      racer.lap = lapNow;
      racer.lapStart = race.time;
      race.events.push({ type: 'lap', racer, time: race.time, lap: lapNow });
      if (racer.isPlayer && lapNow === TOTAL_LAPS) {
        race.message = 'FINAL LAP';
        race.messageTime = 2.5;
      }
      if (lapNow > TOTAL_LAPS && !racer.finished) {
        racer.finished = true;
        racer.finishTime = race.time;
        race.events.push({ type: 'finish', racer, time: race.time });
        if (racer.isPlayer) {
          race.message = 'FINISH!';
          race.messageTime = 3;
        }
      }
    }
  }

  separateCars(race);

  // Positions by progress; finished cars keep their finish order.
  const ordered = [...race.racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  ordered.forEach((r, i) => { r.position = i + 1; });

  // The race ends when the player finishes, or when everyone has finished.
  const player = playerRacer(race);
  if (player.finished || race.racers.every((r) => r.finished)) {
    race.phase = 'finished';
    race.winner = ordered[0];
    race.events.push({ type: 'race-over', time: race.time });
  }
  if (race.messageTime > 0) race.messageTime -= dt;
}
