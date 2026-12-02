/**
 * Board -> Circuit compiler. Faults are applied here so that every instrument
 * (DMM, scope, logic analyser, thermal) observes the same physical defect.
 */
import type { Board, Component, Level, Wave } from '../core/types';
import {
  Capacitor, Circuit, Diode, Element, LogicBlock, NPN, OpAmp, Regulator, Resistor, VSource, waveAt,
} from './engine';

export interface RunState {
  power: boolean;
  /** firmware override: MCU pad -> waveform */
  firmware?: Record<string, Wave>;
}

export interface Compiled {
  ckt: Circuit;
  supply?: Element;
}

const OPEN_JOINT_R = 2e8;
const BRIDGE_R = 0.03;

/** The simulator node a component pad connects to (honouring faults). */
export function padNode(board: Board, ref: string, num: string): string {
  const comp = board.components.find((c) => c.ref === ref);
  if (!comp) return 'GND';
  const pad = comp.pads.find((p) => p.num === num);
  if (!pad) return 'GND';
  for (const f of board.faults) {
    if (f.kind === 'open_joint' && f.ref === ref && f.pads?.includes(num)) return `${ref}.${num}`;
  }
  return pad.net;
}

export function netOfNode(node: string): string {
  return node;
}

function padsByName(comp: Component, board: Board) {
  const reversed = board.faults.some((f) => f.kind === 'reversed' && f.ref === comp.ref);
  const map = new Map<string, string>();
  for (const p of comp.pads) {
    map.set(p.name, padNode(board, comp.ref, p.num));
    map.set(p.num, padNode(board, comp.ref, p.num));
  }
  if (reversed) {
    // two-terminal polarised part fitted backwards: swap its terminals
    const [a, b] = comp.pads;
    const na = padNode(board, comp.ref, a.num), nb = padNode(board, comp.ref, b.num);
    map.set(a.name, nb);
    map.set(a.num, nb);
    map.set(b.name, na);
    map.set(b.num, na);
  }
  return map;
}

const GATE: Record<string, (a: number[]) => number> = {
  and: (a) => (a.every((x) => x) ? 1 : 0),
  or: (a) => (a.some((x) => x) ? 1 : 0),
  nand: (a) => (a.every((x) => x) ? 0 : 1),
  nor: (a) => (a.some((x) => x) ? 0 : 1),
  xor: (a) => a.reduce((s, x) => s ^ x, 0),
  not: (a) => (a[0] ? 0 : 1),
};

