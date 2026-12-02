/**
 * BenchScript interpreter running against a virtual MCU (ATmega328P-like,
 * 16 MHz). Time is virtual: each statement costs CPU time; delays, ADC
 * conversions and PWM are modelled. Implemented as a generator so the
 * debugger can single-step statements.
 */
import type { Level, Wave } from '../core/types';
import { parse, SyntaxErr, type Expr, type Stmt } from './lang';

export const STMT_COST = 0.5e-6; // seconds per statement (≈8 CPU cycles)
export const ADC_CONV = 104e-6; // 13 ADC clocks at 125 kHz
export const PINS = ['PB0', 'PB1', 'PB2', 'PB3', 'PB4', 'PB5', 'PD2', 'PD3', 'PD4', 'PD5', 'PD6', 'PD7', 'PC2', 'PC3'];

export interface RunTrace {
  pins: Record<string, Wave>;
  duration: number;
  prints: string[];
  error?: { line: number; msg: string };
  steps: number;
  vars: Record<string, number>;
  endTime: number;
  finished: boolean;
}

export interface Hardware {
  adc: (ch: number, t: number) => number; // volts
  digitalIn?: (pin: string, t: number) => number;
  vref: number;
}

class RunErr extends Error {
  constructor(msg: string, public line: number) {
    super(msg);
  }
}
class Brk {}
class Cont {}
class Ret {
  constructor(public v: number) {}
}

interface PinState {
  out: boolean;
  level: 0 | 1;
  edges: [number, Level][];
  pwm?: { f: number; d: number; t0: number };
}

export class Machine {
  t = 0;
  steps = 0;
  prints: string[] = [];
  globals = new Map<string, { v: number; c: boolean }>();
  frames: Map<string, { v: number; c: boolean }>[] = [];
  fns = new Map<string, Extract<Stmt, { k: 'fn' }>>();
  pins: Record<string, PinState> = {};
  line = 0;
  done = false;
  error?: { line: number; msg: string };
  private gen: Generator<number, void, unknown> | null = null;
  private prog: Stmt[] = [];

  constructor(src: string, public hw: Hardware, public duration: number, public maxSteps = 4_000_000) {
    for (const p of PINS) this.pins[p] = { out: false, level: 0, edges: [[0, 'z']] };
    const consts: Record<string, number> = { HIGH: 1, LOW: 0, OUTPUT: 1, INPUT: 0 };
    PINS.forEach((p, i) => (consts[p] = i));
    for (const [k, v] of Object.entries(consts)) this.globals.set(k, { v, c: true });
    try {
      this.prog = parse(src);
    } catch (e) {
      const se = e as SyntaxErr;
      this.error = { line: se.line ?? 0, msg: `Syntax error: ${se.message}` };
      this.done = true;
      return;
    }
    this.gen = this.runProg();
  }

  /** Execute one statement. Returns false when finished. */
  step(): boolean {
    if (this.done || !this.gen) return false;
    try {
      const r = this.gen.next();
      if (r.done) this.done = true;
      else this.line = r.value;
    } catch (e) {
      this.done = true;
      if (e instanceof RunErr) this.error = { line: e.line, msg: e.message };
      else if (e instanceof Ret || e instanceof Brk || e instanceof Cont) this.error = { line: this.line, msg: 'return/break/continue outside of a function or loop' };
      else this.error = { line: this.line, msg: String((e as Error).message ?? e) };
    }
    return !this.done;
  }

  run(): RunTrace {
    while (this.step()) {
      if (this.t >= this.duration) break;
      if (this.steps > this.maxSteps) {
        this.error = { line: this.line, msg: `instruction budget exceeded (${this.maxSteps} statements)` };
        break;
      }
    }
    return this.trace();
  }

