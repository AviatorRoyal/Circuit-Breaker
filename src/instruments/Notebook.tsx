import { useGame } from '../state/store';
import { describeEvent } from '../game/scoring';
import { fmtTime } from '../core/units';

/** Mission notebook: free-form notes plus an automatic instrument log. */
export function Notebook() {
  const run = useGame((s) => s.run)!;
  const setNotes = useGame((s) => s.setNotes);
  const events = run.events.filter((e) => e.tool !== 'bench').slice(-60).reverse();
  return (
    <div className="p-2 flex flex-col gap-2 bg-[#14181d]" style={{ width: 380 }}>
      <textarea className="field h-40 py-1 seg text-[12px] resize-y" placeholder="Hypotheses, readings, calculations…" value={run.notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="label">Instrument log (automatic)</div>
      <div className="max-h-56 overflow-auto scroll-thin seg text-[10.5px] text-slate-300 leading-snug">
        {events.length ? events.map((e, i) => (
          <div key={i} className="border-b border-[#20262d] py-0.5"><span className="text-slate-500">{fmtTime(e.t)}</span> {describeEvent(e)}{e.detail && e.tool === 'dmm' ? ` [${e.detail}]` : ''}</div>
        )) : <div className="text-slate-500">No measurements yet.</div>}
      </div>
    </div>
  );
}
