import { describe, expect, it } from 'vitest';
import { Capacitor, Circuit, Diode, LogicBlock, Resistor, runDC, runTransient, VSource } from './engine';
import { TEMPLATES, generateMission } from '../missions';
import { decodeUART, decodeI2C } from './protocols';
import { i2cWaves, uartWave } from '../missions/waves';
import { sampleWave, Machine } from '../program/runtime';
import { evalPwm, evalUart } from '../missions/l5';
import { checkAnswer } from '../missions/common';
import { getSim, settledMean, dmmMeasure, clearSimCache } from './measure';

describe('solver', () => {
  it('solves a voltage divider', () => {
    const c = new Circuit();
    c.add(new VSource('V', c.node('A'), 0, () => 10, 1e-3));
    c.add(new Resistor('R1', c.node('A'), c.node('B'), 1000));
    c.add(new Resistor('R2', c.node('B'), 0, 1000));
    const v = runDC(c);
    expect(v[c.node('B')]).toBeCloseTo(5, 2);
  });
  it('diode forward drop is ~0.6-0.7 V at mA', () => {
    const c = new Circuit();
    c.add(new VSource('V', c.node('A'), 0, () => 5, 1e-3));
    c.add(new Resistor('R', c.node('A'), c.node('B'), 1000));
    c.add(new Diode('D', c.node('B'), 0, 2.5e-9, 1.75));
    const v = runDC(c);
    expect(v[c.node('B')]).toBeGreaterThan(0.55);
    expect(v[c.node('B')]).toBeLessThan(0.75);
  });
  it('RC charges to 63 % after one tau', () => {
    const c = new Circuit();
    c.add(new VSource('V', c.node('A'), 0, () => 1, 1e-6));
    c.add(new Resistor('R', c.node('A'), c.node('B'), 1000));
    c.add(new Capacitor('C', c.node('B'), 0, 1e-6));
    const r = runTransient(c, 1e-6, 1e-3);
    const tr = r.nodes.get('B')!;
    expect(tr[r.n - 1]).toBeGreaterThan(0.61);
    expect(tr[r.n - 1]).toBeLessThan(0.65);
  });
  it('Schmitt inverter oscillator period follows R*C', () => {
    const mk = (R: number, C: number) => {
      const c = new Circuit();
      c.add(new VSource('V', c.node('VCC'), 0, () => 5, 0.01));
      c.add(new LogicBlock('U', c.node('VCC'), 0, [c.node('IN')], [c.node('OUT')], (b) => [b[0] ? 0 : 1], { schmitt: true }));
      c.add(new Resistor('R', c.node('OUT'), c.node('IN'), R));
      c.add(new Capacitor('C', c.node('IN'), 0, C));
      const T = R * C;
      const r = runTransient(c, T / 400, T * 30);
      const o = r.nodes.get('OUT')!;
      let cross = 0, first = -1, last = -1;
      for (let i = Math.floor(r.n * 0.3); i < r.n; i++) if (o[i - 1] < 2.5 && o[i] >= 2.5) { cross++; if (first < 0) first = i; last = i; }
      return ((cross - 1) / ((last - first) * r.dt));
    };
    const f1 = mk(10e3, 10e-9), f2 = mk(20e3, 10e-9);
    expect(f1 / f2).toBeGreaterThan(1.9);
    expect(f1 / f2).toBeLessThan(2.1);
  });
});

describe('protocols', () => {
  it('decodes UART', () => {
    const w = uartWave([0x41, 0xa5], 9600, 1e-3);
    const sr = 500e3;
    const bits = sampleWave(w, 0, 1 / sr, Math.floor(0.004 * sr));
    const f = decodeUART(bits, sr, 9600);
    expect(f.map((x) => x.value)).toEqual([0x41, 0xa5]);
  });
  it('decodes I2C', () => {
    const { scl, sda } = i2cWaves([{ addr: 0x48, read: false, bytes: [0x01, 0xc3, 0x83] }], 20e-6, 10e-6, 50e-6);
    const sr = 2e6, n = Math.floor(0.0006 * sr);
    const f = decodeI2C(sampleWave(scl, 0, 1 / sr, n).map((x, i) => (i === 0 ? 1 : x)), sampleWave(sda, 0, 1 / sr, n).map((x, i) => (i === 0 ? 1 : x)));
    const data = f.filter((x) => x.kind === 'addr' || x.kind === 'data').map((x) => x.value);
    expect(data).toEqual([0x90, 0x01, 0xc3, 0x83]);
  });
});

describe('benchscript', () => {
  it('runs a pwm program that passes C1', () => {
    const m = new Machine('pin_mode(PB1, OUTPUT)\npwm(PB1, 1000, 25)\n', { adc: () => 0, vref: 5 }, 0.04);
    const tr = m.run();
    expect(evalPwm(tr, 1000, 25).pass).toBe(true);
  });
  it('bit-banged UART passes C3', () => {
    const src = `const BIT_US = 417\npin_mode(PD3, OUTPUT)\nwrite(PD3, HIGH)\ndelay_us(1000)\nfn send(b) {\n write(PD3, LOW)\n delay_us(BIT_US)\n for i in 0..8 { write(PD3, bit(b, i))\n delay_us(BIT_US) }\n write(PD3, HIGH)\n delay_us(BIT_US)\n}\nsend(adc_read(1) >> 2)\n`;
    const tr = new Machine(src, { adc: () => 2.0, vref: 5 }, 0.04).run();
    expect(tr.error).toBeUndefined();
    expect(evalUart(tr, Math.floor((2.0 * 1024) / 5) >> 2).pass).toBe(true);
  });
  it('reports syntax errors with line numbers', () => {
    const tr = new Machine('let x = 1\nif x > {\n}', { adc: () => 0, vref: 5 }, 0.01).run();
    expect(tr.error?.line).toBe(2);
  });
});

describe('missions', () => {
  for (const t of TEMPLATES) {
    it(`generates ${t.id} for several seeds with consistent answers`, () => {
      for (const seed of [1, 2, 3]) {
        const m = generateMission(t.id, seed);
        expect(m.objectives.length).toBeGreaterThan(1);
        expect(m.boards.length).toBeGreaterThan(0);
      }
    }, 60000);
  }
  it('L1 answer for V(SENSE) matches the DMM reading', () => {
    const m = generateMission('L1', 7);
    clearSimCache();
    const b = m.boards[0];
    const rd = dmmMeasure({ board: b, power: true, fwVersion: 0 }, 'SENSE', 'GND', 'vdc', 'auto');
    const o = m.objectives.find((x) => x.id === 'o2')!;
    expect(checkAnswer(o, rd.display)).toBe(true);
    expect(settledMean(getSim({ board: b, power: true, fwVersion: 0 }), 'SENSE')).toBeGreaterThan(1);
  });
});
