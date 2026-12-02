/** Interactive PCB view: zoom, pan, layer toggles, component selection and probing. */
import { useMemo, useRef, useState } from 'react';
import { useGame, makeProbe, probeColor, type ProbeSlot } from '../state/store';
import { absPads, type AbsPad } from './route';
import { ComponentArt, Silk } from './ComponentArt';
import { getSim } from '../sim/measure';
import type { Board } from '../core/types';
import { useRunKey } from '../ui/hooks';

const LAYER_COL: Record<string, string> = { top: 'rgba(196,238,160,0.45)', bottom: 'rgba(110,165,235,0.42)', in1: 'rgba(192,132,252,0.75)', in2: 'rgba(251,146,60,0.75)' };

export function hiddenNets(board: Board): Set<string> {
  const s = new Set<string>();
  for (const c of board.components) for (const n of c.doc?.hideNets ?? []) s.add(n);
  return s;
}

export function PcbView({ boardIdx }: { boardIdx: number }) {
  const run = useGame((s) => s.run)!;
  const view = useGame((s) => s.view);
  const setView = useGame((s) => s.setView);
  const probes = useGame((s) => s.probes);
  const activeProbe = useGame((s) => s.activeProbe);
  const setProbe = useGame((s) => s.setProbe);
  const select = useGame((s) => s.select);
  const showNets = useGame((s) => s.settings.showNetNames);
  const board = run.mission.boards[boardIdx];
  const key = useRunKey(boardIdx);
  const powered = run.power[boardIdx];
  const sim = useMemo(() => (key && powered ? getSim(key) : null), [key?.board.id, powered, key?.fwVersion]);
  const pads = useMemo(() => absPads(board), [board]);
  const hidden = useMemo(() => hiddenNets(board), [board]);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const [hover, setHover] = useState<{ pad: AbsPad; x: number; y: number } | null>(null);

  const W = board.w + 10, H = board.h + 10;
  const vbW = W / view.zoom, vbH = H / view.zoom;
  const vbX = -5 + view.panX, vbY = -5 + view.panY;

  const toMM = (clientX: number, clientY: number) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const r = pt.matrixTransform(m.inverse());
    return { x: r.x, y: r.y };
  };

  const onWheel = (e: React.WheelEvent) => {
    const before = toMM(e.clientX, e.clientY);
    const z = Math.min(12, Math.max(0.6, view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    // keep the point under the cursor fixed
    const fx = (before.x - vbX) / vbW, fy = (before.y - vbY) / vbH;
    const nW = W / z, nH = H / z;
    setView({ zoom: z, panX: before.x - fx * nW + 5, panY: before.y - fy * nH + 5 });
  };

  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    drag.current = { x: e.clientX, y: e.clientY, px: view.panX, py: view.panY, moved: false };
  };
  const onMove = (e: React.MouseEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.moved) {
      const svg = svgRef.current!;
      const scale = vbW / svg.clientWidth;
      const s = Math.max(scale, vbH / svg.clientHeight);
      setView({ panX: d.px - dx * s, panY: d.py - dy * s });
    }
  };
  const onUp = () => {
    setTimeout(() => (drag.current = null), 0);
  };
  const wasDrag = () => drag.current?.moved;

  const placeProbe = (pad: AbsPad, slot: ProbeSlot) => {
    setProbe(slot, makeProbe(boardIdx, pad.ref, pad.num));
  };

  const ledCurrent = (ref: string) => (sim ? sim.current[ref] ?? 0 : 0);
  const probeMarks = Object.entries(probes).filter(([, p]) => p && p.board === boardIdx);
  const sel = run.selected ? board.components.find((c) => c.ref === run.selected) : null;

  const hoverNet = hover && !hover.pad.net.startsWith('NC') && hover.pad.net !== 'GND' ? hover.pad.net : null;

  const netLabel = (pad: AbsPad) => {
    if (pad.net.startsWith('NC')) return 'not connected';
    if (!showNets || hidden.has(pad.net)) return 'net: ?';
    return `net: ${pad.net}`;
  };

  return (
    <div className="relative w-full h-full" onMouseLeave={() => setHover(null)}>
      <svg
        ref={svgRef}
        className="w-full h-full select-none"
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        onWheel={onWheel}
        onMouseDown={onDown}
        onMouseMove={onMove}
        onMouseUp={onUp}
        onClick={() => { if (!wasDrag()) select(null); }}
        onContextMenu={(e) => e.preventDefault()}
        style={{ cursor: drag.current?.moved ? 'grabbing' : 'default' }}
      >
        <defs>
          <pattern id={`hatch-${board.id}`} width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="1" stroke="rgba(120,170,140,0.10)" strokeWidth="0.5" />
          </pattern>
        </defs>
        {/* substrate + solder mask */}
        <rect x={-0.6} y={-0.6} width={board.w + 1.2} height={board.h + 1.2} rx={1.6} fill="#b9a76a" />
        <rect x={0} y={0} width={board.w} height={board.h} rx={1.2} fill={board.maskColor} />
        {/* mounting holes */}
        {[[3, 3], [board.w - 3, 3], [3, board.h - 3], [board.w - 3, board.h - 3]].map(([x, y], i) => (
          <g key={i}><circle cx={x} cy={y} r={1.6} fill="#c9c9bf" /><circle cx={x} cy={y} r={1.1} fill="#0b0d0f" /></g>
        ))}
        {view.layers.bottom && <rect x={1} y={1} width={board.w - 2} height={board.h - 2} rx={1} fill={`url(#hatch-${board.id})`} />}
        {/* GND pour clearance: the pour is cut back around every other-net bottom copper feature */}
        {view.layers.bottom && (
          <g fill={board.maskColor} stroke={board.maskColor} pointerEvents="none">
            {board.traces.filter((t) => t.layer === 'bottom' && t.net !== 'GND').map((t, i) => <polyline key={`c${i}`} points={t.pts.map((p) => p.join(',')).join(' ')} fill="none" strokeWidth={t.width + 0.6} strokeLinecap="round" strokeLinejoin="round" />)}
            {board.vias.filter((v) => v.net !== 'GND').map((v, i) => <circle key={`cv${i}`} cx={v.x} cy={v.y} r={v.dia / 2 + 0.3} stroke="none" />)}
            {pads.filter((p) => p.tht && p.net !== 'GND').map((p) => <circle key={`cp${p.ref}.${p.num}`} cx={p.x} cy={p.y} r={Math.max(p.w, p.h) / 2 + 0.3} stroke="none" />)}
          </g>
        )}
        {(['bottom', 'in2', 'in1', 'top'] as const).map((layer) =>
          view.layers[layer] ? board.traces.filter((t) => t.layer === layer).map((t, i) => (
            <polyline key={`${layer}${i}`} points={t.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={LAYER_COL[layer]} strokeWidth={t.width} strokeLinecap="round" strokeLinejoin="round" />
          )) : null,
        )}
        {/* hovering a pad highlights the copper of its net on the visible outer layers */}
        {hoverNet && board.traces.filter((t) => t.net === hoverNet && (t.layer === 'top' || t.layer === 'bottom') && view.layers[t.layer]).map((t, i) => (
          <polyline key={`hl${i}`} points={t.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#22d3ee" strokeOpacity={0.6} strokeWidth={t.width + 0.15} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
        ))}
        {(board.unrouted ?? []).map((u, i) => (
          <path key={`jw${i}`} d={`M ${u.from[0]} ${u.from[1]} Q ${(u.from[0] + u.to[0]) / 2} ${Math.min(u.from[1], u.to[1]) - 4} ${u.to[0]} ${u.to[1]}`} fill="none" stroke="#3b82f6" strokeWidth={0.45} strokeLinecap="round" pointerEvents="none" />
        ))}
        {board.vias.map((v, i) => (
          <g key={i}><circle cx={v.x} cy={v.y} r={v.dia / 2} fill="rgba(200,200,190,0.55)" /><circle cx={v.x} cy={v.y} r={v.drill / 2} fill="#0b0d0f" /></g>
        ))}
        {/* exposed copper pads */}
        {pads.filter((p) => !p.hidden).map((p) => (
          p.shape === 'round'
            ? <g key={`${p.ref}.${p.num}`}><circle cx={p.x} cy={p.y} r={p.w / 2} fill="#cfcfc4" />{p.tht && <circle cx={p.x} cy={p.y} r={p.w * 0.22} fill="#14110c" />}</g>
            : <g key={`${p.ref}.${p.num}`}><rect x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} fill="#cfcfc4" />{p.tht && <circle cx={p.x} cy={p.y} r={p.w * 0.22} fill="#14110c" />}</g>
        ))}
        {/* silkscreen */}
        {view.layers.silk && (
          <g>
            {board.components.map((c) => (
              <g key={c.ref} transform={`translate(${c.x},${c.y}) rotate(${c.rot})`}><Silk c={c} /></g>
            ))}
            {board.components.map((c) => {
              const ty = c.kind === 'testpoint' ? c.y + 2.4 : c.y - (c.rot === 90 || c.rot === 270 ? c.w : c.h) / 2 - 1.0;
              return <text key={c.ref} x={c.x} y={ty} fontSize={c.kind === 'testpoint' ? 1.2 : 1.3} fill="#e8e8e0" textAnchor="middle" fontFamily="IBM Plex Sans">{c.kind === 'testpoint' ? `${c.ref} ${c.marking}` : c.ref}</text>;
            })}
            {board.silk.map((t, i) => <text key={i} x={t.x} y={t.y} fontSize={t.size} fill="#e8e8e0" fontFamily="IBM Plex Sans" fontWeight={600}>{t.text}</text>)}
          </g>
        )}
        {/* component bodies */}
        {view.layers.comps && board.components.map((c) => (
          <g key={c.ref} transform={`translate(${c.x},${c.y}) rotate(${c.rot})`} onClick={(e) => { e.stopPropagation(); if (!wasDrag()) select(c.ref); }} style={{ cursor: 'pointer' }}>
            <ComponentArt c={c} board={board} ledCurrent={ledCurrent(c.ref)} powered={powered} />
            <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="transparent" />
          </g>
        ))}
        {sel && (
          <rect x={sel.x - (sel.rot % 180 ? sel.h : sel.w) / 2 - 1} y={sel.y - (sel.rot % 180 ? sel.w : sel.h) / 2 - 1} width={(sel.rot % 180 ? sel.h : sel.w) + 2} height={(sel.rot % 180 ? sel.w : sel.h) + 2} fill="none" stroke="#22d3ee" strokeWidth={0.25} strokeDasharray="0.8 0.5" pointerEvents="none" />
        )}
        {/* pad hit targets */}
        {pads.filter((p) => !p.hidden && !p.net.startsWith('NC') || (!p.hidden && p.net.startsWith('NC'))).map((p) => (
          <rect
            key={`h${p.ref}.${p.num}`}
            x={p.x - Math.max(p.w, 0.9) / 2 - 0.15} y={p.y - Math.max(p.h, 0.9) / 2 - 0.15} width={Math.max(p.w, 0.9) + 0.3} height={Math.max(p.h, 0.9) + 0.3}
            fill="transparent"
            stroke={hover?.pad === p ? '#22d3ee' : 'transparent'} strokeWidth={0.18}
            style={{ cursor: 'crosshair' }}
            onMouseEnter={(e) => setHover({ pad: p, x: e.clientX, y: e.clientY })}
            onMouseMove={(e) => setHover({ pad: p, x: e.clientX, y: e.clientY })}
            onClick={(e) => {
              e.stopPropagation();
              if (wasDrag()) return;
              if (e.shiftKey) { select(p.ref); return; }
              placeProbe(p, activeProbe);
            }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); placeProbe(p, 'dmm-'); }}
          />
        ))}
        {/* probes */}
        {probeMarks.map(([slot, pr]) => {
          const pad = pads.find((q) => q.ref === pr!.ref && q.num === pr!.pad);
          if (!pad) return null;
          const col = probeColor(slot);
          const label = slot === 'dmm+' ? '+' : slot === 'dmm-' ? 'COM' : slot.toUpperCase();
          const offs = slot === 'dmm-' ? -1 : 1;
          return (
            <g key={slot} pointerEvents="none">
              <line x1={pad.x} y1={pad.y} x2={pad.x + 2.2 * offs} y2={pad.y - 2.6} stroke={col} strokeWidth={0.35} />
              <circle cx={pad.x} cy={pad.y} r={0.55} fill={col} stroke="#000" strokeWidth={0.1} />
              <rect x={pad.x + 2.2 * offs - 1.6} y={pad.y - 3.9} width={3.2} height={1.5} rx={0.3} fill="#0b0d0f" stroke={col} strokeWidth={0.12} />
              <text x={pad.x + 2.2 * offs} y={pad.y - 2.8} fontSize={0.95} fill={col} textAnchor="middle" fontFamily="JetBrains Mono">{label}</text>
            </g>
          );
        })}
      </svg>
      {hover && (
        <div className="pointer-events-none fixed z-50 px-2 py-1 text-[11px] seg bg-black/90 border border-cyan-700/60 rounded-sm" style={{ left: hover.x + 14, top: hover.y + 12 }}>
          <div className="text-cyan-300">{hover.pad.ref} · pin {hover.pad.num}{board.components.find((c) => c.ref === hover.pad.ref)?.manufacturer === 'unknown' ? '' : ` (${hover.pad.name})`}</div>
          <div className="text-slate-400">{netLabel(hover.pad)}</div>
          <div className="text-slate-500">L-click: {activeProbe.toUpperCase()} probe · R-click: COM · Shift: select</div>
        </div>
      )}
    </div>
  );
}
