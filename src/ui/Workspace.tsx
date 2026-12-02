/** Investigation workspace: toolbar, workbench, mission panel, floating instruments, laptop. */
import { useMemo, useRef, useState } from 'react';
import { useGame, ALL_TOOLS, makeProbe, probeColor, type ProbeSlot } from '../state/store';
import type { Objective, ToolId } from '../core/types';
import { PcbView } from '../pcb/PcbView';
import { SchematicView } from '../pcb/SchematicView';
import { FloatingWindow } from '../instruments/Window';
import { Multimeter } from '../instruments/Multimeter';
import { Oscilloscope } from '../instruments/Oscilloscope';
import { LogicAnalyzer } from '../instruments/LogicAnalyzer';
import { XRay } from '../instruments/XRay';
import { Thermal } from '../instruments/Thermal';
import { Microscope } from '../instruments/Microscope';
import { Notebook } from '../instruments/Notebook';
import { QrhBrowser } from '../qrh/QrhBrowser';
import { Workstation } from '../program/Workstation';
import { fmtTime, si, colorBands } from '../core/units';
import { useSim } from './hooks';

const ICON: Record<ToolId, string> = { dmm: 'Ω', scope: '∿', la: '⎍', xray: '☢', thermal: '♨', micro: '⌕', qrh: '☰', schematic: '⏚', ide: '{}', notebook: '✎' };

function Toolbar() {
  const run = useGame((s) => s.run)!;
  const windows = useGame((s) => s.windows);
  const open = useGame((s) => s.openTool);
  const close = useGame((s) => s.closeTool);
  const laptop = useGame((s) => s.laptop);
  return (
    <div className="w-[148px] border-r border-[#232a32] bg-[#101317] flex flex-col py-2 gap-0.5 overflow-auto scroll-thin">
      <div className="label px-3 pb-1">Instruments</div>
      {ALL_TOOLS.map((t) => {
        const avail = run.loadout.includes(t.id) || t.id === 'qrh' || t.id === 'notebook' || t.id === 'schematic';
        const isOpen = t.id === 'ide' ? laptop.open && laptop.app === 'ide' : windows[t.id]?.open;
        return (
          <button key={t.id} disabled={!avail} title={avail ? `${t.desc} (${t.key})` : 'Not in your equipment loadout'}
            onClick={() => (isOpen && t.id !== 'ide' ? close(t.id) : open(t.id))}
            className={`mx-1.5 flex items-center gap-2 px-2 h-9 rounded-sm text-left border ${isOpen ? 'bg-[#16251c] border-[#2c5a3c] text-green-300' : 'border-transparent text-slate-300 hover:bg-[#171c22]'} ${avail ? '' : 'opacity-30 cursor-not-allowed'}`}>
            <span className="w-5 text-center seg text-[14px]">{ICON[t.id]}</span>
            <span className="flex-1 text-[11.5px] leading-tight">{t.name}</span>
            <span className="kbd">{t.key}</span>
          </button>
        );
      })}
      <div className="mt-auto px-3 pt-3 text-[10px] text-slate-500 leading-snug">
        <div><span className="kbd">K</span> laptop · <span className="kbd">E</span> power</div>
        <div><span className="kbd">V</span> PCB/schematic</div>
        <div><span className="kbd">Tab</span> cycle windows</div>
        <div><span className="kbd">Esc</span> close / pause</div>
      </div>
    </div>
  );
}

const SLOTS: ProbeSlot[] = ['dmm+', 'dmm-', 'ch1', 'ch2', 'ch3', 'ch4', ...Array.from({ length: 16 }, (_, i) => `la${i}` as ProbeSlot)];

