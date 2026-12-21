import type {
  AnalyzedMove,
  EvalScore,
  GamePhase,
  MoveClassification,
  PhaseMetrics,
  PlayerColor,
} from '../types/chess';

/** Clamp a numeric value within [min, max]. */
export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Normalize an EvalScore into a clamped centipawn value in [-1000, 1000]
 * from White's perspective.
 */
export function scoreToClampedCp(score: EvalScore): number {
  if (typeof score.mate === 'number') {
    if (score.mate > 0) return 1000;
    if (score.mate < 0) return -1000;
    return 0;
  }
  return clamp(score.cp, -1000, 1000);
}

/**
 * Lichess open Win% formula:
 * Win% = 50 + 50 * (2 / (1 + e^(-0.00368208 * cp)) - 1)
 */
export function cpToWinPercent(cp: number): number {
  const clamped = clamp(cp, -1000, 1000);
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
  return clamp(raw, 0, 100);
}

/**
 * Win% from the perspective of `color`.
 */
export function scoreToWinPercent(score: EvalScore, color: PlayerColor): number {
  const whiteWin = cpToWinPercent(scoreToClampedCp(score));
  return color === 'w' ? whiteWin : 100 - whiteWin;
}

/**
 * Lichess open Accuracy% formula:
 * Accuracy% = clamp(103.1668 * e^(-0.04354 * (WinBefore - WinAfter)) - 3.1669, 0, 100)
 */
export function computeMoveAccuracy(winBefore: number, winAfter: number): number {
  const drop = Math.max(0, winBefore - winAfter);
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return clamp(raw, 0, 100);
}

/**
 * Classify a move by Win% drop, exact engine match, and brilliant sacrifice heuristic.
 */
export function classifyMove(params: {
  winBefore: number;
  winAfter: number;
  isExactBest: boolean;
  isBook?: boolean;
  materialDeltaAfter?: number; // player material minus opponent material after move
  materialDeltaBefore?: number;
  secondBestGapPercent?: number;
}): MoveClassification {
  if (params.isBook) return 'book';

  const drop = Math.max(0, params.winBefore - params.winAfter);

  // Brilliant heuristic: leaves player down material on immediate ply
  // while eval holds/improves and no simpler non-sacrifice move is within 3% Win%.
  const sacrificed =
    typeof params.materialDeltaBefore === 'number' &&
    typeof params.materialDeltaAfter === 'number' &&
    params.materialDeltaAfter < params.materialDeltaBefore &&
    params.materialDeltaAfter < 0;

  if (
    sacrificed &&
    drop < 2 &&
    params.winAfter >= 48 &&
    params.isExactBest &&
    (params.secondBestGapPercent === undefined || params.secondBestGapPercent >= 3)
  ) {
    return 'brilliant';
  }

  if (drop < 2) {
    return params.isExactBest ? 'best' : 'excellent';
  }
  if (drop < 5) return 'good';
  if (drop < 10) return 'inaccuracy';
  if (drop < 15) return 'mistake';
  return 'blunder';
}

/**
 * Compute aggregate game accuracy:
 * Average of the volatility-weighted mean and harmonic mean of per-move accuracies.
 */
