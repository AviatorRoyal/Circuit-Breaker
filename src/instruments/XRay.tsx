/**
 * Automated X-ray inspection. Synthetic radiograph rendered from the board
 * model: copper on every layer, vias, lead frames, solder balls, and the
 * fault list (bridges, voids). Metal absorbs and appears dark.
 */
import { useMemo, useRef, useState } from 'react';
import { useGame } from '../state/store';
import { absPads } from '../pcb/route';
import type { Board, Component } from '../core/types';

function LeadFrame({ c, ink }: { c: Component; ink: (a: number) => string }) {
  // internal structure of packaged parts (lead frame, die, bond wires)
  if (['soic', 'tssop', 'tqfp', 'sot223', 'sot23'].includes(c.footprint)) {
    const dw = Math.min(c.w, c.h) * 0.45;
    return (
      <g>
        <rect x={-dw / 2} y={-dw / 2} width={dw} height={dw} fill={ink(0.55)} />
        {c.pads.map((p) => {
          const ex = Math.sign(p.dx) * Math.min(Math.abs(p.dx), c.w / 2 - 0.3), ey = Math.sign(p.dy) * Math.min(Math.abs(p.dy), c.h / 2 - 0.3);
          const ix = Math.abs(p.dx) > Math.abs(p.dy) && c.footprint === 'tqfp' ? ex * 0.75 : p.dx, iy = Math.abs(p.dy) >= Math.abs(p.dx) || c.footprint !== 'tqfp' ? ey * 0.7 : p.dy;
          return <g key={p.num}><line x1={p.dx} y1={p.dy} x2={ix} y2={iy} stroke={ink(0.75)} strokeWidth={Math.min(p.w, p.h) * 0.6} /><line x1={ix} y1={iy} x2={(ix * dw) / c.w} y2={(iy * dw) / c.h} stroke={ink(0.4)} strokeWidth={0.03} /></g>;
        })}
      </g>
    );
  }
  if (c.footprint === 'r0805' || c.footprint === 'c0805' || c.footprint === 'led0805') {
    return <g><rect x={-c.w / 2} y={-c.h / 2} width={0.5} height={c.h} fill={ink(0.8)} /><rect x={c.w / 2 - 0.5} y={-c.h / 2} width={0.5} height={c.h} fill={ink(0.8)} />{c.footprint === 'c0805' && [0, 1, 2, 3, 4].map((i) => <line key={i} x1={-c.w / 2 + 0.5} x2={c.w / 2 - 0.5} y1={-c.h / 2 + 0.2 + i * 0.2} y2={-c.h / 2 + 0.2 + i * 0.2} stroke={ink(0.3)} strokeWidth={0.05} />)}</g>;
  }
  if (c.footprint === 'bga') {
    return <g><rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill={ink(0.12)} /><rect x={-1.4} y={-1.4} width={2.8} height={2.8} fill={ink(0.18)} /></g>;
  }
  if (c.footprint === 'axial' || c.footprint === 'axial_diode' || c.footprint === 'glass_diode') {
    return <g><line x1={-c.w / 2 - 2} y1={0} x2={c.w / 2 + 2} y2={0} stroke={ink(0.85)} strokeWidth={0.5} /><rect x={-c.w / 2} y={-c.h / 4} width={c.w} height={c.h / 2} fill={ink(0.25)} /></g>;
  }
  if (c.footprint === 'radial') return <g><circle r={c.w / 2 - 0.3} fill="none" stroke={ink(0.45)} strokeWidth={0.3} />{[0.6, 1.2, 1.8, 2.4].map((r) => <circle key={r} r={r} fill="none" stroke={ink(0.25)} strokeWidth={0.08} />)}</g>;
  if (c.footprint === 'crystal') return <g><rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={c.h / 2} fill="none" stroke={ink(0.6)} strokeWidth={0.25} /><rect x={-2.5} y={-0.6} width={5} height={1.2} fill={ink(0.2)} /></g>;
  return null;
}

