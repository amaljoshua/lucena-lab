# Lucena Lab

A zero-cost, high-usage-proof monochrome chess hub and analysis studio powered by React, TypeScript, Vite, Tailwind CSS, Framer Motion, `chess.js`, `idb`, `lz-string`, and single-threaded Stockfish WASM running in a dedicated Web Worker.

> Independent open-source tool. Not affiliated with Chess.com or Lichess.

## High-Usage-Proof Architecture

- **Hosting:** Cloudflare Pages (`public/_headers`, `wrangler.jsonc`) or Vercel (`vercel.json`) with `Cross-Origin-Opener-Policy: same-origin-allow-popups` (no `COEP: require-corp`) so Google Identity Services `initTokenClient` popups and external resources work smoothly across Chrome, Firefox, and Safari.
- **Engine:** 100% browser-side single-threaded Stockfish WASM Web Worker (`stockfish.wasm` ~0.53 MiB, `stockfish.wasm.js` ~0.09 MiB, JS fallback `stockfish.js` ~1.51 MiB — every asset well under Cloudflare Pages' 25 MiB per-file limit).
- **Local Storage:** `IndexedDB` (`idb`) stores games, SM-2 blunder deck, Woodpecker cycles, and the branching `Analysis` variation tree with zero signup required.
- **Optional Cloud Sync:** Google Drive `drive.appdata` adapter ([src/lib/driveSync.ts](src/lib/driveSync.ts)) — enable by setting `VITE_GOOGLE_CLIENT_ID` (see [.env.example](.env.example)). Falls back gracefully to **Local Only**.
- **Optional Shared Edge Cache & Short Links:** Cloudflare D1 schema ([schema/d1.sql](schema/d1.sql)) + Pages Functions ([functions/](functions/)) bound to `DB` for opening eval cache (`ply <= 20`) and `/s/:slug` short study links. Falls back seamlessly to `#lz=...` compressed URL hashes ([src/lib/edgeClient.ts](src/lib/edgeClient.ts)) when offline or unconfigured.

## Cloudflare Pages + D1 Deployment

```bash
# 1. Create the D1 database and copy the returned database_id into wrangler.jsonc
npx wrangler d1 create lucena-lab-db

# 2. Apply the SQLite3 schema remotely
npx wrangler d1 execute lucena-lab-db --remote --file=./schema/d1.sql

# 3. Build and deploy to Cloudflare Pages
npm run build
npx wrangler pages deploy ./dist
```

Optional environment variable in Cloudflare Pages → **Settings → Environment Variables**:
- `VITE_GOOGLE_CLIENT_ID` — Google Identity Services Web OAuth Client ID (leave empty for Local Only mode).

## Navigation Rail (8 Single-Word Tabs)

`Home` · `Debrief` · `Analysis` · `Puzzles` (SM-2 Blunder Deck + Woodpecker Method) · `Openings` · `Endgames` · `Insights` · `Tools`

## Development

```bash
npm install
npm run dev
npm run build
```
