// Screenshot scenes behind ?shot=menu|race|battle|finish.
// Each one plays the real rules forward from a fresh race for a fixed time,
// steered by the same AI that drives the rivals (the player car included), so
// the frame is what a real race looks like — and the same seed always gives
// the same frame. The game freezes after staging; the screenshot is one frame.

import { aiDrive, playerRacer, stepRaceOnce, TOTAL_LAPS } from './race.js';

const STEP = 1 / 60;

/** Run the race forward `seconds` with the AI driving every car, player included. */
function simulate(race, seconds) {
  race.phase = 'racing';
  race.countdown = 0;
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.phase !== 'racing') break;
    const player = playerRacer(race);
    const input = aiDrive(race, player, STEP);
    // Step the race one fixed step with the autopilot driving the player.
    stepRaceOnce(race, input, STEP);
  }
}

/**
 * Set the app to the named scene and return the screen to draw.
 * `app` is the main controller: beginRace(track, car, seed), showMenu(),
 * race (current race or null), freeze().
 */
export function stageShot(name, app) {
  if (name === 'menu') {
    app.showMenu();
    return 'menu';
  }
  if (name === 'battle') {
    // Cinder Canyon, mid-race, cars bunched through the S-bends.
    app.beginRace(1, 1, 21);
    simulate(app.race, 42);
    app.freeze();
    return 'race';
  }
  if (name === 'finish') {
    // Ember Coast, played out to the flag: the results table is the shot.
    app.beginRace(0, 2, 33);
    simulate(app.race, 260);
    app.freeze();
    return 'results';
  }
  // Default 'race': Ember Coast, 24 seconds in, mid-pack on a sweeper.
  app.beginRace(0, 0, 7);
  simulate(app.race, 24);
  app.freeze();
  return 'race';
}
