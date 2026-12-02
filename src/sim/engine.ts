/**
 * Circuit simulation engine.
 *
 * Nodal analysis (all sources are Norton equivalents, so unknowns are node
 * voltages only). Nonlinear devices (diodes, BJTs, regulators, op-amps) are
 * linearised with Newton-Raphson every step; capacitors use backward-Euler
 * companion models; digital blocks are switch-level CMOS models whose output
 * switches toggle between steps (clocked by the solver's time step).
 */
import type { Level, Wave } from '../core/types';

export const VT = 0.025852; // thermal voltage at ~27 °C

export interface Ctx {
  t: number;
  dt: number;
  dc: boolean;
  v: Float64Array; // current iterate, index 0 = ground
  vPrev: Float64Array; // previous accepted step
  gDirty: boolean;
}

export class Stamp {
  constructor(public n: number, public G: Float64Array, public b: Float64Array) {}
  /** conductance between nodes a and b */
  g(a: number, c: number, g: number) {
    const n = this.n, G = this.G;
    if (a > 0) G[(a - 1) * n + a - 1] += g;
    if (c > 0) G[(c - 1) * n + c - 1] += g;
    if (a > 0 && c > 0) {
      G[(a - 1) * n + c - 1] -= g;
      G[(c - 1) * n + a - 1] -= g;
    }
  }
  m(r: number, c: number, val: number) {
    if (r > 0 && c > 0) this.G[(r - 1) * this.n + c - 1] += val;
  }
  /** current injected INTO node a */
  i(a: number, cur: number) {
    if (a > 0) this.b[a - 1] += cur;
  }
}

export abstract class Element {
  nonlinear = false;
  constructor(public owner: string, public nodes: number[]) {}
  stampG(_s: Stamp, _c: Ctx) {}
  stampRHS(_s: Stamp, _c: Ctx) {}
  stampNL(_s: Stamp, _c: Ctx) {}
  accept(_c: Ctx) {}
  power(_c: Ctx): number {
    return 0;
  }
  current(_c: Ctx): number {
    return 0;
  }
  reset() {}
}

export class Resistor extends Element {
  constructor(owner: string, a: number, b: number, public r: number) {
    super(owner, [a, b]);
  }
  stampG(s: Stamp) {
    s.g(this.nodes[0], this.nodes[1], 1 / this.r);
  }
  current(c: Ctx) {
    return (c.v[this.nodes[0]] - c.v[this.nodes[1]]) / this.r;
  }
  power(c: Ctx) {
    const d = c.v[this.nodes[0]] - c.v[this.nodes[1]];
    return (d * d) / this.r;
  }
}

export class Capacitor extends Element {
  constructor(owner: string, a: number, b: number, public c: number) {
    super(owner, [a, b]);
  }
  stampG(s: Stamp, c: Ctx) {
    if (!c.dc) s.g(this.nodes[0], this.nodes[1], this.c / c.dt);
  }
  stampRHS(s: Stamp, c: Ctx) {
    if (c.dc) return;
    const [a, b] = this.nodes;
    const i = (this.c / c.dt) * (c.vPrev[a] - c.vPrev[b]);
    s.i(a, i);
    s.i(b, -i);
  }
  current(c: Ctx) {
    if (c.dc) return 0;
    const [a, b] = this.nodes;
    return (this.c / c.dt) * (c.v[a] - c.v[b] - (c.vPrev[a] - c.vPrev[b]));
  }
}

/** Norton voltage source: V(t) behind rint from n (−) to p (+). */
export class VSource extends Element {
  lastI = 0;
  constructor(owner: string, p: number, n: number, public vf: (t: number) => number, public rint: number) {
    super(owner, [p, n]);
  }
  stampG(s: Stamp) {
    s.g(this.nodes[0], this.nodes[1], 1 / this.rint);
  }
  stampRHS(s: Stamp, c: Ctx) {
    const i = this.vf(c.t) / this.rint;
    s.i(this.nodes[0], i);
    s.i(this.nodes[1], -i);
  }
  /** current delivered out of + terminal */
  current(c: Ctx) {
    return (this.vf(c.t) - (c.v[this.nodes[0]] - c.v[this.nodes[1]])) / this.rint;
  }
  power(c: Ctx) {
    const i = this.current(c);
    return i * i * this.rint;
  }
}

