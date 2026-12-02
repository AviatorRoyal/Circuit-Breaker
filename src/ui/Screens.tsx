/** Menu, campaign, briefing, equipment, results, statistics, settings and QRH screens. */
import { useState, type ReactNode } from 'react';
import { useGame, ALL_TOOLS } from '../state/store';
import { TEMPLATES } from '../missions';
import type { ToolId } from '../core/types';
import { fmtTime } from '../core/units';
import { randomSeed } from '../core/rng';
import { QrhBrowser } from '../qrh/QrhBrowser';
import { qrhById } from '../qrh/data';

function Shell({ title, children, back = 'menu', wide = false }: { title: string; children: ReactNode; back?: Parameters<ReturnType<typeof useGame.getState>['go']>[0] | null; wide?: boolean }) {
  const go = useGame((s) => s.go);
  return (
    <div className="h-full flex flex-col grid-bg">
      <div className="h-12 flex items-center gap-3 px-4 border-b border-[#232a32] bg-[#0d1013]">
        <span className="seg text-[13px] tracking-[0.3em] text-green-400 font-semibold">CIRCUIT BREAKER</span>
        <span className="text-slate-600">/</span>
        <span className="text-slate-300 text-[13px]">{title}</span>
        {back && <button className="btn ml-auto" onClick={() => go(back)}>← Back</button>}
      </div>
      <div className="flex-1 overflow-auto scroll-thin">
        <div className={`mx-auto p-6 ${wide ? 'max-w-[1200px]' : 'max-w-[980px]'}`}>{children}</div>
      </div>
    </div>
  );
}

export function MainMenu() {
  const go = useGame((s) => s.go);
  const prepare = useGame((s) => s.prepare);
  const progress = useGame((s) => s.progress);
  const [quickLevel, setQuickLevel] = useState(Math.min(progress.unlocked, 7));
  return (
    <div className="h-full flex items-center justify-center grid-bg">
      <div className="w-[560px]">
        <div className="seg text-[11px] tracking-[0.4em] text-slate-500">HARDWARE FORENSICS SIMULATOR</div>
        <h1 className="seg text-[46px] leading-none font-semibold text-green-400 tracking-[0.12em] mt-2">CIRCUIT<br />BREAKER</h1>
        <div className="h-px bg-gradient-to-r from-green-700/60 to-transparent my-5" />
        <div className="flex flex-col gap-2 w-[340px]">
          <button className="btn btn-primary h-10 justify-start px-4 text-[13px]" onClick={() => go('campaign')}>▶ Campaign <span className="ml-auto text-[11px] text-slate-400">level {progress.unlocked}/7 unlocked</span></button>
          <div className="flex gap-1">
            <button className="btn h-10 flex-1 justify-start px-4 text-[13px]" onClick={() => prepare(TEMPLATES[quickLevel - 1].id, randomSeed())}>⚄ Field operation (random)</button>
            <select className="field h-10" value={quickLevel} onChange={(e) => setQuickLevel(Number(e.target.value))}>
              {TEMPLATES.map((t) => <option key={t.id} value={t.level} disabled={t.level > progress.unlocked}>L{t.level}</option>)}
            </select>
          </div>
          <button className="btn h-10 justify-start px-4 text-[13px]" onClick={() => go('qrh')}>☰ Quick Reference Handbook</button>
          <button className="btn h-10 justify-start px-4 text-[13px]" onClick={() => go('stats')}>▤ Player statistics</button>
          <button className="btn h-10 justify-start px-4 text-[13px]" onClick={() => go('settings')}>⚙ Settings & controls</button>
        </div>
        <p className="text-[11px] text-slate-500 mt-6 leading-relaxed max-w-[480px]">
          Every device in this lab is fictional. Hazard states are abstract puzzle mechanics driven by harmless simulated circuits — indicator LEDs, logic, sensors and test loads. No real initiation, trigger or disarming technique is modelled.
        </p>
      </div>
    </div>
  );
}

