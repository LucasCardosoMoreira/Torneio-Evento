import type { DoublesTiebreak } from "@/lib/formats/roundRobinDoubles/standings";
import { MAX_GENERATED_MATCHES_PER_STAGE } from "@/lib/limits";
import { estimatePhase } from "@/lib/phases/config";
import {
  DEFAULT_ROUND_ROBIN_CONFIG,
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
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
import { draftPhaseId } from "@/lib/routing/creation";
import type { FaseDoFluxo, Rota } from "@/lib/routing/types";
import { preverParticipantes } from "@/lib/routing/validate";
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
    thirdPlace: "match",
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

/** Recupera rascunhos anteriores sem perder a antiga opção de ida e volta. */
export function normalizeTournamentPhaseDraft(
  value: Partial<PhaseDraft> | null | undefined,
  index: number
): PhaseDraft {
  const defaults = newTournamentPhase(index);
  const phase = value && typeof value === "object" ? value : {};
  const merged = { ...defaults, ...phase };
  const legacyDoubleRound = merged.formatType === "group_stage" &&
    phase.doubleRound === true &&
    (phase.cycles === undefined || phase.cycles === 1);
  const cycles = legacyDoubleRound ? 2 : merged.cycles;

  return {
    ...merged,
    cycles,
    doubleRound: merged.formatType === "group_stage" ? cycles === 2 : merged.doubleRound,
    thirdPlace: merged.formatType === "single_elimination" ? "match" : merged.thirdPlace,
    swissTiebreakers: phase.swissTiebreakers
      ? [...phase.swissTiebreakers]
      : [...defaults.swissTiebreakers],
    tiebreakers: phase.tiebreakers ? [...phase.tiebreakers] : [...defaults.tiebreakers],
    doublesTiebreakers: phase.doublesTiebreakers
      ? [...phase.doublesTiebreakers]
      : [...defaults.doublesTiebreakers],
    gameSelection: { ...defaults.gameSelection, ...phase.gameSelection },
  };
}

export function phaseDraftRuleProblems(phase: PhaseDraft, index: number): string[] {
  if (
    ["round_robin", "fixed_doubles", "group_stage"].includes(phase.formatType) &&
    (!Number.isInteger(phase.cycles) ||
      phase.cycles < MIN_MATCHES_PER_OPPONENT ||
      phase.cycles > MAX_MATCHES_PER_OPPONENT)
  ) {
    return [
      `Fase ${index + 1}: as partidas contra cada adversário devem ficar entre ${MIN_MATCHES_PER_OPPONENT} e ${MAX_MATCHES_PER_OPPONENT}.`,
    ];
  }
  return [];
}

/** Impede criar uma configuração que a API recusaria somente na geração. */
export function phaseDraftMatchLimitProblems(
  phases: PhaseDraft[],
  routes: Rota[],
  initialParticipants: number
): string[] {
  if (initialParticipants < 2) return [];

  const flowPhases: FaseDoFluxo[] = phases.map((phase, index) => ({
    id: draftPhaseId(index),
    nome: phase.name || `Fase ${index + 1}`,
    ordem: index + 1,
    formato: phase.formatType,
    grupos: phase.formatType === "group_stage" ? phase.groupCount : null,
  }));
  const participantsByPhase = preverParticipantes(flowPhases, routes, initialParticipants);
  const directEntriesByPhase = phases.map((phase, index) => {
    if (
      index === 0 ||
      !["single_elimination", "double_elimination"].includes(phase.formatType) ||
      !Number.isFinite(phase.directEntryCount)
    ) {
      return 0;
    }
    return Math.max(0, Math.trunc(phase.directEntryCount));
  });
  const directEntriesFromInitialStage = directEntriesByPhase.reduce(
    (total, count) => total + count,
    0
  );

  return phases.flatMap((phase, index) => {
    if (phaseDraftRuleProblems(phase, index).length > 0) return [];
    const routedParticipants = participantsByPhase.get(draftPhaseId(index)) ?? 0;
    const participants = index === 0
      ? Math.max(0, routedParticipants - directEntriesFromInitialStage)
      : routedParticipants + directEntriesByPhase[index];
    if (participants < 2) return [];
    const estimate = estimatePhase(
      participants,
      phase.formatType,
      phaseConfigFor(phase, index, routes)
    );
    if (estimate.matches <= MAX_GENERATED_MATCHES_PER_STAGE) return [];

    return [
      `Fase ${index + 1}: esta configuração geraria ${estimate.matches.toLocaleString("pt-BR")} partidas, acima do limite de ${MAX_GENERATED_MATCHES_PER_STAGE.toLocaleString("pt-BR")} por fase. Reduza participantes, grupos ou repetições.`,
    ];
  });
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
      thirdPlace: phase.formatType === "single_elimination" ? "match" : "none",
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
      cycles: phase.cycles,
      doubleRound: phase.cycles === 2,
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
