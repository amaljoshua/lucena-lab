import { Chess } from 'chess.js';
import type {
  AnalyzedMove,
  EvalScore,
  GamePhase,
  PlayerColor,
  SourcePlatform,
  StoredGame,
} from '../types/chess';
import { getMaterialFromFen } from './evalMath';

/** Parse PGN header tags into a key/value map. */
export function parsePgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const headerRegex = /^\s*\[([A-Za-z0-9_]+)\s+"([^"]*)"\]\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(pgn)) !== null) {
    headers[match[1]] = match[2];
  }
  return headers;
}

/** Parse `[%clk H:MM:SS.d]` string into total seconds. */
function parseClockToken(token: string): number | undefined {
  const m = token.match(/\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\]/i);
  if (!m) return undefined;
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  return h * 3600 + min * 60 + sec;
}

/** Parse `[%eval ...]` token if present (e.g. from Lichess PGNs). */
function parseEvalToken(token: string): EvalScore | undefined {
  const m = token.match(/\[%eval\s+(#?-?\d+(?:\.\d+)?)\]/i);
  if (!m) return undefined;
  const raw = m[1];
  if (raw.startsWith('#')) {
    const mate = Number(raw.slice(1));
    if (!Number.isFinite(mate)) return undefined;
    return { cp: mate > 0 ? 1000 : -1000, mate, depth: 20 };
  }
  const pawns = Number(raw);
  if (!Number.isFinite(pawns)) return undefined;
  return { cp: Math.round(pawns * 100), depth: 20 };
}

/** Derive time control class from a PGN TimeControl tag like "600+5". */
export function classifyTimeControl(tc?: string): StoredGame['timeClass'] {
  if (!tc || tc === '-') return undefined;
  if (tc.includes('/')) return 'daily';
  const [baseStr, incStr] = tc.split('+');
  const base = Number(baseStr);
  const inc = Number(incStr ?? '0');
  if (!Number.isFinite(base)) return undefined;
  const est = base + 40 * (Number.isFinite(inc) ? inc : 0);
  if (est < 180) return 'bullet';
  if (est < 600) return 'blitz';
  if (est < 1800) return 'rapid';
  return 'classical';
}

/** Convert PGN Date tag (YYYY.MM.DD) + optional UTCTime to epoch ms. */
function parseGameTimestamp(headers: Record<string, string>): number {
  const dateRaw = headers.UTCDate || headers.Date || '';
  const timeRaw = headers.UTCTime || headers.StartTime || '12:00:00';
  const cleanDate = dateRaw.replace(/\./g, '-').replace(/\?/g, '01');
  const iso = `${cleanDate}T${timeRaw}Z`;
  const ms = Date.parse(iso);
  if (Number.isFinite(ms)) return ms;
  const fallback = Date.parse(cleanDate);
  return Number.isFinite(fallback) ? fallback : Date.now();
}

/** Lightweight opening book recognition by opening plies when ECO header is absent. */
const COMMON_OPENINGS: Array<{ prefix: string; eco: string; name: string }> = [
  { prefix: 'e4 e5 Nf3 Nc6 Bb5', eco: 'C60', name: 'Ruy Lopez' },
  { prefix: 'e4 e5 Nf3 Nc6 Bc4 Bc5', eco: 'C50', name: 'Italian Game · Giuoco Piano' },
  { prefix: 'e4 e5 Nf3 Nc6 Bc4 Nf6', eco: 'C55', name: 'Two Knights Defense' },
  { prefix: 'e4 e5 Nf3 Nc6 Bc4', eco: 'C50', name: 'Italian Game' },
  { prefix: 'e4 e5 Nf3 Nc6 d4', eco: 'C45', name: 'Scotch Game' },
  { prefix: 'e4 e5 Nf3 Nf6', eco: 'C42', name: 'Petrov Defense' },
  { prefix: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', eco: 'B90', name: 'Sicilian Najdorf' },
  { prefix: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6', eco: 'B35', name: 'Sicilian Accelerated Dragon' },
  { prefix: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', eco: 'B70', name: 'Sicilian Dragon' },
  { prefix: 'e4 c5 Nf3 Nc6', eco: 'B30', name: 'Sicilian Defense · Nc6' },
  { prefix: 'e4 c5 Nf3 e6', eco: 'B40', name: 'Sicilian Defense · e6' },
  { prefix: 'e4 c5', eco: 'B20', name: 'Sicilian Defense' },
  { prefix: 'e4 c6 d4 d5', eco: 'B12', name: 'Caro-Kann Defense' },
  { prefix: 'e4 c6', eco: 'B10', name: 'Caro-Kann Defense' },
  { prefix: 'e4 e6 d4 d5', eco: 'C00', name: 'French Defense' },
  { prefix: 'e4 d5', eco: 'B01', name: 'Scandinavian Defense' },
  { prefix: 'e4 d6 d4 Nf6', eco: 'B07', name: 'Pirc Defense' },
  { prefix: 'd4 d5 c4 e6', eco: 'D30', name: "Queen's Gambit Declined" },
  { prefix: 'd4 d5 c4 dxc4', eco: 'D20', name: "Queen's Gambit Accepted" },
  { prefix: 'd4 d5 c4 c6', eco: 'D10', name: 'Slav Defense' },
  { prefix: 'd4 d5 Bf4', eco: 'D02', name: 'London System' },
  { prefix: 'd4 Nf6 c4 g6 Nc3 Bg7', eco: 'E60', name: "King's Indian Defense" },
  { prefix: 'd4 Nf6 c4 e6 Nc3 Bb4', eco: 'E20', name: 'Nimzo-Indian Defense' },
  { prefix: 'd4 Nf6 c4 e6 Nf3 b6', eco: 'E12', name: "Queen's Indian Defense" },
  { prefix: 'd4 Nf6 Bf4', eco: 'D00', name: 'London System' },
  { prefix: 'c4 e5', eco: 'A20', name: 'English Opening' },
  { prefix: 'c4 c5', eco: 'A30', name: 'English Symmetrical' },
  { prefix: 'Nf3 d5', eco: 'A05', name: 'Réti Opening' },
];

export function detectOpeningFromMoves(sans: string[]): { eco: string; name: string } {
  const joined = sans.slice(0, 12).join(' ');
  for (const entry of COMMON_OPENINGS) {
    if (joined.startsWith(entry.prefix)) {
      return { eco: entry.eco, name: entry.name };
    }
  }
  if (sans[0] === 'e4') return { eco: 'B00', name: "King's Pawn Game" };
  if (sans[0] === 'd4') return { eco: 'D00', name: "Queen's Pawn Game" };
  if (sans[0] === 'c4') return { eco: 'A10', name: 'English Opening' };
  if (sans[0] === 'Nf3') return { eco: 'A04', name: 'Réti Opening' };
  return { eco: 'A00', name: 'Irregular Opening' };
}

/** Extract clean comment map aligned with move indices from raw PGN text. */
function extractCommentsByPly(pgn: string): Map<number, { clk?: number; evalScore?: EvalScore; raw?: string }> {
  const body = pgn
    .replace(/^\s*\[[^\]]*\]\s*$/gm, '')
    .replace(/;[^\n]*/g, '')
    .trim();

  const map = new Map<number, { clk?: number; evalScore?: EvalScore; raw?: string }>();
  let ply = 0;
  let i = 0;

  while (i < body.length) {
    const ch = body[i];
    // Skip whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    // Skip variations (...)
    if (ch === '(') {
      let depth = 1;
      i++;
      while (i < body.length && depth > 0) {
        if (body[i] === '(') depth++;
        else if (body[i] === ')') depth--;
        i++;
      }
      continue;
    }
    // Read comment {...}
    if (ch === '{') {
      const end = body.indexOf('}', i + 1);
      if (end === -1) break;
      const comment = body.slice(i + 1, end);
      const clk = parseClockToken(comment);
      const evalScore = parseEvalToken(comment);
      if (ply > 0) {
        const existing = map.get(ply) ?? {};
        map.set(ply, {
          clk: clk ?? existing.clk,
          evalScore: evalScore ?? existing.evalScore,
          raw: comment.replace(/\[%[^\]]+\]/g, '').trim() || existing.raw,
        });
      }
      i = end + 1;
      continue;
    }
    // Read token
    let start = i;
    while (i < body.length && !/[\s{}()]/.test(body[i])) i++;
    const token = body.slice(start, i);

    if (
      /^\d+\.+$/.test(token) ||
      /^\$\d+$/.test(token) ||
      token === '1-0' ||
      token === '0-1' ||
      token === '1/2-1/2' ||
      token === '*'
    ) {
      continue;
    }
    // Otherwise it's a SAN move
    ply++;
  }

  return map;
}

/**
 * Determine game phase per specification:
 * - Opening: plies 1-24 (moves 1-12)
 * - Middlegame: after opening until non-king/pawn material falls below 13 per side
 *   (or queens traded + minor pieces reduced)
 * - Endgame: remaining plies
 */
export function determineGamePhase(
  ply: number,
  fen: string,
  prevPhase: GamePhase
): GamePhase {
  if (prevPhase === 'endgame') return 'endgame';
  if (ply <= 24) return 'opening';

  const mat = getMaterialFromFen(fen);
  const lowMaterial = mat.whitePieces < 13 && mat.blackPieces < 13;
  const simplifiedWithoutQueens = !mat.hasQueens && mat.minorPieces <= 2;

  if (lowMaterial || simplifiedWithoutQueens) {
    return 'endgame';
  }
  return 'middlegame';
}

/** Parse a PGN string into a full `StoredGame` with clocks, phases, and metadata. */
export function parsePgnToGame(
  pgn: string,
  options?: {
    id?: string;
    source?: SourcePlatform;
    userColor?: PlayerColor;
    openingNameOverride?: string;
    ecoOverride?: string;
    url?: string;
  }
): StoredGame {
  const headers = parsePgnHeaders(pgn);
  const chess = new Chess();

  try {
    chess.loadPgn(pgn);
  } catch {
    // Fallback: try stripping comments & NAGs
    const stripped = pgn
      .replace(/\{[^}]*\}/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\$\d+/g, '');
    chess.loadPgn(stripped);
  }

  const startFen =
    headers.FEN || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const commentsByPly = extractCommentsByPly(pgn);
  const verbose = chess.history({ verbose: true });

  const replay = new Chess(startFen);
  const moves: AnalyzedMove[] = [];
  let prevPhase: GamePhase = 'opening';
  let lastWhiteClk: number | undefined;
  let lastBlackClk: number | undefined;

  // Parse initial base clock from TimeControl if available
  const tcRaw = headers.TimeControl;
  let baseSeconds: number | undefined;
  let incSeconds = 0;
  if (tcRaw && tcRaw.includes('+')) {
    const [b, inc] = tcRaw.split('+');
    baseSeconds = Number(b);
    incSeconds = Number(inc);
  } else if (tcRaw && /^\d+$/.test(tcRaw)) {
    baseSeconds = Number(tcRaw);
  }

  const sans = verbose.map((m) => m.san);

  for (let idx = 0; idx < verbose.length; idx++) {
    const m = verbose[idx];
    const ply = idx + 1;
    const fenBefore = replay.fen();
    replay.move(m);
    const fenAfter = replay.fen();
    const color = m.color as PlayerColor;
    const phase = determineGamePhase(ply, fenAfter, prevPhase);
    prevPhase = phase;

    const meta = commentsByPly.get(ply);
    const clk = meta?.clk;
    let timeSpent: number | undefined;

    if (clk !== undefined) {
      if (color === 'w') {
        const prev = lastWhiteClk ?? baseSeconds;
        if (prev !== undefined) {
          timeSpent = Math.max(0, prev + (lastWhiteClk !== undefined ? incSeconds : 0) - clk);
        }
        lastWhiteClk = clk;
      } else {
        const prev = lastBlackClk ?? baseSeconds;
        if (prev !== undefined) {
          timeSpent = Math.max(0, prev + (lastBlackClk !== undefined ? incSeconds : 0) - clk);
        }
        lastBlackClk = clk;
      }
    }

    const mat = getMaterialFromFen(fenAfter);
    const materialDelta =
      color === 'w' ? mat.whiteTotal - mat.blackTotal : mat.blackTotal - mat.whiteTotal;

    moves.push({
      ply,
      moveNumber: Math.ceil(ply / 2),
      color,
      san: m.san,
      uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      fenBefore,
      fenAfter,
      phase,
      clockRemaining: clk,
      timeSpent: timeSpent !== undefined ? Math.round(timeSpent * 10) / 10 : undefined,
      evalAfter: meta?.evalScore,
      materialDelta,
      comment: meta?.raw,
    });
  }

  // Link evalBefore from previous move's evalAfter when PGN already carried [%eval]
  for (let i = 0; i < moves.length; i++) {
    if (i === 0 && moves[i].evalAfter) {
      moves[i].evalBefore = { cp: 20, depth: 18 };
    } else if (i > 0 && moves[i - 1].evalAfter) {
      moves[i].evalBefore = moves[i - 1].evalAfter;
    }
  }

  const detected = detectOpeningFromMoves(sans);
  let openingName = options?.openingNameOverride || headers.Opening || '';
  if (!openingName && headers.ECOUrl) {
    const slug = headers.ECOUrl.split('/').pop() ?? '';
    openingName = slug
      .replace(/-\d.*$/, '')
      .replace(/-/g, ' ')
      .trim();
  }
  if (!openingName) openingName = detected.name;

  const eco = options?.ecoOverride || headers.ECO || detected.eco;

  const rawResult = headers.Result;
  const result: StoredGame['result'] =
    rawResult === '1-0' || rawResult === '0-1' || rawResult === '1/2-1/2'
      ? rawResult
      : '*';

  const whiteRating = headers.WhiteElo ? Number(headers.WhiteElo) : undefined;
  const blackRating = headers.BlackElo ? Number(headers.BlackElo) : undefined;

  const id =
    options?.id ||
    `game-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    source: options?.source ?? 'manual',
    pgn,
    white: headers.White || 'White',
    black: headers.Black || 'Black',
    whiteRating: Number.isFinite(whiteRating) ? whiteRating : undefined,
    blackRating: Number.isFinite(blackRating) ? blackRating : undefined,
    result,
    date: (headers.UTCDate || headers.Date || new Date().toISOString().slice(0, 10)).replace(
      /\./g,
      '-'
    ),
    venue: headers.Site && headers.Site !== '?' && !headers.Site.startsWith('http') ? headers.Site : undefined,
    eventTitle: headers.Event && headers.Event !== '?' ? headers.Event : undefined,
    timestamp: parseGameTimestamp(headers),
    timeControl: headers.TimeControl,
    timeClass: classifyTimeControl(headers.TimeControl),
    eco,
    openingName,
    userColor: options?.userColor,
    analyzed: false,
    moves,
    startFen,
    url: options?.url || headers.Site,
  };
}

/** Convert a UCI move string (e.g. e2e4 or e7e8q) to SAN given a FEN. */
export function uciLineToSan(fen: string, uciMoves: string[], maxMoves = 6): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of uciMoves.slice(0, maxMoves)) {
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? uci[4] : undefined;
    try {
      const moved = chess.move({ from, to, promotion });
      if (!moved) break;
      out.push(moved.san);
    } catch {
      break;
    }
  }
  return out;
}

/** Create a clean StoredGame from a standalone FEN position for scratchpad/drills. */
export function createGameFromFen(fen: string, title = 'Custom Position'): StoredGame {
  const chess = new Chess(fen);
  return {
    id: `fen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    source: 'manual',
    pgn: `[Event "${title}"]\n[SetUp "1"]\n[FEN "${chess.fen()}"]\n\n*`,
    white: 'White',
    black: 'Black',
    result: '*',
    date: new Date().toISOString().slice(0, 10),
    timestamp: Date.now(),
    eco: 'FEN',
    openingName: title,
    analyzed: false,
    moves: [],
    startFen: chess.fen(),
  };
}

/** Encode FEN or PGN cleanly into a shareable URL hash. */
export function buildShareHash(payload: { fen?: string; pgn?: string }): string {
  if (payload.pgn) {
    return `#pgn=${encodeURIComponent(payload.pgn)}`;
  }
  if (payload.fen) {
    return `#fen=${encodeURIComponent(payload.fen)}`;
  }
  return '';
}

/** Parse `#fen=...` or `#pgn=...` from window.location.hash. */
export function readShareHash(): { fen?: string; pgn?: string } | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  if (hash.startsWith('fen=')) {
    return { fen: decodeURIComponent(hash.slice(4)) };
  }
  if (hash.startsWith('pgn=')) {
    return { pgn: decodeURIComponent(hash.slice(4)) };
  }
  return null;
}
