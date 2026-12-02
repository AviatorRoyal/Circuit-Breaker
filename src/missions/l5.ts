/**
 * LEVEL 5 — EMBEDDED SYSTEMS: "Beacon" firmware bench.
 * Concepts: GPIO, PWM, ADC transfer function, polling loops, bit-banged UART
 * timing, datasheet interpretation. Introduces the programming workstation.
 * Programs only ever drive the game's isolated virtual ATmega328P pins.
 */
import type { Challenge, ChallengeResult, MissionSpec, Wave } from '../core/types';
import { Rng } from '../core/rng';
import { capacitor, finishBoard, led, mk, psu, resistor, testpoint } from './parts';
import { ev, numeric } from './common';
import { edgesOf, sampleWave, type RunTrace } from '../program/runtime';
import { decodeUART } from '../sim/protocols';

const tri = (t: number) => {
  const ph = (t % 0.02) / 0.02;
  return 0.2 + 4.6 * (ph < 0.5 ? 2 * ph : 2 - 2 * ph);
};

export function genL5(seed: number): MissionSpec {
  const r = new Rng(seed);
  const pf = r.pick([500, 800, 1000, 1250, 2000]);
  const pd = r.pick([20, 25, 30, 40]);
  const vth = r.pick([1.8, 2.25, 2.7, 3.15]);
  const pos = r.range(0.2, 0.8);
  const vpot = 5 * (1 - pos);
  const potCode = Math.floor((vpot * 1024) / 5);
  const txByte = potCode >> 2;
  const adcStim = (ch: number, t: number) => (ch === 0 ? tri(t) : ch === 1 ? vpot : 0);

  const atmega: Record<string, string> = {
    '1': 'PD3', '2': 'PD4', '3': 'GND', '4': 'VCC', '5': 'GND', '6': 'VCC', '7': 'PB6', '8': 'PB7', '9': 'PD5', '10': 'PD6', '11': 'PD7', '12': 'PB0',
    '13': 'PB1', '14': 'PB2', '15': 'PB3', '16': 'PB4', '17': 'PB5', '18': 'AVCC', '19': 'ADC6', '20': 'AREF', '21': 'AGND', '22': 'ADC7', '23': 'PC0', '24': 'PC1',
    '25': 'PC2', '26': 'PC3', '27': 'PC4', '28': 'PC5', '29': 'PC6', '30': 'PD0', '31': 'PD1', '32': 'PD2',
  };
  const comps = [
    psu('J1', 6, 32, 90, '5V', 5.0),
    mk({
      ref: 'U1', kind: 'mcu', fp: 'tqfp', pins: 32, x: 42, y: 30, names: atmega,
      nets: { VCC: '5V', GND: 'GND', AGND: 'GND', AVCC: '5V', AREF: 'AREF', PB1: 'LED_PWM', PD2: 'CMP_OUT', PD3: 'TXD_BB', PC0: 'ADC0', PC1: 'ADC1', PB6: 'XTAL1', PB7: 'XTAL2', PC6: 'RESET' },
      sim: { t: 'MCU', rq: 500, vdd: 'VCC', gnd: 'GND', waves: {} }, bom: 'ATMEGA328P-AU 8-bit AVR, TQFP-32 (blank)', marking: 'ATMEGA328P\nAU 2231',
      partNumber: 'ATMEGA328P-AU', manufacturer: 'Microchip', description: '8-bit AVR MCU, 32 KB flash, 10-bit ADC', qrh: 'p-atmega328p', rth: 70,
    }),
    mk({
      ref: 'Y1', kind: 'crystal', fp: 'crystal', x: 42, y: 47, names: { '1': '1', '2': '2' }, nets: { '1': 'XTAL1', '2': 'XTAL2' }, sim: { t: 'NONE' },
      bom: '16.000 MHz crystal, HC-49/S', marking: '16.000', partNumber: 'ECS-160-20-4X', manufacturer: 'ECS', description: '16 MHz quartz crystal (not simulated electrically)',
    }),
    capacitor('C3', 33, 52, 90, 'XTAL1', 'GND', 22e-12, { smd: true }),
    capacitor('C4', 51, 52, 90, 'XTAL2', 'GND', 22e-12, { smd: true }),
    capacitor('C1', 30, 16, 0, '5V', 'GND', 100e-9, { smd: true }),
    capacitor('C2', 56, 40, 90, 'AREF', 'GND', 100e-9, { smd: true }),
    resistor('R5', 54, 16, 0, '5V', 'RESET', 10e3, { smd: true }),
    resistor('R1', 66, 22, 0, 'LED_PWM', 'LEDA', 330, { smd: true }),
    led('D1', 76, 22, 0, 'LEDA', 'GND', 'red', true),
    resistor('R3', 66, 32, 0, 'CMP_OUT', 'LEDB', 330, { smd: true }),
    led('D2', 76, 32, 0, 'LEDB', 'GND', 'green', true),
    mk({
      ref: 'J2', kind: 'connector', fp: 'header', pins: 2, x: 16, y: 50, names: { '1': 'SIG', '2': 'GND' }, nets: { SIG: 'SIG_IN', GND: 'GND' },
      sim: { t: 'SIG', fn: tri, rint: 50 }, bom: 'Signal-generator input, 2-pin header', marking: 'SIG', partNumber: 'PH1-02-UA', manufacturer: 'Adam Tech',
      description: 'Virtual function generator: 0.2–4.8 V triangle, 50 Hz', qrh: 'adc',
    }),
    resistor('R2', 24, 40, 90, 'SIG_IN', 'ADC0', 1e3, { smd: true }),
    mk({
      ref: 'RV1', kind: 'pot', fp: 'trimmer', x: 18, y: 18, names: { '1': '1', '2': 'W', '3': '3' }, nets: { '1': 'GND', W: 'ADC1', '3': '5V' },
      sim: { t: 'POT', r: 10e3, pos }, bom: '10 kΩ cermet trimmer', marking: '103', partNumber: '3362P-1-103LF', manufacturer: 'Bourns', description: 'Single-turn trimmer (set at factory)', qrh: 'resistors',
    }),
    testpoint('TP1', 86, 12, 'LED_PWM', 'PWM'),
    testpoint('TP2', 86, 42, 'CMP_OUT', 'CMP'),
    testpoint('TP3', 70, 50, 'TXD_BB', 'TXD'),
    testpoint('TP4', 10, 8, 'ADC1', 'POT'),
    testpoint('TP5', 28, 58, 'ADC0', 'ADC0'),
    testpoint('TP6', 86, 54, 'GND', 'GND'),
  ];
  // POT is 1-W-3 with pos measured from pad 1 (GND): V(W) = 5 V × (1 − pos)
  comps.find((c) => c.ref === 'RV1')!.sim = { t: 'POT', r: 10e3, pos: 1 - pos };
  const board = finishBoard({
    id: `L5-${seed}`, name: 'FWB-5 "Beacon" firmware bench', w: 96, h: 62, layers: ['top', 'bottom'],
    components: comps, faults: [], voids: {}, netLayer: {}, powerRef: 'J1', sim: { dt: 5e-6, duration: 0.04 }, revision: 'Rev A', maskColor: '#0d3b3b',
    silk: [{ x: 4, y: 5, text: 'FWB-5 REV A', size: 2.2 }],
  });

  const challenges: Challenge[] = [
    {
      id: 'c1', title: 'C1 · PWM status pulse',
      spec: [`Drive a ${pf} Hz rectangular wave with ${pd} % duty cycle (high time / period) on PB1.`, 'It must start within 2 ms of reset and run for the whole 40 ms window.', 'Tolerance: frequency ±1.5 %, duty ±1.5 points, period jitter < 1 %.'],
      pins: ['PB1'], duration: 0.04, adc: adcStim, reference: 'gpio',
      starter: `# C1 — PWM status pulse on PB1\n# Either bit-bang with write()/delay_us() or use pwm(pin, freq_hz, duty_pct)\npin_mode(PB1, OUTPUT)\n\nloop {\n  write(PB1, HIGH)\n  delay_us(500)\n  write(PB1, LOW)\n  delay_us(500)\n}\n`,
      hints: ['Period T = 1/f. High time = T × duty.', `For ${pf} Hz the period is ${(1e6 / pf).toFixed(0)} µs.`, 'Hardware PWM avoids loop overhead: pwm(PB1, f, duty) then an empty loop or just let the program end.'],
      evaluate: (tr) => evalPwm(tr, pf, pd),
    },
    {
      id: 'c2', title: 'C2 · Threshold comparator',
      spec: [`ADC0 receives a 50 Hz triangle (0.2 → 4.8 V). AVCC = AREF = 5.00 V, 10-bit ADC.`, `Drive PD2 HIGH whenever V(ADC0) > ${vth.toFixed(2)} V, LOW otherwise.`, 'Response must track the input continuously for 40 ms (≥ 97 % agreement away from the crossing).'],
      pins: ['PD2'], duration: 0.04, adc: adcStim, reference: 'adc',
      starter: `# C2 — software comparator\n# adc_read(ch) returns 0..1023 and takes ~104 µs per conversion\npin_mode(PD2, OUTPUT)\nconst THRESHOLD = 512   # <-- compute the correct code!\n\nloop {\n  let code = adc_read(0)\n  if code > THRESHOLD {\n    write(PD2, HIGH)\n  } else {\n    write(PD2, LOW)\n  }\n}\n`,
      hints: ['ATmega328P datasheet: ADC = V_IN × 1024 / V_REF.', `Threshold code = floor(${vth.toFixed(2)} × 1024 / 5).`],
      evaluate: (tr) => evalComparator(tr, vth),
    },
    {
      id: 'c3', title: 'C3 · Bit-banged UART beacon',
      spec: ['Read the trimmer RV1 on ADC1, take the top 8 bits of the 10-bit result (code >> 2).', 'Transmit that byte on PD3 as UART 2400 baud, 8N1, LSB first, idle HIGH.', 'Idle HIGH for at least one bit time before the start bit; transmit at least once within 40 ms.'],
      pins: ['PD3'], duration: 0.04, adc: adcStim, reference: 'uart',
      starter: `# C3 — bit-banged UART (2400 baud 8N1) on PD3\nconst BIT_US = 417\npin_mode(PD3, OUTPUT)\nwrite(PD3, HIGH)\ndelay_us(1000)\n\nfn send(b) {\n  write(PD3, LOW)          # start bit\n  delay_us(BIT_US)\n  # TODO: 8 data bits, LSB first, then a stop bit\n  write(PD3, HIGH)\n  delay_us(BIT_US)\n}\n\nsend(0x55)\n`,
      hints: ['for i in 0..8 { write(PD3, bit(b, i)); delay_us(BIT_US) }', 'let v = adc_read(1) >> 2  then send(v).', 'Bit time at 2400 baud = 416.7 µs.'],
      evaluate: (tr) => evalUart(tr, txByte),
    },
  ];

  return {
    id: `L5-${seed}`, template: 'L5', level: 5, seed, title: 'Write the Beacon', codename: 'BEACON', difficulty: 'Embedded',
    timeLimit: 25 * 60, allowPause: true,
    device: 'FWB-5 "Beacon": a blank ATmega328P bench board with status LEDs, a function-generator input on ADC0 and a factory-set trimmer on ADC1. Its firmware was lost.',
    briefing: [
      'Rewrite the beacon firmware in BenchScript on the programming workstation (laptop → IDE, or press P).',
      'Each routine is verified against its specification on the virtual hardware. Flash your code to the board and confirm the result with the oscilloscope or logic analyser.',
      'You will need the ATmega328P ADC transfer function from the QRH datasheet entry.',
    ],
    docs: ['Schematic', 'ATmega328P datasheet (QRH)', 'BenchScript reference (QRH)'],
    boards: [board],
    challenges,
    firmwareTarget: { board: 0, ref: 'U1', pinPads: { PB1: 'PB1', PD2: 'PD2', PD3: 'PD3' }, stimulus: (pin, t) => (pin === 'ADC0' ? tri(t) : 0) },
    objectives: [
      numeric({ id: 'o1', prompt: `Datasheet: what 10-bit ADC code corresponds to ${vth.toFixed(2)} V with AREF = 5.00 V?`, unit: 'code', answer: Math.floor((vth * 1024) / 5), tolAbs: 1,
        explanation: `ADC = V_IN·1024/V_REF = ${vth}·1024/5 = ${((vth * 1024) / 5).toFixed(1)} → ${Math.floor((vth * 1024) / 5)}.`, concepts: ['ADC transfer function', 'Datasheet interpretation'], qrh: ['adc', 'p-atmega328p'],
        hints: ['Look up "ADC conversion result" in the ATmega328P entry.'] }),
      { id: 'o2', kind: 'program', challenge: 'c1', prompt: `Program C1: ${pf} Hz, ${pd} % PWM on PB1 (submit from the IDE).`, answer: 'pass', explanation: 'Timing verified against the specification.', concepts: ['PWM', 'GPIO'], qrh: ['gpio', 'benchscript'], hints: ['Use pwm(PB1, f, duty) for exact timing.'] },
      { id: 'o3', kind: 'program', challenge: 'c2', prompt: `Program C2: comparator at ${vth.toFixed(2)} V on PD2.`, answer: 'pass', explanation: 'Output tracked the ADC input.', concepts: ['ADC', 'Polling loops'], qrh: ['adc', 'benchscript'], hints: ['Fix the THRESHOLD constant using objective 1.'] },
      { id: 'o4', kind: 'program', challenge: 'c3', prompt: 'Program C3: bit-banged UART beacon of the RV1 reading on PD3.', answer: 'pass', explanation: 'Frame decoded correctly at 2400 baud.', concepts: ['UART', 'Timing constraints'], qrh: ['uart', 'benchscript'], hints: ['Send 8 data bits LSB first between a LOW start bit and a HIGH stop bit.'] },
    ],
    evidence: [
      ev.tool('e1', 'ATmega328P datasheet consulted', 'qrh', (e) => e.refs.includes('p-atmega328p') || e.refs.includes('adc')),
      ev.tool('e2', 'Firmware flashed to the board', 'ide', (e) => e.kind === 'flash'),
      ev.tool('e3', 'Board output verified on the scope', 'scope', (e) => ['LED_PWM', 'CMP_OUT', 'TXD_BB'].some((n) => e.nets.includes(n))),
      ev.tool('e4', 'Board output verified on the logic analyser', 'la', (e) => ['LED_PWM', 'CMP_OUT', 'TXD_BB'].some((n) => e.nets.includes(n))),
      ev.dmm('e5', 'RV1 wiper voltage measured', 'vdc', 'ADC1', 'GND', { powered: true }),
    ],
    tools: { available: ['dmm', 'scope', 'la', 'ide', 'qrh', 'schematic', 'notebook', 'micro'], recommended: ['ide', 'scope', 'qrh'], slots: 5 },
    relevantTools: ['ide', 'scope', 'la', 'qrh', 'schematic', 'notebook', 'dmm'],
    concepts: ['GPIO', 'PWM', 'ADC', 'UART', 'Firmware debugging', 'Datasheet interpretation'],
    qrh: ['benchscript', 'gpio', 'adc', 'uart', 'p-atmega328p'],
  };
}

