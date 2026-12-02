/**
 * LEVEL 6 — ADVANCED HARDWARE INVESTIGATION: "Barometer" sensor chain.
 * NTC divider -> LM358 non-inverting amplifier -> ADS1115 ADC -> ATtiny85
 * I²C master. Three competing hypotheses (sensor, gain, ADC configuration)
 * must be separated with DMM readings, I²C decoding and the ADS1115
 * datasheet's configuration-register map.
 */
import type { Board, MissionSpec } from '../core/types';
import { Rng } from '../core/rng';
import { capacitor, finishBoard, mk, psu, resistor, testpoint } from './parts';
import { choice, ev, InvalidMission, numeric } from './common';
import { i2cWaves } from './waves';
import { compileBoard } from '../sim/compile';
import { runDC } from '../sim/engine';
import { ohms } from '../core/units';

export const PGA_FSR = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256];

export function buildL6Board(seed: number, idSuffix = '') {
  const r = new Rng(seed);
  const R1 = r.pick([100e3, 120e3]);
  const RTnom = 10e3;
  const Rg = 10e3;
  const Rf = r.pick([22e3, 27e3, 33e3]);
  const fault = r.pick(['sensor', 'gain', 'pga'] as const);
  const rtAct = fault === 'sensor' ? RTnom * r.pick([0.6, 0.68, 1.5]) : RTnom;
  const rfAct = fault === 'gain' ? r.pick([10e3, 12e3, 15e3, 47e3].filter((x) => x !== Rf)) : Rf;
  const pga = fault === 'pga' ? 2 : 1; // index into PGA_FSR (bits 11:9)
  const designG = 1 + Rf / Rg;

  const tiny = { '1': 'PB5', '2': 'PB3', '3': 'PB4', '4': 'GND', '5': 'PB0', '6': 'PB1', '7': 'PB2', '8': 'VCC' };
  const build = (code: number) => {
    const cfg = (1 << 15) | (0b100 << 12) | (pga << 9) | (1 << 8) | (0b100 << 5) | 0b00011;
    const { scl, sda } = i2cWaves([
      { addr: 0x48, read: false, bytes: [0x01, cfg >> 8, cfg & 0xff] },
      { addr: 0x48, read: false, bytes: [0x00] },
      { addr: 0x48, read: true, bytes: [(code >> 8) & 0xff, code & 0xff] },
    ], 60e-6, 10e-6, 80e-6);
    const comps = [
      psu('J1', 6, 30, 90, '5V', 5.0),
      resistor('R1', 20, 14, 90, '5V', 'SENS', R1, { smd: true }),
      mk({
        ref: 'RT1', kind: 'sensor', fp: 'r0805', x: 20, y: 34, rot: 90, names: { '1': '1', '2': '2' }, nets: { '1': 'SENS', '2': 'GND' },
        sim: { t: 'R', r: rtAct }, nominal: RTnom, bom: 'NTC thermistor 10 kΩ ±1 % @ 25 °C, B25/50 = 3380 K, 0603 (sensor element)', marking: '',
        partNumber: 'NCP18XH103F03RB', manufacturer: 'Murata', description: 'NTC thermistor (reference element)', qrh: 'p-ntc', rth: 250,
      }),
      mk({
        ref: 'U1', kind: 'opamp', fp: 'soic', pins: 8, x: 38, y: 26,
        names: { '1': 'OUT1', '2': 'IN1-', '3': 'IN1+', '4': 'GND', '5': 'IN2+', '6': 'IN2-', '7': 'OUT2', '8': 'VCC' },
        nets: { OUT1: 'AMP_OUT', 'IN1-': 'FB', 'IN1+': 'SENS', GND: 'GND', 'IN2+': 'GND', 'IN2-': 'BUF2', OUT2: 'BUF2', VCC: '5V' },
        sim: { t: 'OPAMP', units: [{ p: 'IN1+', n: 'IN1-', out: 'OUT1' }, { p: 'IN2+', n: 'IN2-', out: 'OUT2' }] },
        bom: 'LM358DR dual op-amp, SOIC-8', marking: 'LM358\nTI 2AK', partNumber: 'LM358DR', manufacturer: 'Texas Instruments', description: 'Dual general-purpose op-amp', qrh: 'p-lm358', rth: 120,
      }),
      resistor('R2', 36, 40, 0, 'FB', 'GND', Rg, { smd: true }),
      resistor('R3', 46, 40, 0, 'AMP_OUT', 'FB', Rf, { smd: true, actual: rfAct }),
      capacitor('C1', 38, 14, 0, '5V', 'GND', 100e-9, { smd: true }),
      mk({
        ref: 'U2', kind: 'adc', fp: 'tssop', pins: 10, fpOpt: { pitch: 0.5 }, x: 58, y: 26,
        names: { '1': 'ADDR', '2': 'ALERT', '3': 'GND', '4': 'AIN0', '5': 'AIN1', '6': 'AIN2', '7': 'AIN3', '8': 'VDD', '9': 'SDA', '10': 'SCL' },
        nets: { ADDR: 'GND', AIN0: 'AMP_OUT', AIN1: 'GND', AIN2: 'GND', AIN3: 'GND', GND: 'GND', VDD: '5V', SDA: 'SDA', SCL: 'SCL' },
        sim: { t: 'LOAD', loads: [{ a: 'VDD', b: 'GND', r: 33e3 }] }, bom: 'ADS1115IDGSR 16-bit ΔΣ ADC with PGA, VSSOP-10', marking: 'BOGI',
        partNumber: 'ADS1115IDGSR', manufacturer: 'Texas Instruments', description: '16-bit, 860 SPS, 4-ch ΔΣ ADC with PGA, I²C', qrh: 'p-ads1115', rth: 150,
      }),
      capacitor('C2', 58, 15, 0, '5V', 'GND', 100e-9, { smd: true }),
      resistor('R4', 70, 14, 0, '5V', 'SDA', 4.7e3, { smd: true }),
      resistor('R5', 78, 14, 0, '5V', 'SCL', 4.7e3, { smd: true }),
      capacitor('C5', 70, 44, 90, 'SDA', 'GND', 100e-12, { smd: true }),
      capacitor('C6', 78, 44, 90, 'SCL', 'GND', 100e-12, { smd: true }),
      mk({
        ref: 'U3', kind: 'mcu', fp: 'soic', pins: 8, x: 76, y: 30, names: tiny, nets: { PB0: 'SDA', PB2: 'SCL', VCC: '5V', GND: 'GND' },
        sim: { t: 'MCU', rq: 1200, vdd: 'VCC', gnd: 'GND', waves: { PB0: sda, PB2: scl }, openDrain: ['PB0', 'PB2'] },
        bom: 'ATTINY85-20SU, firmware "BARO v2.4"', marking: 'ATTINY85\n20SU 2219', partNumber: 'ATTINY85-20SU', manufacturer: 'Microchip', description: 'I²C master (USI)', qrh: 'p-attiny85', rth: 120,
      }),
      testpoint('TP1', 12, 46, 'SENS', 'SENS'),
      testpoint('TP2', 50, 50, 'AMP_OUT', 'AMP'),
      testpoint('TP3', 88, 20, 'SDA', 'SDA'),
      testpoint('TP4', 88, 40, 'SCL', 'SCL'),
      testpoint('TP5', 88, 52, 'GND', 'GND'),
      testpoint('TP6', 12, 8, '5V', '5V'),
    ];
    const faults: Board['faults'] = [];
    if (fault === 'sensor') faults.push({ id: 'f1', kind: 'drift', ref: 'RT1', description: `RT1 reads ${ohms(rtAct)} at the reference condition instead of 10 kΩ.` });
    if (fault === 'gain') faults.push({ id: 'f1', kind: 'wrong_value', ref: 'R3', description: `R3 fitted as ${ohms(rfAct)} instead of ${ohms(Rf)}.` });
    if (fault === 'pga') faults.push({ id: 'f1', kind: 'misconfig', ref: 'U3', description: 'Firmware writes PGA = ±2.048 V but scales results as ±4.096 V.' });
    return finishBoard({
      id: `L6-${seed}${idSuffix}`, name: 'SNS-6 "Barometer" sensor chain', w: 96, h: 60, layers: ['top', 'bottom'],
      components: comps, faults, voids: {}, netLayer: {}, powerRef: 'J1', sim: { dt: 0.4e-6, duration: 0.0016 }, revision: 'Rev B',
      maskColor: '#2a1f3d', silk: [{ x: 4, y: 5, text: 'SNS-6 REV B', size: 2.2 }],
    });
  };
  // Phase 1: analogue operating point decides what the ADC converts
  const pre = build(0);
  const { ckt } = compileBoard(pre, { power: true });
  const v = runDC(ckt);
  const vOut = v[ckt.nodeIndex.get('AMP_OUT')!];
  const vSens = v[ckt.nodeIndex.get('SENS')!];
  const fsr = PGA_FSR[pga];
  const code = Math.max(-32768, Math.min(32767, Math.round((vOut / fsr) * 32768)));
  const board = build(code);
  return { board, fault, vOut, vSens, code, fsr, pga, designG, R1, Rf, rtAct, rfAct };
}

