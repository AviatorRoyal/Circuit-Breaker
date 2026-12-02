/** Footprint geometry generators (all dimensions in millimetres). */
import type { FootprintKind, Pad } from '../core/types';

export interface FP {
  w: number;
  h: number;
  pads: Omit<Pad, 'net' | 'name'>[];
}

const rp = (num: string, dx: number, dy: number, d: number, tht = true, shape: 'round' | 'rect' = 'round'): Omit<Pad, 'net' | 'name'> => ({ num, dx, dy, w: d, h: d, shape, tht });
const sp = (num: string, dx: number, dy: number, w: number, h: number): Omit<Pad, 'net' | 'name'> => ({ num, dx, dy, w, h, shape: 'rect', tht: false });

export function footprint(kind: FootprintKind, pins = 0, opt: { pitch?: number; rows?: number; cols?: number } = {}): FP {
  switch (kind) {
    case 'axial':
      return { w: 6.3, h: 2.4, pads: [rp('1', -5.08, 0, 1.7, true, 'rect'), rp('2', 5.08, 0, 1.7)] };
    case 'axial_diode':
      return { w: 5.2, h: 2.7, pads: [rp('1', -5.08, 0, 1.9, true, 'rect'), rp('2', 5.08, 0, 1.9)] };
    case 'glass_diode':
      return { w: 3.8, h: 1.8, pads: [rp('1', -3.81, 0, 1.5, true, 'rect'), rp('2', 3.81, 0, 1.5)] };
    case 'radial':
      return { w: 6.3, h: 6.3, pads: [rp('1', -1.25, 0, 1.6, true, 'rect'), rp('2', 1.25, 0, 1.6)] };
    case 'led5':
      return { w: 5.8, h: 5.8, pads: [rp('1', -1.27, 0, 1.7, true, 'rect'), rp('2', 1.27, 0, 1.7)] };
    case 'to92':
      return { w: 4.8, h: 3.8, pads: [rp('1', -1.27, 0.4, 1.3, true, 'rect'), rp('2', 0, 0.4, 1.3), rp('3', 1.27, 0.4, 1.3)] };
    case 'sot23':
      return { w: 2.9, h: 1.3, pads: [sp('1', -0.95, 1.1, 0.6, 0.9), sp('2', 0.95, 1.1, 0.6, 0.9), sp('3', 0, -1.1, 0.6, 0.9)] };
    case 'sot223':
      return { w: 6.5, h: 3.5, pads: [sp('1', -2.3, 3.0, 0.95, 1.6), sp('2', 0, 3.0, 0.95, 1.6), sp('3', 2.3, 3.0, 0.95, 1.6), sp('4', 0, -3.0, 3.3, 1.6)] };
    case 'r0805':
    case 'c0805':
    case 'led0805':
      return { w: 2.0, h: 1.25, pads: [sp('1', -0.95, 0, 0.9, 1.3), sp('2', 0.95, 0, 0.9, 1.3)] };
    case 'soic':
    case 'tssop': {
      const pitch = kind === 'soic' ? 1.27 : (opt.pitch ?? 0.5);
      const half = pins / 2;
      const len = (half - 1) * pitch;
      const rowY = kind === 'soic' ? 2.7 : 2.2;
      const pads: FP['pads'] = [];
      for (let i = 0; i < half; i++) pads.push(sp(String(i + 1), -len / 2 + i * pitch, rowY, pitch * 0.48, 1.5));
      for (let i = 0; i < half; i++) pads.push(sp(String(half + i + 1), len / 2 - i * pitch, -rowY, pitch * 0.48, 1.5));
      return { w: len + pitch * 1.4, h: kind === 'soic' ? 3.9 : 3.0, pads };
    }
    case 'tqfp': {
      const per = pins / 4, pitch = 0.8, len = (per - 1) * pitch, off = len / 2 + 1.6;
      const pads: FP['pads'] = [];
      // pin 1 top-left on left side going down (counter-clockwise numbering)
      for (let i = 0; i < per; i++) pads.push(sp(String(i + 1), -off, -len / 2 + i * pitch, 1.4, 0.42));
      for (let i = 0; i < per; i++) pads.push(sp(String(per + i + 1), -len / 2 + i * pitch, off, 0.42, 1.4));
      for (let i = 0; i < per; i++) pads.push(sp(String(2 * per + i + 1), off, len / 2 - i * pitch, 1.4, 0.42));
      for (let i = 0; i < per; i++) pads.push(sp(String(3 * per + i + 1), len / 2 - i * pitch, -off, 0.42, 1.4));
      return { w: len + 1.6, h: len + 1.6, pads };
    }
    case 'bga': {
      const rows = opt.rows ?? 6, cols = opt.cols ?? 6, pitch = opt.pitch ?? 0.8;
      const pads: FP['pads'] = [];
      const letters = 'ABCDEFGHJKLMNPRT';
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++)
          pads.push({ num: `${letters[r]}${c + 1}`, dx: (c - (cols - 1) / 2) * pitch, dy: (r - (rows - 1) / 2) * pitch, w: pitch * 0.5, h: pitch * 0.5, shape: 'round', tht: false, hidden: true });
      return { w: cols * pitch + 0.8, h: rows * pitch + 0.8, pads };
    }
    case 'tp':
      return { w: 2.2, h: 2.2, pads: [rp('1', 0, 0, 1.8)] };
    case 'header': {
      const pads: FP['pads'] = [];
      for (let i = 0; i < pins; i++) pads.push(rp(String(i + 1), (i - (pins - 1) / 2) * 2.54, 0, 1.7, true, i === 0 ? 'rect' : 'round'));
      return { w: pins * 2.54, h: 2.54, pads };
    }
    case 'slide':
      return { w: 8.6, h: 3.6, pads: [rp('1', -2, 0, 1.5, true, 'rect'), rp('2', 0, 0, 1.5), rp('3', 2, 0, 1.5)] };
    case 'battery':
      return { w: 26, h: 17, pads: [rp('1', -6.35, 0, 2.6, true, 'rect'), rp('2', 6.35, 0, 2.6)] };
    case 'buzzer':
      return { w: 12, h: 12, pads: [rp('1', -3.25, 0, 1.8, true, 'rect'), rp('2', 3.25, 0, 1.8)] };
    case 'trimmer':
      return { w: 6.6, h: 6.6, pads: [rp('1', -2.54, 2.0, 1.5, true, 'rect'), rp('2', 0, -2.4, 1.5), rp('3', 2.54, 2.0, 1.5)] };
    case 'crystal':
      return { w: 11, h: 4.6, pads: [rp('1', -2.44, 0, 1.5), rp('2', 2.44, 0, 1.5)] };
  }
}

export function rotate(dx: number, dy: number, rot: number): [number, number] {
  switch (rot) {
    case 90:
      return [-dy, dx];
    case 180:
      return [-dx, -dy];
    case 270:
      return [dy, -dx];
    default:
      return [dx, dy];
  }
}
