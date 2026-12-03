// Ember Circuit — synthesised sound.
// One job: every sound the game makes, built live with WebAudio — no audio files,
// no copied music. Engine hum follows speed, skids scrape, boost zaps, the
// countdown beeps, and a small original bassline loops under the race.

export function makeAudio() {
  const audio = {
    ctx: null, master: null, engineOsc: null, engineGain: null, engineFilter: null,
    skidSrc: null, skidGain: null, musicTimer: null, muted: false, started: false,
    musicStep: 0,
  };

  function ensure() {
    if (audio.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = audio.muted ? 0 : 0.5;
      audio.master.connect(audio.ctx.destination);
      // Engine: two detuned saws through a lowpass, pitch follows speed.
      audio.engineOsc = audio.ctx.createOscillator();
      audio.engineOsc.type = 'sawtooth';
      audio.engineOsc.frequency.value = 55;
      const osc2 = audio.ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 28;
      audio.engineFilter = audio.ctx.createBiquadFilter();
      audio.engineFilter.type = 'lowpass';
      audio.engineFilter.frequency.value = 700;
      audio.engineGain = audio.ctx.createGain();
      audio.engineGain.gain.value = 0;
      audio.engineOsc.connect(audio.engineFilter);
      osc2.connect(audio.engineFilter);
      audio.engineFilter.connect(audio.engineGain);
      audio.engineGain.connect(audio.master);
      audio.engineOsc.start();
      osc2.start();
      audio.engineOsc2 = osc2;
      // Skid: looped noise through a bandpass.
      const len = audio.ctx.sampleRate;
      const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      audio.skidSrc = audio.ctx.createBufferSource();
      audio.skidSrc.buffer = buf;
      audio.skidSrc.loop = true;
      const bp = audio.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 1.2;
      audio.skidGain = audio.ctx.createGain();
      audio.skidGain.gain.value = 0;
      audio.skidSrc.connect(bp);
      bp.connect(audio.skidGain);
      audio.skidGain.connect(audio.master);
      audio.skidSrc.start();
      audio.started = true;
      startMusic();
      return true;
    } catch {
      return false;
    }
  }

  // Original loop: a driving bassline in A minor over a hat tick.
  // 16 steps a bar, 132 BPM: A1 A1 C2 E2 | A1 A1 G1 E2 | F1 F1 A1 C2 | G1 G1 B1 D2.
  const BASS = [55, 0, 55, 0, 65.41, 0, 82.41, 0, 55, 0, 55, 0, 49, 0, 82.41, 0,
                43.65, 0, 43.65, 0, 55, 0, 65.41, 0, 49, 0, 49, 0, 61.74, 0, 73.42, 0];
  function startMusic() {
    if (audio.musicTimer) return;
    const stepMs = 60000 / 132 / 4;
    audio.musicTimer = setInterval(() => {
      if (!audio.ctx || audio.ctx.state !== 'running') return;
      const step = audio.musicStep % 32;
      const freq = BASS[step];
      if (freq > 0) blip(freq, stepMs * 0.9 / 1000, 'triangle', 0.16, 300);
      if (step % 4 === 2) blip(6000, 0.03, 'square', 0.03, 6000); // hat tick
      audio.musicStep += 1;
    }, stepMs);
  }

  function blip(freq, dur, type, vol, filterFreq) {
    if (!audio.ctx) return;
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    if (filterFreq) {
      const f = audio.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filterFreq;
      osc.connect(f); f.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(audio.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  audio.unlock = function unlock() {
    if (ensure() && audio.ctx.state === 'suspended') audio.ctx.resume();
  };
  audio.setMuted = function setMuted(m) {
    audio.muted = m;
    if (audio.master) audio.master.gain.value = m ? 0 : 0.5;
  };
  audio.engine = function engine(speed, topSpeed, racing) {
    if (!audio.ctx || !audio.engineOsc) return;
    const f = clamp01(speed / topSpeed);
    const target = racing ? 0.05 + f * 0.075 : 0;
    audio.engineGain.gain.setTargetAtTime(target, audio.ctx.currentTime, 0.08);
    audio.engineOsc.frequency.setTargetAtTime(52 + f * 165, audio.ctx.currentTime, 0.08);
    audio.engineOsc2.frequency.setTargetAtTime(26 + f * 82, audio.ctx.currentTime, 0.08);
    audio.engineFilter.frequency.setTargetAtTime(500 + f * 2600, audio.ctx.currentTime, 0.1);
  };
  audio.skid = function skid(amount) {
    if (!audio.ctx || !audio.skidGain) return;
    audio.skidGain.gain.setTargetAtTime(clamp01(amount) * 0.09, audio.ctx.currentTime, 0.06);
  };
  audio.beep = function beep(final) {
    if (!ensure()) return;
    blip(final ? 880 : 440, final ? 0.5 : 0.18, 'sine', 0.22);
  };
  audio.boost = function boost() {
    if (!ensure()) return;
    if (!audio.ctx) return;
    const t = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(1320, t + 0.35);
    const gain = audio.ctx.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(gain); gain.connect(audio.master);
    osc.start(t); osc.stop(t + 0.42);
  };
  audio.lap = function lap() {
    if (!ensure()) return;
    blip(660, 0.12, 'sine', 0.2);
    setTimeout(() => blip(990, 0.2, 'sine', 0.2), 120);
  };
  audio.finish = function finish() {
    if (!ensure()) return;
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.35, 'triangle', 0.2), i * 140));
  };
  return audio;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
