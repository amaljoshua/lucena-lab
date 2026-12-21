import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import { Bookmark, Heart, X } from 'lucide-react';
import type { ThemeId, ToastItem } from '../../types/chess';

/* ============================================================================
 * 1. Magnetic Button — primary CTAs pull subtly toward pointer
 * ============================================================================ */
export const MagneticButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    strength?: number;
  }
> = ({ children, className = '', strength = 0.22, onMouseMove, onMouseLeave, ...rest }) => {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 320, damping: 22, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 320, damping: 22, mass: 0.4 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - (rect.left + rect.width / 2)) * strength);
    y.set((e.clientY - (rect.top + rect.height / 2)) * strength);
    onMouseMove?.(e);
  };

  const handleLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    x.set(0);
    y.set(0);
    onMouseLeave?.(e);
  };

  return (
    <motion.button
      style={{ x: sx, y: sy }}
      whileTap={{ scale: 0.96 }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`whitespace-nowrap shrink-0 ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </motion.button>
  );
};

/* ============================================================================
 * 2. Toggle Squash — tactile squash & stretch on switches and icon toggles
 * ============================================================================ */
export const SquashToggle: React.FC<{
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: React.ReactNode;
  title?: string;
  className?: string;
}> = ({ active, onClick, label, icon, title, className = '' }) => {
  const [pulse, setPulse] = useState(0);
  return (
    <motion.button
      type="button"
      title={title ?? label}
      aria-pressed={active}
      onClick={() => {
        setPulse((p) => p + 1);
        onClick();
      }}
      key={pulse}
      initial={{ scaleX: 1.09, scaleY: 0.89 }}
      animate={{ scaleX: 1, scaleY: 1 }}
      transition={{ type: 'spring', stiffness: 520, damping: 18 }}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
        active
          ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
      } ${className}`}
    >
      {icon}
      <span>{label}</span>
    </motion.button>
  );
};

/* ============================================================================
 * 3. Hold to Confirm — 1.2s press-and-hold radial fill ring
 * ============================================================================ */
export const HoldConfirmButton: React.FC<{
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  durationMs?: number;
  className?: string;
  icon?: React.ReactNode;
}> = ({
  label,
  confirmLabel = 'Hold…',
  onConfirm,
  durationMs = 1200,
  className = '',
  icon,
}) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setHolding(false);
    setProgress(0);
  };

  const start = () => {
    setHolding(true);
    startRef.current = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - startRef.current) / durationMs);
      setProgress(p);
      if (p >= 1) {
        stop();
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => () => stop(), []);

  const circumference = 2 * Math.PI * 8;

  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      className={`relative inline-flex items-center gap-2 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--accent-crimson)] transition hover:bg-[var(--accent-crimson-soft)] whitespace-nowrap shrink-0 select-none ${className}`}
    >
      <svg viewBox="0 0 20 20" className="h-4 w-4 -rotate-90 shrink-0">
        <circle
          cx="10"
          cy="10"
          r="8"
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="2"
        />
        <circle
          cx="10"
          cy="10"
          r="8"
          fill="none"
          stroke="var(--accent-crimson)"
          strokeWidth="2"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          strokeLinecap="round"
        />
      </svg>
      {icon}
      <span>{holding ? confirmLabel : label}</span>
    </button>
  );
};

/* ============================================================================
 * 4. Button to Progress — morphs CTA in-place into live progress bar
 * ============================================================================ */
export const MorphProgressButton: React.FC<{
  busy: boolean;
  progressPercent: number;
  label: string;
  busyLabel: string;
  onStart: () => void;
  onCancel: () => void;
  icon?: React.ReactNode;
}> = ({ busy, progressPercent, label, busyLabel, onStart, onCancel, icon }) => {
  return (
    <motion.div
      layout
      className="relative inline-flex min-w-[168px] items-center overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
    >
      {busy ? (
        <div className="relative flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium">
          <motion.div
            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--accent-emerald-soft)]"
            animate={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
            transition={{ ease: [0.22, 1, 0.36, 1], duration: 0.25 }}
          />
          <span className="font-mono-num relative z-10 truncate text-[var(--accent-emerald)]">
            {busyLabel}
          </span>
          <button
            type="button"
            onClick={onCancel}
            className="relative z-10 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
        </div>
      ) : (
        <MagneticButton
          type="button"
          onClick={onStart}
          className="inline-flex w-full items-center justify-center gap-1.5 bg-[var(--text-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--bg-canvas)] transition hover:opacity-90"
        >
          {icon}
          <span>{label}</span>
        </MagneticButton>
      )}
    </motion.div>
  );
};