function limExp(x: number, xmax: number): [number, number] {
  if (x < xmax) {
    const e = Math.exp(x);
    return [e, e];
  }
  const e = Math.exp(xmax);
  return [e * (1 + x - xmax), e];
}

export class Diode extends Element {
  nonlinear = true;
  private xmax: number;
  constructor(owner: string, a: number, k: number, public is: number, public n: number) {
    super(owner, [a, k]);
    this.xmax = Math.log(5 / is);
  }
  id(vd: number): [number, number] {
    const nvt = this.n * VT;
    const [e, de] = limExp(vd / nvt, this.xmax);
    return [this.is * (e - 1) + 1e-12 * vd, (this.is * de) / nvt + 1e-12];
  }
  stampNL(s: Stamp, c: Ctx) {
    const [a, k] = this.nodes;
    const vd = c.v[a] - c.v[k];
    const [i, g] = this.id(vd);
    s.g(a, k, g);
    const ieq = i - g * vd;
    s.i(a, -ieq);
    s.i(k, ieq);
  }
  current(c: Ctx) {
    return this.id(c.v[this.nodes[0]] - c.v[this.nodes[1]])[0];
  }
  power(c: Ctx) {
    const vd = c.v[this.nodes[0]] - c.v[this.nodes[1]];
    return vd * this.id(vd)[0];
  }
}

/** Stamp a multi-terminal device given terminal currents (into device) and Jacobian. */
function stampJ(s: Stamp, nodes: number[], I0: number[], J: number[][], vt: number[]) {
  for (let k = 0; k < nodes.length; k++) {
    let acc = I0[k];
    for (let j = 0; j < nodes.length; j++) {
      s.m(nodes[k], nodes[j], J[k][j]);
      acc -= J[k][j] * vt[j];
    }
    s.i(nodes[k], -acc);
  }
}

/** Ebers-Moll NPN transistor. nodes = [C, B, E] */
export class NPN extends Element {
  nonlinear = true;
  private xmax: number;
  constructor(owner: string, c: number, b: number, e: number, public is: number, public bf: number, public br: number) {
    super(owner, [c, b, e]);
    this.xmax = Math.log(5 / is);
  }
  eval(vc: number, vb: number, ve: number) {
    const vbe = vb - ve, vbc = vb - vc;
    const [ef, def] = limExp(vbe / VT, this.xmax);
    const [er, der] = limExp(vbc / VT, this.xmax);
    const If = this.is * (ef - 1), Ir = this.is * (er - 1);
    const gf = (this.is * def) / VT, gr = (this.is * der) / VT;
    const Ic = If - Ir - Ir / this.br;
    const Ib = If / this.bf + Ir / this.br;
    // partials wrt vbe, vbc
    const dIc_be = gf, dIc_bc = -gr * (1 + 1 / this.br);
    const dIb_be = gf / this.bf, dIb_bc = gr / this.br;
    return { Ic, Ib, dIc_be, dIc_bc, dIb_be, dIb_bc };
  }
  stampNL(s: Stamp, c: Ctx) {
    const [nc, nb, ne] = this.nodes;
    const vt = [c.v[nc], c.v[nb], c.v[ne]];
    const r = this.eval(vt[0], vt[1], vt[2]);
    const Ie = -(r.Ic + r.Ib);
    // d/dvc = -d/dvbc ; d/dvb = d/dvbe + d/dvbc ; d/dve = -d/dvbe
    const row = (be: number, bc: number) => [-bc, be + bc, -be];
    const Jc = row(r.dIc_be, r.dIc_bc);
    const Jb = row(r.dIb_be, r.dIb_bc);
    const Je = Jc.map((x, i) => -(x + Jb[i]));
    stampJ(s, this.nodes, [r.Ic, r.Ib, Ie], [Jc, Jb, Je], vt);
  }
  ic(c: Ctx) {
    const [nc, nb, ne] = this.nodes;
    return this.eval(c.v[nc], c.v[nb], c.v[ne]).Ic;
  }
  power(c: Ctx) {
    const [nc, nb, ne] = this.nodes;
    const r = this.eval(c.v[nc], c.v[nb], c.v[ne]);
    return r.Ic * (c.v[nc] - c.v[ne]) + r.Ib * (c.v[nb] - c.v[ne]);
  }
}

