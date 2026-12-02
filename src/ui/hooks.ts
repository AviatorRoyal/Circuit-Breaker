import { useMemo } from 'react';
import { useGame } from '../state/store';
import type { RunKey } from '../sim/measure';
import { getSim } from '../sim/measure';

/** Stable RunKey for a board (changes only when circuit state changes). */
export function useRunKey(boardIdx?: number): RunKey | null {
  const run = useGame((s) => s.run);
  const idx = boardIdx ?? run?.activeBoard ?? 0;
  const power = run?.power[idx];
  const fwv = run?.mission.firmwareTarget?.board === idx ? run?.fw.version : 0;
  const board = run?.mission.boards[idx];
  return useMemo(() => {
    if (!run || !board) return null;
    return useGame.getState().runKey(idx);
  }, [board, power, fwv, idx]);
}

/** Simulation record for the board, or null when unpowered. */
export function useSim(boardIdx?: number) {
  const key = useRunKey(boardIdx);
  return useMemo(() => (key && key.power ? getSim(key) : null), [key]);
}
