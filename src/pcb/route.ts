/**
 * Grid maze router (A* over a 0.25 mm grid on every copper layer).
 *
 * Copper is never drawn decoratively: every trace and via is checked against
 * every pad, via and trace of every other net with a real clearance, so two
 * nets never touch on screen unless the netlist connects them. Each net is
 * grown as a tree (multi-source A* from everything already routed to the next
 * pad), giving proper T-junctions. GND is a bottom-layer pour: through-hole
 * GND pads join it directly, SMD GND pads get a short stub to a stitching via.
 * Connections that cannot be routed even at fine-pitch rules are reported in
 * `board.unrouted` and drawn as insulated jumper wires (a real rework
 * practice), so the drawing still matches the electrical model.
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

// ------------------------------------------------------------------ geometry

const G = 0.25; // grid pitch, mm
const EDGE_KEEPOUT = 1.0;
const HOLE_KEEPOUT = 2.3; // mounting holes at 3 mm from each corner, Ø3.2 pad

type Item =
  | { net: string; mask: number; k: 'rect'; x: number; y: number; hw: number; hh: number }
  | { net: string; mask: number; k: 'circ'; x: number; y: number; r: number }
  | { net: string; mask: number; k: 'seg'; x1: number; y1: number; x2: number; y2: number; r: number };

function itemDist(it: Item, px: number, py: number): number {
  if (it.k === 'rect') {
    const dx = Math.max(Math.abs(px - it.x) - it.hw, 0), dy = Math.max(Math.abs(py - it.y) - it.hh, 0);
    return Math.hypot(dx, dy);
  }
  if (it.k === 'circ') return Math.hypot(px - it.x, py - it.y) - it.r;
  const vx = it.x2 - it.x1, vy = it.y2 - it.y1;
  const l2 = vx * vx + vy * vy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - it.x1) * vx + (py - it.y1) * vy) / l2)) : 0;
  return Math.hypot(px - (it.x1 + t * vx), py - (it.y1 + t * vy)) - it.r;
}

function itemBox(it: Item): [number, number, number, number] {
  if (it.k === 'rect') return [it.x - it.hw, it.y - it.hh, it.x + it.hw, it.y + it.hh];
  if (it.k === 'circ') return [it.x - it.r, it.y - it.r, it.x + it.r, it.y + it.r];
  return [Math.min(it.x1, it.x2) - it.r, Math.min(it.y1, it.y2) - it.r, Math.max(it.x1, it.x2) + it.r, Math.max(it.y1, it.y2) + it.r];
}

/** Design rules tried in order: normal, then progressively finer (fine-pitch / BGA escape). */
const RULES = [
  { sig: 0.3, pwr: 0.6, clr: 0.18, via: 0.6, drill: 0.3 },
  { sig: 0.22, pwr: 0.3, clr: 0.1, via: 0.45, drill: 0.2 },
  { sig: 0.15, pwr: 0.15, clr: 0.06, via: 0.4, drill: 0.2 },
];

const DIRS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];
const VIA_COST = 14; // in grid steps (3.5 mm of track)
const BEND_COST = 0.8;

class Heap {
  k: number[] = [];
  v: number[] = [];
  push(key: number, val: number) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p];
      i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop(): number {
    const k = this.k, v = this.v;
    const top = v[0];
    const lk = k.pop()!, lv = v.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c];
        i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
  get size() { return this.k.length; }
}

interface Endpoint {
  /** pad copper the endpoint belongs to: route stubs start at its centre */
  x: number;
  y: number;
  mask: number; // layers on which the pad exists
  cells: number[]; // access cells (index within one layer)
}

interface NetJob {
  net: string;
  ends: Endpoint[];
  power: boolean;
  pref?: number; // preferred layer index
}

