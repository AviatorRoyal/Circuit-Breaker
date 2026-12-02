/**
 * Digital microscope. Close-up of one component: markings, orientation and
 * the solder joint on every visible pin. Joint appearance comes from the
 * fault list (open joints look cold/cracked; bridges show solder spanning).
 */
import { useEffect, useMemo } from 'react';
import { useGame } from '../state/store';
import { absPads } from '../pcb/route';
import { ComponentArt, Silk } from '../pcb/ComponentArt';
import { useSim } from '../ui/hooks';

export function Microscope() {
  const run = useGame((s) => s.run)!;
  const mc = useGame((s) => s.micro);
  const set = useGame((s) => s.setMicro);
  const log = useGame((s) => s.log);
  const bi = run.activeBoard;
  const board = run.mission.boards[bi];
  const sim = useSim(bi);
  const ref = mc.ref ?? run.selected ?? board.components.find((c) => c.kind !== 'testpoint')?.ref ?? null;
  const comp = board.components.find((c) => c.ref === ref);
  const pads = useMemo(() => absPads(board), [board]);
  const compPads = pads.filter((p) => p.ref === ref && !p.hidden);
  const pinIdx = Math.min(mc.pad, Math.max(0, compPads.length - 1));
  const focusPad = mc.pad >= 0 ? compPads[pinIdx] : undefined;

  useEffect(() => {
    if (!ref) return;
    log({ tool: 'micro', board: bi, kind: 'inspect', nets: [], refs: [ref], detail: focusPad ? `pin ${focusPad.num}` : undefined });
  }, [ref, focusPad?.num]);

  if (!comp) return <div className="p-4 text-slate-400">Select a component on the board, or choose one below.</div>;

  const openPads = new Set(board.faults.filter((f) => f.kind === 'open_joint' && f.ref === comp.ref).flatMap((f) => f.pads ?? []));
  // field of view (mm) from magnification
  const fov = Math.max(1.2, 60 / mc.mag);
  const cx = focusPad ? focusPad.x : comp.x, cy = focusPad ? focusPad.y : comp.y;
  const side = mc.light === 'side';
  const nearby = board.components.filter((c) => Math.abs(c.x - cx) < fov + 8 && Math.abs(c.y - cy) < fov + 8);

  const padEl = (p: (typeof pads)[number]) => {
            const bad = p.ref === comp.ref && openPads.has(p.num);
            const fillet = bad ? 'url(#grain)' : 'url(#shiny)';
            return (
              <g key={`${p.ref}.${p.num}`} filter="url(#shadow)" opacity={0.92}>
                {p.shape === 'round' ? <circle cx={p.x} cy={p.y} r={p.w / 2} fill={fillet} /> : <rect x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} rx={0.08} fill={fillet} />}
                {p.tht && <circle cx={p.x} cy={p.y} r={p.w * 0.2} fill={bad ? '#55554f' : '#b8bcbf'} />}
                {bad && (
                  <g>
                    <path d={`M ${p.x - p.w * 0.42} ${p.y - p.h * 0.1} q ${p.w * 0.2} ${p.h * 0.25} ${p.w * 0.45} ${p.h * 0.05} t ${p.w * 0.4} ${p.h * 0.1}`} fill="none" stroke="#1d1d1a" strokeWidth={side ? 0.022 : 0.012} opacity={side ? 0.9 : 0.4} />
                    <rect x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} fill="none" stroke="#2b2b27" strokeWidth={0.02} strokeDasharray="0.04 0.03" />
                  </g>
                )}
              </g>
            );
          };
  return (
    <div className="flex bg-[#0f1215]">
      <div className="relative">
        <svg width={460} height={400} viewBox={`${cx - fov / 2} ${cy - (fov * 400) / 460 / 2} ${fov} ${(fov * 400) / 460}`} style={{ background: board.maskColor }}>
          <defs>
            <radialGradient id="shiny" cx="35%" cy="35%"><stop offset="0%" stopColor="#ffffff" /><stop offset="40%" stopColor="#d9dbdc" /><stop offset="100%" stopColor="#8d9195" /></radialGradient>
            <pattern id="grain" width="0.12" height="0.12" patternUnits="userSpaceOnUse"><rect width="0.12" height="0.12" fill="#8e8e86" /><circle cx="0.03" cy="0.04" r="0.025" fill="#6f6f68" /><circle cx="0.09" cy="0.08" r="0.03" fill="#a3a39a" /></pattern>
            <filter id="shadow"><feDropShadow dx={side ? 0.15 : 0} dy={side ? 0.1 : 0} stdDeviation={side ? 0.08 : 0.02} floodOpacity={side ? 0.8 : 0.3} /></filter>
          </defs>
          {board.traces.filter((t) => t.layer === 'top').map((t, i) => <polyline key={i} points={t.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="rgba(170,230,180,0.35)" strokeWidth={t.width} strokeLinecap="round" />)}
          {board.vias.map((v, i) => <g key={i}><circle cx={v.x} cy={v.y} r={v.dia / 2} fill="rgba(200,200,190,0.55)" /><circle cx={v.x} cy={v.y} r={v.drill / 2} fill="#0b0d0f" /></g>)}
          {nearby.map((c) => (
            <g key={c.ref} transform={`translate(${c.x},${c.y}) rotate(${c.rot})`}><Silk c={c} /></g>
          ))}
          {/* through-hole joints sit under the body; SMD fillets wrap over the lead toes */}
          {pads.filter((p) => !p.hidden && p.tht && nearby.some((c) => c.ref === p.ref)).map(padEl)}
          {nearby.map((c) => (
            <g key={c.ref} transform={`translate(${c.x},${c.y}) rotate(${c.rot})`} filter="url(#shadow)">
              <ComponentArt c={c} board={board} ledCurrent={sim?.current[c.ref] ?? 0} powered={run.power[bi]} />
            </g>
          ))}
          {pads.filter((p) => !p.hidden && !p.tht && nearby.some((c) => c.ref === p.ref)).map(padEl)}
          {focusPad && <circle cx={focusPad.x} cy={focusPad.y} r={Math.max(focusPad.w, focusPad.h) * 0.9} fill="none" stroke="#22d3ee" strokeWidth={fov / 300} strokeDasharray={`${fov / 60} ${fov / 90}`} />}
        </svg>
        <div className="absolute left-2 top-2 seg text-[10px] text-white/85 bg-black/50 px-1">{mc.mag}× · FOV {fov.toFixed(1)} mm · {mc.light} light</div>
        <div className="absolute right-2 bottom-2 w-16 h-[3px] bg-white/80" title="scale bar" />
        <div className="absolute right-2 bottom-3 seg text-[9px] text-white/85">{((fov * 64) / 460).toFixed(2)} mm</div>
      </div>
      <div className="w-[200px] p-2 flex flex-col gap-2 text-[11px]">
        <div>
          <div className="label mb-1">Component</div>
          <select className="field w-full h-6" value={ref ?? ''} onChange={(e) => set({ ref: e.target.value, pad: -1 })}>
            {board.components.map((c) => <option key={c.ref} value={c.ref}>{c.ref} — {c.footprint}</option>)}
          </select>
        </div>
        <div>
          <div className="label">Magnification {mc.mag}×</div>
          <input type="range" min={10} max={200} step={5} value={mc.mag} onChange={(e) => set({ mag: Number(e.target.value) })} className="w-full" />
        </div>
        <div className="flex gap-1">{(['ring', 'side'] as const).map((l) => <button key={l} className={`btn h-6 flex-1 ${mc.light === l ? 'btn-on' : ''}`} onClick={() => set({ light: l })}>{l} light</button>)}</div>
        <div>
          <div className="label mb-1">Pin / joint</div>
          <div className="flex gap-1 items-center">
            <button className="btn h-6" onClick={() => set({ pad: Math.max(-1, (mc.pad < 0 ? 0 : pinIdx) - 1), mag: Math.max(mc.mag, 60) })}>◀</button>
            <span className="seg flex-1 text-center">{focusPad ? `pin ${focusPad.num}${comp.manufacturer === 'unknown' ? '' : ` ${focusPad.name}`}` : 'whole part'}</span>
            <button className="btn h-6" onClick={() => set({ pad: mc.pad < 0 ? 0 : Math.min(compPads.length - 1, pinIdx + 1), mag: Math.max(mc.mag, 60) })}>▶</button>
          </div>
          <button className="btn h-6 w-full mt-1" onClick={() => set({ pad: -1, mag: 25 })}>Whole part</button>
        </div>
        {comp.footprint === 'bga' && <div className="text-amber-300 text-[10.5px]">BGA balls are hidden under the package. Only the package edge is visible — use the X-ray system for the joints.</div>}
        <div className="panel p-2 seg text-[10.5px] leading-snug">
          <div className="text-slate-400">Marking</div>
          <div className="text-slate-100 whitespace-pre">{board.faults.some((f) => f.ref === comp.ref && f.kind === 'marking_removed') ? '(ground off — illegible)' : comp.marking || '(none)'}</div>
        </div>
        <div className="text-[10px] text-slate-500 leading-snug">Good joints are smooth and shiny with a concave fillet. Low-angle side light reveals cracks and grainy, dull (cold) joints.</div>
      </div>
    </div>
  );
}
