/**
 * Game state (zustand). Holds the active mission run, instrument settings
 * and probe placements. Circuit state itself lives in the mission's Board
 * objects; simulation results are cached in sim/measure.ts keyed by the
 * circuit state (power, firmware version).
 */
import { create } from 'zustand';
import type { ChallengeResult, MeasureEvent, MissionSpec, Outcome, ToolId, Wave } from '../core/types';
import { generateMission } from '../missions';
import { checkAnswer } from '../missions/common';
import { computeReport, type AnswerState, type MissionReport } from '../game/scoring';
import { loadProgress, loadSettings, saveProgress, saveSettings, type Progress, type Settings } from '../game/persist';
import { probeNode, type DmmMode, type RunKey } from '../sim/measure';
import { sfx, configureSound, continuityBeep } from '../audio/sound';
import { Machine } from '../program/runtime';

export type Screen = 'menu' | 'campaign' | 'briefing' | 'equipment' | 'workspace' | 'results' | 'stats' | 'settings' | 'qrh';

export interface ProbePoint {
  board: number;
  ref: string;
  pad: string;
  node: string;
}

export type ProbeSlot = 'dmm+' | 'dmm-' | 'ch1' | 'ch2' | 'ch3' | 'ch4' | `la${number}`;

export interface ScopeState {
  en: boolean[];
  vdiv: number[];
  offset: number[];
  coupling: ('DC' | 'AC')[];
  tdiv: number;
  hpos: number; // seconds offset of trigger point from screen centre
  trigSrc: number;
  trigLevel: number;
  trigEdge: 'rise' | 'fall';
  trigMode: 'auto' | 'normal' | 'single';
  singleArmed: boolean;
  running: boolean;
  cursors: 'off' | 'time' | 'volt';
  c1: number; // fraction of screen 0..1
  c2: number;
  cursorCh: number;
}

export interface Decoder {
  id: number;
  type: 'uart' | 'i2c' | 'spi';
  ch: number[]; // uart: [rx]; i2c: [scl, sda]; spi: [sck, mosi, cs(-1 none)]
  baud: number;
  mode: number;
}

export interface LAState {
  en: boolean[];
  sampleRate: number;
  span: number; // seconds visible
  start: number; // seconds start of view
  trigCh: number;
  trigEdge: 'rise' | 'fall' | 'none';
  decoders: Decoder[];
  radix: 'hex' | 'bin' | 'ascii';
  cursorA: number | null;
  cursorB: number | null;
}

export interface WinState {
  open: boolean;
  x: number;
  y: number;
  z: number;
}

export interface RunData {
  mission: MissionSpec;
  elapsed: number;
  paused: boolean;
  ended: boolean;
  loadout: ToolId[];
  power: boolean[];
  powerOnAt: (number | null)[];
  answers: Record<string, AnswerState>;
  strikes: number;
  events: MeasureEvent[];
  evidence: string[];
  toolsUsed: ToolId[];
  notes: string;
  code: Record<string, string>;
  fw: { waves?: Record<string, Wave>; version: number; source?: string };
  progResults: Record<string, ChallengeResult>;
  activeBoard: number;
  selected: string | null;
  flash: 'none' | 'wrong' | 'fail';
}

interface Store {
  screen: Screen;
  prevScreen: Screen;
  pending: { template: string; seed: number; mission?: MissionSpec; error?: string } | null;
  run: RunData | null;
  report: MissionReport | null;
  progress: Progress;
  settings: Settings;
  windows: Partial<Record<ToolId, WinState>>;
  zTop: number;
  laptop: { open: boolean; app: ToolId | 'desktop' };
  activeProbe: ProbeSlot;
  probes: Partial<Record<ProbeSlot, ProbePoint>>;
  dmm: { mode: DmmMode; range: number | 'auto'; hold: boolean };
  scope: ScopeState;
  la: LAState;
  view: { mode: 'pcb' | 'schematic'; layers: Record<string, boolean>; zoom: number; panX: number; panY: number };
  xray: { kv: number; layer: 'all' | 'top' | 'in1' | 'in2' | 'bottom'; invert: boolean; ball: string | null; focusRef: string | null };
  thermal: { palette: 'iron' | 'rainbow' | 'grey'; auto: boolean; spot: { x: number; y: number } | null };
  micro: { ref: string | null; pad: number; mag: number; light: 'ring' | 'side' };
  qrhEntry: string;
  idePane: string;

