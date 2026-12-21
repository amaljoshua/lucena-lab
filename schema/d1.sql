-- Lucena Lab — Minimal Cloudflare D1 Schema (Shared Data Only)
-- Query exclusively by primary key to stay well inside D1 Free daily limits
-- (5M reads/day, 100K writes/day, 5 GB storage, resets midnight UTC).

-- High-reuse opening & master positions (ply <= 20)
CREATE TABLE IF NOT EXISTS position_cache (
  fen_hash TEXT PRIMARY KEY,      -- Normalized FEN (piece placement + turn + castling)
  depth INTEGER NOT NULL,
  eval_cp INTEGER,
  mate_in INTEGER,
  best_uci TEXT NOT NULL,
  pv_json TEXT NOT NULL,          -- Top 3 PV lines JSON
  updated_at INTEGER NOT NULL
);

-- Public immutable short share links (/s/:slug)
CREATE TABLE IF NOT EXISTS shared_studies (
  slug TEXT PRIMARY KEY,          -- 7-char nanoid / alphanumeric slug
  title TEXT NOT NULL,
  pgn_compressed TEXT NOT NULL,   -- lz-string compressed PGN / tree payload
  created_at INTEGER NOT NULL
);
