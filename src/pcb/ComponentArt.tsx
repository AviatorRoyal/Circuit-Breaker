/**
 * Physical appearance of components, drawn in component-local millimetres.
 * Everything visible is derived from the board model: the fitted value
 * (sim model) drives colour bands / SMD codes, faults drive orientation,
 * and the simulated LED current drives the glow.
 */
import type { Board, Component } from '../core/types';
import { colorBands } from '../core/units';

export function isReversed(b: Board, ref: string) {
  return b.faults.some((f) => f.kind === 'reversed' && f.ref === ref);
}

export function ComponentArt({ c, board, ledCurrent = 0, powered = false }: { c: Component; board: Board; ledCurrent?: number; powered?: boolean }) {
  const rev = isReversed(board, c.ref);
  const p = (n: string) => c.pads.find((x) => x.num === n)!;
  switch (c.footprint) {
    case 'axial': {
      const r = c.sim.t === 'R' ? c.sim.r : 1000;
      const { colors } = colorBands(r);
      const burnt = board.faults.some((f) => f.ref === c.ref && f.kind === 'drift');
      return (
        <g>
          <line x1={p('1').dx} y1={0} x2={p('2').dx} y2={0} stroke="#b8b8b0" strokeWidth={0.5} />
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={1.1} fill={burnt ? '#6b4a2b' : '#d8c39a'} stroke="#8a7650" strokeWidth={0.12} />
          {colors.map((col, i) => (
            <rect key={i} x={-c.w / 2 + 0.9 + i * (i === 3 ? 1.55 : 1.15)} y={-c.h / 2} width={0.6} height={c.h} fill={col} />
          ))}
        </g>
      );
    }
    case 'axial_diode':
    case 'glass_diode': {
      const glass = c.footprint === 'glass_diode';
      // cathode band is at pad '1' (negative x) unless fitted reversed
      const bx = rev ? c.w / 2 - 1.1 : -c.w / 2 + 0.5;
      return (
        <g>
          <line x1={p('1').dx} y1={0} x2={p('2').dx} y2={0} stroke="#b8b8b0" strokeWidth={0.5} />
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={glass ? 0.8 : 0.5} fill={glass ? '#e98b3a' : '#1a1a1a'} opacity={glass ? 0.85 : 1} stroke="#000" strokeWidth={0.1} />
          <rect x={bx} y={-c.h / 2} width={0.6} height={c.h} fill={glass ? '#111' : '#c9c9c9'} />
          {!glass && <text x={0.6} y={0.35} fontSize={0.9} fill="#bbb" textAnchor="middle" fontFamily="JetBrains Mono">{c.marking}</text>}
        </g>
      );
    }
    case 'radial': {
      // stripe marks the negative lead (pad 2)
      const negRight = !rev;
      return (
        <g>
          <circle r={c.w / 2} fill="#1d3557" stroke="#0b1a2c" strokeWidth={0.2} />
          <path d={negRight ? `M ${c.w / 2 * 0.55} ${-c.w / 2 * 0.83} A ${c.w / 2} ${c.w / 2} 0 0 1 ${c.w / 2 * 0.55} ${c.w / 2 * 0.83} Z` : `M ${-c.w / 2 * 0.55} ${-c.w / 2 * 0.83} A ${c.w / 2} ${c.w / 2} 0 0 0 ${-c.w / 2 * 0.55} ${c.w / 2 * 0.83} Z`} fill="#c7d2e0" />
          <text x={negRight ? c.w / 2 * 0.77 : -c.w / 2 * 0.77} y={0.5} fontSize={1.4} fill="#1d3557" textAnchor="middle">−</text>
          <circle r={c.w / 2 * 0.55} fill="none" stroke="#9fb3c8" strokeWidth={0.12} />
          <path d={`M ${-1.2} 0 L 1.2 0 M 0 -1.2 L 0 1.2`} stroke="#9fb3c8" strokeWidth={0.12} />
          <text x={0} y={-1.6} fontSize={0.9} fill="#dfe7ef" textAnchor="middle" fontFamily="JetBrains Mono">{c.marking}</text>
        </g>
      );
    }
    case 'led5':
    case 'led0805': {
      const red = c.color === 'red';
      const lit = powered && ledCurrent > 2e-5;
      const intensity = Math.min(1, Math.max(0, Math.log10(Math.max(ledCurrent, 1e-6) / 2e-5) / 3));
      const col = red ? '#ff3b30' : '#3cff6b';
      if (c.footprint === 'led0805') {
        return (
          <g>
            {lit && <circle r={2.6} fill={col} opacity={0.35 * intensity} />}
            <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#f3efe0" />
            <rect x={-c.w / 2 + 0.4} y={-c.h / 2 + 0.15} width={c.w - 0.8} height={c.h - 0.3} fill={lit ? col : red ? '#a33' : '#3a7a45'} opacity={lit ? 0.6 + 0.4 * intensity : 0.8} />
            <rect x={rev ? c.w / 2 - 0.35 : -c.w / 2} y={-c.h / 2} width={0.35} height={c.h} fill="#2a8a3a" />
          </g>
        );
      }
      const flatX = rev ? c.w / 2 : -c.w / 2;
      return (
        <g>
          {lit && <circle r={5} fill={col} opacity={0.3 * intensity} />}
          <circle r={c.w / 2} fill={red ? '#7a1313' : '#14572a'} stroke="#000" strokeWidth={0.15} />
          <circle r={2.4} fill={lit ? col : red ? '#a11d1d' : '#1f7a3c'} opacity={lit ? 0.55 + 0.45 * intensity : 0.9} />
          <line x1={flatX} y1={-2} x2={flatX} y2={2} stroke="#111" strokeWidth={0.7} />
        </g>
      );
    }
    case 'r0805':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#c9c9c0" />
          <rect x={-c.w / 2 + 0.45} y={-c.h / 2} width={c.w - 0.9} height={c.h} fill="#121212" />
          <text x={0} y={0.28} fontSize={0.72} fill="#eee" textAnchor="middle" fontFamily="JetBrains Mono">{c.marking}</text>
        </g>
      );
    case 'c0805':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#c9c9c0" />
          <rect x={-c.w / 2 + 0.45} y={-c.h / 2} width={c.w - 0.9} height={c.h} fill={c.kind === 'sensor' ? '#3b3b3b' : '#b58a5a'} />
        </g>
      );
    case 'to92':
      return (
        <g>
          {c.pads.map((pd) => <line key={pd.num} x1={pd.dx} y1={pd.dy} x2={pd.dx} y2={0} stroke="#aaa" strokeWidth={0.35} />)}
          <path d={`M ${-c.w / 2} 0 A ${c.w / 2} ${c.w / 2} 0 0 1 ${c.w / 2} 0 Z`} transform="translate(0,0.6) scale(1,-1) translate(0,0)" fill="#161616" />
          <rect x={-c.w / 2} y={-0.6} width={c.w} height={1.2} fill="#161616" />
          <text x={0} y={-0.6} fontSize={0.65} fill="#ccc" textAnchor="middle" fontFamily="JetBrains Mono">3904</text>
        </g>
      );
    case 'sot23':
    case 'sot223': {
      const lines = c.marking.split('\n');
      return (
        <g>
          {c.pads.map((pd) => <rect key={pd.num} x={pd.dx - pd.w / 3} y={Math.min(pd.dy, 0)} width={(pd.w * 2) / 3} height={Math.abs(pd.dy)} fill="#bdbdb5" />)}
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#1a1a1a" rx={0.2} />
          {lines.map((l, i) => <text key={i} x={0} y={-0.2 + i * 1.1} fontSize={0.9} fill="#d0d0d0" textAnchor="middle" fontFamily="JetBrains Mono">{l}</text>)}
        </g>
      );
    }
    case 'soic':
    case 'tssop':
    case 'tqfp': {
      const lines = c.marking.split('\n').filter(Boolean);
      const isQ = c.footprint === 'tqfp';
      const fs = isQ ? 0.85 : c.footprint === 'tssop' ? 0.55 : 0.75;
      const ground = board.faults.some((f) => f.ref === c.ref && f.kind === 'marking_removed');
      return (
        <g>
          {c.pads.map((pd) => {
            // gull-wing lead from body edge to pad centre
            const horiz = Math.abs(pd.dx) > Math.abs(pd.dy) && isQ;
            if (horiz) return <rect key={pd.num} x={Math.min(pd.dx, Math.sign(pd.dx) * (c.w / 2))} y={pd.dy - 0.11} width={Math.abs(pd.dx - Math.sign(pd.dx) * (c.w / 2))} height={0.22} fill="#c7c7bf" />;
            return <rect key={pd.num} x={pd.dx - pd.w * 0.3} y={Math.min(pd.dy, Math.sign(pd.dy) * (c.h / 2))} width={pd.w * 0.6} height={Math.abs(pd.dy - Math.sign(pd.dy) * (c.h / 2))} fill="#c7c7bf" />;
          })}
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#181818" rx={0.25} stroke="#0a0a0a" strokeWidth={0.1} />
          <circle cx={-c.w / 2 + 0.8} cy={isQ ? -c.h / 2 + 0.8 : c.h / 2 - 0.7} r={0.3} fill="#2c2c2c" stroke="#3a3a3a" strokeWidth={0.06} />
          {ground ? (
            <rect x={-c.w / 2 + 1} y={-c.h / 2 + 0.6} width={c.w - 2} height={c.h - 1.2} fill="#2a2a2a" opacity={0.8} />
          ) : (
            lines.map((l, i) => <text key={i} x={0} y={(i - (lines.length - 1) / 2) * fs * 1.25 + fs * 0.35} fontSize={fs} fill="#cfcfcf" textAnchor="middle" fontFamily="JetBrains Mono">{l}</text>)
          )}
        </g>
      );
    }
    case 'bga': {
      const lines = c.marking.split('\n');
      return (
        <g>
          <rect x={-c.w / 2 - 0.3} y={-c.h / 2 - 0.3} width={c.w + 0.6} height={c.h + 0.6} fill="#3d3520" rx={0.2} />
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#141414" rx={0.15} />
          <circle cx={-c.w / 2 + 0.6} cy={-c.h / 2 + 0.6} r={0.25} fill="#c9a227" />
          {lines.map((l, i) => <text key={i} x={0} y={i * 0.9 - 0.1} fontSize={0.75} fill="#cfcfcf" textAnchor="middle" fontFamily="JetBrains Mono">{l}</text>)}
        </g>
      );
    }
    case 'tp': {
      const gnd = c.pads[0].net === 'GND';
      return (
        <g>
          <circle r={1.05} fill="none" stroke={gnd ? '#222' : '#c62828'} strokeWidth={0.45} />
        </g>
      );
    }
    case 'header':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#111" />
          {c.pads.map((pd) => <rect key={pd.num} x={pd.dx - 0.32} y={-0.32} width={0.64} height={0.64} fill="#d4af37" />)}
        </g>
      );
    case 'slide':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#9aa1a8" stroke="#5c6168" strokeWidth={0.15} rx={0.3} />
          <rect x={powered ? -2.6 : 0.4} y={-c.h / 2 - 1.2} width={2.2} height={2} fill="#222" rx={0.2} />
        </g>
      );
    case 'battery':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#1f2a44" stroke="#0e1424" strokeWidth={0.3} rx={1} />
          <rect x={-c.w / 2 + 2} y={-c.h / 2 + 2} width={c.w - 4} height={c.h - 4} fill="#283a63" rx={0.6} />
          <text x={0} y={1.6} fontSize={4.5} fill="#e8b400" textAnchor="middle" fontFamily="IBM Plex Sans" fontWeight={600}>9V</text>
          <text x={-6.35} y={-4} fontSize={2} fill="#ddd" textAnchor="middle">+</text>
          <text x={6.35} y={-4} fontSize={2} fill="#ddd" textAnchor="middle">−</text>
        </g>
      );
    case 'trimmer':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} fill="#1e4fa3" rx={0.4} />
          <circle r={2} fill="#e5e5e5" />
          <line x1={-1.6} y1={0} x2={1.6} y2={0} stroke="#555" strokeWidth={0.45} />
        </g>
      );
    case 'crystal':
      return (
        <g>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={c.h / 2} fill="#c8ccd0" stroke="#8a9096" strokeWidth={0.15} />
          <text x={0} y={0.45} fontSize={1.3} fill="#333" textAnchor="middle" fontFamily="JetBrains Mono">{c.marking}</text>
        </g>
      );
    case 'buzzer':
      return <circle r={c.w / 2} fill="#111" />;
  }
}

