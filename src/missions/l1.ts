/**
 * LEVEL 1 — ELECTRONICS APPRENTICE: "Lantern" indicator module.
 * Concepts: resistor colour code, diode polarity, continuity, DC voltage,
 * reading a simple schematic. Introduces the multimeter. Guided tutorial.
 */
import type { MissionSpec } from '../core/types';
import { Rng } from '../core/rng';
import { capacitor, diode, finishBoard, led, mk, resistor, testpoint } from './parts';
import { choice, ev, InvalidMission, numeric } from './common';
import { getSim, meterSourceSolve, settledMean, clearSimCache } from '../sim/measure';
import { ohms } from '../core/units';

export function genL1(seed: number): MissionSpec {
  const r = new Rng(seed);
  const R1 = r.pick([470, 560, 680, 820]);
  const R2 = r.pick([10e3, 12e3, 15e3, 22e3, 27e3, 33e3]);
  const R3 = r.pick([4.7e3, 5.6e3, 6.8e3, 8.2e3, 10e3]);
  const R4 = r.pick([680, 820, 1000, 1200]);
  const fault = r.pick(['led_rev', 'r4_open', 'r4_wrong'] as const);
  const swapRows = r.chance(0.5);
  const yA = swapRows ? 30 : 31, yB = 43;

  const comps = [
    mk({
      ref: 'BT1', kind: 'battery', fp: 'battery', x: 15, y: 36, rot: 90, names: { '1': '+', '2': '-' }, nets: { '+': 'VBAT', '-': 'GND' },
      sim: { t: 'BAT', v: 9.0, rint: 1.5 }, bom: '9 V PP3 battery + snap holder', marking: '9V', partNumber: '1294 (holder)', manufacturer: 'Keystone',
      description: '9 V battery holder (PP3)', qrh: 'p-battery',
    }),
    mk({
      ref: 'SW1', kind: 'switch', fp: 'slide', x: 34, y: 10, names: { '1': '1', '2': '2', '3': '3' }, nets: { '1': 'VBAT', '2': 'VSW' },
      sim: { t: 'SW' }, bom: 'SPDT slide switch (power)', marking: 'ON', partNumber: 'OS102011MA1QN1', manufacturer: 'C&K', description: 'Power switch',
    }),
    diode('D1', 54, 10, 180, 'VSW', 'V+', '1N4001'),
    capacitor('C1', 74, 12, 0, 'V+', 'GND', 100e-6, { electrolytic: true, volts: 16 }),
    resistor('R1', 36, yA, 0, 'V+', 'LED1A', R1),
    led('LED1', 36, yB + 3, 0, 'LED1A', 'GND', 'red'),
    resistor('R2', 58, yA, 0, 'V+', 'SENSE', R2),
    resistor('R3', 58, yB, 0, 'SENSE', 'GND', R3),
    resistor('R4', 80, yA, 0, 'V+', 'LED2A', R4, { actual: fault === 'r4_wrong' ? 1e6 : R4 }),
    led('LED2', 80, yB + 3, 0, 'LED2A', 'GND', 'green'),
    testpoint('TP1', 92, 12, 'V+', 'V+'),
    testpoint('TP2', 70, 55, 'SENSE', 'SENSE'),
    testpoint('TP3', 92, 55, 'GND', 'GND'),
    testpoint('TP4', 44, 18, 'VSW', 'VSW'),
  ];

  const faults: MissionSpec['boards'][0]['faults'] = [];
  if (fault === 'led_rev') faults.push({ id: 'f1', kind: 'reversed', ref: 'LED2', description: 'LED2 fitted with reversed polarity (flat/cathode on the anode pad).' });
  if (fault === 'r4_open') faults.push({ id: 'f1', kind: 'open_joint', ref: 'R4', pads: ['2'], description: 'R4 pad 2 has an unwetted (open) solder joint.' });
  if (fault === 'r4_wrong') faults.push({ id: 'f1', kind: 'wrong_value', ref: 'R4', description: `R4 fitted as 1 MΩ (brown-black-green) instead of ${ohms(R4)}.` });

  const board = finishBoard({
    id: `L1-${seed}`, name: 'IND-1 "Lantern" indicator module', w: 100, h: 64, layers: ['top', 'bottom'],
    components: comps, faults, voids: {}, netLayer: {}, powerRef: 'SW1', sim: { dt: 2e-5, duration: 0.02 }, revision: 'Rev B',
    maskColor: '#0f3d26',
    silk: [
      { x: 4, y: 5, text: 'IND-1 REV B', size: 2.2 },
      { x: 26, y: 5, text: 'PWR', size: 1.6 },
      { x: 70, y: 60, text: 'SENSE', size: 1.4 },
    ],
  });

  // ---------------- derive answers from the simulation (single source of truth)
  clearSimCache();
  const sim = getSim({ board, power: true, fwVersion: 0 });
  const vSense = settledMean(sim, 'SENSE');
  const vfD1 = meterSourceSolve(board, false, 'VSW', 'V+', 3.0, 1200);
  const iLed1 = sim.current['LED1'] ?? 0, iLed2 = sim.current['LED2'] ?? 0;
  if (!(iLed1 > 2e-3 && Math.abs(iLed2) < 6e-5 && vSense > 1 && vSense < 7.5)) throw new InvalidMission('L1 validation failed');

  const near = [10e3, 12e3, 15e3, 18e3, 22e3, 27e3, 33e3, 39e3, 47e3];
  const i = near.indexOf(R2);
  const r2opts = [R2, near[(i + 1) % near.length], near[(i + near.length - 1) % near.length], R2 * 10].map(ohms);

  const causes = ['LED2 fitted with reversed polarity', 'R4 open solder joint', 'R4 incorrect value fitted', 'C1 short circuit', 'LED2 internally open'];
  const answerCause = fault === 'led_rev' ? causes[0] : fault === 'r4_open' ? causes[1] : causes[2];

  return {
    id: `L1-${seed}`, template: 'L1', level: 1, seed, title: 'First Light', codename: 'LANTERN', difficulty: 'Apprentice',
    timeLimit: 15 * 60, allowPause: true,
    device: 'Recovered indicator module IND-1 "Lantern" — a battery-powered status board from a fictional containment unit. Its green STATUS lamp is dark.',
    briefing: [
      'A field team recovered an indicator module from a decommissioned (fictional) containment cabinet. The red PWR lamp works; the green STATUS lamp LED2 stays dark.',
      'Your job: characterise the board with the multimeter, confirm the protection diode, and find why LED2 is dark. All loads on this board are harmless indicator circuits.',
      'This is a guided mission. Follow the tutorial panel — each step teaches a bench technique you will need later.',
    ],
    docs: ['Full schematic', 'BOM', 'Colour-code card (QRH)'],
    boards: [board],
    objectives: [
      choice({
        id: 'o1', prompt: 'Read R2\'s colour bands. What is its nominal resistance?', answer: ohms(R2), options: r2opts,
        explanation: `R2 is ${ohms(R2)}: bands give two significant digits and a multiplier.`, concepts: ['Resistor colour code'], qrh: ['resistors'],
        hints: ['Select R2 and look at the inspector, or use the digital microscope.', 'Bands 1–2 are digits, band 3 is the number of zeros, gold = ±5 %.'],
      }, r),
      numeric({
        id: 'o2', prompt: 'With power ON, measure the DC voltage at TP2 (SENSE) relative to TP3 (GND).', unit: 'V', answer: vSense, tolRel: 0.02, tolAbs: 0.02,
        explanation: `V(SENSE) = V+ × R3/(R2+R3) ≈ ${vSense.toFixed(3)} V (V+ is the battery minus the 1N4001 drop).`, concepts: ['DC voltage measurement', 'Voltage divider'], qrh: ['dmm', 'divider'],
        hints: ['Power must be ON. DMM in V⎓ mode.', 'Red probe on TP2, black probe on TP3 (right-click a pad places the black probe).'],
      }),
      numeric({
        id: 'o3', prompt: 'With power OFF, use diode-test mode across D1 (red on anode, black on cathode). What forward voltage does the meter show?', unit: 'V', answer: vfD1, tolAbs: 0.03,
        explanation: `In diode-test the meter forces ≈2 mA through the junction; a silicon rectifier shows ≈${vfD1.toFixed(3)} V. The band marks the cathode.`, concepts: ['Diode polarity', 'Diode test'], qrh: ['diodes', 'p-1n4001', 'dmm'],
        hints: ['Turn power OFF first — diode test on a live circuit gives meaningless readings.', 'The silver band marks the cathode (K). Red goes on the anode.'],
      }),
      choice({
        id: 'o4', prompt: 'Status LED2 is dark. What is the root cause?', answer: answerCause, options: causes,
        explanation: fault === 'led_rev' ? 'Diode test across LED2 reads O.L in the silkscreen direction and conducts backwards; the flat (cathode) is on the anode pad.' :
          fault === 'r4_open' ? 'R4 pad 2 reads open between the component lead and its trace — an unwetted joint visible under the microscope.' :
          'R4\'s bands read brown-black-green (1 MΩ): LED2 current is only a few µA.',
        concepts: ['Continuity', 'Fault diagnosis', 'Diode polarity'], qrh: ['diodes', 'solder', 'resistors'],
        hints: ['Compare the LED2 orientation against the silkscreen outline.', 'Measure continuity from each R4 lead to the trace it should connect to (power OFF).'],
      }, r),
    ],
    evidence: [
      ev.tool('e1', 'Inspected R2 marking', 'bench', (e) => e.kind === 'inspect' && e.refs.includes('R2')),
      ev.dmm('e2', 'V(SENSE) measured, powered', 'vdc', 'SENSE', 'GND', { powered: true }),
      ev.dmm('e3', 'D1 forward voltage (diode test)', 'diode', 'VSW', 'V+', { ordered: true, powered: false }),
      { id: 'e4', label: 'LED2 / R4 tested electrically', match: (e) => e.tool === 'dmm' && !e.powered && (e.nets.includes('LED2A') || e.nets.includes('R4.2')) },
      ev.tool('e5', 'LED2 or R4 examined under microscope', 'micro', (e) => e.refs.includes('LED2') || e.refs.includes('R4')),
    ],
    tools: { available: ['dmm', 'micro', 'qrh', 'schematic', 'notebook'], recommended: ['dmm', 'micro', 'schematic'], slots: 5 },
    relevantTools: ['dmm', 'micro', 'qrh', 'schematic', 'notebook'],
    concepts: ['Resistor identification', 'Diode polarity', 'Continuity', 'DC voltage', 'Schematic reading'],
    qrh: ['resistors', 'diodes', 'dmm', 'divider', 'p-1n4001'],
    tutorial: [
      { text: 'Click R2 on the board to select it. The inspector (bottom-left) shows its colour bands and BOM data.', done: (s) => s.selected === 'R2' },
      { text: 'Answer objective 1 from the bands, then press LOCK.', done: (s) => s.answered.includes('o1') },
      { text: 'Open the multimeter with the toolbar or press M.', done: (s) => s.openTools.includes('dmm') },
      { text: 'Switch power ON (POWER button in the status panel, or click SW1).', done: (s) => s.power },
      { text: 'Set the meter to V⎓. Left-click TP2 for the RED probe, right-click TP3 for the BLACK probe.', done: (s) => s.events.some((e) => e.kind === 'vdc' && e.nets.includes('SENSE') && e.nets.includes('GND')) },
      { text: 'Type the reading into objective 2 and LOCK it.', done: (s) => s.answered.includes('o2') },
      { text: 'Power OFF. Select diode test (→|). Red on D1 anode (unbanded end), black on the cathode (banded end).', done: (s) => s.events.some((e) => e.kind === 'diode' && e.nets[0] === 'VSW' && e.nets[1] === 'V+') },
      { text: 'Investigate LED2: diode-test it, check continuity from each R4 lead to its trace, and inspect with the microscope (I).', done: (s) => s.events.some((e) => (e.nets.includes('LED2A') || e.nets.includes('R4.2')) && e.tool === 'dmm') },
      { text: 'Lock the root cause in objective 4 to complete the mission.', done: (s) => s.answered.includes('o4') },
    ],
  };
}
