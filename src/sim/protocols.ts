/**
 * Protocol decoders operating on logic-analyser sample buffers (0/1 per sample).
 * They are generic: they decode whatever the simulated circuit produced.
 */

export interface Frame {
  t0: number; // sample index start
  t1: number; // sample index end
  label: string;
  value?: number;
  kind: 'start' | 'stop' | 'addr' | 'data' | 'ack' | 'nack' | 'error' | 'byte';
  rw?: 'R' | 'W';
}

export function decodeUART(bits: Uint8Array, sampleRate: number, baud: number, invert = false): Frame[] {
  const out: Frame[] = [];
  const spb = sampleRate / baud;
  if (spb < 3) return [{ t0: 0, t1: bits.length - 1, label: 'sample rate too low for baud', kind: 'error' }];
  const at = (i: number) => (invert ? 1 - bits[Math.min(bits.length - 1, Math.round(i))] : bits[Math.min(bits.length - 1, Math.round(i))]);
  let i = 1;
  // wait for idle high first
  while (i < bits.length && at(i) === 0) i++;
  while (i < bits.length) {
    if (at(i - 1) === 1 && at(i) === 0) {
      const start = i;
      if (start + spb * 9.5 >= bits.length) break;
      if (at(start + spb * 0.5) !== 0) {
        i++;
        continue;
      }
      let v = 0;
      for (let b = 0; b < 8; b++) v |= at(start + spb * (1.5 + b)) << b;
      const stopOk = at(start + spb * 9.5) === 1;
      out.push({ t0: start, t1: Math.round(start + spb * 10), value: v, kind: stopOk ? 'byte' : 'error', label: stopOk ? hex(v) : `${hex(v)} framing err` });
      i = Math.round(start + spb * 9.6);
    } else i++;
  }
  return out;
}

export function decodeI2C(scl: Uint8Array, sda: Uint8Array): Frame[] {
  const out: Frame[] = [];
  let inTx = false, bitCount = 0, cur = 0, byteStart = 0, byteIndex = 0;
  for (let i = 1; i < scl.length; i++) {
    const sclH = scl[i] === 1 && scl[i - 1] === 1;
    if (sclH && sda[i - 1] === 1 && sda[i] === 0) {
      out.push({ t0: i, t1: i, label: inTx ? 'Sr' : 'S', kind: 'start' });
      inTx = true;
      bitCount = 0;
      cur = 0;
      byteIndex = 0;
      continue;
    }
    if (sclH && sda[i - 1] === 0 && sda[i] === 1) {
      out.push({ t0: i, t1: i, label: 'P', kind: 'stop' });
      inTx = false;
      continue;
    }
    if (inTx && scl[i - 1] === 0 && scl[i] === 1) {
      if (bitCount === 0) byteStart = i;
      if (bitCount < 8) {
        cur = (cur << 1) | sda[i];
        bitCount++;
      } else {
        // ACK bit
        if (byteIndex === 0) {
          out.push({ t0: byteStart, t1: i, value: cur, kind: 'addr', rw: cur & 1 ? 'R' : 'W', label: `${hex(cur >> 1, 2)} ${cur & 1 ? 'R' : 'W'}` });
        } else out.push({ t0: byteStart, t1: i, value: cur, kind: 'data', label: hex(cur) });
        out.push({ t0: i, t1: i, kind: sda[i] ? 'nack' : 'ack', label: sda[i] ? 'NACK' : 'ACK' });
        byteIndex++;
        bitCount = 0;
        cur = 0;
      }
    }
  }
  return out;
}

export function decodeSPI(sck: Uint8Array, mosi: Uint8Array, cs: Uint8Array | null, cpol = 0, cpha = 0): Frame[] {
  const out: Frame[] = [];
  let bit = 0, cur = 0, start = 0;
  const sampleOnRising = (cpol ^ cpha) === 0;
  for (let i = 1; i < sck.length; i++) {
    if (cs && cs[i] === 1) {
      bit = 0;
      cur = 0;
      continue;
    }
    const rising = sck[i - 1] === 0 && sck[i] === 1;
    const falling = sck[i - 1] === 1 && sck[i] === 0;
    if ((sampleOnRising && rising) || (!sampleOnRising && falling)) {
      if (bit === 0) start = i;
      cur = (cur << 1) | mosi[i];
      bit++;
      if (bit === 8) {
        out.push({ t0: start, t1: i, value: cur, kind: 'byte', label: hex(cur) });
        bit = 0;
        cur = 0;
      }
    }
  }
  return out;
}

export function hex(v: number, w = 2) {
  return '0x' + v.toString(16).toUpperCase().padStart(w, '0');
}
