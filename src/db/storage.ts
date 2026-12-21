import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppPreferences,
  BlunderPuzzle,
  RepertoireEntry,
  StoredGame,
} from '../types/chess';

interface LucenaDB extends DBSchema {
  games: {
    key: string;
    value: StoredGame;
    indexes: { 'by-timestamp': number };
  };
  puzzles: {
    key: string;
    value: BlunderPuzzle;
    indexes: { 'by-due': number; 'by-game': string };
  };
  repertoires: {
    key: string;
    value: RepertoireEntry;
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'lucena-lab-db';
const DB_VERSION = 1;

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'obsidian',
  soundEnabled: true,
  showThreatArrow: true,
  blunderRetryMode: false,
  analysisDepth: 12,
  boardOrientation: 'w',
  preferredUsername: '',
  preferredPlatform: 'lichess',
};

let dbPromise: Promise<IDBPDatabase<LucenaDB>> | null = null;

function getDb(): Promise<IDBPDatabase<LucenaDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LucenaDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('games')) {
          const gamesStore = db.createObjectStore('games', { keyPath: 'id' });
          gamesStore.createIndex('by-timestamp', 'timestamp');
        }
        if (!db.objectStoreNames.contains('puzzles')) {
          const puzzlesStore = db.createObjectStore('puzzles', { keyPath: 'id' });
          puzzlesStore.createIndex('by-due', 'dueDate');
          puzzlesStore.createIndex('by-game', 'gameId');
        }
        if (!db.objectStoreNames.contains('repertoires')) {
          db.createObjectStore('repertoires', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllGames(): Promise<StoredGame[]> {
  const db = await getDb();
  const list = await db.getAll('games');
  return list.sort((a, b) => b.timestamp - a.timestamp);
}

export async function saveGame(game: StoredGame): Promise<void> {
  const db = await getDb();
  await db.put('games', game);
}

export async function saveGamesBatch(games: StoredGame[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('games', 'readwrite');
  for (const g of games) {
    await tx.store.put(g);
  }
  await tx.done;
}

export async function deleteGame(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('games', id);
}

export async function clearAllGames(): Promise<void> {
  const db = await getDb();
  await db.clear('games');
}

export async function loadAllPuzzles(): Promise<BlunderPuzzle[]> {
  const db = await getDb();
  const list = await db.getAll('puzzles');
  return list.sort((a, b) => a.dueDate - b.dueDate);
}

export async function savePuzzle(puzzle: BlunderPuzzle): Promise<void> {
  const db = await getDb();
  await db.put('puzzles', puzzle);
}

export async function savePuzzlesBatch(puzzles: BlunderPuzzle[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('puzzles', 'readwrite');
  for (const p of puzzles) {
    await tx.store.put(p);
  }
  await tx.done;
}

export async function deletePuzzle(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('puzzles', id);
}

export async function clearAllPuzzles(): Promise<void> {
  const db = await getDb();
  await db.clear('puzzles');
}

export async function loadRepertoires(): Promise<RepertoireEntry[]> {
  const db = await getDb();
  return db.getAll('repertoires');
}

export async function saveRepertoire(entry: RepertoireEntry): Promise<void> {
  const db = await getDb();
  await db.put('repertoires', entry);
}

export async function deleteRepertoire(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('repertoires', id);
}

export async function loadPreferences(): Promise<AppPreferences> {
  try {
    const db = await getDb();
    const raw = (await db.get('meta', 'preferences')) as Partial<AppPreferences> | undefined;
    return { ...DEFAULT_PREFERENCES, ...(raw ?? {}) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  const db = await getDb();
  await db.put('meta', prefs, 'preferences');
}

/**
 * SM-2 spaced repetition scheduler.
 * Quality scale: 0-2 = fail/reset, 3 = hard, 4 = good, 5 = instant/perfect.
 */
export function applySm2Review(
  puzzle: BlunderPuzzle,
  quality: 1 | 3 | 4 | 5
): BlunderPuzzle {
  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  let reps = puzzle.reps;
  let interval = puzzle.intervalDays;
  let ef = puzzle.easeFactor;
  let streak = puzzle.streak;
  let solvedCount = puzzle.solvedCount;

  if (quality < 3) {
    reps = 0;
    interval = 0.02; // retry soon (~30 min)
    streak = 0;
  } else {
    solvedCount += 1;
    streak += 1;
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.round(interval * ef);
    reps += 1;
  }

  ef = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  const dueDate = now + interval * DAY;
  const mastered = reps >= 4 && interval >= 14;

  return {
    ...puzzle,
    reps,
    intervalDays: interval,
    easeFactor: Math.round(ef * 100) / 100,
    dueDate,
    streak,
    attempts: puzzle.attempts + 1,
    solvedCount,
    mastered,
    lastAttemptAt: now,
  };
}
