import type {
  AnalyzedMove,
  BlunderPuzzle,
  EvalScore,
  StoredGame,
} from '../types/chess';
import {
  classifyMove,
  computeAggregateAccuracy,
  computeMoveAccuracy,
  computePhaseMetrics,
  scoreToWinPercent,
} from '../lib/evalMath';
import { getMaterialFromFen } from '../lib/evalMath';
import { StockfishEngine } from './stockfishWorker';

export interface AnalysisProgress {
  currentPly: number;
  totalPlies: number;
  percent: number;
  depth: number;
  targetDepth: number;
  status: string;
}

export interface AnalysisResult {
  game: StoredGame;
  puzzles: BlunderPuzzle[];
}

/**
 * Run a full client-side Stockfish analysis across every ply of a game,
 * producing per-move evaluations, Lichess Win%/Accuracy%, classifications,
 * phase breakdowns, and auto-extracted blunder puzzles.
 */
export async function analyzeFullGame(params: {
  game: StoredGame;
  targetDepth?: number;
  engine: StockfishEngine;
  signal?: AbortSignal;
  onProgress?: (progress: AnalysisProgress) => void;
}): Promise<AnalysisResult> {
  const { game, engine, signal, onProgress } = params;
  const targetDepth = params.targetDepth ?? 12;
  const totalPlies = game.moves.length;

  if (totalPlies === 0) {
    return { game, puzzles: [] };
  }

  await engine.init();

  const evals: EvalScore[] = [];
  const secondBestGap: Array<number | undefined> = [];

  // Position 0 (startFen)
  onProgress?.({
    currentPly: 0,
    totalPlies,
    percent: 2,
    depth: 0,
    targetDepth,
    status: 'Evaluating opening position…',
  });

  const startLines = await engine.evaluatePosition({
    fen: game.startFen,
    depth: Math.min(targetDepth, 10),
    movetimeMs: 420,
    multiPv: 2,
    signal,
  });
  evals.push(StockfishEngine.lineToScore(startLines[0]));
  if (startLines.length >= 2) {
    const color = (game.startFen.split(' ')[1] as 'w' | 'b') || 'w';
    const w1 = scoreToWinPercent(StockfishEngine.lineToScore(startLines[0]), color);
    const w2 = scoreToWinPercent(StockfishEngine.lineToScore(startLines[1]), color);
    secondBestGap.push(Math.max(0, w1 - w2));
  } else {
    secondBestGap.push(undefined);
  }

  for (let i = 0; i < totalPlies; i++) {
    if (signal?.aborted) {
      throw new DOMException('Analysis cancelled', 'AbortError');
    }
    const move = game.moves[i];
    const pct = Math.round(((i + 1) / totalPlies) * 96) + 2;
    onProgress?.({
      currentPly: i + 1,
      totalPlies,
      percent: Math.min(99, pct),
      depth: targetDepth,
      targetDepth,
      status: `Ply ${i + 1}/${totalPlies} · ${move.san}`,
    });

    // Use slightly faster budget on deep opening book plies
    const moveDepth = i < 10 ? Math.min(targetDepth, 10) : targetDepth;
    const movetime = i < 10 ? 320 : 560;

    const lines = await engine.evaluatePosition({
      fen: move.fenAfter,
      depth: moveDepth,
      movetimeMs: movetime,
      multiPv: 2,
      signal,
    });

    const topScore = StockfishEngine.lineToScore(lines[0]);
    evals.push(topScore);

    if (lines.length >= 2) {
      const nextColor = (move.fenAfter.split(' ')[1] as 'w' | 'b') || 'w';
      const w1 = scoreToWinPercent(StockfishEngine.lineToScore(lines[0]), nextColor);
      const w2 = scoreToWinPercent(StockfishEngine.lineToScore(lines[1]), nextColor);
      secondBestGap.push(Math.max(0, w1 - w2));
    } else {
      secondBestGap.push(undefined);
    }
  }

  const analyzedMoves: AnalyzedMove[] = game.moves.map((m, idx) => {
    const evalBefore = evals[idx];
    const evalAfter = evals[idx + 1];
    const winBefore = scoreToWinPercent(evalBefore, m.color);
    const winAfter = scoreToWinPercent(evalAfter, m.color);
    const winDrop = Math.max(0, winBefore - winAfter);
    const isExactBest = Boolean(evalBefore.bestMoveUci && evalBefore.bestMoveUci === m.uci);
    const accuracy = computeMoveAccuracy(winBefore, winAfter);

    const matBefore = getMaterialFromFen(m.fenBefore);
    const matAfter = getMaterialFromFen(m.fenAfter);
    const deltaBefore =
      m.color === 'w'
        ? matBefore.whiteTotal - matBefore.blackTotal
        : matBefore.blackTotal - matBefore.whiteTotal;
    const deltaAfter =
      m.color === 'w'
        ? matAfter.whiteTotal - matAfter.blackTotal
        : matAfter.blackTotal - matAfter.whiteTotal;

    const isBook = m.ply <= 6 && winDrop < 2.2;
    const classification = classifyMove({
      winBefore,
      winAfter,
      isExactBest,
      isBook,
      materialDeltaBefore: deltaBefore,
      materialDeltaAfter: deltaAfter,
      secondBestGapPercent: secondBestGap[idx],
    });

    const bestMoveUci = evalBefore.bestMoveUci;
    const bestLineSan =
      evalBefore.pv && evalBefore.pv.length > 0
        ? uciQuickSan(m.fenBefore, evalBefore.pv.slice(0, 5))
        : undefined;

    return {
      ...m,
      evalBefore,
      evalAfter,
      winBefore: Math.round(winBefore * 10) / 10,
      winAfter: Math.round(winAfter * 10) / 10,
      winDrop: Math.round(winDrop * 10) / 10,
      accuracy: Math.round(accuracy * 10) / 10,
      classification,
      bestMoveUci,
      bestMoveSan: bestLineSan?.[0],
      bestLineSan,
    };
  });

  const whiteAccuracy = Math.round(computeAggregateAccuracy(analyzedMoves, 'w') * 10) / 10;
  const blackAccuracy = Math.round(computeAggregateAccuracy(analyzedMoves, 'b') * 10) / 10;

  const updatedGame: StoredGame = {
    ...game,
    analyzed: true,
    analyzedDepth: targetDepth,
    whiteAccuracy,
    blackAccuracy,
    moves: analyzedMoves,
    whitePhases: computePhaseMetrics(analyzedMoves, 'w'),
    blackPhases: computePhaseMetrics(analyzedMoves, 'b'),
  };

  const puzzles = extractBlunderPuzzles(updatedGame);

  onProgress?.({
    currentPly: totalPlies,
    totalPlies,
    percent: 100,
    depth: targetDepth,
    targetDepth,
    status: `Complete · ${puzzles.length} puzzles extracted`,
  });

  return { game: updatedGame, puzzles };
}

