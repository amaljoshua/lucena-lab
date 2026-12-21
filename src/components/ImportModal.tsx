import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Upload, X } from 'lucide-react';
import type { StoredGame } from '../types/chess';
import { fetchChessComGames, fetchLichessGames } from '../lib/publicApis';
import { createGameFromFen, parsePgnToGame } from '../lib/pgnParser';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (games: StoredGame[]) => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  onImported,
  onNotify,
}) => {
  const [tab, setTab] = useState<'api' | 'pgn'>('api');
  const [platform, setPlatform] = useState<'lichess' | 'chesscom'>('lichess');
  const [username, setUsername] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const handleApiImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setBusy(true);
    setStatus('Connecting…');
    try {
      const list =
        platform === 'lichess'
          ? await fetchLichessGames(username, 30, (_, s) => setStatus(s))
          : await fetchChessComGames(username, 30, (_, s) => setStatus(s));
      if (list.length === 0) {
        onNotify('No games found', `Check spelling for "${username}".`, 'amber');
      } else {
        onImported(list);
        onNotify('Import complete', `Added ${list.length} games from ${platform}.`, 'emerald');
        onClose();
      }
    } catch (err) {
      onNotify(
        'Import failed',
        err instanceof Error ? err.message : 'Unable to fetch archive.',
        'crimson'
      );
    } finally {
      setBusy(false);
      setStatus('');
    }
  };

  const handlePgnImport = () => {
    const raw = pgnText.trim();
    if (!raw) return;
    try {
      // Detect standalone FEN vs PGN
      const looksLikeFen = /^([rnbqkpRNBQKP1-8]+\/){7}[rnbqkpRNBQKP1-8]+\s+[wb]/.test(raw);
      const game = looksLikeFen
        ? createGameFromFen(raw, 'Imported FEN Position')
        : parsePgnToGame(raw, { source: 'manual' });
      onImported([game]);
      onNotify('Imported successfully', game.openingName, 'emerald');
      setPgnText('');
      onClose();
    } catch {
      onNotify('Invalid PGN or FEN', 'Please paste a valid PGN game or FEN position.', 'crimson');
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const text = await file.text();
    setTab('pgn');
    setPgnText(text);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 6 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="w-full max-w-[460px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5 shadow-card"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Import Games or Position
              </h2>
              <button
                type="button"
                aria-label="Close import modal"
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 inline-flex rounded-lg bg-[var(--bg-canvas)] p-0.5">
              {(['api', 'pgn'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    tab === t
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {t === 'api' ? 'Lichess / Chess.com' : 'Paste PGN / FEN'}
                </button>
              ))}
            </div>

            {tab === 'api' ? (
              <form onSubmit={handleApiImport} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {(['lichess', 'chesscom'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPlatform(p)}
                      className={`rounded-lg border py-2 text-xs font-semibold transition whitespace-nowrap ${
                        platform === p
                          ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {p === 'lichess' ? 'Lichess' : 'Chess.com'}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username…"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                {status && (
                  <p className="font-mono-num text-[11px] font-medium text-[var(--accent-emerald)]">
                    {status}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[var(--text-primary)] py-2 text-xs font-semibold text-[var(--bg-canvas)] transition hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                >
                  {busy ? 'Importing…' : 'Fetch Recent 30 Games'}
                </button>
              </form>
            ) : (
              <div className="mt-4 space-y-3">
                <textarea
                  value={pgnText}
                  onChange={(e) => setPgnText(e.target.value)}
                  rows={7}
                  placeholder="Paste PGN or FEN here, or drag & drop a .pgn file…"
                  className="font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="button"
                  onClick={handlePgnImport}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--text-primary)] py-2 text-xs font-semibold text-[var(--bg-canvas)] transition hover:opacity-90 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Load into Studio
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
