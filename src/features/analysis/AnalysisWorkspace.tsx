import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol } from 'chess.js';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Edit3,
  Eraser,
  FileText,
  FlipVertical2,
  Link2,
  RotateCcw,
  Send,
  Swords,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type {
  AppPreferences,
  BoardArrow,
  EngineLine,
  EvalScore,
  PlayerColor,
  StoredGame,
} from '../../types/chess';
import { ChessBoard } from '../../components/chess/ChessBoard';
import { ChessPieceSvg } from '../../components/chess/ChessPieces';
import { EvalBar } from '../../components/chess/EvalBar';
import { SquashToggle } from '../../components/ui/Primitives';
import {
  type AnalysisTreeNode,
  loadAnalysisState,
  saveAnalysisState,
} from '../../db/storage';
import { getSharedEngine } from '../../engine/stockfishWorker';
import { formatEval } from '../../lib/evalMath';
import { createShareLink } from '../../lib/edgeClient';
import { parsePgnToGame } from '../../lib/pgnParser';
import { buildSampleGames } from '../../data/samples';
import { playMoveSound } from '../../lib/sound';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function makeRoot(fen = START_FEN): AnalysisTreeNode {
  return {
    id: 'root',
    parentId: null,
    ply: 0,
    san: '',
    uci: '',
    from: '',
    to: '',
    fen,
    children: [],
  };
}

function findNode(root: AnalysisTreeNode, id: string): AnalysisTreeNode | null {
  if (root.id === id) return root;
  for (const ch of root.children) {
    const found = findNode(ch, id);
    if (found) return found;
  }
  return null;
}

function pathToNode(root: AnalysisTreeNode, targetId: string): AnalysisTreeNode[] {
  if (root.id === targetId) return [root];
  for (const ch of root.children) {
    const sub = pathToNode(ch, targetId);
    if (sub.length > 0) return [root, ...sub];
  }
  return [];
}

function cloneTree(node: AnalysisTreeNode): AnalysisTreeNode {
  return { ...node, children: node.children.map(cloneTree) };
}

function promoteChildToMainline(root: AnalysisTreeNode, nodeId: string): AnalysisTreeNode {
  const copy = cloneTree(root);
  const walk = (curr: AnalysisTreeNode): boolean => {
    const idx = curr.children.findIndex((c) => c.id === nodeId);
    if (idx > 0) {
      const [picked] = curr.children.splice(idx, 1);
      curr.children.unshift(picked);
      return true;
    }
    return curr.children.some(walk);
  };
  walk(copy);
  return copy;
}

function deleteSubtree(root: AnalysisTreeNode, nodeId: string): AnalysisTreeNode {
  const copy = cloneTree(root);
  const walk = (curr: AnalysisTreeNode): boolean => {
    const idx = curr.children.findIndex((c) => c.id === nodeId);
    if (idx !== -1) {
      curr.children.splice(idx, 1);
      return true;
    }
    return curr.children.some(walk);
  };
  walk(copy);
  return copy;
}

function buildPgnFromMainline(root: AnalysisTreeNode): string {
  const chess = new Chess(root.fen);
  let curr = root;
  while (curr.children.length > 0) {
    curr = curr.children[0];
    try {
      chess.move(curr.san);
    } catch {
      break;
    }
  }
  return chess.pgn();
}

function fenToGrid(fen: string): Array<Array<{ type: PieceSymbol; color: PlayerColor } | null>> {
  const placement = fen.split(' ')[0] ?? '';
  const rows = placement.split('/');
  const grid: Array<Array<{ type: PieceSymbol; color: PlayerColor } | null>> = [];
  for (let r = 0; r < 8; r++) {
    const rowArr: Array<{ type: PieceSymbol; color: PlayerColor } | null> = [];
    const src = rows[r] ?? '8';
    for (const ch of src) {
      if (/\d/.test(ch)) {
        const empty = Number(ch);
        for (let k = 0; k < empty; k++) rowArr.push(null);
      } else {
        const isWhite = ch === ch.toUpperCase();
        rowArr.push({ type: ch.toLowerCase() as PieceSymbol, color: isWhite ? 'w' : 'b' });
      }
    }
    while (rowArr.length < 8) rowArr.push(null);
    grid.push(rowArr.slice(0, 8));
  }
  return grid;
}

