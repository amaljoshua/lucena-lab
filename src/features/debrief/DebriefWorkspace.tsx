import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  EyeOff,
  FlipVertical2,
  Image as ImageIcon,
  Link2,
  Play,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AnalyzedMove,
  AppPreferences,
  BoardArrow,
  EngineLine,
  EvalScore,
  StoredGame,
} from '../../types/chess';
import { ChessBoard, exportBoardSnapshotPng } from '../../components/chess/ChessBoard';
import { EvalBar } from '../../components/chess/EvalBar';
import { EvalGraph } from '../../components/chess/EvalGraph';
import {
  AnalyzerSkeleton,
  HoldConfirmButton,
  LiquidBookmark,
  MorphProgressButton,
  OdometerNumber,
  OriginMenu,
  SquashToggle,
  SwipeRow,
  TextDecode,
} from '../../components/ui/Primitives';
import {
  CLASSIFICATION_META,
  formatClock,
  formatEval,
  formatTimeSpent,
} from '../../lib/evalMath';
import { createShareLink } from '../../lib/edgeClient';
import { getSharedEngine } from '../../engine/stockfishWorker';
import { type AnalysisProgress } from '../../engine/gameAnalyzer';
import { playMoveSound } from '../../lib/sound';

interface DebriefWorkspaceProps {
  games: StoredGame[];
  activeGame: StoredGame | null;
  loading: boolean;
  prefs: AppPreferences;
  analysisProgress: AnalysisProgress | null;
  analyzing: boolean;
  onSelectGame: (game: StoredGame) => void;
  onDeleteGame: (id: string) => void;
  onClearGames: () => void;
  onToggleBookmark: (id: string) => void;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onAnalyzeActive: () => void;
  onCancelAnalysis: () => void;
  onImportPgnClick: () => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
  onJumpToPuzzles: () => void;
  duePuzzleCount: number;
}

/**
 * Smoothly scroll ONLY the inner Move Sheet container so the active move stays visible.
 * Never calls Element.scrollIntoView() and never scrolls the browser window.
 */
function scrollChildIntoContainer(
  container: HTMLElement | null,
  activeEl: HTMLElement | null
) {
  if (!container || !activeEl) return;
  // Only act when the container itself is actually scrollable
  if (container.scrollHeight <= container.clientHeight + 1) return;

  const cRect = container.getBoundingClientRect();
  const eRect = activeEl.getBoundingClientRect();
  const topPad = 10;
  const bottomPad = 42; // clearance for the bottom eased fade overlay

  if (eRect.top < cRect.top + topPad) {
    const delta = eRect.top - (cRect.top + topPad);
    container.scrollTo({
      top: Math.max(0, container.scrollTop + delta),
      behavior: 'smooth',
    });
  } else if (eRect.bottom > cRect.bottom - bottomPad) {
    const delta = eRect.bottom - (cRect.bottom - bottomPad);
    container.scrollTo({
      top: container.scrollTop + delta,
      behavior: 'smooth',
    });
  }
}

