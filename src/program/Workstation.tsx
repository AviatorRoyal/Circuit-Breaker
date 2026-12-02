/**
 * Programming workstation: BenchScript editor with syntax highlighting,
 * run / single-step debugger, waveform comparison against the challenge
 * specification, verification and flashing to the bench MCU.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../state/store';
import { Machine, sampleWave, type RunTrace } from './runtime';
import type { Challenge } from '../core/types';

const KW = /\b(let|const|if|else|while|for|in|loop|fn|return|break|continue|true|false)\b/g;
const BUILTIN = /\b(pin_mode|write|toggle|read|adc_read|pwm|delay_us|delay_ms|micros|millis|print|bit|abs|min|max|floor|round)\b/g;
const CONST = /\b(HIGH|LOW|OUTPUT|INPUT|P[BDC]\d)\b/g;

function highlight(src: string, line: number | null, errLine: number | null) {
  return src.split('\n').map((l, i) => {
    const esc = l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const ci = esc.indexOf('#');
    const code = ci >= 0 ? esc.slice(0, ci) : esc;
    const com = ci >= 0 ? `<span style="color:#6b7f6b">${esc.slice(ci)}</span>` : '';
    let h = code
      .replace(/("[^"]*")/g, '<span style="color:#fca5a5">$1</span>')
      .replace(/\b(0x[0-9a-fA-F]+|0b[01]+|\d+(\.\d+)?)\b/g, '<span style="color:#fcd34d">$1</span>')
      .replace(KW, '<span style="color:#c084fc">$1</span>')
      .replace(BUILTIN, '<span style="color:#67e8f9">$1</span>')
      .replace(CONST, '<span style="color:#86efac">$1</span>');
    h += com;
    const bg = errLine === i + 1 ? 'background:rgba(239,68,68,.25)' : line === i + 1 ? 'background:rgba(34,211,238,.18)' : '';
    return `<div style="${bg};min-height:18px">${h || ' '}</div>`;
  }).join('');
}

function WaveCompare({ tr, ch }: { tr: RunTrace; ch: Challenge }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [span, setSpan] = useState(0.01);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext('2d')!;
    const W = cv.width, H = cv.height;
    g.fillStyle = '#05080a';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(120,150,170,0.15)';
    for (let i = 0; i <= 10; i++) { g.beginPath(); g.moveTo((i * W) / 10, 0); g.lineTo((i * W) / 10, H); g.stroke(); }
    const rows = [...ch.pins.map((p) => ({ label: p, data: sampleWave(tr.pins[p], 0, span / W, W), analog: null as null | number[] }))];
    if (ch.id === 'c2' || ch.id === 'c3') {
      const chn = ch.id === 'c2' ? 0 : 1;
      rows.unshift({ label: `ADC${chn}`, data: new Uint8Array(W), analog: Array.from({ length: W }, (_, i) => ch.adc(chn, (i * span) / W)) });
    }
    const rh = H / rows.length;
    rows.forEach((r, k) => {
      const y0 = k * rh;
      g.fillStyle = '#94a3b8';
      g.font = '10px JetBrains Mono';
      g.fillText(r.label, 4, y0 + 12);
      g.strokeStyle = r.analog ? '#facc15' : '#22d3ee';
      g.beginPath();
      for (let x = 0; x < W; x++) {
        const y = r.analog ? y0 + rh - 4 - (r.analog[x] / 5) * (rh - 10) : y0 + (r.data[x] ? 8 : rh - 6);
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    });
    g.fillStyle = '#64748b';
    g.fillText(`0 … ${(span * 1e3).toFixed(1)} ms`, W - 90, H - 4);
  });
  return (
    <div>
      <canvas ref={ref} width={520} height={150} className="border border-[#24303a] w-full" />
      <div className="flex gap-1 mt-1">{[0.002, 0.005, 0.01, 0.02, 0.04].map((s) => <button key={s} className={`btn h-6 ${span === s ? 'btn-on' : ''}`} onClick={() => setSpan(s)}>{s * 1e3} ms</button>)}</div>
    </div>
  );
}

export function Workstation() {
  const run = useGame((s) => s.run)!;
  const pane = useGame((s) => s.idePane);
  const setPane = useGame((s) => s.setIdePane);
  const setCode = useGame((s) => s.setCode);
  const setResult = useGame((s) => s.setProgResult);
  const flash = useGame((s) => s.flashFirmware);
  const openQrh = useGame((s) => s.openQrh);
  const setLaptop = useGame((s) => s.setLaptop);
  const chs = run.mission.challenges ?? [];
  const ch = chs.find((c) => c.id === pane) ?? chs[0];
  const [trace, setTrace] = useState<RunTrace | null>(null);
  const [msg, setMsg] = useState('');
  const stepper = useRef<Machine | null>(null);
  const [stepLine, setStepLine] = useState<number | null>(null);
  const [stepVars, setStepVars] = useState<Record<string, number>>({});
  const taRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLDivElement>(null);

  const code = ch ? run.code[ch.id] ?? ch.starter : '';
  const err = trace?.error?.line ?? null;
  const html = useMemo(() => highlight(code, stepLine, err), [code, stepLine, err]);
  if (!ch) {
    return <div className="p-6 text-slate-400">No programmable target on this mission's boards. The workstation is available from Level 5.</div>;
  }
  const result = run.progResults[ch.id];
  const obj = run.mission.objectives.find((o) => o.challenge === ch.id);
  const locked = obj ? run.answers[obj.id]?.locked : false;

  const runIt = (submit: boolean) => {
    stepper.current = null;
    setStepLine(null);
    const t0 = performance.now();
    const m = new Machine(code, { adc: ch.adc, vref: 5 }, ch.duration);
    const tr = m.run();
    setTrace(tr);
    const r = ch.evaluate(tr);
    setResult(ch.id, r, submit);
    setMsg(`${submit ? 'Verification' : 'Simulation'} finished in ${(performance.now() - t0).toFixed(0)} ms wall time · ${tr.steps} statements · virtual ${(tr.endTime * 1e3).toFixed(2)} ms`);
  };
  const step = () => {
    if (!stepper.current) {
      stepper.current = new Machine(code, { adc: ch.adc, vref: 5 }, ch.duration);
      if (stepper.current.error) { setTrace(stepper.current.trace()); return; }
    }
    const m = stepper.current;
    const alive = m.step();
    setStepLine(m.line);
    setStepVars(m.trace().vars);
    setMsg(`step ${m.steps} · t = ${(m.t * 1e6).toFixed(1)} µs${alive ? '' : ' · program ended'}`);
    if (!alive) { setTrace(m.trace()); stepper.current = null; }
  };

  return (
    <div className="flex h-full min-h-0 text-[12px]">
      <div className="w-[230px] border-r border-[#262d36] p-2 flex flex-col gap-2 overflow-auto scroll-thin">
        <div className="label">Challenges</div>
        {chs.map((c) => {
          const o = run.mission.objectives.find((x) => x.challenge === c.id);
          const st = o ? run.answers[o.id] : undefined;
          return <button key={c.id} className={`btn justify-start h-auto py-1 text-left ${c.id === ch.id ? 'btn-on' : ''}`} onClick={() => { setPane(c.id); setTrace(null); setMsg(''); stepper.current = null; setStepLine(null); }}>{st?.correct ? '✔ ' : ''}{c.title}</button>;
        })}
        <div className="panel p-2 mt-1">
          <div className="label mb-1">Specification</div>
          <ul className="list-disc ml-4 text-slate-300 leading-snug">{ch.spec.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
        <button className="btn" onClick={() => { openQrh('benchscript'); setLaptop(true, 'qrh'); }}>BenchScript reference</button>
        <button className="btn" onClick={() => { openQrh('p-atmega328p'); setLaptop(true, 'qrh'); }}>ATmega328P datasheet</button>
        <details className="text-slate-400">
          <summary className="cursor-pointer">Hints (free here; objective hints cost points)</summary>
          <ul className="list-disc ml-4 mt-1 seg text-[11px]">{ch.hints.map((h, i) => <li key={i}>{h}</li>)}</ul>
        </details>
      </div>
      <div className="flex-1 flex flex-col min-w-0 p-2 gap-2">
        <div className="flex gap-1 items-center">
          <button className="btn btn-primary" onClick={() => runIt(false)}>▶ Run (simulate)</button>
          <button className="btn" onClick={step}>⤼ Step</button>
          <button className="btn" onClick={() => { stepper.current = null; setStepLine(null); setStepVars({}); setMsg('debugger reset'); }}>⟲ Reset</button>
          <button className="btn btn-amber" onClick={() => setMsg(flash(code) ?? '')}>⇪ Flash to board</button>
          <button className="btn" onClick={() => setCode(ch.id, ch.starter)}>Restore starter</button>
          <button className={`btn ml-auto ${locked ? 'btn-on' : 'btn-primary'}`} disabled={locked} onClick={() => runIt(true)}>{locked ? '✔ Verified' : 'Verify & submit'}</button>
        </div>
        <div className="relative flex-1 min-h-[220px] border border-[#28313b] rounded-sm bg-[#0b0f13] overflow-hidden">
          <div className="absolute inset-0 flex">
            <div className="seg text-[12px] leading-[18px] text-slate-600 text-right pr-2 pt-2 select-none w-9 bg-[#0d1217]">{code.split('\n').map((_, i) => <div key={i}>{i + 1}</div>)}</div>
            <div className="relative flex-1">
              <div ref={preRef} className="absolute inset-0 seg text-[12px] leading-[18px] p-2 whitespace-pre overflow-hidden text-slate-200 pointer-events-none" dangerouslySetInnerHTML={{ __html: html }} />
              <textarea ref={taRef} spellCheck={false} value={code}
                onChange={(e) => { setCode(ch.id, e.target.value); stepper.current = null; setStepLine(null); }}
                onScroll={(e) => { if (preRef.current) { preRef.current.scrollTop = e.currentTarget.scrollTop; preRef.current.scrollLeft = e.currentTarget.scrollLeft; } }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const ta = e.currentTarget, s = ta.selectionStart;
                    const v = code.slice(0, s) + '  ' + code.slice(ta.selectionEnd);
                    setCode(ch.id, v);
                    requestAnimationFrame(() => { ta.selectionStart = ta.selectionEnd = s + 2; });
                  }
                }}
                className="absolute inset-0 seg text-[12px] leading-[18px] p-2 whitespace-pre bg-transparent text-transparent caret-cyan-300 outline-none resize-none overflow-auto" />
            </div>
          </div>
        </div>
        <div className="seg text-[11px] text-slate-400">{msg}</div>
        {trace?.error && <div className="seg text-[11.5px] text-red-300 bg-red-950/40 border border-red-900/50 px-2 py-1">Line {trace.error.line}: {trace.error.msg}</div>}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="label mb-1">Output vs. stimulus</div>
            {trace ? <WaveCompare tr={trace} ch={ch} /> : <div className="text-slate-500 text-[11px] border border-dashed border-[#2a323c] p-4">Run the program to see its pin activity.</div>}
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <div className="panel p-2">
              <div className="label mb-1">Verification {result ? (result.pass ? <span className="text-green-400">PASS</span> : <span className="text-red-400">FAIL</span>) : ''}</div>
              {result ? result.checks.map((c, i) => <div key={i} className="seg text-[11px] flex gap-2"><span className={c.ok ? 'text-green-400' : 'text-red-400'}>{c.ok ? '✔' : '✘'}</span><span className="text-slate-300 flex-1">{c.label}</span><span className="text-slate-500">{c.detail}</span></div>) : <div className="text-slate-500 text-[11px]">No run yet.</div>}
            </div>
            <div className="panel p-2 max-h-28 overflow-auto scroll-thin">
              <div className="label mb-1">Debug: variables {stepLine ? `(line ${stepLine})` : ''}</div>
              <div className="seg text-[11px] text-slate-300">{Object.entries(stepLine ? stepVars : trace?.vars ?? {}).map(([k, v]) => <span key={k} className="mr-3">{k}={v}</span>)}</div>
              {trace?.prints.length ? <div className="seg text-[10.5px] text-emerald-300 mt-1">{trace.prints.slice(-8).map((p, i) => <div key={i}>{p}</div>)}</div> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
