import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';

/**
 * Normalize a FEN for shared opening position cache (drops half/fullmove counters).
 */
export function normalizeFenKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

export interface CachedEvalHit {
  depth: number;
  eval_cp: number | null;
  mate_in: number | null;
  best_uci: string;
  pv_json: string;
}

/**
 * Try reading a shared opening FEN eval from Cloudflare D1 edge cache.
 * Silently returns null when offline, unconfigured, or rate-limited (e.g. Error 1027).
 */
export async function fetchEdgeEvalCache(fen: string, ply: number): Promise<CachedEvalHit | null> {
  if (ply > 20 || typeof fetch === 'undefined') return null;
  try {
    const key = normalizeFenKey(fen);
    const res = await fetch(`/api/eval-cache?fen=${encodeURIComponent(key)}`);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return null;
    const json = (await res.json()) as { hit?: boolean; data?: CachedEvalHit };
    return json.hit && json.data ? json.data : null;
  } catch {
    return null;
  }
}

/**
 * Attempt to create a Cloudflare D1 short share link (`/s/:slug`).
 * Always falls back cleanly to a compressed `lz-string` URL hash (`#lz=...`).
 */
export async function createShareLink(params: {
  title: string;
  pgnOrFen: string;
}): Promise<{ url: string; mode: 'short' | 'hash' }> {
  const compressed = compressToEncodedURIComponent(params.pgnOrFen);
  const hashUrl = `${window.location.origin}${window.location.pathname}#lz=${compressed}`;

  try {
    const res = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: params.title,
        pgn_compressed: compressed,
      }),
    });
    if (res.ok) {
      const ct = res.headers.get('content-type') ?? '';
      if (ct.includes('application/json')) {
        const json = (await res.json()) as { ok?: boolean; path?: string };
        if (json.ok && json.path) {
          return { url: `${window.location.origin}${json.path}`, mode: 'short' };
        }
      }
    }
  } catch {
    // Graceful offline / Error 1027 fallback to compressed URL hash
  }

  return { url: hashUrl, mode: 'hash' };
}

/** Decompress an `#lz=...` share payload if present in window.location.hash. */
export function readCompressedShareHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash.startsWith('lz=')) return null;
  try {
    const decoded = decompressFromEncodedURIComponent(decodeURIComponent(hash.slice(3)));
    return decoded || null;
  } catch {
    return null;
  }
}