/** Generic nonlinear device with numerically computed Jacobian. */
export abstract class NLGeneric extends Element {
  nonlinear = true;
  abstract f(vt: number[]): number[];
  stampNL(s: Stamp, c: Ctx) {
    const vt = this.nodes.map((i) => c.v[i]);
    const I0 = this.f(vt);
    const m = vt.length;
    const J: number[][] = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let j = 0; j < m; j++) {
      const h = 1e-6;
      vt[j] += h;
      const I1 = this.f(vt);
      vt[j] -= h;
      for (let k = 0; k < m; k++) J[k][j] = (I1[k] - I0[k]) / h;
    }
    stampJ(s, this.nodes, I0, J, vt);
  }
  termCurrents(c: Ctx) {
    return this.f(this.nodes.map((i) => c.v[i]));
  }
  power(c: Ctx) {
    const vt = this.nodes.map((i) => c.v[i]);
    const I = this.f(vt);
    let p = 0;
    for (let k = 0; k < vt.length; k++) p += I[k] * vt[k];
    return p;
  }
}

function smin(a: number, b: number, k: number) {
  // smooth minimum
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

/** Linear regulator: nodes [IN, OUT, GND]. Current-limited, with dropout. */
export class Regulator extends NLGeneric {
  constructor(owner: string, nin: number, nout: number, ngnd: number, public vout: number, public drop: number, public ilim: number, public iq: number) {
    super(owner, [nin, nout, ngnd]);
  }
  f(vt: number[]) {
    const [vin, vo, vg] = vt;
    const head = vin - vg - this.drop;
    const target = Math.max(0, smin(head, this.vout, 0.05));
    let i = 25 * (target - (vo - vg));
    i = smin(i, this.ilim, 0.02);
    if (i < -0.002) i = -0.002;
    const iq = vin - vg > 0.5 ? this.iq : this.iq * Math.max(0, vin - vg) * 2;
    return [i + iq, -i, -iq];
  }
}

/** Single op-amp unit (LM358-like rails). nodes [P, N, OUT, VCC, VEE] */
export class OpAmp extends NLGeneric {
  constructor(owner: string, p: number, n: number, out: number, vcc: number, vee: number, public gain = 2e4, public iq = 0.0004) {
    super(owner, [p, n, out, vcc, vee]);
  }
  f(vt: number[]) {
    return this.evalJ(vt).I;
  }
  /** Analytic piecewise-linear Jacobian (faster and more robust than numeric). */
  evalJ(vt: number[]) {
    const [vp, vn, vo, vcc, vee] = vt;
    const lo = vee + 0.005, hi = vcc - 1.5;
    let target = this.gain * (vp - vn);
    // d(target)/d[vp, vn, vo, vcc, vee]
    let dT = [this.gain, -this.gain, 0, 0, 0];
    if (hi <= lo) {
      target = lo;
      dT = [0, 0, 0, 0, 1];
    } else if (target > hi) {
      target = hi;
      dT = [0, 0, 0, 1, 0];
    } else if (target < lo) {
      target = lo;
      dT = [0, 0, 0, 0, 1];
    }
    const g = 1 / 50; // 50 Ω output stage
    const i = (target - vo) * g;
    const di = dT.map((d, k) => d * g - (k === 2 ? g : 0));
    const ip = this.iq + Math.max(i, 0), iv = -this.iq + Math.min(i, 0);
    const dip = i > 0 ? di : [0, 0, 0, 0, 0];
    const div = i < 0 ? di : [0, 0, 0, 0, 0];
    return { I: [0, 0, -i, ip, iv], J: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], di.map((x) => -x), dip, div] };
  }
  stampNL(s: Stamp, c: Ctx) {
    const vt = this.nodes.map((i) => c.v[i]);
    const { I, J } = this.evalJ(vt);
    stampJ(s, this.nodes, I, J, vt);
  }
}

