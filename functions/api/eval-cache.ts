interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

const CACHE_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=86400, s-maxage=604800',
};

export async function onRequestGet(ctx: { request: Request; env: Env }): Promise<Response> {
  const url = new URL(ctx.request.url);
  const fenHash = url.searchParams.get('fen');
  if (!fenHash || !ctx.env.DB) {
    return new Response(JSON.stringify({ hit: false }), { status: 200, headers: CACHE_HEADERS });
  }

  try {
    const row = await ctx.env.DB.prepare(
      'SELECT fen_hash, depth, eval_cp, mate_in, best_uci, pv_json, updated_at FROM position_cache WHERE fen_hash = ?'
    )
      .bind(fenHash)
      .first();
    if (!row) {
      return new Response(JSON.stringify({ hit: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
      });
    }
    return new Response(JSON.stringify({ hit: true, data: row }), {
      status: 200,
      headers: CACHE_HEADERS,
    });
  } catch {
    return new Response(JSON.stringify({ hit: false, fallback: true }), { status: 200 });
  }
}

export async function onRequestPost(ctx: { request: Request; env: Env }): Promise<Response> {
  if (!ctx.env.DB) {
    return new Response(JSON.stringify({ stored: false }), { status: 200 });
  }
  try {
    const body = (await ctx.request.json()) as {
      fen_hash?: string;
      depth?: number;
      eval_cp?: number | null;
      mate_in?: number | null;
      best_uci?: string;
      pv_json?: string;
      ply?: number;
    };
    // Only cache high-reuse opening positions (ply <= 20)
    if (!body.fen_hash || !body.best_uci || (body.ply ?? 99) > 20) {
      return new Response(JSON.stringify({ stored: false }), { status: 200 });
    }
    await ctx.env.DB.prepare(
      `INSERT INTO position_cache (fen_hash, depth, eval_cp, mate_in, best_uci, pv_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(fen_hash) DO UPDATE SET
         depth = excluded.depth,
         eval_cp = excluded.eval_cp,
         mate_in = excluded.mate_in,
         best_uci = excluded.best_uci,
         pv_json = excluded.pv_json,
         updated_at = excluded.updated_at
       WHERE excluded.depth > position_cache.depth`
    )
      .bind(
        body.fen_hash,
        body.depth ?? 12,
        body.eval_cp ?? null,
        body.mate_in ?? null,
        body.best_uci,
        body.pv_json ?? '[]',
        Date.now()
      )
      .run();
    return new Response(JSON.stringify({ stored: true }), { status: 200 });
  } catch {
    return new Response(JSON.stringify({ stored: false, fallback: true }), { status: 200 });
  }
}
