import type { PlayerColor, StoredGame } from '../types/chess';
import { parsePgnToGame } from './pgnParser';

/**
 * Fetch Chess.com games serially across recent archives to avoid HTTP 429 limits.
 * NOTE: Deliberately does NOT set a custom User-Agent header (breaks browser CORS preflight).
 */
export async function fetchChessComGames(
  username: string,
  maxGames = 40,
  onProgress?: (loaded: number, status: string) => void
): Promise<StoredGame[]> {
  const clean = username.trim().toLowerCase();
  if (!clean) throw new Error('Enter a Chess.com username.');

  onProgress?.(0, `Fetching archives for ${clean}…`);
  const archRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`
  );
  if (!archRes.ok) {
    if (archRes.status === 404) throw new Error(`Chess.com player "${clean}" not found.`);
    throw new Error(`Chess.com API error (${archRes.status}).`);
  }

  const archData = (await archRes.json()) as { archives?: string[] };
  const archives = (archData.archives ?? []).slice().reverse(); // newest first
  const games: StoredGame[] = [];

  for (const url of archives) {
    if (games.length >= maxGames) break;
    const monthLabel = url.split('/').slice(-2).join('/');
    onProgress?.(games.length, `Loading ${monthLabel}…`);

    const res = await fetch(url);
    if (res.status === 429) {
      throw new Error('Chess.com rate limit reached. Wait a moment and retry.');
    }
    if (!res.ok) continue;

    const payload = (await res.json()) as {
      games?: Array<{
        url?: string;
        pgn?: string;
        time_class?: StoredGame['timeClass'];
        time_control?: string;
        end_time?: number;
        white?: { username?: string; rating?: number };
        black?: { username?: string; rating?: number };
      }>;
    };

    const list = (payload.games ?? []).slice().reverse();
    for (const g of list) {
      if (games.length >= maxGames) break;
      if (!g.pgn) continue;
      try {
        const isWhite = g.white?.username?.toLowerCase() === clean;
        const userColor: PlayerColor = isWhite ? 'w' : 'b';
        const parsed = parsePgnToGame(g.pgn, {
          id: `cc-${g.url?.split('/').pop() ?? `${g.end_time}-${games.length}`}`,
          source: 'chesscom',
          userColor,
          url: g.url,
        });
        if (g.time_class) parsed.timeClass = g.time_class;
        if (g.end_time) parsed.timestamp = g.end_time * 1000;
        games.push(parsed);
      } catch {
        // Skip malformed game entries (e.g. odd variant PGN)
      }
    }
  }

  onProgress?.(games.length, `Imported ${games.length} Chess.com games`);
  return games;
}

/**
 * Fetch Lichess games via NDJSON stream with PGN, clocks, evals, and opening names.
 */
export async function fetchLichessGames(
  username: string,
  maxGames = 40,
  onProgress?: (loaded: number, status: string) => void
): Promise<StoredGame[]> {
  const clean = username.trim();
  if (!clean) throw new Error('Enter a Lichess username.');

  onProgress?.(0, `Connecting to Lichess for ${clean}…`);
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(clean)}?max=${maxGames}&pgnInJson=true&clocks=true&evals=true&opening=true`;

  const res = await fetch(url, {
    headers: {
      Accept: 'application/x-ndjson',
    },
  });

  if (!res.ok) {
    if (res.status === 404) throw new Error(`Lichess player "${clean}" not found.`);
    throw new Error(`Lichess API error (${res.status}).`);
  }

  const text = await res.text();
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const games: StoredGame[] = [];

  for (const line of lines) {
    try {
      const obj = JSON.parse(line) as {
        id: string;
        pgn?: string;
        speed?: StoredGame['timeClass'];
        createdAt?: number;
        opening?: { eco?: string; name?: string };
        players?: {
          white?: { user?: { name?: string }; rating?: number };
          black?: { user?: { name?: string }; rating?: number };
        };
      };
      if (!obj.pgn) continue;
      const whiteName = obj.players?.white?.user?.name?.toLowerCase();
      const userColor: PlayerColor = whiteName === clean.toLowerCase() ? 'w' : 'b';
      const parsed = parsePgnToGame(obj.pgn, {
        id: `li-${obj.id}`,
        source: 'lichess',
        userColor,
        ecoOverride: obj.opening?.eco,
        openingNameOverride: obj.opening?.name,
        url: `https://lichess.org/${obj.id}`,
      });
      if (obj.speed) parsed.timeClass = obj.speed;
      if (obj.createdAt) parsed.timestamp = obj.createdAt;
      games.push(parsed);
    } catch {
      // Skip malformed NDJSON line
    }
  }

  onProgress?.(games.length, `Imported ${games.length} Lichess games`);
  return games;
}

export interface ExplorerMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating?: number;
}

export interface ExplorerResponse {
  white: number;
  draws: number;
  black: number;
  opening?: { eco: string; name: string };
  moves: ExplorerMoveStat[];
}

/**
 * Query Lichess Opening Explorer for weighted human sparring moves.
 */
export async function fetchOpeningExplorer(
  fen: string,
  ratings = '1600,1800,2000,2200'
): Promise<ExplorerResponse | null> {
  try {
    const url = `https://explorer.lichess.ovh/lichess?fen=${encodeURIComponent(fen)}&ratings=${ratings}&speeds=blitz,rapid,classical`;
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as ExplorerResponse;
  } catch {
    return null;
  }
}

/** Pick a move weighted by total human games from Opening Explorer stats. */
export function pickWeightedExplorerMove(moves: ExplorerMoveStat[]): ExplorerMoveStat | null {
  if (moves.length === 0) return null;
  const totals = moves.map((m) => m.white + m.draws + m.black);
  const sum = totals.reduce((a, b) => a + b, 0);
  if (sum <= 0) return moves[0];
  let roll = Math.random() * sum;
  for (let i = 0; i < moves.length; i++) {
    roll -= totals[i];
    if (roll <= 0) return moves[i];
  }
  return moves[0];
}
