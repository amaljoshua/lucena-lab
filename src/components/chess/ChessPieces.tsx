import React from 'react';

interface PieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  className?: string;
}

/**
 * Bespoke geometric monochrome chess pieces crafted exclusively for Lucena Lab.
 * Uses theme CSS custom properties so pieces adapt seamlessly across Obsidian & Graphite Studio.
 */
export const ChessPieceSvg: React.FC<PieceProps> = ({ type, color, className = 'w-full h-full' }) => {
  const fill = color === 'w' ? 'var(--piece-white-fill)' : 'var(--piece-black-fill)';
  const stroke = color === 'w' ? 'var(--piece-white-stroke)' : 'var(--piece-black-stroke)';
  const detail = color === 'w' ? 'var(--piece-white-detail)' : 'var(--piece-black-detail)';
  const sw = color === 'w' ? 1.5 : 1.7;

  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      aria-hidden="true"
      shapeRendering="geometricPrecision"
    >
      {type === 'p' && (
        <g>
          <path
            d="M14 40h20v2.5a1 1 0 0 1-1 1H15a1 1 0 0 1-1-1V40z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M17.5 39.5c.8-4.5 2.4-9.8 3-13.5h7c.6 3.7 2.2 9 3 13.5h-13z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <rect
            x="18"
            y="22.5"
            width="12"
            height="3.5"
            rx="1.75"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
          />
          <circle cx="24" cy="15.5" r="6.5" fill={fill} stroke={stroke} strokeWidth={sw} />
          <path
            d="M20.5 14a4 4 0 0 1 3.5-2"
            stroke={detail}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.4"
          />
        </g>
      )}

      {type === 'r' && (
        <g>
          <path
            d="M11 40h26v2.5a1 1 0 0 1-1 1H12a1 1 0 0 1-1-1V40z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M14 39.5l1.8-18h16.4l1.8 18H14z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M12.5 21.5L11 16h26l-1.5 5.5h-23z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M11 16V9h5.2v3.8h4.9V9h5.8v3.8h4.9V9H37v7H11z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <line x1="16" y1="26" x2="32" y2="26" stroke={detail} strokeWidth="1.2" opacity="0.45" />
          <line x1="15.5" y1="35" x2="32.5" y2="35" stroke={detail} strokeWidth="1.2" opacity="0.45" />
        </g>
      )}

      {type === 'n' && (
        <g>
          <path
            d="M12 40h24v2.5a1 1 0 0 1-1 1H13a1 1 0 0 1-1-1V40z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M15.5 39.5c0-6 2.5-10.5 6-14l-5.5 2.3-4.2-1.2-1.8-3.5 5.8-6.8 3.2-6.3 2.8 2.6c4.2.5 8.5 2.7 11.4 7.4 2.4 3.8 3.3 9.2 3.3 19.5h-21z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M21 12.6c4 1 8.5 4.8 10.5 11.5 1 3.3 1.4 7.5 1.4 13"
            fill="none"
            stroke={detail}
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.48"
          />
          <circle cx="18.2" cy="18.2" r="1.3" fill={detail} />
        </g>
      )}

      {type === 'b' && (
        <g>
          <path
            d="M12 40h24v2.5a1 1 0 0 1-1 1H13a1 1 0 0 1-1-1V40z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M16 39.5c.8-2.6 2-5.4 3-7.5h10c1 2.1 2.2 4.9 3 7.5H16z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M17.5 32c-2.8-3.8-2.8-9.2.6-14.2 1.8-2.6 3.7-4.4 5.9-5.8 2.2 1.4 4.1 3.2 5.9 5.8 3.4 5 3.4 10.4.6 14.2h-13z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <circle cx="24" cy="9" r="3" fill={fill} stroke={stroke} strokeWidth={sw} />
          <path d="M24 19v7M20.5 22.5h7" stroke={detail} strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}

      {type === 'q' && (
        <g>
          <path
            d="M11 40h26v2.5a1 1 0 0 1-1 1H12a1 1 0 0 1-1-1V40z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M14.5 39.5l-4-19.5 7 7 6.5-14 6.5 14 7-7-4 19.5h-19z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <circle cx="9.5" cy="17.5" r="2.3" fill={fill} stroke={stroke} strokeWidth={sw} />
          <circle cx="17.5" cy="12.5" r="2.3" fill={fill} stroke={stroke} strokeWidth={sw} />
          <circle cx="24" cy="10" r="2.6" fill={fill} stroke={stroke} strokeWidth={sw} />
          <circle cx="30.5" cy="12.5" r="2.3" fill={fill} stroke={stroke} strokeWidth={sw} />
          <circle cx="38.5" cy="17.5" r="2.3" fill={fill} stroke={stroke} strokeWidth={sw} />
          <path d="M15.5 34.5h17" stroke={detail} strokeWidth="1.3" strokeLinecap="round" opacity="0.5" />
          <path d="M16.5 31h15" stroke={detail} strokeWidth="1.1" strokeLinecap="round" opacity="0.4" />
        </g>
      )}

      {type === 'k' && (
        <g>
          <path
            d="M24 6v7M20.5 9.2h7"
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M11 40h26v2.5a1 1 0 0 1-1 1H12a1 1 0 0 1-1-1V40z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M14.5 39.5c-2.6-5.5-5.6-12.5-3.2-17.8 1.9-4.1 6.7-5.1 10-2.1L24 22l2.7-2.4c3.3-3 8.1-2 10 2.1 2.4 5.3-.6 12.3-3.2 17.8h-19z"
            fill={fill}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path d="M24 14v21" stroke={detail} strokeWidth="1.2" opacity="0.4" />
          <path d="M15 34.5h18" stroke={detail} strokeWidth="1.3" strokeLinecap="round" opacity="0.5" />
        </g>
      )}
    </svg>
  );
};