function gridToFen(
  grid: Array<Array<{ type: PieceSymbol; color: PlayerColor } | null>>,
  turn: PlayerColor,
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean }
): string {
  const rows = grid.map((row) => {
    let out = '';
    let empty = 0;
    for (const cell of row) {
      if (!cell) {
        empty++;
      } else {
        if (empty > 0) {
          out += String(empty);
          empty = 0;
        }
        out += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
      }
    }
    if (empty > 0) out += String(empty);
    return out;
  });
  const castleStr =
    `${castling.K ? 'K' : ''}${castling.Q ? 'Q' : ''}${castling.k ? 'k' : ''}${castling.q ? 'q' : ''}` || '-';
  return `${rows.join('/')} ${turn} ${castleStr} - 0 1`;
}

interface AnalysisWorkspaceProps {
  prefs: AppPreferences;
  onSendToDebrief: (game: StoredGame) => void;
  onNotify: (title: string, description?: string, tone?: 'neutral' | 'emerald' | 'amber' | 'crimson') => void;
}

export const AnalysisWorkspace: React.FC<AnalysisWorkspaceProps> = ({
  prefs,
  onSendToDebrief,
  onNotify,
}) => {
  const [root, setRoot] = useState<AnalysisTreeNode>(() => makeRoot(START_FEN));
  const [activeNodeId, setActiveNodeId] = useState<string>('root');
  const [hydrated, setHydrated] = useState(false);

  const [engineOn, setEngineOn] = useState(true);
  const [multiPv, setMultiPv] = useState<1 | 2 | 3>(3);
  const [depth, setDepth] = useState(14);
  const [showArrows, setShowArrows] = useState(true);
  const [orientation, setOrientation] = useState<PlayerColor>('w');
  const [lines, setLines] = useState<EngineLine[]>([]);
  const [practiceMode, setPracticeMode] = useState(false);
  const [practiceThinking, setPracticeThinking] = useState(false);

  // Loaders & Board Editor state
  const [panelMode, setPanelMode] = useState<'none' | 'fen' | 'pgn' | 'editor'>('none');
  const [fenInput, setFenInput] = useState(START_FEN);
  const [pgnInput, setPgnInput] = useState('');

  // Editor state
  const [editorGrid, setEditorGrid] = useState(() => fenToGrid(START_FEN));
  const [editorTurn, setEditorTurn] = useState<PlayerColor>('w');
  const [editorCastling, setEditorCastling] = useState({ K: true, Q: true, k: true, q: true });
  const [selectedBrush, setSelectedBrush] = useState<
    { type: PieceSymbol; color: PlayerColor } | 'erase'
  >({ type: 'q', color: 'w' });

  const abortRef = useRef<AbortController | null>(null);

  // Hydrate saved freeform analysis state from IndexedDB
  useEffect(() => {
    let active = true;
    loadAnalysisState().then((saved) => {
      if (!active) return;
      if (saved && saved.root) {
        setRoot(saved.root);
        setActiveNodeId(findNode(saved.root, saved.activeNodeId) ? saved.activeNodeId : 'root');
        setMultiPv(saved.multiPv ?? 3);
        setDepth(saved.depth ?? 14);
        setEngineOn(saved.engineOn ?? true);
        setShowArrows(saved.showArrows ?? true);
        setOrientation(saved.orientation ?? 'w');
        setFenInput(saved.startFen ?? START_FEN);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Auto-persist tree & settings on change
  useEffect(() => {
    if (!hydrated) return;
    saveAnalysisState({
      startFen: root.fen,
      root,
      activeNodeId,
      multiPv,
      depth,
      engineOn,
      showArrows,
      orientation,
    });
  }, [hydrated, root, activeNodeId, multiPv, depth, engineOn, showArrows, orientation]);

  const activeNode = useMemo(() => findNode(root, activeNodeId) ?? root, [root, activeNodeId]);
  const activePath = useMemo(() => pathToNode(root, activeNode.id), [root, activeNode.id]);

  // Run Stockfish live analysis on active position
  useEffect(() => {
    abortRef.current?.abort();
    if (!engineOn || panelMode === 'editor') {
      setLines([]);
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    setLines([]);
    getSharedEngine()
      .evaluatePosition({
        fen: activeNode.fen,
        depth,
        multiPv,
        signal: ac.signal,
        onUpdate: (next) => {
          if (!ac.signal.aborted) setLines(next);
        },
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [engineOn, activeNode.fen, depth, multiPv, panelMode]);

  const evalScore: EvalScore = useMemo(() => {
    if (!lines[0]) return { cp: 0, depth: 0 };
    return {
      cp: lines[0].cp,
      mate: lines[0].mate,
      depth: lines[0].depth,
      bestMoveUci: lines[0].pvUci[0],
      pv: lines[0].pvUci,
    };
  }, [lines]);

  const arrows: BoardArrow[] = useMemo(() => {
    if (!engineOn || !showArrows || lines.length === 0) return [];
    const out: BoardArrow[] = [];
    lines.slice(0, multiPv).forEach((ln, idx) => {
      const uci = ln.pvUci[0];
      if (!uci || uci.length < 4) return;
      out.push({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        color: idx === 0 ? 'emerald' : 'zinc',
      });
    });
    return out;
  }, [engineOn, showArrows, lines, multiPv]);

  // Append move to tree (creates a sideline branch if another child already exists)
  const playMoveOnTree = useCallback(
    async (
      mv: { from: string; to: string; promotion?: string },
      allowBotReply = true
    ) => {
      const chess = new Chess(activeNode.fen);
      let moved = null;
      try {
        moved = chess.move(mv);
      } catch {
        return;
      }
      if (!moved) return;

      const uci = `${moved.from}${moved.to}${moved.promotion ?? ''}`;
      const existing = activeNode.children.find((c) => c.uci === uci);

      let nextNodeId: string;
      let nextFen = chess.fen();

      if (existing) {
        nextNodeId = existing.id;
        setActiveNodeId(existing.id);
      } else {
        const newNode: AnalysisTreeNode = {
          id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          parentId: activeNode.id,
          ply: activeNode.ply + 1,
          san: moved.san,
          uci,
          from: moved.from,
          to: moved.to,
          promotion: moved.promotion,
          fen: nextFen,
          children: [],
        };
        nextNodeId = newNode.id;
        setRoot((prev) => {
          const copy = cloneTree(prev);
          const parent = findNode(copy, activeNode.id);
          if (parent) parent.children.push(newNode);
          return copy;
        });
        setActiveNodeId(newNode.id);
      }

      playMoveSound(
        chess.inCheck() ? 'check' : moved.captured ? 'capture' : 'move',
        prefs.soundEnabled
      );

      // Practice from Here: Stockfish responds automatically
      if (practiceMode && allowBotReply && !chess.isGameOver()) {
        setPracticeThinking(true);
        const replyUci = await getSharedEngine().findBestMove(nextFen, 11, 600);
        setPracticeThinking(false);
        if (replyUci && replyUci.length >= 4) {
          const c2 = new Chess(nextFen);
          try {
            const replyMoved = c2.move({
              from: replyUci.slice(0, 2),
              to: replyUci.slice(2, 4),
              promotion: replyUci[4],
            });
            if (replyMoved) {
              const rUci = `${replyMoved.from}${replyMoved.to}${replyMoved.promotion ?? ''}`;
              const botNode: AnalysisTreeNode = {
                id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                parentId: nextNodeId,
                ply: activeNode.ply + 2,
                san: replyMoved.san,
                uci: rUci,
                from: replyMoved.from,
                to: replyMoved.to,
                promotion: replyMoved.promotion,
                fen: c2.fen(),
                children: [],
              };
              setRoot((prev) => {
                const copy = cloneTree(prev);
                const parent = findNode(copy, nextNodeId);
                if (parent && !parent.children.some((x) => x.uci === rUci)) {
                  parent.children.push(botNode);
                }
                return copy;
              });
              setActiveNodeId(botNode.id);
              playMoveSound(
                c2.inCheck() ? 'check' : replyMoved.captured ? 'capture' : 'move',
                prefs.soundEnabled
              );
            }
          } catch {
            // ignore illegal bot move
          }
        }
      }
    },
    [activeNode, prefs.soundEnabled, practiceMode]
  );

  // Play a move directly from a Stockfish PV line
  const playPvMove = (uci: string) => {
    if (!uci || uci.length < 4) return;
    playMoveOnTree(
      { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] },
      false
    );
  };

  // Navigation helpers
  const goStart = useCallback(() => setActiveNodeId('root'), []);
  const goPrev = useCallback(() => {
    if (activeNode.parentId) setActiveNodeId(activeNode.parentId);
  }, [activeNode.parentId]);
  const goNext = useCallback(() => {
    if (activeNode.children[0]) setActiveNodeId(activeNode.children[0].id);
  }, [activeNode.children]);
  const goEnd = useCallback(() => {
    let curr = activeNode;
    while (curr.children[0]) curr = curr.children[0];
    setActiveNodeId(curr.id);
  }, [activeNode]);

  const handleReset = () => {
    const fresh = makeRoot(START_FEN);
    setRoot(fresh);
    setActiveNodeId('root');
    setFenInput(START_FEN);
    setPracticeMode(false);
    onNotify('Board reset', 'Ready at the starting position.', 'neutral');
  };

  // Keyboard shortcuts: Home, ←, →, End, F (flip), Space (engine)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (panelMode === 'editor') return;

      if (e.key === 'Home') {
        e.preventDefault();
        goStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        goEnd();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === ' ') {
        e.preventDefault();
        setEngineOn((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goStart, goEnd, goPrev, goNext, panelMode]);

  const handleLoadFen = () => {
    try {
      const c = new Chess(fenInput.trim());
      const fresh = makeRoot(c.fen());
      setRoot(fresh);
      setActiveNodeId('root');
      setPanelMode('none');
      onNotify('Position loaded', 'Live analysis ready.', 'emerald');
    } catch {
      onNotify('Invalid FEN', 'Check piece placement and active color.', 'crimson');
    }
  };

  const handleLoadPgn = () => {
    try {
      const parsed = parsePgnToGame(pgnInput.trim(), { source: 'manual' });
      const fresh = makeRoot(parsed.startFen);
      let curr = fresh;
      for (const m of parsed.moves) {
        const node: AnalysisTreeNode = {
          id: `n-${m.ply}-${Math.random().toString(36).slice(2, 6)}`,
          parentId: curr.id,
          ply: m.ply,
          san: m.san,
          uci: m.uci,
          from: m.from,
          to: m.to,
          promotion: m.promotion,
          fen: m.fenAfter,
          children: [],
        };
        curr.children.push(node);
        curr = node;
      }
      setRoot(fresh);
      setActiveNodeId(curr.id);
      setPanelMode('none');
      setPgnInput('');
      onNotify('PGN loaded', `${parsed.moves.length} plies added to Analysis.`, 'emerald');
    } catch {
      onNotify('Invalid PGN', 'Could not parse the pasted PGN text.', 'crimson');
    }
  };

  const openEditor = () => {
    const parts = activeNode.fen.split(' ');
    setEditorGrid(fenToGrid(activeNode.fen));
    setEditorTurn((parts[1] as PlayerColor) === 'b' ? 'b' : 'w');
    const cStr = parts[2] ?? '';
    setEditorCastling({
      K: cStr.includes('K'),
      Q: cStr.includes('Q'),
      k: cStr.includes('k'),
      q: cStr.includes('q'),
    });
    setPanelMode((m) => (m === 'editor' ? 'none' : 'editor'));
  };

  const applyEditorPosition = () => {
    const nextFen = gridToFen(editorGrid, editorTurn, editorCastling);
    try {
      const c = new Chess(nextFen);
      const fresh = makeRoot(c.fen());
      setRoot(fresh);
      setActiveNodeId('root');
      setFenInput(c.fen());
      setPanelMode('none');
      onNotify('Position updated', 'Returned to live analysis.', 'emerald');
    } catch {
      onNotify(
        'Illegal position',
        'Ensure both kings are on the board and not in invalid check.',
        'crimson'
      );
    }
  };

  const handleSendToDebrief = () => {
    const pgn = buildPgnFromMainline(root);
    if (!pgn.trim()) {
      onNotify('Play a few moves first', 'Debrief needs a move line to evaluate.', 'amber');
      return;
    }
    try {
      const game = parsePgnToGame(pgn, {
        id: `analysis-${Date.now()}`,
        source: 'manual',
        openingNameOverride: 'Live Analysis Session',
      });
      game.white = 'White';
      game.black = 'Black';
      onSendToDebrief(game);
    } catch {
      onNotify('Could not export line', 'Try copying the FEN instead.', 'crimson');
    }
  };

  // Recursive inline branching move renderer
  const renderBranch = (node: AnalysisTreeNode, isMainline = true): React.ReactNode => {
    const rows: React.ReactNode[] = [];
    let curr: AnalysisTreeNode | null = node;
    let first = true;

    while (curr) {
      const n: AnalysisTreeNode = curr;
      const isActive = activeNodeId === n.id;
      const isWhite = n.ply % 2 === 1;
      const moveNum = Math.ceil(n.ply / 2);

      rows.push(
        <span key={n.id} className="inline-flex items-center gap-0.5">
          {(isWhite || first) && (
            <span className="font-mono-num text-[11px] font-medium text-[var(--text-muted)]">
              {moveNum}
              {isWhite ? '.' : '...'}
            </span>
          )}
          <button
            type="button"
            onClick={() => setActiveNodeId(n.id)}
            className={`font-mono-num rounded px-1.5 py-0.5 text-xs font-medium transition whitespace-nowrap ${
              isActive
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] ring-1 ring-[var(--accent-emerald)]'
                : isMainline
                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            {n.san}
          </button>
          {!isMainline && first && (
            <span className="inline-flex items-center gap-0.5">
              <button
                type="button"
                title="Promote variation to mainline"
                onClick={() => setRoot((prev) => promoteChildToMainline(prev, n.id))}
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-emerald)]"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Delete variation"
                onClick={() => {
                  const parentId = n.parentId ?? 'root';
                  setRoot((prev) => deleteSubtree(prev, n.id));
                  setActiveNodeId(parentId);
                }}
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-crimson)]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          )}
        </span>
      );

      // Render sideline branches (children[1..]) immediately after the mainline child starts
      if (n.children.length > 1) {
        const sidelines = n.children.slice(1);
        rows.push(
          <div
            key={`var-${n.id}`}
            className="my-1 ml-3 flex flex-wrap items-center gap-x-1 gap-y-1 border-l border-[var(--border-strong)] pl-2.5"
          >
            {sidelines.map((sub: AnalysisTreeNode) => (
              <React.Fragment key={sub.id}>
                <span className="text-[10px] font-medium text-[var(--text-muted)]">(</span>
                {renderBranch(sub, false)}
                <span className="text-[10px] font-medium text-[var(--text-muted)]">)</span>
              </React.Fragment>
            ))}
          </div>
        );
      }

      curr = n.children[0] ?? null;
      first = false;
    }

    return rows;
  };

  const statusText = useMemo(() => {
    try {
      const c = new Chess(activeNode.fen);
      if (c.isCheckmate()) return `Checkmate · ${c.turn() === 'w' ? 'Black' : 'White'} wins`;
      if (c.isStalemate()) return 'Stalemate · Draw';
      if (c.isDraw()) return 'Draw';
      if (c.inCheck()) return `${c.turn() === 'w' ? 'White' : 'Black'} in check`;
      return `${c.turn() === 'w' ? 'White' : 'Black'} to move`;
    } catch {
      return 'Custom position';
    }
  }, [activeNode.fen]);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-3">
      {/* Compact non-blocking utility toolbar */}
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPanelMode((m) => (m === 'fen' ? 'none' : 'fen'))}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              panelMode === 'fen'
                ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Load FEN
          </button>
          <button
            type="button"
            onClick={() => setPanelMode((m) => (m === 'pgn' ? 'none' : 'pgn'))}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              panelMode === 'pgn'
                ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Load PGN
          </button>
          <button
            type="button"
            onClick={openEditor}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
              panelMode === 'editor'
                ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit Position
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <SquashToggle
            active={practiceMode}
            onClick={() => setPracticeMode((v) => !v)}
            label={practiceThinking ? 'Thinking…' : 'Practice vs Engine'}
            icon={<Swords className="h-3.5 w-3.5" />}
          />
          <button
            type="button"
            onClick={handleSendToDebrief}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--text-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--bg-canvas)] transition hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Send to Debrief
          </button>
        </div>
      </div>

      {/* Expandable Load FEN / Load PGN drawers */}
      <AnimatePresence initial={false}>
        {panelMode === 'fen' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
              <input
                type="text"
                value={fenInput}
                onChange={(e) => setFenInput(e.target.value)}
                placeholder="Paste FEN string…"
                className="font-mono-num min-w-[200px] flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={handleLoadFen}
                className="rounded-lg bg-[var(--text-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-canvas)] whitespace-nowrap shrink-0"
              >
                Apply FEN
              </button>
            </div>
          </motion.div>
        )}

        {panelMode === 'pgn' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
              <textarea
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                rows={3}
                placeholder="Paste PGN moves to load into the branching variation tree…"
                className="font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)]"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const txt = await navigator.clipboard.readText();
                      if (txt.trim()) setPgnInput(txt);
                    } catch {
                      onNotify('Clipboard unavailable', 'Paste directly into the box.', 'amber');
                    }
                  }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  Paste Clipboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sample = buildSampleGames()[0];
                    if (sample) setPgnInput(sample.pgn);
                  }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  Try Sample Game
                </button>
                <button
                  type="button"
                  onClick={handleLoadPgn}
                  className="rounded-lg bg-[var(--text-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--bg-canvas)] whitespace-nowrap shrink-0"
                >
                  Apply PGN
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main two-column workspace */}
      <div className="grid min-h-0 w-full min-w-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* Left: Board / Editor + Eval Bar + Transport */}
        <div className="flex min-h-0 w-full min-w-0 flex-col items-center gap-2.5">
          <div className="flex w-full max-w-[660px] items-center justify-between gap-2 px-1">
            <span className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
              {panelMode === 'editor' ? 'Board Editor Mode' : statusText}
            </span>
            <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
              {engineOn ? `${formatEval(evalScore)} · d${evalScore.depth}` : 'Engine paused'}
            </span>
          </div>

          <div className="flex w-full max-w-[660px] items-stretch gap-2.5">
            {panelMode !== 'editor' && (
              <EvalBar
                score={engineOn ? evalScore : undefined}
                orientation={orientation}
                className="hidden sm:flex"
              />
            )}

            <div className="w-full min-w-0 flex-1">
              {panelMode === 'editor' ? (
                <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--board-frame)] p-1.5 shadow-card">
                  <div className="grid aspect-square w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-lg">
                    {RANKS.map((_, rIdx) =>
                      FILES.map((__, cIdx) => {
                        const row = orientation === 'w' ? rIdx : 7 - rIdx;
                        const col = orientation === 'w' ? cIdx : 7 - cIdx;
                        const cell = editorGrid[row][col];
                        const isLight = (row + col) % 2 === 0;
                        return (
                          <button
                            key={`${row}-${col}`}
                            type="button"
                            onClick={() => {
                              setEditorGrid((prev) => {
                                const next = prev.map((r) => [...r]);
                                next[row][col] = selectedBrush === 'erase' ? null : selectedBrush;
                                return next;
                              });
                            }}
                            style={{
                              backgroundColor: isLight
                                ? 'var(--board-light)'
                                : 'var(--board-dark)',
                            }}
                            className="flex items-center justify-center transition hover:opacity-85"
                          >
                            {cell && (
                              <div className="h-[82%] w-[82%]">
                                <ChessPieceSvg type={cell.type} color={cell.color} />
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <ChessBoard
                  fen={activeNode.fen}
                  orientation={orientation}
                  lastMove={
                    activeNode.from && activeNode.to
                      ? { from: activeNode.from, to: activeNode.to }
                      : null
                  }
                  arrows={arrows}
                  onMove={(mv) => playMoveOnTree(mv, true)}
                />
              )}
            </div>
          </div>

          {/* Transport bar */}
          <div className="flex w-full max-w-[660px] flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Start (Home)"
                aria-label="Start position"
                onClick={goStart}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Previous move (←)"
                aria-label="Previous move"
                onClick={goPrev}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Undo last move"
                aria-label="Undo"
                onClick={goPrev}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Next move (→)"
                aria-label="Next move"
                onClick={goNext}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="End of line (End)"
                aria-label="End of line"
                onClick={goEnd}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <SquashToggle
                active={showArrows}
                onClick={() => setShowArrows((v) => !v)}
                label="Arrows"
              />
              <SquashToggle
                active={orientation === 'b'}
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                label="Flip"
                icon={<FlipVertical2 className="h-3.5 w-3.5" />}
                title="Flip board (F)"
              />
              <button
                type="button"
                onClick={handleReset}
                title="Reset to starting position"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* Right: Board Editor Palette OR Live Engine + Branching Tree + Utilities */}
        <div className="flex min-h-0 w-full min-w-0 flex-col gap-3">
          {panelMode === 'editor' ? (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 shadow-card">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Position Editor
              </h3>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Pick a piece or eraser, then tap squares to set up any position.
              </p>

              {/* White & Black Piece Palette */}
              {(['w', 'b'] as const).map((color) => (
                <div key={color} className="grid grid-cols-6 gap-1.5">
                  {(['k', 'q', 'r', 'b', 'n', 'p'] as const).map((type) => {
                    const active =
                      selectedBrush !== 'erase' &&
                      selectedBrush.color === color &&
                      selectedBrush.type === type;
                    return (
                      <button
                        key={`${color}${type}`}
                        type="button"
                        onClick={() => setSelectedBrush({ type, color })}
                        className={`aspect-square rounded-lg border p-1 transition ${
                          active
                            ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <ChessPieceSvg type={type} color={color} />
                      </button>
                    );
                  })}
                </div>
              ))}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedBrush('erase')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    selectedBrush === 'erase'
                      ? 'border-[var(--accent-crimson)] bg-[var(--accent-crimson-soft)] text-[var(--accent-crimson)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Erase
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditorGrid(Array.from({ length: 8 }, () => Array(8).fill(null)))
                  }
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  Clear Board
                </button>
                <button
                  type="button"
                  onClick={() => setEditorGrid(fenToGrid(START_FEN))}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  Start Setup
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-[var(--border-hairline)] pt-3 text-xs">
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                    Side to move
                  </p>
                  <div className="flex gap-1.5">
                    {(['w', 'b'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setEditorTurn(t)}
                        className={`flex-1 rounded-lg border py-1.5 font-medium ${
                          editorTurn === t
                            ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {t === 'w' ? 'White' : 'Black'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                    Castling rights
                  </p>
                  <div className="grid grid-cols-4 gap-1">
                    {(['K', 'Q', 'k', 'q'] as const).map((flag) => (
                      <button
                        key={flag}
                        type="button"
                        onClick={() =>
                          setEditorCastling((c) => ({ ...c, [flag]: !c[flag] }))
                        }
                        className={`font-mono-num rounded-lg border py-1.5 font-semibold ${
                          editorCastling[flag]
                            ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                        }`}
                      >
                        {flag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={applyEditorPosition}
                className="w-full rounded-lg bg-[var(--text-primary)] py-2 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90"
              >
                Analyze This Position
              </button>
            </div>
          ) : (
            <>
              {/* Live Stockfish Engine Panel */}
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SquashToggle
                      active={engineOn}
                      onClick={() => setEngineOn((v) => !v)}
                      label={engineOn ? 'Engine On' : 'Engine Off'}
                      icon={<Cpu className="h-3.5 w-3.5" />}
                      title="Toggle Stockfish (Space)"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
                      {([1, 2, 3] as const).map((pv) => (
                        <button
                          key={pv}
                          type="button"
                          onClick={() => setMultiPv(pv)}
                          className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                            multiPv === pv
                              ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {pv} PV
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Search depth slider */}
                <div className="mt-3 flex items-center justify-between gap-3 text-[11px]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Target Depth
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={20}
                    value={depth}
                    onChange={(e) => setDepth(Number(e.target.value))}
                    className="flex-1 accent-[var(--accent-emerald)]"
                  />
                  <span className="font-mono-num w-8 text-right font-semibold text-[var(--text-primary)]">
                    {depth}
                  </span>
                </div>

                {/* Clickable PV lines */}
                <div className="mt-3 space-y-1.5">
                  {engineOn && lines.length > 0 ? (
                    lines.slice(0, multiPv).map((line) => (
                      <div
                        key={line.multipv}
                        className="flex items-start gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs"
                      >
                        <span className="font-mono-num w-12 shrink-0 font-semibold text-[var(--accent-emerald)]">
                          {formatEval(line)}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-wrap gap-1">
                          {line.pvSan.slice(0, 6).map((san, idx) => (
                            <button
                              key={`${line.multipv}-${idx}`}
                              type="button"
                              onClick={() => playPvMove(line.pvUci[idx])}
                              className="font-mono-num rounded px-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            >
                              {san}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="py-3 text-center text-xs font-medium text-[var(--text-muted)]">
                      {engineOn ? 'Calculating top candidate lines…' : 'Press Space to resume engine.'}
                    </p>
                  )}
                </div>
              </div>

              {/* Branching Move Tree */}
              <div className="relative flex min-h-[240px] flex-1 flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Variation Tree
                  </span>
                  <span className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                    Ply {activeNode.ply}
                    {activePath.length > 1 ? ` · ${activeNode.san}` : ' · Start'}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto px-3.5 pb-10 pt-3">
                  {root.children.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
                      {renderBranch(root.children[0], true)}
                      {root.children.length > 1 && (
                        <div className="mt-1.5 w-full space-y-1 border-l border-[var(--border-strong)] pl-2.5">
                          {root.children.slice(1).map((alt) => (
                            <div key={alt.id} className="flex flex-wrap items-center gap-1">
                              {renderBranch(alt, false)}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs font-medium text-[var(--text-muted)]">
                      Click or drag any piece to begin building your analysis tree. Play alternative moves from any earlier ply to create sideline branches.
                    </p>
                  )}
                </div>
                <div className="fade-bottom-surface pointer-events-none absolute inset-x-0 bottom-0 h-8" />
              </div>

              {/* Quick export utilities */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(activeNode.fen);
                    onNotify('Copied FEN', activeNode.fen.slice(0, 38) + '…', 'emerald');
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  <Copy className="h-3 w-3" />
                  Copy FEN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pgn = buildPgnFromMainline(root);
                    navigator.clipboard?.writeText(pgn || activeNode.fen);
                    onNotify('Copied PGN', 'Mainline copied to clipboard.', 'emerald');
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  <FileText className="h-3 w-3" />
                  Copy PGN
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const pgn = buildPgnFromMainline(root);
                    const res = await createShareLink({
                      title: 'Lucena Lab Analysis',
                      pgnOrFen: pgn.trim() || activeNode.fen,
                    });
                    navigator.clipboard?.writeText(res.url);
                    onNotify(
                      res.mode === 'short' ? 'Short link copied' : 'Compressed URL copied',
                      res.mode === 'short'
                        ? 'Stored in shared edge cache.'
                        : 'Encoded via lz-string hash (offline-safe).',
                      'emerald'
                    );
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  <Link2 className="h-3 w-3" />
                  Share URL
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
