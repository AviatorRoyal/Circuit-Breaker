import { routeBoard } from '../pcb/route';
/**
 * Mission registry, LEVEL 7 composite generator and the solvability
 * validator. Every mission is generated from (template, seed); generators
 * throw InvalidMission when the derived puzzle would be ambiguous or
 * unsolvable, and the next seed is tried.
 */
import type { MissionSpec, Objective } from '../core/types';
import { Rng } from '../core/rng';
import { genL1 } from './l1';
import { genL2 } from './l2';
import { genL3 } from './l3';
import { genL4 } from './l4';
import { genL5 } from './l5';
import { genL6 } from './l6';
import { InvalidMission } from './common';
import { clearSimCache } from '../sim/measure';

export interface Template {
  id: string;
  level: number;
  rank: string;
  title: string;
  teaches: string[];
  introduces: string;
  gen: (seed: number) => MissionSpec;
}

function genL7(seed: number): MissionSpec {
  const r = new Rng(seed);
  const picks = r.shuffle(['L2', 'L3', 'L4', 'L6'] as const).slice(0, 3);
  const gens: Record<string, (s: number) => MissionSpec> = { L2: genL2, L3: genL3, L4: genL4, L6: genL6 };
  const subs = picks.map((p, i) => validated(gens[p], (seed * 31 + i * 7919) >>> 0));
  const boards = subs.map((s, i) => {
    const b = s.boards[0];
    // Engineer level: degrade documentation — hide values and part numbers on some parts
    for (const c of b.components) {
      if ((c.kind === 'resistor' || c.kind === 'capacitor') && r.chance(0.5)) c.doc = { ...(c.doc ?? {}), hideValue: true };
    }
    b.name = `Board ${String.fromCharCode(65 + i)} — ${b.name}`;
    return b;
  });
  const keep: Record<string, string[]> = { L2: ['o4', 'o5'], L3: ['o1', 'o4'], L4: ['o3', 'o5'], L6: ['o1', 'o4'] };
  const objectives: Objective[] = [];
  subs.forEach((s, i) => {
    for (const o of s.objectives) if (keep[picks[i]].includes(o.id)) objectives.push({ ...o, id: `b${i}${o.id}`, board: i, prompt: `[Board ${String.fromCharCode(65 + i)}] ${o.prompt}`, hints: o.hints.slice(0, 1) });
  });
  const evidence = subs.flatMap((s, i) => s.evidence.map((e) => ({ ...e, id: `b${i}${e.id}`, label: `[${String.fromCharCode(65 + i)}] ${e.label}`, match: (x: Parameters<typeof e.match>[0]) => x.board === i && e.match(x) })));
  return {
    id: `L7-${seed}`, template: 'L7', level: 7, seed, title: 'Triage', codename: 'ENGINEER', difficulty: 'Engineer',
    timeLimit: 16 * 60, allowPause: false,
    device: 'Three boards recovered from the same fictional cabinet. Documentation is incomplete: many passive values are missing from the drawings, and you get one hint per objective.',
    briefing: [
      'Plan before you probe: you have three boards, six findings to make and sixteen minutes.',
      'Each board is an independent harmless circuit. Use the board tabs above the workbench to switch between them.',
      'No pausing. Wrong conclusions cost strikes; three strikes end the investigation.',
    ],
    docs: ['Partial schematics (values missing)', 'BOMs partially redacted', 'QRH'],
    boards, objectives, evidence,
    tools: { available: ['dmm', 'scope', 'la', 'xray', 'thermal', 'micro', 'qrh', 'schematic', 'notebook'], recommended: [], slots: 6 },
    relevantTools: [...new Set(subs.flatMap((s) => s.relevantTools))],
    concepts: [...new Set(subs.flatMap((s) => s.concepts))],
    qrh: [...new Set(subs.flatMap((s) => s.qrh))],
  };
}

