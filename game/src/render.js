// Ember Circuit — canvas renderer.
// One job: draw everything — the track and its surroundings, the cars, the
// particles, the HUD, and every screen — from the race state, and nothing else.

import { VIEW, RACE, PLAYER_CARS, formatTime, ordinal, clamp, lerp, makeRng } from './config.js';
import { track, pointAt } from './track.js';
import { PHASE } from './race.js';

// ---- particles: sparks, smoke and speed lines live here, spawned by the loop ----
const particles = [];
export function spawnSparks(x, y, n) {
  for (let i = 0; i < n; i += 1) {
    particles.push({ kind: 'spark', x, y, vx: (Math.random() - 0.5) * 320, vy: (Math.random() - 0.5) * 320, life: 0.35 + Math.random() * 0.25, max: 0.6 });
  }
}
export function spawnSmoke(x, y, n) {
  for (let i = 0; i < n; i += 1) {
    particles.push({ kind: 'smoke', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 14, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life: 1.1 + Math.random() * 0.7, max: 1.8, size: 7 + Math.random() * 9 });
  }
}
export function spawnSpeedLines(x, y, angle, n) {
  for (let i = 0; i < n; i += 1) {
    const a = angle + (Math.random() - 0.5) * 1.1;
    const d = 60 + Math.random() * 90;
    particles.push({ kind: 'line', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * 500, vy: Math.sin(a) * 500, life: 0.22, max: 0.22, angle: a });
  }
}
function stepParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'smoke') p.size += 14 * dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  if (particles.length > 400) particles.splice(0, particles.length - 400);
}

// ---- skid marks: fading dark strokes left by drifting cars ----
const skids = [];
export function addSkid(x, y, angle) {
  skids.push({ x, y, angle, life: 4 });
  if (skids.length > 500) skids.splice(0, skids.length - 500);
}
function stepSkids(dt) {
  for (let i = skids.length - 1; i >= 0; i -= 1) {
    skids[i].life -= dt;
    if (skids[i].life <= 0) skids.splice(i, 1);
  }
}

// ---- scenery: trees, stands and tyre stacks placed once, off the road ----
const rng = makeRng(20261202);
const scenery = [];
{
  for (let i = 0; i < 260; i += 1) {
    const x = rng() * 4200, y = rng() * 2900;
    let minD = Infinity;
    for (let s = 0; s < track.count; s += 14) {
      const dx = track.samples[s][0] - x, dy = track.samples[s][1] - y;
      const d = dx * dx + dy * dy;
      if (d < minD) minD = d;
    }
    if (Math.sqrt(minD) > track.halfWidth + 55) {
      scenery.push({ kind: rng() < 0.72 ? 'tree' : 'tyres', x, y, r: 14 + rng() * 22, rot: rng() * Math.PI * 2 });
    }
  }
}

// Pre-render the grass once: two green tones with a mow pattern.
const grassCanvas = document.createElement('canvas');
grassCanvas.width = 512; grassCanvas.height = 512;
{
  const g = grassCanvas.getContext('2d');
  g.fillStyle = '#3f7a34';
  g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    g.fillStyle = (y / 64) % 2 === 0 ? '#458a39' : '#3a7030';
    g.fillRect(0, y, 512, 64);
  }
  const gr = makeRng(99);
  for (let i = 0; i < 900; i += 1) {
    g.fillStyle = gr() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
    g.fillRect(gr() * 512, gr() * 512, 3 + gr() * 8, 2 + gr() * 4);
  }
}

function pathOf(ctx, samples, close) {
  ctx.beginPath();
  ctx.moveTo(samples[0][0], samples[0][1]);
  for (let i = 1; i < samples.length; i += 1) ctx.lineTo(samples[i][0], samples[i][1]);
  if (close) ctx.closePath();
}

