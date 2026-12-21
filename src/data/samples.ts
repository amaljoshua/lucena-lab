import { Chess } from 'chess.js';
import type { BlunderPuzzle, EndgameScenario, StoredGame } from '../types/chess';
import { parsePgnToGame } from '../lib/pgnParser';

interface MasterGameSeed {
  id: string;
  eco: string;
  openingName: string;
  eventTitle: string;
  white: string;
  black: string;
  year: string;
  venue: string;
  result: '1-0' | '0-1' | '1/2-1/2';
  sortOrder: number; // higher = shown first in Debrief Archive
  pgn: string;
  puzzle: {
    id: string;
    plyBefore: number; // 0-indexed ply count played BEFORE the puzzle position
    playedBlunderSan: string;
    playedBlunderUci: string;
    hint: string;
    badgeLabel: string;
    mateIn?: number;
    classification: BlunderPuzzle['classification'];
    dueOffsetMs: number; // lower = featured first in Puzzles carousel
    evalBeforeCp: number;
    evalAfterCp: number;
    winDrop: number;
  };
}

/**
 * Historic master games parsed directly from exact PGNs — zero hardcoded FENs,
 * zero fabricated clock timestamps, and authentic turning-point puzzles.
 */
const MASTER_GAME_SEEDS: MasterGameSeed[] = [
  {
    id: 'master-opera-1858',
    eco: 'C41',
    openingName: 'Philidor Defense (The Opera Game)',
    eventTitle: 'The Opera Game',
    white: 'Paul Morphy',
    black: 'Duke Karl & Count Isouard',
    year: '1858',
    venue: 'Paris',
    result: '1-0',
    sortOrder: 300, // default featured game in Debrief
    pgn: `[Event "The Opera Game"]
[Site "Paris"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl & Count Isouard"]
[Result "1-0"]
[ECO "C41"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
    puzzle: {
      id: 'master-pz-opera',
      plyBefore: 18, // after 9... b5?
      playedBlunderSan: 'b5',
      playedBlunderUci: 'b7b5',
      hint: "Sacrifice on b5 to break open the uncastled king's center lines.",
      badgeLabel: 'Tactical Sacrifice',
      classification: 'blunder',
      dueOffsetMs: -1000 * 60 * 10,
      evalBeforeCp: 95,
      evalAfterCp: 580,
      winDrop: 28.4,
    },
  },
  {
    id: 'master-reti-tartakower-1910',
    eco: 'B15',
    openingName: 'Caro-Kann Defense',
    eventTitle: 'Vienna Miniature',
    white: 'Richard Réti',
    black: 'Savielly Tartakower',
    year: '1910',
    venue: 'Vienna',
    result: '1-0',
    sortOrder: 200,
    pgn: `[Event "Vienna"]
[Site "Vienna"]
[Date "1910.??.??"]
[White "Richard Réti"]
[Black "Savielly Tartakower"]
[Result "1-0"]
[ECO "B15"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Qd3 e5 6. dxe5 Qa5+ 7. Bd2 Qxe5 8. O-O-O Nxe4 9. Qd8+ Kxd8 10. Bg5+ Ke8 11. Rd8# 1-0`,
    puzzle: {
      id: 'master-pz-reti',
      plyBefore: 16, // after 8... Nxe4??
      playedBlunderSan: 'Nxe4',
      playedBlunderUci: 'f6e4',
      hint: 'Queen deflection sacrifice forcing double check and mate (10. Bg5+ Ke8 11. Rd8# or 10... Kc7 11. Bd8#).',
      badgeLabel: 'Forced Mate / M3',
      mateIn: 3,
      classification: 'blunder',
      dueOffsetMs: -1000 * 60 * 30, // featured active card #1 on load
      evalBeforeCp: -45,
      evalAfterCp: 1000,
      winDrop: 55.0,
    },
  },
  {
    id: 'master-immortal-1851',
    eco: 'C33',
    openingName: "King's Gambit Accepted (The Immortal Game)",
    eventTitle: 'The Immortal Game',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    year: '1851',
    venue: 'London',
    result: '1-0',
    sortOrder: 100,
    pgn: `[Event "The Immortal Game"]
[Site "London"]
[Date "1851.??.??"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]
[ECO "C33"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
    puzzle: {
      id: 'master-pz-immortal',
      plyBefore: 34, // after 17... Qxb2
      playedBlunderSan: 'Qxb2',
      playedBlunderUci: 'f6b2',
      hint: 'Quiet attacking move ignoring both rooks to seal the king in a mating net.',
      badgeLabel: 'Mating Net',
      classification: 'blunder',
      dueOffsetMs: -1000 * 60 * 5,
      evalBeforeCp: 180,
      evalAfterCp: 720,
      winDrop: 24.0,
    },
  },
];

export function buildSampleGames(): StoredGame[] {
  return MASTER_GAME_SEEDS.map((seed) => {
    const g = parsePgnToGame(seed.pgn, {
      id: seed.id,
      source: 'sample',
      userColor: 'w',
      ecoOverride: seed.eco,
      openingNameOverride: seed.openingName,
    });
    g.white = seed.white;
    g.black = seed.black;
    g.date = seed.year;
    g.venue = seed.venue;
    g.eventTitle = seed.eventTitle;
    g.result = seed.result;
    // Clear timeControl so no fake clock metadata appears for historic games
    g.timeControl = undefined;
    g.timeClass = 'classical';
    // Deterministic ordering: Opera Game first, Réti second, Immortal third
    g.timestamp = 1000000 + seed.sortOrder;
    g.analyzed = false;
    return g;
  });
}

/**
 * Derive all 3 historic master puzzle positions directly from their PGNs via chess.js.
 */
export function buildStarterPuzzles(): BlunderPuzzle[] {
  const now = Date.now();
  return MASTER_GAME_SEEDS.map((seed) => {
    const chess = new Chess();
    chess.loadPgn(seed.pgn);
    const history = chess.history({ verbose: true });

    const replay = new Chess();
    for (let i = 0; i < seed.puzzle.plyBefore; i++) {
      replay.move(history[i]);
    }
    const fen = replay.fen();
    const playerColor = replay.turn() as 'w' | 'b';
    const solutionMove = history[seed.puzzle.plyBefore];
    const solutionUci = `${solutionMove.from}${solutionMove.to}${solutionMove.promotion ?? ''}`;

    // Compute exact notation of preceding blunder (e.g. "8... Nxe4", "9... b5", "17... Qxb2")
    const prevMove = seed.puzzle.plyBefore > 0 ? history[seed.puzzle.plyBefore - 1] : undefined;
    const prevNum = Math.ceil(seed.puzzle.plyBefore / 2);
    const precedingMoveLabel = prevMove
      ? `${prevNum}${prevMove.color === 'b' ? '... ' : '. '}${prevMove.san}`
      : seed.puzzle.playedBlunderSan;

    const lineUci: string[] = [];
    const lineSan: string[] = [];
    for (let j = seed.puzzle.plyBefore; j < Math.min(history.length, seed.puzzle.plyBefore + 5); j++) {
      const m = history[j];
      lineUci.push(`${m.from}${m.to}${m.promotion ?? ''}`);
      lineSan.push(m.san);
    }

    return {
      id: seed.puzzle.id,
      gameId: seed.id,
      gameLabel: `${seed.white} vs. ${seed.black}`,
      fen,
      playerColor,
      ply: seed.puzzle.plyBefore + 1,
      moveNumber: Math.floor(seed.puzzle.plyBefore / 2) + 1,
      playedMoveSan: seed.puzzle.playedBlunderSan,
      playedMoveUci: seed.puzzle.playedBlunderUci,
      precedingMoveLabel,
      bestMoveSan: solutionMove.san,
      bestMoveUci: solutionUci,
      bestLineUci: lineUci,
      bestLineSan: lineSan,
      winDrop: seed.puzzle.winDrop,
      evalBeforeCp: seed.puzzle.evalBeforeCp,
      evalAfterCp: seed.puzzle.evalAfterCp,
      // Historic games have no [%clk] tags
      clockRemaining: undefined,
      classification: seed.puzzle.classification,
      openingName: `${seed.eco} · ${seed.openingName}`,
      hint: seed.puzzle.hint,
      badgeLabel: seed.puzzle.badgeLabel,
      mateIn: seed.puzzle.mateIn,
      venue: `${seed.year} · ${seed.venue}`,
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueDate: now + seed.puzzle.dueOffsetMs,
      streak: 0,
      attempts: 0,
      solvedCount: 0,
      mastered: false,
      createdAt: now,
    };
  }).sort((a, b) => a.dueDate - b.dueDate);
}

export const CURATED_ENDGAMES: EndgameScenario[] = [
  {
    id: 'eg-lucena',
    title: 'Lucena Position — Build the Bridge',
    category: 'Lucena',
    difficulty: 'Core',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    hint: 'Lift your rook to the 4th rank with Rc4 (the bridge), then step out to shield against checks.',
  },
  {
    id: 'eg-philidor',
    title: 'Philidor Position — 6th-Rank Defense',
    category: 'Philidor',
    difficulty: 'Core',
    fen: '4k3/8/8/4PK2/8/8/8/r3R3 b - - 0 1',
    playerColor: 'b',
    goal: 'draw',
    hint: 'Hold the rook passively on the 6th rank (Ra6) until the pawn advances, then drop to the 1st rank to deliver endless checks.',
  },
  {
    id: 'eg-opposition',
    title: 'Key Square Pawn Opposition',
    category: 'Opposition',
    difficulty: 'Core',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    hint: 'Seize distant opposition and push your king ahead of the pawn onto d6/e6/f6.',
  },
  {
    id: 'eg-bishop-knight',
    title: 'Bishop vs. Knight — Outer Wing Pawn',
    category: 'Minor Pieces',
    difficulty: 'Sharp',
    fen: '8/8/5k2/4n3/2B2K2/6P1/8/8 w - - 0 1',
    playerColor: 'w',
    goal: 'win',
    hint: 'Centralize the bishop to cut off knight jumps while escorting the passed g-pawn.',
  },
  {
    id: 'eg-rook-pawn',
    title: 'Rook vs. Connected Passed Pawns',
    category: 'Rook vs Pawn',
    difficulty: 'Master',
    fen: '8/8/8/3k4/8/2pp4/3K4/5R2 w - - 0 1',
    playerColor: 'w',
    goal: 'draw',
    hint: 'Attack from behind and use timely checks to prevent the enemy king from shielding the c3/d3 duo.',
  },
];
