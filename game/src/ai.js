// Ember Circuit — AI drivers.
// One job: decide throttle, brake, steering and drift for one AI car each step.
// The AI follows the racing line, brakes for corners by reading the curvature
// ahead, and rubber-bands gently toward the player so the field stays close for
// a whole race instead of spreading out.

import { track, pointAt } from './track.js';
import { clamp, wrapAngle } from './config.js';

export function makeAiDriver(car, lane, pace, rng) {
  return {
    car, lane, pace,
    // Each driver picks their own cornering nerve: how late they brake.
    nerve: 0.75 + rng() * 0.5,
    wobble: rng() * Math.PI * 2,
  };
}

// Distance in samples from the car to the player, positive when the AI is ahead.
function gapToPlayer(ai, player) {
  const total = (ai.car.lap - 1) * track.count + ai.car.progress;
  const pTotal = (player.lap - 1) * track.count + player.progress;
  return total - pTotal;
}

export function driveAi(driver, player, dt, timeSec) {
  const car = driver.car;
  const speed = Math.abs(car.speed);

  // Rubber band: an AI far behind the player gets a little more pace, one far
  // ahead a little less — the field stays within a few seconds all race.
  const gap = player ? gapToPlayer(driver, player) : 0;
  const band = clamp(-gap / track.count, -0.09, 0.09);
  const pace = clamp(driver.pace + band, 0.8, 1.06);

  // Look ahead along the racing line: further when fast. The lane offset weaves
  // slowly so each driver takes a slightly different line through corners.
  const look = Math.round(clamp(14 + speed * 0.09, 14, 62));
  const weave = Math.sin(timeSec * 0.5 + driver.wobble) * 14;
  const target = pointAt(car.sample + look, driver.lane + weave);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const turn = wrapAngle(want - car.angle);
  const steer = clamp(turn * 2.4, -1, 1);

  // Corner speed: read the worst curvature in the lookahead stretch and brake
  // for it early — corners reward braking early, for the AI as for the player.
  let worst = 0;
  for (let k = 4; k <= look; k += 4) {
    const c = track.curvature[(car.sample + k) % track.count];
    if (c > worst) worst = c;
  }
  const cornerSpeed = 470 - Math.min(300, worst * 260) * driver.nerve;
  const targetSpeed = Math.min(car.def.topSpeed, cornerSpeed) * pace;

  let throttle = 0, brake = 0;
  if (car.speed < targetSpeed) throttle = 1;
  else if (car.speed > targetSpeed + 25) brake = 1;

  // Drift only on the tightest corners, when the car is already turning hard.
  const drift = worst > 0.7 && Math.abs(steer) > 0.4 && speed > 150;

  return { throttle, brake, steer, drift };
}