function Workbench() {
  const run = useGame((s) => s.run)!;
  const view = useGame((s) => s.view);
  const setView = useGame((s) => s.setView);
  const setBoard = useGame((s) => s.setActiveBoard);
  const active = useGame((s) => s.activeProbe);
  const setActive = useGame((s) => s.setActiveProbe);
  const probes = useGame((s) => s.probes);
  const board = run.mission.boards[run.activeBoard];
  const avail = (slot: ProbeSlot) => (slot.startsWith('dmm') ? run.loadout.includes('dmm') : slot.startsWith('ch') ? run.loadout.includes('scope') : run.loadout.includes('la'));
  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0">
      <div className="h-9 flex items-center gap-1 px-2 border-b border-[#232a32] bg-[#111418] text-[11px]">
        {run.mission.boards.map((b, i) => (
          <button key={b.id} className={`btn h-7 ${i === run.activeBoard ? 'btn-on' : ''}`} onClick={() => setBoard(i)} title={b.name}>{run.mission.boards.length > 1 ? `Board ${String.fromCharCode(65 + i)}` : b.name.split('"')[0].trim()}</button>
        ))}
        <div className="w-px h-5 bg-[#2a313a] mx-1" />
        <button className={`btn h-7 ${view.mode === 'pcb' ? 'btn-on' : ''}`} onClick={() => setView({ mode: 'pcb' })}>PCB</button>
        <button className={`btn h-7 ${view.mode === 'schematic' ? 'btn-on' : ''}`} onClick={() => setView({ mode: 'schematic' })}>Schematic</button>
        {view.mode === 'pcb' && (
          <>
            <div className="w-px h-5 bg-[#2a313a] mx-1" />
            <span className="label">Layers</span>
            {(['top', ...board.layers.filter((l) => l === 'in1' || l === 'in2'), 'bottom', 'silk', 'comps'] as string[]).map((l) => (
              <button key={l} className={`btn h-6 px-1.5 ${view.layers[l] ? 'btn-on' : ''}`} onClick={() => setView({ layers: { ...view.layers, [l]: !view.layers[l] } })}>{l}</button>
            ))}
            <div className="w-px h-5 bg-[#2a313a] mx-1" />
            <button className="btn h-6 px-2" onClick={() => setView({ zoom: Math.min(12, view.zoom * 1.3) })}>+</button>
            <button className="btn h-6 px-2" onClick={() => setView({ zoom: Math.max(0.6, view.zoom / 1.3) })}>−</button>
            <button className="btn h-6 px-2" onClick={() => setView({ zoom: 1, panX: 0, panY: 0 })}>Fit</button>
          </>
        )}
        <div className="ml-auto flex items-center gap-1">
          <span className="label">Active probe</span>
          <select className="field h-7 seg" value={active} onChange={(e) => setActive(e.target.value as ProbeSlot)} style={{ color: probeColor(active) }}>
            {SLOTS.filter(avail).map((s) => <option key={s} value={s} style={{ color: probeColor(s) }}>{s === 'dmm+' ? 'DMM RED (+)' : s === 'dmm-' ? 'DMM COM (−)' : s.toUpperCase()}{probes[s] ? ` → ${probes[s]!.ref}.${probes[s]!.pad}` : ''}</option>)}
          </select>
        </div>
      </div>
      <div className="flex-1 relative min-h-0 grid-bg">
        {view.mode === 'pcb' ? <PcbView boardIdx={run.activeBoard} /> : <SchematicView board={board} />}
        <Inspector />
        <Tutorial />
      </div>
    </div>
  );
}