export function computeAggregateAccuracy(moves: AnalyzedMove[], color: PlayerColor): number {
  const filtered = moves.filter(
    (m) => m.color === color && typeof m.accuracy === 'number' && m.classification !== 'book'
  );
  if (filtered.length === 0) return 0;

  const accuracies = filtered.map((m) => clamp(m.accuracy ?? 0, 1, 100));

  // Volatility weights based on sliding window of win% swings
  const winSeries = filtered.map((m) => m.winAfter ?? 50);
  const windowSize = clamp(Math.round(filtered.length / 10), 2, 8);
  let weightedSum = 0;
  let weightTotal = 0;

  for (let i = 0; i < filtered.length; i++) {
    const start = Math.max(0, i - Math.floor(windowSize / 2));
    const end = Math.min(winSeries.length - 1, i + Math.floor(windowSize / 2));
    const slice = winSeries.slice(start, end + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance =
      slice.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / slice.length;
    const stdDev = Math.sqrt(variance);
    const weight = clamp(stdDev, 0.5, 12);
    weightedSum += accuracies[i] * weight;
    weightTotal += weight;
  }

  const volatilityWeightedMean = weightTotal > 0 ? weightedSum / weightTotal : 0;

  // Harmonic mean
  const reciprocalSum = accuracies.reduce((acc, a) => acc + 1 / Math.max(1, a), 0);
  const harmonicMean = reciprocalSum > 0 ? accuracies.length / reciprocalSum : 0;

  return clamp((volatilityWeightedMean + harmonicMean) / 2, 0, 100);
}

/**
 * Compute per-phase metrics (accuracy, avg clock spent, blunders/mistakes/inaccuracies).
 */
export function computePhaseMetrics(
  moves: AnalyzedMove[],
  color: PlayerColor
): Record<GamePhase, PhaseMetrics> {
  const empty = (): PhaseMetrics => ({
    accuracy: 0,
    avgTimeSeconds: 0,
    moveCount: 0,
    blunders: 0,
    mistakes: 0,
    inaccuracies: 0,
  });

  const buckets: Record<GamePhase, AnalyzedMove[]> = {
    opening: [],
    middlegame: [],
    endgame: [],
  };

  for (const m of moves) {
    if (m.color === color) buckets[m.phase].push(m);
  }

  const out: Record<GamePhase, PhaseMetrics> = {
    opening: empty(),
    middlegame: empty(),
    endgame: empty(),
  };

  (['opening', 'middlegame', 'endgame'] as GamePhase[]).forEach((phase) => {
    const list = buckets[phase];
    if (list.length === 0) return;

    const accList = list.filter((m) => typeof m.accuracy === 'number').map((m) => m.accuracy!);
    const avgAcc =
      accList.length > 0 ? accList.reduce((a, b) => a + b, 0) / accList.length : 0;

    const timeList = list
      .filter((m) => typeof m.timeSpent === 'number' && m.timeSpent >= 0)
      .map((m) => m.timeSpent!);
    const avgTime =
      timeList.length > 0 ? timeList.reduce((a, b) => a + b, 0) / timeList.length : 0;

    out[phase] = {
      accuracy: Math.round(avgAcc * 10) / 10,
      avgTimeSeconds: Math.round(avgTime * 10) / 10,
      moveCount: list.length,
      blunders: list.filter((m) => m.classification === 'blunder').length,
      mistakes: list.filter((m) => m.classification === 'mistake').length,
      inaccuracies: list.filter((m) => m.classification === 'inaccuracy').length,
    };
  });

  return out;
}

/** Format an evaluation score for compact HUD display (e.g. "+1.42", "-0.35", "M4"). */
export function formatEval(score?: EvalScore): string {
  if (!score) return '0.00';
  if (typeof score.mate === 'number') {
    const sign = score.mate > 0 ? '+' : '-';
    return `${sign}M${Math.abs(score.mate)}`;
  }
  const pawns = score.cp / 100;
  const sign = pawns > 0.005 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

/** Format seconds into H:MM:SS or M:SS or 0.0s. */
export function formatClock(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '--:--';
  const clamped = Math.max(0, seconds);
  if (clamped < 10) return `0:0${clamped.toFixed(1)}`;
  const total = Math.floor(clamped);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Format move delta time cleanly. */
export function formatTimeSpent(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '';
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m${s > 0 ? ` ${s}s` : ''}`;
}

/** Compute material totals (non-king, non-pawn or full) from FEN placement. */
export function getMaterialFromFen(fen: string): {
  whitePieces: number;
  blackPieces: number;
  whiteTotal: number;
  blackTotal: number;
  hasQueens: boolean;
  minorPieces: number;
} {
  const placement = fen.split(' ')[0] ?? '';
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let whitePieces = 0;
  let blackPieces = 0;
  let whiteTotal = 0;
  let blackTotal = 0;
  let hasQueens = false;
  let minorPieces = 0;

  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!(lower in values)) continue;
    const isWhite = ch === ch.toUpperCase();
    const val = values[lower];
    if (isWhite) whiteTotal += val;
    else blackTotal += val;

    if (lower !== 'p' && lower !== 'k') {
      if (isWhite) whitePieces += val;
      else blackPieces += val;
    }
    if (lower === 'q') hasQueens = true;
    if (lower === 'n' || lower === 'b') minorPieces += 1;
  }

  return { whitePieces, blackPieces, whiteTotal, blackTotal, hasQueens, minorPieces };
}

/** Meta labels and semantic token names for move classifications. */
export const CLASSIFICATION_META: Record<
  MoveClassification,
  {
    label: string;
    symbol: string;
    colorVar: string;
    bgVar: string;
    tone: 'emerald' | 'amber' | 'crimson' | 'zinc';
  }
> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    colorVar: 'var(--accent-emerald)',
    bgVar: 'var(--accent-emerald-soft)',
    tone: 'emerald',
  },
  best: {
    label: 'Best',
    symbol: '★',
    colorVar: 'var(--accent-emerald)',
    bgVar: 'var(--accent-emerald-soft)',
    tone: 'emerald',
  },
  excellent: {
    label: 'Excellent',
    symbol: '!',
    colorVar: 'var(--accent-emerald)',
    bgVar: 'var(--accent-emerald-soft)',
    tone: 'emerald',
  },
  good: {
    label: 'Good',
    symbol: '·',
    colorVar: 'var(--text-secondary)',
    bgVar: 'var(--bg-hover)',
    tone: 'zinc',
  },
  book: {
    label: 'Book',
    symbol: 'B',
    colorVar: 'var(--text-secondary)',
    bgVar: 'var(--bg-hover)',
    tone: 'zinc',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    colorVar: 'var(--accent-amber)',
    bgVar: 'var(--accent-amber-soft)',
    tone: 'amber',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    colorVar: 'var(--accent-amber)',
    bgVar: 'var(--accent-amber-soft)',
    tone: 'amber',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    colorVar: 'var(--accent-crimson)',
    bgVar: 'var(--accent-crimson-soft)',
    tone: 'crimson',
  },
};
