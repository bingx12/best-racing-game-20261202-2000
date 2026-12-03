// Ember Circuit — entry point.
// One job: boot the canvas, run the frame loop, wire input to the race, spawn
// particles and sound from what the physics did, and expose a small debug handle
// (window.__game) the play-test reads. Nothing else lives here.

import { VIEW, KEYS, PLAYER_CARS } from './config.js';
import { makeRace, makeSeededRace, PHASE } from './race.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { renderFrame, makeCamera, spawnSparks, spawnSmoke, spawnSpeedLines, addSkid } from './render.js';
import { applyShotScene } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function resize() {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
}
resize();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 20261202);
const shotScene = params.get('shot');

const race = makeSeededRace(seed);
const input = makeInput(canvas);
const audio = makeAudio();
const camera = makeCamera();

// Staged screenshot scenes run before the first frame: the game is already in a
// real, playable state when the shutter falls.
let shotReady = false;
if (shotScene) {
  const scene = applyShotScene(race, shotScene, seed, null);
  shotReady = scene.ready;
  window.__shotNote = scene.note;
}
window.__shotReady = shotReady || !shotScene;

let lastMs = performance.now();
let simDebt = 0;
let frameSteps = 0;
const STEP = 1 / 60;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function frame(nowMs) {
  // Fixed-step simulation: accumulate real elapsed time and step the race in
  // 1/60 s slices, so the game runs at true speed even when the renderer can
  // only manage a few frames a second (software rendering, slow machines).
  // Backlog beyond 8 steps is dropped rather than spiralled after.
  let wall = (nowMs - lastMs) / 1000;
  lastMs = nowMs;
  if (!(wall > 0)) wall = 0;
  if (wall > 0.25) wall = 0.25;
  simDebt += wall;
  // Edge input is snapshotted and consumed only on a frame that actually steps
  // the simulation: at high frame rates most frames take zero steps, and
  // clearing the edge there would swallow the keypress before any step saw it.
  if (simDebt >= STEP) {
    input.snapshot();
    let steps = 0;
    while (simDebt >= STEP && steps < 8) {
      stepOnce(STEP, nowMs);
      simDebt -= STEP;
      steps += 1;
    }
    if (steps === 8) simDebt = 0;
    input.poll();
    frameSteps = steps;
  }

  renderFrame(ctx, race, camera, VIEW.width, VIEW.height, nowMs, frameSteps * STEP);
  requestAnimationFrame(frame);
}

function stepOnce(dt, nowMs) {
  // Title-screen input: arrows / click pick a car, Enter / click starts.
  if (race.phase === PHASE.TITLE) {
    if (input.wasPressed(KEYS.left)) race.selectCar(race.selectedCar - 1);
    if (input.wasPressed(KEYS.right)) race.selectCar(race.selectedCar + 1);
    if (input.mouse.clicked && race.titleCards) {
      for (const card of race.titleCards) {
        if (input.mouse.clickX >= card.x && input.mouse.clickX <= card.x + card.w &&
            input.mouse.clickY >= card.y && input.mouse.clickY <= card.y + card.h) {
          race.selectCar(card.index);
        }
      }
      if (race.startButton && input.mouse.clickX >= race.startButton.x &&
          input.mouse.clickX <= race.startButton.x + race.startButton.w &&
          input.mouse.clickY >= race.startButton.y && input.mouse.clickY <= race.startButton.y + race.startButton.h) {
        audio.unlock();
        race.startCountdown(nowMs);
      }
    }
    if (input.wasPressed(KEYS.confirm)) {
      audio.unlock();
      race.startCountdown(nowMs);
    }
  }

  // Race input.
  if (race.phase === PHASE.RACING) {
    if (input.wasPressed(KEYS.pause)) { race.markPaused(nowMs); race.pause(); }
    if (input.wasPressed(KEYS.restart)) race.startCountdown(nowMs);
  } else if (race.phase === PHASE.PAUSED) {
    if (input.wasPressed(KEYS.pause)) race.resume(nowMs);
    if (input.wasPressed(KEYS.restart)) race.startCountdown(nowMs);
  } else if (race.phase === PHASE.FINISHED) {
    if (input.wasPressed(KEYS.restart)) race.startCountdown(nowMs);
    if (input.wasPressed(KEYS.confirm)) race.reset();
  }
  if (input.wasPressed(KEYS.mute)) audio.setMuted(!audio.muted);

  const drive = race.phase === PHASE.RACING ? input.drive() : { throttle: 0, brake: 0, steer: 0, drift: false };
  const prevBoost = race.player ? race.player.boost : 0;
  race.step(dt, nowMs, drive, audio);

  // Feel: sparks and smoke from what the car just did, speed lines at pace.
  if (race.player && (race.phase === PHASE.RACING || race.phase === PHASE.COUNTDOWN)) {
    const p = race.player;
    if (p.sparks > 0) {
      const bx = p.x - Math.cos(p.angle) * 18, by = p.y - Math.sin(p.angle) * 18;
      if (p.offTrack) spawnSparks(bx, by, 2);
      if (p.drifting) { spawnSmoke(bx, by, 2); addSkid(p.x, p.y, p.angle); }
    }
    if (Math.abs(p.speed) > 380 && Math.random() < 0.5) spawnSpeedLines(p.x, p.y, p.angle, 1);
    if (p.boost > 0 && prevBoost <= 0) audio.boost();
    audio.engine(p.speed, p.def.topSpeed, race.phase === PHASE.RACING);
    audio.skid(p.drifting ? 0.8 : p.offTrack && Math.abs(p.speed) > 60 ? 0.5 : 0);
  } else {
    audio.engine(0, 1, false);
    audio.skid(0);
  }

  if (race.phase === PHASE.RACING && race.player) {
    setStatus(`Lap ${race.player.lap} of 3, ${race.playerPosition()} of ${race.cars.length}, ${Math.round(Math.abs(race.player.speed) * 0.42)} kilometres per hour`);
  } else if (race.phase === PHASE.TITLE) {
    setStatus(`Ember Circuit title screen. ${PLAYER_CARS[race.selectedCar].name} selected. Press Enter to start the race.`);
  }
}

// Debug handle for the play-test: phase, player state and positions.
window.__game = {
  get phase() { return race.phase; },
  get player() {
    const p = race.player;
    if (!p) return null;
    return {
      lap: p.lap, speed: Math.round(p.speed), x: Math.round(p.x), y: Math.round(p.y),
      sample: p.sample, progress: Math.round(p.progress), offTrack: p.offTrack,
      finished: p.finished, bestLapMs: p.bestLapMs, lapTimes: [...p.lapTimes],
    };
  },
  get position() { return race.player ? race.playerPosition() : null; },
  get raceMs() { return race.raceMs; },
  get results() { return race.results.map((c) => c.name); },
  get cars() { return race.cars.map((c) => ({ name: c.name, lap: c.lap, progress: Math.round(c.progress), finished: c.finished })); },
  get selectedCar() { return race.selectedCar; },
  start() { race.startCountdown(performance.now()); },
  select(i) { race.selectCar(i); },
};

requestAnimationFrame(frame);
