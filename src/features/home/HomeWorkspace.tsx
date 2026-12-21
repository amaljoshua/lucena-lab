import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Compass,
  Flame,
  Layers,
  Play,
  Sparkles,
  Swords,
  Upload,
} from 'lucide-react';
import type { BlunderPuzzle, StoredGame, WoodpeckerState, WorkspaceMode } from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import { MagneticButton, OdometerNumber } from '../../components/ui/Primitives';
import { fetchChessComGames, fetchLichessGames } from '../../lib/publicApis';
import { createGameFromFen, parsePgnToGame } from '../../lib/pgnParser';

interface HomeWorkspaceProps {
  games: StoredGame[];
  puzzles: BlunderPuzzle[];
  woodpecker: WoodpeckerState;
  onNavigate: (mode: WorkspaceMode) => void;
  onImported: (games: StoredGame[]) => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

type ImportKind = 'chesscom' | 'lichess' | 'pgn' | 'fen';
type TimePreset = '3+2' | '10+0' | '15+10' | 'Untimed';

export const HomeWorkspace: React.FC<HomeWorkspaceProps> = ({
  games,
  puzzles,
  woodpecker,
  onNavigate,
  onImported,
  onNotify,
}) => {
  const [sourceKind, setSourceKind] = useState<ImportKind>('lichess');
  const [inputVal, setInputVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [timePreset, setTimePreset] = useState<TimePreset>('10+0');

  const dailyPuzzle = useMemo(() => puzzles[0] ?? null, [puzzles]);
  const dueCount = useMemo(
    () => puzzles.filter((p) => !p.mastered && p.dueDate <= Date.now() + 1000 * 60 * 5).length,
    [puzzles]
  );

  // Quick phase averages for Insights preview card
  const phasePreview = useMemo(() => {
    const phases = ['opening', 'middlegame', 'endgame'] as const;
    return phases.map((ph) => {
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
      return { phase: ph, acc: count > 0 ? Math.round(sum / count) : 0 };
    });
  }, [games]);

  const wpProgress =
    puzzles.length > 0
      ? Math.min(100, Math.round((woodpecker.solvedInCycle / puzzles.length) * 100))
      : 0;

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputVal.trim();
    if (!raw) {
      onNavigate('debrief');
      return;
    }

    setBusy(true);
    try {
      if (sourceKind === 'lichess') {
        const list = await fetchLichessGames(raw, 40);
        if (list.length === 0) throw new Error(`No games found for "${raw}".`);
        onImported(list);
        onNotify('Imported Lichess archive', `${list.length} games loaded into Debrief.`, 'emerald');
      } else if (sourceKind === 'chesscom') {
        const list = await fetchChessComGames(raw, 40);
        if (list.length === 0) throw new Error(`No games found for "${raw}".`);
        onImported(list);
        onNotify('Imported Chess.com archive', `${list.length} games loaded into Debrief.`, 'emerald');
      } else if (sourceKind === 'fen') {
        const g = createGameFromFen(raw, 'Imported FEN Position');
        onImported([g]);
        onNotify('Loaded FEN', 'Ready in Debrief.', 'emerald');
      } else {
        const g = parsePgnToGame(raw, { source: 'manual' });
        onImported([g]);
        onNotify('Loaded PGN', g.openingName, 'emerald');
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

  const placeholderMap: Record<ImportKind, string> = {
    lichess: 'Enter Lichess username (e.g. DrNykterstein)…',
    chesscom: 'Enter Chess.com username…',
    pgn: 'Paste full PGN moves…',
    fen: 'Paste FEN position string…',
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* Top Hero Row: Wide Importer Card + Play / Practice Launcher */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Hero Importer Card */}
        <section className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono-num text-[11px] font-medium uppercase tracking-wider text-[var(--accent-emerald)]">
                Zero-Cost · Local WASM Engine
              </p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
                Analyze every game without caps.
              </h1>
            </div>
            <span className="font-mono-num rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              {games.length} in archive
            </span>
          </div>

          {/* Segmented Platform Pills */}
          <div className="mt-5 inline-flex max-w-full flex-wrap rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1">
            {(
              [
                { id: 'chesscom', label: 'Chess.com' },
                { id: 'lichess', label: 'Lichess' },
                { id: 'pgn', label: 'PGN' },
                { id: 'fen', label: 'FEN' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSourceKind(opt.id);
                  setInputVal('');
                }}
                className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  sourceKind === opt.id
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {sourceKind === opt.id && (
                  <motion.span
                    layoutId="homeImportPlatform"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleImportSubmit} className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={placeholderMap[sourceKind]}
              className="font-mono-num min-w-0 flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
            />
            <MagneticButton
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--text-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--bg-canvas)] transition hover:opacity-90 disabled:opacity-50"
            >
              {sourceKind === 'pgn' || sourceKind === 'fen' ? (
                <Upload className="h-3.5 w-3.5" />
              ) : (
                <Layers className="h-3.5 w-3.5" />
              )}
              {busy
                ? 'Loading…'
                : inputVal.trim()
                  ? sourceKind === 'pgn' || sourceKind === 'fen'
                    ? 'Start Debrief'
                    : 'Fetch My Games'
                  : 'Open Featured Game'}
            </MagneticButton>
          </form>

          <p className="mt-3 text-[11px] font-medium text-[var(--text-muted)]">
            Direct browser fetches to Chess.com &amp; Lichess PubAPIs — nothing hits a proxy server.
          </p>
        </section>

        {/* Play / Practice Side Action Card */}
        <section className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Swords className="h-4 w-4 text-[var(--accent-emerald)]" />
                Live Studio
              </span>
              <span className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                No PGN needed
              </span>
            </div>
            <p className="mt-2 text-xs font-medium leading-relaxed text-[var(--text-secondary)]">
              Jump straight onto move 1 with Stockfish Multi-PV lines or spar a quick time control.
            </p>

            <div className="mt-4 grid grid-cols-4 gap-1.5">
              {(['3+2', '10+0', '15+10', 'Untimed'] as const).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => setTimePreset(tc)}
                  className={`font-mono-num rounded-lg border py-1.5 text-[11px] font-medium transition whitespace-nowrap ${
                    timePreset === tc
                      ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tc}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <MagneticButton
              type="button"
              onClick={() => onNavigate('analysis')}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] py-2.5 text-xs font-semibold text-[var(--accent-emerald)] transition hover:opacity-90"
            >
              <Compass className="h-3.5 w-3.5" />
              Open Analysis Board
            </MagneticButton>
            <button
              type="button"
              onClick={() => onNavigate('endgames')}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              <Play className="h-3 w-3" />
              Spar Endgames ({timePreset})
            </button>
          </div>
        </section>
      </div>

      {/* Bottom 3-Column Bento Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Daily Puzzle */}
        <article className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-card">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                Daily Puzzle
              </span>
              <span className="font-mono-num rounded-md bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald)]">
                {dailyPuzzle?.mateIn ? `M${dailyPuzzle.mateIn}` : `${dueCount} due`}
              </span>
            </div>

            {dailyPuzzle && (
              <div className="mx-auto max-w-[200px]">
                <ChessBoard
                  fen={dailyPuzzle.fen}
                  orientation={dailyPuzzle.playerColor}
                  interactive={false}
                  showCoords={false}
                />
              </div>
            )}

            <p className="mt-3 text-xs font-semibold text-[var(--text-primary)]">
              {dailyPuzzle?.gameLabel ?? 'Master Turning Point'}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
              {dailyPuzzle?.precedingMoveLabel
                ? `After ${dailyPuzzle.precedingMoveLabel}`
                : 'Ready to solve'}
              {dailyPuzzle?.venue ? ` · ${dailyPuzzle.venue}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('puzzles')}
            className="mt-4 inline-flex w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)] whitespace-nowrap"
          >
            <span>Solve today&apos;s position</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          </button>
        </article>

        {/* Card 2: Woodpecker Method Trainer */}
        <article className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-card">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Flame className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                Woodpecker Method
              </span>
              <span className="font-mono-num rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                Cycle {woodpecker.currentCycle}
              </span>
            </div>

            <p className="mt-3 text-3xl font-semibold text-[var(--text-primary)]">
              <OdometerNumber value={wpProgress} suffix="%" />
            </p>
            <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
              Repeat tactics until instant. Shrink target time on every pass through your fixed set.
            </p>

            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${wpProgress}%` }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full bg-[var(--accent-emerald)]"
              />
            </div>

            <div className="mt-3 flex items-center justify-between font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
              <span>
                {woodpecker.solvedInCycle}/{puzzles.length} solved
              </span>
              <span>Target: {Math.max(1, Math.round(28 / Math.pow(2, woodpecker.currentCycle - 1)))}d</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('puzzles')}
            className="mt-4 inline-flex w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)] whitespace-nowrap"
          >
            <span>Open Woodpecker Set</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          </button>
        </article>

        {/* Card 3: Insights Sparkline */}
        <article className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-card">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Activity className="h-3.5 w-3.5 text-[var(--text-primary)]" />
                Insights
              </span>
              <span className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                All accounts
              </span>
            </div>

            <p className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
              Track your phase accuracy, clock habits, and tilt fatigue across every imported account.
            </p>

            <div className="mt-4 space-y-2.5">
              {phasePreview.map((row) => (
                <div key={row.phase} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium capitalize text-[var(--text-secondary)]">
                      {row.phase}
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {row.acc > 0 ? `${row.acc}%` : '--'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${row.acc}%`,
                        backgroundColor:
                          row.acc >= 85
                            ? 'var(--accent-emerald)'
                            : row.acc >= 70
                              ? 'var(--accent-amber)'
                              : 'var(--border-strong)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('insights')}
            className="mt-4 inline-flex w-full items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] whitespace-nowrap"
          >
            <span>Open Insights &amp; Scouting</span>
            <ArrowRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          </button>
        </article>
      </div>
    </div>
  );
};
