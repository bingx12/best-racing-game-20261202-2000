// Ember Circuit — keyboard and mouse input.
// One job: read the keys and pointer and hand the game a clean, edge-triggered
// picture of them: held keys, just-pressed keys, and mouse clicks with position.

import { KEYS } from './config.js';

export function makeInput(canvas) {
  const input = {
    held: new Set(),
    pressed: new Set(),   // keys pressed since the last snapshot
    edge: new Set(),      // keys pressed since the last frame's poll; what wasPressed reads
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },
    touchSteer: 0, touchThrottle: 0,
  };

  function codeOf(e) { return e.code; }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.held.add(e.code);
  });
  window.addEventListener('keyup', (e) => input.held.delete(e.code));
  window.addEventListener('blur', () => input.held.clear());

  function canvasPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
  }
  canvas.addEventListener('pointerdown', (e) => {
    const p = canvasPos(e);
    input.mouse.x = p.x; input.mouse.y = p.y;
    input.mouse.clicked = true;
    input.mouse.clickX = p.x; input.mouse.clickY = p.y;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = canvasPos(e);
    input.mouse.x = p.x; input.mouse.y = p.y;
  });

  input.isDown = (names) => names.some((c) => input.held.has(c));
  input.wasPressed = (names) => names.some((c) => input.edge.has(c));

  // Move this frame's edge events into `edge`, once per frame: the simulation
  // may run several fixed steps per frame, and an edge (pause, restart) must
  // fire exactly once no matter how many steps the frame takes.
  input.snapshot = function snapshot() {
    input.edge = new Set(input.pressed);
    input.pressed.clear();
  };

  // Driving state for this frame: steering -1..1, throttle, brake, handbrake.
  input.drive = function drive() {
    const left = input.isDown(KEYS.left), right = input.isDown(KEYS.right);
    const steer = (left ? -1 : 0) + (right ? 1 : 0) + input.touchSteer;
    return {
      steer: Math.max(-1, Math.min(1, steer)),
      throttle: input.isDown(KEYS.up) ? 1 : input.touchThrottle,
      brake: input.isDown(KEYS.down) || input.isDown(KEYS.brake) ? 1 : 0,
      drift: input.isDown(KEYS.brake),
    };
  };

  // Consume the edge-triggered state after the frame has read it.
  input.poll = function poll() {
    input.edge.clear();
    input.mouse.clicked = false;
  };
  return input;
}