export function genL6(seed: number): MissionSpec {
  const r = new Rng(seed ^ 0x6666);
  const a = buildL6Board(seed);
  if (a.code >= 32767 || a.vOut < 0.3) throw new InvalidMission('L6 saturated');
  const expectedVs = (5 * 10e3) / (a.R1 + 10e3);
  const reported = ((a.code * 4.096) / 32768) / a.designG;
  if (Math.abs(reported / expectedVs - 1) < 0.15) throw new InvalidMission('L6 symptom too small');
  const gain = a.vOut / a.vSens;
  const causes = ['RT1 sensor element out of specification', 'Amplifier gain resistor R3 incorrect', 'ADS1115 PGA misconfigured by firmware'];
  const answer = a.fault === 'sensor' ? causes[0] : a.fault === 'gain' ? causes[1] : causes[2];
  return {
    id: `L6-${seed}`, template: 'L6', level: 6, seed, title: 'Three Suspects', codename: 'BAROMETER', difficulty: 'Advanced',
    timeLimit: 22 * 60, allowPause: false,
    device: 'SNS-6 "Barometer": NTC sensor divider → LM358 non-inverting amplifier → ADS1115 16-bit ADC, read over I²C by an ATtiny85.',
    briefing: [
      `At the 25 °C reference condition the firmware reports a sensor voltage of ${reported.toFixed(3)} V. The design value is ${expectedVs.toFixed(3)} V (R1 = ${ohms(a.R1)}, RT1 = 10 kΩ).`,
      `Design notes (Rev A) claim: amplifier gain 1 + R3/R2 = ${a.designG.toFixed(2)}, ADS1115 configured for ±4.096 V full scale. The notes have been wrong before.`,
      'Three engineers blame three different parts. Gather evidence for each hypothesis before you commit — a wrong root cause is a strike.',
    ],
    docs: ['Schematic', 'Rev A design notes (unverified)', 'ADS1115 datasheet (QRH)', 'LM358 datasheet (QRH)'],
    boards: [a.board],
    objectives: [
      choice({ id: 'o1', prompt: 'Decode the ADS1115 configuration-register write on the I²C bus. Which full-scale range (PGA) is selected?', answer: `±${PGA_FSR[a.pga].toFixed(3)} V`,
        options: PGA_FSR.map((x) => `±${x.toFixed(3)} V`),
        explanation: `The write is 0x90 → pointer 0x01, then the 16-bit config word. Bits [11:9] = ${a.pga.toString(2).padStart(3, '0')} → ±${PGA_FSR[a.pga]} V.`,
        concepts: ['I²C decoding', 'Register maps', 'Datasheet interpretation'], qrh: ['i2c', 'p-ads1115', 'la'],
        hints: ['Logic analyser: SCL on one channel, SDA on another, add an I²C decoder.', 'Config register = pointer 0x01. PGA is bits 11:9 of the 16-bit word (MSB byte first).'] }, r),
      numeric({ id: 'o2', prompt: 'Convert the conversion result read back from the ADS1115 into volts (use the actually configured range).', unit: 'V', answer: (a.code * a.fsr) / 32768, tolRel: 0.02,
        explanation: `Code ${a.code} (0x${(a.code & 0xffff).toString(16).toUpperCase()}) × FSR/32768 = ${((a.code * a.fsr) / 32768).toFixed(3)} V — consistent with the DMM at AMP.`,
        concepts: ['ADC transfer function', "Two's complement"], qrh: ['adc', 'p-ads1115'],
        hints: ['The read transaction (0x91) returns MSB then LSB.', 'LSB size = FSR / 32768.'] }),
      numeric({ id: 'o3', prompt: 'Measure the actual amplifier gain V(AMP) / V(SENS).', unit: 'V/V', answer: gain, tolRel: 0.04,
        explanation: `V(AMP)/V(SENS) = ${a.vOut.toFixed(3)} / ${a.vSens.toFixed(3)} = ${gain.toFixed(2)} (design ${a.designG.toFixed(2)}).`,
        concepts: ['Non-inverting amplifier', 'Op-amp gain'], qrh: ['opamp', 'p-lm358'], hints: ['DMM V⎓ at TP1 and TP2 relative to GND.'] }),
      choice({ id: 'o4', prompt: 'What is the root cause of the low/incorrect reading?', answer, options: causes,
        explanation: a.fault === 'sensor' ? `V(SENS) = ${a.vSens.toFixed(3)} V ≠ ${expectedVs.toFixed(3)} V while gain and PGA are correct: RT1 has drifted (${ohms(a.rtAct)}).` :
          a.fault === 'gain' ? `V(SENS) is correct, but the gain is ${gain.toFixed(2)} instead of ${a.designG.toFixed(2)}: R3 is ${ohms(a.rfAct)} (marking ${''}).` :
          'Sensor and gain are correct; the config word selects ±2.048 V but firmware scales as ±4.096 V, so the reported voltage is half the truth.',
        concepts: ['Competing hypotheses', 'Systematic fault isolation'], qrh: ['p-ads1115', 'opamp'],
        hints: ['Each hypothesis predicts something different at SENS, at AMP, and in the I²C data.', 'If SENS and gain are both correct, look at the configuration bits.'] }, r),
    ],
    evidence: [
      ev.dmm('e1', 'Sensor node voltage measured', 'vdc', 'SENS', 'GND', { powered: true }),
      ev.dmm('e2', 'Amplifier output measured', 'vdc', 'AMP_OUT', 'GND', { powered: true }),
      ev.tool('e3', 'I²C traffic decoded', 'la', (e) => e.kind === 'decode' && e.nets.includes('SDA')),
      ev.tool('e4', 'ADS1115 datasheet consulted', 'qrh', (e) => e.refs.includes('p-ads1115')),
      ev.tool('e5', 'I²C edges inspected on the scope', 'scope', (e) => e.nets.includes('SDA') || e.nets.includes('SCL')),
    ],
    tools: { available: ['dmm', 'scope', 'la', 'xray', 'thermal', 'micro', 'qrh', 'schematic', 'notebook'], recommended: [], slots: 5 },
    relevantTools: ['dmm', 'la', 'qrh', 'schematic', 'notebook', 'scope', 'micro'],
    concepts: ['Op-amp gain', 'ADC transfer function', 'I²C', 'Datasheet interpretation', 'Competing hypotheses'],
    qrh: ['p-ads1115', 'i2c', 'opamp', 'adc'],
  };
}
