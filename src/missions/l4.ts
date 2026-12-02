/**
 * LEVEL 4 — PCB FORENSICS: "Blackbox" 4-layer controller.
 * Concepts: multilayer PCBs, vias, BGA packages, solder bridges and voids,
 * cold joints, thermal evidence of a hard short. Introduces the X-ray
 * inspection system, the thermal camera and the digital microscope.
 */
import type { Board, MissionSpec } from '../core/types';
import { Rng } from '../core/rng';
import { capacitor, finishBoard, led, mk, psu, resistor, testpoint } from './parts';
import { choice, ev, InvalidMission, numeric } from './common';
import { getSim, resistorDC } from '../sim/measure';

const LET = 'ABCDEF';
const BALLMAP = [
  ['GND', '3V3', 'IO', 'IO', '3V3', 'GND'],
  ['3V3', 'GND', 'IO', 'IO', 'GND', '3V3'],
  ['IO', 'IO', 'GND', '3V3', 'IO', 'IO'],
  ['IO', 'IO', '3V3', 'GND', 'IO', 'IO'],
  ['3V3', 'GND', 'IO', 'IO', 'GND', '3V3'],
  ['GND', '3V3', 'IO', 'IO', '3V3', 'GND'],
];

export function buildL4Board(seed: number, idSuffix = '') {
  const r = new Rng(seed);
  // IO ball assignment
  const ioBalls: string[] = [];
  BALLMAP.forEach((row, ri) => row.forEach((n, ci) => n === 'IO' && ioBalls.push(`${LET[ri]}${ci + 1}`)));
  const io = r.shuffle(ioBalls);
  const ioNets: Record<string, string> = { [io[0]]: 'SDA', [io[1]]: 'SCL', [io[2]]: 'WP', [io[3]]: 'SDA_ALT' };
  const ballNet = (b: string) => {
    const ri = LET.indexOf(b[0]), ci = Number(b.slice(1)) - 1;
    const n = BALLMAP[ri][ci];
    return n === 'IO' ? (ioNets[b] ?? `NC.U2.${b}`) : n;
  };
  // adjacent 3V3/GND pairs
  const pairs: [string, string][] = [];
  for (let ri = 0; ri < 6; ri++) for (let ci = 0; ci < 6; ci++) {
    const a = `${LET[ri]}${ci + 1}`;
    const right = ci < 5 ? `${LET[ri]}${ci + 2}` : null, down = ri < 5 ? `${LET[ri + 1]}${ci + 1}` : null;
    for (const b of [right, down]) if (b) {
      const s = new Set([ballNet(a), ballNet(b)]);
      if (s.has('3V3') && s.has('GND')) pairs.push([a, b]);
    }
  }
  const bridge = r.pick(pairs);
  const allBalls = BALLMAP.flatMap((row, ri) => row.map((_, ci) => `${LET[ri]}${ci + 1}`));
  const voidBall = r.pick(allBalls.filter((b) => !bridge.includes(b)));
  const coldPin = r.pick(['5', '6', '8']);
  const voids: Record<string, number> = {};
  for (const b of allBalls) voids[`U2.${b}`] = b === voidBall ? r.range(0.3, 0.42) : r.chance(0.45) ? r.range(0.02, 0.13) : 0;

  const bgaNames: Record<string, string> = {};
  const bgaNets: Record<string, string> = {};
  for (const b of allBalls) {
    bgaNames[b] = b;
    bgaNets[b] = ballNet(b);
  }

  const comps = [
    psu('J1', 6, 28, 90, '5V', 5.0),
    capacitor('C4', 15, 16, 90, '5V', 'GND', 10e-6, { smd: true }),
    mk({
      ref: 'U1', kind: 'regulator', fp: 'sot223', x: 22, y: 30, names: { '1': 'GND', '2': 'OUT', '3': 'IN', '4': 'OUT' }, nets: { GND: 'GND', OUT: '3V3', IN: '5V' },
      sim: { t: 'REG', vout: 3.3, drop: 1.1, ilim: 1.0, iq: 0.005 }, bom: 'LD1117S33TR 3.3 V 800 mA LDO, SOT-223', marking: 'LD33\nGK 214',
      partNumber: 'LD1117S33TR', manufacturer: 'STMicroelectronics', description: '800 mA low-dropout regulator, fixed 3.3 V', qrh: 'p-ld1117', rth: 60,
    }),
    capacitor('C5', 30, 18, 90, '3V3', 'GND', 10e-6, { smd: true }),
    mk({
      ref: 'U2', kind: 'bga', fp: 'bga', fpOpt: { rows: 6, cols: 6, pitch: 0.8 }, x: 44, y: 28, names: bgaNames, nets: bgaNets,
      sim: { t: 'LOAD', loads: [{ a: 'A2', b: 'A1', r: 110 }] }, bom: 'CBX-36 controller, 36-ball 0.8 mm BGA (fictional)', marking: 'CBX-36\nES 2241',
      partNumber: 'CBX-36 (fictional)', manufacturer: 'fictional', description: 'Fictional 36-ball BGA controller — ball map in documentation pack', qrh: 'p-cbx36', rth: 45,
    }),
    capacitor('C1', 44, 18, 0, '3V3', 'GND', 100e-9, { smd: true }),
    capacitor('C2', 53, 28, 90, '3V3', 'GND', 100e-9, { smd: true }),
    capacitor('C3', 44, 38, 0, '3V3', 'GND', 100e-9, { smd: true }),
    mk({
      ref: 'U3', kind: 'eeprom', fp: 'soic', pins: 8, x: 64, y: 30, names: { '1': 'A0', '2': 'A1', '3': 'A2', '4': 'VSS', '5': 'SDA', '6': 'SCL', '7': 'WP', '8': 'VCC' },
      nets: { A0: 'GND', A1: 'GND', A2: 'GND', VSS: 'GND', SDA: 'SDA', SCL: 'SCL', WP: 'WP', VCC: '3V3' },
      sim: { t: 'LOAD', loads: [{ a: 'VCC', b: 'VSS', r: 3300 }] }, bom: '24LC256-I/SN 256 Kbit I²C EEPROM, SOIC-8', marking: '24LC256\nI/SN 22',
      partNumber: '24LC256-I/SN', manufacturer: 'Microchip', description: '256 Kbit I²C serial EEPROM', qrh: 'p-24lc256', rth: 120,
    }),
    resistor('R1', 60, 16, 0, '3V3', 'SDA', 4.7e3, { smd: true }),
    resistor('R2', 68, 16, 0, '3V3', 'SCL', 4.7e3, { smd: true }),
    resistor('R4', 64, 44, 0, '3V3', 'WP', 10e3, { smd: true }),
    resistor('R3', 30, 44, 0, '3V3', 'LEDA', 1e3, { smd: true }),
    led('D1', 38, 48, 0, 'LEDA', 'GND', 'green', true),
    testpoint('TP1', 16, 42, '3V3', '3V3'),
    testpoint('TP2', 16, 8, '5V', '5V'),
    testpoint('TP3', 78, 24, 'SDA', 'SDA'),
    testpoint('TP4', 78, 34, 'SCL', 'SCL'),
    testpoint('TP5', 74, 50, 'GND', 'GND'),
  ];
  const faults: Board['faults'] = [
    { id: 'f1', kind: 'bridge', ref: 'U2', pads: [bridge[0], bridge[1]], description: `Solder bridge between U2 balls ${bridge[0]} and ${bridge[1]} (3V3 to GND).` },
    { id: 'f2', kind: 'void', ref: 'U2', pads: [voidBall], amount: voids[`U2.${voidBall}`], description: `U2 ball ${voidBall} has a ${(voids[`U2.${voidBall}`] * 100).toFixed(0)} % void (IPC-7095 limit 25 %).` },
    { id: 'f3', kind: 'open_joint', ref: 'U3', pads: [coldPin], description: `U3 pin ${coldPin} cold/cracked solder joint.` },
  ];
  const board = finishBoard({
    id: `L4-${seed}${idSuffix}`, name: 'CTL-4 "Blackbox" controller (4-layer)', w: 86, h: 58, layers: ['top', 'in1', 'in2', 'bottom'],
    components: comps, faults, voids, netLayer: { SDA: 'in1', SCL: 'in1', WP: 'in2', SDA_ALT: 'in2', '3V3': 'in2', LEDA: 'top' }, powerRef: 'J1',
    sim: { dt: 5e-6, duration: 0.004 }, revision: 'Rev D', maskColor: '#14213d',
    silk: [{ x: 4, y: 5, text: 'CTL-4 REV D  4L', size: 2.2 }],
  });
  return { board, bridge, voidBall, coldPin, pairs, allBalls, ballNet };
}

