import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { motion } from 'framer-motion';
import { Activity, Cpu, Flame, RotateCcw, Sliders } from 'lucide-react';
import type { AppPreferences, EngineLine, GamePhase, StoredGame } from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import { OdometerNumber } from '../../components/ui/Primitives';
import { formatEval } from '../../lib/evalMath';
import { getSharedEngine } from '../../engine/stockfishWorker';
import { playMoveSound } from '../../lib/sound';

interface DiagnosticsWorkspaceProps {
  games: StoredGame[];
  prefs: AppPreferences;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const DiagnosticsWorkspace: React.FC<DiagnosticsWorkspaceProps> = ({
  games,
  prefs,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'diagnostics' | 'scratchpad'>('diagnostics');
  const [scratchFen, setScratchFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [fenInput, setFenInput] = useState(scratchFen);
  const [lines, setLines] = useState<EngineLine[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Run MultiPV 3 analysis automatically when Scratchpad tab is active
  useEffect(() => {
    abortRef.current?.abort();
    if (subTab !== 'scratchpad') return;
    const ac = new AbortController();
    abortRef.current = ac;
    getSharedEngine()
      .evaluatePosition({
        fen: scratchFen,
        depth: 15,
        multiPv: 3,
        signal: ac.signal,
        onUpdate: (next) => {
          if (!ac.signal.aborted) setLines(next);
        },
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [subTab, scratchFen]);

  // Aggregate phase accuracy & avg clock spent
  const phaseStats = useMemo(() => {
    const phases: GamePhase[] = ['opening', 'middlegame', 'endgame'];
    const accSums: Record<GamePhase, { sum: number; n: number; timeSum: number; timeN: number; blunders: number }> = {
      opening: { sum: 0, n: 0, timeSum: 0, timeN: 0, blunders: 0 },
      middlegame: { sum: 0, n: 0, timeSum: 0, timeN: 0, blunders: 0 },
      endgame: { sum: 0, n: 0, timeSum: 0, timeN: 0, blunders: 0 },
    };

    for (const g of games) {
      const userColor = g.userColor ?? 'w';
      const pMap = userColor === 'w' ? g.whitePhases : g.blackPhases;
      if (!pMap) continue;
      for (const ph of phases) {
        const m = pMap[ph];
        if (!m || m.moveCount === 0) continue;
        accSums[ph].sum += m.accuracy * m.moveCount;
        accSums[ph].n += m.moveCount;
        if (m.avgTimeSeconds > 0) {
          accSums[ph].timeSum += m.avgTimeSeconds * m.moveCount;
          accSums[ph].timeN += m.moveCount;
        }
        accSums[ph].blunders += m.blunders;
      }
    }

    return phases.map((ph) => ({
      phase: ph,
      accuracy: accSums[ph].n > 0 ? accSums[ph].sum / accSums[ph].n : 0,
      avgTime: accSums[ph].timeN > 0 ? accSums[ph].timeSum / accSums[ph].timeN : 0,
      blunders: accSums[ph].blunders,
      moves: accSums[ph].n,
    }));
  }, [games]);

  // Session & Tilt Fatigue tracker (group games within 30 minutes)
  const sessions = useMemo(() => {
    const sorted = [...games].sort((a, b) => a.timestamp - b.timestamp);
    const groups: StoredGame[][] = [];
    for (const g of sorted) {
      const lastGroup = groups[groups.length - 1];
      if (!lastGroup) {
        groups.push([g]);
      } else {
        const prev = lastGroup[lastGroup.length - 1];
        if (Math.abs(g.timestamp - prev.timestamp) <= 30 * 60 * 1000) {
          lastGroup.push(g);
        } else {
          groups.push([g]);
        }
      }
    }

    let afterLossGames = 0;
    let afterLossWins = 0;
    let lateSessionBlunders = 0;
    let lateSessionGames = 0;

    for (const grp of groups) {
      let prevLost = false;
      grp.forEach((g, idx) => {
        const uc = g.userColor ?? 'w';
        const won = (g.result === '1-0' && uc === 'w') || (g.result === '0-1' && uc === 'b');
        const lost = (g.result === '0-1' && uc === 'w') || (g.result === '1-0' && uc === 'b');
        if (prevLost) {
          afterLossGames++;
          if (won) afterLossWins++;
        }
        if (idx >= 2) {
          lateSessionGames++;
          lateSessionBlunders += g.moves.filter(
            (m) => m.color === uc && m.classification === 'blunder'
          ).length;
        }
        prevLost = lost;
      });
    }

    return {
      groupCount: groups.length,
      afterLossWinRate: afterLossGames > 0 ? (afterLossWins / afterLossGames) * 100 : null,
      lateAvgBlunders: lateSessionGames > 0 ? lateSessionBlunders / lateSessionGames : 0,
      longestSession: groups.reduce((m, g) => Math.max(m, g.length), 0),
    };
  }, [games]);

  const loadFenInput = () => {
    try {
      const c = new Chess(fenInput.trim());
      setScratchFen(c.fen());
      onNotify('Position loaded', 'Running Multi-PV 3 analysis.', 'emerald');
    } catch {
      onNotify('Invalid FEN string', 'Check piece placement and side to move.', 'crimson');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="inline-flex w-fit rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
        {(
          [
            { id: 'diagnostics', label: 'Diagnostics & Tilt', icon: Activity },
            { id: 'scratchpad', label: 'Multi-PV Scratchpad', icon: Sliders },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="diagSubTab"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
                />
              )}
              <Icon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'diagnostics' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Phase Accuracy vs Avg Clock Spent */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Phase Accuracy &amp; Clock Habits
            </h3>
            <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
              Compare precision against average seconds spent per move across all analyzed games.
            </p>

            <div className="mt-5 space-y-4">
              {phaseStats.map((st) => (
                <div key={st.phase} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold capitalize text-[var(--text-primary)]">
                      {st.phase}
                    </span>
                    <span className="font-mono-num text-[var(--text-secondary)]">
                      <OdometerNumber
                        value={st.accuracy}
                        decimals={1}
                        suffix="%"
                        className="font-semibold text-[var(--text-primary)]"
                      />{' '}
                      · {st.avgTime.toFixed(1)}s/move · {st.blunders} blunder{st.blunders === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, st.accuracy)}%` }}
                      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor:
                          st.accuracy >= 85
                            ? 'var(--accent-emerald)'
                            : st.accuracy >= 70
                              ? 'var(--accent-amber)'
                              : 'var(--accent-crimson)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tilt & Session Fatigue Card */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Tilt &amp; Session Fatigue
              </h3>
              <Flame className="h-4 w-4 text-[var(--accent-amber)]" />
            </div>
            <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
              Games played within 30 minutes of each other are grouped into a single session.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Sessions detected
                </p>
                <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
                  <OdometerNumber value={sessions.groupCount} />
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Longest streak
                </p>
                <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
                  <OdometerNumber value={sessions.longestSession} suffix="g" />
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Win rate after loss
                </p>
                <p className="mt-1 text-2xl font-semibold text-[var(--accent-amber)]">
                  {sessions.afterLossWinRate !== null ? (
                    <OdometerNumber value={sessions.afterLossWinRate} decimals={0} suffix="%" />
                  ) : (
                    <span className="font-mono-num">--</span>
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Blunders (game 3+)
                </p>
                <p className="mt-1 text-2xl font-semibold text-[var(--accent-crimson)]">
                  <OdometerNumber value={sessions.lateAvgBlunders} decimals={1} />
                </p>
              </div>
            </div>

            <p className="hang-quote mt-4 text-xs font-medium text-[var(--text-secondary)]">
              “Cap sessions to two intense games whenever your blunder rate spikes after a loss.”
            </p>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,560px)_1fr]">
          <ChessBoard
            fen={scratchFen}
            onMove={(mv) => {
              const chess = new Chess(scratchFen);
              try {
                const moved = chess.move(mv);
                if (moved) {
                  setScratchFen(chess.fen());
                  setFenInput(chess.fen());
                  playMoveSound(moved.captured ? 'capture' : 'move', prefs.soundEnabled);
                }
              } catch {
                // ignore
              }
            }}
          />

          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                <Cpu className="h-4 w-4 text-[var(--accent-emerald)]" />
                Live Multi-PV 3
              </span>
              <button
                type="button"
                onClick={() => {
                  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
                  setScratchFen(start);
                  setFenInput(start);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Start Pos
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={fenInput}
                onChange={(e) => setFenInput(e.target.value)}
                className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[11px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={loadFenInput}
                className="rounded-lg bg-[var(--text-primary)] px-3 py-2 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90 whitespace-nowrap shrink-0"
              >
                Load FEN
              </button>
            </div>

            <div className="space-y-2">
              {lines.map((line) => (
                <div
                  key={line.multipv}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-num font-semibold text-[var(--accent-emerald)]">
                      #{line.multipv} · {formatEval(line)}
                    </span>
                    <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      Depth {line.depth}
                    </span>
                  </div>
                  <p className="font-mono-num mt-1 text-xs text-[var(--text-secondary)]">
                    {line.pvSan.join(' ')}
                  </p>
                </div>
              ))}
              {lines.length === 0 && (
                <p className="py-6 text-center text-xs font-medium text-[var(--text-muted)]">
                  Stockfish WASM initializing…
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
