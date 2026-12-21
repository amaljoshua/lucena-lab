import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  GitBranch,
  Layers,
  Moon,
  Search,
  Sparkles,
  Sun,
  Swords,
} from 'lucide-react';
import type {
  AppPreferences,
  BlunderPuzzle,
  StoredGame,
  ToastItem,
  WorkspaceMode,
} from './types/chess';
import {
  DEFAULT_PREFERENCES,
  applySm2Review,
  clearAllGames,
  clearAllPuzzles,
  deleteGame,
  deletePuzzle,
  loadAllGames,
  loadAllPuzzles,
  loadPreferences,
  saveGame,
  saveGamesBatch,
  savePreferences,
  savePuzzle,
  savePuzzlesBatch,
} from './db/storage';
import { buildSampleGames, buildStarterPuzzles } from './data/samples';
import { analyzeFullGame, type AnalysisProgress } from './engine/gameAnalyzer';
import { getSharedEngine } from './engine/stockfishWorker';
import { createGameFromFen, parsePgnToGame, readShareHash } from './lib/pgnParser';
import { ToastStack, triggerThemeWipe } from './components/ui/Primitives';
import { ImportModal } from './components/ImportModal';
import { AnalyzerWorkspace } from './features/analyzer/AnalyzerWorkspace';
import { BlunderDeckWorkspace } from './features/puzzles/BlunderDeckWorkspace';
import { OpeningsWorkspace } from './features/openings/OpeningsWorkspace';
import { EndgamesWorkspace } from './features/endgames/EndgamesWorkspace';
import { DiagnosticsWorkspace } from './features/diagnostics/DiagnosticsWorkspace';

const NAV_ITEMS: Array<{
  id: WorkspaceMode;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'analyzer', label: 'Analyzer', shortLabel: 'Analyze', icon: Layers },
  { id: 'puzzles', label: 'Blunder Deck', shortLabel: 'Puzzles', icon: Sparkles },
  { id: 'openings', label: 'Openings', shortLabel: 'Openings', icon: GitBranch },
  { id: 'endgames', label: 'Endgame Lab', shortLabel: 'Endgame', icon: Swords },
  { id: 'diagnostics', label: 'Diagnostics', shortLabel: 'Stats', icon: Activity },
];

