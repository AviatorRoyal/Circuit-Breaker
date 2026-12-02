/**
 * Net-label schematic generated from the board model. Documentation gaps
 * (hidden values, hidden nets, unknown parts) are applied here, so the
 * drawing can be incomplete while the circuit remains fully defined.
 */
import { useMemo, useState } from 'react';
import type { Board, Component } from '../core/types';
import { useGame } from '../state/store';
import { hiddenNets } from './PcbView';
import { si } from '../core/units';

const COL_W = 250;

function valueText(c: Component): string {
  if (c.doc?.hideValue) return '?';
  if (c.kind === 'resistor' || c.kind === 'sensor' || c.kind === 'pot') return si(c.nominal ?? (c.sim.t === 'R' ? c.sim.r : 10e3), 'Ω');
  if (c.kind === 'capacitor' || c.kind === 'electrolytic') return si(c.nominal ?? 0, 'F');
  return c.partNumber.split(' ')[0];
}

function netColor(n: string) {
  if (n === 'GND') return '#4ade80';
  if (/^(V\+|VBAT|VSW|5V|3V3|12V|VCC|AREF)$/.test(n)) return '#f87171';
  return '#67e8f9';
}

interface Pin { name: string; net: string; num: string }

export function SchematicView({ board }: { board: Board }) {
  const select = useGame((s) => s.select);
  const run = useGame((s) => s.run)!;
  const hidden = useMemo(() => hiddenNets(board), [board]);
  const [hl, setHl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const layout = useMemo(() => {
    const items: { c: Component; x: number; y: number; h: number; pins: Pin[] }[] = [];
    let x = 20, y = 30;
    const comps = board.components.filter((c) => c.kind !== 'testpoint');
    for (const c of comps) {
      const unknown = c.manufacturer === 'unknown';
      let pins: Pin[] = c.pads.map((p) => ({ name: unknown ? `pin ${p.num}` : p.name, net: p.net, num: p.num }));
      if (c.kind === 'bga') {
        const by = new Map<string, string[]>();
        for (const p of pins) if (!p.net.startsWith('NC')) by.set(p.net, [...(by.get(p.net) ?? []), p.num]);
        pins = [...by.entries()].map(([net, balls]) => ({ name: balls.length > 2 ? `${balls.length} balls` : balls.join(','), net, num: balls[0] }));
      }
      const multi = pins.length > 3 || ['logic', 'mcu', 'opamp', 'adc', 'eeprom', 'bga', 'regulator'].includes(c.kind);
      const h = multi ? Math.ceil(pins.length / 2) * 14 + 34 : 56;
      if (y + h > 720) { y = 30; x += COL_W; }
      items.push({ c, x, y, h, pins });
      y += h + 26;
    }
    const tps = board.components.filter((c) => c.kind === 'testpoint');
    const maxX = x + COL_W;
    return { items, tps, width: Math.max(maxX, tps.length * 90 + 40), height: 820 };
  }, [board]);

  const lbl = (net: string) => (net.startsWith('NC') ? 'NC' : hidden.has(net) ? '?' : net);

  const NetLabel = ({ x, y, net, anchor }: { x: number; y: number; net: string; anchor: 'start' | 'end' }) => {
    const t = lbl(net);
    const on = hl && hl === net && t !== '?';
    return (
      <text x={x} y={y + 3.5} fontSize={10} textAnchor={anchor} fill={t === '?' ? '#fbbf24' : t === 'NC' ? '#64748b' : netColor(net)} fontFamily="JetBrains Mono"
        style={{ cursor: 'pointer', fontWeight: on ? 700 : 400 }} onClick={(e) => { e.stopPropagation(); setHl(on ? null : net); }}>
        {on ? `▶${t}` : t}
      </text>
    );
  };

  const symbol = (it: (typeof layout.items)[number]) => {
    const { c, x, y, h, pins } = it;
    const multi = pins.length > 3 || ['logic', 'mcu', 'opamp', 'adc', 'eeprom', 'bga', 'regulator'].includes(c.kind);
    const stroke = run.selected === c.ref ? '#22d3ee' : '#cbd5e1';
    if (multi) {
      const left = pins.slice(0, Math.ceil(pins.length / 2));
      const right = pins.slice(Math.ceil(pins.length / 2));
      const bx = x + 70, bw = 96;
      return (
        <g key={c.ref} onClick={(e) => { e.stopPropagation(); select(c.ref); }} style={{ cursor: 'pointer' }}>
          <rect x={bx} y={y} width={bw} height={h} fill="#0f1419" stroke={stroke} strokeWidth={1.2} />
          <text x={bx + bw / 2} y={y - 5} fontSize={11} fill="#e2e8f0" textAnchor="middle" fontWeight={600}>{c.ref}</text>
          <text x={bx + bw / 2} y={y + h + 12} fontSize={9.5} fill="#94a3b8" textAnchor="middle">{c.doc?.unknownPart || c.manufacturer === 'unknown' ? '??? (unmarked)' : valueText(c)}</text>
          {left.map((p, i) => {
            const py = y + 22 + i * 14;
            return (<g key={p.num}><line x1={bx - 16} y1={py} x2={bx} y2={py} stroke={stroke} /><text x={bx + 3} y={py + 3.5} fontSize={9} fill="#cbd5e1" fontFamily="JetBrains Mono">{p.name}</text><text x={bx - 3} y={py - 2} fontSize={7.5} fill="#64748b" textAnchor="end">{c.kind === 'bga' ? '' : p.num}</text><NetLabel x={bx - 19} y={py} net={p.net} anchor="end" /></g>);
          })}
          {right.map((p, i) => {
            const py = y + 22 + i * 14;
            return (<g key={p.num}><line x1={bx + bw} y1={py} x2={bx + bw + 16} y2={py} stroke={stroke} /><text x={bx + bw - 3} y={py + 3.5} fontSize={9} fill="#cbd5e1" textAnchor="end" fontFamily="JetBrains Mono">{p.name}</text><text x={bx + bw + 3} y={py - 2} fontSize={7.5} fill="#64748b">{c.kind === 'bga' ? '' : p.num}</text><NetLabel x={bx + bw + 19} y={py} net={p.net} anchor="start" /></g>);
          })}
        </g>
      );
    }
    // two/three-terminal symbols, horizontal
    const cx = x + 118, cy = y + 26;
    const a = pins[0], b = pins[1], third = pins[2];
    const body = (() => {
      switch (c.kind) {
        case 'resistor': case 'sensor':
          return <path d={`M ${cx - 22} ${cy} l 4 -6 l 6 12 l 6 -12 l 6 12 l 6 -12 l 6 12 l 4 -6`} fill="none" stroke={stroke} strokeWidth={1.4} />;
        case 'capacitor': case 'electrolytic':
          return <g><line x1={cx - 4} y1={cy - 11} x2={cx - 4} y2={cy + 11} stroke={stroke} strokeWidth={2} />{c.kind === 'electrolytic' ? <path d={`M ${cx + 6} ${cy - 11} Q ${cx + 2} ${cy} ${cx + 6} ${cy + 11}`} fill="none" stroke={stroke} strokeWidth={2} /> : <line x1={cx + 4} y1={cy - 11} x2={cx + 4} y2={cy + 11} stroke={stroke} strokeWidth={2} />}{c.kind === 'electrolytic' && <text x={cx - 14} y={cy - 6} fontSize={10} fill={stroke}>+</text>}<line x1={cx - 22} y1={cy} x2={cx - 4} y2={cy} stroke={stroke} /><line x1={cx + 4} y1={cy} x2={cx + 22} y2={cy} stroke={stroke} /></g>;
        case 'diode': case 'led':
          return <g><path d={`M ${cx + 9} ${cy} L ${cx - 7} ${cy - 9} L ${cx - 7} ${cy + 9} Z`} fill="none" stroke={stroke} strokeWidth={1.4} /><line x1={cx + 9} y1={cy - 9} x2={cx + 9} y2={cy + 9} stroke={stroke} strokeWidth={2} /><line x1={cx - 22} y1={cy} x2={cx - 7} y2={cy} stroke={stroke} /><line x1={cx + 9} y1={cy} x2={cx + 22} y2={cy} stroke={stroke} />{c.kind === 'led' && <path d={`M ${cx} ${cy - 12} l 6 -7 M ${cx + 5} ${cy - 11} l 6 -7`} stroke={stroke} />}</g>;
        case 'battery': case 'connector':
          return <g><line x1={cx - 3} y1={cy - 12} x2={cx - 3} y2={cy + 12} stroke={stroke} strokeWidth={1.4} /><line x1={cx + 3} y1={cy - 6} x2={cx + 3} y2={cy + 6} stroke={stroke} strokeWidth={3} /><line x1={cx - 22} y1={cy} x2={cx - 3} y2={cy} stroke={stroke} /><line x1={cx + 3} y1={cy} x2={cx + 22} y2={cy} stroke={stroke} /></g>;
        case 'switch':
          return <g><circle cx={cx - 10} cy={cy} r={2} fill={stroke} /><circle cx={cx + 10} cy={cy} r={2} fill={stroke} /><line x1={cx - 10} y1={cy} x2={cx + 8} y2={cy - 9} stroke={stroke} strokeWidth={1.4} /><line x1={cx - 22} y1={cy} x2={cx - 10} y2={cy} stroke={stroke} /><line x1={cx + 10} y1={cy} x2={cx + 22} y2={cy} stroke={stroke} /></g>;
        case 'npn':
          return <g><circle cx={cx} cy={cy} r={14} fill="none" stroke={stroke} /><line x1={cx - 5} y1={cy - 9} x2={cx - 5} y2={cy + 9} stroke={stroke} strokeWidth={2} /><line x1={cx - 22} y1={cy} x2={cx - 5} y2={cy} stroke={stroke} /><line x1={cx - 5} y1={cy - 4} x2={cx + 8} y2={cy - 14} stroke={stroke} /><line x1={cx - 5} y1={cy + 4} x2={cx + 8} y2={cy + 14} stroke={stroke} /><path d={`M ${cx + 8} ${cy + 14} l -6 -1 l 3 -5 z`} fill={stroke} /></g>;
        case 'pot':
          return <g><rect x={cx - 16} y={cy - 5} width={32} height={10} fill="none" stroke={stroke} strokeWidth={1.4} /><line x1={cx} y1={cy - 18} x2={cx} y2={cy - 6} stroke={stroke} /><path d={`M ${cx} ${cy - 6} l -3 -5 l 6 0 z`} fill={stroke} /><line x1={cx - 22} y1={cy} x2={cx - 16} y2={cy} stroke={stroke} /><line x1={cx + 16} y1={cy} x2={cx + 22} y2={cy} stroke={stroke} /></g>;
        default:
          return <g><rect x={cx - 16} y={cy - 8} width={32} height={16} fill="none" stroke={stroke} strokeWidth={1.4} /><line x1={cx - 22} y1={cy} x2={cx - 16} y2={cy} stroke={stroke} /><line x1={cx + 16} y1={cy} x2={cx + 22} y2={cy} stroke={stroke} /></g>;
      }
    })();
    // map pins: for diodes A on left; NPN: B left, C top-right, E bottom-right
    let leftPin = a, rightPin = b;
    if (c.kind === 'diode' || c.kind === 'led') { leftPin = pins.find((p) => p.name === 'A')!; rightPin = pins.find((p) => p.name === 'K')!; }
    if (c.kind === 'electrolytic') { leftPin = pins.find((p) => p.name === '+')!; rightPin = pins.find((p) => p.name === '-')!; }
    if (c.kind === 'npn') {
      const B = pins.find((p) => p.name === 'B')!, C = pins.find((p) => p.name === 'C')!, E = pins.find((p) => p.name === 'E')!;
      return (
        <g key={c.ref} onClick={(e) => { e.stopPropagation(); select(c.ref); }} style={{ cursor: 'pointer' }}>
          {body}
          <line x1={cx + 8} y1={cy - 14} x2={cx + 8} y2={cy - 24} stroke={stroke} /><line x1={cx + 8} y1={cy + 14} x2={cx + 8} y2={cy + 24} stroke={stroke} />
          <NetLabel x={cx - 25} y={cy} net={B.net} anchor="end" />
          <NetLabel x={cx + 12} y={cy - 22} net={C.net} anchor="start" />
          <NetLabel x={cx + 12} y={cy + 24} net={E.net} anchor="start" />
          <text x={cx - 30} y={cy - 18} fontSize={11} fill="#e2e8f0" fontWeight={600}>{c.ref}</text>
          <text x={cx - 30} y={cy + 30} fontSize={9.5} fill="#94a3b8">{valueText(c)}</text>
        </g>
      );
    }
    return (
      <g key={c.ref} onClick={(e) => { e.stopPropagation(); select(c.ref); }} style={{ cursor: 'pointer' }}>
        {body}
        <NetLabel x={cx - 25} y={cy} net={leftPin?.net ?? 'NC'} anchor="end" />
        <NetLabel x={cx + 25} y={cy} net={rightPin?.net ?? 'NC'} anchor="start" />
        {third && c.kind === 'pot' && <NetLabel x={cx + 4} y={cy - 22} net={pins.find((p) => p.name === 'W')!.net} anchor="start" />}
        <text x={cx} y={cy - 16} fontSize={11} fill="#e2e8f0" textAnchor="middle" fontWeight={600}>{c.ref}</text>
        <text x={cx} y={cy + 24} fontSize={9.5} fill="#94a3b8" textAnchor="middle">{valueText(c)}</text>
      </g>
    );
  };

  return (
    <div className="relative w-full h-full overflow-auto scroll-thin bg-[#0c1116]" onClick={() => setHl(null)}>
      <div className="absolute right-2 top-2 z-10 flex gap-1">
        <button className="btn" onClick={(e) => { e.stopPropagation(); setZoom((z) => Math.min(2.5, z * 1.2)); }}>+</button>
        <button className="btn" onClick={(e) => { e.stopPropagation(); setZoom((z) => Math.max(0.5, z / 1.2)); }}>−</button>
      </div>
      <svg width={layout.width * zoom} height={layout.height * zoom} viewBox={`0 0 ${layout.width} ${layout.height}`}>
        <text x={20} y={16} fontSize={10} fill="#64748b" fontFamily="JetBrains Mono">{board.name} · {board.revision} · net-label schematic · click a net name to highlight it</text>
        {layout.items.map(symbol)}
        {layout.tps.map((c, i) => (
          <g key={c.ref} onClick={(e) => { e.stopPropagation(); select(c.ref); }} style={{ cursor: 'pointer' }}>
            <circle cx={40 + i * 90} cy={770} r={5} fill="none" stroke="#cbd5e1" />
            <text x={40 + i * 90} y={758} fontSize={10} fill="#e2e8f0" textAnchor="middle">{c.ref}</text>
            <NetLabel x={40 + i * 90} y={790} net={c.pads[0].net} anchor="start" />
          </g>
        ))}
      </svg>
    </div>
  );
}