function result(checks: ChallengeResult['checks']): ChallengeResult {
  const ok = checks.filter((c) => c.ok).length;
  return { pass: checks.every((c) => c.ok), score: Math.round((ok / checks.length) * 100), checks };
}

export function evalPwm(tr: RunTrace, f: number, duty: number): ChallengeResult {
  const w = tr.pins['PB1'];
  const { rise, fall } = edgesOf(w);
  const r = rise.filter((t) => t >= 0.002);
  const checks: ChallengeResult['checks'] = [];
  checks.push({ label: 'Program ran without errors', ok: !tr.error, detail: tr.error ? `line ${tr.error.line}: ${tr.error.msg}` : `${tr.steps} statements` });
  checks.push({ label: 'Output starts within 2 ms', ok: rise.length > 0 && rise[0] <= 0.002, detail: rise.length ? `first edge at ${(rise[0] * 1e3).toFixed(3)} ms` : 'no rising edge' });
  if (r.length < 3) {
    checks.push({ label: 'At least 10 full cycles', ok: false, detail: `${Math.max(0, r.length - 1)} cycles` });
    return result(checks);
  }
  const periods = r.slice(1).map((t, i) => t - r[i]);
  const mean = periods.reduce((a, b) => a + b, 0) / periods.length;
  const sd = Math.sqrt(periods.reduce((a, b) => a + (b - mean) ** 2, 0) / periods.length);
  const highs = r.map((t) => {
    const fe = fall.find((x) => x > t);
    return fe !== undefined ? fe - t : NaN;
  }).filter((x) => !isNaN(x));
  const dmeas = (highs.reduce((a, b) => a + b, 0) / Math.max(1, highs.length) / mean) * 100;
  const fmeas = 1 / mean;
  const lastEdge = Math.max(rise[rise.length - 1], fall[fall.length - 1] ?? 0);
  checks.push({ label: 'At least 10 full cycles', ok: periods.length >= 10, detail: `${periods.length} cycles` });
  checks.push({ label: `Frequency ${f} Hz ±1.5 %`, ok: Math.abs(fmeas / f - 1) <= 0.015, detail: `${fmeas.toFixed(1)} Hz` });
  checks.push({ label: `Duty ${duty} % ±1.5`, ok: Math.abs(dmeas - duty) <= 1.5, detail: `${dmeas.toFixed(2)} %` });
  checks.push({ label: 'Period jitter < 1 %', ok: sd / mean < 0.01, detail: `${((sd / mean) * 100).toFixed(3)} %` });
  checks.push({ label: 'Runs for the full window', ok: lastEdge > tr.duration - 3 / f, detail: `last edge ${(lastEdge * 1e3).toFixed(2)} ms` });
  return result(checks);
}

