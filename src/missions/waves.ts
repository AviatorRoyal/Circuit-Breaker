/** Builders for digital stimulus waveforms driven by behavioural MCUs. */
import type { Level, Wave } from '../core/types';

export function clockWave(freq: number, duty = 0.5, phase = 0): Wave {
  const p = 1 / freq;
  return { t: [phase, phase + p * duty], v: [1, 0], period: p };
}

/** UART 8N1 frames, LSB first, idle high. Returns wave (optionally periodic). */
export function uartWave(bytes: number[], baud: number, t0: number, period?: number): Wave {
  const bt = 1 / baud;
  const t: number[] = [0], v: Level[] = [1];
  let tt = t0;
  for (const b of bytes) {
    const bits = [0];
    for (let i = 0; i < 8; i++) bits.push((b >> i) & 1);
    bits.push(1);
    for (const bit of bits) {
      t.push(tt);
      v.push(bit as Level);
      tt += bt;
    }
  }
  return compact({ t, v, period });
}

/** Bit pattern changing at fixed intervals. */
export function patternWave(bits: number[], interval: number, phase: number): Wave {
  const t: number[] = [], v: Level[] = [];
  bits.forEach((b, i) => {
    t.push(phase + i * interval);
    v.push(b as Level);
  });
  return { t, v, period: bits.length * interval };
}

export interface I2CTx {
  addr: number;
  read: boolean;
  bytes: number[]; // for writes: data; for reads: data returned by slave
}

/**
 * Open-drain I2C bus waveforms (level 1 = released). The slave's ACK and read
 * data bits are merged into SDA as they appear on the wire.
 */
export function i2cWaves(txs: I2CTx[], t0: number, bitTime: number, gap: number): { scl: Wave; sda: Wave } {
  const q = bitTime / 4;
  const scl: [number, Level][] = [[0, 1]];
  const sda: [number, Level][] = [[0, 1]];
  let t = t0;
  for (const tx of txs) {
    // START: SDA falls while SCL high
    sda.push([t, 0]);
    t += q * 2;
    scl.push([t, 0]);
    const sendByte = (b: number, ackLevel: Level) => {
      for (let i = 7; i >= 0; i--) {
        sda.push([t + q, ((b >> i) & 1) as Level]);
        scl.push([t + 2 * q, 1]);
        scl.push([t + 4 * q, 0]);
        t += bitTime;
      }
      sda.push([t + q, ackLevel]);
      scl.push([t + 2 * q, 1]);
      scl.push([t + 4 * q, 0]);
      t += bitTime;
    };
    sendByte((tx.addr << 1) | (tx.read ? 1 : 0), 0);
    tx.bytes.forEach((b, i) => sendByte(b, tx.read ? (i === tx.bytes.length - 1 ? 1 : 0) : 0));
    // STOP: SDA low, SCL high, then SDA rises
    sda.push([t + q, 0]);
    scl.push([t + 2 * q, 1]);
    sda.push([t + 3 * q, 1]);
    t += bitTime + gap;
  }
  const mk = (arr: [number, Level][]): Wave => compact({ t: arr.map((x) => x[0]), v: arr.map((x) => x[1]) });
  return { scl: mk(scl), sda: mk(sda) };
}

function compact(w: Wave): Wave {
  const t: number[] = [], v: Level[] = [];
  const idx = w.t.map((_, i) => i).sort((a, b) => w.t[a] - w.t[b] || a - b);
  for (const i of idx) {
    if (t.length && Math.abs(t[t.length - 1] - w.t[i]) < 1e-12) {
      v[v.length - 1] = w.v[i];
      continue;
    }
    if (v.length && v[v.length - 1] === w.v[i]) continue;
    t.push(w.t[i]);
    v.push(w.v[i]);
  }
  return { t, v, period: w.period };
}
