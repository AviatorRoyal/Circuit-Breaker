/** Searchable QRH browser with part cards and verified datasheet links. */
import { useMemo, useState } from 'react';
import { QRH, qrhById, searchQrh, type QrhEntry } from './data';
import { useGame } from '../state/store';

function Body({ text }: { text: string }) {
  // tiny markup: "## " headings, "- " bullets, "| " tables (pre), `code`
  const blocks = text.split('\n');
  const out: JSX.Element[] = [];
  let list: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (list.length) { out.push(<ul key={out.length}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>); list = []; }
    if (table.length) { out.push(<pre key={out.length}>{table.join('\n')}</pre>); table = []; }
  };
  for (const line of blocks) {
    if (line.startsWith('## ')) { flush(); out.push(<h2 key={out.length}>{line.slice(3)}</h2>); }
    else if (line.startsWith('- ')) { if (table.length) flush(); list.push(line.slice(2)); }
    else if (line.startsWith('|')) { if (list.length) flush(); table.push(line); }
    else if (line.trim() === '') flush();
    else { flush(); out.push(<p key={out.length}>{inline(line)}</p>); }
  }
  flush();
  return <div className="qrh-body">{out}</div>;
}

function inline(s: string) {
  const parts = s.split(/(`[^`]+`)/g);
  return parts.map((p, i) => (p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : <span key={i}>{p}</span>));
}

export function PartCard({ e }: { e: QrhEntry }) {
  const p = e.part!;
  return (
    <div className="panel p-3 mt-3 bg-[#11161b]">
      <div className="flex items-baseline justify-between gap-2">
        <div><span className="text-slate-400 text-[11px]">{p.manufacturer}</span> <span className="seg text-amber-300 text-[13px]">{p.partNumber}</span></div>
        <span className="text-[11px] text-slate-400">{p.package}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {p.datasheet ? (
          <a className="btn btn-primary" href={p.datasheet} target="_blank" rel="noopener noreferrer">Open datasheet (PDF) ↗</a>
        ) : <span className="btn btn-red cursor-default">Datasheet link unavailable</span>}
        <span className="text-[10.5px] text-slate-500">{p.linkNote}</span>
      </div>
      {p.datasheet && <div className="seg text-[10px] text-slate-500 mt-1 break-all">{p.datasheet}</div>}
      <div className="grid grid-cols-2 gap-3 mt-3">
        {p.pinout.length > 0 && (
          <div>
            <div className="label mb-1">Pin-out</div>
            <table className="seg text-[11px] w-full">{p.pinout.map(([a, b], i) => <tr key={i} className="border-b border-[#232a32]"><td className="pr-2 text-cyan-300 whitespace-nowrap">{a}</td><td className="text-slate-300">{b}</td></tr>)}</table>
          </div>
        )}
        {p.specs.length > 0 && (
          <div>
            <div className="label mb-1">Key specifications</div>
            <table className="text-[11px] w-full">{p.specs.map(([a, b], i) => <tr key={i} className="border-b border-[#232a32]"><td className="pr-2 text-slate-400">{a}</td><td className="text-slate-200 seg">{b}</td></tr>)}</table>
          </div>
        )}
      </div>
      {p.notes.map((n, i) => <div key={i} className="text-[11px] text-slate-400 mt-2">{n}</div>)}
    </div>
  );
}

export function QrhBrowser({ compact = false }: { compact?: boolean }) {
  const entryId = useGame((s) => s.qrhEntry);
  const openQrh = useGame((s) => s.openQrh);
  const run = useGame((s) => s.run);
  const [q, setQ] = useState('');
  const results = useMemo(() => searchQrh(q), [q]);
  const entry = qrhById(entryId) ?? QRH[0];
  const missionRefs = run?.mission.qrh ?? [];
  const boardParts = run ? [...new Set(run.mission.boards.flatMap((b) => b.components.map((c) => c.qrh).filter(Boolean)))] as string[] : [];
  const cats = ['Component references', 'Technical references', 'Instruments', 'Part datasheets'] as const;

  return (
    <div className="flex h-full min-h-0" style={{ height: compact ? 520 : '100%' }}>
      <div className="w-[230px] border-r border-[#262d36] flex flex-col min-h-0">
        <div className="p-2 border-b border-[#262d36]">
          <input className="field w-full" placeholder="Search QRH (e.g. 74HC02, PGA, I2C)" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex-1 overflow-auto scroll-thin p-1 text-[12px]">
          {!q && run && (
            <div className="mb-2">
              <div className="label px-1 py-1 text-amber-400/80">This mission</div>
              {[...new Set([...missionRefs, ...boardParts])].map((id) => qrhById(id)).filter(Boolean).map((e) => (
                <button key={e!.id} className={`block w-full text-left px-2 py-0.5 rounded-sm truncate ${e!.id === entry.id ? 'bg-[#1e2a33] text-cyan-300' : 'text-slate-300 hover:bg-[#1a2129]'}`} onClick={() => openQrh(e!.id)}>{e!.title}</button>
              ))}
            </div>
          )}
          {q ? (
            results.map((e) => <button key={e.id} className={`block w-full text-left px-2 py-0.5 rounded-sm truncate ${e.id === entry.id ? 'bg-[#1e2a33] text-cyan-300' : 'text-slate-300 hover:bg-[#1a2129]'}`} onClick={() => openQrh(e.id)}>{e.title}</button>)
          ) : cats.map((c) => (
            <div key={c} className="mb-2">
              <div className="label px-1 py-1">{c}</div>
              {QRH.filter((e) => e.category === c).map((e) => (
                <button key={e.id} className={`block w-full text-left px-2 py-0.5 rounded-sm truncate ${e.id === entry.id ? 'bg-[#1e2a33] text-cyan-300' : 'text-slate-300 hover:bg-[#1a2129]'}`} onClick={() => openQrh(e.id)}>{e.title}</button>
              ))}
            </div>
          ))}
          {q && !results.length && <div className="text-slate-500 p-2">No matches.</div>}
        </div>
      </div>
      <div className="flex-1 overflow-auto scroll-thin p-4 min-w-0">
        <div className="label">{entry.category}</div>
        <h1 className="text-[18px] text-slate-100 font-semibold mb-1">{entry.title}</h1>
        <div className="flex flex-wrap gap-1 mb-2">{entry.tags.map((t) => <span key={t} className="kbd">{t}</span>)}</div>
        <Body text={entry.body} />
        {entry.part && <PartCard e={entry} />}
      </div>
    </div>
  );
}
