/**
 * Simple deterministic router: minimum spanning tree per net with Manhattan
 * (L-shaped) segments. Top layer routes horizontal-first, bottom/inner layers
 * vertical-first; SMD pads on non-top nets get a via. GND is a bottom pour.
 */
import type { Board, Layer, Trace, Via } from '../core/types';
import { rotate } from './footprints';
import { hashString } from '../core/rng';

export interface AbsPad {
  ref: string;
  num: string;
  name: string;
  net: string;
  x: number;
  y: number;
  w: number;
  h: number;
  shape: 'rect' | 'round';
  tht: boolean;
  hidden?: boolean;
}

export function absPads(b: Board): AbsPad[] {
  const out: AbsPad[] = [];
  for (const c of b.components) {
    for (const p of c.pads) {
      const [dx, dy] = rotate(p.dx, p.dy, c.rot);
      const swap = c.rot === 90 || c.rot === 270;
      out.push({ ref: c.ref, num: p.num, name: p.name, net: p.net, x: c.x + dx, y: c.y + dy, w: swap ? p.h : p.w, h: swap ? p.w : p.h, shape: p.shape, tht: p.tht, hidden: p.hidden });
    }
  }
  return out;
}

export const POWER_NETS = /^(GND|V\+|VBAT|VSW|VCC|VDD|3V3|5V|12V|VIN|VREG|AVCC)$/;

export function routeBoard(b: Board): void {
  const traces: Trace[] = [];
  const vias: Via[] = [];
  const pads = absPads(b);
  const byNet = new Map<string, { x: number; y: number; smd: boolean }[]>();
  const inner = b.layers.includes('in1');

  for (const p of pads) {
    if (p.net.startsWith('NC')) continue;
    let pt = { x: p.x, y: p.y, smd: !p.tht };
    if (p.hidden) {
      // BGA ball: dog-bone fan-out to a via on the outside diagonal
      const comp = b.components.find((c) => c.ref === p.ref)!;
      const sx = p.x >= comp.x ? 1 : -1, sy = p.y >= comp.y ? 1 : -1;
      const vx = p.x + 0.4 * sx, vy = p.y + 0.4 * sy;
      traces.push({ net: p.net, layer: 'top', pts: [[p.x, p.y], [vx, vy]], width: 0.15 });
      vias.push({ x: vx, y: vy, net: p.net, drill: 0.2, dia: 0.4 });
      pt = { x: vx, y: vy, smd: false };
    }
    if (p.net === 'GND') {
      if (pt.smd) {
        const vx = p.x + (p.w > p.h ? 0 : 1.0), vy = p.y + (p.w > p.h ? 1.0 : 0);
        traces.push({ net: 'GND', layer: 'top', pts: [[p.x, p.y], [vx, vy]], width: 0.35 });
        vias.push({ x: vx, y: vy, net: 'GND', drill: 0.3, dia: 0.6 });
      }
      continue;
    }
    if (!byNet.has(p.net)) byNet.set(p.net, []);
    byNet.get(p.net)!.push(pt);
  }

  const nets = [...byNet.keys()].sort();
  for (const net of nets) {
    const pts = byNet.get(net)!;
    if (pts.length < 2) continue;
    let layer: Layer = b.netLayer[net] ?? ((hashString(net) & 1) === 0 ? 'top' : 'bottom');
    if (!inner && (layer === 'in1' || layer === 'in2')) layer = 'bottom';
    const width = POWER_NETS.test(net) ? 0.6 : 0.3;
    // Prim MST
    const inTree = [0];
    const rest = new Set(pts.map((_, i) => i).slice(1));
    while (rest.size) {
      let best = Infinity, bi = -1, bj = -1;
      for (const i of inTree)
        for (const j of rest) {
          const d = Math.abs(pts[i].x - pts[j].x) + Math.abs(pts[i].y - pts[j].y);
          if (d < best) {
            best = d;
            bi = i;
            bj = j;
          }
        }
      inTree.push(bj);
      rest.delete(bj);
      const a = pts[bi], c = pts[bj];
      const conn = (q: { x: number; y: number; smd: boolean }): [number, number] => {
        if (layer === 'top' || !q.smd) return [q.x, q.y];
        // SMD pad on a non-top net: short stub + via
        const vx = q.x + 0.9, vy = q.y + 0.9;
        traces.push({ net, layer: 'top', pts: [[q.x, q.y], [vx, vy]], width: Math.min(width, 0.3) });
        vias.push({ x: vx, y: vy, net, drill: 0.3, dia: 0.6 });
        return [vx, vy];
      };
      const [ax, ay] = conn(a), [cx, cy] = conn(c);
      const mid: [number, number] = layer === 'top' ? [cx, ay] : [ax, cy];
      traces.push({ net, layer, pts: [[ax, ay], mid, [cx, cy]], width });
    }
  }
  b.traces = traces;
  b.vias = dedupeVias(vias);
}

function dedupeVias(v: Via[]): Via[] {
  const seen = new Set<string>();
  return v.filter((x) => {
    const k = `${x.x.toFixed(2)},${x.y.toFixed(2)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
