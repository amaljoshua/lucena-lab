import React, { useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { AnimatePresence, motion } from 'framer-motion';
import type { BoardArrow, PlayerColor } from '../../types/chess';
import { ChessPieceSvg } from './ChessPieces';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareToGrid(sq: string, orientation: PlayerColor): { col: number; row: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  if (orientation === 'w') return { col: fileIdx, row: rankIdx };
  return { col: 7 - fileIdx, row: 7 - rankIdx };
}

function gridToSquare(col: number, row: number, orientation: PlayerColor): Square | null {
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const f = orientation === 'w' ? FILES[col] : FILES[7 - col];
  const r = orientation === 'w' ? RANKS[row] : RANKS[7 - row];
  return `${f}${r}` as Square;
}

interface FloatingBadge {
  square: string;
  label: string;
  tone?: 'brass' | 'crimson' | 'emerald';
}

interface ChessBoardProps {
  fen: string;
  orientation?: PlayerColor;
  lastMove?: { from: string; to: string } | null;
  arrows?: BoardArrow[];
  interactive?: boolean;
  onMove?: (move: { from: string; to: string; promotion?: string }) => boolean | void | Promise<void>;
  showCoords?: boolean;
  highlightColor?: 'emerald' | 'amber' | 'crimson' | null;
  floatingBadge?: FloatingBadge | null;
  compactFrame?: boolean;
  className?: string;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'w',
  lastMove,
  arrows = [],
  interactive = true,
  onMove,
  showCoords = true,
  highlightColor = null,
  floatingBadge = null,
  compactFrame = false,
  className = '',
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<Set<string>>(new Set());
  const rightDragStartRef = useRef<Square | null>(null);

  const [drag, setDrag] = useState<{
    from: Square;
    piece: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' };
    x: number;
    y: number;
    tilt: number;
  } | null>(null);
  const lastDragXRef = useRef<{ x: number; t: number }>({ x: 0, t: 0 });

  const [pendingPromo, setPendingPromo] = useState<{
    from: Square;
    to: Square;
    color: PlayerColor;
  } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSq || !interactive) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSq, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSq, interactive]);

  const inCheckSq = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === 'k' && p.color === turn) {
          return `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [chess]);

  const squares = useMemo(() => {
    const out: Array<{
      sq: Square;
      col: number;
      row: number;
      isLight: boolean;
      piece: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' } | null;
    }> = [];
    const board = chess.board();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = gridToSquare(col, row, orientation)!;
        const fileIdx = FILES.indexOf(sq[0]);
        const rankIdx = RANKS.indexOf(sq[1]);
        const piece = board[rankIdx][fileIdx];
        out.push({
          sq,
          col,
          row,
          isLight: (fileIdx + rankIdx) % 2 === 0,
          piece: piece ? { type: piece.type, color: piece.color } : null,
        });
      }
    }
    return out;
  }, [chess, orientation]);

  const pointToSquare = (clientX: number, clientY: number): Square | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return gridToSquare(col, row, orientation);
  };

  const commitMove = (from: Square, to: Square) => {
    if (!onMove || !interactive) return;
    const moves = chess.moves({ square: from, verbose: true });
    const match = moves.filter((m) => m.to === to);
    if (match.length === 0) return;
    if (match.some((m) => m.promotion)) {
      const piece = chess.get(from);
      if (piece) {
        setPendingPromo({ from, to, color: piece.color as PlayerColor });
        setSelectedSq(null);
        return;
      }
    }
    onMove({ from, to });
    setSelectedSq(null);
    setUserArrows([]);
    setUserHighlights(new Set());
  };

  const handlePointerDown = (
    e: React.PointerEvent,
    sq: Square,
    piece: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' } | null
  ) => {
    if (e.button === 2) {
      e.preventDefault();
      rightDragStartRef.current = sq;
      return;
    }
    if (e.button !== 0 || !interactive) return;

    if (userArrows.length > 0 || userHighlights.size > 0) {
      setUserArrows([]);
      setUserHighlights(new Set());
    }

    if (selectedSq && selectedSq !== sq && legalTargets.has(sq)) {
      commitMove(selectedSq, sq);
      return;
    }

    if (piece && piece.color === chess.turn()) {
      setSelectedSq(sq);
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect) {
        lastDragXRef.current = { x: e.clientX, t: performance.now() };
        setDrag({
          from: sq,
          piece,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          tilt: 0,
        });
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }
    } else {
      setSelectedSq(null);
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    if (!drag || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const now = performance.now();
    const dt = Math.max(8, now - lastDragXRef.current.t);
    const vx = (e.clientX - lastDragXRef.current.x) / dt;
    const tilt = Math.max(-14, Math.min(14, vx * 14));
    lastDragXRef.current = { x: e.clientX, t: now };
    setDrag({
      ...drag,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      tilt,
    });
  };

  const handleBoardPointerUp = (e: React.PointerEvent) => {
    if (e.button === 2 && rightDragStartRef.current) {
      const start = rightDragStartRef.current;
      const end = pointToSquare(e.clientX, e.clientY);
      rightDragStartRef.current = null;
      if (end) {
        if (end === start) {
          setUserHighlights((prev) => {
            const next = new Set(prev);
            if (next.has(end)) next.delete(end);
            else next.add(end);
            return next;
          });
        } else {
          setUserArrows((prev) => {
            const exists = prev.some((a) => a.from === start && a.to === end);
            if (exists) return prev.filter((a) => !(a.from === start && a.to === end));
            return [...prev, { from: start, to: end, color: 'amber' }];
          });
        }
      }
      return;
    }

    if (drag) {
      const target = pointToSquare(e.clientX, e.clientY);
      const from = drag.from;
      setDrag(null);
      if (target && target !== from && legalTargets.has(target)) {
        commitMove(from, target);
      }
    }
  };

  const allArrows = useMemo(() => [...arrows, ...userArrows], [arrows, userArrows]);

  const arrowColorHex = (color: BoardArrow['color']) => {
    if (color === 'emerald') return '#22C55E';
    if (color === 'amber') return '#E5B54D';
    if (color === 'crimson') return '#EF4444';
    return '#94A3B8';
  };

  const badgeGrid = floatingBadge ? squareToGrid(floatingBadge.square, orientation) : null;

  return (
    <div
      className={`relative select-none rounded-2xl border border-[var(--border-hairline)] border-t-[var(--border-specular)] bg-[var(--board-frame)] shadow-card ${
        compactFrame ? 'p-1' : 'p-1.5'
      } ${className}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        ref={boardRef}
        className="relative aspect-square w-full overflow-hidden rounded-xl touch-none"
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <div className="grid h-full w-full grid-cols-8 grid-rows-8">
          {squares.map(({ sq, col, row, isLight, piece }) => {
            const isSelected = selectedSq === sq;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isTarget = legalTargets.has(sq);
            const isCapture = legalTargets.get(sq) === true;
            const isCheck = inCheckSq === sq;
            const isUserHl = userHighlights.has(sq);
            const isBeingDragged = drag?.from === sq;

            const lastMoveBg =
              highlightColor === 'crimson'
                ? 'rgba(239, 68, 68, 0.36)'
                : highlightColor === 'amber'
                  ? 'rgba(245, 158, 11, 0.38)'
                  : highlightColor === 'emerald'
                    ? 'rgba(34, 197, 94, 0.32)'
                    : isLight
                      ? 'var(--board-last-light)'
                      : 'var(--board-last-dark)';

            return (
              <div
                key={sq}
                role="button"
                tabIndex={-1}
                aria-label={`${sq}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}`}
                onPointerDown={(e) => handlePointerDown(e, sq, piece)}
                className={`relative flex items-center justify-center ${
                  interactive ? 'cursor-pointer' : 'cursor-default'
                }`}
                style={{
                  backgroundColor: isLight ? 'var(--board-light)' : 'var(--board-dark)',
                }}
              >
                {isLast && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: lastMoveBg }}
                  />
                )}

                {isUserHl && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: 'rgba(229, 181, 77, 0.42)' }}
                  />
                )}

                {isSelected && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      boxShadow: 'inset 0 0 0 2.5px var(--accent-brass)',
                      backgroundColor: 'rgba(229, 181, 77, 0.30)',
                    }}
                  />
                )}

                {isCheck && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(239,68,68,0.8) 0%, rgba(239,68,68,0.22) 65%, transparent 100%)',
                    }}
                  />
                )}

                {showCoords && col === 0 && (
                  <span
                    className="font-mono-num pointer-events-none absolute left-1 top-0.5 text-[10px] font-semibold leading-none"
                    style={{
                      color: isLight
                        ? 'var(--board-coord-on-light)'
                        : 'var(--board-coord-on-dark)',
                    }}
                  >
                    {sq[1]}
                  </span>
                )}
                {showCoords && row === 7 && (
                  <span
                    className="font-mono-num pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-semibold leading-none"
                    style={{
                      color: isLight
                        ? 'var(--board-coord-on-light)'
                        : 'var(--board-coord-on-dark)',
                    }}
                  >
                    {sq[0]}
                  </span>
                )}

                {isTarget && !isCapture && (
                  <div className="pointer-events-none h-3 w-3 rounded-full bg-[#14120B]/30 ring-1 ring-black/10" />
                )}
                {isTarget && isCapture && (
                  <div className="pointer-events-none absolute inset-1 rounded-full border-[3.5px] border-[#14120B]/35" />
                )}

                {piece && !isBeingDragged && (
                  <div className="relative z-10 h-[90%] w-[90%] transition-transform duration-150 hover:scale-[1.03]">
                    <ChessPieceSvg type={piece.type} color={piece.color} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* SVG Arrows overlay */}
        {allArrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          >
            <defs>
              {(['emerald', 'amber', 'crimson', 'zinc'] as const).map((c) => (
                <marker
                  key={c}
                  id={`arrow-head-${c}`}
                  markerWidth="4.5"
                  markerHeight="4.5"
                  refX="2.7"
                  refY="2.25"
                  orient="auto"
                >
                  <path d="M0,0 L4.5,2.25 L0,4.5 Z" fill={arrowColorHex(c)} opacity="0.94" />
                </marker>
              ))}
            </defs>
            {allArrows.map((arrow, idx) => {
              const from = squareToGrid(arrow.from, orientation);
              const to = squareToGrid(arrow.to, orientation);
              const x1 = from.col * 100 + 50;
              const y1 = from.row * 100 + 50;
              const x2 = to.col * 100 + 50;
              const y2 = to.row * 100 + 50;
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len = Math.hypot(dx, dy) || 1;
              const endX = x2 - (dx / len) * 20;
              const endY = y2 - (dy / len) * 20;
              return (
                <line
                  key={`${arrow.from}-${arrow.to}-${idx}`}
                  x1={x1}
                  y1={y1}
                  x2={endX}
                  y2={endY}
                  stroke={arrowColorHex(arrow.color)}
                  strokeWidth="13"
                  strokeLinecap="round"
                  opacity="0.86"
                  markerEnd={`url(#arrow-head-${arrow.color})`}
                />
              );
            })}
          </svg>
        )}

        {/* Optional Floating Move Badge (e.g. "M3" or "!!" on Daily Puzzle key square) */}
        {floatingBadge && badgeGrid && (
          <div
            className={`font-mono-num pointer-events-none absolute z-30 flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold shadow-md ring-1 ring-black/25 ${
              badgeGrid.row === 0 ? 'translate-y-0.5' : '-translate-y-1/3'
            } ${
              badgeGrid.col >= 6 ? '-translate-x-1/2' : 'translate-x-1/4'
            } ${
              floatingBadge.tone === 'crimson'
                ? 'bg-[var(--accent-crimson)] text-white'
                : floatingBadge.tone === 'emerald'
                  ? 'bg-[var(--accent-emerald)] text-[#0A160E]'
                  : 'bg-[var(--accent-brass)] text-[var(--accent-brass-ink)]'
            }`}
            style={{
              left: `${(badgeGrid.col + 0.5) * 12.5}%`,
              top: `${badgeGrid.row * 12.5}%`,
            }}
          >
            {floatingBadge.label}
          </div>
        )}

        {/* Dragged lifted piece with velocity tilt */}
        {drag && (
          <div
            className="pointer-events-none absolute z-30 h-[12.5%] w-[12.5%] -translate-x-1/2 -translate-y-1/2 shadow-piece-lifted"
            style={{
              left: drag.x,
              top: drag.y,
              transform: `translate(-50%, -50%) scale(1.12) rotate(${drag.tilt}deg)`,
              transition: 'transform 60ms linear',
            }}
          >
            <ChessPieceSvg type={drag.piece.type} color={drag.piece.color} />
          </div>
        )}

        {/* Promotion modal */}
        <AnimatePresence>
          {pendingPromo && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/65 backdrop-blur-xs"
              onClick={() => setPendingPromo(null)}
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="flex items-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2.5 shadow-card"
                onClick={(e) => e.stopPropagation()}
              >
                {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    onClick={() => {
                      onMove?.({
                        from: pendingPromo.from,
                        to: pendingPromo.to,
                        promotion: promo,
                      });
                      setPendingPromo(null);
                    }}
                    className="btn-tactile h-14 w-14 rounded-xl p-1.5 whitespace-nowrap shrink-0"
                  >
                    <ChessPieceSvg type={promo} color={pendingPromo.color} />
                  </button>
                ))}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

