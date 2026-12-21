import type { EngineLine, EvalScore } from '../types/chess';
import { uciLineToSan } from '../lib/pgnParser';

export interface EngineCapabilities {
  crossOriginIsolated: boolean;
  threads: number;
  backend: 'wasm-mt' | 'wasm-st' | 'asmjs';
}

export function detectEngineCapabilities(): EngineCapabilities {
  const isolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);
  const hw =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1))
      : 1;
  return {
    crossOriginIsolated: isolated,
    threads: isolated ? hw : 1,
    backend: isolated ? 'wasm-mt' : 'wasm-st',
  };
}

interface ParsedUciInfo {
  depth: number;
  multipv: number;
  cp: number;
  mate?: number;
  nodes?: number;
  pvUci: string[];
}

function parseInfoLine(line: string): ParsedUciInfo | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const nodesMatch = line.match(/\bnodes\s+(\d+)/);
  const scoreCpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const scoreMateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!pvMatch) return null;
  const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);
  if (pvUci.length === 0) return null;

  let cp = 0;
  let mate: number | undefined;
  if (scoreMateMatch) {
    mate = Number(scoreMateMatch[1]);
    cp = mate > 0 ? 1000 : -1000;
  } else if (scoreCpMatch) {
    cp = Number(scoreCpMatch[1]);
  } else {
    return null;
  }

  return {
    depth: depthMatch ? Number(depthMatch[1]) : 0,
    multipv: multipvMatch ? Number(multipvMatch[1]) : 1,
    nodes: nodesMatch ? Number(nodesMatch[1]) : undefined,
    cp,
    mate,
    pvUci,
  };
}

type LineListener = (line: string) => void;