export function routeBoard(b: Board): void {
  const LAYERS: Layer[] = (['top', 'in1', 'in2', 'bottom'] as Layer[]).filter((l) => b.layers.includes(l));
  const NL = LAYERS.length;
  const ALL = (1 << NL) - 1;
  const TOP = 1;
  const BOTTOM = 1 << (NL - 1);
  const nx = Math.floor(b.w / G) + 1, ny = Math.floor(b.h / G) + 1, N = nx * ny;
  const cx = (c: number) => (c % nx) * G, cy = (c: number) => Math.floor(c / nx) * G;
  const cellAt = (x: number, y: number) => Math.max(0, Math.min(ny - 1, Math.round(y / G))) * nx + Math.max(0, Math.min(nx - 1, Math.round(x / G)));

  // static keep-out: board edge and mounting holes
  const edge = new Uint8Array(N);
  const holes = [[3, 3], [b.w - 3, 3], [3, b.h - 3], [b.w - 3, b.h - 3]];
  for (let c = 0; c < N; c++) {
    const x = cx(c), y = cy(c);
    if (x < EDGE_KEEPOUT || y < EDGE_KEEPOUT || x > b.w - EDGE_KEEPOUT || y > b.h - EDGE_KEEPOUT) edge[c] = 1;
    else if (holes.some(([hx, hy]) => Math.hypot(x - hx, y - hy) < HOLE_KEEPOUT)) edge[c] = 1;
  }

  const items: Item[] = [];
  const traces: Trace[] = [];
  const vias: Via[] = [];
  const unrouted: { net: string; from: [number, number]; to: [number, number] }[] = [];

  // ---------------------------------------------------------------- pads
  const pads = absPads(b);
  const endpoints = new Map<string, Endpoint[]>();
  const gndSmd: AbsPad[] = [];
  for (const p of pads) {
    const mask = p.tht ? ALL : TOP;
    if (p.hidden) {
      // BGA ball: dog-bone to a via on the outside diagonal (via-in-pad is avoided)
      const comp = b.components.find((c) => c.ref === p.ref)!;
      const sx = p.x >= comp.x ? 1 : -1, sy = p.y >= comp.y ? 1 : -1;
      const pitch = Math.max(p.w, p.h) * 2; // footprint draws balls at half the pitch
      const vx = p.x + (pitch / 2) * sx, vy = p.y + (pitch / 2) * sy;
      items.push({ net: p.net, mask: TOP, k: 'circ', x: p.x, y: p.y, r: p.w / 2 });
      if (p.net.startsWith('NC')) continue;
      traces.push({ net: p.net, layer: 'top', pts: [[p.x, p.y], [vx, vy]], width: 0.15 });
      vias.push({ x: vx, y: vy, net: p.net, drill: 0.2, dia: 0.4 });
      items.push({ net: p.net, mask: TOP, k: 'seg', x1: p.x, y1: p.y, x2: vx, y2: vy, r: 0.075 });
      items.push({ net: p.net, mask: ALL, k: 'circ', x: vx, y: vy, r: 0.2 });
      if (p.net === 'GND') continue; // stitched straight into the pour
      addEnd(p.net, { x: vx, y: vy, mask: ALL, cells: [] }, { net: p.net, mask: ALL, k: 'circ', x: vx, y: vy, r: 0.2 });
      continue;
    }
    const shape: Item = p.shape === 'round'
      ? { net: p.net, mask, k: 'circ', x: p.x, y: p.y, r: p.w / 2 }
      : { net: p.net, mask, k: 'rect', x: p.x, y: p.y, hw: p.w / 2, hh: p.h / 2 };
    items.push(shape);
    if (p.net.startsWith('NC')) continue;
    if (p.net === 'GND') {
      if (!p.tht) gndSmd.push(p);
      continue;
    }
    addEnd(p.net, { x: p.x, y: p.y, mask, cells: [] }, shape);
  }

  function addEnd(net: string, e: Endpoint, shape: Item) {
    const it = { ...shape, net, mask: e.mask } as Item;
    const [x0, y0, x1, y1] = itemBox(it);
    for (let j = Math.ceil(y0 / G); j <= Math.floor(y1 / G); j++)
      for (let i = Math.ceil(x0 / G); i <= Math.floor(x1 / G); i++) {
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
        if (itemDist(it, i * G, j * G) <= 1e-9) e.cells.push(j * nx + i);
      }
    const near = cellAt(e.x, e.y);
    if (!e.cells.includes(near)) e.cells.push(near);
    if (!endpoints.has(net)) endpoints.set(net, []);
    endpoints.get(net)!.push(e);
  }

  // ---------------------------------------------------------- search state
  const S = NL * N;
  const gScore = new Float32Array(S);
  const came = new Int32Array(S);
  const cdir = new Int8Array(S);
  const seen = new Uint32Array(S);
  const done = new Uint32Array(S);
  const tgt = new Uint32Array(S);
  let stamp = 0;

  function blockMap(net: string, e: number, viaE: number) {
    const blk = Array.from({ length: NL }, () => new Uint8Array(edge));
    const viaBlk = new Uint8Array(edge);
    for (const it of items) {
      if (it.net === net) continue;
      const [x0, y0, x1, y1] = itemBox(it);
      const m = Math.max(e, viaE);
      const i0 = Math.max(0, Math.floor((x0 - m) / G)), i1 = Math.min(nx - 1, Math.ceil((x1 + m) / G));
      const j0 = Math.max(0, Math.floor((y0 - m) / G)), j1 = Math.min(ny - 1, Math.ceil((y1 + m) / G));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const d = itemDist(it, i * G, j * G);
          const c = j * nx + i;
          if (d < e) for (let l = 0; l < NL; l++) if (it.mask & (1 << l)) blk[l][c] = 1;
          if (d < viaE) viaBlk[c] = 1;
        }
    }
    return { blk, viaBlk };
  }

  /**
   * Multi-source A*. `sources` are state indices (layer*N + cell); targets are
   * marked in `tgt` with the current stamp. Returns the state path or null.
   */
  function search(sources: number[], free: (s: number) => boolean, viaOk: (c: number) => boolean, layerCost: number[], allowed: number, hx: number, hy: number, useH: boolean, maxExpand = 400000): number[] | null {
    const heap = new Heap();
    for (const s of sources) {
      if (seen[s] === stamp) continue;
      seen[s] = stamp;
      gScore[s] = 0;
      came[s] = -1;
      cdir[s] = -1;
      heap.push(0, s);
    }
    let expanded = 0;
    while (heap.size) {
      const s = heap.pop();
      if (done[s] === stamp) continue;
      done[s] = stamp;
      if (tgt[s] === stamp) {
        const path: number[] = [];
        for (let q = s; q >= 0; q = came[q]) path.push(q);
        return path.reverse();
      }
      if (++expanded > maxExpand) return null;
      const l = Math.floor(s / N), c = s - l * N;
      const i = c % nx, j = (c - i) / nx;
      const g0 = gScore[s];
      const relax = (ns: number, cost: number, d: number) => {
        if (done[ns] === stamp) return;
        const ng = g0 + cost + (cdir[s] >= 0 && cdir[s] !== d && d < 8 ? BEND_COST : 0);
        if (seen[ns] === stamp && ng >= gScore[ns]) return;
        seen[ns] = stamp;
        gScore[ns] = ng;
        came[ns] = s;
        cdir[ns] = d;
        let h = 0;
        if (useH) {
          const nc = ns % N;
          const dx = Math.abs((nc % nx) * G - hx) / G, dy = Math.abs(Math.floor(nc / nx) * G - hy) / G;
          h = Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
        }
        heap.push(ng + h, ns);
      };
      for (let d = 0; d < 8; d++) {
        const [di, dj, w] = DIRS[d];
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const ns = l * N + nj * nx + ni;
        if (!free(ns) && tgt[ns] !== stamp) continue;
        // no corner cutting past an obstacle
        if (di && dj && (!free(l * N + j * nx + ni) || !free(l * N + nj * nx + i))) continue;
        relax(ns, w * layerCost[l], d);
      }
      if (viaOk(c)) {
        for (let l2 = 0; l2 < NL; l2++) {
          if (l2 === l || !(allowed & (1 << l2))) continue;
          const ns = l2 * N + c;
          if (!free(ns) && tgt[ns] !== stamp) continue;
          relax(ns, VIA_COST, 8);
        }
      }
    }
    return null;
  }

  /** Convert a state path into traces + vias, record its copper and return its states. */
  function emit(net: string, path: number[], width: number, via: { dia: number; drill: number }, startPad: Endpoint | null, endPad: Endpoint | null) {
    const runs: { l: number; cells: number[] }[] = [];
    const viaCells: number[] = [];
    for (const s of path) {
      const l = Math.floor(s / N), c = s - l * N;
      const last = runs[runs.length - 1];
      if (!last || last.l !== l) {
        if (last) viaCells.push(c);
        runs.push({ l, cells: [c] });
      } else last.cells.push(c);
    }
    runs.forEach((r, k) => {
      let pts: [number, number][] = r.cells.map((c) => [cx(c), cy(c)]);
      if (k === 0 && startPad) pts.unshift([startPad.x, startPad.y]);
      if (k === runs.length - 1 && endPad) pts.push([endPad.x, endPad.y]);
      pts = simplify(pts);
      if (pts.length < 2) return;
      traces.push({ net, layer: LAYERS[r.l], pts, width });
      for (let i = 1; i < pts.length; i++)
        items.push({ net, mask: 1 << r.l, k: 'seg', x1: pts[i - 1][0], y1: pts[i - 1][1], x2: pts[i][0], y2: pts[i][1], r: width / 2 });
    });
    for (const c of viaCells) {
      vias.push({ x: cx(c), y: cy(c), net, drill: via.drill, dia: via.dia });
      items.push({ net, mask: ALL, k: 'circ', x: cx(c), y: cy(c), r: via.dia / 2 });
    }
  }

  // ---------------------------------------------------------- signal nets
  const jobs: NetJob[] = [...endpoints.entries()]
    .filter(([, e]) => e.length >= 2)
    .map(([net, ends]) => {
      const pl = b.netLayer[net];
      const pref = pl && LAYERS.includes(pl) ? LAYERS.indexOf(pl) : undefined;
      return { net, ends, power: POWER_NETS.test(net), pref };
    });
  const span = (j: NetJob) => {
    const xs = j.ends.map((e) => e.x), ys = j.ends.map((e) => e.y);
    return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
  };
  // short local signals first, long power trees last; stable by name hash
  jobs.sort((a, b) => Number(a.power) - Number(b.power) || span(a) - span(b) || hashString(a.net) - hashString(b.net));

  for (const job of jobs) routeNet(job);

  function routeNet(job: NetJob) {
    const { net, ends } = job;
    const layerCost = LAYERS.map((_, l) => {
      if (job.pref !== undefined) return l === job.pref ? 1 : 4;
      if (NL > 2 && l > 0 && l < NL - 1) return 3; // inner layers are reserved for assigned nets
      return l === 0 ? 1 : 1.15;
    });
    const allowed = ALL;
    // tree: states already part of this net's copper
    const tree: number[] = [];
    const treeEnds: Endpoint[] = [];
    const addEndToTree = (e: Endpoint) => {
      treeEnds.push(e);
      for (let l = 0; l < NL; l++) if (e.mask & (1 << l)) for (const c of e.cells) tree.push(l * N + c);
    };
    addEndToTree(ends[0]);
    const remaining = ends.slice(1);
    while (remaining.length) {
      // nearest remaining pad to the tree (by pad-to-pad distance)
      let bi = 0, bd = Infinity;
      remaining.forEach((e, i) => {
        for (const t of treeEnds) {
          const d = Math.abs(e.x - t.x) + Math.abs(e.y - t.y);
          if (d < bd) { bd = d; bi = i; }
        }
      });
      const target = remaining.splice(bi, 1)[0];
      let ok = false;
      for (const rule of RULES) {
        const width = job.power ? rule.pwr : rule.sig;
        const e = width / 2 + rule.clr, viaE = rule.via / 2 + rule.clr;
        const { blk, viaBlk } = blockMap(net, e, viaE);
        stamp++;
        const own = new Set<number>(tree);
        for (let l = 0; l < NL; l++) if (target.mask & (1 << l)) for (const c of target.cells) { tgt[l * N + c] = stamp; own.add(l * N + c); }
        for (const t of treeEnds) for (let l = 0; l < NL; l++) if (t.mask & (1 << l)) for (const c of t.cells) own.add(l * N + c);
        const free = (s: number) => own.has(s) || !blk[Math.floor(s / N)][s % N];
        const viaOk = (c: number) => !viaBlk[c];
        const path = search(tree, free, viaOk, layerCost, allowed, target.x, target.y, true);
        if (!path) continue;
        // the path starts on a tree state: if that state is a pad access cell, stub from the pad centre
        const s0 = path[0] % N;
        const startPad = treeEnds.find((t) => t.cells.includes(s0) && (t.mask & (1 << Math.floor(path[0] / N)))) ?? null;
        emit(net, path, width, { dia: rule.via, drill: rule.drill }, startPad, target);
        for (const s of path) tree.push(s);
        addEndToTree(target);
        ok = true;
        break;
      }
      if (!ok) {
        const from = treeEnds.reduce((a, t) => (Math.hypot(t.x - target.x, t.y - target.y) < Math.hypot(a.x - target.x, a.y - target.y) ? t : a), treeEnds[0]);
        unrouted.push({ net, from: [from.x, from.y], to: [target.x, target.y] });
        addEndToTree(target);
      }
    }
  }

  // ---------------------------------------------------- GND stitching vias
  for (const p of gndSmd) {
    let placed = false;
    for (const rule of RULES) {
      const w = Math.min(0.4, rule.pwr);
      const { blk, viaBlk } = blockMap('GND', w / 2 + rule.clr, rule.via / 2 + rule.clr);
      stamp++;
      const padIt: Item = { net: 'GND', mask: TOP, k: 'rect', x: p.x, y: p.y, hw: p.w / 2, hh: p.h / 2 };
      const src: number[] = [];
      const [x0, y0, x1, y1] = itemBox(padIt);
      for (let j = Math.ceil(y0 / G); j <= Math.floor(y1 / G); j++)
        for (let i = Math.ceil(x0 / G); i <= Math.floor(x1 / G); i++) if (i >= 0 && j >= 0 && i < nx && j < ny) src.push(j * nx + i);
      src.push(cellAt(p.x, p.y));
      const srcSet = new Set(src);
      // a via site: legal on all layers and clear of the pad itself (no via-in-pad)
      const minD = rule.via / 2 + 0.1;
      let marked = 0;
      const r = Math.ceil(4 / G), ci = Math.round(p.x / G), cj = Math.round(p.y / G);
      for (let j = Math.max(0, cj - r); j <= Math.min(ny - 1, cj + r); j++)
        for (let i = Math.max(0, ci - r); i <= Math.min(nx - 1, ci + r); i++) {
          const c = j * nx + i;
          if (!viaBlk[c] && itemDist(padIt, i * G, j * G) >= minD) { tgt[c] = stamp; marked++; }
        }
      if (!marked) continue;
      const free = (s: number) => s < N && (srcSet.has(s) || !blk[0][s]);
      const path = search(src, free, () => false, LAYERS.map(() => 1), TOP, p.x, p.y, false, 20000);
      if (!path) continue;
      const end = path[path.length - 1];
      const pts = simplify([[p.x, p.y], ...path.map((c) => [cx(c), cy(c)] as [number, number])]);
      if (pts.length >= 2) {
        traces.push({ net: 'GND', layer: 'top', pts, width: w });
        for (let i = 1; i < pts.length; i++) items.push({ net: 'GND', mask: TOP, k: 'seg', x1: pts[i - 1][0], y1: pts[i - 1][1], x2: pts[i][0], y2: pts[i][1], r: w / 2 });
      }
      vias.push({ x: cx(end), y: cy(end), net: 'GND', drill: rule.drill, dia: rule.via });
      items.push({ net: 'GND', mask: ALL, k: 'circ', x: cx(end), y: cy(end), r: rule.via / 2 });
      placed = true;
      break;
    }
    if (!placed) unrouted.push({ net: 'GND', from: [p.x, p.y], to: [p.x, p.y] });
  }
  void BOTTOM;

  b.traces = traces;
  b.vias = vias;
  b.unrouted = unrouted;
}

/** Drop collinear interior points. */
function simplify(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of pts) {
    const n = out.length;
    if (n && Math.abs(out[n - 1][0] - p[0]) < 1e-9 && Math.abs(out[n - 1][1] - p[1]) < 1e-9) continue;
    if (n >= 2) {
      const a = out[n - 2], m = out[n - 1];
      const cross = (m[0] - a[0]) * (p[1] - m[1]) - (m[1] - a[1]) * (p[0] - m[0]);
      const dot = (m[0] - a[0]) * (p[0] - m[0]) + (m[1] - a[1]) * (p[1] - m[1]);
      if (Math.abs(cross) < 1e-9 && dot > 0) { out[n - 1] = p; continue; }
    }
    out.push(p);
  }
  return out;
}
