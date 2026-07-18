import type { StandingAdjustment } from "../adjustments";
import type { GameSelectionConfig } from "../../games/selection";

export type SwissFirstRound = "random" | "split" | "seeded" | "manual";
export type SwissTiebreak =
  | "points"
  | "buchholz"
  | "buchholz_cut"
  | "sonneborn_berger"
  | "head_to_head"
  | "wins"
  | "goal_diff"
  | "score_for"
  | "opponent_average"
  | "seed"
  | "manual";

export interface SwissConfig {
  rounds: number;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  pointsBye: number;
  allowDraw: boolean;
  firstRound?: SwissFirstRound;
  manualFirstRound?: [string, string | null][];
  tiebreakers?: SwissTiebreak[];
  buchholzCutMode?: "lowest" | "highest";
  adjustments?: StandingAdjustment[];
  timeLimitMinutes?: number;
  woWinnerScore?: number;
  woLoserScore?: number;
  gameSelection?: GameSelectionConfig;
}

export const DEFAULT_SWISS_CONFIG: SwissConfig = {
  rounds: 5,
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  pointsBye: 3,
  allowDraw: false,
  firstRound: "split",
  tiebreakers: [
    "points", "buchholz", "buchholz_cut", "sonneborn_berger",
    "head_to_head", "wins", "opponent_average", "seed",
  ],
  buchholzCutMode: "lowest",
};

export interface SwissEntrant {
  id: string;
  /** 1-based; decides round-1 pairing and breaks ties that survive everything else. */
  seed: number;
}

/** A played round, as read back from the `matches` rows of a Swiss stage. */
export interface SwissResult {
  round: number;
  p0: string;
  /** null means p0 received a bye that round. */
  p1: string | null;
  /** null with a real p1 means a draw; with a bye it is implicitly p0. */
  winner: string | null;
  scoreHome?: number;
  scoreAway?: number;
}

export interface SwissPairing {
  round: number;
  position: number;
  p0: string;
  /** null = bye: p0 advances with pointsBye and no opponent. */
  p1: string | null;
}

export interface SwissStanding {
  playerId: string;
  seed: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  byes: number;
  /** Opponent ids faced so far (byes excluded). */
  opponents: string[];
  /** Sum of opponents' points. */
  buchholz: number;
  /** Buchholz discarding the weakest opponent. */
  buchholzCut1: number;
  /** Opponents beaten (full points) + opponents drawn (half). */
  sonnebornBerger: number;
  scoreFor: number;
  scoreAgainst: number;
  goalDiff: number;
  opponentAverage: number;
  tiebreakReason?: string;
}
