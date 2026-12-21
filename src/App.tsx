import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Cloud,
  Compass,
  GitBranch,
  Grid,
  Home,
  Keyboard,
  Layers,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Sun,
  Swords,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppPreferences,
  BlunderPuzzle,
  StoredGame,
  ToastItem,
  WoodpeckerState,
  WorkspaceMode,
} from './types/chess';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_WOODPECKER_STATE,
  applySm2Review,
  clearAllGames,
  clearAllPuzzles,
  deleteGame,
  deletePuzzle,
  loadPreferences,
  loadWoodpeckerState,
  migrateLegacySeeds,
  saveGame,
  saveGamesBatch,
  savePreferences,
  savePuzzle,
  savePuzzlesBatch,
  saveWoodpeckerState,
} from './db/storage';
import { buildSampleGames, buildStarterPuzzles } from './data/samples';
import { analyzeFullGame, type AnalysisProgress } from './engine/gameAnalyzer';
import { getSharedEngine } from './engine/stockfishWorker';
import { createGameFromFen, parsePgnToGame, readShareHash } from './lib/pgnParser';
import { readCompressedShareHash } from './lib/edgeClient';
import { getDriveSyncStatus, syncSnapshotToDrive } from './lib/driveSync';
import { ToastStack, triggerThemeWipe } from './components/ui/Primitives';
import { ImportModal } from './components/ImportModal';
import { HomeWorkspace } from './features/home/HomeWorkspace';
import { DebriefWorkspace } from './features/debrief/DebriefWorkspace';
import { AnalysisWorkspace } from './features/analysis/AnalysisWorkspace';
import { PuzzlesWorkspace } from './features/puzzles/PuzzlesWorkspace';
import { OpeningsWorkspace } from './features/openings/OpeningsWorkspace';
import { EndgamesWorkspace } from './features/endgames/EndgamesWorkspace';
import { InsightsWorkspace } from './features/insights/InsightsWorkspace';
import { ToolsWorkspace } from './features/tools/ToolsWorkspace';

const NAV_ITEMS: Array<{
  id: WorkspaceMode;
  label: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'debrief', label: 'Debrief', icon: Layers },
  { id: 'analysis', label: 'Analysis', icon: Compass },
  { id: 'puzzles', label: 'Puzzles', icon: Sparkles },
  { id: 'openings', label: 'Openings', icon: GitBranch },
  { id: 'endgames', label: 'Endgames', icon: Swords },
  { id: 'insights', label: 'Insights', icon: Activity },
  { id: 'tools', label: 'Tools', icon: Wrench },
];

const SHORTCUTS = [
  { keys: '← / →', action: 'Previous / Next move' },
  { keys: 'Home / End', action: 'Jump to Start / End of line' },
  { keys: 'Space', action: 'Toggle live Stockfish engine' },
  { keys: 'F', action: 'Flip chessboard orientation' },
  { keys: 'Right-click', action: 'Highlight square or draw arrow' },
];

