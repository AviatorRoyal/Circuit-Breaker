/**
 * LEVEL 3 — DIGITAL SYSTEMS: "Sequencer" logic board.
 * Concepts: gate truth tables, NAND/NOR, flip-flops, counters with
 * asynchronous clear, UART framing, timing diagrams. Introduces the logic
 * analyser and protocol decoding.
 */
import type { Board, GateFn, MissionSpec } from '../core/types';
import { Rng } from '../core/rng';
import { capacitor, finishBoard, mk, psu, testpoint } from './parts';
import { choice, ev, InvalidMission, numeric } from './common';
import { clockWave, patternWave, uartWave } from './waves';
import { getSim, trace } from '../sim/measure';
import { decodeUART } from '../sim/protocols';

const GATE_PART: Record<string, string> = { nand: 'SN74HC00', nor: 'SN74HC02', and: 'SN74HC08', or: 'SN74HC32', xor: 'SN74HC86' };
const GATE_NAME: Record<string, string> = { nand: 'NAND', nor: 'NOR', and: 'AND', or: 'OR', xor: 'XOR' };

export function buildL3Board(seed: number, idSuffix = '', hideDocs = true) {
  const r = new Rng(seed);
  const fclk = r.pick([1000, 1250, 2000]);
  const gate = r.pick(['nand', 'nor', 'and', 'or', 'xor'] as const);
  const token = r.int(0x10, 0xef);
  const bitsPairs: [number, number][] = r.shuffle([[0, 0], [0, 1], [1, 0], [1, 1], [0, 1], [1, 1], [1, 0], [0, 0]] as [number, number][]);
  const decodes: [string, string, number][] = [['QB', 'QD', 10], ['QC', 'QD', 12], ['QA', 'QD', 9], ['QB', 'QC', 6], ['QA', 'QC', 5]];
  const [qa, qb, modulus] = r.pick(decodes);

  const tiny = { '1': 'PB5', '2': 'PB3', '3': 'PB4', '4': 'GND', '5': 'PB0', '6': 'PB1', '7': 'PB2', '8': 'VCC' };
  const std = { '1': '1A', '2': '1B', '3': '1Y', '4': '2A', '5': '2B', '6': '2Y', '7': 'GND', '8': '3Y', '9': '3A', '10': '3B', '11': '4Y', '12': '4A', '13': '4B', '14': 'VCC' };
  const nor = { '1': '1Y', '2': '1A', '3': '1B', '4': '2Y', '5': '2A', '6': '2B', '7': 'GND', '8': '3A', '9': '3B', '10': '3Y', '11': '4A', '12': '4B', '13': '4Y', '14': 'VCC' };
  const gates = (fn: GateFn) => [1, 2, 3, 4].map((i) => ({ fn, ins: [`${i}A`, `${i}B`], out: `${i}Y` }));
  const unusedIn = { '2A': 'GND', '2B': 'GND', '3A': 'GND', '3B': 'GND', '4A': 'GND', '4B': 'GND' };

  const comps = [
    psu('J1', 6, 34, 90, '5V', 5.0),
    mk({
      ref: 'U1', kind: 'mcu', fp: 'soic', pins: 8, x: 20, y: 18, names: tiny, nets: { PB0: 'CLK', PB1: 'DA', PB2: 'DB', PB3: 'TX', VCC: '5V', GND: 'GND' },
      sim: {
        t: 'MCU', rq: 1200, vdd: 'VCC', gnd: 'GND',
        waves: {
          PB0: clockWave(fclk, 0.5),
          PB1: patternWave(bitsPairs.map((p) => p[0]), 1 / fclk, 0.5 / fclk),
          PB2: patternWave(bitsPairs.map((p) => p[1]), 1 / fclk, 0.5 / fclk),
          PB3: uartWave([0x4b, 0x3d, token, 0x0a], 9600, 0.0012, 0.008),
        },
      },
      bom: 'ATTINY85-20SU 8-bit AVR MCU, SOIC-8 (factory firmware v1.3)', marking: 'ATTINY85\n20SU 2214', partNumber: 'ATTINY85-20SU', manufacturer: 'Microchip',
      description: '8-bit AVR microcontroller (pre-programmed)', qrh: 'p-attiny85', rth: 120,
    }),
    capacitor('C1', 20, 9, 0, '5V', 'GND', 100e-9, { smd: true }),
    mk({
      ref: 'U2', kind: 'logic', fp: 'soic', pins: 14, x: 46, y: 18, names: gate === 'nor' ? nor : std,
      nets: { '1A': 'DA', '1B': 'DB', '1Y': 'Y', ...unusedIn, VCC: '5V', GND: 'GND' },
      sim: { t: 'GATES', gates: gates(gate) }, bom: 'Quad 2-input gate, SOIC-14 (see notes)', marking: '', partNumber: 'UNKNOWN (marking removed)',
      manufacturer: 'unknown', description: 'Quad 2-input logic gate — top marking ground off', rth: 90,
    }),
    mk({
      ref: 'U3', kind: 'logic', fp: 'soic', pins: 14, x: 72, y: 18,
      names: { '1': '1CLR', '2': '1D', '3': '1CLK', '4': '1PRE', '5': '1Q', '6': '1QN', '7': 'GND', '8': '2QN', '9': '2Q', '10': '2PRE', '11': '2CLK', '12': '2D', '13': '2CLR', '14': 'VCC' },
      nets: { '1CLR': '5V', '1D': 'Y', '1CLK': 'CLK', '1PRE': '5V', '1Q': 'Q', '2PRE': '5V', '2CLR': '5V', '2D': 'GND', '2CLK': 'GND', VCC: '5V', GND: 'GND' },
      sim: { t: 'DFF', units: [{ d: '1D', clk: '1CLK', clr: '1CLR', pre: '1PRE', q: '1Q', qn: '1QN' }, { d: '2D', clk: '2CLK', clr: '2CLR', pre: '2PRE', q: '2Q', qn: '2QN' }] },
      bom: 'SN74HC74D dual D flip-flop, SOIC-14', marking: 'HC74\nTI 2CK', partNumber: 'SN74HC74D', manufacturer: 'Texas Instruments', description: 'Dual positive-edge D flip-flop with preset/clear', qrh: 'p-sn74hc74', rth: 90,
    }),
    mk({
      ref: 'U4', kind: 'logic', fp: 'soic', pins: 16, x: 46, y: 42,
      names: { '1': 'CLR', '2': 'CLK', '3': 'A', '4': 'B', '5': 'C', '6': 'D', '7': 'ENP', '8': 'GND', '9': 'LOAD', '10': 'ENT', '11': 'QD', '12': 'QC', '13': 'QB', '14': 'QA', '15': 'RCO', '16': 'VCC' },
      nets: { CLR: 'CLR_N', CLK: 'CLK', A: 'GND', B: 'GND', C: 'GND', D: 'GND', ENP: '5V', LOAD: '5V', ENT: '5V', QA: 'QA', QB: 'QB', QC: 'QC', QD: 'QD', RCO: 'RCO', VCC: '5V', GND: 'GND' },
      sim: { t: 'CNT161' }, bom: 'SN74HC161D 4-bit synchronous binary counter (async clear), SOIC-16', marking: 'HC161\nTI 1AK', partNumber: 'SN74HC161D', manufacturer: 'Texas Instruments',
      description: '4-bit binary counter, asynchronous clear', qrh: 'p-sn74hc161', rth: 85,
    }),
    mk({
      ref: 'U5', kind: 'logic', fp: 'soic', pins: 14, x: 72, y: 42, names: std,
      nets: { '1A': qa, '1B': qb, '1Y': 'CLR_N', ...unusedIn, VCC: '5V', GND: 'GND' },
      sim: { t: 'GATES', gates: gates('nand') }, bom: 'SN74HC00D quad 2-input NAND, SOIC-14', marking: 'HC00\nTI 3AK', partNumber: 'SN74HC00D', manufacturer: 'Texas Instruments',
      description: 'Quad 2-input NAND gate', qrh: 'p-sn74hc00', rth: 90,
    }),
    capacitor('C2', 46, 9, 0, '5V', 'GND', 100e-9, { smd: true }),
    capacitor('C3', 72, 9, 0, '5V', 'GND', 100e-9, { smd: true }),
    capacitor('C4', 46, 52, 0, '5V', 'GND', 100e-9, { smd: true }),
    testpoint('TP1', 10, 52, 'TX', 'TX'),
    testpoint('TP2', 22, 30, 'CLK', 'CLK'),
    testpoint('TP3', 58, 29, 'Y', 'Y'),
    testpoint('TP4', 86, 29, 'Q', 'Q'),
    testpoint('TP5', 86, 52, 'CLR_N', '/CLR'),
    testpoint('TP6', 22, 52, 'GND', 'GND'),
  ];
  if (hideDocs) {
    const u5 = comps.find((c) => c.ref === 'U5')!;
    u5.doc = { hideNets: [qa, qb] };
  }
  const faults: Board['faults'] = [{ id: 'f1', kind: 'marking_removed', ref: 'U2', description: 'U2 top marking deliberately ground off.' }];
  const board = finishBoard({
    id: `L3-${seed}${idSuffix}`, name: 'LOG-3 "Sequencer" logic board', w: 96, h: 60, layers: ['top', 'bottom'],
    components: comps, faults, voids: {}, netLayer: {}, powerRef: 'J1', sim: { dt: 2e-6, duration: 0.024 }, revision: 'Rev A',
    maskColor: '#0f2f44', silk: [{ x: 4, y: 5, text: 'LOG-3', size: 2.2 }],
  });
  return { board, gate, token, modulus, fclk, qa, qb };
}

