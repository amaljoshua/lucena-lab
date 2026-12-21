import React, { useEffect, useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { motion } from 'framer-motion';
import { Crosshair, Grid, RotateCcw, Sparkles, Timer } from 'lucide-react';
import type { AppPreferences, EndgameScenario, StoredGame } from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import { CheckmarkDraw, OdometerNumber } from '../../components/ui/Primitives';
import { CURATED_ENDGAMES } from '../../data/samples';
import { getSharedEngine } from '../../engine/stockfishWorker';
import { playMoveSound } from '../../lib/sound';

interface EndgamesWorkspaceProps {
  games: StoredGame[];
  prefs: AppPreferences;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'];

function randomSquare(): string {
  return `${FILES[Math.floor(Math.random() * 8)]}${RANKS[Math.floor(Math.random() * 8)]}`;
}

function isLightSquare(sq: string): boolean {
  const f = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  return (f + r) % 2 === 1;
}

/** BFS shortest knight distance between two algebraic squares. */
function knightDistance(from: string, to: string): number {
  if (from === to) return 0;
  const start = [FILES.indexOf(from[0]), RANKS.indexOf(from[1])];
  const goal = [FILES.indexOf(to[0]), RANKS.indexOf(to[1])];
  const visited = new Set<string>([`${start[0]},${start[1]}`]);
  const queue: Array<[number, number, number]> = [[start[0], start[1], 0]];
  const deltas = [
    [1, 2], [2, 1], [-1, 2], [-2, 1],
    [1, -2], [2, -1], [-1, -2], [-2, -1],
  ];
  while (queue.length > 0) {
    const [x, y, d] = queue.shift()!;
    for (const [dx, dy] of deltas) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx > 7 || ny < 0 || ny > 7) continue;
      if (nx === goal[0] && ny === goal[1]) return d + 1;
      const key = `${nx},${ny}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push([nx, ny, d + 1]);
      }
    }
  }
  return 0;
}

export const EndgamesWorkspace: React.FC<EndgamesWorkspaceProps> = ({
  games,
  prefs,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'sparring' | 'drills'>('sparring');
  const [scenario, setScenario] = useState<EndgameScenario>(CURATED_ENDGAMES[0]);
  const [fen, setFen] = useState(CURATED_ENDGAMES[0].fen);
  const [engineThinking, setEngineThinking] = useState(false);
  const [gameOverText, setGameOverText] = useState<string | null>(null);

  // Vision drills state
  const [drillMode, setDrillMode] = useState<'coord' | 'color' | 'knight'>('coord');
  const [targetSq, setTargetSq] = useState(randomSquare());
  const [targetSqB, setTargetSqB] = useState(randomSquare());
  const [score, setScore] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [timerSec, setTimerSec] = useState(30);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<'ok' | 'bad' | null>(null);

  // Load scenario
  const selectScenario = (s: EndgameScenario) => {
    setScenario(s);
    setFen(s.fen);
    setGameOverText(null);
    setEngineThinking(false);
  };

  // Pull a botched endgame straight from user's games
  const pullUserEndgame = () => {
    for (const g of games) {
      const endgameMove = g.moves.find(
        (m) => m.phase === 'endgame' && (m.classification === 'blunder' || m.classification === 'mistake')
      );
      if (endgameMove) {
        selectScenario({
          id: `user-eg-${g.id}`,
          title: `Your Game · ${g.white} vs ${g.black}`,
          category: 'User Game',
          difficulty: 'Sharp',
          fen: endgameMove.fenBefore,
          playerColor: endgameMove.color,
          goal: 'win',
          hint: `At move ${endgameMove.moveNumber}, you played ${endgameMove.san}. Find a cleaner conversion against Stockfish.`,
          sourceGameId: g.id,
        });
        onNotify('Endgame loaded', `Pulled move ${endgameMove.moveNumber} from ${g.openingName}.`, 'emerald');
        return;
      }
    }
    onNotify('No botched endgames yet', 'Analyze a few games first to surface real leaks.', 'amber');
  };

  const handleSparMove = async (mv: { from: string; to: string; promotion?: string }) => {
    if (engineThinking || gameOverText) return;
    const chess = new Chess(fen);
    let moved = null;
    try {
      moved = chess.move(mv);
    } catch {
      return;
    }
    if (!moved) return;

    setFen(chess.fen());
    playMoveSound(moved.captured ? 'capture' : 'move', prefs.soundEnabled);

    if (chess.isGameOver()) {
      setGameOverText(
        chess.isCheckmate() ? 'Checkmate!' : chess.isDraw() ? 'Draw reached.' : 'Position over.'
      );
      playMoveSound('success', prefs.soundEnabled);
      return;
    }

    setEngineThinking(true);
    const reply = await getSharedEngine().findBestMove(chess.fen(), 12, 650);
    setEngineThinking(false);
    if (reply && reply.length >= 4) {
      try {
        chess.move({
          from: reply.slice(0, 2) as Square,
          to: reply.slice(2, 4) as Square,
          promotion: reply[4],
        });
        setFen(chess.fen());
        playMoveSound(chess.inCheck() ? 'check' : 'move', prefs.soundEnabled);
        if (chess.isGameOver()) {
          setGameOverText(
            chess.isCheckmate() ? 'Checkmate!' : 'Draw reached.'
          );
        }
      } catch {
        // ignore
      }
    }
  };

  // Warmup drill countdown timer
  useEffect(() => {
    if (!running) return;
    if (timerSec <= 0) {
      setRunning(false);
      onNotify('Drill complete', `Scored ${score}/${attempts} in 30 seconds.`, 'emerald');
      return;
    }
    const id = window.setInterval(() => setTimerSec((s) => s - 1), 1000);
    return () => window.clearInterval(id);
  }, [running, timerSec, score, attempts, onNotify]);

  const startDrill = (mode: 'coord' | 'color' | 'knight') => {
    setDrillMode(mode);
    setScore(0);
    setAttempts(0);
    setTimerSec(30);
    setRunning(true);
    setFeedback(null);
    setTargetSq(randomSquare());
    setTargetSqB(randomSquare());
  };

  const flash = (ok: boolean) => {
    setAttempts((a) => a + 1);
    if (ok) {
      setScore((s) => s + 1);
      setFeedback('ok');
      playMoveSound('tick', prefs.soundEnabled);
    } else {
      setFeedback('bad');
      playMoveSound('error', prefs.soundEnabled);
    }
    setTargetSq(randomSquare());
    setTargetSqB(randomSquare());
    window.setTimeout(() => setFeedback(null), 260);
  };

  const knightDist = useMemo(() => knightDistance(targetSq, targetSqB), [targetSq, targetSqB]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
          {(
            [
              { id: 'sparring', label: 'Endgame Sparring', icon: Sparkles },
              { id: 'drills', label: '2-Min Vision Drills', icon: Crosshair },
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
                    layoutId="endgameSubTab"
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

        {subTab === 'sparring' && (
          <button
            type="button"
            onClick={pullUserEndgame}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-emerald)] hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Drill 1 Endgame Leak From My Games
          </button>
        )}
      </div>

      {subTab === 'sparring' ? (
        <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,560px)_1fr]">
          <div className="flex flex-col gap-2.5">
            <ChessBoard
              fen={fen}
              orientation={scenario.playerColor}
              onMove={handleSparMove}
            />
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                {gameOverText
                  ? gameOverText
                  : engineThinking
                    ? 'Stockfish is responding…'
                    : `Goal: ${scenario.goal.toUpperCase()} as ${scenario.playerColor === 'w' ? 'White' : 'Black'}`}
              </span>
              <button
                type="button"
                onClick={() => selectScenario(scenario)}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Curated Theoretical Endgames
            </h3>
            <div className="space-y-2">
              {CURATED_ENDGAMES.map((item) => {
                const active = scenario.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectScenario(item)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <span className="font-mono-num shrink-0 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                        {item.difficulty}
                      </span>
                    </div>
                    <p className="hang-quote mt-1 text-[11px] font-medium text-[var(--text-secondary)]">
                      “{item.hint}”
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          {/* Drill selector */}
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
            {(
              [
                { id: 'coord', title: 'Coordinate Speed Clicker', desc: 'Tap named squares in 30s' },
                { id: 'color', title: 'Square Color Vision', desc: 'Light or dark blindfolded' },
                { id: 'knight', title: 'Knight Path Distance', desc: 'Min moves from A to B' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => startDrill(d.id)}
                className={`rounded-xl border px-3 py-3 text-left transition ${
                  drillMode === d.id
                    ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                }`}
              >
                <p className="text-xs font-semibold text-[var(--text-primary)]">{d.title}</p>
                <p className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  {d.desc}
                </p>
              </button>
            ))}

            <div className="mt-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                  <Timer className="h-3.5 w-3.5" /> Timer
                </span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {timerSec}s
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)]">Score</span>
                <span className="font-mono-num font-semibold text-[var(--accent-emerald)]">
                  <OdometerNumber value={score} />/{attempts}
                </span>
              </div>
            </div>
          </div>

          {/* Drill stage */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            {!running ? (
              <div className="text-center">
                {attempts > 0 && <CheckmarkDraw size={44} className="mx-auto mb-3" />}
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {attempts > 0
                    ? `Final score: ${score} / ${attempts}`
                    : 'Select a warmup drill to begin'}
                </h3>
                <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                  Sharpen board intuition in 30-second monochrome bursts.
                </p>
                <button
                  type="button"
                  onClick={() => startDrill(drillMode)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <Grid className="h-3.5 w-3.5" />
                  Start 30s Sprint
                </button>
              </div>
            ) : drillMode === 'coord' ? (
              <div className="w-full max-w-[420px]">
                <p className="mb-3 text-center font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                  Find{' '}
                  <span className="text-[var(--accent-emerald)]">{targetSq}</span>
                </p>
                <div
                  className={`grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-xl border-2 transition ${
                    feedback === 'ok'
                      ? 'border-[var(--accent-emerald)]'
                      : feedback === 'bad'
                        ? 'border-[var(--accent-crimson)]'
                        : 'border-[var(--border-strong)]'
                  }`}
                >
                  {[...RANKS].reverse().map((r) =>
                    FILES.map((f) => {
                      const sq = `${f}${r}`;
                      const light = isLightSquare(sq);
                      return (
                        <button
                          key={sq}
                          type="button"
                          aria-label={`Square ${sq}`}
                          onClick={() => flash(sq === targetSq)}
                          style={{
                            backgroundColor: light
                              ? 'var(--board-light)'
                              : 'var(--board-dark)',
                          }}
                          className="transition hover:opacity-80"
                        />
                      );
                    })
                  )}
                </div>
              </div>
            ) : drillMode === 'color' ? (
              <div className="text-center">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  What color is square…
                </p>
                <p
                  className={`font-mono-num my-4 text-5xl font-bold transition ${
                    feedback === 'ok'
                      ? 'text-[var(--accent-emerald)]'
                      : feedback === 'bad'
                        ? 'text-[var(--accent-crimson)]'
                        : 'text-[var(--text-primary)]'
                  }`}
                >
                  {targetSq}
                </p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => flash(isLightSquare(targetSq))}
                    className="rounded-xl border border-[var(--border-strong)] bg-[#E4E4E7] px-8 py-3 text-sm font-semibold text-[#09090B] hover:opacity-90 whitespace-nowrap"
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    onClick={() => flash(!isLightSquare(targetSq))}
                    className="rounded-xl border border-[var(--border-strong)] bg-[#18181B] px-8 py-3 text-sm font-semibold text-[#F4F4F5] hover:opacity-90 whitespace-nowrap"
                  >
                    Dark
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Minimum knight moves from…
                </p>
                <p className="font-mono-num my-4 text-4xl font-bold text-[var(--text-primary)]">
                  {targetSq}{' '}
                  <span className="text-[var(--accent-emerald)]">→</span>{' '}
                  {targetSqB}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => flash(n === knightDist)}
                      className="font-mono-num h-12 w-12 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-emerald)] hover:bg-[var(--accent-emerald-soft)]"
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
