import type { RoundRobinTiebreak } from "../roundRobin/types";
import type { StandingAdjustment } from "../adjustments";
import type { GameSelectionConfig } from "../../games/selection";

export type GroupDistribution = "seeded" | "random" | "pots" | "manual" | "serpentine";
export type UnequalGroupComparison =
  | "win_rate"
  | "points_per_match"
  | "average_goal_diff"
  | "ignore_last"
  | "manual"
  | "disabled";

export interface GroupStageConfig {
  groupCount: number;
  distribution: GroupDistribution;
  /** Quantas vezes cada par de participantes se enfrenta dentro do grupo. */
  cycles?: number;
  /** Compatibilidade com configurações antigas: true equivale a 2 ciclos. */
  doubleRound: boolean;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  pointsWo?: number;
  allowDraw: boolean;
  /** Critérios aplicados dentro de cada grupo, na ordem escolhida. */
  tiebreakers?: RoundRobinTiebreak[];
  adjustments?: StandingAdjustment[];
  timeLimitMinutes?: number;
  woWinnerScore?: number;
  woLoserScore?: number;
  /** How many of each group advance. */
  qualifyPerGroup: number;
  /** Extra slots filled by the best players who missed the per-group cut. */
  bestRemaining: number;
  /** Definição opcional de grupos desiguais, ex.: [5, 4, 4]. */
  groupSizes?: number[];
  /** IDs em cada pote; o sorteio retira um nome por vez e equilibra os grupos. */
  pots?: string[][];
  /** Composição explícita usada na distribuição manual. */
  manualGroups?: { name?: string; memberIds: string[] }[];
  unequalComparison?: UnequalGroupComparison;
  gameSelection?: GameSelectionConfig;
}

export const DEFAULT_GROUP_STAGE_CONFIG: GroupStageConfig = {
  groupCount: 2,
  distribution: "seeded",
  cycles: 1,
  doubleRound: false,
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  pointsWo: 3,
  allowDraw: false,
  tiebreakers: ["points", "wins", "head_to_head", "goal_diff", "score_for", "fewest_losses"],
  qualifyPerGroup: 2,
  bestRemaining: 0,
  unequalComparison: "win_rate",
};

export interface GroupEntrant {
  id: string;
  seed: number;
}

export interface Group {
  /** 0-based; "Grupo A" is index 0. */
  index: number;
  name: string;
  memberIds: string[];
}

/** Registro sequencial do sorteio por potes. */
export interface PotDraw {
  potIndex: number;
  drawNumber: number;
  participantId: string;
  groupIndex: number;
}

export interface GroupMatch {
  groupIndex: number;
  round: number;
  position: number;
  p0: string;
  p1: string;
  cycle: number;
}

/** Lê o contador novo sem quebrar fases antigas que só gravavam ida/volta. */
export function groupStageCycles(
  config: Pick<GroupStageConfig, "cycles" | "doubleRound">
): number {
  if (config.doubleRound && (config.cycles === undefined || config.cycles === 1)) return 2;
  return config.cycles ?? 1;
}

export interface GroupResult {
  groupIndex: number;
  p0: string;
  p1: string;
  /** null = draw. */
  winner: string | null;
  scoreHome?: number;
  scoreAway?: number;
  resultType?: "regular" | "empate" | "wo" | "cancelado";
  /** Partida extra usada somente para ordenar participantes empatados. */
  isTiebreaker?: boolean;
}

export interface GroupStanding {
  playerId: string;
  groupIndex: number;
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
