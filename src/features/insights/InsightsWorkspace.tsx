import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Flame, Search, UserCheck } from 'lucide-react';
import type { GamePhase, StoredGame } from '../../types/chess';
import { AvatarFanOut, OdometerNumber, TextDecode } from '../../components/ui/Primitives';
import { fetchChessComGames, fetchLichessGames } from '../../lib/publicApis';

interface InsightsWorkspaceProps {
  games: StoredGame[];
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const InsightsWorkspace: React.FC<InsightsWorkspaceProps> = ({
  games,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'overview' | 'scout'>('overview');

  // Opponent Scouting Sheet state
  const [scoutUser, setScoutUser] = useState('');
  const [scoutPlatform, setScoutPlatform] = useState<'lichess' | 'chesscom'>('lichess');
  const [scoutBusy, setScoutBusy] = useState(false);
  const [scoutGames, setScoutGames] = useState<StoredGame[]>([]);

  const phaseStats = useMemo(() => {
    const phases: GamePhase[] = ['opening', 'middlegame', 'endgame'];
    const accSums: Record<
      GamePhase,
      { sum: number; n: number; timeSum: number; timeN: number; blunders: number }
    > = {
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
      hasClock: accSums[ph].timeN > 0,
      blunders: accSums[ph].blunders,
      moves: accSums[ph].n,
    }));
  }, [games]);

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

  const runScout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoutUser.trim()) return;
    setScoutBusy(true);
    try {
      const list =
        scoutPlatform === 'lichess'
          ? await fetchLichessGames(scoutUser, 30)
          : await fetchChessComGames(scoutUser, 30);
      setScoutGames(list);
      onNotify('Scouting sheet ready', `Loaded ${list.length} games for ${scoutUser}.`, 'emerald');
    } catch (err) {
      onNotify(
        'Scout failed',
        err instanceof Error ? err.message : 'Unable to fetch games.',
        'crimson'
      );
    } finally {
      setScoutBusy(false);
    }
  };

  const scoutSummary = useMemo(() => {
    if (scoutGames.length === 0) return null;
    const whiteOpenings = new Map<string, { games: number; wins: number }>();
    const blackOpenings = new Map<string, { games: number; wins: number }>();
    const byClass = new Map<string, { games: number; wins: number }>();
    let totalMoves = 0;

    for (const g of scoutGames) {
      totalMoves += g.moves.length;
      const color = g.userColor ?? 'w';
      const won =
        (g.result === '1-0' && color === 'w') || (g.result === '0-1' && color === 'b');
      const map = color === 'w' ? whiteOpenings : blackOpenings;
      const curr = map.get(g.openingName) ?? { games: 0, wins: 0 };
      curr.games++;
      if (won) curr.wins++;
      map.set(g.openingName, curr);

      const tc = g.timeClass ?? 'other';
      const tcStat = byClass.get(tc) ?? { games: 0, wins: 0 };
      tcStat.games++;
      if (won) tcStat.wins++;
      byClass.set(tc, tcStat);
    }

    const sortTop = (m: Map<string, { games: number; wins: number }>) =>
      Array.from(m.entries())
        .map(([name, s]) => ({ name, ...s, wr: Math.round((s.wins / s.games) * 100) }))
        .sort((a, b) => b.games - a.games)
        .slice(0, 4);

    return {
      topWhite: sortTop(whiteOpenings),
      topBlack: sortTop(blackOpenings),
      timeClasses: sortTop(byClass),
      avgMoves: Math.round(totalMoves / scoutGames.length / 2),
      opponents: scoutGames.map((g) => (g.userColor === 'w' ? g.black : g.white)),
    };
  }, [scoutGames]);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-4">
      <div className="inline-flex w-fit max-w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
        {(
          [
            { id: 'overview', label: 'Phase & Fatigue', icon: Activity },
            { id: 'scout', label: 'Opponent Scout', icon: UserCheck },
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
                  layoutId="insightsSubTab"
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

      {subTab === 'overview' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Phase Accuracy &amp; Clock Habits
            </h3>
            <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
              Compare precision across game phases (clock averages appear when PGNs include timestamps).
            </p>

            <div className="mt-5 space-y-4">
              {phaseStats.map((st) => (
                <div key={st.phase} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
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
                      · {st.hasClock ? `${st.avgTime.toFixed(1)}s/move` : '--:--'} · {st.blunders} blunder
                      {st.blunders === 1 ? '' : 's'}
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
        <div className="flex flex-col gap-4">
          <form
            onSubmit={runScout}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3"
          >
            <select
              value={scoutPlatform}
              onChange={(e) => setScoutPlatform(e.target.value as 'lichess' | 'chesscom')}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              <option value="lichess">Lichess</option>
              <option value="chesscom">Chess.com</option>
            </select>
            <input
              type="text"
              value={scoutUser}
              onChange={(e) => setScoutUser(e.target.value)}
              placeholder="Enter opponent username…"
              className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={scoutBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-canvas)] transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              {scoutBusy ? 'Scouting…' : 'Generate Dossier'}
            </button>
          </form>

          {scoutSummary && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    <TextDecode text={`${scoutUser} · Dossier`} />
                  </h3>
                  <AvatarFanOut names={scoutSummary.opponents} />
                </div>
                <p className="font-mono-num text-xs text-[var(--text-secondary)]">
                  Sample: {scoutGames.length} games · Avg length:{' '}
                  <OdometerNumber value={scoutSummary.avgMoves} suffix=" moves" />
                </p>
                <div className="mt-3 space-y-2">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Win rate by time control
                  </p>
                  {scoutSummary.timeClasses.map((tc) => (
                    <div key={tc.name} className="flex items-center justify-between text-xs">
                      <span className="capitalize text-[var(--text-primary)]">{tc.name}</span>
                      <span className="font-mono-num text-[var(--text-secondary)]">
                        {tc.wr}% ({tc.games}g)
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                    Top White Repertoire
                  </p>
                  {scoutSummary.topWhite.map((o) => (
                    <div key={o.name} className="flex items-center justify-between py-1 text-xs">
                      <span className="truncate pr-2 text-[var(--text-primary)]">{o.name}</span>
                      <span className="font-mono-num shrink-0 text-[var(--accent-emerald)]">
                        {o.wr}% · {o.games}g
                      </span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                    Top Black Repertoire
                  </p>
                  {scoutSummary.topBlack.map((o) => (
                    <div key={o.name} className="flex items-center justify-between py-1 text-xs">
                      <span className="truncate pr-2 text-[var(--text-primary)]">{o.name}</span>
                      <span className="font-mono-num shrink-0 text-[var(--accent-amber)]">
                        {o.wr}% · {o.games}g
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
