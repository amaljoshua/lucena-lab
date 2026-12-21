import type { BlunderPuzzle, EndgameScenario, StoredGame } from '../types/chess';
import { parsePgnToGame } from '../lib/pgnParser';
import { computeAggregateAccuracy, computeMoveAccuracy, computePhaseMetrics, classifyMove, scoreToWinPercent } from '../lib/evalMath';

const SAMPLE_PGNS: Array<{
  id: string;
  pgn: string;
  eco: string;
  openingName: string;
  userColor: 'w' | 'b';
  timestamp: number;
  timeClass: StoredGame['timeClass'];
}> = [
  {
    id: 'sample-caro-kann',
    eco: 'B12',
    openingName: 'Caro-Kann Defense · Advance Variation',
    userColor: 'w',
    timestamp: Date.now() - 1000 * 60 * 48,
    timeClass: 'rapid',
    pgn: `[Event "Rapid Match"]
[Site "Lucena Lab Archive"]
[Date "2026.12.20"]
[White "You"]
[Black "K. Lindqvist"]
[WhiteElo "1842"]
[BlackElo "1875"]
[Result "1-0"]
[TimeControl "600+5"]
[ECO "B12"]

1. e4 {[%clk 0:10:00][%eval 0.25]} 1... c6 {[%clk 0:09:58][%eval 0.30]}
2. d4 {[%clk 0:09:57][%eval 0.35]} 2... d5 {[%clk 0:09:54][%eval 0.30]}
3. e5 {[%clk 0:09:54][%eval 0.22]} 3... Bf5 {[%clk 0:09:50][%eval 0.28]}
4. Nf3 {[%clk 0:09:49][%eval 0.25]} 4... e6 {[%clk 0:09:46][%eval 0.24]}
5. Be2 {[%clk 0:09:44][%eval 0.32]} 5... c5 {[%clk 0:09:38][%eval 0.36]}
6. Be3 {[%clk 0:09:36][%eval 0.40]} 6... cxd4 {[%clk 0:09:26][%eval 0.30]}
7. Nxd4 {[%clk 0:09:31][%eval 0.42]} 7... Ne7 {[%clk 0:09:18][%eval 0.50]}
8. O-O {[%clk 0:09:24][%eval 0.45]} 8... Nbc6 {[%clk 0:09:05][%eval 0.48]}
9. Bb5 {[%clk 0:09:06][%eval 0.20]} 9... a6 {[%clk 0:08:52][%eval 0.32]}
10. Bxc6+ {[%clk 0:08:58][%eval 0.15]} 10... Nxc6 {[%clk 0:08:45][%eval 0.18]}
11. Nxf5 {[%clk 0:08:46][%eval 0.34]} 11... exf5 {[%clk 0:08:38][%eval 0.36]}
12. c4 {[%clk 0:08:21][%eval 0.65]} 12... d4 {[%clk 0:08:11][%eval 0.90]}
13. Bf4 {[%clk 0:07:59][%eval -0.15]} 13... Be7 {[%clk 0:07:45][%eval 0.12]}
14. Qd3 {[%clk 0:07:40][%eval 0.28]} 14... g6 {[%clk 0:07:18][%eval 0.52]}
15. Nd2 {[%clk 0:07:22][%eval 0.55]} 15... O-O {[%clk 0:07:02][%eval 0.60]}
16. Nf3 {[%clk 0:07:04][%eval 0.64]} 16... Qd7 {[%clk 0:06:35][%eval 0.85]}
17. Rad1 {[%clk 0:06:40][%eval 0.95]} 17... Rfd8 {[%clk 0:06:08][%eval 1.05]}
18. a3 {[%clk 0:06:15][%eval 0.88]} 18... a5 {[%clk 0:05:45][%eval 0.92]}
19. Rfe1 {[%clk 0:05:42][%eval 1.15]} 19... Qe6 {[%clk 0:05:10][%eval 1.38]}
20. h4 {[%clk 0:05:06][%eval 1.62]} 20... Rd7 {[%clk 0:04:32][%eval 1.85]}
21. h5 {[%clk 0:04:35][%eval 2.10]} 21... Rad8 {[%clk 0:03:54][%eval 2.35]}
22. Bg5 {[%clk 0:03:58][%eval 2.40]} 22... Bxg5 {[%clk 0:03:18][%eval 2.75]}
23. Nxg5 {[%clk 0:03:49][%eval 2.90]} 23... Qe7 {[%clk 0:02:51][%eval 3.10]}
24. f4 {[%clk 0:03:14][%eval 3.25]} 24... Re8 {[%clk 0:02:19][%eval 3.80]}
25. e6 {[%clk 0:02:44][%eval 4.95]} 25... fxe6 {[%clk 0:02:04][%eval 5.30]}
26. Rxe6 {[%clk 0:02:32][%eval 5.95]} 26... Qxe6 {[%clk 0:01:49][%eval 6.40]}
27. Nxe6 {[%clk 0:02:27][%eval 6.50]} 27... Rxe6 {[%clk 0:01:40][%eval 6.55]}
28. hxg6 {[%clk 0:02:11][%eval 6.95]} 28... hxg6 {[%clk 0:01:28][%eval 7.10]}
29. c5 {[%clk 0:01:55][%eval 7.35]} 29... Re3 {[%clk 0:01:02][%eval 7.90]}
30. Qc4+ {[%clk 0:01:42][%eval 8.40]} 30... Kg7 {[%clk 0:00:54][%eval 8.60]}
31. b4 {[%clk 0:01:21][%eval 8.95]} 31... axb4 {[%clk 0:00:40][%eval 9.20]}
32. axb4 {[%clk 0:01:12][%eval 9.40]} 1-0`,
  },
  {
    id: 'sample-sicilian-tilt',
    eco: 'B35',
    openingName: 'Sicilian Accelerated Dragon',
    userColor: 'b',
    timestamp: Date.now() - 1000 * 60 * 24,
    timeClass: 'blitz',
    pgn: `[Event "Blitz Arena"]
[Site "Lucena Lab Archive"]
[Date "2026.12.20"]
[White "M. Reyes"]
[Black "You"]
[WhiteElo "1860"]
[BlackElo "1838"]
[Result "1-0"]
[TimeControl "300+3"]
[ECO "B35"]

1. e4 {[%clk 0:05:00][%eval 0.25]} 1... c5 {[%clk 0:04:58][%eval 0.30]}
2. Nf3 {[%clk 0:04:56][%eval 0.28]} 2... Nc6 {[%clk 0:04:55][%eval 0.32]}
3. d4 {[%clk 0:04:53][%eval 0.38]} 3... cxd4 {[%clk 0:04:52][%eval 0.35]}
4. Nxd4 {[%clk 0:04:50][%eval 0.36]} 4... g6 {[%clk 0:04:49][%eval 0.42]}
5. c4 {[%clk 0:04:46][%eval 0.55]} 5... Bg7 {[%clk 0:04:45][%eval 0.50]}
6. Be3 {[%clk 0:04:42][%eval 0.54]} 6... Nf6 {[%clk 0:04:41][%eval 0.52]}
7. Nc3 {[%clk 0:04:39][%eval 0.50]} 7... O-O {[%clk 0:04:36][%eval 0.62]}
8. Be2 {[%clk 0:04:35][%eval 0.60]} 8... d6 {[%clk 0:04:30][%eval 0.66]}
9. O-O {[%clk 0:04:31][%eval 0.64]} 9... Bd7 {[%clk 0:04:22][%eval 0.68]}
10. Qd2 {[%clk 0:04:24][%eval 0.55]} 10... Nxd4 {[%clk 0:04:12][%eval 0.58]}
11. Bxd4 {[%clk 0:04:20][%eval 0.56]} 11... Bc6 {[%clk 0:04:04][%eval 0.60]}
12. f3 {[%clk 0:04:12][%eval 0.62]} 12... a5 {[%clk 0:03:49][%eval 0.64]}
13. b3 {[%clk 0:04:02][%eval 0.60]} 13... Nd7 {[%clk 0:03:35][%eval 0.68]}
14. Be3 {[%clk 0:03:54][%eval 0.70]} 14... Nc5 {[%clk 0:03:20][%eval 0.72]}
15. Rab1 {[%clk 0:03:40][%eval 0.68]} 15... Qb6 {[%clk 0:02:58][%eval 0.90]}
16. Rfc1 {[%clk 0:03:28][%eval 0.85]} 16... Rfc8 {[%clk 0:02:40][%eval 0.92]}
17. Nd5 {[%clk 0:03:11][%eval 1.15]} 17... Bxd5 {[%clk 0:02:19][%eval 1.10]}
18. cxd5 {[%clk 0:03:04][%eval 1.12]} 18... Qb4 {[%clk 0:01:49][%eval 1.35]}
19. Qd1 {[%clk 0:02:48][%eval 1.40]} 19... Qa3 {[%clk 0:01:28][%eval 2.10]}
20. Rc2 {[%clk 0:02:31][%eval 2.05]} 20... a4 {[%clk 0:00:58][%eval 4.85]}
21. b4 {[%clk 0:02:24][%eval 5.20]} 21... Qxe3+ {[%clk 0:00:46][%eval 0.45]}
22. Kh1 {[%clk 0:02:16][%eval -0.40]} 22... Nd7 {[%clk 0:00:34][%eval -0.30]}
23. Rxc8+ {[%clk 0:02:02][%eval 0.15]} 23... Rxc8 {[%clk 0:00:25][%eval 0.05]}
24. Bb5 {[%clk 0:01:55][%eval 0.35]} 24... Nb6 {[%clk 0:00:18][%eval -1.40]}
25. Bxa4 {[%clk 0:01:44][%eval 2.95]} 25... Nxa4 {[%clk 0:00:12][%eval -3.20]}
26. Qxa4 {[%clk 0:01:40][%eval 3.10]} 26... Rc1+ {[%clk 0:00:08][%eval -9.90]}
27. Rxc1 {[%clk 0:01:36][%eval 9.90]} 27... Qxc1+ {[%clk 0:00:05][%eval -10.00]} 1-0`,
  },
  {
    id: 'sample-london-draw',
    eco: 'D02',
    openingName: 'London System',
    userColor: 'w',
    timestamp: Date.now() - 1000 * 60 * 10,
    timeClass: 'blitz',
    pgn: `[Event "Blitz Match"]
[Site "Lucena Lab Archive"]
[Date "2026.12.20"]
[White "You"]
[Black "S. Takahashi"]
[WhiteElo "1832"]
[BlackElo "1849"]
[Result "1/2-1/2"]
[TimeControl "180+2"]
[ECO "D02"]

1. d4 {[%clk 0:03:00][%eval 0.20]} 1... d5 {[%clk 0:02:58][%eval 0.22]}
2. Bf4 {[%clk 0:02:57][%eval 0.12]} 2... Nf6 {[%clk 0:02:55][%eval 0.18]}
3. e3 {[%clk 0:02:55][%eval 0.14]} 3... c5 {[%clk 0:02:52][%eval 0.10]}
4. c3 {[%clk 0:02:53][%eval 0.16]} 4... Nc6 {[%clk 0:02:49][%eval 0.12]}
5. Nd2 {[%clk 0:02:50][%eval 0.15]} 5... Bf5 {[%clk 0:02:44][%eval 0.20]}
6. Ngf3 {[%clk 0:02:47][%eval 0.18]} 6... e6 {[%clk 0:02:40][%eval 0.20]}
7. Qb3 {[%clk 0:02:41][%eval 0.35]} 7... Qb6 {[%clk 0:02:32][%eval 0.28]}
8. Qxb6 {[%clk 0:02:35][%eval 0.10]} 8... axb6 {[%clk 0:02:29][%eval 0.12]}
9. Bb5 {[%clk 0:02:28][%eval 0.15]} 9... Nd7 {[%clk 0:02:20][%eval 0.22]}
10. O-O {[%clk 0:02:22][%eval 0.18]} 10... Be7 {[%clk 0:02:14][%eval 0.24]}
11. Rfe1 {[%clk 0:02:13][%eval 0.20]} 11... O-O {[%clk 0:02:08][%eval 0.16]}
12. e4 {[%clk 0:02:02][%eval 0.26]} 12... dxe4 {[%clk 0:01:57][%eval 0.30]}
13. Nxe4 {[%clk 0:01:58][%eval 0.32]} 13... Bxe4 {[%clk 0:01:49][%eval 0.28]}
14. Rxe4 {[%clk 0:01:54][%eval 0.30]} 14... Nf6 {[%clk 0:01:42][%eval 0.32]}
15. Ree1 {[%clk 0:01:46][%eval 0.25]} 15... Ra5 {[%clk 0:01:31][%eval 0.30]}
16. a4 {[%clk 0:01:38][%eval 0.35]} 16... Rfa8 {[%clk 0:01:20][%eval 0.32]}
17. Rad1 {[%clk 0:01:24][%eval 0.40]} 17... Nd5 {[%clk 0:01:08][%eval 0.22]}
18. Bg3 {[%clk 0:01:15][%eval 0.18]} 18... cxd4 {[%clk 0:00:58][%eval 0.15]}
19. Nxd4 {[%clk 0:01:09][%eval 0.20]} 19... Nxd4 {[%clk 0:00:50][%eval 0.18]}
20. Rxd4 {[%clk 0:01:05][%eval 0.16]} 20... Bf6 {[%clk 0:00:42][%eval 0.10]}
21. Rc4 {[%clk 0:00:54][%eval 0.08]} 21... g6 {[%clk 0:00:36][%eval 0.06]}
22. Bc7 {[%clk 0:00:44][%eval 0.05]} 22... Nxc7 {[%clk 0:00:30][%eval 0.04]}
23. Rxc7 {[%clk 0:00:41][%eval 0.05]} 23... Rb8 {[%clk 0:00:24][%eval 0.02]}
24. Rd1 {[%clk 0:00:32][%eval 0.12]} 24... Raa8 {[%clk 0:00:18][%eval 0.08]}
25. Rdd7 {[%clk 0:00:26][%eval 0.18]} 25... Rd8 {[%clk 0:00:14][%eval 0.10]}
26. Rxf7 {[%clk 0:00:18][%eval 0.05]} 26... Rd1+ {[%clk 0:00:10][%eval 0.00]}
27. Bf1 {[%clk 0:00:15][%eval 0.00]} 27... Be5 {[%clk 0:00:08][%eval 0.00]} 1/2-1/2`,
  },
];

