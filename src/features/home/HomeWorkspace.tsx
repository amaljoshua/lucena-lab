import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Compass,
  Flame,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { BlunderPuzzle, StoredGame, WoodpeckerState, WorkspaceMode } from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import { MagneticButton } from '../../components/ui/Primitives';
import { fetchChessComGames, fetchLichessGames } from '../../lib/publicApis';
import { createGameFromFen, parsePgnToGame } from '../../lib/pgnParser';

interface HomeWorkspaceProps {
  games: StoredGame[];
  puzzles: BlunderPuzzle[];
  woodpecker: WoodpeckerState;
  onNavigate: (mode: WorkspaceMode) => void;
  onImported: (games: StoredGame[]) => void;
  onOpenFeaturedGame: () => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

type ImportKind = 'chesscom' | 'lichess' | 'pgn' | 'fen';
type TimePreset = '3+2' | '10+0' | '15+10' | 'Untimed';

const PlatformEmblem: React.FC<{ kind: ImportKind; active: boolean }> = ({ kind, active }) => {
  const color = active ? 'var(--accent-brass)' : 'var(--text-secondary)';
  if (kind === 'chesscom') {
    return (
      <svg viewBox="0 0 28 28" className="h-6 w-6" fill="none" aria-hidden="true">
        <path
          d="M14 4.5a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4Zm-4.2 8.2h8.4c-.6 2.8-1.4 5.4-1.4 7.8l2.7 2.8H8.5l2.7-2.8c0-2.4-.8-5-1.4-7.8Z"
          fill={color}
          opacity={active ? 1 : 0.9}
        />
      </svg>
    );
  }
  if (kind === 'lichess') {
    return (
      <svg viewBox="0 0 28 28" className="h-6 w-6" fill="none" aria-hidden="true">
        <path
          d="M14.8 4.8c4.4.4 7.8 3.6 8.2 8.1.4 4.2-1.8 8.3-5.9 9.8-3.8 1.4-8.4.4-10.9-2.8l3.1-2.2c1.4 1.8 4.1 2.5 6.4 1.7 2.5-.9 3.9-3.4 3.6-6-.2-2.4-2.1-4.3-4.6-4.7-1.4 1.9-2.3 3.7-2.1 5.6l-3.4.5c-.4-3.1.9-6.6 4.1-10h1.5Z"
          fill={color}
          opacity={active ? 1 : 0.9}
        />
      </svg>
    );
  }
  if (kind === 'pgn') {
    return (
      <svg viewBox="0 0 28 28" className="h-6 w-6" fill="none" aria-hidden="true">
        <rect x="6" y="4.5" width="16" height="19" rx="3" fill={color} fillOpacity={active ? 0.22 : 0.14} stroke={color} strokeWidth="1.8" />
        <path d="M10 10h8M10 14h8M10 18h5" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className="h-6 w-6" fill="none" aria-hidden="true">
      <rect x="5" y="5" width="8" height="8" rx="1.5" fill={color} opacity={active ? 1 : 0.85} />
      <rect x="15" y="5" width="8" height="8" rx="1.5" fill={color} opacity="0.28" />
      <rect x="5" y="15" width="8" height="8" rx="1.5" fill={color} opacity="0.28" />
      <rect x="15" y="15" width="8" height="8" rx="1.5" fill={color} opacity={active ? 1 : 0.85} />
    </svg>
  );
};

/** Stylized inline SVG centerpiece for the Live Studio card (warm brass & charcoal). */
const LiveStudioIllustration: React.FC = () => (
  <div className="relative flex h-[132px] w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)]">
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        background:
          'radial-gradient(circle at 50% 42%, rgba(229,181,77,0.20) 0%, rgba(229,181,77,0.03) 52%, transparent 78%)',
      }}
    />
    <svg viewBox="0 0 240 120" className="relative z-10 h-full w-full" aria-hidden="true">
      {/* Subtle angled isometric mini chessboard */}
      <g transform="translate(120, 74) rotate(-6) skewX(-24) scale(1, 0.56)">
        <rect x="-56" y="-56" width="112" height="112" rx="8" fill="#181815" stroke="rgba(229,181,77,0.35)" strokeWidth="2.5" />
        {[0, 1, 2, 3].map((r) =>
          [0, 1, 2, 3].map((c) => {
            const light = (r + c) % 2 === 0;
            const highlight = r === 1 && c === 2;
            return (
              <rect
                key={`${r}-${c}`}
                x={-48 + c * 24}
                y={-48 + r * 24}
                width="24"
                height="24"
                fill={highlight ? 'rgba(229,181,77,0.55)' : light ? '#D8DFE6' : '#5E7286'}
                opacity={highlight ? 1 : light ? 0.88 : 0.78}
              />
            );
          })
        )}
      </g>

