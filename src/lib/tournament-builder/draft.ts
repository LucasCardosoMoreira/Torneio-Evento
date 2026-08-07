import type { DoublesTiebreak } from "@/lib/formats/roundRobinDoubles/standings";
import {
  DEFAULT_ROUND_ROBIN_CONFIG,
  type RoundRobinTiebreak,
} from "@/lib/formats/roundRobin/types";
import type { SwissFirstRound, SwissTiebreak } from "@/lib/formats/swiss/types";
import {
  DEFAULT_GAME_SELECTION_CONFIG,
  normalizeGameSelectionConfig,
  type GameSelectionConfig,
} from "@/lib/games/selection";
import {
  distribuicaoDeVagas,
  vagasQueAvancam,
} from "@/lib/routing/vagasDeGrupos";
import type { Rota } from "@/lib/routing/types";
import type { FormatConfig, FormatType } from "@/lib/supabase/types";

export type PhaseDraft = {
  name: string;
  formatType: FormatType;
  pointsPerWin: number;
  vetoesPerPlayer: number;
  maxPartners: number;
  minimumRestRounds: number;
  maxConsecutiveMatches: number;
  oneVsOneTiebreak: boolean;
  allowGrandFinalReset: boolean;
  advanceCount: number;
  groupCount: number;
  distribution: "seeded" | "random" | "serpentine" | "pots" | "manual";
  unequalComparison:
    | "win_rate"
    | "points_per_match"
    | "average_goal_diff"
    | "ignore_last"
    | "manual"
    | "disabled";
  doubleRound: boolean;
  swissRounds: number;
  swissFirstRound: SwissFirstRound;
  swissTiebreakers: SwissTiebreak[];
  buchholzCutMode: "lowest" | "highest";
  cycles: number;
  pointsDraw: number;
  pointsLoss: number;
  pointsWo: number;
  pointsBye: number;
  timeLimitMinutes: number;
  woWinnerScore: number;
  woLoserScore: number;
  allowDraw: boolean;
  tiebreakers: RoundRobinTiebreak[];
  doublesTiebreakers: DoublesTiebreak[];
  fixedFormation: "manual" | "random" | "seeded";
  individualStandings: boolean;
  bestOf: number;
  semifinalBestOf: number;
  finalBestOf: number;
  thirdPlace: "match" | "previous_campaign" | "shared" | "none";
  eliminationDistribution:
    | "random"
    | "manual"
    | "seeded"
    | "ranking"
    | "best_vs_worst"
    | "pots";
  byeAssignment: "best_ranked" | "random" | "manual";
  directEntryCount: number;
  gameSelection: GameSelectionConfig;
};

export const FORMAT_OPTIONS: { value: FormatType; label: string; shortLabel: string }[] = [
  {
    value: "round_robin_doubles",
    label: "Duplas rotativas (pontos corridos)",
    shortLabel: "Duplas rotativas",
  },
  {
    value: "fixed_doubles",
    label: "Duplas fixas em pontos corridos",
    shortLabel: "Duplas fixas",
  },
  { value: "round_robin", label: "Pontos corridos", shortLabel: "Pontos corridos" },
  { value: "group_stage", label: "Fase de grupos", shortLabel: "Grupos" },
  { value: "swiss", label: "Sistema suíço", shortLabel: "Sistema suíço" },
  {
    value: "single_elimination",
    label: "Mata-mata simples",
    shortLabel: "Mata-mata",
  },
  {
    value: "double_elimination",
    label: "Mata-mata duplo (estilo Evo)",
    shortLabel: "Dupla eliminação",
  },
];

export const MIN_PLAYERS_BY_FORMAT: Record<FormatType, number> = {
  round_robin_doubles: 4,
  fixed_doubles: 4,
  round_robin: 2,
  single_elimination: 2,
  double_elimination: 2,
  group_stage: 4,
  swiss: 2,
};

export function formatLabel(format: FormatType): string {
  return FORMAT_OPTIONS.find((option) => option.value === format)?.shortLabel ?? format;
}

export function newTournamentPhase(index: number): PhaseDraft {
  return {
    name: index === 0 ? "Fase de pontos corridos" : "Mata-mata",
    formatType: index === 0 ? "round_robin_doubles" : "single_elimination",
    pointsPerWin: 3,
    vetoesPerPlayer: 2,
    maxPartners: 0,
    minimumRestRounds: 0,
    maxConsecutiveMatches: 0,
    oneVsOneTiebreak: false,
    allowGrandFinalReset: true,
    advanceCount: 4,
    groupCount: 2,
    distribution: "seeded",
    unequalComparison: "win_rate",
    doubleRound: false,
    swissRounds: 4,
    swissFirstRound: "split",
    swissTiebreakers: [
      "points",
      "buchholz",
      "buchholz_cut",
      "sonneborn_berger",
      "head_to_head",
      "wins",
      "opponent_average",
      "seed",
    ],
    buchholzCutMode: "lowest",
    cycles: 1,
    pointsDraw: 1,
    pointsLoss: 0,
    pointsWo: 3,
    pointsBye: 3,
    timeLimitMinutes: 0,
    woWinnerScore: 1,
    woLoserScore: 0,
    allowDraw: true,
    tiebreakers: [...DEFAULT_ROUND_ROBIN_CONFIG.tiebreakers],
    doublesTiebreakers: [
      "points",
      "wins",
      "head_to_head",
      "goal_diff",
      "score_for",
      "partners",
      "fewest_losses",
    ],
    fixedFormation: "manual",
    individualStandings: false,
    bestOf: 1,
    semifinalBestOf: 1,
    finalBestOf: 1,
    thirdPlace: "none",
    eliminationDistribution: "seeded",
    byeAssignment: "best_ranked",
    directEntryCount: 0,
    gameSelection: { ...DEFAULT_GAME_SELECTION_CONFIG },
  };
}

