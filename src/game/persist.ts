/** LocalStorage persistence for progress, statistics and settings. */

export interface Progress {
  unlocked: number; // highest level unlocked
  best: Record<string, { score: number; grade: string; seed: number }>;
  history: { id: string; template: string; outcome: string; score: number; grade: string; date: string; time: number }[];
  totals: { missions: number; completed: number; measurements: number; hints: number; strikes: number; playSeconds: number };
}

export interface Settings {
  sound: boolean;
  volume: number;
  meterBeep: boolean;
  reducedMotion: boolean;
  showNetNames: boolean;
}

const PKEY = 'circuit-breaker.progress.v1';
const SKEY = 'circuit-breaker.settings.v1';

export const defaultProgress = (): Progress => ({
  unlocked: 1, best: {}, history: [], totals: { missions: 0, completed: 0, measurements: 0, hints: 0, strikes: 0, playSeconds: 0 },
});
export const defaultSettings = (): Settings => ({ sound: true, volume: 0.5, meterBeep: true, reducedMotion: false, showNetNames: true });

function load<T>(key: string, def: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return def();
    return { ...def(), ...JSON.parse(raw) };
  } catch {
    return def();
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable — progress is session-only */
  }
}

export const loadProgress = () => load(PKEY, defaultProgress);
export const saveProgress = (p: Progress) => save(PKEY, p);
export const loadSettings = () => load(SKEY, defaultSettings);
export const saveSettings = (s: Settings) => save(SKEY, s);
