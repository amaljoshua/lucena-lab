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
import type { AppPreferences, BlunderPuzzle, BoardArrow, WoodpeckerState } from '../../types/chess';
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

interface PuzzlesWorkspaceProps {
  puzzles: BlunderPuzzle[];
  woodpecker: WoodpeckerState;
  prefs: AppPreferences;
  onRatePuzzle: (puzzle: BlunderPuzzle, quality: 1 | 3 | 4 | 5) => void;
  onUpdateWoodpecker: (next: WoodpeckerState) => void;
  onDeletePuzzle: (id: string) => void;
  onResetDeck: () => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const PuzzlesWorkspace: React.FC<PuzzlesWorkspaceProps> = ({
  puzzles,
  woodpecker,
  prefs,
  onRatePuzzle,
  onUpdateWoodpecker,
  onDeletePuzzle,
  onResetDeck,
  onNotify,
}) => {
  const [deckMode, setDeckMode] = useState<'deck' | 'woodpecker'>('deck');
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
    if (deckMode === 'woodpecker') return puzzles;
    const now = Date.now();
    if (filter === 'due') {
      return puzzles.filter((p) => !p.mastered && p.dueDate <= now + 1000 * 60 * 5);
    }
    if (filter === 'mastered') {
      return puzzles.filter((p) => p.mastered);
    }
    return puzzles;
  }, [puzzles, filter, deckMode]);

  const activePuzzle =
    deckMode === 'woodpecker'
      ? visibleQueue[woodpecker.currentIndex % Math.max(1, visibleQueue.length)] ?? null
      : visibleQueue[activeIndex] ?? visibleQueue[0] ?? null;
  const hasClockData = activePuzzle?.clockRemaining !== undefined;

  useEffect(() => {
    if (!activePuzzle) return;
    setBoardFen(activePuzzle.fen);
    setStatus('thinking');
    setContinuationPly(0);
    setHintShown(false);
    setEngineThinking(false);

    if (activePuzzle.clockRemaining === undefined) {
      setTimePressure(false);
      setCountdown(null);
    } else if (timePressure) {
      setCountdown(Math.max(12, Math.min(180, Math.round(activePuzzle.clockRemaining))));
    } else {
      setCountdown(null);
    }
  }, [activePuzzle?.id, timePressure, activePuzzle?.clockRemaining]);

  useEffect(() => {
    if (!timePressure || countdown === null || status === 'solved' || !activePuzzle || !hasClockData) {
      return;
    }
    if (countdown <= 0) {
      playMoveSound('error', prefs.soundEnabled);
      onNotify('Flagged on the clock', 'Re-attempt this turning point under pressure.', 'crimson');
      return;
    }
    const id = window.setInterval(() => {
      setCountdown((c) => (c !== null ? Math.max(0, c - 1) : null));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timePressure, countdown, status, activePuzzle, hasClockData, prefs.soundEnabled, onNotify]);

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
        onNotify('Conversion verified', 'You held the winning line against Stockfish.', 'emerald');
        return;
      }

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
      if (deckMode === 'woodpecker') {
        const nextSolved = woodpecker.solvedInCycle + 1;
        const nextAttempts = woodpecker.attemptsInCycle + 1;
        const nextIdx = (woodpecker.currentIndex + 1) % Math.max(1, puzzles.length);
        const finishedCycle = nextSolved >= puzzles.length;
        if (finishedCycle) {
          const elapsed = Math.round((Date.now() - woodpecker.activeStartedAt) / 1000);
          onUpdateWoodpecker({
            ...woodpecker,
            currentCycle: woodpecker.currentCycle + 1,
            currentIndex: 0,
            activeStartedAt: Date.now(),
            solvedInCycle: 0,
            attemptsInCycle: 0,
            history: [
              ...woodpecker.history,
              {
                cycle: woodpecker.currentCycle,
                targetDays: Math.max(1, Math.round(28 / Math.pow(2, woodpecker.currentCycle - 1))),
                elapsedSeconds: elapsed,
                solved: nextSolved,
                total: puzzles.length,
                accuracy: Math.round((nextSolved / Math.max(1, nextAttempts)) * 100),
                completedAt: Date.now(),
              },
            ],
          });
          onNotify(
            `Woodpecker Cycle ${woodpecker.currentCycle} complete!`,
            `Starting Cycle ${woodpecker.currentCycle + 1} with halved target time.`,
            'emerald'
          );
        } else {
          onUpdateWoodpecker({
            ...woodpecker,
            currentIndex: nextIdx,
            solvedInCycle: nextSolved,
            attemptsInCycle: nextAttempts,
          });
        }
      }
      onNotify(
        'Puzzle solved',
        activePuzzle.mateIn
          ? `${activePuzzle.bestMoveSan} forces mate in ${activePuzzle.mateIn}.`
          : `${activePuzzle.bestMoveSan} is the winning continuation.`,
        'emerald'
      );
    } else {
      setStatus('wrong');
      if (deckMode === 'woodpecker') {
        onUpdateWoodpecker({
          ...woodpecker,
          attemptsInCycle: woodpecker.attemptsInCycle + 1,
        });
      }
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
    if (chess.isGameOver()) {
      setStatus('solved');
      return;
    }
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
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-4">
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
            label="Reset Queue"
            confirmLabel="Hold…"
            onConfirm={onResetDeck}
            icon={<RotateCcw className="h-3.5 w-3.5" />}
          />
        </div>
      </div>

      {/* Main layout: board + 3D depth-stacked card carousel */}
      <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col items-center gap-3">
          <div className="flex w-full max-w-[600px] flex-wrap items-center justify-between gap-2">
            <span className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
              {activePuzzle
                ? `${activePuzzle.playerColor === 'w' ? 'White' : 'Black'} to move · ${activePuzzle.openingName}`
                : 'Queue clear'}
            </span>
            <div className="flex items-center gap-2">
              {hasClockData ? (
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
              ) : (
                <span
                  title="This historical game PGN has no [%clk] timestamps"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap shrink-0"
                >
                  <Clock className="h-3.5 w-3.5" />
                  No clock data
                </span>
              )}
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

        {/* Right: Deck/Woodpecker toggle + 3D depth-stacked card carousel + SM-2 rating + queue */}
        <div className="flex min-h-0 w-full min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex w-fit rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
              {(
                [
                  { id: 'deck', label: 'Blunder Deck' },
                  { id: 'woodpecker', label: 'Woodpecker' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setDeckMode(m.id);
                    setActiveIndex(0);
                  }}
                  className={`relative rounded-md px-3 py-1 text-[11px] font-medium transition whitespace-nowrap shrink-0 ${
                    deckMode === m.id
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {deckMode === m.id && (
                    <motion.span
                      layoutId="puzzleModeTab"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </button>
              ))}
            </div>

            {deckMode === 'deck' ? (
              <div className="inline-flex w-fit rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
                {(['due', 'all', 'mastered'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setFilter(tab);
                      setActiveIndex(0);
                    }}
                    className={`relative rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition whitespace-nowrap shrink-0 ${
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
            ) : (
              <span className="font-mono-num text-[11px] font-semibold text-[var(--accent-amber)]">
                Cycle {woodpecker.currentCycle} · {woodpecker.solvedInCycle}/{puzzles.length}
              </span>
            )}
          </div>

          <div className="relative min-h-[230px] pt-2">
            {visibleQueue.slice(activeIndex, activeIndex + 3).map((card, i) => {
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
                    <div className="min-w-0">
                      <p className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-emerald)]">
                        {card.badgeLabel ?? `${card.classification} · -${card.winDrop.toFixed(1)}% Win`}
                      </p>
                      <h3 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                        {card.gameLabel}
                      </h3>
                      <p className="font-mono-num mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        After {card.precedingMoveLabel ?? card.playedMoveSan}
                        {card.venue ? ` · ${card.venue}` : ''}
                        {card.clockRemaining !== undefined
                          ? ` · ${formatClock(card.clockRemaining)}`
                          : ''}
                      </p>
                    </div>
                    <span className="font-mono-num shrink-0 rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                      EF {card.easeFactor.toFixed(2)}
                    </span>
                  </div>

                  {isFront && card.hint && (
                    <p className="hang-quote mt-3 text-xs font-medium leading-relaxed text-[var(--text-secondary)]">
                      “{card.hint}”
                    </p>
                  )}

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
                            Solution:{' '}
                            <span className="font-mono-num font-semibold">{card.bestMoveSan}</span>{' '}
                            ({card.bestLineSan.slice(0, 5).join(' ')})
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
                  Queue caught up
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                  Run a Debrief on another game to capture new turning-point puzzles.
                </p>
              </div>
            )}
          </div>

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
                          {p.gameLabel}
                        </p>
                        <p className="font-mono-num truncate text-[10px] font-medium text-[var(--text-muted)]">
                          After {p.precedingMoveLabel ?? p.playedMoveSan}
                          {p.venue ? ` · ${p.venue}` : ''}
                        </p>
                      </div>
                      <span className="font-mono-num shrink-0 text-[10px] font-semibold text-[var(--accent-emerald)]">
                        {p.mateIn ? `M${p.mateIn}` : `-${p.winDrop.toFixed(0)}%`}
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
