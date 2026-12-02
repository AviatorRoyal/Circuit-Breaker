import { useRef, type ReactNode } from 'react';
import { useGame } from '../state/store';
import type { ToolId } from '../core/types';

/** Draggable floating instrument window on the workbench. */
export function FloatingWindow({ id, title, width, children, accent = '#4ade80' }: { id: ToolId; title: string; width: number; children: ReactNode; accent?: string }) {
  const w = useGame((s) => s.windows[id]);
  const close = useGame((s) => s.closeTool);
  const focus = useGame((s) => s.focusTool);
  const move = useGame((s) => s.moveTool);
  const zTop = useGame((s) => s.zTop);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  if (!w?.open) return null;
  const onDown = (e: React.MouseEvent) => {
    e.preventDefault();
    focus(id);
    drag.current = { x: e.clientX, y: e.clientY, ox: w.x, oy: w.y };
    const mv = (ev: MouseEvent) => {
      const d = drag.current!;
      move(id, Math.max(0, d.ox + ev.clientX - d.x), Math.max(0, d.oy + ev.clientY - d.y));
    };
    const up = () => {
      window.removeEventListener('mousemove', mv);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  };
  const top = w.z === zTop;
  return (
    <div className="absolute panel shadow-2xl shadow-black/70 flex flex-col" style={{ left: w.x, top: w.y, width, zIndex: w.z, maxHeight: 'calc(100% - 8px)', borderColor: top ? '#3b4654' : undefined }} onMouseDown={() => focus(id)}>
      <div className="panel-h cursor-move" onMouseDown={onDown} style={{ borderTop: `2px solid ${top ? accent : '#2a313a'}` }}>
        <span className="font-semibold" style={{ color: top ? '#cbd5e1' : undefined }}>{title}</span>
        <button className="text-slate-400 hover:text-red-400 px-1" title="Close (Esc)" onMouseDown={(e) => e.stopPropagation()} onClick={() => close(id)}>✕</button>
      </div>
      <div className="overflow-auto scroll-thin">{children}</div>
    </div>
  );
}
