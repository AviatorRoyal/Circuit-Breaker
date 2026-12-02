/** SI formatting helpers and E-series values. */

const PREFIX: [number, string][] = [
  [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'],
];

export function si(v: number, unit = '', digits = 3): string {
  if (!isFinite(v)) return '—';
  if (v === 0) return `0 ${unit}`;
  const a = Math.abs(v);
  for (const [m, p] of PREFIX) {
    if (a >= m * 0.9995) {
      const x = v / m;
      return `${trim(x.toPrecision(digits))} ${p}${unit}`;
    }
  }
  return `${trim((v / 1e-12).toPrecision(digits))} p${unit}`;
}

function trim(s: string): string {
  if (s.includes('e')) return s;
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

export const E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
export const E6 = [1.0, 1.5, 2.2, 3.3, 4.7, 6.8];

export function ohms(r: number): string {
  return si(r, 'Ω');
}

/** 3-digit EIA SMD resistor code, e.g. 4700 -> "472", 4.7 -> "4R7". */
export function smdCode(r: number): string {
  if (r < 10) return r.toFixed(1).replace('.', 'R');
  const exp = Math.floor(Math.log10(r)) - 1;
  const mant = Math.round(r / Math.pow(10, exp));
  return `${mant}${exp}`;
}

export const BAND_COLORS = ['#111', '#7b4a1e', '#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2e5fd8', '#8e44ad', '#8a8a8a', '#f4f4f4'];
export const BAND_NAMES = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white'];
export const GOLD = '#c9a227';

/** 4-band colour code (2 significant digits + multiplier + 5% gold). */
export function colorBands(r: number): { colors: string[]; names: string[] } {
  const exp = Math.floor(Math.log10(r)) - 1;
  const mant = Math.round(r / Math.pow(10, exp));
  const d1 = Math.floor(mant / 10), d2 = mant % 10;
  const mult = exp;
  const multColor = mult >= 0 ? BAND_COLORS[mult] : mult === -1 ? GOLD : '#c0c0c0';
  const multName = mult >= 0 ? BAND_NAMES[mult] : mult === -1 ? 'gold' : 'silver';
  return {
    colors: [BAND_COLORS[d1], BAND_COLORS[d2], multColor, GOLD],
    names: [BAND_NAMES[d1], BAND_NAMES[d2], multName, 'gold'],
  };
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 1-2-5 sequence helpers for instrument knobs. */
export function seq125(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = -9; e <= 3; e++) {
    for (const m of [1, 2, 5]) {
      const v = m * Math.pow(10, e);
      if (v >= min * 0.999 && v <= max * 1.001) out.push(Number(v.toPrecision(3)));
    }
  }
  return out;
}
