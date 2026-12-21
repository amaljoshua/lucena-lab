# Lucena Lab

A zero-cost, high-usage-proof monochrome chess hub and analysis studio powered by React, TypeScript, Vite, Tailwind CSS, Framer Motion, `chess.js`, `idb`, `lz-string`, and Stockfish WASM running in a dedicated Web Worker.

> Independent open-source tool. Not affiliated with Chess.com or Lichess.

## High-Usage-Proof Architecture

- **Hosting:** Cloudflare Pages (`public/_headers`) or Vercel (`vercel.json`) with COOP/COEP headers for WASM isolation.
- **Engine:** 100% browser-side Stockfish WASM Web Worker.
- **Local Storage:** `IndexedDB` (`idb`) stores games, SM-2 blunder deck, Woodpecker cycles, and the branching `Analysis` variation tree with zero signup required.
- **Optional Cloud Sync:** Google Drive `drive.appdata` adapter ([src/lib/driveSync.ts](src/lib/driveSync.ts)) — enable by setting `VITE_GOOGLE_CLIENT_ID`. Falls back gracefully to **Local Only**.
- **Optional Shared Edge Cache & Short Links:** Cloudflare D1 schema ([schema/d1.sql](schema/d1.sql)) + Pages Functions ([functions/](functions/)) for opening eval cache (`ply <= 20`) and `/s/:slug` short study links. Falls back seamlessly to `#lz=...` compressed URL hashes ([src/lib/edgeClient.ts](src/lib/edgeClient.ts)) when offline or unconfigured.

## Navigation Rail (8 Single-Word Tabs)

`Home` · `Debrief` · `Analysis` · `Puzzles` (SM-2 Blunder Deck + Woodpecker Method) · `Openings` · `Endgames` · `Insights` · `Tools`

## Seeded Historic Master Games

- **Paul Morphy vs. Duke Karl & Count Isouard** (`C41 · Philidor Defense (The Opera Game)`, `1858 · Paris`) — Puzzle: `After 9... b5` → `10. Nxb5!`
- **Richard Réti vs. Savielly Tartakower** (`B15 · Caro-Kann Defense`, `1910 · Vienna`) — Puzzle: `After 8... Nxe4` → `9. Qd8+!` (`Forced Mate / M3`)
- **Adolf Anderssen vs. Lionel Kieseritzky** (`C33 · King's Gambit Accepted (The Immortal Game)`, `1851 · London`) — Puzzle: `After 17... Qxb2` → `18. Bd6!`

## Development

```bash
npm install
npm run dev
npm run build
```
