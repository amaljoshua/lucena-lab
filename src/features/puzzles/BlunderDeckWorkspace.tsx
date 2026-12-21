import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Clock,
  Flame,
  RotateCcw,
  Swords,
  Trash2,
} from 'lucide-react';
import type { AppPreferences, BlunderPuzzle, BoardArrow } from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import {
  CheckmarkDraw,
  HoldConfirmButton,
  OdometerNumber,
  SquashToggle,
  SwipeRow,
} from '../../components/ui/Primitives';
import { formatClock } from '../../lib/evalMath';
import { getSharedEngine } from '../../engine/stockfishWorker';
import { playMoveSound } from '../../lib/sound';

interface BlunderDeckWorkspaceProps {
  puzzles: BlunderPuzzle[];
  prefs: AppPreferences;
  onRatePuzzle: (puzzle: BlunderPuzzle, quality: 1 | 3 | 4 | 5) => void;
  onDeletePuzzle: (id: string) => void;
  onResetDeck: () => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const BlunderDeckWorkspace: React.FC<BlunderDeckWorkspaceProps> = ({
  puzzles,
  prefs,
  onRatePuzzle,
  onDeletePuzzle,
  onResetDeck,
  onNotify,
}) => {
  const [filter, setFilter] = useState<'due' | 'all' | 'mastered'>('due');
  const [activeIndex, setActiveIndex] = useState(0);
  const [timePressure, setTimePressure] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [boardFen, setBoardFen] = useState<string>('');
  const [status, setStatus] = useState<'thinking' | 'solved' | 'wrong' | 'continuation'>('thinking');
  const [continuationPly, setContinuationPly] = useState(0);
  const [engineThinking, setEngineThinking] = useState(false);
  const [hintShown, setHintShown] = useState(false);

  const visibleQueue = useMemo(() => {
    const now = Date.now();
    if (filter === 'due') {
      return puzzles.filter((p) => !p.mastered && p.dueDate <= now + 1000 * 60 * 5);
    }
    if (filter === 'mastered') {
      return puzzles.filter((p) => p.mastered);
    }
    return puzzles;
  }, [puzzles, filter]);

  const activePuzzle = visibleQueue[activeIndex] ?? visibleQueue[0] ?? null;

  useEffect(() => {
    if (!activePuzzle) return;
    setBoardFen(activePuzzle.fen);
    setStatus('thinking');
    setContinuationPly(0);
    setHintShown(false);
    setEngineThinking(false);
    setCountdown(
      timePressure
        ? Math.max(12, Math.min(180, Math.round(activePuzzle.clockRemaining ?? 45)))
        : null
    );
  }, [activePuzzle?.id, timePressure]);

  // Countdown tick for Time-Pressure Replay Mode
  useEffect(() => {
    if (!timePressure || countdown === null || status === 'solved' || !activePuzzle) return;
    if (countdown <= 0) {
      playMoveSound('error', prefs.soundEnabled);
      onNotify('Flagged on the clock', 'Re-attempt this blunder under pressure.', 'crimson');
      return;
    }
    const id = window.setInterval(() => {
      setCountdown((c) => (c !== null ? Math.max(0, c - 1) : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timePressure, countdown, status, activePuzzle, prefs.soundEnabled, onNotify]);

  const dueCount = useMemo(
    () => puzzles.filter((p) => !p.mastered && p.dueDate <= Date.now() + 1000 * 60 * 5).length,
    [puzzles]
  );
  const masteredCount = useMemo(() => puzzles.filter((p) => p.mastered).length, [puzzles]);
  const topStreak = useMemo(
    () => puzzles.reduce((max, p) => Math.max(max, p.streak), 0),
    [puzzles]
  );

  const arrows: BoardArrow[] = useMemo(() => {
    if (!activePuzzle) return [];
    if (hintShown && status === 'thinking') {
      return [
        {
          from: activePuzzle.bestMoveUci.slice(0, 2),
          to: activePuzzle.bestMoveUci.slice(2, 4),
          color: 'emerald',
        },
      ];
    }
    return [];
  }, [activePuzzle, hintShown, status]);

  const handleMove = async (mv: { from: string; to: string; promotion?: string }) => {
    if (!activePuzzle || engineThinking || status === 'solved') return;

    const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;

    if (status === 'continuation') {
      const chess = new Chess(boardFen);
      const played = chess.move(mv);
      if (!played) return;
      setBoardFen(chess.fen());
      playMoveSound('move', prefs.soundEnabled);

      const nextCount = continuationPly + 1;
      setContinuationPly(nextCount);
      if (nextCount >= 4 || chess.isGameOver()) {
        setStatus('solved');
        playMoveSound('success', prefs.soundEnabled);
        onNotify('Conversion verified', 'You held the line against Stockfish.', 'emerald');
        return;
      }

      // Let Stockfish reply
      setEngineThinking(true);
      const replyUci = await getSharedEngine().findBestMove(chess.fen(), 10, 520);
      setEngineThinking(false);
      if (replyUci && replyUci.length >= 4) {
        try {
          chess.move({
            from: replyUci.slice(0, 2),
            to: replyUci.slice(2, 4),
            promotion: replyUci[4],
          });
          setBoardFen(chess.fen());
          playMoveSound('move', prefs.soundEnabled);
        } catch {
          // ignore
        }
      }
      return;
    }

    // Main puzzle check
    const matchesBest = uci === activePuzzle.bestMoveUci;
    const chess = new Chess(boardFen);
    let moved = null;
    try {
      moved = chess.move(mv);
    } catch {
      return;
    }
    if (!moved) return;

    if (matchesBest || moved.san === activePuzzle.bestMoveSan) {
      setBoardFen(chess.fen());
      setStatus('solved');
      playMoveSound('success', prefs.soundEnabled);
      onNotify('Puzzle solved', `${activePuzzle.bestMoveSan} recovers +${activePuzzle.winDrop.toFixed(1)}% Win.`, 'emerald');
    } else {
      setStatus('wrong');
      playMoveSound('error', prefs.soundEnabled);
      window.setTimeout(() => {
        setBoardFen(activePuzzle.fen);
        setStatus('thinking');
      }, 650);
    }
  };

  const startContinuationDrill = async () => {
    if (!activePuzzle) return;
    const chess = new Chess(activePuzzle.fen);
    try {
      chess.move({
        from: activePuzzle.bestMoveUci.slice(0, 2),
        to: activePuzzle.bestMoveUci.slice(2, 4),
        promotion: activePuzzle.bestMoveUci[4],
      });
    } catch {
      // fall through
    }
    setBoardFen(chess.fen());
    setStatus('continuation');
    setContinuationPly(0);
    setEngineThinking(true);
    const reply = await getSharedEngine().findBestMove(chess.fen(), 10, 500);
    setEngineThinking(false);
    if (reply && reply.length >= 4) {
      try {
        chess.move({
          from: reply.slice(0, 2),
          to: reply.slice(2, 4),
          promotion: reply[4],
        });
        setBoardFen(chess.fen());
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header stats strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
          <p className="text-[11px] font-medium text-[var(--text-secondary)]">Due for review</p>
          <p className="mt-1 text-xl font-semibold text-[var(--text-primary)]">
            <OdometerNumber value={dueCount} />
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
          <p className="text-[11px] font-medium text-[var(--text-secondary)]">Mastered cards</p>
          <p className="mt-1 text-xl font-semibold text-[var(--accent-emerald)]">
            <OdometerNumber value={masteredCount} />
          </p>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
          <div>
            <p className="text-[11px] font-medium text-[var(--text-secondary)]">Best streak</p>
            <p className="mt-1 flex items-center gap-1.5 text-xl font-semibold text-[var(--text-primary)]">
              <Flame className="h-4 w-4 text-[var(--accent-amber)]" />
              <OdometerNumber value={topStreak} />
            </p>
          </div>
          <HoldConfirmButton
            label="Reset Deck"
            confirmLabel="Hold…"
            onConfirm={onResetDeck}
            icon={<RotateCcw className="h-3.5 w-3.5" />}
          />
        </div>
      </div>

      {/* Main layout: board + 3D depth-stacked card carousel */}
      <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex flex-col items-center gap-3">
          <div className="flex w-full max-w-[600px] items-center justify-between gap-2">
            <span className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
              {activePuzzle
                ? `${activePuzzle.playerColor === 'w' ? 'White' : 'Black'} to move · ${activePuzzle.openingName}`
                : 'Queue clear'}
            </span>
            <div className="flex items-center gap-2">
              <SquashToggle
                active={timePressure}
                onClick={() => setTimePressure((v) => !v)}
                label={
                  timePressure && countdown !== null
                    ? formatClock(countdown)
                    : 'Time Pressure'
                }
                icon={<Clock className="h-3.5 w-3.5" />}
              />
            </div>
          </div>

          <div className="relative w-full max-w-[600px]">
            <ChessBoard
              fen={
                boardFen ||
                activePuzzle?.fen ||
                'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
              }
              orientation={activePuzzle?.playerColor ?? 'w'}
              arrows={arrows}
              interactive={Boolean(activePuzzle)}
              onMove={handleMove}
              highlightColor={
                status === 'wrong' ? 'crimson' : status === 'solved' ? 'emerald' : null
              }
            />

            {/* SVG Checkmark Draw overlay on solve */}
            <AnimatePresence>
              {status === 'solved' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="pointer-events-none absolute right-4 top-4 rounded-2xl border border-[var(--accent-emerald)] bg-[var(--bg-elevated)]/95 p-2 shadow-emerald"
                >
                  <CheckmarkDraw size={38} />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right: 3D depth-stacked card carousel + SM-2 rating + queue */}
        <div className="flex min-h-0 flex-col gap-3">
          {/* Filter pills */}
          <div className="inline-flex w-fit rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            {(['due', 'all', 'mastered'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setFilter(tab);
                  setActiveIndex(0);
                }}
                className={`relative rounded-md px-3 py-1 text-[11px] font-medium capitalize transition whitespace-nowrap shrink-0 ${
                  filter === tab
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {filter === tab && (
                  <motion.span
                    layoutId="puzzleFilterTab"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
                  />
                )}
                <span className="relative z-10">{tab}</span>
              </button>
            ))}
          </div>

          {/* 3D Depth-Stacked Card Carousel */}
          <div className="relative min-h-[210px] pt-2">
            {visibleQueue.slice(0, 3).map((card, i) => {
              const isFront = i === 0;
              return (
                <motion.div
                  key={card.id}
                  layout
                  animate={{
                    scale: 1 - i * 0.045,
                    y: i * 10,
                    opacity: 1 - i * 0.25,
                    zIndex: 30 - i,
                  }}
                  transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  className={`${
                    isFront ? 'relative' : 'pointer-events-none absolute inset-x-0 top-2'
                  } rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 shadow-card`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-crimson)]">
                        {card.classification} · -{card.winDrop.toFixed(1)}% Win
                      </p>
                      <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                        {card.gameLabel}
                      </h3>
                      <p className="font-mono-num mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        Move {card.moveNumber} · Played {card.playedMoveSan}
                        {card.clockRemaining !== undefined
                          ? ` · ${formatClock(card.clockRemaining)}`
                          : ''}
                      </p>
                    </div>
                    <span className="font-mono-num rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                      EF {card.easeFactor.toFixed(2)}
                    </span>
                  </div>

                  {isFront && (
                    <div className="mt-4 space-y-2.5">
                      {status === 'continuation' ? (
                        <p className="text-xs font-medium text-[var(--accent-emerald)]">
                          {engineThinking
                            ? 'Stockfish is calculating defense…'
                            : `Beat the Engine: play ${Math.max(0, 4 - continuationPly)} more strong move(s).`}
                        </p>
                      ) : status === 'solved' ? (
                        <div className="space-y-2.5">
                          <p className="text-xs font-medium text-[var(--accent-emerald)]">
                            Best move: <span className="font-mono-num font-semibold">{card.bestMoveSan}</span>{' '}
                            ({card.bestLineSan.slice(0, 4).join(' ')})
                          </p>
                          <div className="grid grid-cols-4 gap-1.5">
                            {(
                              [
                                { q: 1 as const, label: 'Again' },
                                { q: 3 as const, label: 'Hard' },
                                { q: 4 as const, label: 'Good' },
                                { q: 5 as const, label: 'Easy' },
                              ] as const
                            ).map((btn) => (
                              <button
                                key={btn.q}
                                type="button"
                                onClick={() => onRatePuzzle(card, btn.q)}
                                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)] hover:bg-[var(--accent-emerald-soft)] whitespace-nowrap"
                              >
                                {btn.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setHintShown(true)}
                            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                          >
                            Show Hint Arrow
                          </button>
                          <button
                            type="button"
                            onClick={startContinuationDrill}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent-emerald)] hover:opacity-90 whitespace-nowrap shrink-0"
                          >
                            <Swords className="h-3.5 w-3.5" />
                            Beat the Engine
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              );
            })}

            {visibleQueue.length === 0 && (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-10 text-center">
                <CheckmarkDraw size={42} />
                <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Deck caught up
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                  Run Stockfish on another game to capture new blunder puzzles.
                </p>
              </div>
            )}
          </div>

          {/* Queue list with swipe-to-delete */}
          <div className="relative mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="border-b border-[var(--border-hairline)] px-3 py-2 text-[11px] font-semibold text-[var(--text-secondary)]">
              Queue ({visibleQueue.length})
            </div>
            <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 pb-10 pt-2">
              <AnimatePresence initial={false}>
                {visibleQueue.map((p, idx) => (
                  <SwipeRow
                    key={p.id}
                    actions={
                      <button
                        type="button"
                        aria-label="Delete puzzle"
                        onClick={() => onDeletePuzzle(p.id)}
                        className="rounded-lg bg-[var(--accent-crimson-soft)] p-2 text-[var(--accent-crimson)] whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    }
                  >
                    <button
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                        activePuzzle?.id === p.id
                          ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {p.openingName}
                        </p>
                        <p className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                          M{p.moveNumber} · {p.playedMoveSan} → ?
                        </p>
                      </div>
                      <span className="font-mono-num shrink-0 text-[10px] font-semibold text-[var(--accent-crimson)]">
                        -{p.winDrop.toFixed(0)}%
                      </span>
                    </button>
                  </SwipeRow>
                ))}
              </AnimatePresence>
            </div>
            <div className="fade-bottom-surface pointer-events-none absolute inset-x-0 bottom-0 h-8" />
          </div>
        </div>
      </div>
    </div>
  );
};
