/** Web Audio sound effects — synthesised, no audio assets. */
let ctx: AudioContext | null = null;
let enabled = true;
let volume = 0.5;
let beepOsc: OscillatorNode | null = null;

export function configureSound(on: boolean, vol: number) {
  enabled = on;
  volume = vol;
  if (!on) continuityBeep(false);
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.15, when = 0) {
  const a = ac();
  if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  const t0 = a.currentTime + when;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain * volume, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  click: () => tone(1800, 0.03, 'square', 0.05),
  probe: () => tone(900, 0.05, 'triangle', 0.08),
  lock: () => tone(660, 0.08, 'triangle', 0.1),
  correct: () => { tone(880, 0.12, 'sine', 0.12); tone(1320, 0.18, 'sine', 0.1, 0.1); },
  wrong: () => { tone(220, 0.25, 'sawtooth', 0.1); tone(180, 0.3, 'sawtooth', 0.08, 0.15); },
  tick: () => tone(1200, 0.04, 'square', 0.05),
  success: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'sine', 0.12, i * 0.12)),
  alarm: () => { for (let i = 0; i < 6; i++) { tone(880, 0.22, 'square', 0.12, i * 0.5); tone(587, 0.22, 'square', 0.12, i * 0.5 + 0.25); } },
  power: (on: boolean) => tone(on ? 440 : 330, 0.08, 'triangle', 0.08),
};

/** Continuous continuity beeper (≈2.7 kHz), like a real DMM. */
export function continuityBeep(on: boolean) {
  const a = on ? ac() : ctx;
  if (!a) return;
  if (on && !beepOsc) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'square';
    o.frequency.value = 2700;
    g.gain.value = 0.04 * volume;
    o.connect(g).connect(a.destination);
    o.start();
    beepOsc = o;
  } else if (!on && beepOsc) {
    beepOsc.stop();
    beepOsc = null;
  }
}