export function evalComparator(tr: RunTrace, vth: number): ChallengeResult {
  const w = tr.pins['PD2'];
  const checks: ChallengeResult['checks'] = [];
  checks.push({ label: 'Program ran without errors', ok: !tr.error, detail: tr.error ? `line ${tr.error.line}: ${tr.error.msg}` : `${tr.steps} statements` });
  let good = 0, total = 0;
  const dt = 50e-6;
  const s = sampleWave(w, 0, dt, Math.floor(tr.duration / dt));
  for (let i = Math.floor(0.001 / dt); i < s.length; i++) {
    const t = i * dt;
    const v = tri(t);
    if (Math.abs(v - vth) < 0.2) continue;
    total++;
    if ((v > vth ? 1 : 0) === s[i]) good++;
  }
  const frac = total ? good / total : 0;
  checks.push({ label: 'PD2 configured and toggling', ok: edgesOf(w).rise.length >= 2, detail: `${edgesOf(w).rise.length} rising edges` });
  checks.push({ label: 'Tracks threshold ≥ 97 %', ok: frac >= 0.97, detail: `${(frac * 100).toFixed(1)} % agreement` });
  return result(checks);
}

export function evalUart(tr: RunTrace, byte: number): ChallengeResult {
  const w: Wave = tr.pins['PD3'];
  const checks: ChallengeResult['checks'] = [];
  checks.push({ label: 'Program ran without errors', ok: !tr.error, detail: tr.error ? `line ${tr.error.line}: ${tr.error.msg}` : `${tr.steps} statements` });
  const sr = 200e3;
  const bits = sampleWave(w, 0, 1 / sr, Math.floor(tr.duration * sr));
  const frames = decodeUART(bits, sr, 2400);
  const idleOk = frames.length > 0 && bits.slice(Math.max(0, frames[0].t0 - Math.round(sr / 2400)), frames[0].t0).every((b) => b === 1);
  checks.push({ label: 'Idle HIGH ≥ 1 bit before start', ok: idleOk, detail: frames.length ? 'ok' : 'no frame detected' });
  const f = frames[0];
  checks.push({ label: 'Valid 8N1 frame (stop bit high)', ok: !!f && f.kind === 'byte', detail: f ? f.label : 'none' });
  checks.push({ label: `Payload = 0x${byte.toString(16).toUpperCase().padStart(2, '0')} (ADC1 >> 2)`, ok: !!f && f.value === byte, detail: f ? `received 0x${(f.value ?? 0).toString(16).toUpperCase().padStart(2, '0')}` : '—' });
  return result(checks);
}
