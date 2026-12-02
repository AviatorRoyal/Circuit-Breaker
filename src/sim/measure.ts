/**
 * Instrument measurement layer: everything an instrument displays is computed
 * here from the compiled circuit — never generated decoratively.
 */
import type { Board, Wave } from '../core/types';
import { compileBoard, padNode } from './compile';
import { Resistor, runDC, runTransient, VSource, type SimResult } from './engine';

export type DmmMode = 'vdc' | 'vac' | 'ohm' | 'cont' | 'diode';

export interface RunKey {
  board: Board;
  power: boolean;
  firmware?: Record<string, Wave>;
  fwVersion: number;
}

const simCache = new Map<string, SimResult>();
const dcCache = new Map<string, number>();

function key(k: RunKey) {
  return `${k.board.id}|${k.power ? 1 : 0}|${k.fwVersion}`;
}

export function clearSimCache() {
  simCache.clear();
  dcCache.clear();
}

/** Transient record from power-on, cached per circuit state. */
export function getSim(k: RunKey): SimResult {
  const kk = key(k);
  let r = simCache.get(kk);
  if (!r) {
    const { ckt, supply } = compileBoard(k.board, { power: k.power, firmware: k.firmware });
    r = runTransient(ckt, k.board.sim.dt, k.board.sim.duration, supply);
    simCache.set(kk, r);
  }
  return r;
}

export function trace(sim: SimResult, node: string): Float32Array {
  return sim.nodes.get(node) ?? new Float32Array(sim.n);
}

/** Mean of a node over the settled (last 40%) part of the record. */
export function settledMean(sim: SimResult, node: string, ref = 'GND'): number {
  const a = trace(sim, node), b = trace(sim, ref);
  const start = Math.floor(sim.n * 0.6);
  let s = 0;
  for (let i = start; i < sim.n; i++) s += a[i] - b[i];
  return s / Math.max(1, sim.n - start);
}

export function settledRms(sim: SimResult, node: string, ref = 'GND'): number {
  const a = trace(sim, node), b = trace(sim, ref);
  const start = Math.floor(sim.n * 0.6);
  const mean = settledMean(sim, node, ref);
  let s = 0;
  for (let i = start; i < sim.n; i++) {
    const d = a[i] - b[i] - mean;
    s += d * d;
  }
  return Math.sqrt(s / Math.max(1, sim.n - start));
}

export function settledMinMax(sim: SimResult, node: string): [number, number] {
  const a = trace(sim, node);
  const start = Math.floor(sim.n * 0.6);
  let lo = Infinity, hi = -Infinity;
  for (let i = start; i < sim.n; i++) {
    if (a[i] < lo) lo = a[i];
    if (a[i] > hi) hi = a[i];
  }
  return [lo, hi];
}

/** Frequency from mid-level crossings over the settled record. */
export function settledFreq(sim: SimResult, node: string): number {
  const a = trace(sim, node);
  const [lo, hi] = settledMinMax(sim, node);
  if (hi - lo < 0.05) return 0;
  const mid = (lo + hi) / 2;
  const start = Math.floor(sim.n * 0.3);
  const cross: number[] = [];
  for (let i = start + 1; i < sim.n; i++) {
    if (a[i - 1] < mid && a[i] >= mid) cross.push(i - 1 + (mid - a[i - 1]) / (a[i] - a[i - 1]));
  }
  if (cross.length < 2) return 0;
  return (cross.length - 1) / ((cross[cross.length - 1] - cross[0]) * sim.dt);
}

/** Ohmmeter / diode-test: DC solve with the meter's own source between probes. */
export function meterSourceSolve(board: Board, power: boolean, red: string, black: string, voc: number, rint: number, firmware?: Record<string, Wave>) {
  const { ckt } = compileBoard(board, { power, firmware }, (c) => {
    c.add(new VSource('DMM', c.node(red), c.node(black), () => voc, rint));
  });
  const v = runDC(ckt);
  const vr = v[ckt.nodeIndex.get(red) ?? 0], vb = v[ckt.nodeIndex.get(black) ?? 0];
  return vr - vb;
}

export interface DmmReading {
  display: string;
  unit: string;
  range: string;
  value: number | null; // SI value as displayed (null = OL)
  beep: boolean;
}

const COUNTS = 6000;
const GAIN_ERR = 1.0008; // fixed calibration error of the bench meter (0.08 %)

function quantize(v: number, ranges: { max: number; label: string; div: number; unit: string; dec: number }[], forced?: number): DmmReading {
  const a = Math.abs(v);
  let r = ranges[ranges.length - 1];
  if (forced !== undefined && ranges[forced]) r = ranges[forced];
  else for (const rr of ranges) if (a < rr.max) { r = rr; break; }
  const scaled = v / r.div;
  const counts = Math.round((scaled * Math.pow(10, r.dec)));
  if (Math.abs(counts) >= COUNTS) return { display: 'O.L', unit: r.unit, range: r.label, value: null, beep: false };
  const disp = (counts / Math.pow(10, r.dec)).toFixed(r.dec);
  return { display: disp, unit: r.unit, range: r.label, value: (counts / Math.pow(10, r.dec)) * r.div, beep: false };
}

