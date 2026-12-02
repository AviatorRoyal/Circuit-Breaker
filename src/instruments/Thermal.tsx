/**
 * Thermal camera. Each component heats towards P·θ (from the simulated
 * average power) with a package time constant since power-on; heat spreads
 * into the board as a Gaussian kernel.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../state/store';
import { componentTemps, T_AMBIENT } from '../sim/measure';
import { useSim } from '../ui/hooks';

const IRON: [number, number, number][] = [[0, 0, 10], [40, 0, 90], [120, 0, 140], [190, 30, 100], [230, 80, 30], [250, 150, 0], [255, 215, 60], [255, 255, 220]];
const RAINBOW: [number, number, number][] = [[0, 0, 140], [0, 90, 255], [0, 210, 200], [60, 230, 60], [240, 230, 0], [255, 120, 0], [220, 0, 0]];
const GREY: [number, number, number][] = [[10, 10, 10], [245, 245, 245]];

function cmap(p: [number, number, number][], f: number): [number, number, number] {
  const x = Math.min(0.9999, Math.max(0, f)) * (p.length - 1);
  const i = Math.floor(x), t = x - i;
  const a = p[i], b = p[i + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function Thermal() {
  const run = useGame((s) => s.run)!;
  const th = useGame((s) => s.thermal);
  const set = useGame((s) => s.setThermal);
  const log = useGame((s) => s.log);
  const bi = run.activeBoard;
  const board = run.mission.boards[bi];
  const sim = useSim(bi);
  const onAt = run.powerOnAt[bi];
  const secondsOn = run.power[bi] && onAt !== null ? run.elapsed - onAt : 0;
  const tQuant = Math.floor(secondsOn * 2) / 2;
  const temps = useMemo(() => {
    const t = componentTemps(board, run.power[bi] ? sim : null, tQuant);
    for (const c of board.components) if (c.kind === 'regulator') t[c.ref].t = Math.min(t[c.ref].t, 150); // thermal protection
    for (const k in t) t[k].t = Math.min(t[k].t, 160);
    return t;
  }, [board, sim, tQuant, run.power[bi]]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; t: number } | null>(null);
  const PX = 5; // px per mm
  const W = Math.round(board.w * PX), H = Math.round(board.h * PX);
  const field = useRef<Float32Array>(new Float32Array(0));

  const range = useMemo(() => {
    const vals = Object.values(temps).map((x) => x.t);
    const hi = th.auto ? Math.max(T_AMBIENT + 3, ...vals) : 120;
    const lo = th.auto ? T_AMBIENT - 1 : 20;
    return [lo, hi] as const;
  }, [temps, th.auto]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext('2d')!;
    const img = g.createImageData(W, H);
    const f = new Float32Array(W * H).fill(T_AMBIENT);
    for (const c of board.components) {
      const rise = temps[c.ref].t - T_AMBIENT;
      if (rise < 0.05) continue;
      const sw = c.rot % 180 ? c.h : c.w, sh = c.rot % 180 ? c.w : c.h;
      const sig = Math.max(sw, sh) / 2 + 2.5;
      const x0 = Math.max(0, Math.floor((c.x - 4 * sig) * PX)), x1 = Math.min(W, Math.ceil((c.x + 4 * sig) * PX));
      const y0 = Math.max(0, Math.floor((c.y - 4 * sig) * PX)), y1 = Math.min(H, Math.ceil((c.y + 4 * sig) * PX));
      for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
        const x = px / PX, y = py / PX;
        const inside = Math.abs(x - c.x) <= sw / 2 && Math.abs(y - c.y) <= sh / 2;
        const dx = Math.max(0, Math.abs(x - c.x) - sw / 2), dy = Math.max(0, Math.abs(y - c.y) - sh / 2);
        const v = inside ? rise : rise * 0.75 * Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig));
        const i = py * W + px;
        f[i] = Math.max(f[i], T_AMBIENT + v) + (inside ? 0 : v * 0.05);
      }
    }
    field.current = f;
    const pal = th.palette === 'iron' ? IRON : th.palette === 'rainbow' ? RAINBOW : GREY;
    for (let i = 0; i < W * H; i++) {
      const [r, gg, b] = cmap(pal, (f[i] - range[0]) / (range[1] - range[0]));
      img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // faint edge overlay of component outlines (visible-light registration)
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    for (const c of board.components) {
      const sw = c.rot % 180 ? c.h : c.w, sh = c.rot % 180 ? c.w : c.h;
      g.strokeRect((c.x - sw / 2) * PX, (c.y - sh / 2) * PX, sw * PX, sh * PX);
    }
  }, [temps, range, th.palette, W, H, board]);

  const sorted = board.components.filter((c) => c.kind !== 'testpoint').map((c) => ({ ref: c.ref, ...temps[c.ref] })).sort((a, b) => b.t - a.t).slice(0, 8);
  const pal = th.palette === 'iron' ? IRON : th.palette === 'rainbow' ? RAINBOW : GREY;

  return (
    <div className="flex bg-[#0e1114] p-2 gap-2">
      <div>
        <div className="relative">
          <canvas ref={canvas} width={W} height={H} style={{ width: W, height: H, cursor: 'crosshair' }}
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const px = Math.floor(e.clientX - r.left), py = Math.floor(e.clientY - r.top);
              const t = field.current[py * W + px];
              if (t !== undefined) setHover({ x: px, y: py, t });
            }}
            onMouseLeave={() => setHover(null)} />
          {hover && <div className="absolute pointer-events-none seg text-[11px] text-white bg-black/70 px-1" style={{ left: hover.x + 10, top: hover.y + 10 }}>{hover.t.toFixed(1)} °C</div>}
          <div className="absolute left-1 top-1 seg text-[10px] text-white/80 bg-black/50 px-1">CB-IR 320 · ε 0.95 · {run.power[bi] ? `${secondsOn.toFixed(0)} s powered` : 'board unpowered'}</div>
        </div>
        <div className="flex items-center gap-2 mt-1 seg text-[10px] text-slate-300">
          <span>{range[0].toFixed(1)} °C</span>
          <div className="flex-1 h-2" style={{ background: `linear-gradient(90deg, ${pal.map((c) => `rgb(${c.join(',')})`).join(',')})` }} />
          <span>{range[1].toFixed(1)} °C</span>
        </div>
      </div>
      <div className="w-[190px] flex flex-col gap-2 text-[11px]">
        <div className="flex gap-1">{(['iron', 'rainbow', 'grey'] as const).map((p) => <button key={p} className={`btn h-6 flex-1 ${th.palette === p ? 'btn-on' : ''}`} onClick={() => set({ palette: p })}>{p}</button>)}</div>
        <button className={`btn h-6 ${th.auto ? 'btn-on' : ''}`} onClick={() => set({ auto: !th.auto })}>Range: {th.auto ? 'auto' : '20–120 °C'}</button>
        <button className="btn btn-amber h-7" onClick={() => log({ tool: 'thermal', board: bi, kind: 'capture', nets: [], refs: sorted.slice(0, 3).map((s) => s.ref), value: secondsOn, powered: run.power[bi] })}>Capture radiometric frame</button>
        <div className="panel p-2">
          <div className="label mb-1">Hottest components</div>
          {sorted.map((s) => (
            <div key={s.ref} className="flex justify-between seg text-[11px]"><span>{s.ref}</span><span className={s.t > 60 ? 'text-red-400' : s.t > 35 ? 'text-amber-300' : 'text-slate-300'}>{s.t.toFixed(1)} °C</span></div>
          ))}
        </div>
        <div className="text-[10px] text-slate-500 leading-snug">Temperatures rise exponentially after power-on. Leave the board powered and watch it settle.</div>
      </div>
    </div>
  );
}
