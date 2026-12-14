import { LeaderboardEntry } from './types';

const LEADERBOARD_KEY = 'volt_breaker_leaderboard_v1';
const INITIALS_KEY = 'volt_breaker_last_initials_v1';
const MAX_ENTRIES = 10;

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LeaderboardEntry =>
          item &&
          typeof item.id === 'string' &&
          typeof item.initials === 'string' &&
          typeof item.score === 'number' &&
          typeof item.stage === 'number'
      )
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function getHighScore(): number {
  const entries = loadLeaderboard();
  return entries.length > 0 ? entries[0].score : 0;
}

export function getLastInitials(): string {
  try {
    const saved = localStorage.getItem(INITIALS_KEY);
    if (saved && /^[A-Z0-9]{1,3}$/.test(saved)) return saved;
  } catch {
    // ignore
  }
  return 'ACE';
}

export function saveScore(entry: Omit<LeaderboardEntry, 'id' | 'date'>): {
  entries: LeaderboardEntry[];
  savedEntry: LeaderboardEntry;
  rank: number;
} {
  const cleanInitials = entry.initials
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
    .padEnd(3, 'A');

  try {
    localStorage.setItem(INITIALS_KEY, cleanInitials);
  } catch {
    // ignore
  }

  const now = new Date();
  const dateLabel = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  const savedEntry: LeaderboardEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    initials: cleanInitials,
    score: Math.max(0, Math.floor(entry.score)),
    stage: Math.max(1, Math.floor(entry.stage)),
    bossesDefeated: Math.max(0, Math.floor(entry.bossesDefeated)),
    maxCombo: Math.max(0, Math.floor(entry.maxCombo)),
    date: dateLabel,
  };

  const existing = loadLeaderboard();
  const next = [...existing, savedEntry]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_ENTRIES);

  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }

  const rank = next.findIndex((item) => item.id === savedEntry.id) + 1;
  return { entries: next, savedEntry, rank };
}

export function clearLeaderboard(): LeaderboardEntry[] {
  try {
    localStorage.removeItem(LEADERBOARD_KEY);
  } catch {
    // ignore
  }
  return [];
}
