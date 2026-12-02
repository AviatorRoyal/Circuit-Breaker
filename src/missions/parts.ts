/**
 * Component library: constructors for real parts (and clearly-labelled
 * fictional ones) with footprint, pin map, marking and simulation model.
 * Electrical model values are representative values within the
 * manufacturer's published ranges — see QRH entries for sources.
 */
import type { Board, Component, CompKind, FootprintKind, SimModel, Layer } from '../core/types';
import { footprint } from '../pcb/footprints';
import { ohms, si, smdCode } from '../core/units';

type Rot = 0 | 90 | 180 | 270;

interface MkOpts {
  ref: string;
  kind: CompKind;
  fp: FootprintKind;
  pins?: number;
  fpOpt?: { pitch?: number; rows?: number; cols?: number };
  x: number;
  y: number;
  rot?: Rot;
  names: Record<string, string>; // pad number -> pin name
  nets: Record<string, string>; // pin name -> net
  sim: SimModel;
  bom: string;
  marking: string;
  partNumber: string;
  manufacturer: string;
  description: string;
  qrh?: string;
  nominal?: number;
  rth?: number;
  color?: string;
}

export function mk(o: MkOpts): Component {
  const f = footprint(o.fp, o.pins ?? 0, o.fpOpt);
  return {
    ref: o.ref,
    kind: o.kind,
    footprint: o.fp,
    x: o.x,
    y: o.y,
    rot: o.rot ?? 0,
    w: f.w,
    h: f.h,
    pads: f.pads.map((p) => {
      const name = o.names[p.num] ?? p.num;
      return { ...p, name, net: o.nets[name] ?? `NC.${o.ref}.${p.num}` };
    }),
    sim: o.sim,
    bom: o.bom,
    nominal: o.nominal,
    marking: o.marking,
    partNumber: o.partNumber,
    manufacturer: o.manufacturer,
    description: o.description,
    qrh: o.qrh,
    rth: o.rth,
    color: o.color,
  };
}

const two = { '1': '1', '2': '2' };

export function resistor(ref: string, x: number, y: number, rot: Rot, a: string, b: string, nominal: number, o: { smd?: boolean; actual?: number; power?: string } = {}) {
  const actual = o.actual ?? nominal;
  return mk({
    ref, kind: 'resistor', fp: o.smd ? 'r0805' : 'axial', x, y, rot, names: two, nets: { '1': a, '2': b },
    sim: { t: 'R', r: actual }, nominal,
    bom: `${ohms(nominal)} ±${o.smd ? '1' : '5'}% ${o.smd ? '0805 thick film' : '0.25 W carbon film'}`,
    marking: o.smd ? smdCode(actual) : '',
    partNumber: o.smd ? `RC0805FR-07${ohms(nominal).replace(/\s|Ω/g, '').toUpperCase()}L` : `CFR-25JB-52-${ohms(nominal).replace(/\s|Ω/g, '').toUpperCase()}`,
    manufacturer: 'YAGEO',
    description: o.smd ? 'Thick-film chip resistor, 0805' : 'Carbon-film axial resistor, 1/4 W',
    qrh: 'resistors', rth: o.smd ? 250 : 180,
  });
}

export function capacitor(ref: string, x: number, y: number, rot: Rot, a: string, b: string, nominal: number, o: { smd?: boolean; actual?: number; electrolytic?: boolean; volts?: number } = {}) {
  const actual = o.actual ?? nominal;
  if (o.electrolytic) {
    return mk({
      ref, kind: 'electrolytic', fp: 'radial', x, y, rot, names: { '1': '+', '2': '-' }, nets: { '+': a, '-': b },
      sim: { t: 'C', c: actual }, nominal,
      bom: `${si(nominal, 'F')} ${o.volts ?? 16} V aluminium electrolytic`,
      marking: `${si(nominal, 'F').replace(' ', '')} ${o.volts ?? 16}V`,
      partNumber: `EEU-FR1C${nominal >= 1e-4 ? '101' : '470'}`,
      manufacturer: 'Panasonic', description: 'Aluminium electrolytic capacitor, radial', qrh: 'capacitors', rth: 100,
    });
  }
  return mk({
    ref, kind: 'capacitor', fp: 'c0805', x, y, rot, names: two, nets: { '1': a, '2': b },
    sim: { t: 'C', c: actual }, nominal,
    bom: `${si(nominal, 'F')} ±10% X7R 50 V 0805`, marking: '',
    partNumber: 'GRM21BR71H' + (nominal >= 1e-6 ? '105' : nominal >= 1e-7 ? '104' : nominal >= 1e-8 ? '103' : '102') + 'KA01',
    manufacturer: 'Murata', description: 'Multilayer ceramic capacitor (MLCC), 0805, X7R', qrh: 'capacitors', rth: 250,
  });
}