const V_RANGES = [
  { max: 0.6, label: '600mV', div: 1e-3, unit: 'mV', dec: 1 },
  { max: 6, label: '6V', div: 1, unit: 'V', dec: 3 },
  { max: 60, label: '60V', div: 1, unit: 'V', dec: 2 },
  { max: 600, label: '600V', div: 1, unit: 'V', dec: 1 },
];
const R_RANGES = [
  { max: 600, label: '600Ω', div: 1, unit: 'Ω', dec: 1 },
  { max: 6e3, label: '6kΩ', div: 1e3, unit: 'kΩ', dec: 3 },
  { max: 6e4, label: '60kΩ', div: 1e3, unit: 'kΩ', dec: 2 },
  { max: 6e5, label: '600kΩ', div: 1e3, unit: 'kΩ', dec: 1 },
  { max: 6e6, label: '6MΩ', div: 1e6, unit: 'MΩ', dec: 3 },
  { max: 6e7, label: '60MΩ', div: 1e6, unit: 'MΩ', dec: 2 },
];

export const DMM_RANGES: Record<DmmMode, string[]> = {
  vdc: V_RANGES.map((r) => r.label),
  vac: V_RANGES.map((r) => r.label),
  ohm: R_RANGES.map((r) => r.label),
  cont: ['600Ω'],
  diode: ['3V'],
};

const OHM_VOC = 0.45; // low-power ohms: below silicon junction turn-on
const OHM_RINT = 10e3;

export function dmmMeasure(k: RunKey, red: string, black: string, mode: DmmMode, range: number | 'auto'): DmmReading {
  const forced = range === 'auto' ? undefined : range;
  if (mode === 'vdc' || mode === 'vac') {
    const sim = getSim(k);
    const v = mode === 'vdc' ? settledMean(sim, red, black) : settledRms(sim, red, black);
    return quantize(v * GAIN_ERR, V_RANGES, forced);
  }
  const dk = `${key(k)}|${mode}|${red}|${black}`;
  if (mode === 'diode') {
    let v = dcCache.get(dk);
    if (v === undefined) {
      v = meterSourceSolve(k.board, k.power, red, black, 3.0, 1200, k.firmware);
      dcCache.set(dk, v);
    }
    if (v > 2.9 || v < -2.9) return { display: 'O.L', unit: 'V', range: '3V', value: null, beep: false };
    const r = quantize(v * GAIN_ERR, [{ max: 3, label: '3V', div: 1, unit: 'V', dec: 3 }]);
    return { ...r, beep: v < 0.05 };
  }
  let vm = dcCache.get(dk);
  if (vm === undefined) {
    vm = meterSourceSolve(k.board, k.power, red, black, OHM_VOC, OHM_RINT, k.firmware);
    dcCache.set(dk, vm);
  }
  const denom = OHM_VOC - vm;
  const R = denom <= 1e-9 ? Infinity : (OHM_RINT * vm) / denom;
  if (mode === 'cont') {
    if (!(R < 600) || R < 0) return { display: 'O.L', unit: 'Ω', range: '600Ω', value: null, beep: false };
    const q = quantize(R * GAIN_ERR, R_RANGES, 0);
    return { ...q, beep: R < 30 };
  }
  if (!isFinite(R) || R > 6e7) return { display: 'O.L', unit: 'MΩ', range: '60MΩ', value: null, beep: false };
  return quantize(R * GAIN_ERR, R_RANGES, forced);
}

/** Probe point -> node, used by every instrument. */
export function probeNode(board: Board, ref: string, pad: string): string {
  return padNode(board, ref, pad);
}

// ------------------------------------------------------------------ thermal

export const T_AMBIENT = 23.5;

export function componentTemps(board: Board, sim: SimResult | null, secondsOn: number): Record<string, { t: number; p: number; tau: number }> {
  const out: Record<string, { t: number; p: number; tau: number }> = {};
  for (const c of board.components) {
    // the bench supply's internal resistance is off-board: it does not heat the PCB
    const p = sim && c.sim.t !== 'PSU' ? Math.max(0, sim.power[c.ref] ?? 0) : 0;
    const rth = c.rth ?? 300;
    const area = c.w * c.h;
    const tau = 6 + Math.min(40, area * 0.35);
    const rise = p * rth * (1 - Math.exp(-secondsOn / tau));
    out[c.ref] = { t: T_AMBIENT + rise, p, tau };
  }
  // bridges dissipate at the bridge location
  for (const f of board.faults) {
    if (f.kind === 'bridge' && sim) {
      const p = Math.max(0, sim.power[f.ref] ?? 0);
      void p;
    }
  }
  return out;
}

// ---------------------------------------------------------- misc utilities

export function resistorDC(board: Board, power: boolean, a: string, b: string): number {
  const vm = meterSourceSolve(board, power, a, b, OHM_VOC, OHM_RINT);
  return (OHM_RINT * vm) / (OHM_VOC - vm);
}

export { Resistor };
