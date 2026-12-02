/** Scoring and post-mission report generation. */
import type { MeasureEvent, MissionSpec, Outcome, ToolId } from '../core/types';

export interface AnswerState {
  value: string;
  locked: boolean;
  correct: boolean | null;
  attempts: number;
  hintsUsed: number;
}

export interface ScoreLine {
  label: string;
  points: number;
}

export interface MissionReport {
  missionId: string;
  template: string;
  title: string;
  outcome: Outcome;
  score: number;
  grade: string;
  lines: ScoreLine[];
  timeUsed: number;
  timeLimit: number;
  objectives: { id: string; prompt: string; correct: boolean | null; attempts: number; given: string; answer: string; explanation: string }[];
  usefulMeasurements: string[];
  measurementCount: number;
  evidenceFound: string[];
  evidenceMissed: string[];
  revise: string[];
  qrh: string[];
  unnecessaryTools: string[];
  faults: string[];
  seed: number;
}

export const MEASURE_TOOLS: (ToolId | 'bench')[] = ['dmm', 'scope', 'la'];

export function computeReport(m: MissionSpec, a: {
  outcome: Outcome; elapsed: number; answers: Record<string, AnswerState>; strikes: number; events: MeasureEvent[]; evidence: string[]; toolsUsed: ToolId[];
}): MissionReport {
  const lines: ScoreLine[] = [];
  let correctCount = 0;
  const objectives = m.objectives.map((o) => {
    const s = a.answers[o.id];
    const ok = s?.correct === true;
    if (ok) {
      correctCount++;
      lines.push({ label: `${o.id.toUpperCase()} correct${s.attempts > 1 ? ' (2nd attempt)' : ''}`, points: s.attempts > 1 ? 75 : 150 });
    }
    const ans = o.kind === 'numeric' ? `${fmtNum(Number(o.answer))} ${o.unit ?? ''}`.trim() : String(o.answer);
    return { id: o.id, prompt: o.prompt, correct: s?.locked ? ok : null, attempts: s?.attempts ?? 0, given: s?.value ?? '', answer: ans, explanation: o.explanation };
  });
  const remaining = Math.max(0, m.timeLimit - a.elapsed);
  const completed = a.outcome === 'completed' || a.outcome === 'completed_penalties';
  if (completed) lines.push({ label: `Time bonus (${Math.round((remaining / m.timeLimit) * 100)} % remaining)`, points: Math.round((250 * remaining) / m.timeLimit) });
  if (a.evidence.length) lines.push({ label: `Evidence collected (${a.evidence.length}/${m.evidence.length})`, points: 30 * a.evidence.length });
  const hints = Object.values(a.answers).reduce((s, x) => s + x.hintsUsed, 0);
  if (hints) lines.push({ label: `Hints used ×${hints}`, points: -40 * hints });
  if (a.strikes) lines.push({ label: `Strikes ×${a.strikes}`, points: -75 * a.strikes });
  const measurements = a.events.filter((e) => MEASURE_TOOLS.includes(e.tool)).length;
  const allowance = 10 + 4 * m.objectives.length;
  if (measurements > allowance) lines.push({ label: `Excess measurements (${measurements} vs ${allowance} budget)`, points: -Math.min(150, 3 * (measurements - allowance)) });
  const unnecessary = a.toolsUsed.filter((t) => !m.relevantTools.includes(t));
  if (unnecessary.length) lines.push({ label: `Unnecessary instruments: ${unnecessary.join(', ')}`, points: -20 * unnecessary.length });
  if (!completed) lines.push({ label: 'Mission not completed', points: -100 });
  const score = Math.max(0, lines.reduce((s, l) => s + l.points, 0));
  const max = 150 * m.objectives.length + 250 + 30 * m.evidence.length;
  const frac = score / max;
  const grade = !completed ? 'F' : frac > 0.85 ? 'S' : frac > 0.7 ? 'A' : frac > 0.55 ? 'B' : frac > 0.4 ? 'C' : 'D';

  const useful = a.events.filter((e) => m.evidence.some((r) => r.match(e))).map(describeEvent);
  const weak = m.objectives.filter((o) => a.answers[o.id]?.correct !== true || (a.answers[o.id]?.attempts ?? 0) > 1);
  void correctCount;
  return {
    missionId: m.id, template: m.template, title: m.title, outcome: a.outcome, score, grade, lines, timeUsed: a.elapsed, timeLimit: m.timeLimit, objectives,
    usefulMeasurements: [...new Set(useful)].slice(0, 12), measurementCount: measurements,
    evidenceFound: m.evidence.filter((e) => a.evidence.includes(e.id)).map((e) => e.label),
    evidenceMissed: m.evidence.filter((e) => !a.evidence.includes(e.id)).map((e) => e.label),
    revise: [...new Set(weak.flatMap((o) => o.concepts))],
    qrh: [...new Set(weak.flatMap((o) => o.qrh))],
    unnecessaryTools: unnecessary,
    faults: m.boards.flatMap((b) => b.faults.map((f) => f.description)),
    seed: m.seed,
  };
}

export function describeEvent(e: MeasureEvent): string {
  const nets = e.nets.join(' → ');
  switch (e.tool) {
    case 'dmm': return `DMM ${e.kind.toUpperCase()} ${nets}${e.value !== undefined && e.value !== null ? ` = ${fmtNum(e.value)}` : ''} (${e.powered ? 'power on' : 'power off'})`;
    case 'scope': return `Scope ${e.detail ?? ''} on ${nets}`;
    case 'la': return `Logic analyser ${e.kind} ${nets}`;
    case 'xray': return `X-ray of ${e.refs.join(', ')}`;
    case 'thermal': return `Thermal capture (${fmtNum(e.value ?? 0)} s after power-on)`;
    case 'micro': return `Microscope: ${e.refs.join(', ')}`;
    case 'qrh': return `QRH: ${e.refs.join(', ')}`;
    case 'ide': return `Firmware ${e.kind}`;
    default: return `${e.kind} ${e.refs.join(', ')}`;
  }
}

export function fmtNum(v: number): string {
  if (!isFinite(v)) return String(v);
  const a = Math.abs(v);
  if (a !== 0 && (a < 0.01 || a >= 1e5)) return v.toExponential(3);
  return Number(v.toPrecision(4)).toString();
}