export function buildSampleGames(): StoredGame[] {
  return SAMPLE_PGNS.map((item) => {
    const g = parsePgnToGame(item.pgn, {
      id: item.id,
      source: 'sample',
      userColor: item.userColor,
      ecoOverride: item.eco,
      openingNameOverride: item.openingName,
    });
    g.timestamp = item.timestamp;
    g.timeClass = item.timeClass;

    // Derive initial accuracies and move classes from embedded [%eval] tags
    const moves = g.moves.map((m) => {
      if (!m.evalBefore || !m.evalAfter) return m;
      const winBefore = scoreToWinPercent(m.evalBefore, m.color);
      const winAfter = scoreToWinPercent(m.evalAfter, m.color);
      const winDrop = Math.max(0, winBefore - winAfter);
      const accuracy = computeMoveAccuracy(winBefore, winAfter);
      const classification = classifyMove({
        winBefore,
        winAfter,
        isExactBest: winDrop < 0.8,
        isBook: m.ply <= 6 && winDrop < 2,
      });
      return {
        ...m,
        winBefore: Math.round(winBefore * 10) / 10,
        winAfter: Math.round(winAfter * 10) / 10,
        winDrop: Math.round(winDrop * 10) / 10,
        accuracy: Math.round(accuracy * 10) / 10,
        classification,
      };
    });

    g.moves = moves;
    g.analyzed = true;
    g.analyzedDepth = 18;
    g.whiteAccuracy = Math.round(computeAggregateAccuracy(moves, 'w') * 10) / 10;
    g.blackAccuracy = Math.round(computeAggregateAccuracy(moves, 'b') * 10) / 10;
    g.whitePhases = computePhaseMetrics(moves, 'w');
    g.blackPhases = computePhaseMetrics(moves, 'b');
    return g;
  });
}

