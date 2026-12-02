/**
 * LEVEL 2 — CIRCUIT ANALYST: "Metronome" Schmitt-trigger RC oscillator.
 * Concepts: RC time constant, capacitor charge/discharge, RC low-pass ripple,
 * transistor saturation, fault diagnosis by comparing design vs measurement.
 * Introduces the oscilloscope.
 */
import type { Board, MissionSpec } from '../core/types';
import { Rng } from '../core/rng';
import { capacitor, finishBoard, led, mk, npn, psu, resistor, testpoint } from './parts';
import { choice, ev, InvalidMission, numeric } from './common';
import { getSim, settledFreq, settledMinMax } from '../sim/measure';
import { ohms, si } from '../core/units';

export function buildL2Board(seed: number, faulty: boolean, idSuffix = ''): { board: Board; meta: L2Meta } {
  const r = new Rng(seed);
  const R1 = r.pick([10e3, 15e3, 22e3, 33e3]);
  const C1 = r.pick([10e-9, 22e-9, 47e-9]);
  const R2 = 4.7e3;
  const R3 = r.pick([270, 330, 390]);
  const T0 = R1 * C1 * 0.909;
  // pick an RC filter with tau/T in [3, 10] so that the ripple is measurable
  const filt: [number, number][] = [];
  for (const R4 of [4.7e3, 10e3, 22e3, 47e3]) for (const C2 of [100e-9, 220e-9, 470e-9, 1e-6]) {
    const k = (R4 * C2) / T0;
    if (k >= 3 && k <= 10) filt.push([R4, C2]);
  }
  if (!filt.length) throw new InvalidMission('no filter');
  const [R4, C2] = r.pick(filt);
  const faultKind = r.pick(['cap', 'res'] as const);
  const capFactor = r.pick([0.45, 0.55, 0.62]);
  const E = [6.8e3, 10e3, 15e3, 22e3, 33e3, 47e3];
  const wrongR = r.pick(E.filter((x) => Math.abs(x / R1 - 1) > 0.3 && Math.abs(x / R1 - 1) < 1.6));
  const C1act = faulty && faultKind === 'cap' ? C1 * capFactor : C1;
  const R1act = faulty && faultKind === 'res' ? wrongR : R1;

  const U1names: Record<string, string> = { '1': '1A', '2': '1Y', '3': '2A', '4': '2Y', '5': '3A', '6': '3Y', '7': 'GND', '8': '4Y', '9': '4A', '10': '5Y', '11': '5A', '12': '6Y', '13': '6A', '14': 'VCC' };
  const comps = [
    psu('J1', 7, 30, 90, '5V', 5.0),
    capacitor('C3', 40, 15, 0, '5V', 'GND', 100e-9, { smd: true }),
    mk({
      ref: 'U1', kind: 'logic', fp: 'soic', pins: 14, x: 40, y: 27, names: U1names,
      nets: { '1A': 'OSC_IN', '1Y': 'OSC_OUT', '2A': 'GND', '3A': 'GND', '4A': 'GND', '5A': 'GND', '6A': 'GND', VCC: '5V', GND: 'GND' },
      sim: { t: 'GATES', schmitt: true, gates: [1, 2, 3, 4, 5, 6].map((i) => ({ fn: 'not' as const, ins: [`${i}A`], out: `${i}Y` })) },
      bom: 'SN74HC14D hex Schmitt-trigger inverter, SOIC-14', marking: 'HC14\nTI 3BK', partNumber: 'SN74HC14D', manufacturer: 'Texas Instruments',
      description: 'Hex Schmitt-trigger inverter', qrh: 'p-sn74hc14', rth: 90,
    }),
    resistor('R1', 40, 38, 0, 'OSC_OUT', 'OSC_IN', R1, { smd: true, actual: R1act }),
    capacitor('C1', 27, 38, 90, 'OSC_IN', 'GND', C1, { smd: true, actual: C1act }),
    resistor('R2', 56, 33, 0, 'OSC_OUT', 'QB', R2, { smd: true }),
    npn('Q1', 67, 33, 0, 'QC', 'QB', 'GND'),
    resistor('R3', 66, 18, 0, '5V', 'LEDA', R3, { smd: true }),
    led('D1', 76, 24, 90, 'LEDA', 'QC', 'red', true),
    resistor('R4', 52, 47, 0, 'OSC_OUT', 'FILT', R4, { smd: true }),
    capacitor('C2', 63, 50, 90, 'FILT', 'GND', C2, { smd: true }),
    testpoint('TP1', 50, 13, 'OSC_OUT', 'OSC'),
    testpoint('TP2', 18, 46, 'OSC_IN', 'RC'),
    testpoint('TP3', 74, 51, 'FILT', 'FILT'),
    testpoint('TP4', 82, 37, 'QC', 'Q1C'),
    testpoint('TP5', 84, 52, 'GND', 'GND'),
    testpoint('TP6', 18, 13, '5V', '5V'),
  ];
  const faults: Board['faults'] = [];
  if (faulty && faultKind === 'cap') faults.push({ id: 'f1', kind: 'drift', ref: 'C1', description: `C1 has lost ${Math.round((1 - capFactor) * 100)} % of its capacitance (${si(C1act, 'F')} measured vs ${si(C1, 'F')} BOM).` });
  if (faulty && faultKind === 'res') faults.push({ id: 'f1', kind: 'wrong_value', ref: 'R1', description: `R1 fitted as ${ohms(wrongR)} (code ${''}) instead of ${ohms(R1)}.` });

  const period = T0 * (R1act / R1) * (C1act / C1);
  const dt = Math.min(period, T0) / 300;
  const duration = Math.max(40 * Math.max(period, T0), 7 * R4 * C2);
  const board = finishBoard({
    id: `L2-${seed}${faulty ? '' : '-nominal'}${idSuffix}`, name: 'OSC-2 "Metronome" timing module', w: 90, h: 60, layers: ['top', 'bottom'],
    components: comps, faults, voids: {}, netLayer: { OSC_IN: 'top', OSC_OUT: 'top' }, powerRef: 'J1', sim: { dt, duration }, revision: 'Rev C',
    maskColor: '#123a2a',
    silk: [{ x: 4, y: 5, text: 'OSC-2 REV C', size: 2.2 }, { x: 4, y: 57, text: '5V BENCH', size: 1.4 }],
  });
  return { board, meta: { R1, C1, R4, C2, faultKind, R1act, C1act } };
}

