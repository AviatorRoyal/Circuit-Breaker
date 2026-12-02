/**
 * Core data model. A Board is the single source of truth: the PCB renderer,
 * schematic viewer, circuit simulator, X-ray, thermal and microscope views
 * are all derived from the same Board (components + pads + nets + faults).
 */

export type Layer = 'top' | 'in1' | 'in2' | 'bottom';

export type Level = 0 | 1 | 'z';

/** Piecewise-constant digital waveform: level[i] holds from t[i] to t[i+1]. */
export interface Wave {
  t: number[];
  v: Level[];
  /** If set, the waveform repeats with this period (seconds). */
  period?: number;
}

export type FootprintKind =
  | 'axial' | 'axial_diode' | 'glass_diode' | 'radial' | 'led5' | 'to92' | 'sot23' | 'sot223'
  | 'r0805' | 'c0805' | 'led0805' | 'soic' | 'tssop' | 'tqfp' | 'bga' | 'tp' | 'header' | 'slide'
  | 'battery' | 'buzzer' | 'trimmer' | 'crystal';

export interface Pad {
  num: string;
  name: string;
  net: string;
  dx: number;
  dy: number;
  w: number;
  h: number;
  shape: 'rect' | 'round';
  tht: boolean;
  /** BGA balls are hidden under the package body. */
  hidden?: boolean;
}

/** Behavioural simulation model attached to a component. */
export type SimModel =
  | { t: 'R'; r: number }
  | { t: 'C'; c: number }
  | { t: 'D'; is: number; n: number }
  | { t: 'NPN'; is: number; bf: number; br: number }
  | { t: 'BAT'; v: number; rint: number }
  | { t: 'PSU'; v: number; rint: number }
  | { t: 'SW' }
  | { t: 'REG'; vout: number; drop: number; ilim: number; iq: number }
  | { t: 'GATES'; gates: { fn: GateFn; ins: string[]; out: string }[]; schmitt?: boolean }
  | { t: 'DFF'; units: { d: string; clk: string; clr: string; pre: string; q: string; qn: string }[] }
  | { t: 'CNT161' }
  | { t: 'MCU'; rq: number; waves: Record<string, Wave>; openDrain?: string[]; vdd: string; gnd: string }
  | { t: 'OPAMP'; units: { p: string; n: string; out: string }[] }
  | { t: 'LOAD'; loads: { a: string; b: string; r: number }[] }
  | { t: 'POT'; r: number; pos: number }
  | { t: 'SIG'; fn: (t: number) => number; rint: number }
  | { t: 'NONE' };

export type GateFn = 'and' | 'or' | 'nand' | 'nor' | 'xor' | 'not';

export type CompKind =
  | 'resistor' | 'capacitor' | 'electrolytic' | 'diode' | 'led' | 'npn' | 'battery' | 'switch'
  | 'regulator' | 'logic' | 'mcu' | 'bga' | 'testpoint' | 'connector' | 'buzzer' | 'opamp'
  | 'adc' | 'eeprom' | 'sensor' | 'pot' | 'crystal';

export interface Component {
  ref: string;
  kind: CompKind;
  footprint: FootprintKind;
  x: number;
  y: number;
  rot: 0 | 90 | 180 | 270;
  /** body size in mm (unrotated) */
  w: number;
  h: number;
  pads: Pad[];
  sim: SimModel;
  /** BOM description (what documentation claims) */
  bom: string;
  /** Nominal value (SI) for passives, from the BOM */
  nominal?: number;
  /** Text printed on the body as fitted (may contradict BOM if wrong part fitted) */
  marking: string;
  partNumber: string;
  manufacturer: string;
  description: string;
  /** QRH part id */
  qrh?: string;
  color?: string;
  /** schematic grid position */
  sch?: { x: number; y: number };
  doc?: { hideValue?: boolean; unknownPart?: boolean; hideNets?: string[] };
  /** Estimated junction/body-to-ambient thermal resistance (°C/W), model value */
  rth?: number;
}

export type FaultKind = 'reversed' | 'drift' | 'wrong_value' | 'open_joint' | 'bridge' | 'void' | 'marking_removed' | 'misconfig';