export function diode(ref: string, x: number, y: number, rot: Rot, anode: string, cathode: string, part: '1N4001' | '1N4148') {
  const is4001 = part === '1N4001';
  return mk({
    ref, kind: 'diode', fp: is4001 ? 'axial_diode' : 'glass_diode', x, y, rot, names: { '1': 'K', '2': 'A' }, nets: { A: anode, K: cathode },
    sim: is4001 ? { t: 'D', is: 2e-9, n: 1.8 } : { t: 'D', is: 2.5e-9, n: 1.75 },
    bom: is4001 ? '1N4001 1 A 50 V rectifier, DO-41' : '1N4148 small-signal switching diode, DO-35',
    marking: is4001 ? '1N4001' : '4148', partNumber: part, manufacturer: 'onsemi',
    description: is4001 ? 'General-purpose rectifier' : 'High-speed switching diode', qrh: is4001 ? 'p-1n4001' : 'p-1n4148', rth: is4001 ? 100 : 300,
  });
}

export function led(ref: string, x: number, y: number, rot: Rot, anode: string, cathode: string, color: 'red' | 'green', smd = false) {
  return mk({
    ref, kind: 'led', fp: smd ? 'led0805' : 'led5', x, y, rot, names: { '1': 'K', '2': 'A' }, nets: { A: anode, K: cathode },
    sim: color === 'red' ? { t: 'D', is: 2e-19, n: 2 } : { t: 'D', is: 1e-20, n: 2.1 },
    bom: `LED ${color} ${smd ? '0805' : '5 mm diffused'}`, marking: '',
    partNumber: color === 'red' ? 'WP7113ID' : 'WP7113GD', manufacturer: 'Kingbright',
    description: `${color === 'red' ? 'Red' : 'Green'} indicator LED`, qrh: 'p-led', rth: 300, color,
  });
}

export function npn(ref: string, x: number, y: number, rot: Rot, c: string, b: string, e: string) {
  return mk({
    ref, kind: 'npn', fp: 'to92', x, y, rot, names: { '1': 'E', '2': 'B', '3': 'C' }, nets: { C: c, B: b, E: e },
    sim: { t: 'NPN', is: 6.7e-15, bf: 180, br: 0.74 },
    bom: '2N3904 NPN general-purpose transistor, TO-92', marking: '2N\n3904', partNumber: '2N3904', manufacturer: 'onsemi',
    description: 'NPN small-signal transistor', qrh: 'p-2n3904', rth: 200,
  });
}

export function testpoint(ref: string, x: number, y: number, net: string, label: string) {
  const c = mk({
    ref, kind: 'testpoint', fp: 'tp', x, y, names: { '1': 'TP' }, nets: { TP: net }, sim: { t: 'NONE' },
    bom: 'Test point loop', marking: label, partNumber: '5000', manufacturer: 'Keystone', description: `Test point (${label})`,
  });
  return c;
}

export function psu(ref: string, x: number, y: number, rot: Rot, pos: string, v: number) {
  return mk({
    ref, kind: 'connector', fp: 'header', pins: 2, x, y, rot, names: { '1': '+', '2': '-' }, nets: { '+': pos, '-': 'GND' },
    sim: { t: 'PSU', v, rint: 0.05 }, bom: '2-pin 2.54 mm header (bench supply input)', marking: `${v}V IN`,
    partNumber: 'PH1-02-UA', manufacturer: 'Adam Tech', description: `Bench supply input, ${v} V`, qrh: 'pcb-layers',
  });
}

export function finishBoard(b: Omit<Board, 'traces' | 'vias'> & { traces?: never; vias?: never }): Board {
  // copper is laid out once the mission has passed validation (see missions/index.ts)
  const board: Board = { ...b, traces: [], vias: [] } as Board;
  autoSchematic(board);
  return board;
}

/** Grid placement for the net-label style schematic. */
function autoSchematic(b: Board) {
  const order = b.components.filter((c) => c.kind !== 'testpoint');
  const cols = Math.ceil(Math.sqrt(order.length * 1.6));
  order.forEach((c, i) => {
    c.sch = { x: (i % cols) * 120 + 70, y: Math.floor(i / cols) * 120 + 70 };
  });
  const tps = b.components.filter((c) => c.kind === 'testpoint');
  const rows = Math.ceil(order.length / cols);
  tps.forEach((c, i) => {
    c.sch = { x: i * 80 + 60, y: rows * 120 + 50 };
  });
}

export function netLayers(map: Record<string, Layer>) {
  return map;
}