export function buildStarterPuzzles(): BlunderPuzzle[] {
  const now = Date.now();
  return [
    {
      id: 'starter-pz-1',
      gameId: 'sample-sicilian-tilt',
      gameLabel: 'M. Reyes vs You',
      fen: 'r1r3k1/1p3pbp/3pp1p1/3P4/pPP1P3/q3BP2/R3B1PP/3Q2K1 b - - 0 21',
      playerColor: 'b',
      ply: 42,
      moveNumber: 21,
      playedMoveSan: 'Qxe3+',
      playedMoveUci: 'a3e3',
      bestMoveSan: 'Qxa2',
      bestMoveUci: 'a3a2',
      bestLineUci: ['a3a2', 'c2a2'],
      bestLineSan: ['Qxa2', 'Rxa2'],
      winDrop: 24.5,
      evalBeforeCp: -210,
      evalAfterCp: 320,
      clockRemaining: 46,
      classification: 'blunder',
      openingName: 'Sicilian Accelerated Dragon',
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueDate: now - 1000 * 60 * 10,
      streak: 0,
      attempts: 0,
      solvedCount: 0,
      mastered: false,
      createdAt: now - 1000 * 60 * 60,
    },
    {
      id: 'starter-pz-2',
      gameId: 'sample-caro-kann',
      gameLabel: 'You vs K. Lindqvist',
      fen: 'r3k2r/1b3ppp/p3p3/3pP3/1bP2P2/2N2N2/PP4PP/R1BQ1RK1 w kq - 0 13',
      playerColor: 'w',
      ply: 25,
      moveNumber: 13,
      playedMoveSan: 'Bf4',
      playedMoveUci: 'c1f4',
      bestMoveSan: 'cxd5',
      bestMoveUci: 'c4d5',
      bestLineUci: ['c4d5', 'b4c3', 'b2c3'],
      bestLineSan: ['cxd5', 'Bxc3', 'bxc3'],
      winDrop: 16.8,
      evalBeforeCp: 165,
      evalAfterCp: -35,
      clockRemaining: 479,
      classification: 'blunder',
      openingName: 'Caro-Kann Defense',
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueDate: now - 1000 * 60 * 5,
      streak: 0,
      attempts: 0,
      solvedCount: 0,
      mastered: false,
      createdAt: now - 1000 * 60 * 50,
    },
    {
      id: 'starter-pz-3',
      gameId: 'sample-tactic-fork',
      gameLabel: 'Drill · Tactical Back Rank',
      fen: '6k1/5ppp/4p3/8/8/2Q3P1/3r1PBP/6K1 b - - 0 28',
      playerColor: 'b',
      ply: 56,
      moveNumber: 28,
      playedMoveSan: 'h6',
      playedMoveUci: 'h7h6',
      bestMoveSan: 'Rd1+',
      bestMoveUci: 'd2d1',
      bestLineUci: ['d2d1', 'g2f1', 'd1f1', 'g1f1'],
      bestLineSan: ['Rd1+', 'Bf1', 'Rxf1+', 'Kxf1'],
      winDrop: 31.2,
      evalBeforeCp: -550,
      evalAfterCp: 380,
      clockRemaining: 19,
      classification: 'blunder',
      openingName: 'Back-Rank Motif',
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueDate: now - 1000 * 60 * 2,
      streak: 0,
      attempts: 0,
      solvedCount: 0,
      mastered: false,
      createdAt: now - 1000 * 60 * 40,
    },
    {
      id: 'starter-pz-4',
      gameId: 'sample-tactic-pin',
      gameLabel: 'Drill · Center Conversion',
      fen: 'r2q1rk1/ppp2ppp/2n5/3pN3/1b1P4/2N5/PPP2PPP/R1BQ1RK1 w - - 0 11',
      playerColor: 'w',
      ply: 21,
      moveNumber: 11,
      playedMoveSan: 'Bd2',
      playedMoveUci: 'c1d2',
      bestMoveSan: 'Nxc6',
      bestMoveUci: 'e5c6',
      bestLineUci: ['e5c6', 'b7c6'],
      bestLineSan: ['Nxc6', 'bxc6'],
      winDrop: 12.4,
      evalBeforeCp: 145,
      evalAfterCp: 15,
      clockRemaining: 112,
      classification: 'mistake',
      openingName: 'Scotch Structure',
      reps: 1,
      intervalDays: 1,
      easeFactor: 2.5,
      dueDate: now + 1000 * 60 * 60 * 12,
      streak: 1,
      attempts: 1,
      solvedCount: 1,
      mastered: false,
      createdAt: now - 1000 * 60 * 90,
    },
  ];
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