export interface Fault {
  id: string;
  kind: FaultKind;
  ref: string;
  pads?: string[];
  /** bridge: second component ref when bridging across parts */
  ref2?: string;
  /** void: void area fraction */
  amount?: number;
  description: string;
}

export interface Trace {
  net: string;
  layer: Layer;
  pts: [number, number][];
  width: number;
}

export interface Via {
  x: number;
  y: number;
  net: string;
  drill: number;
  dia: number;
}

export interface SilkText {
  x: number;
  y: number;
  text: string;
  size: number;
  rot?: number;
}

export interface Board {
  id: string;
  name: string;
  w: number;
  h: number;
  layers: Layer[];
  components: Component[];
  traces: Trace[];
  vias: Via[];
  silk: SilkText[];
  faults: Fault[];
  /** Per-ball void fraction for BGA packages, keyed `${ref}.${ball}` */
  voids: Record<string, number>;
  /** nets routed on internal layers */
  netLayer: Record<string, Layer>;
  /** connections the router could not lay in copper; drawn as jumper wires */
  unrouted?: { net: string; from: [number, number]; to: [number, number] }[];
  /** ref of the power entry component (BAT/PSU) */
  powerRef: string;
  sim: { dt: number; duration: number };
  /** Rev / notes printed in the documentation pack */
  revision: string;
  maskColor: string;
}

export type ToolId =
  | 'dmm' | 'scope' | 'la' | 'xray' | 'thermal' | 'micro' | 'qrh' | 'schematic' | 'ide' | 'notebook';

export interface Objective {
  id: string;
  prompt: string;
  kind: 'numeric' | 'choice' | 'text' | 'program';
  unit?: string;
  /** relative tolerance (fraction) and/or absolute tolerance */
  tolRel?: number;
  tolAbs?: number;
  options?: string[];
  answer: number | string;
  /** program objectives reference a challenge id */
  challenge?: string;
  explanation: string;
  concepts: string[];
  qrh: string[];
  hints: string[];
  board?: number;
}

/** A logged instrument action; used for evidence detection and scoring. */
export interface MeasureEvent {
  t: number; // mission elapsed seconds
  tool: ToolId | 'bench';
  board: number;
  kind: string; // e.g. 'vdc','ohm','diode','scope','la','xray','thermal','micro','qrh'
  nets: string[];
  refs: string[];
  value?: number;
  powered?: boolean;
  detail?: string;
}

export interface EvidenceRule {
  id: string;
  label: string;
  match: (e: MeasureEvent) => boolean;
}

export interface TutorialStep {
  text: string;
  done: (s: TutorialProbe) => boolean;
}

export interface TutorialProbe {
  selected: string | null;
  openTools: ToolId[];
  dmmMode: string;
  events: MeasureEvent[];
  power: boolean;
  answered: string[];
}

export interface Challenge {
  id: string;
  title: string;
  spec: string[];
  starter: string;
  /** pins the program may use */
  pins: string[];
  duration: number;
  adc: (ch: number, t: number) => number;
  evaluate: (r: import('../program/runtime').RunTrace) => ChallengeResult;
  hints: string[];
  reference: string;
}

export interface ChallengeResult {
  pass: boolean;
  score: number;
  checks: { label: string; ok: boolean; detail: string }[];
}

export interface MissionSpec {
  id: string;
  template: string;
  level: number;
  seed: number;
  title: string;
  codename: string;
  difficulty: string;
  timeLimit: number;
  allowPause: boolean;
  device: string;
  briefing: string[];
  docs: string[];
  boards: Board[];
  objectives: Objective[];
  evidence: EvidenceRule[];
  tools: { available: ToolId[]; recommended: ToolId[]; slots: number };
  relevantTools: ToolId[];
  concepts: string[];
  qrh: string[];
  tutorial?: TutorialStep[];
  challenges?: Challenge[];
  /** MCU ref on board index -> pins driven by flashed firmware */
  firmwareTarget?: { board: number; ref: string; pinPads: Record<string, string>; stimulus: (pin: string, t: number) => number };
}

export type Outcome = 'completed' | 'completed_penalties' | 'time_expired' | 'diagnostic_failure' | 'aborted';