export function XRay() {
  const run = useGame((s) => s.run)!;
  const xr = useGame((s) => s.xray);
  const set = useGame((s) => s.setXray);
  const log = useGame((s) => s.log);
  const board: Board = run.mission.boards[run.activeBoard];
  const pads = useMemo(() => absPads(board), [board]);
  const [vb, setVb] = useState({ x: -2, y: -2, w: board.w + 4, h: board.h + 4 });
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const contrast = Math.max(0.25, Math.min(1, 1.35 - xr.kv / 120)); // higher kV = less contrast
  const ink = (a: number) => `rgba(18,22,26,${(a * contrast).toFixed(3)})`;
  const layerOpacity = (l: string) => (xr.layer === 'all' ? 0.55 : xr.layer === l ? 0.95 : 0.12);
  const bridges = board.faults.filter((f) => f.kind === 'bridge');

  const focusOn = (ref: string) => {
    const c = board.components.find((x) => x.ref === ref);
    if (!c) return;
    const s = c.footprint === 'bga' ? Math.max(c.w, c.h) * 1.25 + 0.6 : Math.max(c.w, c.h) * 2.2 + 2;
    setVb({ x: c.x - s / 2, y: c.y - s / 2, w: s, h: s });
    set({ focusRef: ref });
    log({ tool: 'xray', board: run.activeBoard, kind: 'inspect', nets: [], refs: [ref] });
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const k = e.deltaY < 0 ? 0.8 : 1.25;
    const w = Math.min(board.w + 4, Math.max(2, vb.w * k)), h = (w * vb.h) / vb.w;
    setVb({ x: vb.x + fx * (vb.w - w), y: vb.y + fy * (vb.h - h), w, h });
  };
  const onDown = (e: React.MouseEvent) => { drag.current = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y, moved: false }; };
  const onMove = (e: React.MouseEvent) => {
    const d = drag.current;
    if (!d) return;
    const r = svg.current!.getBoundingClientRect();
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.moved) setVb({ ...vb, x: d.vx - (dx / r.width) * vb.w, y: d.vy - (dy / r.height) * vb.h });
  };
  const onUp = () => setTimeout(() => (drag.current = null), 0);

  const selBall = xr.ball ? pads.find((p) => `${p.ref}.${p.num}` === xr.ball) : null;
  const voidFrac = xr.ball ? board.voids[xr.ball] ?? 0 : 0;
  const ballR = 0.2;
  const zoomed = vb.w < 20;

  return (
    <div className="flex bg-[#101418]">
      <div className="relative">
        <svg ref={svg} width={560} height={440} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} onWheel={onWheel} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp}
          style={{ background: '#c3c8cd', filter: xr.invert ? 'invert(1)' : undefined, cursor: 'crosshair' }}>
          <defs>
            <filter id="xblur"><feGaussianBlur stdDeviation={xr.layer === 'all' ? 0.05 : 0.25} /></filter>
            <radialGradient id="ballg"><stop offset="0%" stopColor={ink(1)} /><stop offset="85%" stopColor={ink(0.92)} /><stop offset="100%" stopColor={ink(0.55)} /></radialGradient>
          </defs>
          <rect x={0} y={0} width={board.w} height={board.h} fill={ink(0.08)} />
          {(['bottom', 'in2', 'in1', 'top'] as const).map((l) => (
            <g key={l} opacity={layerOpacity(l)} filter={xr.layer !== 'all' && xr.layer !== l ? 'url(#xblur)' : undefined}>
              {l === 'bottom' && <rect x={1} y={1} width={board.w - 2} height={board.h - 2} fill={ink(0.1)} />}
              {board.traces.filter((t) => t.layer === l).map((t, i) => <polyline key={i} points={t.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={ink(0.7)} strokeWidth={t.width} strokeLinecap="round" />)}
            </g>
          ))}
          {board.vias.map((v, i) => <g key={i}><circle cx={v.x} cy={v.y} r={v.dia / 2} fill={ink(0.7)} /><circle cx={v.x} cy={v.y} r={v.drill / 2} fill="#c3c8cd" opacity={0.85} /></g>)}
          {board.components.map((c) => (
            <g key={c.ref} transform={`translate(${c.x},${c.y}) rotate(${c.rot})`} onClick={(e) => { e.stopPropagation(); if (!drag.current?.moved) focusOn(c.ref); }}>
              <LeadFrame c={c} ink={ink} />
              <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="transparent" />
            </g>
          ))}
          {pads.filter((p) => !p.hidden).map((p) => (p.tht
            ? <g key={`${p.ref}.${p.num}`}><circle cx={p.x} cy={p.y} r={p.w / 2} fill={ink(0.8)} /><circle cx={p.x} cy={p.y} r={p.w * 0.22} fill={ink(1)} /></g>
            : <rect key={`${p.ref}.${p.num}`} x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} fill={ink(0.75)} />))}
          {bridges.map((f) => {
            const a = pads.find((p) => p.ref === f.ref && p.num === f.pads![0]);
            const b = pads.find((p) => p.ref === (f.ref2 ?? f.ref) && p.num === f.pads![1]);
            if (!a || !b) return null;
            return <line key={f.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ink(0.95)} strokeWidth={ballR * 1.5} strokeLinecap="round" />;
          })}
          {pads.filter((p) => p.hidden).map((p) => {
            const vf = board.voids[`${p.ref}.${p.num}`] ?? 0;
            const id = `${p.ref}.${p.num}`;
            // deterministic void position inside the ball
            const ang = (p.num.charCodeAt(0) * 37 + Number(p.num.slice(1)) * 53) % 360;
            const vr = ballR * Math.sqrt(vf);
            const off = (ballR - vr) * 0.45;
            return (
              <g key={id} onClick={(e) => { e.stopPropagation(); set({ ball: id }); log({ tool: 'xray', board: run.activeBoard, kind: 'ball', nets: [], refs: [p.ref], detail: p.num }); }} style={{ cursor: 'pointer' }}>
                <circle cx={p.x} cy={p.y} r={ballR} fill="url(#ballg)" />
                {vf > 0 && <circle cx={p.x + off * Math.cos((ang * Math.PI) / 180)} cy={p.y + off * Math.sin((ang * Math.PI) / 180)} r={vr} fill={`rgba(195,200,205,${0.55 + 0.35 * contrast})`} />}
                {xr.ball === id && <circle cx={p.x} cy={p.y} r={ballR + 0.08} fill="none" stroke="#0891b2" strokeWidth={0.05} />}
                {zoomed && <text x={p.x} y={p.y - ballR - 0.08} fontSize={0.16} textAnchor="middle" fill="#1e293b" fontFamily="JetBrains Mono">{p.num}</text>}
              </g>
            );
          })}
        </svg>
        <div className="absolute left-2 bottom-2 seg text-[10px] text-slate-800 bg-white/60 px-1">{xr.kv} kV · FOV {vb.w.toFixed(1)} mm · {xr.layer === 'all' ? 'projection' : `focus ${xr.layer}`}</div>
      </div>
      <div className="w-[210px] p-2 flex flex-col gap-2 text-[11px]">
        <div>
          <div className="label">Tube voltage {xr.kv} kV</div>
          <input type="range" min={40} max={130} value={xr.kv} onChange={(e) => set({ kv: Number(e.target.value) })} className="w-full" />
        </div>
        <div>
          <div className="label mb-1">Focus layer (laminography)</div>
          <div className="grid grid-cols-3 gap-1">
            {(['all', 'top', 'in1', 'in2', 'bottom'] as const).filter((l) => l === 'all' || board.layers.includes(l)).map((l) => (
              <button key={l} className={`btn h-6 ${xr.layer === l ? 'btn-on' : ''}`} onClick={() => set({ layer: l })}>{l}</button>
            ))}
          </div>
        </div>
        <div className="flex gap-1">
          <button className={`btn h-6 flex-1 ${xr.invert ? 'btn-on' : ''}`} onClick={() => set({ invert: !xr.invert })}>Invert</button>
          <button className="btn h-6 flex-1" onClick={() => setVb({ x: -2, y: -2, w: board.w + 4, h: board.h + 4 })}>Fit</button>
        </div>
        <div>
          <div className="label mb-1">Centre on component</div>
          <select className="field w-full h-6" value={xr.focusRef ?? ''} onChange={(e) => focusOn(e.target.value)}>
            <option value="">—</option>
            {board.components.filter((c) => c.kind !== 'testpoint').map((c) => <option key={c.ref} value={c.ref}>{c.ref} ({c.footprint})</option>)}
          </select>
        </div>
        <div className="panel p-2 seg text-[10.5px] leading-snug">
          <div className="label mb-1">Ball analysis</div>
          {selBall ? (
            <>
              <div>Ball <span className="text-cyan-300">{selBall.ref}.{selBall.num}</span></div>
              <div>Diameter ≈ 0.40 mm</div>
              <div>Void area: <span className={voidFrac > 0.25 ? 'text-red-400' : 'text-green-400'}>{(voidFrac * 100).toFixed(1)} %</span> {voidFrac > 0.25 ? '(> 25 % — REJECT)' : '(OK)'}</div>
            </>
          ) : <div className="text-slate-500">Click a BGA ball to measure its void fraction. Zoom with the wheel; drag to pan.</div>}
        </div>
        <div className="text-[10px] text-slate-500 leading-snug">Dark = dense metal (solder, copper). Bridges appear as continuous dark necks between balls. Voids are light spots inside balls.</div>
      </div>
    </div>
  );
}