export function App() {
  const [mode, setMode] = useState<WorkspaceMode>('analyzer');
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [games, setGames] = useState<StoredGame[]>([]);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [puzzles, setPuzzles] = useState<BlunderPuzzle[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Full game analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  const notify = useCallback(
    (
      title: string,
      description?: string,
      tone: ToastItem['tone'] = 'neutral'
    ) => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    []
  );

  // Hydrate IndexedDB + seed realistic starter data on first visit + read #fen/#pgn hash
  useEffect(() => {
    (async () => {
      try {
        const storedPrefs = await loadPreferences();
        setPrefs(storedPrefs);
        document.documentElement.setAttribute('data-theme', storedPrefs.theme);

        let loadedGames = await loadAllGames();
        if (loadedGames.length === 0) {
          loadedGames = buildSampleGames();
          await saveGamesBatch(loadedGames);
        }

        let loadedPuzzles = await loadAllPuzzles();
        if (loadedPuzzles.length === 0) {
          loadedPuzzles = buildStarterPuzzles();
          await savePuzzlesBatch(loadedPuzzles);
        }

        // Check URL hash (#fen=... or #pgn=...)
        const hashPayload = readShareHash();
        if (hashPayload?.pgn) {
          try {
            const parsed = parsePgnToGame(hashPayload.pgn, { source: 'manual' });
            loadedGames = [parsed, ...loadedGames];
            await saveGame(parsed);
            notify('Loaded shared PGN', parsed.openingName, 'emerald');
          } catch {
            // ignore bad hash
          }
        } else if (hashPayload?.fen) {
          try {
            const parsed = createGameFromFen(hashPayload.fen, 'Shared Position');
            loadedGames = [parsed, ...loadedGames];
            await saveGame(parsed);
            notify('Loaded shared FEN', 'Ready in studio.', 'emerald');
          } catch {
            // ignore bad hash
          }
        }

        setGames(loadedGames);
        setActiveGameId(loadedGames[0]?.id ?? null);
        setPuzzles(loadedPuzzles);
      } finally {
        setLoading(false);
      }
    })();
  }, [notify]);

  const activeGame = useMemo(
    () => games.find((g) => g.id === activeGameId) ?? games[0] ?? null,
    [games, activeGameId]
  );

  const duePuzzleCount = useMemo(
    () => puzzles.filter((p) => !p.mastered && p.dueDate <= Date.now() + 1000 * 60 * 5).length,
    [puzzles]
  );

  const updatePrefs = useCallback((patch: Partial<AppPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next).catch(() => undefined);
      return next;
    });
  }, []);

  const handleToggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme = prefs.theme === 'obsidian' ? 'graphite' : 'obsidian';
    triggerThemeWipe(e, nextTheme, (theme) => updatePrefs({ theme }));
  };

  const handleImported = async (incoming: StoredGame[]) => {
    await saveGamesBatch(incoming);
    setGames((prev) => {
      const byId = new Map(prev.map((g) => [g.id, g]));
      for (const g of incoming) byId.set(g.id, g);
      return Array.from(byId.values()).sort((a, b) => b.timestamp - a.timestamp);
    });
    if (incoming[0]) {
      setActiveGameId(incoming[0].id);
      setMode('analyzer');
    }
  };

  const handleAnalyzeActive = async () => {
    if (!activeGame || analyzing) return;
    analysisAbortRef.current?.abort();
    const ac = new AbortController();
    analysisAbortRef.current = ac;
    setAnalyzing(true);
    setAnalysisProgress({
      currentPly: 0,
      totalPlies: activeGame.moves.length,
      percent: 2,
      depth: 0,
      targetDepth: prefs.analysisDepth,
      status: 'Booting Stockfish WASM…',
    });

    try {
      const result = await analyzeFullGame({
        game: activeGame,
        targetDepth: prefs.analysisDepth,
        engine: getSharedEngine(),
        signal: ac.signal,
        onProgress: (p) => setAnalysisProgress(p),
      });

      await saveGame(result.game);
      setGames((prev) =>
        prev.map((g) => (g.id === result.game.id ? result.game : g))
      );

      if (result.puzzles.length > 0) {
        await savePuzzlesBatch(result.puzzles);
        setPuzzles((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const pz of result.puzzles) map.set(pz.id, pz);
          return Array.from(map.values()).sort((a, b) => a.dueDate - b.dueDate);
        });
        notify(
          'Analysis complete',
          `${result.puzzles.length} blunder puzzle${result.puzzles.length === 1 ? '' : 's'} added to deck.`,
          'emerald'
        );
      } else {
        notify('Analysis complete', 'Clean game — zero major blunders found.', 'emerald');
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        notify('Engine error', err instanceof Error ? err.message : 'Unable to complete analysis.', 'crimson');
      }
    } finally {
      setAnalyzing(false);
      setAnalysisProgress(null);
    }
  };

  const handleCancelAnalysis = () => {
    analysisAbortRef.current?.abort();
    getSharedEngine().stop();
    setAnalyzing(false);
    setAnalysisProgress(null);
    notify('Analysis cancelled', 'Stopped Stockfish search.', 'neutral');
  };

  const handleDeleteGame = async (id: string) => {
    await deleteGame(id);
    setGames((prev) => prev.filter((g) => g.id !== id));
    if (activeGameId === id) setActiveGameId(null);
    notify('Game removed', undefined, 'neutral');
  };

  const handleClearGames = async () => {
    await clearAllGames();
    setGames([]);
    setActiveGameId(null);
    notify('Archive cleared', 'All local games deleted from IndexedDB.', 'amber');
  };

  const handleToggleBookmark = async (id: string) => {
    const target = games.find((g) => g.id === id);
    if (!target) return;
    const updated = { ...target, bookmarked: !target.bookmarked };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === id ? updated : g)));
    notify(updated.bookmarked ? 'Game bookmarked' : 'Bookmark removed', undefined, 'emerald');
  };

  const handleRatePuzzle = async (puzzle: BlunderPuzzle, quality: 1 | 3 | 4 | 5) => {
    const updated = applySm2Review(puzzle, quality);
    await savePuzzle(updated);
    setPuzzles((prev) =>
      prev
        .map((p) => (p.id === puzzle.id ? updated : p))
        .sort((a, b) => a.dueDate - b.dueDate)
    );
    notify(
      quality >= 3 ? 'Scheduled with SM-2' : 'Re-queued for retry',
      `Next review in ${updated.intervalDays < 1 ? '30m' : `${updated.intervalDays}d`}.`,
      quality >= 3 ? 'emerald' : 'amber'
    );
  };

  const handleDeletePuzzle = async (id: string) => {
    await deletePuzzle(id);
    setPuzzles((prev) => prev.filter((p) => p.id !== id));
  };

  const handleResetDeck = async () => {
    await clearAllPuzzles();
    const fresh = buildStarterPuzzles();
    await savePuzzlesBatch(fresh);
    setPuzzles(fresh);
    notify('Blunder deck reset', 'Restored starter spaced-repetition queue.', 'amber');
  };

  // Filtered quick search results
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return games
      .filter(
        (g) =>
          g.white.toLowerCase().includes(q) ||
          g.black.toLowerCase().includes(q) ||
          g.openingName.toLowerCase().includes(q) ||
          g.eco.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [games, searchQuery]);

  return (
    <div className="flex min-h-[100svh] w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Instrument Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-5">
          {/* Brand mark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/favicon.svg"
              alt="Lucena Lab"
              className="h-7 w-7 rounded-lg border border-[var(--border-hairline)]"
            />
            <div className="hidden sm:block">
              <p className="text-sm font-semibold leading-none tracking-tight text-[var(--text-primary)]">
                Lucena Lab
              </p>
              <p className="font-mono-num mt-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                Studio · Local WASM
              </p>
            </div>
          </div>

          {/* Gliding top pill navigation */}
          <nav
            aria-label="Workspace modes"
            className="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 sm:px-3 ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="topNavPill"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="absolute inset-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10 hidden md:inline">{item.label}</span>
                  <span className="relative z-10 md:hidden">{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Right tools: Search Expand + Theme Circular Wipe */}
          <div className="relative flex items-center gap-1.5 shrink-0">
            <motion.div
              animate={{ width: searchOpen ? 210 : 34 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="hidden items-center overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:flex"
            >
              <button
                type="button"
                aria-label="Search games"
                onClick={() => setSearchOpen((v) => !v)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Search className="h-3.5 w-3.5" />
              </button>
              {searchOpen && (
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onBlur={() => {
                    window.setTimeout(() => setSearchOpen(false), 180);
                  }}
                  placeholder="Player, ECO, opening…"
                  className="w-full bg-transparent pr-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              )}
            </motion.div>

            {/* Quick search results dropdown */}
            <AnimatePresence>
              {searchOpen && searchMatches.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  className="absolute right-10 top-10 z-50 w-[270px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-card"
                >
                  {searchMatches.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onMouseDown={() => {
                        setActiveGameId(g.id);
                        setMode('analyzer');
                        setSearchQuery('');
                        setSearchOpen(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-hover)]"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {g.white} vs {g.black}
                      </span>
                      <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                        {g.eco}
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              onClick={handleToggleTheme}
              title={`Switch to ${prefs.theme === 'obsidian' ? 'Graphite Studio' : 'Obsidian'} theme`}
              aria-label="Toggle monochrome theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              {prefs.theme === 'obsidian' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main workspace viewport */}
      <main className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-1 flex-col px-3 py-4 sm:px-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
          >
            {mode === 'analyzer' && (
              <AnalyzerWorkspace
                games={games}
                activeGame={activeGame}
                loading={loading}
                prefs={prefs}
                analysisProgress={analysisProgress}
                analyzing={analyzing}
                onSelectGame={(g) => setActiveGameId(g.id)}
                onDeleteGame={handleDeleteGame}
                onClearGames={handleClearGames}
                onToggleBookmark={handleToggleBookmark}
                onUpdatePrefs={updatePrefs}
                onAnalyzeActive={handleAnalyzeActive}
                onCancelAnalysis={handleCancelAnalysis}
                onImportPgnClick={() => setImportOpen(true)}
                onNotify={notify}
                onJumpToPuzzles={() => setMode('puzzles')}
                duePuzzleCount={duePuzzleCount}
              />
            )}

            {mode === 'puzzles' && (
              <BlunderDeckWorkspace
                puzzles={puzzles}
                prefs={prefs}
                onRatePuzzle={handleRatePuzzle}
                onDeletePuzzle={handleDeletePuzzle}
                onResetDeck={handleResetDeck}
                onNotify={notify}
              />
            )}

            {mode === 'openings' && (
              <OpeningsWorkspace
                games={games}
                prefs={prefs}
                onNotify={notify}
              />
            )}

            {mode === 'endgames' && (
              <EndgamesWorkspace
                games={games}
                prefs={prefs}
                onNotify={notify}
              />
            )}

            {mode === 'diagnostics' && (
              <DiagnosticsWorkspace
                games={games}
                prefs={prefs}
                onNotify={notify}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Crisp minimal affiliation footer */}
      <footer className="border-t border-[var(--border-hairline)] px-4 py-2.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
        Lucena Lab — Independent open-source tool. Not affiliated with Chess.com or Lichess.
      </footer>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={handleImported}
        onNotify={notify}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default App;
