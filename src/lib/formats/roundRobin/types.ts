import type { StandingAdjustment } from "../adjustments";
import type { GameSelectionConfig } from "../../games/selection";

export const MIN_MATCHES_PER_OPPONENT = 1;
export const MAX_MATCHES_PER_OPPONENT = 20;

export type RoundRobinTiebreak =
  | "points"
  | "wins"
  | "head_to_head"
  | "goal_diff"
  | "score_for"
  | "score_against"
  | "fewest_losses"
  | "win_rate"
  | "tiebreak_match"
  | "manual";

export interface RoundRobinConfig {
  cycles: number;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  pointsWo: number;
  allowDraw: boolean;
  tiebreakers: RoundRobinTiebreak[];
  qualifyCount: number;
  repechageCount: number;
  adjustments?: StandingAdjustment[];
  timeLimitMinutes?: number;
  woWinnerScore?: number;
  woLoserScore?: number;
  gameSelection?: GameSelectionConfig;
}

export interface FixedTeamDefinition {
  id: string;
  name: string;
  memberIds: string[];
  reserveIds?: string[];
  seed?: number;
}

export interface FixedDoublesConfig extends RoundRobinConfig {
  formation: "manual" | "random" | "seeded";
  teams: FixedTeamDefinition[];
  individualStandings: boolean;
}

export const DEFAULT_ROUND_ROBIN_CONFIG: RoundRobinConfig = {
  cycles: 1,
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  pointsWo: 3,
  allowDraw: true,
  tiebreakers: ["points", "wins", "head_to_head", "goal_diff", "score_for", "fewest_losses"],
  qualifyCount: 0,
  repechageCount: 0,
};

export const DEFAULT_FIXED_DOUBLES_CONFIG: FixedDoublesConfig = {
  ...DEFAULT_ROUND_ROBIN_CONFIG,
  formation: "manual",
  teams: [],
  individualStandings: false,
};

export interface RoundRobinPairing {
  round: number;
  position: number;
  p0: string;
  p1: string;
  leg: number;
}

export interface RoundRobinSchedule {
  rounds: number;
  pairings: RoundRobinPairing[];
  byes: Record<number, string[]>;
}

export interface RoundRobinResult {
  p0: string;
  p1: string;
  winner: string | null;
  scoreHome?: number;
  scoreAway?: number;
  resultType?: "regular" | "empate" | "wo" | "cancelado";
  /** Partida extra que apenas ordena empatados; não altera os pontos da fase. */
  isTiebreaker?: boolean;
}

export interface RoundRobinStanding {
  participantId: string;
  position: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  scoreFor: number;
  scoreAgainst: number;
  goalDiff: number;
  winRate: number;
  tiebreakReason?: string;
}