export function l3Analysis(seed: number, idSuffix = '', hideDocs = true) {
  const b = buildL3Board(seed, idSuffix, hideDocs);
  const sim = getSim({ board: b.board, power: true, fwVersion: 0 });
  // verify UART token decodes
  const tx = trace(sim, 'TX');
  const bits = new Uint8Array(sim.n);
  for (let i = 0; i < sim.n; i++) bits[i] = tx[i] > 2.5 ? 1 : 0;
  const frames = decodeUART(bits, 1 / sim.dt, 9600);
  if (!frames.some((f) => f.value === b.token)) throw new InvalidMission('UART token not decodable');
  // verify counter modulus: max count observed + 1
  const q = ['QA', 'QB', 'QC', 'QD'].map((n) => trace(sim, n));
  let maxStable = 0;
  const start = Math.floor(sim.n * 0.3);
  for (let i = start; i < sim.n; i++) {
    const c = q.reduce((s, arr, k) => s | ((arr[i] > 2.5 ? 1 : 0) << k), 0);
    // count must persist > 20 µs to be a real state (ignore the clear glitch)
    let persist = true;
    for (let j = 1; j < Math.round(20e-6 / sim.dt) && i + j < sim.n; j++) {
      const c2 = q.reduce((s, arr, k) => s | ((arr[i + j] > 2.5 ? 1 : 0) << k), 0);
      if (c2 !== c) { persist = false; break; }
    }
    if (persist) maxStable = Math.max(maxStable, c);
  }
  if (maxStable + 1 !== b.modulus) throw new InvalidMission(`modulus mismatch ${maxStable + 1} vs ${b.modulus}`);
  return b;
}

