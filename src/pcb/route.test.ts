/**
 * Board-integrity tests: drawn copper must match the netlist (no two nets touch),
 * and every pad on a net must read the same voltage.
 */
import { it, expect } from 'vitest';
import { TEMPLATES, generateMission } from '../missions/index';
import { absPads } from './route';
import { getSim, settledMean } from '../sim/measure';
import { padNode } from '../sim/compile';

type P = [number, number];
function segDist(p: P, a: P, b: P) {
  const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy);
}
function segSeg(a: P, b: P, c: P, d: P) {
  // sample-based min distance (segments are short; good enough for an audit)
  let m = Infinity;
  for (let k = 0; k <= 20; k++) {
    const t = k / 20;
    m = Math.min(m, segDist([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], c, d), segDist([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t], a, b));
  }
  return m;
}
function padDist(p: any, q: P) {
  if (p.shape === 'round') return Math.hypot(q[0] - p.x, q[1] - p.y) - p.w / 2;
  return Math.hypot(Math.max(Math.abs(q[0] - p.x) - p.w / 2, 0), Math.max(Math.abs(q[1] - p.y) - p.h / 2, 0));
}
function segPad(a: P, b: P, p: any) {
  let m = Infinity;
  for (let k = 0; k <= 40; k++) { const t = k / 40; m = Math.min(m, padDist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); }
  return m;
}

it('no copper of different nets touches', () => {
  let total = 0;
  for (const T of TEMPLATES as any) {
    for (let seed = 0; seed < 2; seed++) {
      let m: any; let s = seed;
      const t0 = performance.now();
      m = generateMission(T.id, s);
      const ms = performance.now() - t0;
      for (const b of m.boards) {
        const pads = absPads(b);
        const bad: string[] = [];
        for (const t of b.traces) for (let i = 1; i < t.pts.length; i++) {
          for (const p of pads) {
            if (p.net === t.net) continue;
            if (!(p.tht || t.layer === 'top')) continue;
            if (p.hidden && t.layer !== 'top') continue;
            if (segPad(t.pts[i - 1], t.pts[i], p) < t.width / 2 - 1e-6) bad.push(`${t.net}/${t.layer} x pad ${p.ref}.${p.num}[${p.net}]`);
          }
          for (const v of b.vias) if (v.net !== t.net && segDist([v.x, v.y], t.pts[i - 1], t.pts[i]) < v.dia / 2 + t.width / 2 - 1e-6) bad.push(`${t.net}/${t.layer} x via[${v.net}]`);
          for (const u of b.traces) if (u !== t && u.net !== t.net && u.layer === t.layer) for (let j = 1; j < u.pts.length; j++)
            if (segSeg(t.pts[i - 1], t.pts[i], u.pts[j - 1], u.pts[j]) < (t.width + u.width) / 2 - 1e-6) bad.push(`${t.net}/${t.layer} x ${u.net}`);
        }
        for (const v of b.vias) for (const w of b.vias) if (v !== w && v.net !== w.net && Math.hypot(v.x - w.x, v.y - w.y) < (v.dia + w.dia) / 2) bad.push(`via ${v.net} x via ${w.net}`);
        for (const v of b.vias) for (const p of pads) if (p.net !== v.net && padDist(p, [v.x, v.y]) < v.dia / 2 - 1e-6) bad.push(`via ${v.net} x pad ${p.ref}.${p.num}`);
        expect(b.unrouted ?? []).toEqual([]);
        total += bad.length;
        if (bad.length) console.log(`${T.id} seed ${s} ${b.id}: ${ms.toFixed(0)} ms, ${b.traces.length} traces, ${b.vias.length} vias, unrouted ${b.unrouted?.length ?? 0}${b.unrouted?.length ? ' ' + b.unrouted.map((u: any) => u.net).join(',') : ''}, violations ${bad.length} ${[...new Set(bad)].slice(0, 4).join('; ')}`);
      }
    }
  }
  expect(total).toBe(0);
}, 300000);

it('every pad on a net reads the same powered voltage', () => {
  for (const T of TEMPLATES as any) {
    const m = generateMission(T.id, 0);
    for (const b of m.boards) {
      const sim = getSim({ board: b, power: true, fwVersion: 0 });
      const byNet = new Map<string, number[]>();
      for (const p of absPads(b)) {
        if (p.net.startsWith('NC')) continue;
        // an open joint isolates the component lead, not the copper: skip those leads
        if (padNode(b, p.ref, p.num) !== p.net) continue;
        const v = settledMean(sim, p.net);
        if (!byNet.has(p.net)) byNet.set(p.net, []);
        byNet.get(p.net)!.push(v);
      }
      for (const [net, vs] of byNet) expect(Math.max(...vs) - Math.min(...vs), `${b.id} ${net}`).toBeLessThan(1e-6);
    }
  }
}, 120000);
