interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

function makeSlug(len = 7): string {
  const chars = '23456789abcdefghjkmnpqrstuvwxyz';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export async function onRequestPost(ctx: { request: Request; env: Env }): Promise<Response> {
  if (!ctx.env.DB) {
    return new Response(JSON.stringify({ ok: false, fallback: true }), { status: 200 });
  }
  try {
    const body = (await ctx.request.json()) as {
      title?: string;
      pgn_compressed?: string;
    };
    if (!body.pgn_compressed || body.pgn_compressed.length > 64000) {
      return new Response(JSON.stringify({ ok: false, reason: 'invalid_payload' }), {
        status: 400,
      });
    }
    const slug = makeSlug(7);
    await ctx.env.DB.prepare(
      'INSERT INTO shared_studies (slug, title, pgn_compressed, created_at) VALUES (?, ?, ?, ?)'
    )
      .bind(slug, (body.title ?? 'Lucena Lab Study').slice(0, 120), body.pgn_compressed, Date.now())
      .run();

    return new Response(JSON.stringify({ ok: true, slug, path: `/s/${slug}` }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ ok: false, fallback: true }), { status: 200 });
  }
}