  trace(): RunTrace {
    const pins: Record<string, Wave> = {};
    const end = Math.max(this.duration, this.t);
    for (const [name, st] of Object.entries(this.pins)) {
      const edges = st.edges.slice();
      pins[name] = { t: edges.map((e) => e[0]), v: edges.map((e) => e[1]) };
      if (st.pwm) pins[name] = expandPwm(pins[name], st.pwm, end);
    }
    const vars: Record<string, number> = {};
    for (const [k, v] of this.globals) if (!v.c) vars[k] = v.v;
    const top = this.frames[this.frames.length - 1];
    if (top) for (const [k, v] of top) vars[k] = v.v;
    return { pins, duration: this.duration, prints: this.prints, error: this.error, steps: this.steps, vars, endTime: this.t, finished: this.done };
  }

  // -------------------------------------------------------------- execution
  private *runProg(): Generator<number, void, unknown> {
    for (const s of this.prog) if (s.k === 'fn') this.fns.set(s.name, s);
    yield* this.block(this.prog.filter((s) => s.k !== 'fn'));
  }

  private *block(stmts: Stmt[]): Generator<number, void, unknown> {
    for (const s of stmts) yield* this.exec(s);
  }

  private tick(line: number) {
    this.steps++;
    this.t += STMT_COST;
    this.line = line;
  }

  private *exec(s: Stmt): Generator<number, void, unknown> {
    if (this.t >= this.duration) {
      this.done = true;
      return;
    }
    this.tick(s.line);
    yield s.line;
    switch (s.k) {
      case 'let': {
        const scope = this.frames[this.frames.length - 1] ?? this.globals;
        scope.set(s.name, { v: this.eval(s.e), c: s.cnst });
        break;
      }
      case 'assign': {
        const cell = this.lookup(s.name, s.line);
        if (cell.c) throw new RunErr(`cannot assign to constant '${s.name}'`, s.line);
        const v = this.eval(s.e);
        cell.v = s.op === '=' ? v : binop(s.op.slice(0, -1), cell.v, v, s.line);
        break;
      }
      case 'if':
        if (this.eval(s.c)) yield* this.block(s.a);
        else if (s.b) yield* this.block(s.b);
        break;
      case 'while':
        while (this.eval(s.c)) {
          if (this.t >= this.duration) return;
          try { yield* this.block(s.body); } catch (e) {
            if (e instanceof Brk) break;
            if (e instanceof Cont) continue;
            throw e;
          }
          this.tick(s.line);
        }
        break;
      case 'loop':
        for (;;) {
          if (this.t >= this.duration) return;
          try { yield* this.block(s.body); } catch (e) {
            if (e instanceof Brk) break;
            if (e instanceof Cont) continue;
            throw e;
          }
          this.tick(s.line);
        }
        break;
      case 'for': {
        const from = this.eval(s.from), to = this.eval(s.to);
        const scope = this.frames[this.frames.length - 1] ?? this.globals;
        for (let i = from; i < to; i++) {
          if (this.t >= this.duration) return;
          scope.set(s.name, { v: i, c: false });
          try { yield* this.block(s.body); } catch (e) {
            if (e instanceof Brk) break;
            if (e instanceof Cont) continue;
            throw e;
          }
          this.tick(s.line);
        }
        break;
      }
      case 'return':
        throw new Ret(s.e ? this.eval(s.e) : 0);
      case 'break':
        throw new Brk();
      case 'continue':
        throw new Cont();
      case 'expr':
        this.eval(s.e);
        break;
      case 'fn':
        throw new RunErr('functions must be declared at top level', s.line);
    }
  }

  private lookup(name: string, line: number) {
    const top = this.frames[this.frames.length - 1];
    const c = top?.get(name) ?? this.globals.get(name);
    if (!c) throw new RunErr(`unknown variable '${name}'`, line);
    return c;
  }

  private eval(e: Expr): number {
    switch (e.k) {
      case 'num': return e.v;
      case 'str': throw new RunErr('strings can only be used inside print()', e.line);
      case 'var': return this.lookup(e.name, e.line).v;
      case 'un': {
        const v = this.eval(e.e);
        return e.op === '-' ? -v : e.op === '!' ? (v ? 0 : 1) : ~v;
      }
      case 'bin': {
        if (e.op === '&&') return this.eval(e.a) && this.eval(e.b) ? 1 : 0;
        if (e.op === '||') return this.eval(e.a) || this.eval(e.b) ? 1 : 0;
        return binop(e.op, this.eval(e.a), this.eval(e.b), e.line);
      }
      case 'call': return this.call(e);
    }
  }

