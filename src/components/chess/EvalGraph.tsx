import React, { useMemo, useState } from 'react';
import type { AnalyzedMove } from '../../types/chess';
import { formatClock, formatEval, scoreToWinPercent } from '../../lib/evalMath';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  currentPly: number;
  onSelectPly: (ply: number) => void;
  height?: number;
}

export const EvalGraph: React.FC<EvalGraphProps> = ({
  moves,
  currentPly,
  onSelectPly,
  height = 88,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 400;

  const points = useMemo(() => {
    const out: Array<{
      ply: number;
      win: number;
      x: number;
      y: number;
      move?: AnalyzedMove;
    }> = [];
    const total = Math.max(1, moves.length);
    out.push({
      ply: 0,
      win: 50,
      x: 0,
      y: height / 2,
    });
    moves.forEach((m, i) => {
      const win = m.evalAfter ? scoreToWinPercent(m.evalAfter, 'w') : 50;
      const x = ((i + 1) / total) * width;
      const y = ((100 - win) / 100) * (height - 10) + 5;
      out.push({ ply: m.ply, win, x, y, move: m });
    });
    return out;
  }, [moves, height]);

  const pathD = useMemo(() => {
    if (points.length === 0) return '';
    return points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }, [points]);

  const areaD = useMemo(() => {
    if (points.length === 0) return '';
    const last = points[points.length - 1];
    return `${pathD} L ${last.x.toFixed(1)} ${height} L 0 ${height} Z`;
  }, [pathD, points, height]);

  const activePoint = points[Math.min(currentPly, points.length - 1)] ?? points[0];
  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  const handlePointer = (e: React.MouseEvent<SVGSVGElement>, click: boolean) => {
    if (points.length <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(rel * (points.length - 1));
    setHoverIdx(idx);
    if (click) onSelectPly(points[idx].ply);
  };

  return (
    <div className="relative rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="label-crisp text-[var(--text-secondary)]">Evaluation curve</span>
        <span className="font-mono-num text-[var(--text-primary)]">
          {hovered?.move
            ? `${hovered.move.moveNumber}${hovered.move.color === 'w' ? '.' : '...'} ${hovered.move.san} · ${formatEval(hovered.move.evalAfter)}${hovered.move.clockRemaining !== undefined ? ` · ${formatClock(hovered.move.clockRemaining)}` : ''}`
            : activePoint?.move
              ? `${activePoint.move.moveNumber}${activePoint.move.color === 'w' ? '.' : '...'} ${activePoint.move.san} · ${formatEval(activePoint.move.evalAfter)}`
              : 'Start'}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full cursor-pointer overflow-visible"
        style={{ height }}
        preserveAspectRatio="none"
        onMouseMove={(e) => handlePointer(e, false)}
        onMouseLeave={() => setHoverIdx(null)}
        onClick={(e) => handlePointer(e, true)}
      >
        <defs>
          <linearGradient id="evalAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--text-primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--text-primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Equality baseline */}
        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        {/* Area & curve */}
        <path d={areaD} fill="url(#evalAreaFill)" />
        <path
          d={pathD}
          fill="none"
          stroke="var(--text-primary)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />

        {/* Mistake / Blunder markers */}
        {points.map((p) => {
          const cls = p.move?.classification;
          if (cls !== 'blunder' && cls !== 'mistake') return null;
          return (
            <circle
              key={`dot-${p.ply}`}
              cx={p.x}
              cy={p.y}
              r={cls === 'blunder' ? 3.8 : 2.8}
              fill={cls === 'blunder' ? 'var(--accent-crimson)' : 'var(--accent-amber)'}
              stroke="var(--bg-surface)"
              strokeWidth="1"
            />
          );
        })}

        {/* Active ply indicator */}
        {activePoint && (
          <g>
            <line
              x1={activePoint.x}
              y1="0"
              x2={activePoint.x}
              y2={height}
              stroke="var(--accent-emerald)"
              strokeWidth="1.4"
              opacity="0.7"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.2"
              fill="var(--accent-emerald)"
              stroke="var(--bg-surface)"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* Hover hairline */}
        {hovered && (
          <line
            x1={hovered.x}
            y1="0"
            x2={hovered.x}
            y2={height}
            stroke="var(--text-secondary)"
            strokeWidth="1"
            opacity="0.5"
          />
        )}
      </svg>
    </div>
  );
};