/**
 * Switch-level CMOS digital block. Each output is either a pull-up switch to
 * VCC, a pull-down switch to GND, or high-impedance. Inputs are sampled after
 * each accepted step (one-step propagation delay).
 */
export class LogicBlock extends Element {
  states: Level[];
  bits: number[];
  mem: Record<string, number> = {};
  constructor(
    owner: string,
    public vcc: number,
    public gnd: number,
    public ins: number[],
    public outs: number[],
    public fn: (bits: number[], t: number, self: LogicBlock) => Level[],
    public opts: { rout?: number; schmitt?: boolean; vth?: number; minVcc?: number } = {},
  ) {
    super(owner, [vcc, gnd, ...ins, ...outs]);
    this.states = outs.map(() => 'z');
    this.bits = ins.map(() => 0);
  }
  reset() {
    this.states = this.outs.map(() => 'z');
    this.bits = this.ins.map(() => 0);
    this.mem = {};
  }
  get rout() {
    return this.opts.rout ?? 50;
  }
  stampG(s: Stamp) {
    const g = 1 / this.rout;
    for (let j = 0; j < this.outs.length; j++) {
      const st = this.states[j];
      if (st === 1) s.g(this.outs[j], this.vcc, g);
      else if (st === 0) s.g(this.outs[j], this.gnd, g);
    }
  }
  accept(c: Ctx) {
    const vs = c.v[this.vcc] - c.v[this.gnd];
    let next: Level[];
    if (vs < (this.opts.minVcc ?? 1.2)) {
      next = this.outs.map(() => 'z');
      this.bits = this.ins.map(() => 0);
    } else {
      for (let k = 0; k < this.ins.length; k++) {
        const vin = c.v[this.ins[k]] - c.v[this.gnd];
        if (this.opts.schmitt) {
          if (this.bits[k] === 0 && vin > 0.55 * vs) this.bits[k] = 1;
          else if (this.bits[k] === 1 && vin < 0.33 * vs) this.bits[k] = 0;
        } else {
          this.bits[k] = vin > (this.opts.vth ?? 0.5) * vs ? 1 : 0;
        }
      }
      next = this.fn(this.bits, c.t + c.dt, this);
    }
    for (let j = 0; j < next.length; j++) {
      if (next[j] !== this.states[j]) {
        c.gDirty = true;
        this.states = next;
        break;
      }
    }
  }
  power(c: Ctx) {
    let p = 0;
    const g = 1 / this.rout;
    for (let j = 0; j < this.outs.length; j++) {
      const st = this.states[j];
      if (st === 'z') continue;
      const ref = st === 1 ? this.vcc : this.gnd;
      const d = c.v[this.outs[j]] - c.v[ref];
      p += d * d * g;
    }
    return p;
  }
}

/** Evaluate a piecewise waveform at time t. */
export function waveAt(w: Wave, t: number): Level {
  if (!w.t.length) return 'z';
  let tt = t;
  if (w.period) tt = ((t % w.period) + w.period) % w.period;
  if (tt < w.t[0]) return w.period ? w.v[w.v.length - 1] : w.v[0];
  let lo = 0, hi = w.t.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (w.t[mid] <= tt) lo = mid;
    else hi = mid - 1;
  }
  return w.v[lo];
}

// ---------------------------------------------------------------- LU solver

