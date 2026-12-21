import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Crosshair, Grid, Image as ImageIcon, Link2, Timer } from 'lucide-react';
import type { AppPreferences } from '../../types/chess';
import { exportBoardSnapshotPng } from '../../components/chess/ChessBoard';
import { CheckmarkDraw, OdometerNumber } from '../../components/ui/Primitives';
import { createShareLink } from '../../lib/edgeClient';
import { playMoveSound } from '../../lib/sound';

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

interface ToolsWorkspaceProps {
  prefs: AppPreferences;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const ToolsWorkspace: React.FC<ToolsWorkspaceProps> = ({
  prefs,
  onUpdatePrefs,
  onNotify,
}) => {
  const [drillMode, setDrillMode] = useState<'coord' | 'color' | 'knight'>('coord');
  const [targetSq, setTargetSq] = useState(randomSquare());
  const [targetSqB, setTargetSqB] = useState(randomSquare());
  const [score, setScore] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [timerSec, setTimerSec] = useState(30);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<'ok' | 'bad' | null>(null);

  // Snapshot exporter state
  const [snapFen, setSnapFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  );
  const [snapTitle, setSnapTitle] = useState('Lucena Lab Position');

  useEffect(() => {
    if (!running) return;
    if (timerSec <= 0) {
      setRunning(false);
      onNotify('Sprint complete', `Scored ${score}/${attempts} in 30 seconds.`, 'emerald');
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

  const handleExportPng = () => {
    try {
      new Chess(snapFen.trim());
      exportBoardSnapshotPng({
        fen: snapFen.trim(),
        title: snapTitle.trim() || 'Lucena Lab',
        orientation: prefs.boardOrientation,
      });
      onNotify('Snapshot exported', 'Saved monochrome PNG.', 'emerald');
    } catch {
      onNotify('Invalid FEN', 'Check FEN before exporting.', 'crimson');
    }
  };

  const handleCreateLink = async () => {
    const res = await createShareLink({ title: snapTitle, pgnOrFen: snapFen.trim() });
    navigator.clipboard?.writeText(res.url);
    onNotify(
      res.mode === 'short' ? 'Short link copied' : 'Compressed URL copied',
      res.mode === 'short'
        ? 'Stored in shared edge cache.'
        : 'Encoded via lz-string hash (offline-safe).',
      'emerald'
    );
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* Board Vision & Brain Games */}
      <div className="flex flex-col gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Crosshair className="h-4 w-4 text-[var(--accent-emerald)]" />
            Board Vision Drills (30s)
          </h2>
          <div className="flex items-center gap-3 font-mono-num text-xs">
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <Timer className="h-3.5 w-3.5" /> {timerSec}s
            </span>
            <span className="font-semibold text-[var(--accent-emerald)]">
              <OdometerNumber value={score} />/{attempts}
            </span>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              { id: 'coord', title: 'Coordinate Speed', desc: 'Tap named squares' },
              { id: 'color', title: 'Square Color Quiz', desc: 'Light or dark blind' },
              { id: 'knight', title: 'Knight Distance', desc: 'Minimum jumps A→B' },
            ] as const
          ).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => startDrill(d.id)}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                drillMode === d.id
                  ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
              }`}
            >
              <p className="text-xs font-semibold text-[var(--text-primary)]">{d.title}</p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">{d.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex min-h-[300px] flex-col items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
          {!running ? (
            <div className="text-center">
              {attempts > 0 && <CheckmarkDraw size={42} className="mx-auto mb-3" />}
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                {attempts > 0
                  ? `Final score: ${score} / ${attempts}`
                  : 'Pick any drill to sharpen board intuition'}
              </h3>
              <button
                type="button"
                onClick={() => startDrill(drillMode)}
                className="btn-brass mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap"
              >
                <Grid className="h-3.5 w-3.5" />
                Start 30s Sprint
              </button>
            </div>
          ) : drillMode === 'coord' ? (
            <div className="w-full max-w-[340px]">
              <p className="mb-3 text-center font-mono-num text-2xl font-bold text-[var(--text-primary)]">
                Find <span className="text-[var(--accent-emerald)]">{targetSq}</span>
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
                          backgroundColor: light ? 'var(--board-light)' : 'var(--board-dark)',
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
              <p className="font-mono-num my-4 text-5xl font-bold text-[var(--text-primary)]">
                {targetSq}
              </p>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => flash(isLightSquare(targetSq))}
                  className="rounded-xl border border-[var(--border-strong)] bg-[#E4E4E7] px-8 py-3 text-sm font-semibold text-[#09090B]"
                >
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => flash(!isLightSquare(targetSq))}
                  className="rounded-xl border border-[var(--border-strong)] bg-[#18181B] px-8 py-3 text-sm font-semibold text-[#F4F4F5]"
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
                {targetSq} <span className="text-[var(--accent-emerald)]">→</span> {targetSqB}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => flash(n === knightDist)}
                    className="font-mono-num h-11 w-11 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent-emerald)]"
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Snapshot & Share Link Generator */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-card">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Snapshot &amp; Share Exporter
        </h2>
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          Export crisp monochrome PNGs or generate compressed share URLs (`#lz=...` fallback).
        </p>

        <label className="text-[11px] font-medium text-[var(--text-secondary)]">
          Card Title
          <input
            type="text"
            value={snapTitle}
            onChange={(e) => setSnapTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
          />
        </label>

        <label className="text-[11px] font-medium text-[var(--text-secondary)]">
          Position FEN
          <textarea
            value={snapFen}
            onChange={(e) => setSnapFen(e.target.value)}
            rows={3}
            className="font-mono-num mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)]"
          />
        </label>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleExportPng}
            className="btn-brass inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold whitespace-nowrap"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            Export Monochrome PNG
          </button>
          <button
            type="button"
            onClick={handleCreateLink}
            className="btn-tactile inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold whitespace-nowrap"
          >
            <Link2 className="h-3.5 w-3.5" />
            Copy Share Link
          </button>
        </div>

        {/* Board Style Selector */}
        <div className="mt-2 border-t border-[var(--border-hairline)] pt-3">
          <p className="mb-2 text-[11px] font-semibold text-[var(--text-secondary)]">
            Board Style
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'slate', label: 'Classic Slate', light: '#D8DFE6', dark: '#6F859B' },
                { id: 'walnut', label: 'Warm Walnut', light: '#E8DCC8', dark: '#8A6D53' },
              ] as const
            ).map((style) => {
              const active = prefs.boardStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => onUpdatePrefs({ boardStyle: style.id })}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition ${
                    active ? 'tile-active-brass text-[var(--text-primary)]' : 'btn-tactile text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="grid h-5 w-5 shrink-0 grid-cols-2 overflow-hidden rounded border border-black/30">
                    <span style={{ backgroundColor: style.light }} />
                    <span style={{ backgroundColor: style.dark }} />
                    <span style={{ backgroundColor: style.dark }} />
                    <span style={{ backgroundColor: style.light }} />
                  </span>
                  <span className="truncate">{style.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