  private pinArg(v: number, line: number) {
    const name = PINS[v];
    if (name === undefined) throw new RunErr(`invalid pin ${v}`, line);
    return name;
  }

  private setLevel(pin: string, level: 0 | 1) {
    const st = this.pins[pin];
    if (st.pwm) {
      const w = expandPwm({ t: st.edges.map((x) => x[0]), v: st.edges.map((x) => x[1]) }, st.pwm, this.t);
      st.edges = w.t.map((t, i) => [t, w.v[i]]);
      st.pwm = undefined;
    }
    st.level = level;
    const last = st.edges[st.edges.length - 1];
    if (last[1] !== level) st.edges.push([this.t, level]);
  }

  private call(e: Extract<Expr, { k: 'call' }>): number {
    const a = (i: number) => {
      const x = e.args[i];
      if (!x) throw new RunErr(`${e.name}() expects more arguments`, e.line);
      return this.eval(x);
    };
    switch (e.name) {
      case 'pin_mode': {
        const pin = this.pinArg(a(0), e.line);
        this.pins[pin].out = !!a(1);
        if (this.pins[pin].out) this.setLevel(pin, this.pins[pin].level);
        return 0;
      }
      case 'write': {
        const pin = this.pinArg(a(0), e.line);
        if (!this.pins[pin].out) throw new RunErr(`${pin} is not configured as OUTPUT (call pin_mode first)`, e.line);
        this.setLevel(pin, a(1) ? 1 : 0);
        return 0;
      }
      case 'toggle': {
        const pin = this.pinArg(a(0), e.line);
        if (!this.pins[pin].out) throw new RunErr(`${pin} is not configured as OUTPUT`, e.line);
        this.setLevel(pin, this.pins[pin].level ? 0 : 1);
        return 0;
      }
      case 'read': {
        const pin = this.pinArg(a(0), e.line);
        if (this.pins[pin].out) return this.pins[pin].level;
        return this.hw.digitalIn ? (this.hw.digitalIn(pin, this.t) > 2.5 ? 1 : 0) : 0;
      }
      case 'adc_read': {
        const ch = a(0);
        if (ch < 0 || ch > 7 || ch !== Math.floor(ch)) throw new RunErr('adc_read channel must be 0..7', e.line);
        const v = this.hw.adc(ch, this.t + ADC_CONV / 2);
        this.t += ADC_CONV;
        return Math.max(0, Math.min(1023, Math.floor((v * 1024) / this.hw.vref)));
      }
      case 'pwm': {
        const pin = this.pinArg(a(0), e.line);
        if (pin !== 'PB1' && pin !== 'PB2' && pin !== 'PD5' && pin !== 'PD6') throw new RunErr(`hardware PWM is only available on PB1, PB2, PD5, PD6 (not ${pin})`, e.line);
        const f = a(1), d = a(2);
        if (f <= 0 || f > 100000) throw new RunErr('pwm frequency must be 0 < f ≤ 100 kHz', e.line);
        if (d < 0 || d > 100) throw new RunErr('pwm duty must be 0..100 %', e.line);
        if (!this.pins[pin].out) throw new RunErr(`${pin} is not configured as OUTPUT`, e.line);
        // Timer resolution: 16 MHz / prescaler 8 → 0.5 µs ticks
        const top = Math.round(1 / f / 0.5e-6);
        const fq = 1 / (top * 0.5e-6);
        const dq = Math.round((d / 100) * top) / top;
        this.setLevel(pin, this.pins[pin].level);
        this.pins[pin].pwm = { f: fq, d: dq, t0: this.t };
        return 0;
      }
      case 'delay_us': {
        const v = a(0);
        if (v < 0) throw new RunErr('negative delay', e.line);
        this.t += v * 1e-6;
        return 0;
      }
      case 'delay_ms': {
        const v = a(0);
        if (v < 0) throw new RunErr('negative delay', e.line);
        this.t += v * 1e-3;
        return 0;
      }
      case 'micros': return Math.floor(this.t * 1e6);
      case 'millis': return Math.floor(this.t * 1e3);
      case 'print': {
        const parts = e.args.map((x) => (x.k === 'str' ? x.v : String(this.eval(x))));
        if (this.prints.length < 200) this.prints.push(`[${(this.t * 1e3).toFixed(3)} ms] ${parts.join(' ')}`);
        return 0;
      }
      case 'bit': return (a(0) >> a(1)) & 1;
      case 'abs': return Math.abs(a(0));
      case 'min': return Math.min(a(0), a(1));
      case 'max': return Math.max(a(0), a(1));
      case 'floor': return Math.floor(a(0));
      case 'round': return Math.round(a(0));
    }
    const fn = this.fns.get(e.name);
    if (!fn) throw new RunErr(`unknown function '${e.name}'`, e.line);
    if (fn.params.length !== e.args.length) throw new RunErr(`${e.name}() expects ${fn.params.length} argument(s)`, e.line);
    if (this.frames.length > 64) throw new RunErr('call stack overflow', e.line);
    const frame = new Map<string, { v: number; c: boolean }>();
    fn.params.forEach((p, i) => frame.set(p, { v: this.eval(e.args[i]), c: false }));
    this.frames.push(frame);
    try {
      // functions run to completion (not single-stepped) for simplicity
      const g = this.block(fn.body);
      for (let r = g.next(); !r.done; r = g.next()) {
        if (this.steps > this.maxSteps) throw new RunErr('instruction budget exceeded', e.line);
      }
      return 0;
    } catch (x) {
      if (x instanceof Ret) return x.v;
      throw x;
    } finally {
      this.frames.pop();
    }
  }
}

