// Ember Circuit — race state machine.
// One job: own the race lifecycle — title, car select, countdown, racing, pause,
// finish and results — and the numbers every screen reads: laps, times, positions.

import { RACE, PLAYER_CARS, AI_DRIVERS, makeRng, ordinal } from './config.js';
import { track } from './track.js';
import { makeCar, placeOnGrid, stepCar, separateCars } from './car.js';
import { makeAiDriver, driveAi } from './ai.js';

export const PHASE = {
  TITLE: 'title',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  PAUSED: 'paused',
  FINISHED: 'finished',
};

export function makeRace(rng) {
  const race = {
    phase: PHASE.TITLE,
    selectedCar: 0,
    cars: [],
    drivers: [],
    player: null,
    countdownStartMs: 0,
    raceStartMs: 0,
    raceMs: 0,
    timeSec: 0,
    finishedCount: 0,
    results: [],
    message: null, messageUntil: 0,
    wrongWayMs: 0,
    rng,
  };

  race.selectCar = function selectCar(i) {
    race.selectedCar = ((i % PLAYER_CARS.length) + PLAYER_CARS.length) % PLAYER_CARS.length;
  };

  race.buildGrid = function buildGrid() {
    race.cars = [];
    race.drivers = [];
    const playerDef = PLAYER_CARS[race.selectedCar];
    const player = makeCar(playerDef, 0, 0, 0);
    placeOnGrid(player, 0);
    race.player = player;
    race.cars.push(player);
    AI_DRIVERS.forEach((def, i) => {
      const car = makeCar(def, 0, 0, 0);
      placeOnGrid(car, i + 1);
      race.cars.push(car);
      const lane = (rng() - 0.5) * 70;
      race.drivers.push(makeAiDriver(car, lane, def.pace, rng));
    });
    race.finishedCount = 0;
    race.results = [];
  };

  race.startCountdown = function startCountdown(nowMs) {
    race.buildGrid();
    race.phase = PHASE.COUNTDOWN;
    race.countdownStartMs = nowMs;
    race.raceMs = 0;
    race.timeSec = 0;
    race.message = null;
  };

  // Returns the countdown light index: 0..2 lit, 3 = GO.
  race.countdownLights = function countdownLights(nowMs) {
    const elapsed = nowMs - race.countdownStartMs;
    if (elapsed < 0) return 0;
    return Math.min(3, Math.floor(elapsed / (RACE.countdownMs / 3)));
  };

  race.beginRace = function beginRace(nowMs) {
    race.phase = PHASE.RACING;
    race.raceStartMs = nowMs;
    for (const car of race.cars) car.lapStartMs = nowMs;
  };

  race.pause = function pause() {
    if (race.phase === PHASE.RACING) race.phase = PHASE.PAUSED;
  };
  race.resume = function resume(nowMs) {
    if (race.phase !== PHASE.PAUSED) return;
    // Shift every clock so the pause costs nothing.
    const pausedFor = nowMs - race.pausedAtMs;
    race.raceStartMs += pausedFor;
    race.countdownStartMs += pausedFor;
    for (const car of race.cars) car.lapStartMs += pausedFor;
    race.phase = PHASE.RACING;
  };
  race.markPaused = function markPaused(nowMs) { race.pausedAtMs = nowMs; };

  race.positions = function positions() {
    const order = [...race.cars].sort((a, b) => raceScore(b) - raceScore(a));
    return order.map((car, i) => ({ car, pos: i + 1 }));
  };
  race.playerPosition = function playerPosition() {
    const order = [...race.cars].sort((a, b) => raceScore(b) - raceScore(a));
    return order.indexOf(race.player) + 1;
  };

  race.showMessage = function showMessage(text, nowMs, ms = 2200) {
    race.message = text;
    race.messageUntil = nowMs + ms;
  };

  race.step = function step(dt, nowMs, playerDrive, audio) {
    if (race.phase === PHASE.COUNTDOWN) {
      if (race.countdownLights(nowMs) >= 3) {
        race.beginRace(nowMs);
        if (audio) audio.beep(true);
      } else {
        const lights = race.countdownLights(nowMs);
        if (lights !== race.lastLights) {
          race.lastLights = lights;
          if (audio) audio.beep(false);
        }
      }
      return;
    }
    if (race.phase !== PHASE.RACING) return;

    race.timeSec += dt;
    race.raceMs = nowMs - race.raceStartMs;

    // Player.
    const beforeLap = race.player.lap;
    stepCar(race.player, playerDrive, dt, nowMs);
    if (race.player.lap > beforeLap && race.player.lap <= RACE.laps) {
      if (audio) audio.lap();
      race.showMessage(race.player.lap === RACE.laps ? 'FINAL LAP' : `LAP ${race.player.lap}`, nowMs);
    }
    if (race.player.wrongWay) {
      race.wrongWayMs += dt * 1000;
      if (race.wrongWayMs > 1200) race.showMessage('WRONG WAY — TURN AROUND', nowMs, 1200);
    } else race.wrongWayMs = 0;

    // AI field.
    for (const driver of race.drivers) {
      const d = driveAi(driver, race.player, dt, race.timeSec);
      stepCar(driver.car, d, dt, nowMs);
    }

    // Rubbing is racing: push overlapping cars apart.
    for (let i = 0; i < race.cars.length; i += 1) {
      for (let j = i + 1; j < race.cars.length; j += 1) separateCars(race.cars[i], race.cars[j]);
    }

    // Finishes, in crossing order.
    for (const car of race.cars) {
      if (car.finished && !race.results.includes(car)) {
        race.results.push(car);
        race.finishedCount += 1;
        if (car === race.player) {
          if (audio) audio.finish();
          race.showMessage(`FINISH — ${ordinal(race.results.length)} PLACE`, nowMs, 3000);
        }
      }
    }

    // The race ends when the player finishes and the field has had a moment to
    // cross too — or when the whole field is home.
    if (race.player.finished && race.finishedCount >= Math.min(race.cars.length, 4)) {
      race.phase = PHASE.FINISHED;
    } else if (race.finishedCount === race.cars.length) {
      race.phase = PHASE.FINISHED;
    }
  };

  race.reset = function reset() {
    race.phase = PHASE.TITLE;
    race.cars = [];
    race.drivers = [];
    race.player = null;
    race.message = null;
    race.results = [];
  };

  return race;
}

// Race score: laps completed, then distance along the current lap. Higher wins.
function raceScore(car) {
  const lapDone = car.finished ? RACE.laps + 1 : car.lap - 1;
  return lapDone * track.count + Math.max(0, car.progress);
}

export function makeSeededRace(seed) {
  return makeRace(makeRng(seed));
}
