// Ember Circuit — shared constants, car definitions and track layout.
// One job: every number the rest of the game agrees on lives here.

export const WORLD = { width: 4200, height: 2900 };

// Track: the Cinder Loop, a closed loop through these control points (world units).
// Shape, clockwise from the start straight: long bottom straight, right sweeper,
// top straight with a kink, an S through the top-left, a tight hairpin down the left
// wall, and a chicane back onto the straight.
export const TRACK_POINTS = [
  [600, 2200], [1500, 2200], [2400, 2200], [3050, 2080], [3520, 1780],
  [3680, 1300], [3500, 820], [3000, 520], [2400, 460], [1900, 620],
  [1480, 420], [980, 460], [580, 720], [360, 1180], [430, 1700], [500, 2060],
];
export const TRACK_WIDTH = 116;
export const TRACK_SAMPLES = 1400;

// Race setup.
export const RACE = {
  laps: 3,
  cars: 7,
  countdownMs: 3000,
  // Speeds are world units per second; displayed speed is units * KPH.
  kphPerUnit: 0.42,
  offTrackMax: 150,
  boostSpeed: 620,
  boostSeconds: 1.1,
};

// Player-selectable cars. Each plays differently: top speed, acceleration, grip,
// and a silhouette the eye can tell apart at a glance.
export const PLAYER_CARS = [
  {
    id: 'comet', name: 'COMET', color: '#e8442e', dark: '#8f1d10', accent: '#ffd23f',
    topSpeed: 430, accel: 300, grip: 1.0, shape: 'wedge',
    blurb: 'Balanced all-rounder. Quick everywhere, loose nowhere.',
  },
  {
    id: 'falcon', name: 'FALCON GT', color: '#2e7fe8', dark: '#123a75', accent: '#7fe3ff',
    topSpeed: 485, accel: 265, grip: 0.82, shape: 'long',
    blurb: 'Fastest on the straights. Brake early — it slides.',
  },
  {
    id: 'badger', name: 'BADGER', color: '#37b24d', dark: '#14532a', accent: '#d8ff7f',
    topSpeed: 395, accel: 335, grip: 1.22, shape: 'boxy',
    blurb: 'Grips and goes. Slowest flat out, first out of every corner.',
  },
];

// AI opponents: name, colour, silhouette, pace — and full car physics, so each
// one drives the same stepCar as the player (top speed, acceleration, grip).
export const AI_DRIVERS = [
  { name: 'MARLOWE', color: '#f2a007', dark: '#7a5200', accent: '#ffe08a', shape: 'wedge', pace: 0.985, topSpeed: 424, accel: 295, grip: 1.0 },
  { name: 'OKONKWO', color: '#9b5de5', dark: '#4c1d95', accent: '#d8b4fe', shape: 'long', pace: 0.97, topSpeed: 418, accel: 290, grip: 0.98 },
  { name: 'SATO', color: '#ef476f', dark: '#7f1d3a', accent: '#ffb3c1', shape: 'boxy', pace: 0.955, topSpeed: 412, accel: 288, grip: 1.0 },
  { name: 'LINDQVIST', color: '#06d6a0', dark: '#065f46', accent: '#a7f3d0', shape: 'wedge', pace: 0.94, topSpeed: 406, accel: 285, grip: 1.02 },
  { name: 'DUARTE', color: '#f8f9fa', dark: '#6c757d', accent: '#ced4da', shape: 'long', pace: 0.925, topSpeed: 400, accel: 282, grip: 0.98 },
  { name: 'KOWALSKI', color: '#ff7b00', dark: '#7c2d12', accent: '#fed7aa', shape: 'boxy', pace: 0.905, topSpeed: 394, accel: 280, grip: 1.0 },
];

// Boost pads sit on the racing line at these fractions around the lap.
export const BOOST_SPOTS = [0.06, 0.42, 0.78];

// Canvas / camera.
export const VIEW = { width: 1280, height: 720, zoom: 0.92, zoomFast: 0.8 };

// Input keys.
export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  brake: ['Space'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  confirm: ['Enter'],
};

// Deterministic random: mulberry32, so staged screenshots repeat exactly.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function formatTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor(ms % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
}
export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}
