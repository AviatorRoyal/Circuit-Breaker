import type { EvidenceRule, MeasureEvent, Objective } from '../core/types';
import { Rng } from '../core/rng';

export class InvalidMission extends Error {}

export function numeric(o: Omit<Objective, 'kind'>): Objective {
  return { kind: 'numeric', ...o };
}
export function choice(o: Omit<Objective, 'kind'>, rng: Rng): Objective {
  const opts = rng.shuffle(o.options ?? []);
  return { kind: 'choice', ...o, options: opts };
}

export const ev = {
  dmm: (id: string, label: string, kind: string, a: string, b: string, opts: { ordered?: boolean; powered?: boolean } = {}): EvidenceRule => ({
    id, label,
    match: (e: MeasureEvent) =>
      e.tool === 'dmm' && e.kind === kind && (opts.powered === undefined || e.powered === opts.powered) &&
      (opts.ordered ? e.nets[0] === a && e.nets[1] === b : (e.nets.includes(a) && e.nets.includes(b))),
  }),
  tool: (id: string, label: string, tool: MeasureEvent['tool'], pred: (e: MeasureEvent) => boolean = () => true): EvidenceRule => ({
    id, label, match: (e) => e.tool === tool && pred(e),
  }),
};

/** Check an answer against an objective. */
export function checkAnswer(o: Objective, raw: string): boolean {
  if (o.kind === 'choice') return raw === o.answer;
  if (o.kind === 'text') return normHex(raw) === normHex(String(o.answer));
  if (o.kind === 'numeric') {
    const v = parseEng(raw);
    if (v === null) return false;
    const a = Number(o.answer);
    const tol = Math.max(o.tolAbs ?? 0, Math.abs(a) * (o.tolRel ?? 0));
    return Math.abs(v - a) <= tol + 1e-12;
  }
  return false;
}

export function normHex(s: string): string {
  const t = s.trim().toLowerCase().replace(/^0x/, '').replace(/h$/, '');
  const n = parseInt(t, 16);
  return isNaN(n) ? s.trim().toLowerCase() : n.toString(16);
}

/** Parse numbers with optional engineering suffix (k, M, m, u/µ, n, p). */
export function parseEng(raw: string): number | null {
  const s = raw.trim().replace(/,/g, '.').replace(/\s+/g, '');
  const m = s.match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)([kMmuµnpG]?)/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  const mult: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, G: 1e9, m: 1e-3, u: 1e-6, 'µ': 1e-6, n: 1e-9, p: 1e-12, '': 1 };
  return v * (mult[m[2]] ?? 1);
}
