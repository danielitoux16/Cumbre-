import { GameMode, RunRecord } from './types';

const STORAGE_KEY_RECORDS = 'cumbre_records_v1';
const STORAGE_KEY_BEST = 'cumbre_best_v1';
const STORAGE_KEY_MUTE = 'cumbre_mute_v1';

interface BestMap {
  classic: number;
  blitz: number;
}

export function loadBestScores(): BestMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BEST);
    if (!raw) return { classic: 0, blitz: 0 };
    const parsed = JSON.parse(raw) as Partial<BestMap>;
    return {
      classic: typeof parsed.classic === 'number' ? parsed.classic : 0,
      blitz: typeof parsed.blitz === 'number' ? parsed.blitz : 0,
    };
  } catch {
    return { classic: 0, blitz: 0 };
  }
}

export function saveBestScore(mode: GameMode, score: number): number {
  const current = loadBestScores();
  const next = Math.max(current[mode], score);
  current[mode] = next;
  try {
    localStorage.setItem(STORAGE_KEY_BEST, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function loadRunHistory(): RunRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RECORDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 8) as RunRecord[];
  } catch {
    return [];
  }
}

export function saveRunRecord(entry: Omit<RunRecord, 'id' | 'createdAt'>): RunRecord[] {
  const history = loadRunHistory();
  const newRecord: RunRecord = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const updated = [newRecord, ...history]
    .sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo || b.createdAt - a.createdAt)
    .slice(0, 5);
  try {
    localStorage.setItem(STORAGE_KEY_RECORDS, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function loadMutedPref(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY_MUTE) === '1';
  } catch {
    return false;
  }
}

export function saveMutedPref(muted: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_MUTE, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
