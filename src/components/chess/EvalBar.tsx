import React from 'react';
import { motion } from 'framer-motion';
import type { EvalScore, PlayerColor } from '../../types/chess';
import { formatEval, scoreToWinPercent } from '../../lib/evalMath';

interface EvalBarProps {
  score?: EvalScore;
  orientation?: PlayerColor;
  className?: string;
}

export const EvalBar: React.FC<EvalBarProps> = ({
  score,
  orientation = 'w',
  className = '',
}) => {
  const whiteWin = score ? scoreToWinPercent(score, 'w') : 50;
  const label = formatEval(score);
  const whiteWinning = whiteWin >= 50;

  return (
    <div
      className={`relative flex w-7 shrink-0 flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--eval-black)] shadow-inner ${className}`}
      aria-label={`Engine evaluation ${label}`}
    >
      <motion.div
        className={`absolute left-0 right-0 bg-[var(--eval-white)] ${
          orientation === 'w' ? 'bottom-0' : 'top-0'
        }`}
        animate={{ height: `${whiteWin}%` }}
        transition={{ type: 'spring', stiffness: 180, damping: 24, mass: 0.7 }}
      />

      <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-px bg-[var(--accent-brass)]/55" />

      <span
        className={`font-mono-num pointer-events-none relative z-10 w-full px-0.5 text-center text-[10px] font-bold tracking-tight ${
          orientation === 'w'
            ? whiteWinning
              ? 'mt-auto pb-1.5 text-[#14120B]'
              : 'pt-1.5 text-[#F5F2EB]'
            : whiteWinning
              ? 'pt-1.5 text-[#14120B]'
              : 'mt-auto pb-1.5 text-[#F5F2EB]'
        }`}
      >
        {label.replace('+', '')}
      </span>
    </div>
  );
};
