# Lucena Lab

A zero-cost, 100% client-side monochrome chess analysis and active training studio powered by React, TypeScript, Vite, Tailwind CSS, Framer Motion, `chess.js`, `idb`, and Stockfish WASM running in a dedicated Web Worker.

> Independent open-source tool. Not affiliated with Chess.com or Lichess.

## Modules

1. **Analyzer:** Interactive bespoke SVG monochrome chessboard, drag-and-drop with velocity tilt, right-click arrows/highlights, vertical live eval bar, interactive evaluation curve, classified move sheet, Blunder-Retry mode, keyboard navigation (`←`, `→`, `↑`, `↓`, `Space`), and PNG / FEN / URL-hash export.
2. **Blunder Deck:** Automated blunder extraction, SM-2 spaced repetition queue, 3D depth-stacked card carousel, Time-Pressure Replay countdown clock, and **Beat the Engine** continuation drills.
3. **Openings Lab:** Personal Opening Tree & leak finder, Lichess Opening Explorer weighted Repertoire Sparring Bot with deviation alerts, and Opponent Scouting Sheet (Chess.com / Lichess public APIs).
4. **Endgame Lab:** Curated theoretical positions (Lucena, Philidor, Opposition, Bishop vs Knight, Rook vs Pawns), one-click botched endgame pull from your own games, and 30-second board vision drills (Coordinates, Square Colors, Knight Distance).
5. **Diagnostics & Scratchpad:** Phase accuracy vs. average clock habits, Tilt & Session Fatigue tracking (30-minute session grouping), and live `MultiPV 3` FEN scratchpad.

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