function binop(op: string, a: number, b: number, line: number): number {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/':
      if (b === 0) throw new RunErr('division by zero', line);
      return Number.isInteger(a) && Number.isInteger(b) ? Math.trunc(a / b) : a / b;
    case '%':
      if (b === 0) throw new RunErr('modulo by zero', line);
      return a % b;
    case '&': return a & b;
    case '|': return a | b;
    case '^': return a ^ b;
    case '<<': return a << b;
    case '>>': return a >> b;
    case '==': return a === b ? 1 : 0;
    case '!=': return a !== b ? 1 : 0;
    case '<': return a < b ? 1 : 0;
    case '<=': return a <= b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '>=': return a >= b ? 1 : 0;
  }
  throw new RunErr(`unknown operator ${op}`, line);
}

function expandPwm(w: Wave, pwm: { f: number; d: number; t0: number }, tEnd: number): Wave {
  const t = w.t.filter((x) => x < pwm.t0), v = w.v.slice(0, t.length);
  const p = 1 / pwm.f;
  for (let k = 0; pwm.t0 + k * p < tEnd && k < 200000; k++) {
    const ts = pwm.t0 + k * p;
    if (pwm.d > 0) { t.push(ts); v.push(1); }
    if (pwm.d < 1) { t.push(ts + p * pwm.d); v.push(0); }
  }
  return { t, v };
}

/** Sample a wave into a 0/1 buffer. */
export function sampleWave(w: Wave, t0: number, dt: number, n: number): Uint8Array {
  const out = new Uint8Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt;
    while (j + 1 < w.t.length && w.t[j + 1] <= t) j++;
    const l = w.t.length && w.t[0] <= t ? w.v[j] : 0;
    out[i] = l === 1 ? 1 : 0;
  }
  return out;
}

export function edgesOf(w: Wave): { rise: number[]; fall: number[] } {
  const rise: number[] = [], fall: number[] = [];
  for (let i = 1; i < w.t.length; i++) {
    const a = w.v[i - 1] === 1 ? 1 : 0, b = w.v[i] === 1 ? 1 : 0;
    if (!a && b) rise.push(w.t[i]);
    if (a && !b) fall.push(w.t[i]);
  }
  return { rise, fall };
}