/** Silkscreen (designed orientation — never follows assembly faults). */
export function Silk({ c }: { c: Component }) {
  const s = '#e8e8e0';
  const out = [] as JSX.Element[];
  const ox = c.w / 2 + 0.4, oy = c.h / 2 + 0.4;
  if (c.footprint !== 'tp' && c.footprint !== 'battery' && c.footprint !== 'bga') out.push(<rect key="o" x={-ox} y={-oy} width={ox * 2} height={oy * 2} fill="none" stroke={s} strokeWidth={0.15} rx={c.footprint === 'radial' || c.footprint === 'led5' ? ox : 0} />);
  if (c.footprint === 'bga') out.push(<path key="b" d={`M ${-ox} ${-oy + 1} L ${-ox} ${-oy} L ${-ox + 1} ${-oy} M ${ox - 1} ${-oy} L ${ox} ${-oy} L ${ox} ${-oy + 1} M ${ox} ${oy - 1} L ${ox} ${oy} L ${ox - 1} ${oy} M ${-ox + 1} ${oy} L ${-ox} ${oy} L ${-ox} ${oy - 1}`} fill="none" stroke={s} strokeWidth={0.15} />);
  if (c.kind === 'diode') out.push(<line key="band" x1={-ox + 0.6} y1={-oy} x2={-ox + 0.6} y2={oy} stroke={s} strokeWidth={0.35} />);
  if (c.kind === 'electrolytic') out.push(<text key="plus" x={-ox - 0.6} y={-oy + 1.2} fontSize={1.6} fill={s}>+</text>);
  if (c.kind === 'led' && c.footprint === 'led5') out.push(<line key="flat" x1={-ox} y1={-2.2} x2={-ox} y2={2.2} stroke={s} strokeWidth={0.4} />);
  if (c.kind === 'led' && c.footprint === 'led0805') out.push(<line key="k" x1={-ox} y1={-oy} x2={-ox} y2={oy} stroke={s} strokeWidth={0.3} />);
  return <g>{out}</g>;
}