export function genL4(seed: number): MissionSpec {
  const r = new Rng(seed ^ 0x4444);
  const a = buildL4Board(seed);
  const sim = getSim({ board: a.board, power: true, fwVersion: 0 });
  const rShort = resistorDC(a.board, false, '3V3', 'GND');
  if (!(sim.supplyCurrent > 0.5 && rShort < 1)) throw new InvalidMission('L4: short not effective');
  const pairName = (p: [string, string]) => `${p[0]}–${p[1]}`;
  const pairOpts = [pairName(a.bridge), ...r.shuffle(a.pairs.filter((p) => p !== a.bridge)).slice(0, 4).map(pairName)];
  const voidOpts = [a.voidBall, ...r.shuffle(a.allBalls.filter((b) => b !== a.voidBall)).slice(0, 4)];
  const pinLabel: Record<string, string> = { '1': 'Pin 1 (A0)', '2': 'Pin 2 (A1)', '3': 'Pin 3 (A2)', '4': 'Pin 4 (VSS)', '5': 'Pin 5 (SDA)', '6': 'Pin 6 (SCL)', '7': 'Pin 7 (WP)', '8': 'Pin 8 (VCC)' };
  return {
    id: `L4-${seed}`, template: 'L4', level: 4, seed, title: 'Under the Ball', codename: 'BLACKBOX', difficulty: 'Forensics',
    timeLimit: 20 * 60, allowPause: true,
    device: 'CTL-4 "Blackbox": a 4-layer controller with a fictional 36-ball BGA (U2), an LDO (U1) and an I²C EEPROM (U3). The 3.3 V rail collapses at power-up.',
    briefing: [
      'The unit pulls about 1 A from the bench supply and its power LED stays dark. Visual inspection of the top side found nothing.',
      'BGA joints are hidden under the package: use the X-ray system to examine the balls, the thermal camera to locate dissipation, and the microscope for visible joints.',
      'Document every defect you find — the customer wants a full failure analysis, not only the short.',
    ],
    docs: ['Schematic', 'U2 ball map', 'Stack-up: 4 layers (Top / In1 signal / In2 power+signal / Bottom GND)'],
    boards: [a.board],
    objectives: [
      numeric({ id: 'o1', prompt: 'Power OFF. Measure the resistance between TP1 (3V3) and TP5 (GND).', unit: 'Ω', answer: rShort, tolAbs: 0.6,
        explanation: `The rail reads ≈${rShort.toFixed(2)} Ω: a hard short (a healthy 3V3 rail would read kΩ).`, concepts: ['Short-circuit diagnosis'], qrh: ['dmm', 'solder'],
        hints: ['Ohms mode, power OFF. Red on TP1, black on TP5.'] }),
      choice({ id: 'o2', prompt: 'With power ON for at least 30 s, which component is hottest?', answer: 'U1', options: ['U1', 'U2', 'U3', 'D1', 'R3'],
        explanation: 'The LDO sits in current limit: ≈1 A × (5 V − ~0 V) ≈ 5 W, so U1 runs far hotter than the shorted BGA itself.', concepts: ['Thermal analysis', 'Power dissipation'], qrh: ['thermal', 'p-ld1117'],
        hints: ['Heating is time-dependent: wait for the thermal image to settle.', 'P = (Vin − Vout) × I for a linear regulator.'] }, r),
      choice({ id: 'o3', prompt: 'X-ray: which pair of U2 balls is bridged?', answer: pairName(a.bridge), options: pairOpts,
        explanation: `Balls ${pairName(a.bridge)} show a continuous solder mass between them, joining 3V3 to GND.`, concepts: ['BGA inspection', 'Solder bridges'], qrh: ['bga', 'xray', 'solder'],
        hints: ['Zoom into U2 in the X-ray viewer; bridges appear as dark necks between balls.', 'Check the ball map: only 3V3/GND neighbours would collapse the rail.'] }, r),
      choice({ id: 'o4', prompt: 'X-ray: which U2 ball exceeds the 25 % void-area criterion?', answer: a.voidBall, options: voidOpts,
        explanation: `Ball ${a.voidBall} has a ${(a.board.voids[`U2.${a.voidBall}`] * 100).toFixed(0)} % void. Voids are not electrical faults but are a reliability reject.`, concepts: ['Solder voids', 'IPC-7095'], qrh: ['bga', 'xray'],
        hints: ['Voids appear as light spots inside the dark ball image.', 'Click a ball in the X-ray viewer to read its void estimate.'] }, r),
      choice({ id: 'o5', prompt: 'Microscope: which U3 pin has a defective (cold/cracked) solder joint?', answer: pinLabel[a.coldPin], options: Object.values(pinLabel),
        explanation: `Pin ${a.coldPin} shows a dull, granular fillet with a circumferential crack; continuity from the lead to its pad trace is open.`, concepts: ['Cold joints', 'Visual inspection'], qrh: ['solder', 'microscope'],
        hints: ['Use the microscope on U3 and step through the pins.', 'Confirm electrically: continuity from the pin to the trace beyond the pad.'] }, r),
    ],
    evidence: [
      ev.dmm('e1', '3V3-to-GND resistance measured (power off)', 'ohm', '3V3', 'GND', { powered: false }),
      ev.tool('e2', 'Thermal capture after warm-up', 'thermal', (e) => (e.value ?? 0) > 20),
      ev.tool('e3', 'U2 examined with X-ray', 'xray', (e) => e.refs.includes('U2')),
      ev.tool('e4', 'U3 examined under microscope', 'micro', (e) => e.refs.includes('U3')),
      { id: 'e5', label: 'Cold joint confirmed electrically', match: (e) => e.tool === 'dmm' && e.nets.some((n) => n.startsWith('U3.')) },
    ],
    tools: { available: ['dmm', 'scope', 'xray', 'thermal', 'micro', 'qrh', 'schematic', 'notebook'], recommended: ['dmm', 'xray', 'thermal', 'micro'], slots: 6 },
    relevantTools: ['dmm', 'xray', 'thermal', 'micro', 'qrh', 'schematic', 'notebook'],
    concepts: ['Multilayer PCBs', 'Vias', 'BGA packages', 'Solder defects', 'Thermal diagnosis'],
    qrh: ['bga', 'xray', 'solder', 'pcb-layers', 'thermal'],
  };
}