export function cloneTournamentPhase(phase: PhaseDraft, name?: string): PhaseDraft {
  return {
    ...phase,
    name: name ?? `${phase.name} (cópia)`,
    swissTiebreakers: [...phase.swissTiebreakers],
    tiebreakers: [...phase.tiebreakers],
    doublesTiebreakers: [...phase.doublesTiebreakers],
    gameSelection: { ...phase.gameSelection },
  };
}

export function phaseConfigFor(
  phase: PhaseDraft,
  phaseIndex: number,
  routes: Rota[]
): FormatConfig {
  const matchRules = {
    timeLimitMinutes: phase.timeLimitMinutes || undefined,
    woWinnerScore: phase.woWinnerScore,
    woLoserScore: phase.woLoserScore,
    gameSelection: normalizeGameSelectionConfig(phase.gameSelection),
  };

  if (phase.formatType === "round_robin_doubles") {
    return {
      ...matchRules,
      pointsPerWin: phase.pointsPerWin,
      pointsDraw: phase.pointsDraw,
      pointsLoss: phase.pointsLoss,
      pointsWo: phase.pointsWo,
      allowDraw: phase.allowDraw,
      vetoesPerPlayer: phase.vetoesPerPlayer,
      maxPartners: phase.maxPartners > 0 ? phase.maxPartners : null,
      blockedPartnerships: [],
      minimumRestRounds: phase.minimumRestRounds,
      maxConsecutiveMatches: phase.maxConsecutiveMatches,
      oneVsOneTiebreak: phase.oneVsOneTiebreak,
      tiebreakers: phase.doublesTiebreakers,
    };
  }

  if (phase.formatType === "single_elimination" || phase.formatType === "double_elimination") {
    return {
      ...matchRules,
      ...(phase.formatType === "double_elimination"
        ? { allowGrandFinalReset: phase.allowGrandFinalReset }
        : {}),
      bestOf: phase.bestOf,
      semifinalBestOf: phase.semifinalBestOf,
      finalBestOf: phase.finalBestOf,
      thirdPlace: phase.thirdPlace,
      distribution: phase.eliminationDistribution,
      byeAssignment: phase.byeAssignment,
      directEntryCount: phase.directEntryCount,
    };
  }

  if (phase.formatType === "round_robin" || phase.formatType === "fixed_doubles") {
    const common = {
      ...DEFAULT_ROUND_ROBIN_CONFIG,
      ...matchRules,
      cycles: phase.cycles,
      pointsWin: phase.pointsPerWin,
      pointsDraw: phase.pointsDraw,
      pointsLoss: phase.pointsLoss,
      pointsWo: phase.pointsWo,
      allowDraw: phase.allowDraw,
      tiebreakers: phase.tiebreakers,
    };
    return phase.formatType === "fixed_doubles"
      ? {
          ...common,
          formation: phase.fixedFormation,
          teams: [],
          individualStandings: phase.individualStandings,
        }
      : common;
  }

  if (phase.formatType === "group_stage") {
    const phaseId = `fase-previa-${phaseIndex + 1}`;
    const phaseRoutes = routes.filter((route) => route.faseOrigemId === phaseId);
    return {
      ...matchRules,
      groupCount: phase.groupCount,
      distribution: phase.distribution,
      doubleRound: phase.doubleRound,
      pointsWin: phase.pointsPerWin,
      pointsDraw: phase.pointsDraw,
      pointsLoss: phase.pointsLoss,
      pointsWo: phase.pointsWo,
      allowDraw: phase.allowDraw,
      tiebreakers: phase.tiebreakers,
      ...distribuicaoDeVagas(vagasQueAvancam(phaseRoutes), phase.groupCount),
      unequalComparison: phase.unequalComparison,
    };
  }

  if (phase.formatType === "swiss") {
    return {
      ...matchRules,
      rounds: phase.swissRounds,
      pointsWin: phase.pointsPerWin,
      pointsDraw: phase.pointsDraw,
      pointsLoss: phase.pointsLoss,
      pointsBye: phase.pointsBye,
      allowDraw: phase.allowDraw,
      firstRound: phase.swissFirstRound,
      tiebreakers: phase.swissTiebreakers,
      buchholzCutMode: phase.buchholzCutMode,
    };
  }

  return {};
}