export class LU {
  a: Float64Array;
  piv: Int32Array;
  constructor(public n: number) {
    this.a = new Float64Array(n * n);
    this.piv = new Int32Array(n);
  }
  factor(src: Float64Array): boolean {
    const n = this.n, a = this.a;
    a.set(src);
    for (let k = 0; k < n; k++) {
      let p = k, max = Math.abs(a[k * n + k]);
      for (let i = k + 1; i < n; i++) {
        const v = Math.abs(a[i * n + k]);
        if (v > max) {
          max = v;
          p = i;
        }
      }
      this.piv[k] = p;
      if (max < 1e-300) return false;
      if (p !== k) {
        for (let j = 0; j < n; j++) {
          const t = a[k * n + j];
          a[k * n + j] = a[p * n + j];
          a[p * n + j] = t;
        }
      }
      const akk = a[k * n + k];
      for (let i = k + 1; i < n; i++) {
        const f = (a[i * n + k] /= akk);
        if (f !== 0) for (let j = k + 1; j < n; j++) a[i * n + j] -= f * a[k * n + j];
      }
    }
    return true;
  }
  solve(b: Float64Array, x: Float64Array) {
    const n = this.n, a = this.a;
    x.set(b);
    for (let k = 0; k < n; k++) {
      const p = this.piv[k];
      if (p !== k) {
        const t = x[k];
        x[k] = x[p];
        x[p] = t;
      }
    }
    for (let i = 0; i < n; i++) {
      let s = x[i];
      for (let j = 0; j < i; j++) s -= a[i * n + j] * x[j];
      x[i] = s;
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = x[i];
      for (let j = i + 1; j < n; j++) s -= a[i * n + j] * x[j];
      x[i] = s / a[i * n + i];
    }
  }
}

// ---------------------------------------------------------------- circuits

export class Circuit {
  nodeNames: string[] = ['GND'];
  nodeIndex = new Map<string, number>([['GND', 0]]);
  elements: Element[] = [];
  node(name: string): number {
    let i = this.nodeIndex.get(name);
    if (i === undefined) {
      i = this.nodeNames.length;
      this.nodeNames.push(name);
      this.nodeIndex.set(name, i);
    }
    return i;
  }
  add<T extends Element>(e: T): T {
    this.elements.push(e);
    return e;
  }
}

export interface SimResult {
  dt: number; // record sample spacing
  n: number; // samples
  duration: number;
  nodes: Map<string, Float32Array>;
  /** average power per component owner over the settled window */
  power: Record<string, number>;
  /** average current per element owner (diodes/LEDs: forward current) */
  current: Record<string, number>;
  supplyCurrent: number;
  converged: boolean;
}

const GMIN = 1e-12;

function buildG(ckt: Circuit, s: Stamp, ctx: Ctx) {
  s.G.fill(0);
  const n = s.n;
  for (let i = 0; i < n; i++) s.G[i * n + i] += GMIN;
  for (const e of ckt.elements) e.stampG(s, ctx);
}

function newton(ckt: Circuit, nl: Element[], lu: LU, Gs: Float64Array, bBase: Float64Array, ctx: Ctx, sW: Stamp, x: Float64Array): boolean {
  const n = Gs.length ? Math.round(Math.sqrt(Gs.length)) : 0;
  const v = ctx.v;
  for (let it = 0; it < 80; it++) {
    sW.G.set(Gs);
    sW.b.set(bBase);
    for (const e of nl) e.stampNL(sW, ctx);
    if (!lu.factor(sW.G)) return false;
    lu.solve(sW.b, x);
    let maxdv = 0, conv = true;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(x[i] - v[i + 1]);
      if (d > maxdv) maxdv = d;
      if (d > 1e-6 + 1e-6 * Math.abs(x[i])) conv = false;
    }
    const damp = maxdv > 1.5 ? 1.5 / maxdv : 1;
    for (let i = 0; i < n; i++) v[i + 1] += damp * (x[i] - v[i + 1]);
    if (conv) return true;
  }
  return true; // accept best effort
  void ckt;
}

/** DC operating point (capacitors open). Iterates digital states to a fixed point. */
export function runDC(ckt: Circuit): Float64Array {
  const n = ckt.nodeNames.length - 1;
  const v = new Float64Array(n + 1), vPrev = new Float64Array(n + 1);
  const ctx: Ctx = { t: 0, dt: 1e-6, dc: true, v, vPrev, gDirty: true };
  for (const e of ckt.elements) e.reset();
  const Gs = new Float64Array(n * n), b = new Float64Array(n), x = new Float64Array(n);
  const s = new Stamp(n, Gs, b);
  const sW = new Stamp(n, new Float64Array(n * n), new Float64Array(n));
  const lu = new LU(n);
  const nl = ckt.elements.filter((e) => e.nonlinear);
  if (n === 0) return v;
  for (let outer = 0; outer < 40; outer++) {
    buildG(ckt, s, ctx);
    ctx.gDirty = false;
    b.fill(0);
    for (const e of ckt.elements) e.stampRHS(s, ctx);
    if (nl.length) newton(ckt, nl, lu, Gs, b, ctx, sW, x);
    else {
      lu.factor(Gs);
      lu.solve(b, x);
      for (let i = 0; i < n; i++) v[i + 1] = x[i];
    }
    for (const e of ckt.elements) e.accept(ctx);
    vPrev.set(v);
    if (!ctx.gDirty) break;
  }
  return v;
}