function Inspector() {
  const run = useGame((s) => s.run)!;
  const select = useGame((s) => s.select);
  const openQrh = useGame((s) => s.openQrh);
  const openTool = useGame((s) => s.openTool);
  const setMicro = useGame((s) => s.setMicro);
  const setProbe = useGame((s) => s.setProbe);
  const active = useGame((s) => s.activeProbe);
  const board = run.mission.boards[run.activeBoard];
  const c = board.components.find((x) => x.ref === run.selected);
  if (!c) return null;
  const unknown = c.manufacturer === 'unknown';
  const ground = board.faults.some((f) => f.ref === c.ref && f.kind === 'marking_removed');
  const bands = c.footprint === 'axial' && c.sim.t === 'R' ? colorBands(c.sim.r) : null;
  return (
    <div className="absolute left-2 bottom-2 w-[330px] panel shadow-xl shadow-black/60 text-[11.5px]" onClick={(e) => e.stopPropagation()}>
      <div className="panel-h"><span className="text-cyan-300 font-semibold">{c.ref} · {c.kind}</span><button onClick={() => select(null)} className="text-slate-500 hover:text-slate-200">✕</button></div>
      <div className="p-2 space-y-1">
        <div className="text-slate-200">{c.description}</div>
        <div className="grid grid-cols-[84px_1fr] gap-x-2 seg text-[11px]">
          <span className="text-slate-500">Part</span><span>{unknown ? 'unknown' : `${c.manufacturer} ${c.partNumber}`}</span>
          <span className="text-slate-500">Package</span><span>{c.footprint.toUpperCase()} · {c.pads.length} pads</span>
          <span className="text-slate-500">BOM</span><span>{c.doc?.hideValue ? '(value redacted)' : c.bom}</span>
          <span className="text-slate-500">Marking</span><span className="whitespace-pre-line">{ground ? '(ground off)' : bands ? bands.names.join(' · ') : c.marking || '(none)'}</span>
        </div>
        {bands && <div className="flex gap-0.5 items-center"><span className="text-slate-500 text-[10px] mr-1">bands</span>{bands.colors.map((col, i) => <span key={i} className="w-5 h-3 border border-black/50" style={{ background: col }} />)}</div>}
        <div className="flex flex-wrap gap-1 pt-1">
          {c.qrh && <button className="btn h-6" onClick={() => { openQrh(c.qrh!); openTool('qrh'); }}>QRH / datasheet</button>}
          {run.loadout.includes('micro') && <button className="btn h-6" onClick={() => { setMicro({ ref: c.ref, pad: -1, mag: 25 }); openTool('micro'); }}>Microscope</button>}
        </div>
        {c.pads.filter((p) => !p.hidden).length <= 32 && (
          <div>
            <div className="label mt-1">Probe a pin with {active.toUpperCase()}</div>
            <div className="flex flex-wrap gap-0.5 mt-0.5">
              {c.pads.filter((p) => !p.hidden).map((p) => (
                <button key={p.num} className="btn h-5 px-1 text-[10px] seg" title={unknown ? `pin ${p.num}` : p.name} onClick={() => setProbe(active, makeProbe(run.activeBoard, c.ref, p.num))}>{unknown ? p.num : `${p.num}:${p.name}`}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Tutorial() {
  const run = useGame((s) => s.run)!;
  const windows = useGame((s) => s.windows);
  const dmm = useGame((s) => s.dmm);
  const [hidden, setHidden] = useState(false);
  const reached = useRef<{ id: string; cur: number }>({ id: '', cur: 0 });
  const steps = run.mission.tutorial;
  if (!steps) return null;
  const probe = {
    selected: run.selected, openTools: Object.entries(windows).filter(([, w]) => w?.open).map(([k]) => k as ToolId), dmmMode: dmm.mode, events: run.events,
    power: run.power[0], answered: Object.entries(run.answers).filter(([, a]) => a.locked).map(([k]) => k),
  };
  // progress is monotonic: a completed step stays completed
  if (reached.current.id !== run.mission.id) reached.current = { id: run.mission.id, cur: 0 };
  let cur = reached.current.cur;
  while (cur < steps.length && steps[cur].done(probe)) cur++;
  reached.current.cur = cur;
  if (hidden) return <button className="absolute right-2 top-2 btn btn-amber" onClick={() => setHidden(false)}>Tutorial ({cur}/{steps.length})</button>;
  return (
    <div className="absolute right-2 top-2 w-[300px] panel shadow-xl shadow-black/60 text-[11.5px] border-amber-700/50">
      <div className="panel-h"><span className="text-amber-300">Guided tutorial · {cur}/{steps.length}</span><button onClick={() => setHidden(true)} className="text-slate-500 hover:text-slate-200">–</button></div>
      <div className="p-2 space-y-1">
        {steps.map((s, i) => (
          <div key={i} className={`flex gap-2 ${i === cur ? 'text-amber-100' : i < cur ? 'text-slate-500 line-through' : 'text-slate-500'}`}>
            <span className="w-4">{i < cur ? '✔' : i === cur ? '▶' : '·'}</span><span className="flex-1">{s.text}</span>
          </div>
        )).slice(Math.max(0, cur - 1), cur + 3)}
        {cur >= steps.length && <div className="text-green-400">Tutorial complete.</div>}
      </div>
    </div>
  );
}

function ObjectiveCard({ o, idx }: { o: Objective; idx: number }) {
  const run = useGame((s) => s.run)!;
  const setAnswer = useGame((s) => s.setAnswer);
  const lock = useGame((s) => s.lockAnswer);
  const useHint = useGame((s) => s.useHint);
  const setLaptop = useGame((s) => s.setLaptop);
  const setPane = useGame((s) => s.setIdePane);
  const a = run.answers[o.id];
  const status = a.locked ? (a.correct ? 'ok' : 'fail') : a.attempts > 0 ? 'retry' : 'open';
  const border = status === 'ok' ? '#166534' : status === 'fail' ? '#7f1d1d' : status === 'retry' ? '#92400e' : '#2a313a';
  return (
    <div className="panel p-2 text-[11.5px]" style={{ borderColor: border }}>
      <div className="flex gap-2">
        <span className="seg text-slate-500">{idx + 1}.</span>
        <div className="flex-1 text-slate-200 leading-snug">{o.prompt}</div>
        <span>{status === 'ok' ? '✔' : status === 'fail' ? '✘' : ''}</span>
      </div>
      {o.kind === 'program' ? (
        <div className="mt-1.5 flex items-center gap-2">
          <span className={a.correct ? 'text-green-400' : 'text-slate-400'}>{a.correct ? 'Verified on target' : a.attempts ? `${a.attempts} failed verification(s)` : 'Not yet verified'}</span>
          {!a.locked && <button className="btn h-6 ml-auto" onClick={() => { setPane(o.challenge!); setLaptop(true, 'ide'); }}>Open IDE</button>}
        </div>
      ) : !a.locked ? (
        <div className="mt-1.5 flex gap-1">
          {o.kind === 'choice' ? (
            <select className="field flex-1 min-w-0" value={a.value} onChange={(e) => setAnswer(o.id, e.target.value)}>
              <option value="">— select —</option>
              {o.options!.map((op) => <option key={op} value={op}>{op}</option>)}
            </select>
          ) : (
            <div className="flex-1 flex items-center gap-1 min-w-0">
              <input className="field flex-1 min-w-0 seg" placeholder={o.kind === 'text' ? 'e.g. 0x3A' : 'value'} value={a.value} onChange={(e) => setAnswer(o.id, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && lock(o.id)} />
              {o.unit && <span className="seg text-slate-400 text-[11px]">{o.unit}</span>}
            </div>
          )}
          <button className="btn btn-amber" disabled={!a.value.trim()} onClick={() => lock(o.id)}>LOCK</button>
        </div>
      ) : (
        <div className="mt-1 seg text-[11px] text-slate-400">Locked: {a.value} {o.unit ?? ''}</div>
      )}
      {status === 'retry' && <div className="text-amber-400 text-[10.5px] mt-1">Incorrect — strike recorded. One attempt left.</div>}
      {!a.locked && o.hints.length > 0 && (
        <div className="mt-1">
          {o.hints.slice(0, a.hintsUsed).map((h, i) => <div key={i} className="text-[10.5px] text-cyan-200/80">💡 {h}</div>)}
          {a.hintsUsed < o.hints.length && <button className="text-[10.5px] text-slate-500 hover:text-amber-300" onClick={() => useHint(o.id)}>Reveal hint ({a.hintsUsed + 1}/{o.hints.length}) · −40 pts</button>}
        </div>
      )}
    </div>
  );
}

function MissionPanel() {
  const run = useGame((s) => s.run)!;
  const togglePower = useGame((s) => s.togglePower);
  const sim = useSim(run.activeBoard);
  const m = run.mission;
  const left = m.timeLimit - run.elapsed;
  const locked = Object.values(run.answers).filter((a) => a.locked).length;
  const board = m.boards[run.activeBoard];
  const psu = board.components.find((c) => c.ref === board.powerRef);
  const supply = board.components.find((c) => c.sim.t === 'PSU' || c.sim.t === 'BAT');
  const vNom = supply && (supply.sim.t === 'PSU' || supply.sim.t === 'BAT') ? supply.sim.v : 0;
  const cur = sim ? sim.supplyCurrent : 0;
  const hazard = ['STABLE', 'ALERT', 'CRITICAL'][Math.min(2, run.strikes)];
  const hazCol = ['#4ade80', '#fbbf24', '#ef4444'][Math.min(2, run.strikes)];
  return (
    <div className="w-[360px] border-l border-[#232a32] bg-[#101317] flex flex-col min-h-0">
      <div className="p-3 border-b border-[#232a32]">
        <div className="flex items-center justify-between">
          <div>
            <div className="label">{m.codename} · Level {m.level} · {m.difficulty}</div>
            <div className="text-[15px] font-semibold text-slate-100">{m.title}</div>
          </div>
          <div className={`seg text-[26px] ${left < 60 ? 'text-red-400' : left < 180 ? 'text-amber-300' : 'text-green-300'}`}>{fmtTime(left)}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-2 text-[11px]">
          <div className="panel p-1.5">
            <div className="label">Containment</div>
            <div className="seg font-semibold" style={{ color: hazCol }}>{hazard}</div>
            <div className="flex gap-1 mt-0.5">{[0, 1, 2].map((i) => <span key={i} className="flex-1 h-1.5 rounded-sm" style={{ background: i < run.strikes ? '#ef4444' : '#24303a' }} />)}</div>
          </div>
          <div className="panel p-1.5">
            <div className="label">{supply?.sim.t === 'BAT' ? 'Battery / switch' : 'Bench PSU'}</div>
            <div className="seg text-[12px]">{run.power[run.activeBoard] ? <span className="text-green-300">{vNom.toFixed(2)} V · {si(Math.max(0, cur), 'A', 3)}</span> : <span className="text-slate-500">OUTPUT OFF</span>}</div>
            <button className={`btn h-6 w-full mt-1 ${run.power[run.activeBoard] ? 'btn-red' : 'btn-primary'}`} onClick={() => togglePower()}>{run.power[run.activeBoard] ? `POWER OFF (${psu?.ref})` : `POWER ON (${psu?.ref})`}</button>
          </div>
        </div>
        <div className="mt-2">
          <div className="flex justify-between label"><span>Investigation progress</span><span>{locked}/{m.objectives.length}</span></div>
          <div className="h-1.5 bg-[#1d242c] rounded-sm mt-0.5"><div className="h-full bg-cyan-500 rounded-sm" style={{ width: `${(locked / m.objectives.length) * 100}%` }} /></div>
        </div>
      </div>
      <div className="flex-1 overflow-auto scroll-thin p-2 space-y-2">
        <div className="label px-1">Objectives</div>
        {m.objectives.map((o, i) => <ObjectiveCard key={o.id} o={o} idx={i} />)}
        <div className="label px-1 pt-2">Diagnostic evidence ({run.evidence.length}/{m.evidence.length})</div>
        <div className="panel p-2 text-[11px] space-y-0.5">
          {m.evidence.filter((e) => run.evidence.includes(e.id)).map((e) => <div key={e.id} className="text-green-300">◆ {e.label}</div>)}
          {m.evidence.length - run.evidence.length > 0 && <div className="text-slate-500">{m.evidence.length - run.evidence.length} item(s) not yet found</div>}
        </div>
        <div className="label px-1 pt-2">Loadout</div>
        <div className="flex flex-wrap gap-1 px-1">{run.loadout.map((t) => <span key={t} className="kbd">{ALL_TOOLS.find((x) => x.id === t)?.name}</span>)}</div>
        <div className="text-[10px] text-slate-600 px-1 pt-2 seg">seed {m.seed} · {board.name} {board.revision}</div>
      </div>
    </div>
  );
}

const LAPTOP_APPS: { id: ToolId; name: string; icon: string }[] = [
  { id: 'scope', name: 'ScopeView', icon: '∿' },
  { id: 'la', name: 'LogicCap', icon: '⎍' },
  { id: 'xray', name: 'AXI Viewer', icon: '☢' },
  { id: 'thermal', name: 'IR Studio', icon: '♨' },
  { id: 'schematic', name: 'Schematics', icon: '⏚' },
  { id: 'qrh', name: 'Datasheets', icon: '☰' },
  { id: 'ide', name: 'BenchScript IDE', icon: '{}' },
  { id: 'notebook', name: 'Notes', icon: '✎' },
];

function Laptop() {
  const run = useGame((s) => s.run)!;
  const laptop = useGame((s) => s.laptop);
  const setLaptop = useGame((s) => s.setLaptop);
  const avail = (id: ToolId) => run.loadout.includes(id) || id === 'qrh' || id === 'notebook' || id === 'schematic';
  const [clock] = useState(() => new Date());
  if (!laptop.open) return null;
  const app = laptop.app;
  const body = (() => {
    switch (app) {
      case 'scope': return <Oscilloscope />;
      case 'la': return <LogicAnalyzer />;
      case 'xray': return <XRay />;
      case 'thermal': return <Thermal />;
      case 'schematic': return <SchematicView board={run.mission.boards[run.activeBoard]} />;
      case 'qrh': return <QrhBrowser />;
      case 'ide': return <Workstation />;
      case 'notebook': return <Notebook />;
      default: return null;
    }
  })();
  return (
    <div className="absolute inset-0 z-[400] bg-black/70 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setLaptop(false); }}>
      <div className="w-full h-full max-w-[1320px] max-h-[860px] flex flex-col rounded-[10px] border-[10px] border-[#1d2126] bg-[#1d2126] shadow-2xl">
        <div className="flex-1 flex flex-col min-h-0 rounded-sm overflow-hidden" style={{ background: 'linear-gradient(135deg,#0f1b24,#0b1016)' }}>
          {app === 'desktop' ? (
            <div className="flex-1 p-6 grid grid-cols-[repeat(auto-fill,96px)] content-start gap-4">
              {LAPTOP_APPS.map((a) => (
                <button key={a.id} disabled={!avail(a.id)} onDoubleClick={() => setLaptop(true, a.id)} onClick={() => setLaptop(true, a.id)} className={`flex flex-col items-center gap-1 p-2 rounded hover:bg-white/5 ${avail(a.id) ? '' : 'opacity-25'}`} title={avail(a.id) ? a.name : 'Hardware not in loadout'}>
                  <span className="w-12 h-12 rounded-md bg-[#1e2a36] border border-[#2d3d4d] flex items-center justify-center seg text-[20px] text-cyan-300">{a.icon}</span>
                  <span className="text-[11px] text-slate-200">{a.name}</span>
                </button>
              ))}
              <div className="col-span-full text-slate-500 text-[11.5px] mt-6 max-w-xl leading-relaxed">
                Bench laptop — USB instruments are connected to the probes on the workbench. Probe placement happens on the workbench (press <span className="kbd">K</span> or Esc to return); instrument settings are shared between the laptop and the bench windows.
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto scroll-thin bg-[#121619]">{body}</div>
          )}
          <div className="h-9 flex items-center gap-1 px-2 bg-[#0a0d10] border-t border-[#20262d]">
            <button className={`btn h-7 ${app === 'desktop' ? 'btn-on' : ''}`} onClick={() => setLaptop(true, 'desktop')}>⊞ Desktop</button>
            {LAPTOP_APPS.filter((a) => avail(a.id)).map((a) => <button key={a.id} className={`btn h-7 ${app === a.id ? 'btn-on' : ''}`} onClick={() => setLaptop(true, a.id)}><span className="seg">{a.icon}</span> {a.name}</button>)}
            <span className="ml-auto seg text-[11px] text-slate-400">{fmtTime(run.mission.timeLimit - run.elapsed)} left · {clock.toLocaleDateString()}</span>
            <button className="btn h-7 btn-amber" onClick={() => setLaptop(false)}>Back to bench (K)</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PauseOverlay() {
  const run = useGame((s) => s.run)!;
  const setPaused = useGame((s) => s.setPaused);
  const restart = useGame((s) => s.restartMission);
  const abort = useGame((s) => s.abortMission);
  const [confirm, setConfirm] = useState<'none' | 'restart' | 'abort'>('none');
  if (!run.paused) return null;
  const allowed = run.mission.allowPause;
  return (
    <div className="absolute inset-0 z-[500] flex items-center justify-center" style={{ background: allowed ? 'rgba(5,7,9,0.94)' : 'rgba(5,7,9,0.6)' }}>
      <div className="panel p-5 w-[360px] text-center">
        <div className="label">Mission menu</div>
        <div className="text-[18px] text-slate-100 font-semibold mt-1">{allowed ? 'PAUSED' : 'Timer still running'}</div>
        {!allowed && <div className="text-amber-300 text-[11.5px] mt-1">This mission does not permit pausing.</div>}
        <div className="flex flex-col gap-2 mt-4">
          <button className="btn btn-primary h-9" onClick={() => setPaused(false)}>Resume</button>
          {confirm === 'restart' ? <button className="btn btn-amber h-9" onClick={restart}>Confirm restart (same seed)</button> : <button className="btn h-9" onClick={() => setConfirm('restart')}>Reset mission…</button>}
          {confirm === 'abort' ? <button className="btn btn-red h-9" onClick={abort}>Confirm abort</button> : <button className="btn h-9" onClick={() => setConfirm('abort')}>Abort mission…</button>}
        </div>
      </div>
    </div>
  );
}

export function Workspace() {
  const run = useGame((s) => s.run);
  const setPaused = useGame((s) => s.setPaused);
  const toggleLaptop = useGame((s) => s.setLaptop);
  const laptop = useGame((s) => s.laptop);
  const report = useGame((s) => s.report);
  const windowsOrder = useMemo(() => ['dmm', 'scope', 'la', 'xray', 'thermal', 'micro', 'qrh', 'schematic', 'notebook'] as ToolId[], []);
  if (!run) return null;
  const failed = run.ended && report && report.outcome !== 'completed' && report.outcome !== 'completed_penalties' && report.outcome !== 'aborted';
  return (
    <div className={`h-full flex flex-col relative ${run.flash === 'wrong' ? 'flash-wrong' : ''}`}>
      <div className="h-11 flex items-center gap-3 px-3 border-b border-[#232a32] bg-[#0d1013]">
        <span className="seg text-[13px] tracking-[0.3em] text-green-400 font-semibold">CIRCUIT BREAKER</span>
        <span className="text-slate-600">|</span>
        <span className="text-[12px] text-slate-300">{run.mission.device.split(':')[0].split('—')[0]}</span>
        <div className="ml-auto flex items-center gap-2">
          <button className={`btn ${laptop.open ? 'btn-on' : ''}`} onClick={() => toggleLaptop(!laptop.open)}>⌨ Laptop <span className="kbd">K</span></button>
          <button className="btn" onClick={() => setPaused(true)}>❚❚ Menu <span className="kbd">Esc</span></button>
        </div>
      </div>
      <div className="flex-1 flex min-h-0 relative">
        <Toolbar />
        <div className="flex-1 flex min-w-0 relative">
          <Workbench />
          <div className="absolute inset-0 pointer-events-none">
            <div className="relative w-full h-full pointer-events-none [&>*]:pointer-events-auto">
              {windowsOrder.map((id) => {
                switch (id) {
                  case 'dmm': return <FloatingWindow key={id} id={id} title="Digital multimeter" width={300}><Multimeter /></FloatingWindow>;
                  case 'scope': return <FloatingWindow key={id} id={id} title="Oscilloscope" width={830} accent="#facc15"><Oscilloscope /></FloatingWindow>;
                  case 'la': return <FloatingWindow key={id} id={id} title="Logic analyser" width={760} accent="#22d3ee"><LogicAnalyzer /></FloatingWindow>;
                  case 'xray': return <FloatingWindow key={id} id={id} title="X-ray inspection (AXI)" width={790} accent="#a78bfa"><XRay /></FloatingWindow>;
                  case 'thermal': return <FloatingWindow key={id} id={id} title="Thermal camera" width={Math.round(run.mission.boards[run.activeBoard].w * 5) + 230} accent="#fb923c"><Thermal /></FloatingWindow>;
                  case 'micro': return <FloatingWindow key={id} id={id} title="Digital microscope" width={680} accent="#e5e7eb"><Microscope /></FloatingWindow>;
                  case 'qrh': return <FloatingWindow key={id} id={id} title="QRH — Quick Reference Handbook" width={820} accent="#fbbf24"><QrhBrowser compact /></FloatingWindow>;
                  case 'schematic': return <FloatingWindow key={id} id={id} title="Schematic viewer" width={760} accent="#93c5fd"><div style={{ height: 520 }}><SchematicView board={run.mission.boards[run.activeBoard]} /></div></FloatingWindow>;
                  case 'notebook': return <FloatingWindow key={id} id={id} title="Mission notebook" width={396} accent="#a3e635"><Notebook /></FloatingWindow>;
                  default: return null;
                }
              })}
            </div>
          </div>
        </div>
        <MissionPanel />
        <Laptop />
      </div>
      <PauseOverlay />
      {failed && (
        <div className="absolute inset-0 z-[600] breach flex items-center justify-center pointer-events-none">
          <div className="text-center">
            <div className="seg text-[34px] text-red-200 tracking-[0.2em] font-semibold">{report!.outcome === 'time_expired' ? 'TIME EXPIRED' : 'CONTAINMENT BREACH'}</div>
            <div className="seg text-red-300 mt-2">simulation terminated — no real hazard was modelled</div>
          </div>
        </div>
      )}
    </div>
  );
}
