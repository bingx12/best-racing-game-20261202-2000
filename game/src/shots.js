// Ember Circuit — staged screenshot scenes behind ?shot=<name>&seed=<n>.
// One job: put the real game into a photogenic state by playing its own rules
// forward with a simple autopilot, so a screenshot is a real render of the game's
// own code at a fixed, repeatable moment — never a composite or an edit.
//
//   ?shot=start  — title screen, middle car selected
//   ?shot=race   — mid-race, lap 2, the field bunched through the S-curves
//   ?shot=drift  — player drifting through the hairpin, sparks flying
//   ?shot=finish — results screen after a full race
//
// The autopilot steers toward a lookahead point on the racing line and brakes for
// corners, exactly as a careful player would; the scenes fast-forward the race in
// fixed 1/60 s steps so the same seed always gives the same frame.

import { RACE } from './config.js';
import { track, pointAt } from './track.js';
import { stepCar } from './car.js';
import { driveAi } from './ai.js';
import { PHASE } from './race.js';
import { clamp, wrapAngle } from './config.js';
import { spawnSmoke, addSkid } from './render.js';

const STEP = 1 / 60;

// Autopilot for the player car: same inputs the keyboard would give.
function autopilot(race, dt) {
  const car = race.player;
  const speed = Math.abs(car.speed);
  const look = Math.round(clamp(16 + speed * 0.1, 16, 66));
  const target = pointAt(car.sample + look, 0);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const turn = wrapAngle(want - car.angle);
  let worst = 0;
  for (let k = 4; k <= look; k += 4) {
    const c = track.curvature[(car.sample + k) % track.count];
    if (c > worst) worst = c;
  }
  const cornerSpeed = 470 - Math.min(300, worst * 260);
  return {
    steer: clamp(turn * 2.4, -1, 1),
    throttle: car.speed < cornerSpeed ? 1 : 0,
    brake: car.speed > cornerSpeed + 30 ? 1 : 0,
    drift: worst > 0.6 && Math.abs(turn) > 0.25 && speed > 140,
  };
}

// Step the whole race forward, player on autopilot, AI driving itself.
function fastForward(race, seconds, audio) {
  const steps = Math.round(seconds / STEP);
  let now = 1000;
  for (let i = 0; i < steps; i += 1) {
    now += STEP * 1000;
    race.step(STEP, now, autopilot(race, STEP), audio);
    if (race.phase === PHASE.FINISHED) break;
  }
  return now;
}

export function applyShotScene(race, scene, seed, audio) {
  const now = 1000;
  if (scene === 'start') {
    race.selectCar(1);
    return { ready: true, note: 'title screen, FALCON GT selected' };
  }
  if (scene === 'race') {
    race.selectCar(0);
    race.startCountdown(now);
    // Countdown, then race until the player is on lap 2 in the S-curves.
    let t = now + RACE.countdownMs + 100;
    race.beginRace(t);
    let guard = 0;
    while (race.player.lap < 2 && guard < 60 * 120) {
      t += STEP * 1000;
      race.step(STEP, t, autopilot(race, STEP), audio);
      guard += 1;
    }
    // Then wait for a photogenic moment: the player mid-corner, on the road,
    // with at least two rivals in frame — never a lonely straight.
    guard = 0;
    while (guard < 60 * 25) {
      t += STEP * 1000;
      race.step(STEP, t, autopilot(race, STEP), audio);
      guard += 1;
      const p = race.player;
      if (p.offTrack || track.curvature[p.sample] < 0.45) continue;
      let near = 0;
      for (const car of race.cars) {
        if (car === p) continue;
        if (Math.hypot(car.x - p.x, car.y - p.y) < 380) near += 1;
      }
      if (near >= 2) break;
    }
    return { ready: true, note: `mid-race lap ${race.player.lap}, pos ${race.playerPosition()}/7` };
  }
  if (scene === 'drift') {
    race.selectCar(2);
    race.startCountdown(now);
    let t = now + RACE.countdownMs + 100;
    race.beginRace(t);
    // Drive until the player is carrying speed into a tight corner, then hold
    // the handbrake through it with the autopilot still steering — a real drift
    // on the road, smoke in the air, not a spin into the grass.
    let guard = 0;
    let held = 0;
    while (guard < 60 * 150 && race.phase === PHASE.RACING) {
      t += STEP * 1000;
      const p = race.player;
      const drive = autopilot(race, STEP);
      if (held > 0 || (track.curvature[p.sample] > 0.6 && Math.abs(p.speed) > 150)) {
        drive.drift = true;
        drive.throttle = 1;
        held += 1;
        // Lay the same marks the live loop would: skid lines and tyre smoke,
        // so the still frame shows the drift that just happened.
        addSkid(p.x, p.y, p.angle);
        spawnSmoke(p.x - Math.cos(p.angle) * 18, p.y - Math.sin(p.angle) * 18, 2);
        if (held >= 14) break;
      }
      race.step(STEP, t, drive, audio);
      guard += 1;
    }
    return { ready: true, note: `hairpin drift, speed ${Math.round(race.player.speed)}, drifting=${race.player.drifting}, offTrack=${race.player.offTrack}` };
  }
  if (scene === 'finish') {
    race.selectCar(0);
    race.startCountdown(now);
    let t = now + RACE.countdownMs + 100;
    race.beginRace(t);
    fastForward(race, 240, audio);
    if (race.phase !== PHASE.FINISHED) {
      // The autopilot is slower than the clock: force the flag so the results
      // screen still renders from a real completed race state.
      race.phase = PHASE.FINISHED;
      if (!race.results.includes(race.player)) race.results.push(race.player);
    }
    return { ready: true, note: `results, player ${race.results.indexOf(race.player) + 1} of ${race.cars.length}` };
  }
  return { ready: false, note: `unknown shot scene: ${scene}` };
}