export const TEMPLATES: Template[] = [
  { id: 'L1', level: 1, rank: 'Electronics Apprentice', title: 'First Light', teaches: ['Resistor identification', 'Capacitor identification', 'Diode polarity', 'Continuity', 'Voltage measurement', 'Simple schematics'], introduces: 'Digital multimeter', gen: genL1 },
  { id: 'L2', level: 2, rank: 'Circuit Analyst', title: 'Drifting Beat', teaches: ['Series/parallel & dividers', 'RC time constants', 'Capacitor charge/discharge', 'Transistor switching', 'Fault diagnosis'], introduces: 'Oscilloscope', gen: genL2 },
  { id: 'L3', level: 3, rank: 'Digital Systems', title: 'Ground-Off Gate', teaches: ['AND/OR/NOT/XOR', 'NAND/NOR', 'Truth tables', 'Flip-flops', 'Counters', 'Timing diagrams'], introduces: 'Logic analyser', gen: genL3 },
  { id: 'L4', level: 4, rank: 'PCB Forensics', title: 'Under the Ball', teaches: ['Trace inspection', 'Multilayer PCBs', 'Vias', 'BGA packages', 'Solder defects', 'Hidden connections'], introduces: 'X-ray, thermal camera, microscope', gen: genL4 },
  { id: 'L5', level: 5, rank: 'Embedded Systems', title: 'Write the Beacon', teaches: ['GPIO', 'PWM', 'ADC', 'UART timing', 'Firmware debugging', 'Datasheet interpretation'], introduces: 'Programming workstation', gen: genL5 },
  { id: 'L6', level: 6, rank: 'Advanced Investigation', title: 'Three Suspects', teaches: ['Competing hypotheses', 'Misleading documentation', 'I²C register decoding', 'Op-amp gain', 'ADC scaling'], introduces: 'Datasheet-driven diagnosis', gen: genL6 },
  { id: 'L7', level: 7, rank: 'Engineer', title: 'Triage', teaches: ['Diagnostic strategy', 'Multiple boards', 'Limited documentation', 'Time pressure'], introduces: 'Everything', gen: genL7 },
];

function validated(gen: (s: number) => MissionSpec, seed: number): MissionSpec {
  let last: unknown;
  for (let k = 0; k < 25; k++) {
    try {
      const m = gen((seed + k * 104729) >>> 0);
      validateSpec(m);
      for (const b of m.boards) if (!b.traces.length) routeBoard(b);
      return m;
    } catch (e) {
      if (!(e instanceof InvalidMission)) throw e;
      last = e;
    }
  }
  throw new Error(`could not generate a valid mission: ${String(last)}`);
}

/** Structural solvability checks applied to every generated mission. */
export function validateSpec(m: MissionSpec) {
  for (const o of m.objectives) {
    if (o.kind === 'choice') {
      if (!o.options || !o.options.includes(String(o.answer))) throw new InvalidMission(`${o.id}: answer not among options`);
      if (new Set(o.options).size !== o.options.length) throw new InvalidMission(`${o.id}: duplicate options`);
    }
    if (o.kind === 'numeric' && !isFinite(Number(o.answer))) throw new InvalidMission(`${o.id}: non-finite answer`);
    if (o.kind === 'program' && !m.challenges?.some((c) => c.id === o.challenge)) throw new InvalidMission(`${o.id}: missing challenge`);
  }
  for (const b of m.boards) {
    const refs = new Set<string>();
    for (const c of b.components) {
      if (refs.has(c.ref)) throw new InvalidMission(`duplicate ref ${c.ref}`);
      refs.add(c.ref);
    }
  }
}

export function generateMission(templateId: string, seed: number): MissionSpec {
  const t = TEMPLATES.find((x) => x.id === templateId);
  if (!t) throw new Error(`unknown template ${templateId}`);
  clearSimCache();
  const m = validated(t.gen, seed);
  clearSimCache();
  return m;
}
