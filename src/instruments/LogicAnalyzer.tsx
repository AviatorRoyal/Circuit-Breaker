/**
 * 16-channel logic analyser. Samples the probed nodes of the simulation
 * record at the selected rate (1.5 V threshold) and decodes UART/I²C/SPI.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame, LA_COLORS, nextDecoderId, makeProbe, type Decoder, type ProbeSlot } from '../state/store';
import { getSim, trace } from '../sim/measure';
import { decodeI2C, decodeSPI, decodeUART, type Frame } from '../sim/protocols';
import { si } from '../core/units';
import type { SimResult } from '../sim/engine';

const RATES = [2e6, 1e6, 500e3, 250e3, 100e3, 50e3, 20e3, 10e3];
const CW = 720, ROW = 24, LABEL = 120;

export function LogicAnalyzer() {
  const la = useGame((s) => s.la);
  const set = useGame((s) => s.setLA);
  const probes = useGame((s) => s.probes);
  const setActive = useGame((s) => s.setActiveProbe);
  const activeProbe = useGame((s) => s.activeProbe);
  const setProbe = useGame((s) => s.setProbe);
  const run = useGame((s) => s.run)!;
  const runKey = useGame((s) => s.runKey);
  const log = useGame((s) => s.log);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [table, setTable] = useState(true);

  const slots = Array.from({ length: 16 }, (_, i) => `la${i}` as ProbeSlot);
  const first = slots.map((s) => probes[s]).find(Boolean);
  const boardIdx = first?.board ?? run.activeBoard;
  const board = run.mission.boards[boardIdx];
  const powered = run.power[boardIdx];
  const fwv = run.mission.firmwareTarget?.board === boardIdx ? run.fw.version : 0;
  const sim: SimResult | null = useMemo(() => {
    const k = runKey(boardIdx);
    return k && k.power ? getSim(k) : null;
  }, [boardIdx, powered, fwv]);

  const maxRate = sim ? 1 / sim.dt : 1e6;
  const sr = Math.min(la.sampleRate, maxRate);
  const duration = sim?.duration ?? 0.01;
  const N = Math.floor(duration * sr);

  const bits = useMemo(() => slots.map((s) => {
    const p = probes[s];
    if (!p || !sim || p.board !== boardIdx) return null;
    const a = trace(sim, p.node);
    const out = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const j = Math.min(sim.n - 1, Math.round(i / sr / sim.dt));
      out[i] = a[j] > 1.5 ? 1 : 0;
    }
    return out;
  }), [sim, sr, N, probes, boardIdx]);

  const decoded = useMemo(() => la.decoders.map((d) => {
    let frames: Frame[] = [];
    if (d.type === 'uart' && bits[d.ch[0]]) frames = decodeUART(bits[d.ch[0]]!, sr, d.baud);
    if (d.type === 'i2c' && bits[d.ch[0]] && bits[d.ch[1]]) frames = decodeI2C(bits[d.ch[0]]!, bits[d.ch[1]]!);
    if (d.type === 'spi' && bits[d.ch[0]] && bits[d.ch[1]]) frames = decodeSPI(bits[d.ch[0]]!, bits[d.ch[1]]!, d.ch[2] >= 0 ? bits[d.ch[2]] : null, d.mode >> 1, d.mode & 1);
    return { d, frames };
  }), [la.decoders, bits, sr]);

  // event logging: channel sets and decoders
  const lastSet = useRef('');
  useEffect(() => {
    const nets = slots.map((s) => probes[s]).filter((p) => p && p.board === boardIdx).map((p) => p!.node);
    const k = `${nets.join(',')}|${powered}|${fwv}`;
    if (!nets.length || !powered || k === lastSet.current) return;
    lastSet.current = k;
    log({ tool: 'la', board: boardIdx, kind: 'capture', nets, refs: [], powered });
  });
  const lastDec = useRef('');
  useEffect(() => {
    const k = decoded.map((x) => `${x.d.type}${x.d.ch.join(',')}${x.d.baud}:${x.frames.length}`).join('|');
    if (k === lastDec.current) return;
    lastDec.current = k;
    for (const { d, frames } of decoded) {
      if (!frames.length) continue;
      const nets = d.ch.filter((c) => c >= 0).map((c) => probes[slots[c]]?.node).filter(Boolean) as string[];
      log({ tool: 'la', board: boardIdx, kind: 'decode', nets, refs: [d.type], detail: `${d.type} ${frames.length} frames` });
    }
  });

  const shown = slots.map((_, i) => i).filter((i) => la.en[i]);
  const decRows = decoded.length;
  const height = 24 + shown.length * ROW + decRows * 20;
  const t0 = la.start, t1 = la.start + la.span;
  const xOf = (t: number) => LABEL + ((t - t0) / la.span) * (CW - LABEL);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#07090b';
    g.fillRect(0, 0, CW, height);
    // time ruler
    g.fillStyle = '#94a3b8';
    g.font = '10px JetBrains Mono';
    for (let k = 0; k <= 10; k++) {
      const x = LABEL + (k / 10) * (CW - LABEL);
      g.strokeStyle = 'rgba(120,140,160,0.15)';
      g.beginPath(); g.moveTo(x + 0.5, 16); g.lineTo(x + 0.5, height); g.stroke();
      if (k < 10) g.fillText(si(t0 + (k / 10) * la.span, 's', 3), x + 2, 11);
    }
    let y = 24;
    // decoder rows
    decoded.forEach(({ d, frames }) => {
      g.fillStyle = '#cbd5e1';
      g.fillText(`${d.type.toUpperCase()} #${d.id}`, 6, y + 13);
      for (const f of frames) {
        const fa = f.t0 / sr, fb = f.t1 / sr;
        if (fb < t0 || fa > t1) continue;
        const xa = Math.max(LABEL, xOf(fa)), xb = Math.min(CW, Math.max(xa + 3, xOf(fb)));
        const col = f.kind === 'start' || f.kind === 'stop' ? '#fbbf24' : f.kind === 'ack' ? '#4ade80' : f.kind === 'nack' || f.kind === 'error' ? '#f87171' : f.kind === 'addr' ? '#c084fc' : '#38bdf8';
        g.fillStyle = col + '33';
        g.strokeStyle = col;
        g.beginPath(); g.rect(xa, y + 2, xb - xa, 15); g.fill(); g.stroke();
        let lbl = f.label;
        if ((f.kind === 'data' || f.kind === 'byte') && f.value !== undefined) lbl = la.radix === 'hex' ? f.label : la.radix === 'bin' ? f.value.toString(2).padStart(8, '0') : f.value >= 32 && f.value < 127 ? `'${String.fromCharCode(f.value)}'` : f.label;
        g.fillStyle = col;
        if (xb - xa > 18) g.fillText(lbl, xa + 2, y + 13, xb - xa - 3);
      }
      y += 20;
    });
    // digital rows
    for (const i of shown) {
      const b = bits[i];
      const col = LA_COLORS[i];
      const p = probes[slots[i]];
      g.fillStyle = col;
      g.fillText(`D${i} ${p ? `${p.ref}.${p.pad}` : ''}`, 6, y + 15, LABEL - 10);
      g.strokeStyle = 'rgba(100,116,139,0.2)';
      g.beginPath(); g.moveTo(LABEL, y + ROW - 1.5); g.lineTo(CW, y + ROW - 1.5); g.stroke();
      if (b) {
        g.strokeStyle = col;
        g.lineWidth = 1.2;
        g.beginPath();
        const hiY = y + 5, loY = y + ROW - 6;
        const s0 = Math.max(0, Math.floor(t0 * sr)), s1 = Math.min(N - 1, Math.ceil(t1 * sr));
        let prev = b[s0];
        g.moveTo(LABEL, prev ? hiY : loY);
        const step = Math.max(1, Math.floor((s1 - s0) / ((CW - LABEL) * 4)));
        for (let s = s0 + 1; s <= s1; s += step) {
          let v = b[s];
          // keep short glitches visible when decimating
          if (step > 1) for (let q = s - step + 1; q < s; q++) if (b[q] !== prev) { v = b[q]; break; }
          if (v !== prev) {
            const x = xOf(s / sr);
            g.lineTo(x, prev ? hiY : loY);
            g.lineTo(x, v ? hiY : loY);
            prev = v;
          }
        }
        g.lineTo(CW, prev ? hiY : loY);
        g.stroke();
        g.lineWidth = 1;
      }
      y += ROW;
    }
    for (const [c, col] of [[la.cursorA, '#fbbf24'], [la.cursorB, '#22d3ee']] as const) {
      if (c === null || c < t0 || c > t1) continue;
      g.strokeStyle = col;
      g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(xOf(c), 14); g.lineTo(xOf(c), height); g.stroke();
      g.setLineDash([]);
    }
  });

  const onCanvas = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * CW;
    if (x < LABEL) return;
    const t = t0 + ((x - LABEL) / (CW - LABEL)) * la.span;
    if (e.shiftKey || e.button === 2) set({ cursorB: t });
    else set({ cursorA: t });
  };
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * CW;
    const tc = t0 + (Math.max(0, x - LABEL) / (CW - LABEL)) * la.span;
    const span = Math.min(duration, Math.max(20e-6, la.span * (e.deltaY < 0 ? 0.7 : 1.4)));
    const f = (tc - t0) / la.span;
    set({ span, start: Math.max(0, Math.min(duration - span, tc - f * span)) });
  };

  const findTrigger = () => {
    const b = bits[la.trigCh];
    if (!b || la.trigEdge === 'none') return;
    const from = Math.floor((la.start + la.span * 0.1) * sr) + 1;
    for (let i = Math.max(1, from); i < N; i++) {
      const hit = la.trigEdge === 'rise' ? !b[i - 1] && b[i] : b[i - 1] && !b[i];
      if (hit) { set({ start: Math.max(0, i / sr - la.span * 0.1) }); return; }
    }
  };

  const addDecoder = (type: Decoder['type']) => {
    const assigned = slots.map((s, i) => (probes[s] ? i : -1)).filter((i) => i >= 0);
    const ch = type === 'uart' ? [assigned[0] ?? 0] : type === 'i2c' ? [assigned[0] ?? 0, assigned[1] ?? 1] : [assigned[0] ?? 0, assigned[1] ?? 1, -1];
    set({ decoders: [...la.decoders, { id: nextDecoderId(), type, ch, baud: 9600, mode: 0 }] });
  };
  const updDec = (id: number, p: Partial<Decoder>) => set({ decoders: la.decoders.map((d) => (d.id === id ? { ...d, ...p } : d)) });

  const tps = board.components.filter((c) => c.kind === 'testpoint');
  const chSel = (d: Decoder, k: number, allowNone = false) => (
    <select className="field h-6" value={d.ch[k]} onChange={(e) => { const ch = d.ch.slice(); ch[k] = Number(e.target.value); updDec(d.id, { ch }); }}>
      {allowNone && <option value={-1}>none</option>}
      {slots.map((_, i) => <option key={i} value={i}>D{i}</option>)}
    </select>
  );

  return (
    <div className="p-2 bg-[#13171c] text-[11px]">
      <div className="flex flex-wrap items-center gap-1 mb-2">
        <span className="label mr-1">Rate</span>
        <select className="field h-6" value={la.sampleRate} onChange={(e) => set({ sampleRate: Number(e.target.value) })}>
          {RATES.map((r) => <option key={r} value={r}>{si(r, 'S/s')}</option>)}
        </select>
        {la.sampleRate > maxRate && <span className="text-amber-400 seg">limited to {si(maxRate, 'S/s')} by record</span>}
        <span className="label ml-2 mr-1">View</span>
        <button className="btn h-6" onClick={() => set({ span: Math.max(20e-6, la.span / 2) })}>Zoom +</button>
        <button className="btn h-6" onClick={() => { const span = Math.min(duration, la.span * 2); set({ span, start: Math.min(la.start, Math.max(0, duration - span)) }); }}>Zoom −</button>
        <button className="btn h-6" onClick={() => set({ span: duration, start: 0 })}>All</button>
        <span className="label ml-2 mr-1">Trig</span>
        <select className="field h-6" value={la.trigCh} onChange={(e) => set({ trigCh: Number(e.target.value) })}>{slots.map((_, i) => <option key={i} value={i}>D{i}</option>)}</select>
        <select className="field h-6" value={la.trigEdge} onChange={(e) => set({ trigEdge: e.target.value as typeof la.trigEdge })}><option value="none">none</option><option value="rise">↑</option><option value="fall">↓</option></select>
        <button className="btn h-6 btn-amber" onClick={findTrigger} disabled={la.trigEdge === 'none'}>Next trigger ▶</button>
        <span className="label ml-2 mr-1">Radix</span>
        {(['hex', 'bin', 'ascii'] as const).map((r) => <button key={r} className={`btn h-6 ${la.radix === r ? 'btn-on' : ''}`} onClick={() => set({ radix: r })}>{r}</button>)}
      </div>
      <input type="range" className="w-full" min={0} max={Math.max(0, duration - la.span)} step={la.span / 50} value={la.start} onChange={(e) => set({ start: Number(e.target.value) })} />
      {!powered && <div className="text-amber-400 seg my-1">Board unpowered — no activity to capture.</div>}
      <canvas ref={canvas} width={CW} height={height} onMouseDown={onCanvas} onContextMenu={(e) => { e.preventDefault(); onCanvas(e); }} onWheel={onWheel} className="border border-[#24303a] rounded-sm" style={{ width: CW, height }} />
      <div className="flex gap-4 seg text-[11px] mt-1 text-slate-300">
        <span>span {si(la.span, 's')} · {si(sr, 'S/s')} · {N} samples</span>
        <span className="text-amber-300">A {la.cursorA !== null ? si(la.cursorA, 's', 5) : '—'}</span>
        <span className="text-cyan-300">B {la.cursorB !== null ? si(la.cursorB, 's', 5) : '—'}</span>
        {la.cursorA !== null && la.cursorB !== null && <span className="text-slate-100">Δt = {si(Math.abs(la.cursorB - la.cursorA), 's', 4)} · 1/Δt = {si(1 / Math.abs(la.cursorB - la.cursorA || 1e-12), 'Hz', 4)}</span>}
        <span className="text-slate-500">click = A · shift/right-click = B · wheel = zoom</span>
      </div>
      <div className="grid grid-cols-4 gap-1 mt-2">
        {slots.map((s, i) => {
          const p = probes[s];
          return (
            <div key={s} className="flex items-center gap-1 border border-[#252d36] rounded-sm px-1 py-0.5" style={{ borderLeft: `3px solid ${LA_COLORS[i]}` }}>
              <input type="checkbox" checked={la.en[i]} onChange={() => { const en = la.en.slice(); en[i] = !en[i]; set({ en }); }} />
              <button className={`flex-1 text-left truncate seg ${activeProbe === s ? 'text-amber-300' : 'text-slate-300'}`} title="Select, then click a pad" onClick={() => setActive(s)}>D{i}:{p ? `${p.ref}.${p.pad}` : '—'}</button>
              <select className="bg-transparent text-slate-500 w-4" title="Assign a test point" value="" onChange={(e) => { const [ref, pad] = e.target.value.split('|'); if (ref) setProbe(s, makeProbe(run.activeBoard, ref, pad)); }}>
                <option value="" />
                {tps.map((t) => <option key={t.ref} value={`${t.ref}|1`}>{t.ref} {t.marking}</option>)}
              </select>
              {p && <button className="text-slate-500 hover:text-slate-200" onClick={() => setProbe(s, null)}>✕</button>}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-1">
        <span className="label mr-1">Decoders</span>
        <button className="btn h-6" onClick={() => addDecoder('uart')}>+ UART</button>
        <button className="btn h-6" onClick={() => addDecoder('i2c')}>+ I²C</button>
        <button className="btn h-6" onClick={() => addDecoder('spi')}>+ SPI</button>
        <button className="btn h-6 ml-auto" onClick={() => setTable(!table)}>{table ? 'Hide' : 'Show'} table</button>
      </div>
      {la.decoders.map((d) => (
        <div key={d.id} className="flex items-center gap-1 mt-1 seg">
          <span className="w-14 text-slate-300">{d.type.toUpperCase()} #{d.id}</span>
          {d.type === 'uart' && <>RX {chSel(d, 0)} baud <select className="field h-6" value={d.baud} onChange={(e) => updDec(d.id, { baud: Number(e.target.value) })}>{[1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200].map((b) => <option key={b}>{b}</option>)}</select> 8N1</>}
          {d.type === 'i2c' && <>SCL {chSel(d, 0)} SDA {chSel(d, 1)}</>}
          {d.type === 'spi' && <>SCK {chSel(d, 0)} MOSI {chSel(d, 1)} CS {chSel(d, 2, true)} mode <select className="field h-6" value={d.mode} onChange={(e) => updDec(d.id, { mode: Number(e.target.value) })}>{[0, 1, 2, 3].map((m) => <option key={m}>{m}</option>)}</select></>}
          <button className="btn h-6 btn-red ml-auto" onClick={() => set({ decoders: la.decoders.filter((x) => x.id !== d.id) })}>remove</button>
        </div>
      ))}
      {table && decoded.some((x) => x.frames.length) && (
        <div className="mt-2 max-h-40 overflow-auto scroll-thin border border-[#252d36]">
          <table className="w-full seg text-[10.5px]">
            <thead className="sticky top-0 bg-[#171c22] text-slate-400"><tr><th className="text-left px-2">#</th><th className="text-left px-2">time</th><th className="text-left px-2">decoder</th><th className="text-left px-2">field</th><th className="text-left px-2">value</th></tr></thead>
            <tbody>
              {decoded.flatMap(({ d, frames }) => frames.filter((f) => f.kind !== 'ack').map((f, i) => ({ d, f, i }))).sort((a, b) => a.f.t0 - b.f.t0).slice(0, 300).map(({ d, f, i }) => (
                <tr key={`${d.id}-${i}`} className="hover:bg-[#1b222a] cursor-pointer" onClick={() => set({ start: Math.max(0, f.t0 / sr - la.span * 0.2) })}>
                  <td className="px-2 text-slate-500">{i}</td>
                  <td className="px-2">{si(f.t0 / sr, 's', 5)}</td>
                  <td className="px-2">{d.type.toUpperCase()}</td>
                  <td className="px-2 text-slate-400">{f.kind}</td>
                  <td className="px-2 text-sky-300">{f.value !== undefined ? (la.radix === 'bin' ? f.value.toString(2).padStart(8, '0') : la.radix === 'ascii' && f.value >= 32 && f.value < 127 ? `'${String.fromCharCode(f.value)}' (${f.label})` : f.label) : f.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