export function CampaignScreen() {
  const prepare = useGame((s) => s.prepare);
  const progress = useGame((s) => s.progress);
  const [seeds, setSeeds] = useState<Record<string, string>>({});
  return (
    <Shell title="Campaign">
      <div className="space-y-2">
        {TEMPLATES.map((t) => {
          const locked = t.level > progress.unlocked;
          const best = progress.best[t.id];
          return (
            <div key={t.id} className={`panel p-3 flex gap-4 items-start ${locked ? 'opacity-45' : ''}`}>
              <div className="w-14 text-center">
                <div className="seg text-[26px] text-green-400 leading-none">{t.level}</div>
                <div className="label mt-1">level</div>
              </div>
              <div className="flex-1">
                <div className="flex items-baseline gap-2"><span className="text-slate-100 font-semibold text-[14px]">{t.rank}</span><span className="text-slate-500">— “{t.title}”</span></div>
                <div className="text-[11.5px] text-slate-400 mt-1">Teaches: {t.teaches.join(' · ')}</div>
                <div className="text-[11.5px] text-amber-300/80 mt-0.5">Introduces: {t.introduces}</div>
                {best && <div className="text-[11px] text-slate-400 mt-1 seg">best {best.score} pts · grade {best.grade} · seed {best.seed}</div>}
              </div>
              <div className="flex flex-col gap-1 w-[220px]">
                <button className="btn btn-primary" disabled={locked} onClick={() => prepare(t.id, t.level * 1000 + 1)}>Standard mission</button>
                <button className="btn" disabled={locked} onClick={() => prepare(t.id, randomSeed())}>Random variant</button>
                <div className="flex gap-1">
                  <input className="field flex-1 min-w-0 seg" placeholder="seed" disabled={locked} value={seeds[t.id] ?? ''} onChange={(e) => setSeeds({ ...seeds, [t.id]: e.target.value.replace(/\D/g, '') })} />
                  <button className="btn" disabled={locked || !seeds[t.id]} onClick={() => prepare(t.id, Number(seeds[t.id]) >>> 0)}>Load</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-slate-500 mt-3">Complete a level (any completion) to unlock the next. Variants are generated from a seed and validated for solvability before they are offered.</div>
    </Shell>
  );
}

export function BriefingScreen() {
  const pending = useGame((s) => s.pending);
  const go = useGame((s) => s.go);
  const m = pending?.mission;
  return (
    <Shell title="Mission briefing" back="campaign">
      {!m && !pending?.error && <div className="seg text-slate-400 py-20 text-center">Generating mission · simulating circuits · validating solvability…</div>}
      {pending?.error && <div className="text-red-400">Mission generation failed: {pending.error}</div>}
      {m && (
        <div className="grid grid-cols-[1fr_300px] gap-4">
          <div className="space-y-3">
            <div>
              <div className="label">{m.codename} · Level {m.level} · {m.difficulty}</div>
              <h1 className="text-[24px] text-slate-100 font-semibold">{m.title}</h1>
            </div>
            <div className="panel p-3 text-[13px] text-slate-200 leading-relaxed">{m.device}</div>
            {m.briefing.map((p, i) => <p key={i} className="text-[13px] text-slate-300 leading-relaxed">{p}</p>)}
            <div className="panel p-3">
              <div className="label mb-2">Objectives</div>
              <ol className="list-decimal ml-5 space-y-1 text-[12.5px] text-slate-300">{m.objectives.map((o) => <li key={o.id}>{o.prompt}</li>)}</ol>
            </div>
          </div>
          <div className="space-y-3">
            <div className="panel p-3 seg text-[12px] space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Time limit</span><span className="text-amber-300">{fmtTime(m.timeLimit)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Pause</span><span>{m.allowPause ? 'permitted' : 'NOT permitted'}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Boards</span><span>{m.boards.length}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Seed</span><span>{m.seed}</span></div>
            </div>
            <div className="panel p-3">
              <div className="label mb-1">Documentation provided</div>
              <ul className="text-[12px] text-slate-300 list-disc ml-4">{m.docs.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>
            <div className="panel p-3">
              <div className="label mb-1">Concepts</div>
              <div className="flex flex-wrap gap-1">{m.concepts.map((c) => <span key={c} className="kbd">{c}</span>)}</div>
            </div>
            <button className="btn btn-primary h-10 w-full" onClick={() => go('equipment')}>Select equipment →</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

export function EquipmentScreen() {
  const pending = useGame((s) => s.pending);
  const start = useGame((s) => s.startMission);
  const m = pending?.mission;
  const FREE: ToolId[] = ['qrh', 'notebook', 'schematic'];
  const [sel, setSel] = useState<ToolId[]>(() => (m ? m.tools.recommended.filter((t) => !FREE.includes(t)) : []));
  if (!m) return <Shell title="Equipment" back="campaign"><div>No mission loaded.</div></Shell>;
  const paidSlots = m.tools.slots - FREE.filter((f) => m.tools.available.includes(f)).length;
  const slots = Math.max(1, paidSlots);
  const toggle = (t: ToolId) => setSel(sel.includes(t) ? sel.filter((x) => x !== t) : sel.length < slots ? [...sel, t] : sel);
  return (
    <Shell title="Equipment selection" back="briefing">
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="text-[18px] text-slate-100">Bench loadout for “{m.title}”</h2>
        <span className="seg text-[13px] text-amber-300">{sel.length}/{slots} instrument slots</span>
      </div>
      <p className="text-[12px] text-slate-400 mb-3">Bench space is limited. The QRH, notebook and schematic viewer are always available. Instruments you open but do not need cost points; instruments you leave behind cannot be used during the mission.</p>
      <div className="grid grid-cols-2 gap-2">
        {ALL_TOOLS.filter((t) => !FREE.includes(t.id)).map((t) => {
          const avail = m.tools.available.includes(t.id);
          const on = sel.includes(t.id);
          const rec = m.tools.recommended.includes(t.id);
          return (
            <button key={t.id} disabled={!avail} onClick={() => toggle(t.id)} className={`panel p-3 text-left flex gap-3 items-start ${on ? 'border-green-700 bg-[#13201a]' : ''} ${avail ? 'hover:border-[#3d4854]' : 'opacity-35 cursor-not-allowed'}`}>
              <span className={`w-4 h-4 mt-0.5 border rounded-sm ${on ? 'bg-green-500 border-green-400' : 'border-slate-500'}`} />
              <div className="flex-1">
                <div className="text-slate-100 text-[13px]">{t.name} <span className="kbd ml-1">{t.key}</span>{rec && <span className="text-[10px] text-amber-300 ml-2">recommended</span>}</div>
                <div className="text-[11.5px] text-slate-400">{avail ? t.desc : 'Not available for this mission'}</div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="flex justify-end mt-4">
        <button className="btn btn-primary h-10 px-6 text-[13px]" disabled={!sel.length} onClick={() => start([...sel, ...FREE])}>Begin mission — clock starts ▶</button>
      </div>
    </Shell>
  );
}

const OUTCOME: Record<string, [string, string]> = {
  completed: ['MISSION COMPLETED', 'text-green-400'],
  completed_penalties: ['COMPLETED WITH PENALTIES', 'text-amber-300'],
  time_expired: ['TIME EXPIRED', 'text-red-400'],
  diagnostic_failure: ['DIAGNOSTIC FAILURE — 3 STRIKES', 'text-red-400'],
  aborted: ['MISSION ABORTED', 'text-slate-400'],
};

export function ResultsScreen() {
  const r = useGame((s) => s.report);
  const prepare = useGame((s) => s.prepare);
  const go = useGame((s) => s.go);
  const openQrh = useGame((s) => s.openQrh);
  if (!r) return <Shell title="Results"><div>No report.</div></Shell>;
  const [label, cls] = OUTCOME[r.outcome];
  return (
    <Shell title="Post-mission report" wide>
      <div className="flex items-end justify-between">
        <div>
          <div className={`seg text-[24px] font-semibold ${cls}`}>{label}</div>
          <div className="text-slate-300">{r.title} · {r.missionId} · time used {fmtTime(r.timeUsed)} / {fmtTime(r.timeLimit)}</div>
        </div>
        <div className="text-right">
          <div className="seg text-[44px] leading-none text-slate-100">{r.score}</div>
          <div className="seg text-slate-400">points · grade <span className="text-amber-300 text-[18px]">{r.grade}</span></div>
        </div>
      </div>
      <div className="grid grid-cols-[1fr_340px] gap-4 mt-4">
        <div className="space-y-3">
          <div className="panel">
            <div className="panel-h">Objectives</div>
            {r.objectives.map((o) => (
              <div key={o.id} className="p-3 border-b border-[#20262d] text-[12.5px]">
                <div className="flex gap-2"><span className={o.correct ? 'text-green-400' : 'text-red-400'}>{o.correct ? '✔' : o.correct === false ? '✘' : '—'}</span><span className="text-slate-200 flex-1">{o.prompt}</span></div>
                <div className="seg text-[11.5px] mt-1 ml-5 text-slate-400">your answer: <span className="text-slate-200">{o.given || '—'}</span>{o.attempts > 1 ? ` (${o.attempts} attempts)` : ''} · correct: <span className="text-green-300">{o.answer}</span></div>
                <div className="text-[11.5px] mt-1 ml-5 text-slate-400">{o.explanation}</div>
              </div>
            ))}
          </div>
          <div className="panel p-3">
            <div className="label mb-1">Ground truth — faults present on the device</div>
            <ul className="text-[12px] text-slate-300 list-disc ml-4">{r.faults.map((f, i) => <li key={i}>{f}</li>)}</ul>
          </div>
          <div className="panel p-3">
            <div className="label mb-1">Measurements that produced evidence</div>
            {r.usefulMeasurements.length ? <ul className="seg text-[11.5px] text-slate-300 list-disc ml-4">{r.usefulMeasurements.map((m, i) => <li key={i}>{m}</li>)}</ul> : <div className="text-slate-500 text-[12px]">None recorded.</div>}
            <div className="text-[11px] text-slate-500 mt-1">{r.measurementCount} instrument measurements in total.</div>
          </div>
        </div>
        <div className="space-y-3">
          <div className="panel">
            <div className="panel-h">Score breakdown</div>
            <div className="p-2 seg text-[11.5px]">
              {r.lines.map((l, i) => <div key={i} className="flex justify-between py-0.5"><span className="text-slate-300">{l.label}</span><span className={l.points >= 0 ? 'text-green-300' : 'text-red-300'}>{l.points >= 0 ? '+' : ''}{l.points}</span></div>)}
              <div className="flex justify-between pt-1 mt-1 border-t border-[#2a313a]"><span>Total</span><span>{r.score}</span></div>
            </div>
          </div>
          <div className="panel p-3 text-[12px]">
            <div className="label mb-1">Evidence</div>
            {r.evidenceFound.map((e) => <div key={e} className="text-green-300">◆ {e}</div>)}
            {r.evidenceMissed.map((e) => <div key={e} className="text-slate-500">◇ missed: {e}</div>)}
          </div>
          <div className="panel p-3 text-[12px]">
            <div className="label mb-1">Concepts to revise</div>
            {r.revise.length ? <div className="flex flex-wrap gap-1">{r.revise.map((c) => <span key={c} className="kbd">{c}</span>)}</div> : <div className="text-green-300">Nothing flagged — clean run.</div>}
            {r.qrh.length > 0 && <>
              <div className="label mt-2 mb-1">Relevant QRH sections</div>
              {r.qrh.map((q) => <button key={q} className="block text-left text-cyan-300 hover:underline" onClick={() => { openQrh(q); go('qrh'); }}>{qrhById(q)?.title ?? q}</button>)}
            </>}
            {r.unnecessaryTools.length > 0 && <div className="text-amber-300 mt-2">Unnecessary instruments used: {r.unnecessaryTools.join(', ')}</div>}
          </div>
          <div className="flex flex-col gap-1">
            <button className="btn btn-primary h-9" onClick={() => prepare(r.template, r.seed)}>Retry same seed ({r.seed})</button>
            <button className="btn h-9" onClick={() => prepare(r.template, randomSeed())}>New random variant</button>
            <button className="btn h-9" onClick={() => go('campaign')}>Campaign</button>
          </div>
        </div>
      </div>
    </Shell>
  );
}

export function StatsScreen() {
  const p = useGame((s) => s.progress);
  const t = p.totals;
  return (
    <Shell title="Player statistics">
      <div className="grid grid-cols-3 gap-2">
        {[['Missions played', t.missions], ['Completed', t.completed], ['Completion rate', t.missions ? `${Math.round((t.completed / t.missions) * 100)} %` : '—'], ['Measurements', t.measurements], ['Hints used', t.hints], ['Strikes', t.strikes], ['Time on the bench', fmtTime(t.playSeconds)], ['Highest level unlocked', p.unlocked], ['Avg measurements / mission', t.missions ? (t.measurements / t.missions).toFixed(1) : '—']].map(([k, v]) => (
          <div key={k as string} className="panel p-3"><div className="label">{k}</div><div className="seg text-[22px] text-slate-100">{v}</div></div>
        ))}
      </div>
      <div className="panel mt-3">
        <div className="panel-h">Best per level</div>
        <div className="p-2 seg text-[12px]">{TEMPLATES.map((tt) => <div key={tt.id} className="flex justify-between py-0.5"><span>L{tt.level} {tt.rank}</span><span>{p.best[tt.id] ? `${p.best[tt.id].score} (${p.best[tt.id].grade})` : '—'}</span></div>)}</div>
      </div>
      <div className="panel mt-3">
        <div className="panel-h">Recent missions</div>
        <table className="w-full seg text-[11.5px]">
          <thead className="text-slate-500"><tr><th className="text-left p-2">date</th><th className="text-left">mission</th><th className="text-left">outcome</th><th className="text-right">time</th><th className="text-right pr-2">score</th></tr></thead>
          <tbody>{p.history.map((h, i) => <tr key={i} className="border-t border-[#20262d]"><td className="p-2 text-slate-400">{new Date(h.date).toLocaleString()}</td><td>{h.id}</td><td>{h.outcome}</td><td className="text-right">{fmtTime(h.time)}</td><td className="text-right pr-2">{h.score} {h.grade}</td></tr>)}</tbody>
        </table>
        {!p.history.length && <div className="p-3 text-slate-500 text-[12px]">No missions yet.</div>}
      </div>
    </Shell>
  );
}

export function SettingsScreen() {
  const s = useGame((x) => x.settings);
  const upd = useGame((x) => x.updateSettings);
  const reset = useGame((x) => x.resetProgress);
  const [confirm, setConfirm] = useState(false);
  const Toggle = ({ k, label }: { k: 'sound' | 'meterBeep' | 'reducedMotion' | 'showNetNames'; label: string }) => (
    <label className="flex items-center justify-between py-1.5 border-b border-[#20262d]"><span>{label}</span><button className={`btn ${s[k] ? 'btn-on' : ''}`} onClick={() => upd({ [k]: !s[k] })}>{s[k] ? 'ON' : 'OFF'}</button></label>
  );
  const keys: [string, string][] = [['M', 'Multimeter'], ['O', 'Oscilloscope'], ['L', 'Logic analyser'], ['X', 'X-ray'], ['T', 'Thermal camera'], ['I', 'Microscope'], ['H', 'QRH'], ['S', 'Schematic viewer'], ['P', 'Programming workstation'], ['N', 'Notebook'], ['K', 'Laptop'], ['E', 'Toggle board power'], ['V', 'PCB / schematic view'], ['Tab', 'Cycle instrument windows'], ['Space', 'Pause (when permitted)'], ['Esc', 'Close window / mission menu'], ['Left-click pad', 'Place active probe'], ['Right-click pad', 'Place DMM COM probe'], ['Shift-click', 'Select component'], ['Wheel / drag', 'Zoom / pan PCB, X-ray, LA']];
  return (
    <Shell title="Settings & controls">
      <div className="grid grid-cols-2 gap-4">
        <div className="panel p-3 text-[12.5px]">
          <div className="label mb-2">Audio & display</div>
          <Toggle k="sound" label="Sound effects" />
          <label className="flex items-center justify-between py-1.5 border-b border-[#20262d]"><span>Volume</span><input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => upd({ volume: Number(e.target.value) })} /></label>
          <Toggle k="meterBeep" label="Continuity beeper" />
          <Toggle k="showNetNames" label="Show net names on pad hover" />
          <Toggle k="reducedMotion" label="Reduced motion" />
          <div className="mt-4">
            {confirm ? <button className="btn btn-red" onClick={() => { reset(); setConfirm(false); }}>Confirm: erase progress and statistics</button> : <button className="btn" onClick={() => setConfirm(true)}>Reset progress…</button>}
          </div>
        </div>
        <div className="panel p-3 text-[12px]">
          <div className="label mb-2">Controls</div>
          {keys.map(([k, v]) => <div key={k} className="flex justify-between py-0.5 border-b border-[#1d232a]"><span className="kbd">{k}</span><span className="text-slate-300">{v}</span></div>)}
        </div>
      </div>
    </Shell>
  );
}

export function QrhScreen() {
  const prev = useGame((s) => s.prevScreen);
  return (
    <Shell title="Quick Reference Handbook" back={prev === 'results' ? 'results' : 'menu'} wide>
      <div className="panel" style={{ height: 'calc(100vh - 110px)' }}><QrhBrowser /></div>
    </Shell>
  );
}