/**
 * Dedicated Web Worker wrapper around Stockfish WASM (with automatic JS fallback).
 * Always normalizes evaluation scores to White's perspective.
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private listeners = new Set<LineListener>();
  private backend: EngineCapabilities['backend'] = 'wasm-st';
  private activeFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  private sideToMove: 'w' | 'b' = 'w';
  private searchCounter = 0;
  private disposed = false;

  getBackend(): EngineCapabilities['backend'] {
    return this.backend;
  }

  async init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = this.spawnWorker();
    return this.readyPromise;
  }

  private async spawnWorker(): Promise<void> {
    const caps = detectEngineCapabilities();
    const supportsWasm = typeof WebAssembly === 'object';
    const workerUrl = supportsWasm ? '/stockfish/stockfish.wasm.js' : '/stockfish/stockfish.js';

    const trySpawn = (url: string, backend: EngineCapabilities['backend']) =>
      new Promise<void>((resolve, reject) => {
        try {
          const worker = new Worker(url);
          const timeout = window.setTimeout(() => {
            worker.terminate();
            reject(new Error('Stockfish init timeout'));
          }, 9000);

          const onMessage = (event: MessageEvent<string>) => {
            const msg = typeof event.data === 'string' ? event.data : String(event.data ?? '');
            for (const l of this.listeners) l(msg);
            if (msg.includes('uciok')) {
              window.clearTimeout(timeout);
              this.worker = worker;
              this.backend = backend;
              worker.removeEventListener('message', onMessage);
              worker.addEventListener('message', this.handleMessage);
              resolve();
            }
          };

          worker.addEventListener('message', onMessage);
          worker.addEventListener('error', (err) => {
            window.clearTimeout(timeout);
            worker.terminate();
            reject(err);
          });
          worker.postMessage('uci');
        } catch (err) {
          reject(err);
        }
      });

    try {
      await trySpawn(workerUrl, caps.crossOriginIsolated && supportsWasm ? 'wasm-mt' : supportsWasm ? 'wasm-st' : 'asmjs');
    } catch {
      await trySpawn('/stockfish/stockfish.js', 'asmjs');
    }

    if (this.worker) {
      if (caps.crossOriginIsolated && caps.threads > 1) {
        this.worker.postMessage(`setoption name Threads value ${caps.threads}`);
      }
      this.worker.postMessage('setoption name Hash value 32');
      this.worker.postMessage('isready');
      await this.waitFor((line) => line.includes('readyok'), 4000).catch(() => undefined);
    }
  }

  private handleMessage = (event: MessageEvent<string>) => {
    const msg = typeof event.data === 'string' ? event.data : String(event.data ?? '');
    for (const l of this.listeners) l(msg);
  };

  private waitFor(predicate: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.listeners.delete(onLine);
        reject(new Error('Engine wait timeout'));
      }, timeoutMs);

      const onLine: LineListener = (line) => {
        if (predicate(line)) {
          window.clearTimeout(timer);
          this.listeners.delete(onLine);
          resolve(line);
        }
      };

      this.listeners.add(onLine);
    });
  }

  private send(cmd: string) {
    if (this.worker && !this.disposed) {
      this.worker.postMessage(cmd);
    }
  }

  stop() {
    this.searchCounter++;
    this.send('stop');
  }

  /**
   * Evaluate a single FEN position to a target depth (or movetimeMs cap).
   * Streams Multi-PV lines via `onUpdate` and resolves with final lines.
   */
  async evaluatePosition(params: {
    fen: string;
    depth?: number;
    movetimeMs?: number;
    multiPv?: number;
    signal?: AbortSignal;
    onUpdate?: (lines: EngineLine[]) => void;
  }): Promise<EngineLine[]> {
    await this.init();
    if (!this.worker || this.disposed) return [];

    const token = ++this.searchCounter;
    const depth = params.depth ?? 14;
    const multiPv = params.multiPv ?? 1;

    this.activeFen = params.fen;
    this.sideToMove = (params.fen.split(' ')[1] as 'w' | 'b') || 'w';

    this.send('stop');
    this.send(`setoption name MultiPV value ${multiPv}`);
    this.send(`position fen ${this.activeFen}`);

    const lineMap = new Map<number, EngineLine>();

    return new Promise<EngineLine[]>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        this.listeners.delete(onLine);
        if (params.signal) params.signal.removeEventListener('abort', onAbort);
        window.clearTimeout(hardTimeout);
        const sorted = Array.from(lineMap.values()).sort((a, b) => a.multipv - b.multipv);
        resolve(sorted);
      };

      const onAbort = () => {
        this.send('stop');
        finish();
      };

      if (params.signal?.aborted) {
        finish();
        return;
      }
      params.signal?.addEventListener('abort', onAbort);

      const hardTimeout = window.setTimeout(
        () => {
          if (token === this.searchCounter) this.send('stop');
          finish();
        },
        params.movetimeMs ? params.movetimeMs + 1600 : 12000
      );

      const onLine: LineListener = (line) => {
        if (token !== this.searchCounter) {
          finish();
          return;
        }
        const info = parseInfoLine(line);
        if (info) {
          // Convert side-to-move score to White's perspective
          const flip = this.sideToMove === 'b' ? -1 : 1;
          const cp = info.cp * flip;
          const mate = info.mate !== undefined ? info.mate * flip : undefined;
          const pvSan = uciLineToSan(this.activeFen, info.pvUci, 6);
          lineMap.set(info.multipv, {
            multipv: info.multipv,
            cp,
            mate,
            depth: info.depth,
            nodes: info.nodes,
            pvUci: info.pvUci,
            pvSan,
          });
          if (params.onUpdate) {
            const sorted = Array.from(lineMap.values()).sort((a, b) => a.multipv - b.multipv);
            params.onUpdate(sorted);
          }
        }
        if (line.startsWith('bestmove ')) {
          finish();
        }
      };

      this.listeners.add(onLine);
      if (params.movetimeMs) {
        this.send(`go depth ${depth} movetime ${params.movetimeMs}`);
      } else {
        this.send(`go depth ${depth}`);
      }
    });
  }

  /** Ask Stockfish for a single best move (used by endgame/sparring bots). */
  async findBestMove(fen: string, depth = 11, movetimeMs = 900): Promise<string | null> {
    const lines = await this.evaluatePosition({ fen, depth, movetimeMs, multiPv: 1 });
    return lines[0]?.pvUci[0] ?? null;
  }

  /** Convert an EngineLine to a compact EvalScore. */
  static lineToScore(line?: EngineLine): EvalScore {
    if (!line) return { cp: 0, depth: 0 };
    return {
      cp: line.cp,
      mate: line.mate,
      depth: line.depth,
      bestMoveUci: line.pvUci[0],
      pv: line.pvUci,
      multipv: line.multipv,
    };
  }

  dispose() {
    this.disposed = true;
    this.listeners.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

let sharedEngine: StockfishEngine | null = null;
export function getSharedEngine(): StockfishEngine {
  if (!sharedEngine) {
    sharedEngine = new StockfishEngine();
  }
  return sharedEngine;
}