// A car drawn top-down: body silhouette by shape, cabin, nose stripe, wheels.
export function drawCarShape(ctx, def, x, y, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const L = def.shape === 'long' ? 46 : def.shape === 'boxy' ? 40 : 43;
  const W = def.shape === 'boxy' ? 24 : 21;
  ctx.fillStyle = '#101418';
  const wheel = (wx, wy) => { ctx.fillRect(wx - 6, wy - 4, 12, 8); };
  wheel(-L * 0.32, -W / 2 - 2); wheel(-L * 0.32, W / 2 - 6);
  wheel(L * 0.28, -W / 2 - 2); wheel(L * 0.28, W / 2 - 6);
  ctx.fillStyle = def.color;
  ctx.beginPath();
  if (def.shape === 'wedge') {
    ctx.moveTo(L / 2, 0); ctx.lineTo(L * 0.18, -W / 2); ctx.lineTo(-L / 2, -W / 2 + 3);
    ctx.lineTo(-L / 2, W / 2 - 3); ctx.lineTo(L * 0.18, W / 2); ctx.closePath();
  } else if (def.shape === 'long') {
    ctx.moveTo(L / 2, -W * 0.28); ctx.lineTo(L * 0.32, -W / 2); ctx.lineTo(-L * 0.42, -W / 2);
    ctx.lineTo(-L / 2, -W * 0.3); ctx.lineTo(-L / 2, W * 0.3); ctx.lineTo(-L * 0.42, W / 2);
    ctx.lineTo(L * 0.32, W / 2); ctx.lineTo(L / 2, W * 0.28); ctx.closePath();
  } else {
    ctx.moveTo(L / 2 - 4, -W / 2); ctx.lineTo(-L / 2 + 4, -W / 2); ctx.lineTo(-L / 2, -W / 2 + 6);
    ctx.lineTo(-L / 2, W / 2 - 6); ctx.lineTo(-L / 2 + 4, W / 2); ctx.lineTo(L / 2 - 4, W / 2);
    ctx.lineTo(L / 2, W / 2 - 6); ctx.lineTo(L / 2, -W / 2 + 6); ctx.closePath();
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(12,16,22,0.85)';
  ctx.beginPath();
  ctx.ellipse(-L * 0.05, 0, L * 0.2, W * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = def.accent;
  ctx.fillRect(L * 0.18, -2.5, L * 0.24, 5);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawTrack(ctx) {
  // The static layer — grass, asphalt, curbs, pads, start line, scenery — is
  // painted once to an offscreen canvas at half scale and blitted each frame:
  // stroking 1,400-point paths every frame is what made the loop crawl.
  ctx.drawImage(getTrackLayer(), 0, 0, 4200, 2900);
}

// Half-scale offscreen canvas holding everything about the track that never moves.
let trackLayer = null;
function getTrackLayer() {
  if (trackLayer) return trackLayer;
  trackLayer = document.createElement('canvas');
  trackLayer.width = 2100;
  trackLayer.height = 1450;
  const g = trackLayer.getContext('2d');
  g.scale(0.5, 0.5);
  paintStaticTrack(g);
  return trackLayer;
}

function paintStaticTrack(ctx) {
  // Grass.
  const pat = ctx.createPattern(grassCanvas, 'repeat');
  ctx.fillStyle = pat;
  ctx.fillRect(-400, -400, 5000, 3700);

  // Run-off gravel ring just outside the asphalt.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  pathOf(ctx, track.samples, true);
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = track.halfWidth * 2 + 26;
  ctx.stroke();

  // Asphalt.
  pathOf(ctx, track.samples, true);
  ctx.strokeStyle = '#33383f';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();
  // Centre dashes.
  ctx.setLineDash([26, 34]);
  pathOf(ctx, track.samples, true);
  ctx.strokeStyle = 'rgba(240,240,230,0.5)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const p = pointAt(i, side * (track.halfWidth - 5));
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Red/white curbs on the tightest corners.
  ctx.save();
  for (let i = 0; i < track.count; i += 6) {
    if (track.curvature[i] < 0.55) continue;
    for (const side of [-1, 1]) {
      const p = pointAt(i, side * (track.halfWidth + 4));
      ctx.fillStyle = (Math.floor(i / 6) % 2 === 0) ? '#d23b2e' : '#f2ede2';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Boost pads: cyan chevrons on the racing line.
  for (const pad of track.boosts) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    ctx.fillStyle = 'rgba(0,229,255,0.9)';
    for (let k = -1; k <= 1; k += 1) {
      ctx.beginPath();
      ctx.moveTo(k * 16 - 8, -26); ctx.lineTo(k * 16 + 8, 0); ctx.lineTo(k * 16 - 8, 26);
      ctx.lineTo(k * 16 - 2, 0); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Start / finish line: checkers across the road at sample 0.
  const s0 = track.samples[0], h0 = track.headings[0];
  ctx.save();
  ctx.translate(s0[0], s0[1]);
  ctx.rotate(h0);
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 10; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(-9 + r * 9, -track.halfWidth + c * (track.halfWidth * 2 / 10), 9, track.halfWidth * 2 / 10);
    }
  }
  ctx.restore();

  // Scenery.
  for (const s of scenery) {
    if (s.kind === 'tree') {
      ctx.fillStyle = '#1d4d22';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2f7a35';
      ctx.beginPath(); ctx.arc(s.x - s.r * 0.25, s.y - s.r * 0.25, s.r * 0.62, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#15181c';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8e4da';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r * 0.3, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawMinimap(ctx, race, viewW, viewH) {
  const mw = 210, mh = 148;
  const x0 = viewW - mw - 18, y0 = viewH - mh - 16;
  ctx.fillStyle = 'rgba(10,14,18,0.78)';
  ctx.beginPath(); ctx.roundRect(x0 - 8, y0 - 8, mw + 16, mh + 16, 10); ctx.fill();
  const sx = mw / 4200, sy = mh / 2900;
  ctx.save();
  ctx.translate(x0, y0);
  ctx.beginPath();
  for (let i = 0; i < track.count; i += 4) {
    const px = track.samples[i][0] * sx, py = track.samples[i][1] * sy;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#e8e4da';
  ctx.lineWidth = 5;
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car === race.player ? '#ffd23f' : car.def.color;
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, car === race.player ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#cfd6dd';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CINDER LOOP', x0, y0 - 14 + 8);
}

function drawHud(ctx, race, viewW, viewH) {
  const p = race.player;
  if (!p) return;
  const pos = race.playerPosition();
  ctx.fillStyle = 'rgba(10,14,18,0.82)';
  ctx.beginPath(); ctx.roundRect(0, 0, viewW, 64, 0); ctx.fill();

  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText(`${ordinal(pos)} / ${race.cars.length}`, 20, 42);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('POSITION', 20, 16);

  ctx.fillStyle = '#f2f5f7';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(p.lap, RACE.laps)}/${RACE.laps}`, 190, 40);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('LAP', 190, 16);

  ctx.fillStyle = '#f2f5f7';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText(formatTime(race.raceMs), 330, 38);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('TIME', 330, 16);

  ctx.fillStyle = '#7fe3ff';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText(`BEST ${formatTime(p.bestLapMs)}`, 520, 38);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('BEST LAP', 520, 16);

  // Speed, big, bottom-left and off the road.
  const kmh = Math.round(Math.abs(p.speed) * RACE.kphPerUnit);
  ctx.fillStyle = 'rgba(10,14,18,0.82)';
  ctx.beginPath(); ctx.roundRect(14, viewH - 92, 190, 78, 12); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(kmh), 30, viewH - 30);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('km/h', 118, viewH - 32);
  if (p.boost > 0) {
    ctx.fillStyle = '#00e5ff';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('BOOST!', 30, viewH - 66);
  } else if (p.offTrack) {
    ctx.fillStyle = '#ff9d00';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText('OFF TRACK', 30, viewH - 66);
  }

  drawMinimap(ctx, race, viewW, viewH);

  // Transient centre message (not over the results screen, which has its own).
  if (race.message && race.phase !== PHASE.FINISHED && performance.now() < race.messageUntil) {
    ctx.textAlign = 'center';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(race.message, viewW / 2 + 2, 128);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(race.message, viewW / 2, 126);
  }
}

function drawCountdown(ctx, race, nowMs, viewW, viewH) {
  const lights = race.countdownLights(nowMs);
  const cx = viewW / 2, cy = 170;
  ctx.fillStyle = 'rgba(10,14,18,0.85)';
  ctx.beginPath(); ctx.roundRect(cx - 150, cy - 34, 300, 68, 12); ctx.fill();
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(cx - 96 + i * 96, cy, 26, 0, Math.PI * 2);
    ctx.fillStyle = i < lights ? '#ff3b30' : '#3a4148';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (lights >= 3) {
    ctx.textAlign = 'center';
    ctx.font = '800 52px system-ui, sans-serif';
    ctx.fillStyle = '#37e08b';
    ctx.fillText('GO!', cx, cy + 120);
  }
}

function drawTitle(ctx, race, viewW, viewH, mouse) {
  ctx.fillStyle = 'rgba(8,12,16,0.72)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('EMBER CIRCUIT', viewW / 2, 130);
  ctx.fillStyle = '#f2f5f7';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('A top-down sprint around the Cinder Loop — 3 laps, 7 cars, no mercy.', viewW / 2, 168);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText('Arrows / WASD to drive · SPACE to brake & drift · P pause · M mute', viewW / 2, 196);

  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillStyle = '#f2f5f7';
  ctx.fillText('PICK YOUR CAR — ← → or click', viewW / 2, 248);
  const cardW = 250, cardH = 202, gap = 30;
  const total = PLAYER_CARS.length * cardW + (PLAYER_CARS.length - 1) * gap;
  let x = (viewW - total) / 2;
  race.titleCards = [];
  PLAYER_CARS.forEach((def, i) => {
    const selected = i === race.selectedCar;
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.beginPath(); ctx.roundRect(x, 268, cardW, cardH, 14); ctx.fill(); ctx.stroke();
    race.titleCards.push({ x, y: 268, w: cardW, h: cardH, index: i });
    // Car silhouette, drawn large.
    ctx.save();
    ctx.translate(x + cardW / 2, 330);
    ctx.scale(2.4, 2.4);
    ctx.rotate(0);
    drawCarShapeAt(ctx, def);
    ctx.restore();
    ctx.fillStyle = def.color;
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(def.name, x + cardW / 2, 400);
    ctx.fillStyle = '#cfd6dd';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(`Top ${Math.round(def.topSpeed * RACE.kphPerUnit)} km/h · Grip ${def.grip.toFixed(2)}`, x + cardW / 2, 424);
    ctx.fillStyle = '#8b98a5';
    ctx.font = '500 12px system-ui, sans-serif';
    wrapText(ctx, def.blurb, x + cardW / 2, 444, cardW - 28, 15);
    x += cardW + gap;
  });

  ctx.fillStyle = '#37e08b';
  ctx.beginPath(); ctx.roundRect(viewW / 2 - 130, 500, 260, 56, 12); ctx.fill();
  ctx.fillStyle = '#06281a';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('START RACE  ⏎', viewW / 2, 536);
  race.startButton = { x: viewW / 2 - 130, y: 500, w: 260, h: 56 };
  ctx.fillStyle = '#8b98a5';
  ctx.font = '500 13px system-ui, sans-serif';
  ctx.fillText('Boost pads glow cyan · Off the asphalt you crawl · Brake early, win late', viewW / 2, 596);
}

// drawCarShape without translate/rotate, for the title cards (already transformed).
function drawCarShapeAt(ctx, def) {
  const L = def.shape === 'long' ? 46 : def.shape === 'boxy' ? 40 : 43;
  const W = def.shape === 'boxy' ? 24 : 21;
  ctx.fillStyle = '#101418';
  ctx.fillRect(-L * 0.32 - 6, -W / 2 - 6, 12, 8); ctx.fillRect(-L * 0.32 - 6, W / 2 - 2, 12, 8);
  ctx.fillRect(L * 0.28 - 6, -W / 2 - 6, 12, 8); ctx.fillRect(L * 0.28 - 6, W / 2 - 2, 12, 8);
  ctx.fillStyle = def.color;
  ctx.beginPath();
  ctx.moveTo(L / 2, 0); ctx.lineTo(L * 0.18, -W / 2); ctx.lineTo(-L / 2, -W / 2 + 3);
  ctx.lineTo(-L / 2, W / 2 - 3); ctx.lineTo(L * 0.18, W / 2); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(12,16,22,0.85)';
  ctx.beginPath(); ctx.ellipse(-L * 0.05, 0, L * 0.2, W * 0.32, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = def.accent;
  ctx.fillRect(L * 0.18, -2.5, L * 0.24, 5);
}

function wrapText(ctx, text, cx, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, cx, yy);
      line = w; yy += lineH;
    } else line = test;
  }
  ctx.fillText(line, cx, yy);
}

function drawResults(ctx, race, viewW, viewH) {
  ctx.fillStyle = 'rgba(8,12,16,0.78)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  const playerPlace = race.results.indexOf(race.player) + 1;
  ctx.fillStyle = playerPlace === 1 ? '#ffd23f' : '#f2f5f7';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText(playerPlace === 1 ? '🏆 YOU WIN!' : `RACE OVER — ${ordinal(playerPlace || race.cars.length)}`, viewW / 2, 120);
  ctx.fillStyle = '#cfd6dd';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(`Cinder Loop · 3 laps · ${formatTime(race.player.finishMs - race.raceStartMs)} · Best lap ${formatTime(race.player.bestLapMs)}`, viewW / 2, 158);

  const rows = [...race.cars].sort((a, b) => {
    const ra = race.results.indexOf(a), rb = race.results.indexOf(b);
    const pa = ra === -1 ? 99 : ra, pb = rb === -1 ? 99 : rb;
    return pa - pb;
  });
  let y = 210;
  ctx.font = '700 20px system-ui, sans-serif';
  rows.forEach((car, i) => {
    const isPlayer = car === race.player;
    ctx.fillStyle = isPlayer ? 'rgba(255,210,63,0.18)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.roundRect(viewW / 2 - 260, y - 24, 520, 34, 8); ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffd23f' : '#f2f5f7';
    ctx.textAlign = 'left';
    ctx.fillText(`${ordinal(i + 1)}`, viewW / 2 - 244, y);
    ctx.fillStyle = car.def.color;
    ctx.fillRect(viewW / 2 - 196, y - 14, 16, 16);
    ctx.fillStyle = isPlayer ? '#ffd23f' : '#f2f5f7';
    ctx.fillText(`${car.name}${isPlayer ? '  (YOU)' : ''}`, viewW / 2 - 170, y);
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? formatTime(car.finishMs - race.raceStartMs) : '—', viewW / 2 + 244, y);
    y += 42;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#37e08b';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText('Press R to race again · Enter for the title screen', viewW / 2, y + 30);
}

function drawPaused(ctx, viewW, viewH) {
  ctx.fillStyle = 'rgba(8,12,16,0.7)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f2f5f7';
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText('PAUSED', viewW / 2, viewH / 2 - 10);
  ctx.fillStyle = '#8b98a5';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('P to resume · R to restart · M to mute', viewW / 2, viewH / 2 + 30);
}

// ---- main frame ----
export function renderFrame(ctx, race, camera, viewW, viewH, nowMs, dt) {
  stepParticles(dt);
  stepSkids(dt);
  const player = race.player;

  if (race.phase === PHASE.TITLE || !player) {
    // Title: show the whole loop from above, slowly panning.
    ctx.save();
    const zoom = Math.min(viewW / 4400, viewH / 3100);
    ctx.translate(viewW / 2, viewH / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-2100, -1450);
    drawTrack(ctx);
    ctx.restore();
    drawTitle(ctx, race, viewW, viewH);
    return;
  }

  // Camera follows the player, easing toward them, zooming out slightly at speed.
  const targetZoom = lerp(VIEW.zoom, VIEW.zoomFast, clamp(Math.abs(player.speed) / 500, 0, 1));
  camera.zoom += (targetZoom - camera.zoom) * Math.min(1, dt * 2);
  camera.x += (player.x - camera.x) * Math.min(1, dt * 5);
  camera.y += (player.y - camera.y) * Math.min(1, dt * 5);

  ctx.save();
  ctx.translate(viewW / 2, viewH / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  drawTrack(ctx);

  // Skid marks.
  for (const s of skids) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = `rgba(10,10,12,${0.35 * (s.life / 4)})`;
    ctx.fillRect(-9, -3, 18, 6);
    ctx.restore();
  }

  // Cars, furthest first so overlaps read correctly.
  const order = [...race.cars].sort((a, b) => (b.y - a.y));
  for (const car of order) {
    drawCarShape(ctx, car.def, car.x, car.y, car.angle);
    if (car === player) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      ctx.strokeStyle = 'rgba(255,210,63,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // Name tag above AI cars.
    if (car !== player) {
      ctx.fillStyle = 'rgba(10,14,18,0.75)';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(car.name).width + 12;
      ctx.beginPath(); ctx.roundRect(car.x - w / 2, car.y - 46, w, 18, 5); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(car.name, car.x, car.y - 33);
    }
  }

  // Particles.
  for (const p of particles) {
    const a = clamp(p.life / p.max, 0, 1);
    if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,${180 + Math.floor(60 * a)},40,${a})`;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    } else if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(220,220,220,${0.35 * a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Screen-space overlays: the results screen replaces the HUD, it does not sit on it.
  if (race.phase === PHASE.RACING || race.phase === PHASE.PAUSED) {
    drawHud(ctx, race, viewW, viewH);
  }
  if (race.phase === PHASE.COUNTDOWN) {
    drawHud(ctx, race, viewW, viewH);
    drawCountdown(ctx, race, nowMs, viewW, viewH);
  }
  if (race.phase === PHASE.PAUSED) drawPaused(ctx, viewW, viewH);
  if (race.phase === PHASE.FINISHED) drawResults(ctx, race, viewW, viewH);
}

export function makeCamera() {
  return { x: 2100, y: 1450, zoom: VIEW.zoom };
}