      {/* Stylized warm brass King silhouette floating above */}
      <g transform="translate(119, 44)">
        <ellipse cx="0" cy="24" rx="18" ry="6" fill="#000" opacity="0.45" />
        <path
          d="M0-28v9M-4.5-23.5h9"
          stroke="#E5B54D"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M-11 20h22l1.8-13c2.4-4 1-10.2-3.5-11.2-3.2-.7-6.3 1.2-7.8 4h-3c-1.5-2.8-4.6-4.7-7.8-4-4.5 1-5.9 7.2-3.5 11.2L-11 20Z"
          fill="#E5B54D"
          stroke="#14120B"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <rect x="-13" y="19" width="26" height="4.5" rx="2.2" fill="#F0C461" stroke="#14120B" strokeWidth="1.5" />
      </g>

      {/* Minimalist brass tempo ring indicator */}
      <g transform="translate(178, 34)">
        <circle r="14" fill="#1D1D1A" stroke="rgba(229,181,77,0.45)" strokeWidth="1.6" />
        <path d="M0-14a14 14 0 0 1 12.1 7" stroke="#E5B54D" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M0-7v7l5 3" stroke="#F5F2EB" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  </div>
);

export const HomeWorkspace: React.FC<HomeWorkspaceProps> = ({
  games,
  puzzles,
  woodpecker,
  onNavigate,
  onImported,
  onOpenFeaturedGame,
  onNotify,
}) => {
  const [sourceKind, setSourceKind] = useState<ImportKind>('chesscom');
  const [inputVal, setInputVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [timePreset, setTimePreset] = useState<TimePreset>('10+0');

  const dailyPuzzle = useMemo(() => puzzles[0] ?? null, [puzzles]);

  // Real computed phase accuracy — falls back to realistic historic master preview if none analyzed yet
  const { phaseBars, hasUserPhaseStats } = useMemo(() => {
    const phases = ['opening', 'middlegame', 'endgame'] as const;
    let anyData = false;
    const computed = phases.map((ph) => {
      let sum = 0;
      let count = 0;
      for (const g of games) {
        const map = g.userColor === 'b' ? g.blackPhases : g.whitePhases;
        const m = map?.[ph];
        if (m && m.moveCount > 0) {
          sum += m.accuracy * m.moveCount;
          count += m.moveCount;
        }
      }
      if (count > 0) anyData = true;
      return { phase: ph, acc: count > 0 ? Math.round(sum / count) : 0 };
    });

    if (anyData) {
      return { phaseBars: computed, hasUserPhaseStats: true };
    }
    return {
      phaseBars: [
        { phase: 'opening' as const, acc: 86 },
        { phase: 'middlegame' as const, acc: 72 },
        { phase: 'endgame' as const, acc: 79 },
      ],
      hasUserPhaseStats: false,
    };
  }, [games]);

  const targetDays = Math.max(1, Math.round(28 / Math.pow(2, woodpecker.currentCycle - 1)));
  const setTileCount = Math.max(3, Math.min(8, puzzles.length));

  const labelMap: Record<ImportKind, string> = {
    chesscom: 'Enter your Chess.com username',
    lichess: 'Enter your Lichess username',
    pgn: 'Paste your PGN moves',
    fen: 'Paste a FEN position',
  };

  const placeholderMap: Record<ImportKind, string> = {
    chesscom: 'e.g. MagnusCarlsen',
    lichess: 'e.g. DrNykterstein',
    pgn: '1. e4 e5 2. Nf3 Nc6…',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  };

  const ctaLabelMap: Record<ImportKind, string> = {
    chesscom: 'Fetch games',
    lichess: 'Fetch games',
    pgn: 'Analyze PGN',
    fen: 'Open position',
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputVal.trim();
    if (!raw) {
      onOpenFeaturedGame();
      return;
    }

    setBusy(true);
    try {
      if (sourceKind === 'lichess') {
        const list = await fetchLichessGames(raw, 40);
        if (list.length === 0) throw new Error(`No games found for "${raw}".`);
        onImported(list);
        onNotify('Imported Lichess archive', `${list.length} games ready in Debrief.`, 'emerald');
      } else if (sourceKind === 'chesscom') {
        const list = await fetchChessComGames(raw, 40);
        if (list.length === 0) throw new Error(`No games found for "${raw}".`);
        onImported(list);
        onNotify('Imported Chess.com archive', `${list.length} games ready in Debrief.`, 'emerald');
      } else if (sourceKind === 'fen') {
        const g = createGameFromFen(raw, 'Imported FEN Position');
        onImported([g]);
        onNotify('Position loaded', 'Ready in Debrief.', 'emerald');
      } else {
        const g = parsePgnToGame(raw, { source: 'manual' });
        onImported([g]);
        onNotify('PGN loaded', g.openingName, 'emerald');
      }
      setInputVal('');
    } catch (err) {
      onNotify(
        'Import failed',
        err instanceof Error ? err.message : 'Check input and retry.',
        'crimson'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* Top Hero Row: 2/3 Import Card + 1/3 Live Studio Card */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(290px,1fr)]">
        {/* Hero Importer Card */}
        <section className="card-sculpted flex flex-col justify-between rounded-2xl p-5 sm:p-7">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl lg:text-[34px] lg:leading-[1.12]">
              Review every game{' '}
              <span className="text-[var(--accent-brass)]">without limits.</span>
            </h1>

            {/* 4 Large Elevated Platform Tiles */}
            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              {(
                [
                  { id: 'chesscom', label: 'Chess.com' },
                  { id: 'lichess', label: 'Lichess' },
                  { id: 'pgn', label: 'PGN' },
                  { id: 'fen', label: 'FEN' },
                ] as const
              ).map((tile) => {
                const active = sourceKind === tile.id;
                return (
                  <motion.button
                    key={tile.id}
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      setSourceKind(tile.id);
                      setInputVal('');
                    }}
                    className={`relative flex flex-col items-center justify-center gap-2 rounded-2xl border px-3 py-4 text-center transition whitespace-nowrap ${
                      active
                        ? 'tile-active-brass text-[var(--text-primary)]'
                        : 'btn-tactile text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <PlatformEmblem kind={tile.id} active={active} />
                    <span className="text-xs font-bold tracking-tight">{tile.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Input + Brass Tactile CTA */}
          <form onSubmit={handleImportSubmit} className="mt-6 space-y-2.5">
            <label
              htmlFor="home-import-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {labelMap[sourceKind]}
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="home-import-input"
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder={placeholderMap[sourceKind]}
                className="font-mono-num h-12 min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-4 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] shadow-inner transition focus:border-[var(--accent-brass-border)]"
              />
              <MagneticButton
                type="submit"
                disabled={busy}
                className="btn-brass inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold disabled:opacity-60"
              >
                {busy ? 'Loading…' : ctaLabelMap[sourceKind]}
                <ArrowRight className="h-4 w-4" />
              </MagneticButton>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenFeaturedGame}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--accent-brass)] whitespace-nowrap"
              >
                Or open a featured master game
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </section>

        {/* Live Studio Card (1/3 width) */}
        <section className="card-sculpted flex flex-col justify-between gap-4 rounded-2xl p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Compass className="h-4 w-4 text-[var(--accent-brass)]" />
                Live Studio
              </h2>
              <span className="font-mono-num rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                Ready
              </span>
            </div>

            <LiveStudioIllustration />

            {/* Tactile raised time-control toggles */}
            <div className="grid grid-cols-4 gap-1.5">
              {(['3+2', '10+0', '15+10', 'Untimed'] as const).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setTimePreset(tc)}
                  className={`font-mono-num rounded-xl border py-2 text-[11px] font-semibold transition whitespace-nowrap ${
                    timePreset === tc
                      ? 'tile-active-brass text-[var(--accent-brass)]'
                      : 'btn-tactile text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tc}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <MagneticButton
              type="button"
              onClick={() => onNavigate('analysis')}
              className="btn-brass inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
            >
              <Compass className="h-4 w-4" />
              Start Analysis
            </MagneticButton>
            <button
              type="button"
              onClick={() => onNavigate('endgames')}
              className="btn-tactile inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <Swords className="h-3.5 w-3.5" />
              Spar Endgames
            </button>
          </div>
        </section>
      </div>

      {/* Bottom 3-Column Bento Row — Tightly Framed, Zero Dead Voids */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Daily Puzzle */}
        <article className="card-sculpted flex flex-col justify-between gap-4 rounded-2xl p-4 sm:p-5">
          <div className="flex items-start gap-3.5">
            {dailyPuzzle && (
              <div className="w-[128px] shrink-0 sm:w-[138px]">
                <ChessBoard
                  fen={dailyPuzzle.fen}
                  orientation={dailyPuzzle.playerColor}
                  interactive={false}
                  showCoords={false}
                  compactFrame
                  floatingBadge={
                    dailyPuzzle.mateIn
                      ? { square: 'd8', label: `M${dailyPuzzle.mateIn}`, tone: 'brass' }
                      : { square: 'b5', label: '!!', tone: 'emerald' }
                  }
                />
              </div>
            )}

            <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                  Daily Puzzle
                </span>
                <p className="mt-2 line-clamp-2 text-[13px] font-bold leading-snug text-[var(--text-primary)]">
                  {dailyPuzzle?.gameLabel ?? 'Richard Réti vs. Savielly Tartakower'}
                </p>
                <p className="font-mono-num mt-1 text-[11px] font-medium text-[var(--text-secondary)]">
                  {dailyPuzzle?.precedingMoveLabel
                    ? `After ${dailyPuzzle.precedingMoveLabel}`
                    : 'After 8... Nxe4'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                  {dailyPuzzle?.playerColor === 'b' ? 'Black to move' : 'White to move'}
                </span>
                <span className="font-mono-num rounded-md bg-[var(--accent-brass-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-brass)]">
                  {dailyPuzzle?.mateIn ? `M${dailyPuzzle.mateIn}` : 'Tactic'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('puzzles')}
            className="btn-tactile inline-flex h-10 w-full items-center justify-between rounded-xl px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-brass-border)] whitespace-nowrap"
          >
            <span>Solve puzzle</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
          </button>
        </article>

        {/* Card 2: Woodpecker Method — Compact Cycle Grid + Segmented Tile Progress */}
        <article className="card-sculpted flex flex-col justify-between gap-4 rounded-2xl p-4 sm:p-5">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <Flame className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                Woodpecker Method
              </span>
              <span className="font-mono-num rounded-md bg-[var(--accent-brass-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-brass)]">
                {woodpecker.solvedInCycle}/{puzzles.length}
              </span>
            </div>

            {/* 3-Column Mini-Grid */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 py-2.5 text-center">
                <p className="text-[10px] font-medium text-[var(--text-muted)]">Cycle</p>
                <p className="font-mono-num mt-0.5 text-base font-bold text-[var(--text-primary)]">
                  #{woodpecker.currentCycle}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 py-2.5 text-center">
                <p className="text-[10px] font-medium text-[var(--text-muted)]">Set size</p>
                <p className="font-mono-num mt-0.5 text-base font-bold text-[var(--text-primary)]">
                  {puzzles.length}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 py-2.5 text-center">
                <p className="text-[10px] font-medium text-[var(--text-muted)]">Target</p>
                <p className="font-mono-num mt-0.5 text-base font-bold text-[var(--accent-brass)]">
                  {targetDays}d
                </p>
              </div>
            </div>

            {/* Segmented Tile Progress Strip */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                {Array.from({ length: setTileCount }).map((_, idx) => {
                  const solved = idx < woodpecker.solvedInCycle;
                  return (
                    <div
                      key={idx}
                      className={`h-3 flex-1 rounded-md border transition ${
                        solved
                          ? 'border-[var(--accent-brass)] bg-[var(--accent-brass)] shadow-[0_0_10px_rgba(229,181,77,0.4)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)]'
                      }`}
                    />
                  );
                })}
              </div>
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                Repeat fixed tactics until every pattern is instant.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('puzzles')}
            className="btn-tactile inline-flex h-10 w-full items-center justify-between rounded-xl px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-brass-border)] whitespace-nowrap"
          >
            <span>Start cycle</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
          </button>
        </article>

        {/* Card 3: Insights — Visual Phase Accuracy Bars (Populated Preview State) */}
        <article className="card-sculpted flex flex-col justify-between gap-4 rounded-2xl p-4 sm:p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <Activity className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                Insights
              </span>
              <span className="font-mono-num rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                {hasUserPhaseStats ? 'Live stats' : 'Preview'}
              </span>
            </div>

            <div className="space-y-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] p-3">
              {phaseBars.map((row) => (
                <div key={row.phase} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold capitalize text-[var(--text-secondary)]">
                      {row.phase}
                    </span>
                    <span className="font-mono-num font-bold text-[var(--text-primary)]">
                      {row.acc > 0 ? `${row.acc}%` : '--'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${row.acc}%` }}
                      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: hasUserPhaseStats
                          ? row.acc >= 85
                            ? 'var(--accent-emerald)'
                            : row.acc >= 70
                              ? 'var(--accent-brass)'
                              : 'var(--accent-crimson)'
                          : 'rgba(229, 181, 77, 0.55)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <p className="text-[11px] font-medium text-[var(--text-secondary)]">
              {hasUserPhaseStats
                ? 'Aggregated across your analyzed archive.'
                : 'Import games to unlock your personal stats.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('insights')}
            className="btn-tactile inline-flex h-10 w-full items-center justify-between rounded-xl px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-brass-border)] whitespace-nowrap"
          >
            <span>View insights</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
          </button>
        </article>
      </div>
    </div>
  );
};