export const DebriefWorkspace: React.FC<DebriefWorkspaceProps> = ({
  games,
  activeGame,
  loading,
  prefs,
  analysisProgress,
  analyzing,
  onSelectGame,
  onDeleteGame,
  onClearGames,
  onToggleBookmark,
  onUpdatePrefs,
  onAnalyzeActive,
  onCancelAnalysis,
  onImportPgnClick,
  onNotify,
  onJumpToPuzzles,
  duePuzzleCount,
}) => {
  const [currentPly, setCurrentPly] = useState(0);
  const [customFen, setCustomFen] = useState<string | null>(null);
  const [liveEngineOn, setLiveEngineOn] = useState(false);
  const [liveLines, setLiveLines] = useState<EngineLine[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [retryStatus, setRetryStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [retryRevealed, setRetryRevealed] = useState(false);
  const [sheetTab, setSheetTab] = useState<'moves' | 'games'>('moves');
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);
  const moveListContainerRef = useRef<HTMLDivElement | null>(null);
  const engineAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setCurrentPly(0);
    setCustomFen(null);
    setRetryStatus('idle');
    setRetryRevealed(false);
  }, [activeGame?.id]);

  const activeMove: AnalyzedMove | null = useMemo(() => {
    if (!activeGame || currentPly <= 0) return null;
    return activeGame.moves[currentPly - 1] ?? null;
  }, [activeGame, currentPly]);

  const hasClockData = useMemo(
    () => Boolean(activeGame?.moves.some((m) => m.clockRemaining !== undefined)),
    [activeGame]
  );

  const currentFen = useMemo(() => {
    if (customFen) return customFen;
    if (!activeGame) return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    if (currentPly <= 0) return activeGame.startFen;
    return activeGame.moves[currentPly - 1]?.fenAfter ?? activeGame.startFen;
  }, [activeGame, currentPly, customFen]);

  const displayedEval: EvalScore | undefined = useMemo(() => {
    if (liveEngineOn && liveLines[0]) {
      return {
        cp: liveLines[0].cp,
        mate: liveLines[0].mate,
        depth: liveLines[0].depth,
        bestMoveUci: liveLines[0].pvUci[0],
        pv: liveLines[0].pvUci,
      };
    }
    if (activeMove?.evalAfter) return activeMove.evalAfter;
    if (currentPly === 0 && activeGame?.moves[0]?.evalBefore) {
      return activeGame.moves[0].evalBefore;
    }
    return { cp: 0, depth: 0 };
  }, [liveEngineOn, liveLines, activeMove, activeGame, currentPly]);

  useEffect(() => {
    if (sheetTab === 'moves') {
      scrollChildIntoContainer(moveListContainerRef.current, activeMoveRef.current);
    }
  }, [currentPly, sheetTab]);

  useEffect(() => {
    setRetryStatus('idle');
    setRetryRevealed(false);
  }, [currentPly]);

  useEffect(() => {
    engineAbortRef.current?.abort();
    if (!liveEngineOn) {
      setLiveLines([]);
      return;
    }
    const ac = new AbortController();
    engineAbortRef.current = ac;
    getSharedEngine()
      .evaluatePosition({
        fen: currentFen,
        depth: 16,
        multiPv: 2,
        signal: ac.signal,
        onUpdate: (lines) => {
          if (!ac.signal.aborted) setLiveLines(lines);
        },
      })
      .catch(() => undefined);

    return () => ac.abort();
  }, [liveEngineOn, currentFen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!activeGame) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCustomFen(null);
        setCurrentPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCustomFen(null);
        setCurrentPly((p) => Math.min(activeGame.moves.length, p + 1));
      } else if (e.key === 'ArrowUp' || e.key === 'Home') {
        e.preventDefault();
        setCustomFen(null);
        setCurrentPly(0);
      } else if (e.key === 'ArrowDown' || e.key === 'End') {
        e.preventDefault();
        setCustomFen(null);
        setCurrentPly(activeGame.moves.length);
      } else if (e.key === ' ') {
        e.preventDefault();
        setLiveEngineOn((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeGame]);

  const isRetryTarget = useMemo(() => {
    if (!prefs.blunderRetryMode || !activeMove) return false;
    return (
      activeMove.classification === 'inaccuracy' ||
      activeMove.classification === 'mistake' ||
      activeMove.classification === 'blunder'
    );
  }, [prefs.blunderRetryMode, activeMove]);

  const hideArrowsForRetry = isRetryTarget && !retryRevealed && retryStatus !== 'correct';

  const arrows: BoardArrow[] = useMemo(() => {
    if (hideArrowsForRetry) return [];
    const list: BoardArrow[] = [];
    if (prefs.showThreatArrow && activeMove?.bestMoveUci && activeMove.bestMoveUci !== activeMove.uci) {
      list.push({
        from: activeMove.bestMoveUci.slice(0, 2),
        to: activeMove.bestMoveUci.slice(2, 4),
        color: 'emerald',
      });
    } else if (liveEngineOn && liveLines[0]?.pvUci[0]) {
      const u = liveLines[0].pvUci[0];
      list.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: 'emerald' });
    }
    return list;
  }, [hideArrowsForRetry, prefs.showThreatArrow, activeMove, liveEngineOn, liveLines]);

  const handleBoardMove = (mv: { from: string; to: string; promotion?: string }) => {
    if (hideArrowsForRetry && activeMove) {
      const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      if (activeMove.bestMoveUci && uci === activeMove.bestMoveUci) {
        setRetryStatus('correct');
        setRetryRevealed(true);
        playMoveSound('success', prefs.soundEnabled);
        onNotify('Best move found', `${activeMove.bestMoveSan ?? uci} saves the position.`, 'emerald');
      } else {
        setRetryStatus('wrong');
        playMoveSound('error', prefs.soundEnabled);
        onNotify('Not the strongest move', 'Try another candidate or reveal the engine line.', 'amber');
      }
      return;
    }

    try {
      const chess = new Chess(currentFen);
      const played = chess.move(mv);
      if (!played) return;
      setCustomFen(chess.fen());
      playMoveSound(
        chess.inCheck() ? 'check' : played.captured ? 'capture' : 'move',
        prefs.soundEnabled
      );
    } catch {
      // Ignore illegal move
    }
  };

  const moveRows = useMemo(() => {
    if (!activeGame) return [];
    const rows: Array<{ moveNumber: number; white?: AnalyzedMove; black?: AnalyzedMove }> = [];
    for (const m of activeGame.moves) {
      let row = rows[m.moveNumber - 1];
      if (!row) {
        row = { moveNumber: m.moveNumber };
        rows[m.moveNumber - 1] = row;
      }
      if (m.color === 'w') row.white = m;
      else row.black = m;
    }
    return rows.filter(Boolean);
  }, [activeGame]);

  const blunderCount = useMemo(
    () => activeGame?.moves.filter((m) => m.classification === 'blunder').length ?? 0,
    [activeGame]
  );

  const highlightTone = useMemo<'emerald' | 'amber' | 'crimson' | null>(() => {
    if (!activeMove?.classification || hideArrowsForRetry) return null;
    if (activeMove.classification === 'blunder') return 'crimson';
    if (activeMove.classification === 'mistake' || activeMove.classification === 'inaccuracy')
      return 'amber';
    return 'emerald';
  }, [activeMove, hideArrowsForRetry]);

  if (loading) return <AnalyzerSkeleton />;

  const boardFen = hideArrowsForRetry && activeMove ? activeMove.fenBefore : currentFen;
  const boardLastMove =
    hideArrowsForRetry || customFen
      ? null
      : activeMove
        ? { from: activeMove.from, to: activeMove.to }
        : null;

  const metaLine = [
    activeGame?.date,
    activeGame?.venue,
    activeGame?.timeControl,
    activeGame?.result,
    blunderCount > 0 ? `${blunderCount} blunder${blunderCount === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-3">
      {/* Compact action banner */}
      {duePuzzleCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              Drill {duePuzzleCount} turning-point puzzle{duePuzzleCount === 1 ? '' : 's'}
            </span>{' '}
            ready in your queue.
          </p>
          <button
            type="button"
            onClick={onJumpToPuzzles}
            className="btn-brass inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3 w-3" />
            Open Puzzles
          </button>
        </div>
      )}

      {/* Main two-column instrument grid */}
      <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* Left: Eval bar + Board + Player strips + Transport (sticky on laptop/desktop) */}
        <div className="flex min-h-0 w-full min-w-0 flex-col items-center justify-start gap-2.5 lg:sticky lg:top-5 lg:self-start">
          {/* Top player strip */}
          <div className="flex w-full max-w-[660px] items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--border-strong)]"
                style={{
                  backgroundColor:
                    prefs.boardOrientation === 'w' ? '#18181B' : '#F4F4F5',
                }}
              />
              <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {prefs.boardOrientation === 'w'
                  ? activeGame?.black ?? 'Black'
                  : activeGame?.white ?? 'White'}
              </span>
              {(prefs.boardOrientation === 'w'
                ? activeGame?.blackRating
                : activeGame?.whiteRating) && (
                <span className="font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
                  {prefs.boardOrientation === 'w'
                    ? activeGame?.blackRating
                    : activeGame?.whiteRating}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {activeGame?.analyzed && (
                <span className="font-mono-num rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  Acc{' '}
                  <OdometerNumber
                    value={
                      prefs.boardOrientation === 'w'
                        ? activeGame.blackAccuracy ?? 0
                        : activeGame.whiteAccuracy ?? 0
                    }
                    decimals={1}
                    suffix="%"
                    className="text-[var(--text-primary)]"
                  />
                </span>
              )}
              {hasClockData && (
                <span className="font-mono-num text-[11px] font-medium text-[var(--text-secondary)]">
                  {formatClock(
                    activeMove &&
                      activeMove.color === (prefs.boardOrientation === 'w' ? 'b' : 'w')
                      ? activeMove.clockRemaining
                      : undefined
                  )}
                </span>
              )}
            </div>
          </div>

          {/* Board + vertical Eval Bar */}
          <div className="flex w-full max-w-[660px] items-stretch gap-2.5">
            <EvalBar
              score={displayedEval}
              orientation={prefs.boardOrientation}
              className="hidden sm:flex"
            />
            <div className="w-full min-w-0 flex-1">
              <ChessBoard
                fen={boardFen}
                orientation={prefs.boardOrientation}
                lastMove={boardLastMove}
                arrows={arrows}
                highlightColor={highlightTone}
                onMove={handleBoardMove}
              />
            </div>
          </div>

          {/* Bottom player strip */}
          <div className="flex w-full max-w-[660px] items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--border-strong)]"
                style={{
                  backgroundColor:
                    prefs.boardOrientation === 'w' ? '#F4F4F5' : '#18181B',
                }}
              />
              <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {prefs.boardOrientation === 'w'
                  ? activeGame?.white ?? 'White'
                  : activeGame?.black ?? 'Black'}
              </span>
              {(prefs.boardOrientation === 'w'
                ? activeGame?.whiteRating
                : activeGame?.blackRating) && (
                <span className="font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
                  {prefs.boardOrientation === 'w'
                    ? activeGame?.whiteRating
                    : activeGame?.blackRating}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {activeGame?.analyzed && (
                <span className="font-mono-num rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  Acc{' '}
                  <OdometerNumber
                    value={
                      prefs.boardOrientation === 'w'
                        ? activeGame.whiteAccuracy ?? 0
                        : activeGame.blackAccuracy ?? 0
                    }
                    decimals={1}
                    suffix="%"
                    className="text-[var(--text-primary)]"
                  />
                </span>
              )}
              <span className="font-mono-num text-[11px] font-medium text-[var(--text-secondary)]">
                {formatEval(displayedEval)}
              </span>
            </div>
          </div>

          {/* Blunder-Retry interactive banner */}
          <AnimatePresence>
            {hideArrowsForRetry && activeMove && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                className="flex w-full max-w-[660px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] px-3.5 py-2 text-xs"
              >
                <span className="font-medium text-[var(--text-primary)]">
                  {retryStatus === 'wrong'
                    ? `Try again — ${activeMove.san} dropped ${activeMove.winDrop?.toFixed(1)}% Win.`
                    : `Find a better move than ${activeMove.san} (${activeMove.classification}).`}
                </span>
                <button
                  type="button"
                  onClick={() => setRetryRevealed(true)}
                  className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                >
                  Reveal Best Move
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Transport & quick toggles */}
          <div className="flex w-full max-w-[660px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="First move (↑)"
                aria-label="First move"
                onClick={() => {
                  setCustomFen(null);
                  setCurrentPly(0);
                }}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Previous move (←)"
                aria-label="Previous move"
                onClick={() => {
                  setCustomFen(null);
                  setCurrentPly((p) => Math.max(0, p - 1));
                }}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="font-mono-num min-w-[54px] text-center text-[11px] font-medium text-[var(--text-secondary)]">
                {currentPly}/{activeGame?.moves.length ?? 0}
              </span>
              <button
                type="button"
                title="Next move (→)"
                aria-label="Next move"
                onClick={() => {
                  setCustomFen(null);
                  setCurrentPly((p) => Math.min(activeGame?.moves.length ?? 0, p + 1));
                }}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Last move (↓)"
                aria-label="Last move"
                onClick={() => {
                  setCustomFen(null);
                  setCurrentPly(activeGame?.moves.length ?? 0);
                }}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <SquashToggle
                active={liveEngineOn}
                onClick={() => setLiveEngineOn((v) => !v)}
                label="Engine"
                icon={<Cpu className="h-3.5 w-3.5" />}
                title="Toggle live Stockfish (Space)"
              />
              <SquashToggle
                active={prefs.blunderRetryMode}
                onClick={() => onUpdatePrefs({ blunderRetryMode: !prefs.blunderRetryMode })}
                label="Retry"
                icon={<EyeOff className="h-3.5 w-3.5" />}
                title="Hide arrows on errors to retry moves"
              />
              <SquashToggle
                active={prefs.boardOrientation === 'b'}
                onClick={() =>
                  onUpdatePrefs({
                    boardOrientation: prefs.boardOrientation === 'w' ? 'b' : 'w',
                  })
                }
                label="Flip"
                icon={<FlipVertical2 className="h-3.5 w-3.5" />}
              />
              <SquashToggle
                active={prefs.soundEnabled}
                onClick={() => onUpdatePrefs({ soundEnabled: !prefs.soundEnabled })}
                label=""
                icon={
                  prefs.soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )
                }
                title="Toggle sound"
                className="px-2"
              />
            </div>
          </div>
        </div>

        {/* Right: Metadata, Morphing Debrief CTA, Eval Curve, Move Sheet / Archive */}
        <div className="flex min-h-0 w-full min-w-0 flex-col gap-3">
          <div className="w-full min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 shadow-card">
            <div className="flex w-full min-w-0 items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-mono-num truncate text-[11px] font-medium text-[var(--accent-emerald)]">
                  <TextDecode
                    text={`${activeGame?.eco ?? 'A00'} · ${activeGame?.openingName ?? 'Select a Game'}`}
                  />
                </p>
                <h2 className="mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                  {activeGame
                    ? `${activeGame.white} vs. ${activeGame.black}`
                    : 'No game loaded'}
                </h2>
                <p className="mt-0.5 font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
                  {metaLine}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {activeGame && (
                  <LiquidBookmark
                    active={Boolean(activeGame.bookmarked)}
                    onClick={() => onToggleBookmark(activeGame.id)}
                  />
                )}
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Export position"
                    onClick={() => setExportOpen((v) => !v)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                  <OriginMenu open={exportOpen} onClose={() => setExportOpen(false)}>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(currentFen);
                        setExportOpen(false);
                        onNotify('Copied FEN', currentFen.slice(0, 42) + '…', 'emerald');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <Link2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      Copy FEN
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!activeGame) return;
                        const res = await createShareLink({
                          title: `${activeGame.white} vs. ${activeGame.black}`,
                          pgnOrFen: activeGame.pgn,
                        });
                        navigator.clipboard?.writeText(res.url);
                        setExportOpen(false);
                        onNotify(
                          res.mode === 'short' ? 'Short share link copied' : 'Share URL copied',
                          res.mode === 'short'
                            ? 'Stored in shared edge cache.'
                            : 'Compressed via lz-string hash (offline-safe).',
                          'emerald'
                        );
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      Copy Share URL Hash
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportBoardSnapshotPng({
                          fen: boardFen,
                          title: activeGame
                            ? `${activeGame.white} vs. ${activeGame.black}`
                            : 'Lucena Lab',
                          subtitle: `${activeGame?.eco ?? ''} · ${activeGame?.openingName ?? ''}`,
                          evalLabel: formatEval(displayedEval),
                          orientation: prefs.boardOrientation,
                        });
                        setExportOpen(false);
                        onNotify('Snapshot exported', 'Saved monochrome PNG to downloads.', 'emerald');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      Export Monochrome PNG
                    </button>
                  </OriginMenu>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <MorphProgressButton
                busy={analyzing}
                progressPercent={analysisProgress?.percent ?? 0}
                label={activeGame?.analyzed ? 'Re-Run Debrief' : 'Run Engine Debrief'}
                busyLabel={
                  analysisProgress
                    ? `D${analysisProgress.depth}/${analysisProgress.targetDepth} · ${analysisProgress.percent}%`
                    : 'Starting…'
                }
                icon={<Play className="h-3.5 w-3.5" />}
                onStart={onAnalyzeActive}
                onCancel={onCancelAnalysis}
              />
              <button
                type="button"
                onClick={onImportPgnClick}
                className="btn-tactile inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                Import PGN
              </button>
            </div>

            <AnimatePresence>
              {liveEngineOn && liveLines.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-2.5 space-y-1 overflow-hidden border-t border-[var(--border-hairline)] pt-2"
                >
                  {liveLines.slice(0, 2).map((line) => (
                    <div key={line.multipv} className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono-num w-11 shrink-0 font-semibold text-[var(--accent-emerald)]">
                        {formatEval(line)}
                      </span>
                      <span className="font-mono-num truncate text-[var(--text-secondary)]">
                        {line.pvSan.join(' ')}
                      </span>
                      <span className="font-mono-num ml-auto shrink-0 text-[10px] text-[var(--text-muted)]">
                        d{line.depth}
                      </span>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {activeGame && activeGame.moves.length > 0 && (
            <EvalGraph
              moves={activeGame.moves}
              currentPly={currentPly}
              onSelectPly={(p) => {
                setCustomFen(null);
                setCurrentPly(p);
              }}
            />
          )}

          {/* Move Sheet / Archive card (bounded inner scroll container) */}
          <div className="card-sculpted relative flex h-[340px] flex-col overflow-hidden rounded-2xl lg:h-[calc(100svh-350px)] lg:min-h-[260px] lg:max-h-[480px]">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2">
              <div className="inline-flex rounded-lg bg-[var(--bg-canvas)] p-0.5">
                {(['moves', 'games'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSheetTab(tab)}
                    className={`relative rounded-md px-3 py-1 text-[11px] font-medium capitalize transition whitespace-nowrap shrink-0 ${
                      sheetTab === tab
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {sheetTab === tab && (
                      <motion.span
                        layoutId="debriefSheetTab"
                        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                        className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
                      />
                    )}
                    <span className="relative z-10">
                      {tab === 'moves' ? 'Move Sheet' : `Archive (${games.length})`}
                    </span>
                  </button>
                ))}
              </div>
              {sheetTab === 'games' && games.length > 0 && (
                <HoldConfirmButton label="Clear" onConfirm={onClearGames} />
              )}
            </div>

            {sheetTab === 'moves' ? (
              <div
                ref={moveListContainerRef}
                className="relative flex-1 overflow-y-auto overscroll-contain px-3 pb-12 pt-2"
              >
                {activeMove && !hideArrowsForRetry && (
                  <div className="mb-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-semibold"
                        style={{
                          color: activeMove.classification
                            ? CLASSIFICATION_META[activeMove.classification].colorVar
                            : 'var(--text-primary)',
                        }}
                      >
                        {activeMove.classification
                          ? `${CLASSIFICATION_META[activeMove.classification].symbol} ${CLASSIFICATION_META[activeMove.classification].label}`
                          : activeMove.san}
                      </span>
                      <span className="font-mono-num text-[var(--text-muted)]">
                        {activeMove.winDrop !== undefined
                          ? `-${activeMove.winDrop.toFixed(1)}% Win`
                          : ''}
                        {activeMove.timeSpent !== undefined
                          ? ` · ${formatTimeSpent(activeMove.timeSpent)}`
                          : ''}
                      </span>
                    </div>
                    {activeMove.bestMoveSan &&
                      activeMove.bestMoveSan !== activeMove.san && (
                        <p className="hang-quote mt-1 font-mono-num text-[11px] text-[var(--text-secondary)]">
                          “Engine preferred{' '}
                          <span className="font-semibold text-[var(--accent-emerald)]">
                            {activeMove.bestMoveSan}
                          </span>
                          {activeMove.bestLineSan && activeMove.bestLineSan.length > 1
                            ? ` (${activeMove.bestLineSan.slice(1, 4).join(' ')})`
                            : ''}
                          .”
                        </p>
                      )}
                  </div>
                )}

                <div className="space-y-0.5">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[32px_1fr_1fr] items-center gap-1 text-xs"
                    >
                      <span className="font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
                        {row.moveNumber}.
                      </span>
                      {[row.white, row.black].map((m, idx) => {
                        if (!m) return <span key={idx} />;
                        const isActive = currentPly === m.ply && !customFen;
                        const meta = m.classification
                          ? CLASSIFICATION_META[m.classification]
                          : null;
                        return (
                          <button
                            key={m.ply}
                            ref={isActive ? activeMoveRef : null}
                            type="button"
                            onClick={() => {
                              setCustomFen(null);
                              setCurrentPly(m.ply);
                            }}
                            className={`flex items-center justify-between gap-1 rounded-md px-2 py-1 text-left transition whitespace-nowrap ${
                              isActive
                                ? '-mx-0.5 bg-[var(--bg-active)] text-[var(--text-primary)] ring-1 ring-[var(--border-strong)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="font-mono-num font-medium">{m.san}</span>
                            <span className="flex items-center gap-1">
                              {meta &&
                                (m.classification === 'blunder' ||
                                  m.classification === 'mistake' ||
                                  m.classification === 'inaccuracy' ||
                                  m.classification === 'brilliant') && (
                                  <span
                                    className="font-mono-num rounded px-1 text-[10px] font-semibold"
                                    style={{
                                      color: meta.colorVar,
                                      backgroundColor: meta.bgVar,
                                    }}
                                  >
                                    {meta.symbol}
                                  </span>
                                )}
                              {m.clockRemaining !== undefined && (
                                <span className="font-mono-num hidden text-[10px] text-[var(--text-muted)] xl:inline">
                                  {formatClock(m.clockRemaining)}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {moveRows.length === 0 && (
                    <p className="py-8 text-center text-xs font-medium text-[var(--text-muted)]">
                      Import a PGN or select a game from the Archive.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 space-y-1.5 overflow-y-auto px-2.5 pb-10 pt-2">
                <AnimatePresence initial={false}>
                  {games.map((g) => (
                    <SwipeRow
                      key={g.id}
                      actions={
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectGame(g)}
                            className="rounded-lg bg-[var(--bg-elevated)] px-2.5 py-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            aria-label="Delete game"
                            onClick={() => onDeleteGame(g.id)}
                            className="rounded-lg bg-[var(--accent-crimson-soft)] p-2 text-[var(--accent-crimson)] hover:opacity-90 whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      }
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectGame(g);
                          setSheetTab('moves');
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                          activeGame?.id === g.id
                            ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {g.white} vs. {g.black}
                          </p>
                          <p className="font-mono-num truncate text-[10px] font-medium text-[var(--text-muted)]">
                            {g.eco} · {g.openingName}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <span className="font-mono-num text-[11px] font-semibold text-[var(--text-primary)]">
                            {g.result}
                          </span>
                          <span className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                            {g.date}{g.venue ? ` · ${g.venue}` : ''}
                          </span>
                        </div>
                      </button>
                    </SwipeRow>
                  ))}
                </AnimatePresence>
              </div>
            )}

            <div className="fade-bottom-surface pointer-events-none absolute inset-x-0 bottom-0 h-10" />
          </div>
        </div>
      </div>
    </div>
  );
};
