import React, { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  GitBranch,
  RotateCcw,
  Search,
  Swords,
  UserCheck,
} from 'lucide-react';
import type { AppPreferences, StoredGame } from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import { AvatarFanOut, OdometerNumber, TextDecode } from '../../components/ui/Primitives';
import {
  fetchChessComGames,
  fetchLichessGames,
  fetchOpeningExplorer,
  pickWeightedExplorerMove,
} from '../../lib/publicApis';
import { playMoveSound } from '../../lib/sound';

interface OpeningsWorkspaceProps {
  games: StoredGame[];
  prefs: AppPreferences;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

interface TreeNode {
  san: string;
  key: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  avgAcc: number;
  accCount: number;
  children: Map<string, TreeNode>;
}

export const OpeningsWorkspace: React.FC<OpeningsWorkspaceProps> = ({
  games,
  prefs,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'tree' | 'spar' | 'scout'>('tree');
  const [treePath, setTreePath] = useState<string[]>([]);

  // Sparring bot state
  const [sparFen, setSparFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [sparHistory, setSparHistory] = useState<string[]>([]);
  const [repertoirePgn, setRepertoirePgn] = useState('1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3');
  const [sparStatus, setSparStatus] = useState<string>('Play a move to spar against weighted human theory.');
  const [deviationWarning, setDeviationWarning] = useState<string | null>(null);
  const [sparBusy, setSparBusy] = useState(false);

  // Opponent scouting state
  const [scoutUser, setScoutUser] = useState('');
  const [scoutPlatform, setScoutPlatform] = useState<'lichess' | 'chesscom'>('lichess');
  const [scoutBusy, setScoutBusy] = useState(false);
  const [scoutGames, setScoutGames] = useState<StoredGame[]>([]);

  // Build Personal Opening Tree from imported games
  const rootTree = useMemo(() => {
    const root: TreeNode = {
      san: 'Start',
      key: 'root',
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      avgAcc: 0,
      accCount: 0,
      children: new Map(),
    };

    for (const g of games) {
      root.games++;
      const userColor = g.userColor ?? 'w';
      const outcome =
        g.result === '1/2-1/2'
          ? 'draw'
          : (g.result === '1-0' && userColor === 'w') ||
              (g.result === '0-1' && userColor === 'b')
            ? 'win'
            : 'loss';

      let node = root;
      const limit = Math.min(g.moves.length, 16);
      for (let i = 0; i < limit; i++) {
        const m = g.moves[i];
        let child = node.children.get(m.san);
        if (!child) {
          child = {
            san: m.san,
            key: `${node.key}/${m.san}`,
            games: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            avgAcc: 0,
            accCount: 0,
            children: new Map(),
          };
          node.children.set(m.san, child);
        }
        child.games++;
        if (outcome === 'win') child.wins++;
        else if (outcome === 'draw') child.draws++;
        else child.losses++;
        if (typeof m.accuracy === 'number') {
          child.avgAcc = (child.avgAcc * child.accCount + m.accuracy) / (child.accCount + 1);
          child.accCount++;
        }
        node = child;
      }
    }
    return root;
  }, [games]);

  const currentNode = useMemo(() => {
    let n = rootTree;
    for (const san of treePath) {
      const next = n.children.get(san);
      if (!next) break;
      n = next;
    }
    return n;
  }, [rootTree, treePath]);

  const treeFen = useMemo(() => {
    const chess = new Chess();
    for (const san of treePath) {
      try {
        chess.move(san);
      } catch {
        break;
      }
    }
    return chess.fen();
  }, [treePath]);

  const childList = useMemo(
    () => Array.from(currentNode.children.values()).sort((a, b) => b.games - a.games),
    [currentNode]
  );

  // Parse repertoire line for deviation checking
  const repertoireSans = useMemo(() => {
    try {
      const c = new Chess();
      c.loadPgn(repertoirePgn);
      return c.history();
    } catch {
      return [];
    }
  }, [repertoirePgn]);

  const handleSparMove = async (mv: { from: string; to: string; promotion?: string }) => {
    if (sparBusy) return;
    const chess = new Chess(sparFen);
    let played = null;
    try {
      played = chess.move(mv);
    } catch {
      return;
    }
    if (!played) return;

    const plyIdx = sparHistory.length;
    const nextHist = [...sparHistory, played.san];
    setSparFen(chess.fen());
    setSparHistory(nextHist);
    playMoveSound(played.captured ? 'capture' : 'move', prefs.soundEnabled);

    if (repertoireSans[plyIdx] && repertoireSans[plyIdx] !== played.san) {
      setDeviationWarning(
        `Left prep at move ${Math.ceil((plyIdx + 1) / 2)}: you played ${played.san}, repertoire lists ${repertoireSans[plyIdx]}.`
      );
    } else {
      setDeviationWarning(null);
    }

    // Request weighted human move from Lichess Opening Explorer
    setSparBusy(true);
    setSparStatus('Querying Lichess Opening Explorer…');
    const data = await fetchOpeningExplorer(chess.fen());
    setSparBusy(false);

    if (data && data.moves.length > 0) {
      const pick = pickWeightedExplorerMove(data.moves);
      if (pick) {
        try {
          const reply = chess.move({
            from: pick.uci.slice(0, 2),
            to: pick.uci.slice(2, 4),
            promotion: pick.uci[4],
          });
          if (reply) {
            setSparFen(chess.fen());
            setSparHistory([...nextHist, reply.san]);
            const total = pick.white + pick.draws + pick.black;
            setSparStatus(
              `Bot played ${reply.san} (${total.toLocaleString()} human games${data.opening?.name ? ` · ${data.opening.name}` : ''}).`
            );
            playMoveSound('move', prefs.soundEnabled);
            return;
          }
        } catch {
          // ignore
        }
      }
    }
    setSparStatus('Out of explorer book — reset or keep exploring.');
  };

  // Run opponent scouting fetch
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
      onNotify('Scouting sheet ready', `Analyzed ${list.length} games for ${scoutUser}.`, 'emerald');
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
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Sub-mode switcher */}
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="inline-flex max-w-full flex-wrap rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5 sm:flex-nowrap">
          {(
            [
              { id: 'tree', label: 'Opening Tree', short: 'Tree', icon: GitBranch },
              { id: 'spar', label: 'Repertoire Spar', short: 'Spar', icon: Swords },
              { id: 'scout', label: 'Opponent Scout', short: 'Scout', icon: UserCheck },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 sm:px-3 ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="openingSubTab"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-[var(--bg-elevated)]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10 hidden sm:inline">{t.label}</span>
                <span className="relative z-10 sm:hidden">{t.short}</span>
              </button>
            );
          })}
        </div>
      </div>

      {subTab === 'tree' && (
        <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,520px)_1fr]">
          <ChessBoard fen={treeFen} interactive={false} />
          <div className="flex min-h-0 flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setTreePath([])}
                  className="rounded px-2 py-0.5 font-mono-num font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  Start
                </button>
                {treePath.map((san, idx) => (
                  <React.Fragment key={`${san}-${idx}`}>
                    <span className="text-[var(--text-muted)]">/</span>
                    <button
                      type="button"
                      onClick={() => setTreePath(treePath.slice(0, idx + 1))}
                      className="rounded px-1.5 py-0.5 font-mono-num font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      {san}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              <span className="font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
                {currentNode.games} game{currentNode.games === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto">
              {childList.map((child) => {
                const winPct = (child.wins / child.games) * 100;
                const drawPct = (child.draws / child.games) * 100;
                const lossPct = (child.losses / child.games) * 100;
                const isLeak = child.accCount > 0 && child.avgAcc < 78;
                return (
                  <button
                    key={child.key}
                    type="button"
                    onClick={() => setTreePath([...treePath, child.san])}
                    className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-left transition hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                        {child.san}
                      </span>
                      <div className="flex items-center gap-2 font-mono-num text-[11px]">
                        {isLeak && (
                          <span className="rounded bg-[var(--accent-crimson-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-crimson)]">
                            Leak
                          </span>
                        )}
                        <span className="text-[var(--text-secondary)]">
                          {child.games}g
                        </span>
                        {child.accCount > 0 && (
                          <span className="text-[var(--text-primary)]">
                            {child.avgAcc.toFixed(0)}% acc
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                      <div style={{ width: `${winPct}%`, backgroundColor: 'var(--accent-emerald)' }} />
                      <div style={{ width: `${drawPct}%`, backgroundColor: 'var(--text-muted)' }} />
                      <div style={{ width: `${lossPct}%`, backgroundColor: 'var(--accent-crimson)' }} />
                    </div>
                  </button>
                );
              })}
              {childList.length === 0 && (
                <p className="py-10 text-center text-xs font-medium text-[var(--text-muted)]">
                  End of personal opening tree branch. Import more games to deepen this line.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'spar' && (
        <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,520px)_1fr]">
          <ChessBoard fen={sparFen} onMove={handleSparMove} />
          <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Repertoire Sparring Bot
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSparFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
                  setSparHistory([]);
                  setDeviationWarning(null);
                  setSparStatus('Reset to starting position.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">{sparStatus}</p>

            {deviationWarning && (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
                <span>{deviationWarning}</span>
              </div>
            )}

            <label className="text-[11px] font-medium text-[var(--text-secondary)]">
              Target Repertoire PGN (deviation checker)
              <textarea
                value={repertoirePgn}
                onChange={(e) => setRepertoirePgn(e.target.value)}
                rows={4}
                className="font-mono-num mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--border-strong)]"
              />
            </label>

            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Played line</p>
              <p className="font-mono-num mt-1 text-xs text-[var(--text-primary)]">
                {sparHistory.length > 0 ? sparHistory.join(' ') : 'Make your first move on the board.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {subTab === 'scout' && (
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

              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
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