export function genL3(seed: number): MissionSpec {
  const r = new Rng(seed ^ 0x3333);
  const a = l3Analysis(seed);
  return {
    id: `L3-${seed}`, template: 'L3', level: 3, seed, title: 'Ground-Off Gate', codename: 'SEQUENCER', difficulty: 'Digital',
    timeLimit: 18 * 60, allowPause: true,
    device: 'LOG-3 "Sequencer": a pre-programmed ATtiny85 drives a clock, two data lines and a UART beacon into a small 74HC logic chain.',
    briefing: [
      'The board\'s gate U2 has had its top marking ground off, and the /CLR decode wiring on U5 is missing from the schematic (the drawing was never updated).',
      'Use the logic analyser to (1) decode the UART beacon on TP1, (2) work out U2\'s truth table from its inputs DA/DB and output Y, and (3) find the counter modulus.',
      'Consult the 74HC datasheets in the QRH: pin-outs differ between gate families — the routing itself is evidence.',
    ],
    docs: ['Partial schematic (U5 inputs undocumented)', 'BOM', '74HC-series datasheets'],
    boards: [a.board],
    objectives: [
      { id: 'o1', kind: 'text', prompt: 'Decode the UART beacon on TP1 (9600 baud, 8N1). The frame reads "K", "=", <token>, LF. What is the token byte (hex)?', answer: `0x${a.token.toString(16).toUpperCase()}`,
        explanation: `The third byte of each beacon frame is 0x${a.token.toString(16).toUpperCase()}.`, concepts: ['UART framing', 'Protocol decoding'], qrh: ['uart', 'la'],
        hints: ['Add a UART decoder on the channel probing TP1; baud 9600.', 'Sample rate must be ≥ 4× the baud rate; 500 kS/s is plenty.'] },
      choice({ id: 'o2', prompt: 'Which logic function does U2 (gate 1) implement?', answer: GATE_NAME[a.gate], options: ['AND', 'OR', 'NAND', 'NOR', 'XOR'],
        explanation: `Comparing DA, DB and Y over all four input combinations gives the ${GATE_NAME[a.gate]} truth table.`, concepts: ['Truth tables', 'Logic gates'], qrh: ['logic', 'la'],
        hints: ['Probe DA, DB (U1 pins 6,7) and Y (TP3) on three LA channels.', 'Write down Y for each of 00, 01, 10, 11.'] }, r),
      choice({ id: 'o3', prompt: 'Select the correct replacement part number for U2.', answer: GATE_PART[a.gate], options: ['SN74HC00', 'SN74HC02', 'SN74HC08', 'SN74HC32', 'SN74HC86'],
        explanation: `${GATE_PART[a.gate]} is the ${GATE_NAME[a.gate]} part${a.gate === 'nor' ? ' — note its output is on pin 1, unlike the 00/08/32/86 pin-out' : ''}.`, concepts: ['Datasheet pin-outs'], qrh: ['logic', `p-${GATE_PART[a.gate].toLowerCase()}`],
        hints: ['Look up the 74HC family in the QRH logic section.', 'Check where Y leaves U2: pin 1 or pin 3?'] }, r),
      numeric({ id: 'o4', prompt: 'U4 counts CLK edges and is cleared asynchronously by U5. What is the counter modulus (number of states per cycle)?', answer: a.modulus, tolAbs: 0,
        explanation: `U5 decodes ${a.qa}·${a.qb}; the instant the count reaches ${a.modulus} /CLR pulses low (a few-µs glitch), so states 0…${a.modulus - 1} appear.`, concepts: ['Counters', 'Asynchronous clear', 'Timing diagrams'], qrh: ['logic', 'p-sn74hc161', 'timing'],
        hints: ['Probe QA–QD and /CLR (TP5).', 'Zoom in on the /CLR glitch: which count makes it fire?'] }),
    ],
    evidence: [
      ev.tool('e1', 'UART decoder applied to TX', 'la', (e) => e.kind === 'decode' && e.nets.includes('TX')),
      ev.tool('e2', 'U2 inputs and output captured', 'la', (e) => e.nets.includes('DA') && e.nets.includes('DB') && e.nets.includes('Y')),
      ev.tool('e3', 'Counter outputs captured', 'la', (e) => ['QA', 'QB', 'QC', 'QD'].filter((n) => e.nets.includes(n)).length >= 3),
      ev.tool('e4', '/CLR glitch captured', 'la', (e) => e.nets.includes('CLR_N')),
      ev.tool('e5', '74HC datasheet consulted', 'qrh', (e) => e.refs.some((x) => x === 'logic' || x.startsWith('p-sn74hc'))),
    ],
    tools: { available: ['dmm', 'scope', 'la', 'micro', 'qrh', 'schematic', 'notebook'], recommended: ['la', 'schematic', 'qrh'], slots: 5 },
    relevantTools: ['la', 'qrh', 'schematic', 'notebook', 'scope', 'micro'],
    concepts: ['Truth tables', 'NAND/NOR', 'Flip-flops', 'Counters', 'UART', 'Timing diagrams'],
    qrh: ['logic', 'uart', 'la', 'timing', 'p-sn74hc161'],
  };
}