/* ============================================================================
 * 5. Number Odometer — rolls numbers smoothly on change
 * ============================================================================ */
export const OdometerNumber: React.FC<{
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
}> = ({ value, decimals = 0, suffix = '', prefix = '', className = '' }) => {
  const spring = useSpring(value, { stiffness: 140, damping: 24, mass: 0.6 });
  const display = useTransform(spring, (v) => `${prefix}${v.toFixed(decimals)}${suffix}`);
  const [text, setText] = useState(`${prefix}${value.toFixed(decimals)}${suffix}`);

  useEffect(() => {
    spring.set(value);
  }, [value, spring]);

  useEffect(() => {
    const unsub = display.on('change', (v) => setText(v));
    return () => unsub();
  }, [display]);

  return <span className={`font-mono-num ${className}`}>{text}</span>;
};

/* ============================================================================
 * 6. Text Decode — monospace character scramble resolve for ECO names & verdicts
 * ============================================================================ */
const DECODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789·';

export const TextDecode: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => {
  const [shown, setShown] = useState(text);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setShown(text);
      return;
    }

    let frame = 0;
    const totalFrames = Math.min(18, Math.max(8, Math.floor(text.length * 0.6)));
    let timer: number;

    const step = () => {
      frame++;
      const reveal = Math.floor((frame / totalFrames) * text.length);
      let out = '';
      for (let i = 0; i < text.length; i++) {
        if (i < reveal || text[i] === ' ') {
          out += text[i];
        } else {
          out += DECODE_CHARS[(i * 7 + frame * 3) % DECODE_CHARS.length];
        }
      }
      setShown(out);
      if (frame < totalFrames) {
        timer = window.setTimeout(step, 26);
      } else {
        setShown(text);
      }
    };

    step();
    return () => window.clearTimeout(timer);
  }, [text]);

  return <span className={className}>{shown}</span>;
};

/* ============================================================================
 * 7. Liquid Heart / Bookmark — smooth liquid fill animation
 * ============================================================================ */
