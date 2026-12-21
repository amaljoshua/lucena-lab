import React from 'react';

interface PieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  className?: string;
}

/**
 * Classic solid, filled, shaded Staunton SVG chess piece set (inspired by cburnett / Wikimedia GPLv2+ proportions).
 * White pieces: crisp ivory (#F7F3EA) with dark espresso stroke (#1D1B18).
 * Black pieces: deep charcoal/espresso (#1F1E1C) with bright warm specular highlight strokes (#ECE6DA)
 * so every silhouette pops cleanly even at miniature card sizes.
 */
export const ChessPieceSvg: React.FC<PieceProps> = ({ type, color, className = 'w-full h-full' }) => {
  const isWhite = color === 'w';
  const fill = isWhite ? '#F7F3EA' : '#1F1E1C';
  const stroke = isWhite ? '#1D1B18' : '#141312';
  const hi = isWhite ? '#1D1B18' : '#DDD6C9';
  const shade = isWhite ? '#DCD3C2' : '#32302B';

  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      aria-hidden="true"
      shapeRendering="geometricPrecision"
      style={{
        filter: isWhite
          ? 'drop-shadow(0 1px 1px rgba(0,0,0,0.28))'
          : 'drop-shadow(0 1px 1.2px rgba(0,0,0,0.38))',
      }}
    >
      {type === 'p' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill={fill}
          />
          <path
            d="M15.5 36.5h14c-1.2-4.5-3.8-7.4-7-8.2-3.2.8-5.8 3.7-7 8.2z"
            fill={shade}
            stroke="none"
            opacity="0.55"
          />
          <path d="M13 39h19" stroke={isWhite ? '#B8AEA0' : '#4D4942'} strokeWidth="1.1" fill="none" />
          {!isWhite && (
            <path d="M19.8 11.4a3 3 0 0 1 2.7-1.4" stroke={hi} strokeWidth="1.15" fill="none" opacity="0.7" />
          )}
        </g>
      )}

      {type === 'r' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" fill={fill} />
          <path d="M34 14l-3 3H14l-3-3" fill={fill} />
          <path d="M31 17v12.5H14V17" fill={fill} />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" fill={fill} />
          <path d="M14.8 17.8h15.4v10.8H14.8z" fill={shade} stroke="none" opacity="0.4" />
          <path d="M11 14h23" fill="none" stroke={hi} strokeWidth="1.2" opacity={isWhite ? 0.85 : 0.78} />
          <path d="M14 17h17" fill="none" stroke={hi} strokeWidth="1.1" opacity={isWhite ? 0.7 : 0.65} />
          <path d="M14 29.5h17" fill="none" stroke={hi} strokeWidth="1.1" opacity={isWhite ? 0.7 : 0.65} />
          <path d="M12 32h21" fill="none" stroke={hi} strokeWidth="1.1" opacity={isWhite ? 0.7 : 0.65} />
          <path d="M9 36h27" fill="none" stroke={hi} strokeWidth="1.1" opacity={isWhite ? 0.6 : 0.55} />
        </g>
      )}

      {type === 'n' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"
            fill={fill}
          />
          <path
            d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"
            fill={fill}
          />
          <path d="M24.5 11.5c8.4 1.4 12.2 8.2 12 26.5h-4.5c.3-14.5-2.5-22.5-7.5-26.5z" fill={shade} stroke="none" opacity="0.45" />
          <circle cx="9.2" cy="25.5" r="0.7" fill={hi} stroke={hi} strokeWidth="0.6" />
          <path d="M15 15.5a0.5 1.5 30 1 1-.86-.5 0.5 1.5 30 1 1 .86.5z" fill={hi} stroke={hi} strokeWidth="0.7" />
          <path
            d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34s-5.79-6.64-9.19-7.16l-.51-.1z"
            fill={hi}
            stroke="none"
            opacity={isWhite ? 0.16 : 0.72}
          />
          <path d="M13 38.5h24" stroke={hi} strokeWidth="1.1" fill="none" opacity={isWhite ? 0.3 : 0.6} />
        </g>
      )}

      {type === 'b' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"
            fill={fill}
          />
          <path
            d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"
            fill={fill}
          />
          <circle cx="22.5" cy="8" r="2.5" fill={fill} />
          <path
            d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"
            fill="none"
            stroke={hi}
            strokeWidth="1.45"
          />
        </g>
      )}

      {type === 'q' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2" fill={fill} />
          <circle cx="14" cy="9" r="2" fill={fill} />
          <circle cx="22.5" cy="8" r="2" fill={fill} />
          <circle cx="31" cy="9" r="2" fill={fill} />
          <circle cx="39" cy="12" r="2" fill={fill} />
          <path
            d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"
            fill={fill}
          />
          <path
            d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"
            fill={fill}
          />
          <path
            d="M11 29a35 35 1 0 1 23 0M12.5 31.5h20M11.5 34.5a35 35 1 0 0 22 0M10.5 37.5a35 35 1 0 0 24 0"
            fill="none"
            stroke={hi}
            strokeWidth="1.2"
          />
        </g>
      )}

      {type === 'k' && (
        <g stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.63V6M20 8h5" fill="none" stroke={isWhite ? stroke : '#DDD6C9'} strokeWidth="1.8" />
          <path
            d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
            fill={fill}
          />
          <path
            d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
            fill={fill}
          />
          <path
            d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"
            fill="none"
            stroke={hi}
            strokeWidth="1.25"
          />
        </g>
      )}
    </svg>
  );
};