interface L2Meta { R1: number; C1: number; R4: number; C2: number; faultKind: 'cap' | 'res'; R1act: number; C1act: number }

export function l2Analysis(seed: number, idSuffix = '') {
  const nominal = buildL2Board(seed, false, idSuffix);
  const actual = buildL2Board(seed, true, idSuffix);
  const f0 = settledFreq(getSim({ board: nominal.board, power: true, fwVersion: 0 }), 'OSC_OUT');
  const sim = getSim({ board: actual.board, power: true, fwVersion: 0 });
  const f = settledFreq(sim, 'OSC_OUT');
  const [flo, fhi] = settledMinMax(sim, 'FILT');
  const [qlo] = settledMinMax(sim, 'QC');
  if (!(f0 > 0 && f > 0 && Math.abs(f / f0 - 1) > 0.2 && fhi - flo > 0.03)) throw new InvalidMission('L2 validation failed');
  const tau0 = actual.meta.R1 * actual.meta.C1;
  const tauAct = tau0 * (f0 / f);
  return { ...actual, f0, f, ripple: fhi - flo, vcesat: qlo, tau0, tauAct };
}

export function genL2(seed: number): MissionSpec {
  const r = new Rng(seed ^ 0x55aa);
  const a = l2Analysis(seed);
  const { board, meta } = a;
  return {
    id: `L2-${seed}`, template: 'L2', level: 2, seed, title: 'Drifting Beat', codename: 'METRONOME', difficulty: 'Analyst',
    timeLimit: 15 * 60, allowPause: true,
    device: 'OSC-2 "Metronome": a Schmitt-trigger RC oscillator that blinks a status LED through transistor Q1 and feeds an RC-filtered telemetry line.',
    briefing: [
      `Design documentation states the oscillator runs at f₀ = ${a.f0.toFixed(0)} Hz with the BOM values R1 = ${ohms(meta.R1)} and C1 = ${si(meta.C1, 'F')}. Field units are blinking at the wrong rate.`,
      'Power the module from the 5 V bench supply, capture the waveforms with the oscilloscope, and decide which timing component has drifted.',
      'Remember: resistors can be measured in-circuit with power OFF; ceramic capacitors carry no marking and cannot be read visually.',
    ],
    docs: ['Full schematic', 'BOM with design frequency', 'SN74HC14 datasheet'],
    boards: [board],
    objectives: [
      numeric({
        id: 'o1', prompt: 'Measure the oscillator frequency at TP1 (OSC).', unit: 'Hz', answer: a.f, tolRel: 0.03,
        explanation: `The capture shows ${a.f.toFixed(0)} Hz, ${((a.f / a.f0 - 1) * 100).toFixed(0)} % off the ${a.f0.toFixed(0)} Hz design value.`,
        concepts: ['Oscilloscope frequency measurement'], qrh: ['scope', 'rc'], hints: ['Put CH1 on TP1, use the FREQ measurement or the time cursors.', 'Adjust time/div until 2–5 cycles fill the screen.'],
      }),
      numeric({
        id: 'o2', prompt: 'Measure the peak-to-peak ripple at TP3 (FILT, after R4/C2).', unit: 'V', answer: a.ripple, tolRel: 0.12, tolAbs: 0.01,
        explanation: `R4·C2 = ${si(meta.R4 * meta.C2, 's')} ≫ the oscillator period, so FILT averages the square wave leaving a ${(a.ripple * 1000).toFixed(0)} mVpp triangular ripple.`,
        concepts: ['RC low-pass filter', 'Capacitor charging'], qrh: ['rc', 'scope'], hints: ['Use AC coupling or a vertical offset with a small V/div.', 'Vpp measurement uses the whole record, cursors work too.'],
      }),
      numeric({
        id: 'o3', prompt: 'Measure Q1\'s saturated collector voltage V_CE(sat) at TP4 while the LED is on (minimum level).', unit: 'V', answer: a.vcesat, tolAbs: 0.04, tolRel: 0.25,
        explanation: `With ~0.9 mA base drive and ~${(((5 - 1.9) / 330) * 1000).toFixed(0)} mA collector current, Q1 is driven hard into saturation: V_CE ≈ ${(a.vcesat * 1000).toFixed(0)} mV.`,
        concepts: ['BJT saturation', 'Transistor switch'], qrh: ['bjt', 'p-2n3904'], hints: ['Look at the low level of TP4 on the scope with 50–100 mV/div.', 'The MIN measurement reports the low level.'],
      }),
      choice({
        id: 'o4', prompt: 'Which timing component deviates from its BOM value?', answer: meta.faultKind === 'cap' ? 'C1' : 'R1', options: ['R1', 'C1', 'R4', 'C2'],
        explanation: meta.faultKind === 'cap' ? `R1 measures ${ohms(meta.R1)} in-circuit (power off), so the frequency error must come from C1.` : `R1 is marked and measures ${ohms(meta.R1act)} instead of ${ohms(meta.R1)}.`,
        concepts: ['Fault isolation', 'RC time constant'], qrh: ['rc', 'resistors', 'capacitors'], hints: ['The period is proportional to R1·C1. Which of the two can you measure directly?', 'Power OFF, ohms mode across R1. The 0.45 V low-power ohms source will not turn on Q1\'s junction.'],
      }, r),
      numeric({
        id: 'o5', prompt: 'Estimate the actual R1·C1 time constant of the timing network.', unit: 'µs', answer: a.tauAct * 1e6, tolRel: 0.1,
        explanation: `The period scales with R1·C1, so τ = τ₀·f₀/f = ${(a.tau0 * 1e6).toFixed(0)} µs × ${(a.f0).toFixed(0)}/${a.f.toFixed(0)} ≈ ${(a.tauAct * 1e6).toFixed(0)} µs.`,
        concepts: ['RC time constant', 'Proportional reasoning'], qrh: ['rc', 'p-sn74hc14'], hints: ['τ₀ = R1·C1 from the BOM.', 'f ∝ 1/(R·C) for this oscillator, independent of the exact thresholds.'],
      }),
    ],
    evidence: [
      ev.tool('e1', 'Oscillator captured on scope', 'scope', (e) => e.nets.includes('OSC_OUT') || e.nets.includes('OSC_IN')),
      ev.tool('e2', 'RC charge waveform at C1 observed', 'scope', (e) => e.nets.includes('OSC_IN')),
      ev.tool('e3', 'Filter ripple captured', 'scope', (e) => e.nets.includes('FILT')),
      ev.tool('e4', 'Q1 collector captured', 'scope', (e) => e.nets.includes('QC')),
      ev.dmm('e5', 'R1 measured in-circuit, power off', 'ohm', 'OSC_OUT', 'OSC_IN', { powered: false }),
    ],
    tools: { available: ['dmm', 'scope', 'micro', 'qrh', 'schematic', 'notebook', 'thermal'], recommended: ['dmm', 'scope', 'schematic'], slots: 5 },
    relevantTools: ['dmm', 'scope', 'qrh', 'schematic', 'notebook', 'micro'],
    concepts: ['RC time constant', 'Capacitor charging', 'Voltage division', 'BJT switch', 'Fault diagnosis'],
    qrh: ['rc', 'scope', 'bjt', 'p-sn74hc14', 'p-2n3904'],
  };
}