/**
 * Render a clean high-contrast PNG snapshot of any FEN position for sharing/download.
 */
export async function exportBoardSnapshotPng(params: {
  fen: string;
  title?: string;
  subtitle?: string;
  evalLabel?: string;
  orientation?: PlayerColor;
}): Promise<void> {
  const size = 960;
  const pad = 64;
  const boardSize = size - pad * 2;
  const sqSize = boardSize / 8;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size + 104;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#121210';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#F5F2EB';
  ctx.font = '700 28px Inter, system-ui, sans-serif';
  ctx.fillText(params.title || 'Lucena Lab Position', pad, 52);

  if (params.subtitle) {
    ctx.fillStyle = '#A8A399';
    ctx.font = '500 18px JetBrains Mono, monospace';
    ctx.fillText(params.subtitle, pad, 82);
  }

  if (params.evalLabel) {
    ctx.fillStyle = '#E5B54D';
    ctx.font = '700 24px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(params.evalLabel, size - pad, 56);
    ctx.textAlign = 'left';
  }

  const offsetY = 100;
  const orientation = params.orientation ?? 'w';
  const chess = new Chess(params.fen);
  const board = chess.board();

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = gridToSquare(c, r, orientation)!;
      const fi = FILES.indexOf(sq[0]);
      const ri = RANKS.indexOf(sq[1]);
      const isLight = (fi + ri) % 2 === 0;
      ctx.fillStyle = isLight ? '#D8DFE6' : '#6F859B';
      ctx.fillRect(pad + c * sqSize, offsetY + r * sqSize, sqSize, sqSize);

      const piece = board[ri][fi];
      if (piece) {
        const glyphs: Record<string, string> = {
          wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
          bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
        };
        const ch = glyphs[`${piece.color}${piece.type}`];
        ctx.font = `${Math.round(sqSize * 0.72)}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = piece.color === 'w' ? '#F7F3EA' : '#1F1E1C';
        ctx.strokeStyle = piece.color === 'w' ? '#1D1B18' : '#141312';
        ctx.lineWidth = 2;
        const cx = pad + c * sqSize + sqSize / 2;
        const cy = offsetY + r * sqSize + sqSize / 2 + 2;
        ctx.strokeText(ch, cx, cy);
        ctx.fillText(ch, cx, cy);
      }
    }
  }

  ctx.strokeStyle = 'rgba(229,181,77,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, offsetY, boardSize, boardSize);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#78736A';
  ctx.font = '500 15px JetBrains Mono, monospace';
  ctx.fillText('lucena lab · independent studio', size - pad, offsetY + boardSize + 36);

  const link = document.createElement('a');
  link.download = `lucena-lab-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