export function App() {
  const [mode, setMode] = useState<WorkspaceMode>('home');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [games, setGames] = useState<StoredGame[]>([]);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [puzzles, setPuzzles] = useState<BlunderPuzzle[]>([]);
  const [woodpecker, setWoodpecker] = useState<WoodpeckerState>(DEFAULT_WOODPECKER_STATE);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [driveStatus, setDriveStatus] = useState(() => getDriveSyncStatus());

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState<AnalysisProgress | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const autoAnalyzedIdsRef = useRef<Set<string>>(new Set());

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

  useEffect(() => {
    (async () => {
      try {
        const [storedPrefs, storedWp] = await Promise.all([
          loadPreferences(),
          loadWoodpeckerState(),
        ]);
        const normalizedPrefs: AppPreferences = {
          ...DEFAULT_PREFERENCES,
          ...storedPrefs,
          boardStyle: storedPrefs.boardStyle ?? 'slate',
        };
        setPrefs(normalizedPrefs);
        setWoodpecker(storedWp);
        document.documentElement.setAttribute('data-theme', normalizedPrefs.theme);
        document.documentElement.setAttribute('data-board', normalizedPrefs.boardStyle);

        const freshGames = buildSampleGames();
        const freshPuzzles = buildStarterPuzzles();
        let { games: loadedGames, puzzles: loadedPuzzles } = await migrateLegacySeeds(
          freshGames,
          freshPuzzles
        );

        const lzPayload = readCompressedShareHash();
        const hashPayload = readShareHash();
        const sharedRaw = lzPayload ?? hashPayload?.pgn ?? hashPayload?.fen;

        if (sharedRaw) {
          try {
            const isFen = /^([rnbqkpRNBQKP1-8]+\/){7}[rnbqkpRNBQKP1-8]+\s+[wb]/.test(
              sharedRaw.trim()
            );
            const parsed = isFen
              ? createGameFromFen(sharedRaw.trim(), 'Shared Position')
              : parsePgnToGame(sharedRaw.trim(), { source: 'manual' });
            loadedGames = [parsed, ...loadedGames];
            await saveGame(parsed);
            setMode('debrief');
            notify('Loaded shared study', parsed.openingName, 'emerald');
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
      if (patch.boardStyle) {
        document.documentElement.setAttribute('data-board', patch.boardStyle);
      }
      savePreferences(next).catch(() => undefined);
      return next;
    });
  }, []);

  const handleToggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme = prefs.theme === 'obsidian' ? 'graphite' : 'obsidian';
    triggerThemeWipe(e, nextTheme, (theme) => updatePrefs({ theme }));
  };

  const handleToggleBoardStyle = () => {
    const nextStyle = prefs.boardStyle === 'slate' ? 'walnut' : 'slate';
    updatePrefs({ boardStyle: nextStyle });
    notify(
      nextStyle === 'slate' ? 'Board: Classic Slate' : 'Board: Warm Walnut',
      'Applied across every workspace.',
      'neutral'
    );
  };

  const handleDriveSync = async () => {
    const res = await syncSnapshotToDrive({
      games,
      puzzles,
      woodpecker,
      prefs,
      updatedAt: Date.now(),
    });
    setDriveStatus(getDriveSyncStatus());
    notify(res.ok ? 'Synced to Drive' : 'Local Only', res.message, res.ok ? 'emerald' : 'neutral');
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
      setMode('debrief');
    }
  };

  const runDebriefAnalysis = useCallback(
    async (game: StoredGame, silent = false) => {
      if (analyzing) return;
      analysisAbortRef.current?.abort();
      const ac = new AbortController();
      analysisAbortRef.current = ac;
      setAnalyzing(true);
      setAnalysisProgress({
        currentPly: 0,
        totalPlies: game.moves.length,
        percent: 2,
        depth: 0,
        targetDepth: silent ? 10 : prefs.analysisDepth,
        status: 'Booting Stockfish WASM…',
      });

      try {
        const result = await analyzeFullGame({
          game,
          targetDepth: silent ? 10 : prefs.analysisDepth,
          engine: getSharedEngine(),
          signal: ac.signal,
          onProgress: (p) => setAnalysisProgress(p),
        });

        await saveGame(result.game);
        setGames((prev) =>
          prev.map((g) => (g.id === result.game.id ? result.game : g))
        );

        if (!silent && game.source !== 'sample' && result.puzzles.length > 0) {
          await savePuzzlesBatch(result.puzzles);
          setPuzzles((prev) => {
            const map = new Map(prev.map((p) => [p.id, p]));
            for (const pz of result.puzzles) map.set(pz.id, pz);
            return Array.from(map.values()).sort((a, b) => a.dueDate - b.dueDate);
          });
          notify(
            'Debrief complete',
            `${result.puzzles.length} puzzle${result.puzzles.length === 1 ? '' : 's'} added to queue.`,
            'emerald'
          );
        } else if (!silent) {
          notify('Debrief complete', 'Evaluation curve and move classifications updated.', 'emerald');
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError' && !silent) {
          notify(
            'Engine error',
            err instanceof Error ? err.message : 'Unable to complete debrief.',
            'crimson'
          );
        }
      } finally {
        setAnalyzing(false);
        setAnalysisProgress(null);
      }
    },
    [analyzing, prefs.analysisDepth, notify]
  );

  useEffect(() => {
    if (loading || mode !== 'debrief' || analyzing || !activeGame) return;
    if (activeGame.analyzed || activeGame.moves.length === 0) return;
    if (autoAnalyzedIdsRef.current.has(activeGame.id)) return;
    autoAnalyzedIdsRef.current.add(activeGame.id);
    runDebriefAnalysis(activeGame, true);
  }, [loading, mode, analyzing, activeGame, runDebriefAnalysis]);

  const handleAnalyzeActive = () => {
    if (!activeGame) return;
    runDebriefAnalysis(activeGame, false);
  };

  const handleCancelAnalysis = () => {
    analysisAbortRef.current?.abort();
    getSharedEngine().stop();
    setAnalyzing(false);
    setAnalysisProgress(null);
    notify('Debrief cancelled', 'Stopped Stockfish search.', 'neutral');
  };

  const handleSendToDebrief = async (game: StoredGame) => {
    await saveGame(game);
    setGames((prev) => [game, ...prev]);
    setActiveGameId(game.id);
    setMode('debrief');
    notify('Sent to Debrief', 'Ready for full accuracy evaluation.', 'emerald');
  };

  const handleOpenFeaturedGame = () => {
    const opera = games.find((g) => g.id === 'master-opera-1858') ?? games[0];
    if (opera) {
      setActiveGameId(opera.id);
      setMode('debrief');
    }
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
    notify('Archive cleared', 'All local games deleted.', 'amber');
  };

  const handleToggleBookmark = async (id: string) => {
    const target = games.find((g) => g.id === id);
    if (!target) return;
    const updated = { ...target, bookmarked: !target.bookmarked };
    await saveGame(updated);
    setGames((prev) => prev.map((g) => (g.id === id ? updated : g)));
    notify(updated.bookmarked ? 'Game bookmarked' : 'Bookmark removed', undefined, 'neutral');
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

  const handleUpdateWoodpecker = async (next: WoodpeckerState) => {
    setWoodpecker(next);
    await saveWoodpeckerState(next);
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
    notify('Queue reset', 'Restored classic master game puzzles.', 'amber');
  };

  const navigateTo = (next: WorkspaceMode) => {
    setMode(next);
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-[100svh] w-full overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Collapsible Left Sidebar Rail */}
      <motion.aside
        animate={{ width: sidebarCollapsed ? 72 : 236 }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        className="sticky top-0 hidden h-[100svh] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] lg:flex"
      >
        {/* Wordmark + Collapse toggle */}
        <div className="flex h-16 items-center justify-between border-b border-[var(--border-hairline)] px-3.5">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="flex min-w-0 items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-brass-border)] bg-[var(--accent-brass-soft)] shadow-inner">
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-[var(--accent-brass)]" fill="currentColor">
                <path d="M5 19h14v2H5v-2zm1.5-2.5L7.6 10h8.8l1.1 6.5h-11zM5 8V4h3v2h2.5V4h3v2H16V4h3v4H5z" />
              </svg>
            </div>
            {!sidebarCollapsed && (
              <span className="text-[15px] font-bold tracking-[0.06em]">
                <span className="text-[var(--text-primary)]">LUCENA</span>{' '}
                <span className="font-medium text-[var(--text-muted)]">LAB</span>
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation links — taller comfortable tactile rows */}
        <nav aria-label="Workspace navigation" className="flex flex-1 flex-col gap-1.5 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => navigateTo(item.id)}
                className={`relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] transition whitespace-nowrap shrink-0 ${
                  active
                    ? 'font-semibold text-[var(--text-primary)]'
                    : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/60 hover:text-[var(--text-primary)]'
                } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebarActivePill"
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                    className="absolute inset-0 rounded-xl border border-[var(--accent-brass-border)] bg-[var(--bg-elevated)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_6px_18px_-8px_rgba(0,0,0,0.65)]"
                  >
                    <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-[var(--accent-brass)]" />
                  </motion.span>
                )}
                <Icon
                  strokeWidth={active ? 2.25 : 1.9}
                  className={`relative z-10 h-[18px] w-[18px] shrink-0 ${
                    active ? 'text-[var(--accent-brass)]' : 'text-[var(--text-secondary)]'
                  }`}
                />
                {!sidebarCollapsed && <span className="relative z-10">{item.label}</span>}
                {!sidebarCollapsed && item.id === 'puzzles' && duePuzzleCount > 0 && (
                  <span className="font-mono-num relative z-10 ml-auto rounded-md bg-[var(--accent-brass-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-brass)]">
                    {duePuzzleCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Clean 2-Row Bottom Rail Footer */}
        <div className="space-y-2 border-t border-[var(--border-hairline)] p-3">
          {/* Row 1: Sync / Account status button */}
          <button
            type="button"
            onClick={handleDriveSync}
            title="Sync snapshot to Google Drive appdata"
            className={`btn-tactile flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap ${
              sidebarCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            <Cloud
              className={`h-4 w-4 shrink-0 ${
                driveStatus.connected ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-brass)]'
              }`}
            />
            {!sidebarCollapsed && (
              <span className="truncate text-[var(--text-primary)]">{driveStatus.label}</span>
            )}
          </button>

          {/* Row 2: Sleek Icon Bar — Theme, Shortcuts, Board Style */}
          <div
            className={`grid gap-1.5 ${
              sidebarCollapsed ? 'grid-cols-1' : 'grid-cols-3'
            }`}
          >
            <button
              type="button"
              onClick={handleToggleTheme}
              title={`Theme: ${prefs.theme === 'obsidian' ? 'Obsidian' : 'Graphite'} (click to switch)`}
              aria-label="Toggle theme"
              className="btn-tactile inline-flex h-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent-brass)]"
            >
              {prefs.theme === 'obsidian' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleBoardStyle}
              title={`Board: ${prefs.boardStyle === 'slate' ? 'Classic Slate' : 'Warm Walnut'} (click to switch)`}
              aria-label="Toggle board style"
              className="btn-tactile inline-flex h-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent-brass)]"
            >
              <Grid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard shortcuts"
              aria-label="Keyboard shortcuts"
              className="btn-tactile inline-flex h-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--accent-brass)]"
            >
              <Keyboard className="h-4 w-4" />
            </button>
          </div>
        </div>
      </motion.aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile/Tablet Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)]/95 px-3 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-primary)]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold tracking-[0.06em]">
              <span className="text-[var(--text-primary)]">LUCENA</span>{' '}
              <span className="font-medium text-[var(--text-muted)]">LAB</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleBoardStyle}
              aria-label="Toggle board style"
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)]"
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Toggle monochrome theme"
              onClick={handleToggleTheme}
              className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)]"
            >
              {prefs.theme === 'obsidian' ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </header>

        {/* Active workspace viewport */}
        <main className="mx-auto flex w-full min-w-0 max-w-[1440px] flex-1 flex-col px-3.5 py-4 sm:px-6 lg:py-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
            >
              {mode === 'home' && (
                <HomeWorkspace
                  games={games}
                  puzzles={puzzles}
                  woodpecker={woodpecker}
                  onNavigate={navigateTo}
                  onImported={handleImported}
                  onOpenFeaturedGame={handleOpenFeaturedGame}
                  onNotify={notify}
                />
              )}

              {mode === 'debrief' && (
                <DebriefWorkspace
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
                  onJumpToPuzzles={() => navigateTo('puzzles')}
                  duePuzzleCount={duePuzzleCount}
                />
              )}

              {mode === 'analysis' && (
                <AnalysisWorkspace
                  prefs={prefs}
                  onSendToDebrief={handleSendToDebrief}
                  onNotify={notify}
                />
              )}

              {mode === 'puzzles' && (
                <PuzzlesWorkspace
                  puzzles={puzzles}
                  woodpecker={woodpecker}
                  prefs={prefs}
                  onRatePuzzle={handleRatePuzzle}
                  onUpdateWoodpecker={handleUpdateWoodpecker}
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

              {mode === 'insights' && (
                <InsightsWorkspace games={games} onNotify={notify} />
              )}

              {mode === 'tools' && (
                <ToolsWorkspace
                  prefs={prefs}
                  onUpdatePrefs={updatePrefs}
                  onNotify={notify}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="border-t border-[var(--border-hairline)] px-4 py-2.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
          Lucena Lab · Independent tool, not affiliated with Chess.com or Lichess.
        </footer>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-[250px] flex-col border-r border-[var(--border-strong)] bg-[var(--bg-sidebar)] p-3"
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <span className="text-sm font-bold tracking-[0.06em]">
                  <span className="text-[var(--text-primary)]">LUCENA</span>{' '}
                  <span className="font-medium text-[var(--text-muted)]">LAB</span>
                </span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex flex-1 flex-col gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] ${
                        active
                          ? 'border border-[var(--accent-brass-border)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]'
                          : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-[var(--accent-brass)]' : ''}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Keyboard Shortcuts Modal */}
      <AnimatePresence>
        {shortcutsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            onClick={() => setShortcutsOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              className="card-sculpted w-full max-w-[360px] rounded-2xl p-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Keyboard Shortcuts
                </h2>
                <button
                  type="button"
                  onClick={() => setShortcutsOpen(false)}
                  className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2.5">
                {SHORTCUTS.map((s) => (
                  <div key={s.keys} className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">{s.action}</span>
                    <kbd className="font-mono-num rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-brass)]">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
