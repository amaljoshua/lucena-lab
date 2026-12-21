export type ThemeId = 'obsidian' | 'graphite';

export type BoardStyle = 'slate' | 'walnut';

export type WorkspaceMode =
  | 'home'
  | 'debrief'
  | 'analysis'
  | 'puzzles'
  | 'openings'
  | 'endgames'
  | 'insights'
  | 'tools';

export type MoveClassification =
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'book';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export type PlayerColor = 'w' | 'b';

export type SourcePlatform = 'chesscom' | 'lichess' | 'manual' | 'sample';

export interface EvalScore {
  /** Centipawns from White's perspective */
  cp: number;
  /** Optional mate distance from White's perspective (positive = White mates) */
  mate?: number;
  /** Search depth reached */
  depth: number;
  /** Best move in UCI format (e.g. e2e4) */
  bestMoveUci?: string;
  /** Best line in UCI moves */
  pv?: string[];
  /** Multi-PV index (1-based) */
  multipv?: number;
}

export interface EngineLine {
  multipv: number;
  cp: number;
  mate?: number;
  depth: number;
  nodes?: number;
  pvUci: string[];
  pvSan: string[];
}

export interface AnalyzedMove {
  ply: number; // 1-based ply index
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  phase: GamePhase;
  clockRemaining?: number; // seconds
  timeSpent?: number; // seconds
  evalBefore?: EvalScore;
  evalAfter?: EvalScore;
  winBefore?: number;
  winAfter?: number;
  winDrop?: number;
  accuracy?: number;
  classification?: MoveClassification;
  bestMoveUci?: string;
  bestMoveSan?: string;
  bestLineSan?: string[];
  materialDelta?: number;
  comment?: string;
}

export interface PhaseMetrics {
  accuracy: number;
  avgTimeSeconds: number;
  moveCount: number;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
}

export interface StoredGame {
  id: string;
  source: SourcePlatform;
  pgn: string;
  white: string;
  black: string;
  whiteRating?: number;
  blackRating?: number;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  date: string; // ISO string, YYYY.MM.DD, or historic year (e.g. "1858")
  venue?: string;
  eventTitle?: string;
  timestamp: number; // epoch ms
  timeControl?: string;
  timeClass?: 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily';
  eco: string;
  openingName: string;
  userColor?: PlayerColor;
  bookmarked?: boolean;
  analyzed: boolean;
  analyzedDepth?: number;
  whiteAccuracy?: number;
  blackAccuracy?: number;
  moves: AnalyzedMove[];
  startFen: string;
  whitePhases?: Record<GamePhase, PhaseMetrics>;
  blackPhases?: Record<GamePhase, PhaseMetrics>;
  url?: string;
}

export interface BlunderPuzzle {
  id: string;
  gameId: string;
  gameLabel: string;
  fen: string;
  playerColor: PlayerColor;
  ply: number;
  moveNumber: number;
  playedMoveSan: string;
  playedMoveUci: string;
  /** Exact notation of the move right before the puzzle (e.g. "8... Nxe4", "9... b5") */
  precedingMoveLabel?: string;
  bestMoveSan: string;
  bestMoveUci: string;
  bestLineUci: string[];
  bestLineSan: string[];
  winDrop: number;
  evalBeforeCp: number;
  evalAfterCp: number;
  clockRemaining?: number;
  classification: MoveClassification;
  openingName: string;
  hint?: string;
  badgeLabel?: string;
  mateIn?: number;
  venue?: string;
  // SM-2 spaced repetition state
  reps: number;
  intervalDays: number;
  easeFactor: number;
  dueDate: number; // epoch ms
  streak: number;
  attempts: number;
  solvedCount: number;
  mastered: boolean;
  lastAttemptAt?: number;
  createdAt: number;
}

export interface RepertoireEntry {
  id: string;
  name: string;
  color: PlayerColor;
  pgn: string;
  createdAt: number;
}

export interface AppPreferences {
  theme: ThemeId;
  boardStyle: BoardStyle;
  soundEnabled: boolean;
  showThreatArrow: boolean;
  blunderRetryMode: boolean;
  analysisDepth: number;
  boardOrientation: PlayerColor;
  preferredUsername: string;
  preferredPlatform: 'chesscom' | 'lichess';
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'neutral' | 'emerald' | 'amber' | 'crimson';
  durationMs?: number;
}

export interface EndgameScenario {
  id: string;
  title: string;
  category: 'Lucena' | 'Philidor' | 'Opposition' | 'Minor Pieces' | 'Rook vs Pawn' | 'User Game';
  difficulty: 'Core' | 'Sharp' | 'Master';
  fen: string;
  playerColor: PlayerColor;
  goal: 'win' | 'draw';
  hint: string;
  sourceGameId?: string;
}

export interface BoardArrow {
  from: string;
  to: string;
  color: 'emerald' | 'amber' | 'crimson' | 'zinc';
}

export interface WoodpeckerCycleRecord {
  cycle: number;
  targetDays: number;
  elapsedSeconds: number;
  solved: number;
  total: number;
  accuracy: number;
  completedAt?: number;
}

export interface WoodpeckerState {
  setName: string;
  currentCycle: number;
  currentIndex: number;
  activeStartedAt: number;
  solvedInCycle: number;
  attemptsInCycle: number;
  history: WoodpeckerCycleRecord[];
}
