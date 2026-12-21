# Lucena Lab

A zero-cost, 100% client-side monochrome chess analysis and active training studio powered by React, TypeScript, Vite, Tailwind CSS, Framer Motion, `chess.js`, `idb`, and Stockfish WASM running in a dedicated Web Worker.

> Independent open-source tool. Not affiliated with Chess.com or Lichess.

## Studio Tabs

1. **Debrief:** Post-game accuracy breakdown, vertical eval bar, evaluation curve, move sheet, archive, blunder-retry mode, and PGN/username imports. Ships with three classic historic master games (Morphy's *Opera Game*, Réti vs. Tartakower, and Anderssen's *Immortal Game*).
2. **Analysis:** Standalone freeform analysis board starting immediately at the standard position — live Stockfish Multi-PV 1/2/3 lines, adjustable depth, branching variation tree (promote/delete sidelines), board editor, `Load FEN` / `Load PGN`, `Practice vs Engine`, `Send to Debrief`, and IndexedDB auto-persistence.
3. **Puzzles:** SM-2 spaced-repetition turning-point queue with 3D depth-stacked cards, hints, **Beat the Engine** continuation drills, and clock-aware Time Pressure mode.
4. **Openings:** Personal Opening Tree & leak finder, plus Lichess Opening Explorer weighted Repertoire Sparring Bot with deviation alerts.
5. **Endgames:** Curated theoretical positions (Lucena, Philidor, Opposition, Bishop vs Knight, Rook vs Pawns), archive leak pull, and 30-second Coordinate / Square Color / Knight Distance warmup drills.
6. **Insights:** Phase accuracy vs. clock habits, 30-minute session tilt & fatigue tracker, and Opponent Scouting dossier (Chess.com / Lichess public APIs).

## Development

```bash
npm install
npm run dev
npm run build
```

## Hosting Headers (COOP / COEP)

Both `public/_headers` (Cloudflare Pages) and `vercel.json` (Vercel) include:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```