export function compileBoard(board: Board, st: RunState, extra?: (ckt: Circuit) => void): Compiled {
  const ckt = new Circuit();
  let supply: Element | undefined;
  const N = (name: string | undefined) => ckt.node(name ?? 'GND');

  // open solder joints: pad node isolated from its net by a very high resistance
  for (const f of board.faults) {
    if (f.kind !== 'open_joint') continue;
    const comp = board.components.find((c) => c.ref === f.ref);
    for (const num of f.pads ?? []) {
      const pad = comp?.pads.find((p) => p.num === num);
      if (pad) ckt.add(new Resistor(f.ref, N(`${f.ref}.${num}`), N(pad.net), OPEN_JOINT_R));
    }
  }
  // solder bridges between pads/balls
  for (const f of board.faults) {
    if (f.kind !== 'bridge' || !f.pads || f.pads.length < 2) continue;
    const a = padNode(board, f.ref, f.pads[0]);
    const b = padNode(board, f.ref2 ?? f.ref, f.pads[1]);
    if (a !== b) ckt.add(new Resistor(`${f.ref}`, N(a), N(b), BRIDGE_R));
  }

  for (const comp of board.components) {
    const P = padsByName(comp, board);
    const p = (name: string) => N(P.get(name));
    const m = comp.sim;
    const ref = comp.ref;
    switch (m.t) {
      case 'R':
        ckt.add(new Resistor(ref, p('1'), p('2'), m.r));
        break;
      case 'C':
        ckt.add(new Capacitor(ref, p(comp.pads[0].num), p(comp.pads[1].num), m.c));
        ckt.add(new Resistor(ref, p(comp.pads[0].num), p(comp.pads[1].num), comp.kind === 'electrolytic' ? 2e6 : 1e10));
        break;
      case 'D':
        ckt.add(new Diode(ref, p('A'), p('K'), m.is, m.n));
        break;
      case 'NPN':
        ckt.add(new NPN(ref, p('C'), p('B'), p('E'), m.is, m.bf, m.br));
        break;
      case 'BAT':
        supply = ckt.add(new VSource(ref, p('+'), p('-'), () => m.v, m.rint));
        break;
      case 'PSU': {
        const v = st.power ? m.v : 0;
        supply = ckt.add(new VSource(ref, p('+'), p('-'), () => v, st.power ? m.rint : 1e9));
        break;
      }
      case 'SW':
        if (st.power) ckt.add(new Resistor(ref, p('1'), p('2'), 0.03));
        break;
      case 'REG':
        ckt.add(new Regulator(ref, p('IN'), p('OUT'), p('GND'), m.vout, m.drop, m.ilim, m.iq));
        break;
      case 'GATES': {
        const ins: number[] = [], outs: number[] = [];
        const spec = m.gates.map((g) => {
          const idx = g.ins.map((nm) => {
            ins.push(p(nm));
            return ins.length - 1;
          });
          outs.push(p(g.out));
          return { fn: GATE[g.fn], idx };
        });
        ckt.add(new LogicBlock(ref, p('VCC'), p('GND'), ins, outs, (bits) => spec.map((s) => s.fn(s.idx.map((i) => bits[i])) as Level), { schmitt: m.schmitt }));
        break;
      }
      case 'DFF': {
        const ins: number[] = [], outs: number[] = [];
        for (const u of m.units) {
          ins.push(p(u.d), p(u.clk), p(u.clr), p(u.pre));
          outs.push(p(u.q), p(u.qn));
        }
        ckt.add(new LogicBlock(ref, p('VCC'), p('GND'), ins, outs, (bits, _t, self) => {
          const out: Level[] = [];
          m.units.forEach((_u, k) => {
            const d = bits[k * 4], clk = bits[k * 4 + 1], clr = bits[k * 4 + 2], pre = bits[k * 4 + 3];
            let q = self.mem[`q${k}`] ?? 0;
            const prev = self.mem[`c${k}`] ?? 0;
            if (!clr) q = 0;
            else if (!pre) q = 1;
            else if (clk && !prev) q = d;
            self.mem[`q${k}`] = q;
            self.mem[`c${k}`] = clk;
            out.push(q as Level, (q ? 0 : 1) as Level);
          });
          return out;
        }));
        break;
      }
      case 'CNT161': {
        // SN74HC161: 4-bit binary counter, asynchronous clear (CLR active low)
        const ins = ['CLR', 'CLK', 'ENP', 'ENT', 'LOAD', 'A', 'B', 'C', 'D'].map((nm) => p(nm));
        const outs = ['QA', 'QB', 'QC', 'QD', 'RCO'].map((nm) => p(nm));
        ckt.add(new LogicBlock(ref, p('VCC'), p('GND'), ins, outs, (b, _t, self) => {
          const [clr, clk, enp, ent, load, A, B, C, D] = b;
          let cnt = self.mem.cnt ?? 0;
          const prev = self.mem.clk ?? 0;
          if (!clr) cnt = 0;
          else if (clk && !prev) {
            if (!load) cnt = A | (B << 1) | (C << 2) | (D << 3);
            else if (enp && ent) cnt = (cnt + 1) & 15;
          }
          self.mem.cnt = cnt;
          self.mem.clk = clk;
          return [cnt & 1, (cnt >> 1) & 1, (cnt >> 2) & 1, (cnt >> 3) & 1, cnt === 15 && ent ? 1 : 0] as Level[];
        }));
        break;
      }
      case 'MCU': {
        const waves: Record<string, Wave> = { ...m.waves, ...(st.firmware ?? {}) };
        const pins = Object.keys(waves);
        const outs = pins.map((nm) => p(nm));
        const od = new Set(m.openDrain ?? []);
        ckt.add(new Resistor(ref, p(m.vdd), p(m.gnd), m.rq));
        ckt.add(new LogicBlock(ref, p(m.vdd), p(m.gnd), [], outs, (_b, t) => pins.map((pin) => {
          const l = waveAt(waves[pin], t);
          if (od.has(pin)) return l === 0 ? 0 : 'z';
          return l;
        }), { rout: 30, minVcc: 1.8 }));
        break;
      }
      case 'OPAMP':
        for (const u of m.units) ckt.add(new OpAmp(ref, p(u.p), p(u.n), p(u.out), p('VCC'), p('GND')));
        break;
      case 'LOAD':
        for (const l of m.loads) ckt.add(new Resistor(ref, p(l.a), p(l.b), l.r));
        break;
      case 'POT': {
        const r1 = Math.max(1, m.r * m.pos), r2 = Math.max(1, m.r * (1 - m.pos));
        ckt.add(new Resistor(ref, p('1'), p('W'), r1));
        ckt.add(new Resistor(ref, p('W'), p('3'), r2));
        break;
      }
      case 'SIG': {
        const fn = m.fn;
        ckt.add(new VSource(ref, p('SIG'), p('GND'), st.power ? fn : () => 0, m.rint));
        break;
      }
      case 'NONE':
        break;
    }
  }
  extra?.(ckt);
  return { ckt, supply };
}