  go: (s: Screen) => void;
  prepare: (template: string, seed: number) => void;
  startMission: (loadout: ToolId[]) => void;
  restartMission: () => void;
  abortMission: () => void;
  tick: (dt: number) => void;
  setPaused: (p: boolean) => void;
  togglePower: (board?: number) => void;
  setActiveBoard: (i: number) => void;
  select: (ref: string | null) => void;
  setProbe: (slot: ProbeSlot, p: ProbePoint | null) => void;
  setActiveProbe: (slot: ProbeSlot) => void;
  setDmm: (p: Partial<Store['dmm']>) => void;
  setScope: (p: Partial<ScopeState>) => void;
  setLA: (p: Partial<LAState>) => void;
  setView: (p: Partial<Store['view']>) => void;
  setXray: (p: Partial<Store['xray']>) => void;
  setThermal: (p: Partial<Store['thermal']>) => void;
  setMicro: (p: Partial<Store['micro']>) => void;
  openTool: (id: ToolId) => void;
  closeTool: (id: ToolId) => void;
  focusTool: (id: ToolId) => void;
  moveTool: (id: ToolId, x: number, y: number) => void;
  setLaptop: (open: boolean, app?: ToolId | 'desktop') => void;
  log: (e: Omit<MeasureEvent, 't'>) => void;
  setAnswer: (id: string, v: string) => void;
  lockAnswer: (id: string) => void;
  useHint: (id: string) => void;
  setNotes: (s: string) => void;
  setCode: (ch: string, s: string) => void;
  setProgResult: (ch: string, r: ChallengeResult, submit: boolean) => void;
  flashFirmware: (src: string) => string | null;
  endMission: (o: Outcome) => void;
  openQrh: (id: string) => void;
  setIdePane: (s: string) => void;
  updateSettings: (p: Partial<Settings>) => void;
  resetProgress: () => void;
  runKey: (board?: number) => RunKey | null;
}

export const ALL_TOOLS: { id: ToolId; name: string; key: string; desc: string }[] = [
  { id: 'dmm', name: 'Multimeter', key: 'M', desc: 'V⎓, V~, Ω, continuity, diode test' },
  { id: 'scope', name: 'Oscilloscope', key: 'O', desc: '4-channel DSO with triggers, cursors, measurements' },
  { id: 'la', name: 'Logic analyser', key: 'L', desc: '16 channels, UART / I²C / SPI decoding' },
  { id: 'xray', name: 'X-ray inspection', key: 'X', desc: 'BGA balls, voids, bridges, inner layers' },
  { id: 'thermal', name: 'Thermal camera', key: 'T', desc: 'Radiometric thermal image, spot meter' },
  { id: 'micro', name: 'Digital microscope', key: 'I', desc: 'Close-up of joints, packages, markings' },
  { id: 'qrh', name: 'QRH / datasheets', key: 'H', desc: 'Quick Reference Handbook and part data' },
  { id: 'schematic', name: 'Schematic viewer', key: 'S', desc: 'Net-label schematic of the active board' },
  { id: 'ide', name: 'Programming workstation', key: 'P', desc: 'BenchScript IDE for the bench MCU' },
  { id: 'notebook', name: 'Mission notebook', key: 'N', desc: 'Your notes; auto-logged measurements' },
];

const DEFAULT_POS: Record<ToolId, [number, number]> = {
  dmm: [70, 70], scope: [140, 60], la: [120, 90], xray: [160, 50], thermal: [180, 70], micro: [200, 80], qrh: [220, 60], schematic: [100, 50], ide: [150, 40], notebook: [260, 120],
};

