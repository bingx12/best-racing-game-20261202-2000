// Ember Circuit — car physics.
// One job: move one car for one step — throttle, braking, steering, grip, drift,
// off-track slowdown, boost pads and car-to-car bumps. No rendering, no race rules.

import { RACE, clamp, wrapAngle } from './config.js';
import { track, nearestSample, lateralOffset, progressDelta } from './track.js';

export function makeCar(def, x, y, angle) {
  return {
    def, name: def.name,
    x, y, angle,
    speed: 0,           // forward speed, world units / second
    slide: 0,           // lateral slide velocity (drift)
    steer: 0,           // smoothed steering angle
    sample: 0,          // nearest track sample
    offTrack: false,
    drifting: false,
    boost: 0,           // seconds of boost left
    boostCooldown: 0,
    lap: 1,
    progress: 0,        // total samples travelled this race
    lastSample: 0,
    crossedHalf: false, crossedNine: false,
    finished: false, finishMs: null,
    lapStartMs: 0, lapTimes: [], bestLapMs: null,
    sparks: 0,          // scrape intensity for the renderer / audio
    wrongWay: false,
  };
}

// Place a car on the grid: staggered rows behind the start line.
export function placeOnGrid(car, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = 26 + row * 52;
  const idx = (track.count - Math.round(back / (track.length / track.count))) % track.count;
  const p = track.samples[idx];
  const h = track.headings[idx];
  car.x = p[0] + -Math.sin(h) * side * 26;
  car.y = p[1] + Math.cos(h) * side * 26;
  car.angle = h;
  car.speed = 0; car.slide = 0;
  car.sample = idx; car.lastSample = idx; car.progress = 0;
  car.lap = 1; car.crossedHalf = false; car.crossedNine = false;
  car.finished = false; car.finishMs = null; car.lapTimes = []; car.bestLapMs = null;
  car.boost = 0; car.boostCooldown = 0; car.wrongWay = false;
}

// One physics step. `drive` is { throttle 0..1, brake 0..1, steer -1..1, drift bool }.
export function stepCar(car, drive, dt, nowMs) {
  const def = car.def;
  const top = car.boost > 0 ? RACE.boostSpeed : def.topSpeed;
  const grip = def.grip;

  // Steering: less bite at speed, more when drifting; smooth the wheel.
  const steerTarget = drive.steer * (car.drifting ? 1.15 : 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const steerAuthority = clamp(1 - Math.abs(car.speed) / 900, 0.35, 1) * (car.drifting ? 1.35 : 1);
  const turnRate = car.steer * 2.6 * steerAuthority * clamp(Math.abs(car.speed) / 120, 0, 1);
  car.angle += turnRate * dt * Math.sign(car.speed || 1);

  // Longitudinal: throttle, brake, drag, reverse.
  if (drive.throttle > 0) {
    const pull = def.accel * drive.throttle * clamp(1 - car.speed / top, 0.15, 1);
    car.speed += pull * dt * (car.offTrack ? 0.45 : 1);
  }
  if (drive.brake > 0) {
    car.speed -= (drive.brake > 0.5 && car.speed < 5 ? 140 : 520) * drive.brake * dt;
    if (car.speed < -90) car.speed = -90;
  }
  car.speed -= car.speed * 0.22 * dt; // rolling drag
  if (car.offTrack && car.speed > RACE.offTrackMax) {
    car.speed += (RACE.offTrackMax - car.speed) * Math.min(1, dt * 2.2);
  }
  if (car.boost > 0) car.boost -= dt;
  if (car.boostCooldown > 0) car.boostCooldown -= dt;

  // Drift: handbrake breaks rear grip — slide builds, turn sharpens, speed bleeds.
  car.drifting = drive.drift && Math.abs(car.speed) > 120;
  const slideTarget = car.drifting ? car.steer * 150 : 0;
  const slideRate = car.drifting ? 6 : 9;
  car.slide += (slideTarget - car.slide) * Math.min(1, dt * slideRate);
  if (car.drifting) car.speed -= car.speed * 0.12 * dt;

  // Integrate: forward + lateral slide.
  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  const sx = -fy, sy = fx;
  car.x += (fx * car.speed + sx * car.slide) * dt;
  car.y += (fy * car.speed + sy * car.slide) * dt;

  // Track position: on-road or off, and boost pads.
  const near = nearestSample(car.x, car.y);
  const lat = lateralOffset(car.x, car.y, near.index);
  car.offTrack = Math.abs(lat) > track.halfWidth - 12;
  car.sparks = car.offTrack && Math.abs(car.speed) > 60 ? 1 : (car.drifting ? 0.6 : 0);
  if (!car.offTrack && car.boostCooldown <= 0) {
    for (const pad of track.boosts) {
      const dx = car.x - pad.x, dy = car.y - pad.y;
      if (dx * dx + dy * dy < pad.radius * pad.radius) {
        car.boost = RACE.boostSeconds;
        car.boostCooldown = 4;
        car.speed = Math.max(car.speed, RACE.boostSpeed * 0.75);
        break;
      }
    }
  }

  // Lap progress: accumulate forward travel; the start line only counts after the
  // car has passed the half-way and 90% marks, so cutting the line cannot cheat.
  const delta = progressDelta(car.lastSample, near.index);
  car.sample = near.index;
  car.lastSample = near.index;
  if (Math.abs(delta) < track.count / 4) {
    car.progress += delta;
    car.wrongWay = delta < -2 && Math.abs(car.speed) > 40;
  }
  const frac = car.progress / track.count;
  if (frac > 0.5) car.crossedHalf = true;
  if (frac > 0.9) car.crossedNine = true;
  if (frac >= 1 && car.crossedHalf && car.crossedNine && !car.finished) {
    const lapMs = nowMs - car.lapStartMs;
    car.lapTimes.push(lapMs);
    if (car.bestLapMs == null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.progress -= track.count;
    car.crossedHalf = false; car.crossedNine = false;
    car.lap += 1;
    car.lapStartMs = nowMs;
    if (car.lap > RACE.laps) {
      car.finished = true;
      car.finishMs = nowMs;
      car.lap = RACE.laps;
    }
  }
}

// Soft circle push between two cars so the field can rub without stacking.
export function separateCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 42;
  if (d > 0.01 && d < min) {
    const push = (min - d) / 2;
    const nx = dx / d, ny = dy / d;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    const avg = (a.speed + b.speed) / 2;
    a.speed = a.speed * 0.92 + avg * 0.08;
    b.speed = b.speed * 0.92 + avg * 0.08;
  }
}
