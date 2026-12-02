/** Bench digital multimeter. Readings come from sim/measure.dmmMeasure. */
import { useEffect, useMemo, useRef } from 'react';
import { useGame, type ProbePoint } from '../state/store';
import { DMM_RANGES, dmmMeasure, type DmmMode } from '../sim/measure';
import { useRunKey } from '../ui/hooks';
import { continuityBeep } from '../audio/sound';

const MODES: { id: DmmMode; label: string; title: string }[] = [
  { id: 'vdc', label: 'V⎓', title: 'DC voltage' },
  { id: 'vac', label: 'V~', title: 'AC voltage (true RMS)' },
  { id: 'ohm', label: 'Ω', title: 'Resistance' },
  { id: 'cont', label: '·)))', title: 'Continuity' },
  { id: 'diode', label: '→|', title: 'Diode test' },
];

function probeText(p?: ProbePoint, boardName?: string) {
  if (!p) return '— not placed —';
  return `${p.ref}.${p.pad}${boardName ? ` (${boardName})` : ''}`;
}

export function Multimeter() {
  const dmm = useGame((s) => s.dmm);
  const setDmm = useGame((s) => s.setDmm);
  const probes = useGame((s) => s.probes);
  const setProbe = useGame((s) => s.setProbe);
  const activeProbe = useGame((s) => s.activeProbe);
  const setActive = useGame((s) => s.setActiveProbe);
  const run = useGame((s) => s.run)!;
  const log = useGame((s) => s.log);
  const beepOn = useGame((s) => s.settings.meterBeep && s.settings.sound);
  const red = probes['dmm+'], black = probes['dmm-'];
  const boardIdx = red?.board ?? run.activeBoard;
  const key = useRunKey(boardIdx);
  const sameBoard = !red || !black || red.board === black.board;
  const held = useRef<ReturnType<typeof dmmMeasure> | null>(null);

  const reading = useMemo(() => {
    if (!key || !red || !black || !sameBoard) return null;
    return dmmMeasure(key, red.node, black.node, dmm.mode, dmm.range);
  }, [key, red?.node, black?.node, dmm.mode, dmm.range, sameBoard]);
  if (!dmm.hold) held.current = reading;
  const shown = dmm.hold ? held.current : reading;

  // log each distinct measurement configuration as an instrument event
  const lastKey = useRef('');
  useEffect(() => {
    if (!reading || !red || !black) return;
    const k = `${dmm.mode}|${red.node}|${black.node}|${key?.power}|${key?.fwVersion}`;
    if (k === lastKey.current) return;
    lastKey.current = k;
    log({ tool: 'dmm', board: red.board, kind: dmm.mode, nets: [red.node, black.node], refs: [red.ref, black.ref], value: reading.value ?? undefined, powered: key?.power, detail: `${reading.display} ${reading.unit}` });
  }, [reading, red, black, dmm.mode, key, log]);

  useEffect(() => {
    continuityBeep(!!(beepOn && shown?.beep && (dmm.mode === 'cont' || dmm.mode === 'diode')));
    return () => continuityBeep(false);
  }, [shown?.beep, dmm.mode, beepOn]);

  const ranges = DMM_RANGES[dmm.mode];
  const cycleRange = () => {
    if (dmm.mode === 'cont' || dmm.mode === 'diode') return;
    if (dmm.range === 'auto') setDmm({ range: 0 });
    else if (dmm.range + 1 >= ranges.length) setDmm({ range: 'auto' });
    else setDmm({ range: dmm.range + 1 });
  };

  return (
    <div className="p-3 bg-[#1b1f15] select-none" style={{ backgroundImage: 'linear-gradient(180deg,#22281b,#171b12)' }}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] tracking-[0.25em] text-amber-300/80 font-semibold">CB-6000 TRUE RMS</span>
        <span className="text-[10px] text-slate-500">6000 count · CAT II</span>
      </div>
      <div className="lcd rounded-sm px-3 pt-1 pb-2" style={{ background: '#a9b79a', color: '#14180f', borderColor: '#5d6b4e' }}>
        <div className="flex gap-2 text-[9px] font-semibold h-3">
          <span className={dmm.range === 'auto' ? '' : 'opacity-20'}>AUTO</span>
          <span className={dmm.hold ? '' : 'opacity-20'}>HOLD</span>
          <span className={dmm.mode === 'vac' ? '' : 'opacity-20'}>AC</span>
          <span className={dmm.mode === 'vdc' ? '' : 'opacity-20'}>DC</span>
          <span className={shown?.beep ? '' : 'opacity-20'}>·)))</span>
          <span className={dmm.mode === 'diode' ? '' : 'opacity-20'}>→|</span>
          <span className="ml-auto">{shown?.range ?? (dmm.range === 'auto' ? '' : ranges[dmm.range as number])}</span>
        </div>
        <div className="flex items-end justify-end gap-2 h-14">
          <span className="seg text-[42px] leading-none tracking-wider" style={{ fontWeight: 600 }}>
            {!sameBoard ? 'Err' : !red || !black ? '- - - -' : shown?.display ?? '----'}
          </span>
          <span className="seg text-[16px] w-10 pb-1">{shown?.unit ?? ''}</span>
        </div>
      </div>
      <div className="grid grid-cols-5 gap-1 mt-3">
        {MODES.map((m) => (
          <button key={m.id} title={m.title} className={`btn h-9 text-[14px] ${dmm.mode === m.id ? 'btn-on' : ''}`} onClick={() => setDmm({ mode: m.id, range: 'auto', hold: false })}>{m.label}</button>
        ))}
      </div>
      <div className="flex gap-1 mt-1">
        <button className="btn flex-1" onClick={cycleRange} title="Cycle manual ranges / AUTO">RANGE {dmm.range === 'auto' ? 'AUTO' : ranges[dmm.range as number]}</button>
        <button className={`btn flex-1 ${dmm.hold ? 'btn-amber' : ''}`} onClick={() => setDmm({ hold: !dmm.hold })}>HOLD</button>
      </div>
      <div className="mt-3 grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-1 items-center text-[11px]">
        <button className={`w-4 h-4 rounded-full border-2 ${activeProbe === 'dmm+' ? 'border-white' : 'border-transparent'}`} style={{ background: '#ef4444' }} title="Make RED the active probe" onClick={() => setActive('dmm+')} />
        <span className="seg text-slate-300 truncate">V Ω →| : {probeText(red)}</span>
        <button className="text-slate-500 hover:text-slate-200" onClick={() => setProbe('dmm+', null)} title="Remove probe">✕</button>
        <button className={`w-4 h-4 rounded-full border-2 ${activeProbe === 'dmm-' ? 'border-white' : 'border-slate-600'}`} style={{ background: '#1f2937' }} title="Make COM the active probe" onClick={() => setActive('dmm-')} />
        <span className="seg text-slate-300 truncate">COM : {probeText(black)}</span>
        <button className="text-slate-500 hover:text-slate-200" onClick={() => setProbe('dmm-', null)} title="Remove probe">✕</button>
      </div>
      <div className="mt-2 text-[10px] text-slate-500 leading-snug">
        Left-click a pad = active probe ({activeProbe === 'dmm-' ? 'COM' : activeProbe.toUpperCase()}). Right-click = COM. {run.power[boardIdx] ? <span className="text-amber-400">Board powered.</span> : <span>Board unpowered.</span>}
        {(dmm.mode === 'ohm' || dmm.mode === 'cont' || dmm.mode === 'diode') && run.power[boardIdx] && <span className="text-red-400"> Ω/diode readings on a live circuit are invalid.</span>}
      </div>
    </div>
  );
}