export const LiquidBookmark: React.FC<{
  active: boolean;
  onClick: () => void;
  variant?: 'bookmark' | 'heart';
  title?: string;
}> = ({ active, onClick, variant = 'bookmark', title = 'Bookmark game' }) => {
  const Icon = variant === 'heart' ? Heart : Bookmark;
  return (
    <motion.button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      whileTap={{ scale: 0.82 }}
      className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
    >
      <motion.span
        animate={{
          scale: active ? [1, 1.28, 1] : 1,
          color: active ? 'var(--accent-emerald)' : 'var(--text-secondary)',
        }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <Icon className="h-4 w-4" fill={active ? 'currentColor' : 'none'} />
      </motion.span>
    </motion.button>
  );
};

/* ============================================================================
 * 8. Checkmark Draw — crisp SVG stroke-drawn checkmark
 * ============================================================================ */
export const CheckmarkDraw: React.FC<{ size?: number; className?: string }> = ({
  size = 44,
  className = '',
}) => (
  <svg
    viewBox="0 0 48 48"
    width={size}
    height={size}
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <motion.circle
      cx="24"
      cy="24"
      r="20"
      stroke="var(--accent-emerald)"
      strokeWidth="2.2"
      initial={{ pathLength: 0, opacity: 0.3 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    />
    <motion.path
      d="M15 24.5l6 6 12-13"
      stroke="var(--accent-emerald)"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.35, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
    />
  </svg>
);

/* ============================================================================
 * 9. Origin-Aware Menu — dropdown scales outward from clicked trigger corner
 * ============================================================================ */
export const OriginMenu: React.FC<{
  open: boolean;
  onClose: () => void;
  origin?: 'top-right' | 'top-left' | 'bottom-right';
  children: React.ReactNode;
}> = ({ open, onClose, origin = 'top-right', children }) => {
  const originClass =
    origin === 'top-left'
      ? 'left-0 top-full mt-2 origin-top-left'
      : origin === 'bottom-right'
        ? 'right-0 bottom-full mb-2 origin-bottom-right'
        : 'right-0 top-full mt-2 origin-top-right';

  return (
    <AnimatePresence>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -4 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
            className={`absolute z-50 min-w-[196px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-card ${originClass}`}
          >
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
 * 10. Toast Stack — depth-stacked notifications bottom-right
 * ============================================================================ */
export const ToastStack: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[320px] max-w-[calc(100vw-2rem)] flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.slice(-4).map((t) => {
          const accent =
            t.tone === 'emerald'
              ? 'var(--accent-emerald)'
              : t.tone === 'amber'
                ? 'var(--accent-amber)'
                : t.tone === 'crimson'
                  ? 'var(--accent-crimson)'
                  : 'var(--border-strong)';
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 20, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 36, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="pointer-events-auto flex items-start justify-between gap-3 rounded-xl border bg-[var(--bg-elevated)] px-3.5 py-2.5 shadow-card"
              style={{ borderColor: accent }}
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {t.title}
                </p>
                {t.description && (
                  <p className="mt-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    {t.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => onDismiss(t.id)}
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

/* ============================================================================
 * 11. Swipe Row — drag/swipe left to reveal quick actions + delete collapse
 * ============================================================================ */
export const SwipeRow: React.FC<{
  children: React.ReactNode;
  actions: React.ReactNode;
}> = ({ children, actions }) => {
  const [revealed, setRevealed] = useState(false);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.22 } }}
      className="relative overflow-hidden rounded-xl"
    >
      <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-1.5">
        {actions}
      </div>
      <motion.div
        drag="x"
        dragConstraints={{ left: -116, right: 0 }}
        dragElastic={0.1}
        animate={{ x: revealed ? -116 : 0 }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -48 || info.velocity.x < -250) setRevealed(true);
          else setRevealed(false);
        }}
        className="relative z-10 bg-[var(--bg-surface)]"
      >
        {children}
      </motion.div>
    </motion.div>
  );
};

/* ============================================================================
 * 12. Avatar Fan-Out — stacked opponent initials fan out on hover
 * ============================================================================ */
export const AvatarFanOut: React.FC<{ names: string[] }> = ({ names }) => {
  const unique = Array.from(new Set(names)).slice(0, 4);
  if (unique.length === 0) return null;

  return (
    <div className="group inline-flex items-center">
      {unique.map((name, i) => (
        <span
          key={name}
          title={name}
          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--bg-surface)] bg-[var(--bg-elevated)] font-mono-num text-[10px] font-semibold text-[var(--text-primary)] transition-transform duration-200 ease-out"
          style={{
            marginLeft: i === 0 ? 0 : -8,
            zIndex: unique.length - i,
            transform: 'translateX(0px)',
          }}
        >
          <span className="transition-transform duration-200 group-hover:translate-x-[calc(var(--i)*4px)]" style={{ ['--i' as string]: i }}>
            {name.slice(0, 2).toUpperCase()}
          </span>
        </span>
      ))}
    </div>
  );
};

/* ============================================================================
 * 13. Dark Mode Circular Wipe Hook — expands clip-path from toggle button
 * ============================================================================ */
export function triggerThemeWipe(
  event: React.MouseEvent<HTMLElement>,
  nextTheme: ThemeId,
  applyTheme: (theme: ThemeId) => void
) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };

  if (doc.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const transition = doc.startViewTransition(() => {
      document.documentElement.setAttribute('data-theme', nextTheme);
      applyTheme(nextTheme);
    });
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 480,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    }).catch(() => undefined);
  } else {
    document.documentElement.setAttribute('data-theme', nextTheme);
    applyTheme(nextTheme);
  }
}

/* ============================================================================
 * 14. Skeleton Handoff — smooth shimmer placeholder while API fetches
 * ============================================================================ */
export const AnalyzerSkeleton: React.FC = () => (
  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
    <div className="skeleton-shimmer aspect-square max-h-[68svh] w-full rounded-xl" />
    <div className="flex flex-col gap-3">
      <div className="skeleton-shimmer h-24 rounded-xl" />
      <div className="skeleton-shimmer h-16 rounded-xl" />
      <div className="skeleton-shimmer h-72 rounded-xl" />
    </div>
  </div>
);
