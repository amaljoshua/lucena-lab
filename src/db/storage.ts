import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppPreferences,
  BlunderPuzzle,
  RepertoireEntry,
  StoredGame,
  WoodpeckerState,
} from '../types/chess';

export interface AnalysisTreeNode {
  id: string;
  parentId: string | null;
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fen: string;
  children: AnalysisTreeNode[];
}

export interface SavedAnalysisState {
  startFen: string;
  root: AnalysisTreeNode;
  activeNodeId: string;
  multiPv: 1 | 2 | 3;
  depth: number;
  engineOn: boolean;
  showArrows: boolean;
  orientation: 'w' | 'b';
}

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
const DB_VERSION = 2;

/** Bump whenever seeded master games / puzzles change so caches migrate automatically. */
export const SEED_VERSION = 4;

const LEGACY_GAME_IDS = new Set([
  'sample-caro-kann',
  'sample-sicilian-tilt',
  'sample-london-draw',
]);

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'obsidian',
  boardStyle: 'slate',
  soundEnabled: true,
  showThreatArrow: true,
  blunderRetryMode: false,
  analysisDepth: 12,
  boardOrientation: 'w',
  preferredUsername: '',
  preferredPlatform: 'chesscom',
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

export async function getSeedVersion(): Promise<number> {
  try {
    const db = await getDb();
    const v = await db.get('meta', 'seedVersion');
    return typeof v === 'number' ? v : 0;
  } catch {
    return 0;
  }
}

export async function setSeedVersion(version: number): Promise<void> {
  const db = await getDb();
  await db.put('meta', version, 'seedVersion');
}

/**
 * One-time migration replacing legacy placeholder sample games/puzzles
 * with historic master games while keeping any user-imported games intact.
 */
export async function migrateLegacySeeds(
  newGames: StoredGame[],
  newPuzzles: BlunderPuzzle[]
): Promise<{ games: StoredGame[]; puzzles: BlunderPuzzle[] }> {
  const db = await getDb();
  const currentVersion = await getSeedVersion();
  const existingGames = await db.getAll('games');
  const existingPuzzles = await db.getAll('puzzles');

  const hasLegacyGames = existingGames.some(
    (g) => LEGACY_GAME_IDS.has(g.id) || /lindqvist|reyes|takahashi/i.test(`${g.white} ${g.black}`)
  );
  const hasLegacyPuzzles = existingPuzzles.some(
    (p) =>
      p.id.startsWith('starter-pz-') ||
      LEGACY_GAME_IDS.has(p.gameId) ||
      /lindqvist|reyes|back-rank motif|you vs|vs you/i.test(`${p.gameLabel} ${p.openingName}`)
  );

  if (currentVersion >= SEED_VERSION && !hasLegacyGames && !hasLegacyPuzzles && existingGames.length > 0) {
    return {
      games: existingGames.sort((a, b) => b.timestamp - a.timestamp),
      puzzles: existingPuzzles.sort((a, b) => a.dueDate - b.dueDate),
    };
  }

  // Keep only non-legacy user-imported games & puzzles (and never duplicate or overwrite refreshed seed IDs)
  const newGameIds = new Set(newGames.map((g) => g.id));
  const newPuzzleIds = new Set(newPuzzles.map((p) => p.id));

  const keptGames = existingGames.filter(
    (g) =>
      !newGameIds.has(g.id) &&
      !LEGACY_GAME_IDS.has(g.id) &&
      !/lindqvist|reyes|takahashi/i.test(`${g.white} ${g.black}`)
  );
  const keptPuzzles = existingPuzzles.filter(
    (p) =>
      !newPuzzleIds.has(p.id) &&
      !p.id.startsWith('starter-pz-') &&
      !LEGACY_GAME_IDS.has(p.gameId) &&
      !/lindqvist|reyes|back-rank motif|you vs|vs you/i.test(`${p.gameLabel} ${p.openingName}`)
  );

  const txGames = db.transaction('games', 'readwrite');
  await txGames.store.clear();
  const mergedGames = [...newGames, ...keptGames];
  for (const g of mergedGames) {
    await txGames.store.put(g);
  }
  await txGames.done;

  const txPuzzles = db.transaction('puzzles', 'readwrite');
  await txPuzzles.store.clear();
  const mergedPuzzles = [...newPuzzles, ...keptPuzzles];
  for (const p of mergedPuzzles) {
    await txPuzzles.store.put(p);
  }
  await txPuzzles.done;

  await setSeedVersion(SEED_VERSION);

  return {
    games: mergedGames.sort((a, b) => b.timestamp - a.timestamp),
    puzzles: mergedPuzzles.sort((a, b) => a.dueDate - b.dueDate),
  };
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
    const migrated = await db.get('meta', 'platformDefaultChessComV1');
    const merged: AppPreferences = { ...DEFAULT_PREFERENCES, ...(raw ?? {}) };
    if (!migrated) {
      merged.preferredPlatform = 'chesscom';
      await db.put('meta', merged, 'preferences');
      await db.put('meta', true, 'platformDefaultChessComV1');
    }
    return merged;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreferences(prefs: AppPreferences): Promise<void> {
  const db = await getDb();
  await db.put('meta', prefs, 'preferences');
}

export async function loadAnalysisState(): Promise<SavedAnalysisState | null> {
  try {
    const db = await getDb();
    const raw = (await db.get('meta', 'analysisState')) as SavedAnalysisState | undefined;
    return raw ?? null;
  } catch {
    return null;
  }
}

export async function saveAnalysisState(state: SavedAnalysisState): Promise<void> {
  try {
    const db = await getDb();
    await db.put('meta', state, 'analysisState');
  } catch {
    // ignore storage quota errors
  }
}

export const DEFAULT_WOODPECKER_STATE: WoodpeckerState = {
  setName: 'Classic Tactical Set',
  currentCycle: 1,
  currentIndex: 0,
  activeStartedAt: Date.now(),
  solvedInCycle: 0,
  attemptsInCycle: 0,
  history: [],
};

export async function loadWoodpeckerState(): Promise<WoodpeckerState> {
  try {
    const db = await getDb();
    const raw = (await db.get('meta', 'woodpeckerState')) as Partial<WoodpeckerState> | undefined;
    return { ...DEFAULT_WOODPECKER_STATE, ...(raw ?? {}) };
  } catch {
    return DEFAULT_WOODPECKER_STATE;
  }
}

export async function saveWoodpeckerState(state: WoodpeckerState): Promise<void> {
  try {
    const db = await getDb();
    await db.put('meta', state, 'woodpeckerState');
  } catch {
    // ignore quota errors
  }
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
