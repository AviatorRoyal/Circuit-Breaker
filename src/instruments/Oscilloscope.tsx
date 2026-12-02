/**
 * 4-channel digital storage oscilloscope. Displays slices of the transient
 * simulation record of the probed board, with real triggering, 8-bit
 * vertical quantisation, peak-detect rendering, cursors and measurements.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useGame, probeColor, type ProbeSlot } from '../state/store';
import { getSim, trace } from '../sim/measure';
import { seq125, si } from '../core/units';
import type { SimResult } from '../sim/engine';

const TDIVS = seq125(1e-6, 50e-3);
const VDIVS = seq125(5e-3, 10);
const W = 560, H = 400, DIVX = 10, DIVY = 8;

interface ChData { ch: number; data: Float32Array | null; node: string | null; label: string }

function findTrigger(a: Float32Array, from: number, level: number, rising: boolean, lo: number, hi: number) {
  for (let i = Math.max(1, from); i < a.length; i++) {
    if (i < lo || i > hi) continue;
    if (rising ? a[i - 1] < level && a[i] >= level : a[i - 1] > level && a[i] <= level) return i;
  }
  return -1;
}

export function measureWindow(a: Float32Array, i0: number, i1: number, dt: number) {
  let min = Infinity, max = -Infinity, sum = 0;
  const n = Math.max(1, i1 - i0);
  for (let i = i0; i < i1; i++) {
    const v = a[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  const mean = sum / n;
  const mid = (min + max) / 2;
  const rises: number[] = [];
  let hi = 0;
  for (let i = i0 + 1; i < i1; i++) {
    if (a[i - 1] < mid && a[i] >= mid) rises.push(i);
    if (a[i] >= mid) hi++;
  }
  let period = NaN;
  if (max - min > 0.02 && rises.length >= 2) period = ((rises[rises.length - 1] - rises[0]) / (rises.length - 1)) * dt;
  let duty = NaN;
  if (rises.length >= 2) {
    let h = 0;
    for (let i = rises[0]; i < rises[rises.length - 1]; i++) if (a[i] >= mid) h++;
    duty = (h / (rises[rises.length - 1] - rises[0])) * 100;
  }
  void hi;
  return { min, max, mean, vpp: max - min, period, freq: period ? 1 / period : NaN, duty };
}

export function Oscilloscope() {
  const sc = useGame((s) => s.scope);
  const set = useGame((s) => s.setScope);
  const probes = useGame((s) => s.probes);
  const setActive = useGame((s) => s.setActiveProbe);
  const activeProbe = useGame((s) => s.activeProbe);
  const setProbe = useGame((s) => s.setProbe);
  const run = useGame((s) => s.run)!;
  const runKey = useGame((s) => s.runKey);
  const log = useGame((s) => s.log);
  const canvas = useRef<HTMLCanvasElement>(null);

  const slots: ProbeSlot[] = ['ch1', 'ch2', 'ch3', 'ch4'];
  const trigProbe = probes[slots[sc.trigSrc]] ?? slots.map((s) => probes[s]).find(Boolean);
  const boardIdx = trigProbe?.board ?? run.activeBoard;
  const powered = run.power[boardIdx];
  const fwv = run.mission.firmwareTarget?.board === boardIdx ? run.fw.version : 0;
  const simLive: SimResult | null = useMemo(() => {
    const k = runKey(boardIdx);
    return k && k.power ? getSim(k) : null;
  }, [boardIdx, powered, fwv]);
  // STOP freezes the acquisition: the display keeps the last captured record
  const frozen = useRef<SimResult | null>(simLive);
  if (sc.running) frozen.current = simLive;
  const sim = frozen.current;

  const chans: ChData[] = slots.map((s, ch) => {
    const p = probes[s];
    if (!p) return { ch, data: null, node: null, label: '—' };
    if (p.board !== boardIdx) return { ch, data: null, node: p.node, label: `${p.ref}.${p.pad} (other board)` };
    return { ch, data: sim ? trace(sim, p.node) : null, node: p.node, label: `${p.ref}.${p.pad}` };
  });

  const dt = sim?.dt ?? 1e-6;
  const n = sim?.n ?? 0;
  const span = sc.tdiv * DIVX;
  const spanS = Math.round(span / dt);
  const trigData = chans[sc.trigSrc].data;

  // trigger search
  const view = useMemo(() => {
    if (!sim || n < 2) return { start: 0, trig: -1, status: powered ? 'NO DATA' : 'NO SIGNAL — board unpowered' };
    const half = Math.round(spanS / 2), off = Math.round(sc.hpos / dt);
    if (spanS >= n) return { start: 0, trig: -1, status: `Record ${si(sim.duration, 's')} — showing all` };
    const lo = half - off, hi = n - 1 - half - off;
    if (trigData) {
      const from = sc.trigMode === 'single' ? 1 : Math.floor(n * 0.55);
      let i = findTrigger(trigData, from, sc.trigLevel, sc.trigEdge === 'rise', lo, hi);
      if (i < 0 && sc.trigMode !== 'single') i = findTrigger(trigData, Math.floor(n * 0.2), sc.trigLevel, sc.trigEdge === 'rise', lo, hi);
      if (i >= 0) return { start: i - half + off, trig: i, status: sc.trigMode === 'single' ? 'STOP (single)' : "TRIG'D" };
    }
    if (sc.trigMode === 'normal') return { start: -1, trig: -1, status: 'WAIT — no trigger' };
    return { start: Math.max(0, n - spanS), trig: -1, status: sc.trigMode === 'single' ? 'WAIT — no trigger' : 'AUTO (untriggered)' };
  }, [sim, trigData, sc.trigLevel, sc.trigEdge, sc.trigMode, spanS, sc.hpos, n, powered, dt]);

  // measurements on the displayed window
  const meas = chans.map((c) => {
    if (!c.data || !sc.en[c.ch] || view.start < 0) return null;
    const i0 = Math.max(0, view.start), i1 = Math.min(n, view.start + Math.max(spanS, 2));
    const m = measureWindow(c.data, i0, i1, dt);
    if (isNaN(m.period)) {
      const full = measureWindow(c.data, Math.floor(n * 0.5), n, dt);
      if (!isNaN(full.period) && full.period > span) { m.period = full.period; m.freq = full.freq; m.duty = full.duty; }
    }
    return m;
  });

  // log captures
  const logged = useRef(new Set<string>());
  useEffect(() => {
    chans.forEach((c, i) => {
      if (!c.node || !sc.en[i] || !c.data) return;
      const k = `${c.node}|${powered}|${fwv}`;
      if (logged.current.has(k)) return;
      logged.current.add(k);
      const m = meas[i];
      log({ tool: 'scope', board: boardIdx, kind: 'capture', nets: [c.node], refs: [probes[slots[i]]!.ref], value: m?.freq, powered, detail: m && !isNaN(m.freq) ? `${si(m.freq, 'Hz')}, ${si(m.vpp, 'Vpp')}` : 'DC' });
    });
  });

  // draw
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#05080a';
    g.fillRect(0, 0, W, H);
    const dx = W / DIVX, dy = H / DIVY;
    g.strokeStyle = 'rgba(120,150,170,0.18)';
    g.lineWidth = 1;
    for (let i = 0; i <= DIVX; i++) { g.beginPath(); g.moveTo(i * dx + 0.5, 0); g.lineTo(i * dx + 0.5, H); g.stroke(); }
    for (let j = 0; j <= DIVY; j++) { g.beginPath(); g.moveTo(0, j * dy + 0.5); g.lineTo(W, j * dy + 0.5); g.stroke(); }
    g.strokeStyle = 'rgba(150,180,200,0.35)';
    for (let i = 0; i < DIVX * 5; i++) { const x = (i * dx) / 5; g.beginPath(); g.moveTo(x, H / 2 - 3); g.lineTo(x, H / 2 + 3); g.stroke(); }
    for (let j = 0; j < DIVY * 5; j++) { const y = (j * dy) / 5; g.beginPath(); g.moveTo(W / 2 - 3, y); g.lineTo(W / 2 + 3, y); g.stroke(); }
    if (view.start < 0) return;
    chans.forEach((c) => {
      if (!c.data || !sc.en[c.ch]) return;
      const vdiv = sc.vdiv[c.ch];
      const col = probeColor(slots[c.ch]);
      const i0 = view.start;
      const len = spanS >= n ? n : spanS;
      let acMean = 0;
      if (sc.coupling[c.ch] === 'AC') {
        let s = 0;
        const a0 = Math.floor(n * 0.5);
        for (let i = a0; i < n; i++) s += c.data[i];
        acMean = s / Math.max(1, n - a0);
      }
      const lsb = (vdiv * DIVY) / 256; // 8-bit ADC over the screen
      const yOf = (v: number) => H / 2 - ((Math.round((v - acMean) / lsb) * lsb) / vdiv + sc.offset[c.ch]) * dy;
      g.strokeStyle = col;
      g.lineWidth = 1.3;
      g.beginPath();
      const perPx = len / W;
      for (let px = 0; px < W; px++) {
        const a = i0 + Math.floor(px * perPx), b = Math.max(a + 1, i0 + Math.floor((px + 1) * perPx));
        if (a >= n || a < 0) continue;
        let mn = Infinity, mx = -Infinity;
        for (let i = a; i < Math.min(b, n); i++) { const v = c.data[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
        const y1 = yOf(mx), y2 = yOf(mn);
        if (px === 0) g.moveTo(px, y1);
        g.lineTo(px, y1);
        g.lineTo(px, y2);
      }
      g.stroke();
      // ground marker
      g.fillStyle = col;
      const gy = H / 2 - sc.offset[c.ch] * dy;
      g.beginPath(); g.moveTo(0, gy - 5); g.lineTo(8, gy); g.lineTo(0, gy + 5); g.fill();
    });
    // trigger level marker
    if (chans[sc.trigSrc].data) {
      const y = H / 2 - (sc.trigLevel / sc.vdiv[sc.trigSrc] + sc.offset[sc.trigSrc]) * dy;
      g.fillStyle = '#fb923c';
      g.beginPath(); g.moveTo(W, y - 5); g.lineTo(W - 8, y); g.lineTo(W, y + 5); g.fill();
    }
    if (view.trig >= 0) {
      const x = W / 2 - (sc.hpos / span) * W;
      g.fillStyle = '#fb923c';
      g.beginPath(); g.moveTo(x - 5, 0); g.lineTo(x + 5, 0); g.lineTo(x, 7); g.fill();
    }
    if (sc.cursors !== 'off') {
      g.strokeStyle = '#e2e8f0';
      g.setLineDash([4, 3]);
      for (const f of [sc.c1, sc.c2]) {
        g.beginPath();
        if (sc.cursors === 'time') { g.moveTo(f * W, 0); g.lineTo(f * W, H); } else { g.moveTo(0, f * H); g.lineTo(W, f * H); }
        g.stroke();
      }
      g.setLineDash([]);
    }
  });

  const vdivLabel = (v: number) => si(v, 'V');
  const trigVdiv = sc.vdiv[sc.trigSrc];

  const autoset = () => {
    const c = chans.find((x) => x.data && sc.en[x.ch]);
    if (!c || !c.data) return;
    const m = measureWindow(c.data, Math.floor(n * 0.5), n, dt);
    const vdiv = [...VDIVS].find((v) => v * 6 >= Math.max(m.max, Math.abs(m.min), 0.05)) ?? 10;
    const tdiv = !isNaN(m.period) ? ([...TDIVS].find((t) => t * DIVX >= m.period * 2.5) ?? 50e-3) : sc.tdiv;
    const vd = sc.vdiv.slice(); vd[c.ch] = vdiv;
    const off = sc.offset.slice(); off[c.ch] = -3;
    set({ vdiv: vd, offset: off, tdiv, trigSrc: c.ch, trigLevel: Number(((m.max + m.min) / 2).toPrecision(3)), trigMode: 'auto', hpos: 0 });
  };

  const onCanvasDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (sc.cursors === 'off') return;
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const f = sc.cursors === 'time' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    const which = Math.abs(f - sc.c1) < Math.abs(f - sc.c2) ? 'c1' : 'c2';
    const mv = (ev: MouseEvent) => {
      const ff = sc.cursors === 'time' ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
      set({ [which]: Math.min(1, Math.max(0, ff)) } as Partial<typeof sc>);
    };
    mv(e.nativeEvent);
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  };

  const cdt = Math.abs(sc.c2 - sc.c1) * span;
  const cdv = Math.abs(sc.c2 - sc.c1) * DIVY * sc.vdiv[sc.cursorCh];

  return (
    <div className="p-2 flex gap-2 bg-[#15191e]">
      <div>
        <div className="flex justify-between text-[10px] seg px-1 mb-1">
          <span className="text-slate-400">CB-DSO 4204 · 200 MHz · 8-bit</span>
          <span className={view.trig >= 0 ? 'text-green-400' : 'text-amber-400'}>{view.status}</span>
        </div>
        <canvas ref={canvas} width={W} height={H} onMouseDown={onCanvasDown} className="border border-[#24303a] rounded-sm" style={{ width: W, height: H, cursor: sc.cursors === 'off' ? 'default' : sc.cursors === 'time' ? 'ew-resize' : 'ns-resize' }} />
        <div className="flex gap-3 seg text-[10px] px-1 mt-1 text-slate-300">
          <span>{si(sc.tdiv, 's')}/div</span>
          {chans.map((c) => sc.en[c.ch] && <span key={c.ch} style={{ color: probeColor(slots[c.ch]) }}>CH{c.ch + 1} {vdivLabel(sc.vdiv[c.ch])}/{sc.coupling[c.ch]}</span>)}
          <span className="text-orange-400">T CH{sc.trigSrc + 1} {sc.trigEdge === 'rise' ? '↑' : '↓'} {si(sc.trigLevel, 'V')}</span>
        </div>
        <div className="grid grid-cols-2 gap-x-3 mt-1 seg text-[10.5px]">
          {chans.map((c, i) => {
            const m = meas[i];
            if (!sc.en[c.ch] || !c.node) return null;
            return (
              <div key={i} style={{ color: probeColor(slots[i]) }} className="leading-tight">
                CH{i + 1}: {m ? <>f={isNaN(m.freq) ? '—' : si(m.freq, 'Hz', 4)} T={isNaN(m.period) ? '—' : si(m.period, 's', 4)} Vpp={si(m.vpp, 'V', 3)} min={si(m.min, 'V', 3)} max={si(m.max, 'V', 3)} mean={si(m.mean, 'V', 3)} duty={isNaN(m.duty) ? '—' : `${m.duty.toFixed(1)}%`}</> : 'no data'}
              </div>
            );
          })}
        </div>
        {sc.cursors !== 'off' && (
          <div className="seg text-[11px] text-slate-200 mt-1 px-1">
            {sc.cursors === 'time' ? <>Δt = {si(cdt, 's', 4)} · 1/Δt = {cdt > 0 ? si(1 / cdt, 'Hz', 4) : '—'}</> : <>ΔV (CH{sc.cursorCh + 1}) = {si(cdv, 'V', 4)} · C1 = {si((0.5 - sc.c1) * DIVY * sc.vdiv[sc.cursorCh] - sc.offset[sc.cursorCh] * sc.vdiv[sc.cursorCh], 'V', 3)} · C2 = {si((0.5 - sc.c2) * DIVY * sc.vdiv[sc.cursorCh] - sc.offset[sc.cursorCh] * sc.vdiv[sc.cursorCh], 'V', 3)}</>}
          </div>
        )}
      </div>
      <div className="w-[236px] flex flex-col gap-2 text-[11px]">
        <div className="grid grid-cols-2 gap-1">
          <button className={`btn ${sc.running ? 'btn-on' : 'btn-red'}`} onClick={() => set({ running: !sc.running })}>{sc.running ? 'RUN' : 'STOP'}</button>
          <button className="btn btn-amber" onClick={autoset}>AUTOSET</button>
        </div>
        {chans.map((c) => {
          const s = slots[c.ch];
          return (
            <div key={c.ch} className="border border-[#28313b] rounded-sm p-1.5" style={{ borderLeft: `3px solid ${probeColor(s)}` }}>
              <div className="flex items-center gap-1">
                <button className={`btn h-6 px-1.5 ${sc.en[c.ch] ? 'btn-on' : ''}`} onClick={() => { const en = sc.en.slice(); en[c.ch] = !en[c.ch]; set({ en }); }}>CH{c.ch + 1}</button>
                <button className={`btn h-6 px-1.5 flex-1 truncate ${activeProbe === s ? 'btn-amber' : ''}`} title="Select this probe, then click a pad on the board" onClick={() => setActive(s)}>{c.node ? c.label : 'probe…'}</button>
                {c.node && <button className="text-slate-500 hover:text-slate-200 px-1" onClick={() => setProbe(s, null)}>✕</button>}
              </div>
              {sc.en[c.ch] && (
                <div className="flex items-center gap-1 mt-1">
                  <select className="field h-6 w-[74px]" value={sc.vdiv[c.ch]} onChange={(e) => { const v = sc.vdiv.slice(); v[c.ch] = Number(e.target.value); set({ vdiv: v }); }}>
                    {VDIVS.map((v) => <option key={v} value={v}>{vdivLabel(v)}/div</option>)}
                  </select>
                  <button className="btn h-6 px-1" onClick={() => { const cp = sc.coupling.slice(); cp[c.ch] = cp[c.ch] === 'DC' ? 'AC' : 'DC'; set({ coupling: cp }); }}>{sc.coupling[c.ch]}</button>
                  <input type="range" min={-4} max={4} step={0.1} value={sc.offset[c.ch]} title="Vertical position (div)" className="w-[70px]" onChange={(e) => { const o = sc.offset.slice(); o[c.ch] = Number(e.target.value); set({ offset: o }); }} />
                </div>
              )}
            </div>
          );
        })}
        <div className="border border-[#28313b] rounded-sm p-1.5">
          <div className="label mb-1">Horizontal</div>
          <div className="flex gap-1 items-center">
            <select className="field h-6 flex-1" value={sc.tdiv} onChange={(e) => set({ tdiv: Number(e.target.value), hpos: 0 })}>
              {TDIVS.map((t) => <option key={t} value={t}>{si(t, 's')}/div</option>)}
            </select>
            <button className="btn h-6 px-1.5" onClick={() => set({ hpos: 0 })} title="Centre trigger">⌖</button>
          </div>
          <input type="range" className="w-full" min={-5} max={5} step={0.1} value={sc.hpos / sc.tdiv} onChange={(e) => set({ hpos: Number(e.target.value) * sc.tdiv })} title="Horizontal position (div)" />
        </div>
        <div className="border border-[#28313b] rounded-sm p-1.5">
          <div className="label mb-1">Trigger</div>
          <div className="flex gap-1">
            <select className="field h-6" value={sc.trigSrc} onChange={(e) => set({ trigSrc: Number(e.target.value) })}>{slots.map((_, i) => <option key={i} value={i}>CH{i + 1}</option>)}</select>
            <button className="btn h-6 px-1.5" onClick={() => set({ trigEdge: sc.trigEdge === 'rise' ? 'fall' : 'rise' })}>{sc.trigEdge === 'rise' ? '↑ rise' : '↓ fall'}</button>
            <select className="field h-6 flex-1" value={sc.trigMode} onChange={(e) => set({ trigMode: e.target.value as typeof sc.trigMode })}>
              <option value="auto">Auto</option><option value="normal">Normal</option><option value="single">Single</option>
            </select>
          </div>
          <div className="flex items-center gap-1 mt-1">
            <input type="range" className="flex-1" min={(-4 - sc.offset[sc.trigSrc]) * trigVdiv} max={(4 - sc.offset[sc.trigSrc]) * trigVdiv} step={trigVdiv / 25} value={sc.trigLevel} onChange={(e) => set({ trigLevel: Number(Number(e.target.value).toPrecision(3)) })} />
            <input className="field h-6 w-16" value={sc.trigLevel} onChange={(e) => { const v = parseFloat(e.target.value); if (!isNaN(v)) set({ trigLevel: v }); }} />
          </div>
        </div>
        <div className="border border-[#28313b] rounded-sm p-1.5">
          <div className="label mb-1">Cursors</div>
          <div className="flex gap-1">
            {(['off', 'time', 'volt'] as const).map((m) => <button key={m} className={`btn h-6 flex-1 ${sc.cursors === m ? 'btn-on' : ''}`} onClick={() => set({ cursors: m })}>{m === 'off' ? 'Off' : m === 'time' ? 'Δt' : 'ΔV'}</button>)}
            {sc.cursors === 'volt' && <select className="field h-6" value={sc.cursorCh} onChange={(e) => set({ cursorCh: Number(e.target.value) })}>{slots.map((_, i) => <option key={i} value={i}>CH{i + 1}</option>)}</select>}
          </div>
          {sc.cursors !== 'off' && <div className="text-[10px] text-slate-500 mt-1">Drag on the screen to move the nearest cursor.</div>}
        </div>
      </div>
    </div>
  );
}