const defaultScope = (): ScopeState => ({
  en: [true, false, false, false], vdiv: [1, 1, 1, 1], offset: [0, 0, 0, 0], coupling: ['DC', 'DC', 'DC', 'DC'], tdiv: 1e-3, hpos: 0,
  trigSrc: 0, trigLevel: 1.5, trigEdge: 'rise', trigMode: 'auto', singleArmed: false, running: true, cursors: 'off', c1: 0.3, c2: 0.7, cursorCh: 0,
});
const defaultLA = (): LAState => ({
  en: Array.from({ length: 16 }, (_, i) => i < 8), sampleRate: 500e3, span: 0.004, start: 0, trigCh: 0, trigEdge: 'none', decoders: [], radix: 'hex', cursorA: null, cursorB: null,
});

let decoderId = 1;
export const nextDecoderId = () => decoderId++;

export const useGame = create<Store>((set, get) => {
  const settings = loadSettings();
  configureSound(settings.sound, settings.volume);

  const finish = (o: Outcome) => {
    const { run, progress } = get();
    if (!run || run.ended) return;
    const report = computeReport(run.mission, { outcome: o, elapsed: run.elapsed, answers: run.answers, strikes: run.strikes, events: run.events, evidence: run.evidence, toolsUsed: run.toolsUsed });
    const ok = o === 'completed' || o === 'completed_penalties';
    const p: Progress = JSON.parse(JSON.stringify(progress));
    p.totals.missions++;
    if (ok) p.totals.completed++;
    p.totals.measurements += report.measurementCount;
    p.totals.hints += Object.values(run.answers).reduce((s, a) => s + a.hintsUsed, 0);
    p.totals.strikes += run.strikes;
    p.totals.playSeconds += Math.round(run.elapsed);
    if (ok && run.mission.level >= p.unlocked) p.unlocked = Math.min(7, run.mission.level + 1);
    const best = p.best[run.mission.template];
    if (!best || report.score > best.score) p.best[run.mission.template] = { score: report.score, grade: report.grade, seed: run.mission.seed };
    p.history.unshift({ id: run.mission.id, template: run.mission.template, outcome: o, score: report.score, grade: report.grade, date: new Date().toISOString(), time: Math.round(run.elapsed) });
    p.history = p.history.slice(0, 50);
    saveProgress(p);
    continuityBeep(false);
    if (ok) sfx.success();
    else if (o !== 'aborted') sfx.alarm();
    set({ run: { ...run, ended: true, flash: ok ? 'none' : 'fail' }, report, progress: p });
    if (o !== 'aborted') setTimeout(() => set({ screen: 'results', laptop: { open: false, app: 'desktop' } }), ok ? 600 : 2600);
    else set({ screen: 'results', laptop: { open: false, app: 'desktop' } });
  };

  return {
    screen: 'menu',
    prevScreen: 'menu',
    pending: null,
    run: null,
    report: null,
    progress: loadProgress(),
    settings,
    windows: {},
    zTop: 10,
    laptop: { open: false, app: 'desktop' },
    activeProbe: 'dmm+',
    probes: {},
    dmm: { mode: 'vdc', range: 'auto', hold: false },
    scope: defaultScope(),
    la: defaultLA(),
    view: { mode: 'pcb', layers: { top: true, in1: false, in2: false, bottom: true, silk: true, comps: true }, zoom: 1, panX: 0, panY: 0 },
    xray: { kv: 80, layer: 'all', invert: false, ball: null, focusRef: null },
    thermal: { palette: 'iron', auto: true, spot: null },
    micro: { ref: null, pad: 0, mag: 40, light: 'ring' },
    qrhEntry: 'resistors',
    idePane: '',

    go: (s) => set({ screen: s, prevScreen: get().screen }),
    prepare: (template, seed) => {
      set({ pending: { template, seed }, screen: 'briefing' });
      setTimeout(() => {
        try {
          const mission = generateMission(template, seed);
          set({ pending: { template, seed, mission } });
        } catch (e) {
          set({ pending: { template, seed, error: String((e as Error).message ?? e) } });
        }
      }, 30);
    },
    startMission: (loadout) => {
      const m = get().pending?.mission;
      if (!m) return;
      const answers: Record<string, AnswerState> = {};
      for (const o of m.objectives) answers[o.id] = { value: '', locked: false, correct: null, attempts: 0, hintsUsed: 0 };
      const code: Record<string, string> = {};
      for (const c of m.challenges ?? []) code[c.id] = c.starter;
      set({
        run: {
          mission: m, elapsed: 0, paused: false, ended: false, loadout, power: m.boards.map(() => false), powerOnAt: m.boards.map(() => null), answers, strikes: 0,
          events: [], evidence: [], toolsUsed: [], notes: '', code, fw: { version: 0 }, progResults: {}, activeBoard: 0, selected: null, flash: 'none',
        },
        screen: 'workspace', windows: {}, probes: {}, activeProbe: 'dmm+', scope: defaultScope(), la: defaultLA(),
        dmm: { mode: 'vdc', range: 'auto', hold: false }, laptop: { open: false, app: 'desktop' },
        view: { mode: 'pcb', layers: { top: true, in1: false, in2: false, bottom: true, silk: true, comps: true }, zoom: 1, panX: 0, panY: 0 },
        micro: { ref: null, pad: 0, mag: 40, light: 'ring' }, xray: { kv: 80, layer: 'all', invert: false, ball: null, focusRef: null },
        idePane: m.challenges?.[0]?.id ?? '', report: null,
      });
    },
    restartMission: () => {
      const run = get().run;
      if (!run) return;
      get().prepare(run.mission.template, run.mission.seed);
    },
    abortMission: () => finish('aborted'),
    tick: (dt) => {
      const run = get().run;
      if (!run || (run.paused && run.mission.allowPause) || run.ended) return;
      const elapsed = run.elapsed + dt;
      const left = run.mission.timeLimit - elapsed;
      if (left <= 0) {
        set({ run: { ...run, elapsed: run.mission.timeLimit } });
        finish('time_expired');
        return;
      }
      if (left < 30 && Math.floor(left) !== Math.floor(run.mission.timeLimit - run.elapsed)) sfx.tick();
      set({ run: { ...run, elapsed } });
    },
    setPaused: (p) => {
      const run = get().run;
      if (run) set({ run: { ...run, paused: p } });
    },
    togglePower: (b) => {
      const run = get().run;
      if (!run || run.ended) return;
      const i = b ?? run.activeBoard;
      const power = run.power.slice(), powerOnAt = run.powerOnAt.slice();
      power[i] = !power[i];
      powerOnAt[i] = power[i] ? run.elapsed : null;
      sfx.power(power[i]);
      set({ run: { ...run, power, powerOnAt } });
    },
    setActiveBoard: (i) => {
      const run = get().run;
      if (run) set({ run: { ...run, activeBoard: i, selected: null } });
    },
    select: (ref) => {
      const run = get().run;
      if (!run) return;
      set({ run: { ...run, selected: ref } });
      if (ref) get().log({ tool: 'bench', board: run.activeBoard, kind: 'inspect', nets: [], refs: [ref] });
    },
    setProbe: (slot, p) => {
      sfx.probe();
      set({ probes: { ...get().probes, [slot]: p ?? undefined } });
    },
    setActiveProbe: (slot) => set({ activeProbe: slot }),
    setDmm: (p) => set({ dmm: { ...get().dmm, ...p } }),
    setScope: (p) => set({ scope: { ...get().scope, ...p } }),
    setLA: (p) => set({ la: { ...get().la, ...p } }),
    setView: (p) => set({ view: { ...get().view, ...p } }),
    setXray: (p) => set({ xray: { ...get().xray, ...p } }),
    setThermal: (p) => set({ thermal: { ...get().thermal, ...p } }),
    setMicro: (p) => set({ micro: { ...get().micro, ...p } }),
    openTool: (id) => {
      const { run, windows, zTop } = get();
      if (!run) return;
      if (!run.loadout.includes(id) && id !== 'qrh' && id !== 'notebook' && id !== 'schematic') return;
      if (id === 'ide') {
        get().setLaptop(true, 'ide');
      } else {
        const w = windows[id];
        const [x, y] = DEFAULT_POS[id];
        set({ windows: { ...windows, [id]: { open: true, x: w?.x ?? x, y: w?.y ?? y, z: zTop + 1 } }, zTop: zTop + 1 });
      }
      if (!run.toolsUsed.includes(id)) set({ run: { ...get().run!, toolsUsed: [...run.toolsUsed, id] } });
      sfx.click();
    },
    closeTool: (id) => {
      const w = get().windows[id];
      if (w) set({ windows: { ...get().windows, [id]: { ...w, open: false } } });
      if (id === 'dmm') continuityBeep(false);
    },
    focusTool: (id) => {
      const { windows, zTop } = get();
      const w = windows[id];
      if (w && w.z !== zTop) set({ windows: { ...windows, [id]: { ...w, z: zTop + 1 } }, zTop: zTop + 1 });
    },
    moveTool: (id, x, y) => {
      const w = get().windows[id];
      if (w) set({ windows: { ...get().windows, [id]: { ...w, x, y } } });
    },
    setLaptop: (open, app) => set({ laptop: { open, app: app ?? get().laptop.app } }),
    log: (e) => {
      const run = get().run;
      if (!run || run.ended) return;
      const ev: MeasureEvent = { ...e, t: run.elapsed };
      const newly = run.mission.evidence.filter((r) => !run.evidence.includes(r.id) && r.match(ev)).map((r) => r.id);
      set({ run: { ...run, events: [...run.events, ev], evidence: newly.length ? [...run.evidence, ...newly] : run.evidence } });
    },
    setAnswer: (id, v) => {
      const run = get().run;
      if (!run || run.answers[id]?.locked) return;
      set({ run: { ...run, answers: { ...run.answers, [id]: { ...run.answers[id], value: v } } } });
    },
    lockAnswer: (id) => {
      const run = get().run;
      if (!run || run.ended) return;
      const o = run.mission.objectives.find((x) => x.id === id);
      const a = run.answers[id];
      if (!o || !a || a.locked || !a.value.trim()) return;
      const ok = checkAnswer(o, a.value);
      const attempts = a.attempts + 1;
      let strikes = run.strikes;
      let na: AnswerState;
      if (ok) {
        na = { ...a, attempts, locked: true, correct: true };
        sfx.correct();
      } else {
        strikes++;
        sfx.wrong();
        na = attempts >= 2 ? { ...a, attempts, locked: true, correct: false } : { ...a, attempts, correct: false };
      }
      const answers = { ...run.answers, [id]: na };
      set({ run: { ...run, answers, strikes, flash: ok ? 'none' : 'wrong' } });
      if (!ok) setTimeout(() => { const r = get().run; if (r) set({ run: { ...r, flash: 'none' } }); }, 700);
      if (strikes >= 3) {
        finish('diagnostic_failure');
        return;
      }
      if (Object.values(answers).every((x) => x.locked)) {
        const allOk = Object.values(answers).every((x) => x.correct && x.attempts === 1);
        setTimeout(() => finish(allOk && strikes === 0 ? 'completed' : 'completed_penalties'), 400);
      }
    },
    useHint: (id) => {
      const run = get().run;
      if (!run) return;
      const o = run.mission.objectives.find((x) => x.id === id);
      const a = run.answers[id];
      if (!o || !a || a.hintsUsed >= o.hints.length) return;
      set({ run: { ...run, answers: { ...run.answers, [id]: { ...a, hintsUsed: a.hintsUsed + 1 } } } });
    },
    setNotes: (s) => {
      const run = get().run;
      if (run) set({ run: { ...run, notes: s } });
    },
    setCode: (ch, s) => {
      const run = get().run;
      if (run) set({ run: { ...run, code: { ...run.code, [ch]: s } } });
    },
    setProgResult: (ch, r, submit) => {
      const run = get().run;
      if (!run) return;
      set({ run: { ...run, progResults: { ...run.progResults, [ch]: r } } });
      if (!submit) return;
      const o = run.mission.objectives.find((x) => x.kind === 'program' && x.challenge === ch);
      if (!o) return;
      const a = get().run!.answers[o.id];
      if (a.locked) return;
      const attempts = a.attempts + 1;
      const answers = { ...get().run!.answers, [o.id]: { ...a, value: r.pass ? 'pass' : 'fail', attempts, locked: r.pass, correct: r.pass } };
      set({ run: { ...get().run!, answers } });
      if (r.pass) sfx.correct();
      else sfx.wrong();
      get().log({ tool: 'ide', board: 0, kind: r.pass ? 'verify-pass' : 'verify-fail', nets: [], refs: [ch] });
      if (Object.values(answers).every((x) => x.locked)) {
        const allOk = Object.values(answers).every((x) => x.correct);
        setTimeout(() => finish(allOk && get().run!.strikes === 0 ? 'completed' : 'completed_penalties'), 400);
      }
    },
    flashFirmware: (src) => {
      const run = get().run;
      const ft = run?.mission.firmwareTarget;
      if (!run || !ft) return 'This board has no programmable target.';
      const ch = run.mission.challenges?.[0];
      const board = run.mission.boards[ft.board];
      const m = new Machine(src, { adc: ch ? ch.adc : () => 0, vref: 5 }, board.sim.duration);
      const tr = m.run();
      if (tr.error && tr.error.msg.startsWith('Syntax')) return `Flash aborted — ${tr.error.msg} (line ${tr.error.line})`;
      const waves: Record<string, Wave> = {};
      for (const [pin, pad] of Object.entries(ft.pinPads)) if (tr.pins[pin] && tr.pins[pin].v.some((v) => v !== 'z')) waves[pad] = tr.pins[pin];
      set({ run: { ...run, fw: { waves, version: run.fw.version + 1, source: src } } });
      get().log({ tool: 'ide', board: ft.board, kind: 'flash', nets: [], refs: [ft.ref] });
      return tr.error ? `Flashed with a runtime error at line ${tr.error.line}: ${tr.error.msg}` : `Flash OK — ${Object.keys(waves).length} output pin(s) active. Power-cycle not required.`;
    },
    endMission: (o) => finish(o),
    openQrh: (id) => {
      set({ qrhEntry: id });
      const run = get().run;
      if (run) get().log({ tool: 'qrh', board: run.activeBoard, kind: 'read', nets: [], refs: [id] });
    },
    setIdePane: (s) => set({ idePane: s }),
    updateSettings: (p) => {
      const s = { ...get().settings, ...p };
      saveSettings(s);
      configureSound(s.sound, s.volume);
      set({ settings: s });
    },
    resetProgress: () => {
      const p = { unlocked: 1, best: {}, history: [], totals: { missions: 0, completed: 0, measurements: 0, hints: 0, strikes: 0, playSeconds: 0 } };
      saveProgress(p);
      set({ progress: p });
    },
    runKey: (b) => {
      const run = get().run;
      if (!run) return null;
      const i = b ?? run.activeBoard;
      const ft = run.mission.firmwareTarget;
      const fw = ft && ft.board === i ? run.fw : undefined;
      return { board: run.mission.boards[i], power: run.power[i], firmware: fw?.waves, fwVersion: fw?.version ?? 0 };
    },
  };
});

/** Resolve a probe point to its node, honouring faults. */
export function makeProbe(boardIdx: number, ref: string, pad: string): ProbePoint {
  const run = useGame.getState().run!;
  return { board: boardIdx, ref, pad, node: probeNode(run.mission.boards[boardIdx], ref, pad) };
}

export const PROBE_COLORS: Record<string, string> = {
  'dmm+': '#ef4444', 'dmm-': '#e5e7eb', ch1: '#facc15', ch2: '#22d3ee', ch3: '#e879f9', ch4: '#4ade80',
};
export const LA_COLORS = ['#f87171', '#fb923c', '#facc15', '#a3e635', '#4ade80', '#2dd4bf', '#22d3ee', '#60a5fa', '#818cf8', '#c084fc', '#f472b6', '#fda4af', '#fcd34d', '#86efac', '#67e8f9', '#d8b4fe'];
export function probeColor(slot: string) {
  if (slot.startsWith('la')) return LA_COLORS[Number(slot.slice(2)) % 16];
  return PROBE_COLORS[slot] ?? '#fff';
}