/** Transient simulation from power-on (all capacitors discharged). */
export function runTransient(ckt: Circuit, dt: number, tEnd: number, supply?: Element, maxRecord = 40000): SimResult {
  const n = ckt.nodeNames.length - 1;
  const v = new Float64Array(n + 1), vPrev = new Float64Array(n + 1);
  const ctx: Ctx = { t: 0, dt, dc: false, v, vPrev, gDirty: true };
  for (const e of ckt.elements) e.reset();
  const steps = Math.max(1, Math.ceil(tEnd / dt));
  const decim = Math.max(1, Math.ceil((steps + 1) / maxRecord));
  const recN = Math.floor(steps / decim) + 1;
  const rec = new Map<string, Float32Array>();
  const recArr: Float32Array[] = [];
  for (let i = 0; i <= n; i++) {
    const a = new Float32Array(recN);
    rec.set(ckt.nodeNames[i], a);
    recArr.push(a);
  }
  const power: Record<string, number> = {}, current: Record<string, number> = {};
  let supplyAcc = 0, avgCount = 0;
  const avgStart = Math.floor(steps * 0.6);
  if (n === 0) {
    return { dt: dt * decim, n: recN, duration: tEnd, nodes: rec, power, current, supplyCurrent: 0, converged: true };
  }
  const Gs = new Float64Array(n * n), b = new Float64Array(n), x = new Float64Array(n);
  const s = new Stamp(n, Gs, b);
  const sW = new Stamp(n, new Float64Array(n * n), new Float64Array(n));
  const lu = new LU(n);
  const nl = ckt.elements.filter((e) => e.nonlinear);
  let ok = true;
  // initial logic evaluation at t=0 (all nodes 0 V)
  for (const e of ckt.elements) e.accept(ctx);
  ctx.gDirty = true;
  let ri = 0;
  for (let k = 0; k <= steps; k++) {
    ctx.t = k * dt;
    if (ctx.gDirty) {
      buildG(ckt, s, ctx);
      ctx.gDirty = false;
      if (!nl.length) ok = lu.factor(Gs) && ok;
    }
    b.fill(0);
    for (const e of ckt.elements) e.stampRHS(s, ctx);
    if (nl.length) {
      newton(ckt, nl, lu, Gs, b, ctx, sW, x);
    } else {
      lu.solve(b, x);
      for (let i = 0; i < n; i++) v[i + 1] = x[i];
    }
    if (k >= avgStart) {
      avgCount++;
      for (const e of ckt.elements) {
        const p = e.power(ctx);
        if (p) power[e.owner] = (power[e.owner] ?? 0) + p;
        if (e instanceof Diode) current[e.owner] = (current[e.owner] ?? 0) + e.current(ctx);
        else if (e instanceof NPN) current[e.owner] = (current[e.owner] ?? 0) + e.ic(ctx);
      }
      if (supply) supplyAcc += supply.current(ctx);
    }
    for (const e of ckt.elements) e.accept(ctx);
    if (k % decim === 0 && ri < recN) {
      for (let i = 1; i <= n; i++) recArr[i][ri] = v[i];
      ri++;
    }
    vPrev.set(v);
  }
  for (const key in power) power[key] /= avgCount;
  for (const key in current) current[key] /= avgCount;
  return { dt: dt * decim, n: ri, duration: tEnd, nodes: rec, power, current, supplyCurrent: avgCount ? supplyAcc / avgCount : 0, converged: ok };
}
