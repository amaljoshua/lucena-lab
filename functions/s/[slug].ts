interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

export async function onRequestGet(ctx: {
  request: Request;
  env: Env;
  params: { slug?: string };
}): Promise<Response> {
  const slug = ctx.params.slug ?? '';
  const url = new URL(ctx.request.url);
  if (!slug || !ctx.env.DB) {
    return Response.redirect(`${url.origin}/`, 302);
  }
  try {
    const row = await ctx.env.DB.prepare(
      'SELECT pgn_compressed FROM shared_studies WHERE slug = ?'
    )
      .bind(slug)
      .first<{ pgn_compressed: string }>();
    if (!row) {
      return Response.redirect(`${url.origin}/`, 302);
    }
    return Response.redirect(
      `${url.origin}/#lz=${encodeURIComponent(row.pgn_compressed)}`,
      302
    );
  } catch {
    return Response.redirect(`${url.origin}/`, 302);
  }
}