import { uciLineToSan } from '../lib/pgnParser';
function uciQuickSan(fen: string, pv: string[]): string[] {
  return uciLineToSan(fen, pv, 5);
}

/**
 * Extract Blunder and Mistake/Missed-Win puzzles automatically from an analyzed game.
 */
export function extractBlunderPuzzles(game: StoredGame): BlunderPuzzle[] {
  const puzzles: BlunderPuzzle[] = [];
  const targetColor = game.userColor;

  for (const m of game.moves) {
    if (targetColor && m.color !== targetColor) continue;
    const drop = m.winDrop ?? 0;
    const isTacticalMiss =
      m.classification === 'blunder' ||
      (m.classification === 'mistake' && drop >= 11);

    if (!isTacticalMiss) continue;
    if (!m.bestMoveUci || m.bestMoveUci === m.uci) continue;

    puzzles.push({
      id: `pz-${game.id}-${m.ply}`,
      gameId: game.id,
      gameLabel: `${game.white} vs ${game.black}`,
      fen: m.fenBefore,
      playerColor: m.color,
      ply: m.ply,
      moveNumber: m.moveNumber,
      playedMoveSan: m.san,
      playedMoveUci: m.uci,
      bestMoveSan: m.bestMoveSan ?? m.bestMoveUci,
      bestMoveUci: m.bestMoveUci,
      bestLineUci: m.evalBefore?.pv ?? [m.bestMoveUci],
      bestLineSan: m.bestLineSan ?? [m.bestMoveSan ?? m.bestMoveUci],
      winDrop: Math.round(drop * 10) / 10,
      evalBeforeCp: m.evalBefore?.cp ?? 0,
      evalAfterCp: m.evalAfter?.cp ?? 0,
      clockRemaining: m.clockRemaining,
      classification: m.classification ?? 'blunder',
      openingName: game.openingName,
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueDate: Date.now(),
      streak: 0,
      attempts: 0,
      solvedCount: 0,
      mastered: false,
      createdAt: Date.now(),
    });
  }

  return puzzles;
}
