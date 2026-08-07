import {
  groupStageCycles,
  type GroupStageConfig,
  type GroupDistribution,
  type UnequalGroupComparison,
} from "../formats/groupStage/types";
import type { SwissConfig, SwissFirstRound, SwissTiebreak } from "../formats/swiss/types";
import type { Rota } from "../routing/types";
import { distribuicaoDeVagas, vagasQueAvancam } from "../routing/vagasDeGrupos";
import { LIMITS } from "../limits";
import {
  DEFAULT_FIXED_DOUBLES_CONFIG,
  DEFAULT_ROUND_ROBIN_CONFIG,
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
  type FixedDoublesConfig,
  type FixedTeamDefinition,
  type RoundRobinConfig,
  type RoundRobinTiebreak,
} from "../formats/roundRobin/types";
import type {
  EliminationConfig,
  FormatConfig,
  FormatType,
  RoundRobinDoublesConfig,
  StageRow,
} from "../supabase/types";
import type { DoublesTiebreak } from "../formats/roundRobinDoubles/standings";
import {
  normalizeGameSelectionConfig,
  type GameSelectionConfig,
} from "../games/selection";

export const FORMAT_OPTIONS: ReadonlyArray<{ value: FormatType; label: string }> = [
  { value: "round_robin_doubles", label: "Duplas rotativas (pontos corridos)" },
  { value: "fixed_doubles", label: "Duplas fixas em pontos corridos" },
  { value: "round_robin", label: "Pontos corridos" },
  { value: "group_stage", label: "Fase de grupos" },
  { value: "swiss", label: "Sistema suíço" },
  { value: "single_elimination", label: "Mata-mata simples" },
  { value: "double_elimination", label: "Mata-mata duplo" },
];

export const FORMAT_LABELS: Record<FormatType, string> = Object.fromEntries(
  FORMAT_OPTIONS.map((option) => [option.value, option.label])
) as Record<FormatType, string>;

export interface PhaseFormValues {
  name: string;
  formatType: FormatType;
  advanceCount: number;
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  pointsWo: number;
  pointsBye: number;
  timeLimitMinutes: number;
  woWinnerScore: number;
  woLoserScore: number;
  allowDraw: boolean;
  vetoesPerPlayer: number;
  maxPartners: number;
  minimumRestRounds: number;
  maxConsecutiveMatches: number;
  oneVsOneTiebreak: boolean;
  blockedPartnerships: [string, string][];
  allowGrandFinalReset: boolean;
  eliminationDistribution: NonNullable<EliminationConfig["distribution"]>;
  byeAssignment: NonNullable<EliminationConfig["byeAssignment"]>;
  bestOf: number;
  semifinalBestOf: number;
  finalBestOf: number;
  thirdPlace: NonNullable<EliminationConfig["thirdPlace"]>;
  manualOrder: string[];
  eliminationPots: string[][];
  byePlayerIds: string[];
  directEntryCount: number;
  groupCount: number;
  distribution: GroupDistribution;
  unequalComparison: UnequalGroupComparison;
  groupSizes: number[];
  pots: string[][];
  manualGroups: { name?: string; memberIds: string[] }[];
  doubleRound: boolean;
  qualifyPerGroup: number;
  bestRemaining: number;
  swissRounds: number;
  swissFirstRound: SwissFirstRound;
  swissTiebreakers: SwissTiebreak[];
  buchholzCutMode: "lowest" | "highest";
  cycles: number;
  fixedFormation: "manual" | "random" | "seeded";
  individualStandings: boolean;
  fixedTeams: FixedTeamDefinition[];
  tiebreakers: RoundRobinTiebreak[];
  doublesTiebreakers: DoublesTiebreak[];
  qualifyCount: number;
  repechageCount: number;
  gameSelection: GameSelectionConfig;
}

export interface PhaseWriteFields {
  name: string;
  format_type: FormatType;
  format_config: FormatConfig;
  advance_count: number | null;
}

export type PhaseFormResult =
  | { ok: true; fields: PhaseWriteFields }
  | { ok: false; message: string };

export interface PhaseEstimate {
  participants: number;
  rounds: number;
  matches: number;
  byes: number;
  alerts: string[];
}

export function phaseRowToFormValues(stage: StageRow): PhaseFormValues {
  const group = stage.format_config as Partial<GroupStageConfig>;
  const swiss = stage.format_config as Partial<SwissConfig>;
  const doubles = stage.format_config as Partial<RoundRobinDoublesConfig>;
  const elimination = stage.format_config as Partial<EliminationConfig>;
  const roundRobin = stage.format_config as Partial<RoundRobinConfig>;
  const fixed = stage.format_config as Partial<FixedDoublesConfig>;
  const commonRules = stage.format_config as { timeLimitMinutes?: number; woWinnerScore?: number; woLoserScore?: number };
  const selectionRules = stage.format_config as { gameSelection?: Partial<GameSelectionConfig> };

  return {
    name: stage.name,
    formatType: stage.format_type,
    advanceCount: stage.advance_count ?? 4,
    pointsWin: group.pointsWin ?? swiss.pointsWin ?? doubles.pointsPerWin ?? 3,
    pointsDraw: group.pointsDraw ?? swiss.pointsDraw ?? 1,
    pointsLoss: group.pointsLoss ?? swiss.pointsLoss ?? 0,
    pointsWo: group.pointsWo ?? doubles.pointsWo ?? roundRobin.pointsWo ?? 3,
    pointsBye: swiss.pointsBye ?? 3,
    timeLimitMinutes: commonRules.timeLimitMinutes ?? 0,
    woWinnerScore: commonRules.woWinnerScore ?? 1,
    woLoserScore: commonRules.woLoserScore ?? 0,
    allowDraw: group.allowDraw ?? swiss.allowDraw ?? false,
    vetoesPerPlayer: doubles.vetoesPerPlayer ?? 2,
    maxPartners: doubles.maxPartners ?? 0,
    minimumRestRounds: doubles.minimumRestRounds ?? 0,
    maxConsecutiveMatches: doubles.maxConsecutiveMatches ?? 0,
    oneVsOneTiebreak: doubles.oneVsOneTiebreak ?? false,
    blockedPartnerships: doubles.blockedPartnerships ?? [],
    allowGrandFinalReset: elimination.allowGrandFinalReset ?? true,
    eliminationDistribution: elimination.distribution ?? "seeded",
    byeAssignment: elimination.byeAssignment ?? "best_ranked",
    bestOf: elimination.bestOf ?? 1,
    semifinalBestOf: elimination.semifinalBestOf ?? elimination.bestOf ?? 1,
    finalBestOf: elimination.finalBestOf ?? elimination.bestOf ?? 1,
    thirdPlace: elimination.thirdPlace === "none" || elimination.thirdPlace === undefined
      ? "match"
      : elimination.thirdPlace,
    manualOrder: elimination.manualOrder ?? [],
    eliminationPots: elimination.pots ?? [],
    byePlayerIds: elimination.byePlayerIds ?? [],
    directEntryCount: elimination.directEntryCount ?? 0,
    groupCount: group.groupCount ?? 2,
    distribution: group.distribution ?? "seeded",
    unequalComparison: group.unequalComparison ?? "win_rate",
    groupSizes: group.groupSizes ?? [],
    pots: group.pots ?? [],
    manualGroups: group.manualGroups ?? [],
    doubleRound: group.doubleRound ?? group.cycles === 2,
    qualifyPerGroup: group.qualifyPerGroup ?? 2,
    bestRemaining: group.bestRemaining ?? 0,
    swissRounds: swiss.rounds ?? 4,
    swissFirstRound: swiss.firstRound ?? "split",
    swissTiebreakers: swiss.tiebreakers ?? [
      "points", "buchholz", "buchholz_cut", "sonneborn_berger",
      "head_to_head", "wins", "opponent_average", "seed",
    ],
    buchholzCutMode: swiss.buchholzCutMode ?? "lowest",
    cycles: stage.format_type === "group_stage"
      ? groupStageCycles({ cycles: group.cycles, doubleRound: group.doubleRound ?? false })
      : roundRobin.cycles ?? 1,
    fixedFormation: fixed.formation ?? "manual",
    individualStandings: fixed.individualStandings ?? false,
    fixedTeams: fixed.teams ?? [],
    tiebreakers: group.tiebreakers ?? roundRobin.tiebreakers ?? DEFAULT_ROUND_ROBIN_CONFIG.tiebreakers,
    doublesTiebreakers: doubles.tiebreakers ?? [
      "points", "wins", "head_to_head", "goal_diff", "score_for", "partners", "fewest_losses",
    ],
    qualifyCount: roundRobin.qualifyCount ?? 0,
    repechageCount: roundRobin.repechageCount ?? 0,
    gameSelection: normalizeGameSelectionConfig(selectionRules.gameSelection),
  };
}

export function buildPhaseWriteFields(
  values: PhaseFormValues,
  isFirstStage: boolean,
  /**
   * Rotas que saem desta fase. Quando vêm, "classificados por grupo" e
   * "melhores restantes" são deduzidos delas em vez de perguntados. Omitir é
   * pedir para manter o que já estava salvo.
   */
  rotasDaFase?: Rota[]
): PhaseFormResult {
  const name = values.name.trim();
  if (!name || name.length > 60) {
    return { ok: false, message: "O nome da fase deve ter entre 1 e 60 caracteres." };
  }
  if (!isFirstStage && (!Number.isInteger(values.advanceCount) || values.advanceCount < 2 || values.advanceCount > 512)) {
    return { ok: false, message: "A quantidade que avança deve ficar entre 2 e 512." };
  }
  if (![values.pointsWin, values.pointsDraw, values.pointsLoss, values.pointsWo].every(Number.isFinite)) {
    return { ok: false, message: "Informe valores válidos para a pontuação." };
  }
  if (!Number.isInteger(values.timeLimitMinutes) || values.timeLimitMinutes < 0 || values.timeLimitMinutes > 1440) {
    return { ok: false, message: "O limite de tempo deve ficar entre 0 e 1.440 minutos." };
  }
  if (![values.woWinnerScore, values.woLoserScore].every((value) => Number.isFinite(value) && value >= 0)) {
    return { ok: false, message: "Informe placares de W.O. válidos e não negativos." };
  }
  if (
    !Number.isInteger(values.gameSelection.specialtyRounds) ||
    values.gameSelection.specialtyRounds < 1 ||
    values.gameSelection.specialtyRounds > 20 ||
    !Number.isInteger(values.gameSelection.vetoesPerParticipant) ||
    values.gameSelection.vetoesPerParticipant < 0 ||
    values.gameSelection.vetoesPerParticipant > 20
  ) {
    return { ok: false, message: "Rounds de especialidade e vetos devem ficar entre os limites informados." };
  }

  const matchRules = {
    timeLimitMinutes: values.timeLimitMinutes || undefined,
    woWinnerScore: values.woWinnerScore,
    woLoserScore: values.woLoserScore,
    gameSelection: normalizeGameSelectionConfig(values.gameSelection),
  };
  if (
    ["round_robin", "fixed_doubles", "group_stage"].includes(values.formatType) &&
    (values.tiebreakers.length === 0 || new Set(values.tiebreakers).size !== values.tiebreakers.length)
  ) {
    return { ok: false, message: "Escolha ao menos um critério de desempate, sem repetições." };
  }
  if (
    values.formatType === "round_robin_doubles" &&
    (values.doublesTiebreakers.length === 0 || new Set(values.doublesTiebreakers).size !== values.doublesTiebreakers.length)
  ) {
    return { ok: false, message: "Escolha ao menos um critério para a classificação individual." };
  }

  let formatConfig: FormatConfig = {};
  if (values.formatType === "round_robin_doubles") {
    if (![values.vetoesPerPlayer, values.maxPartners, values.minimumRestRounds, values.maxConsecutiveMatches]
      .every((value) => Number.isInteger(value) && value >= 0)) {
      return { ok: false, message: "Vetos, parceiros e intervalos precisam ser números inteiros não negativos." };
    }
    formatConfig = {
      ...matchRules,
      pointsPerWin: values.pointsWin,
      pointsDraw: values.pointsDraw,
      pointsLoss: values.pointsLoss,
      pointsWo: values.pointsWo,
      allowDraw: values.allowDraw,
      vetoesPerPlayer: values.vetoesPerPlayer,
      maxPartners: values.maxPartners > 0 ? values.maxPartners : null,
      blockedPartnerships: values.blockedPartnerships,
      minimumRestRounds: values.minimumRestRounds,
      maxConsecutiveMatches: values.maxConsecutiveMatches,
      oneVsOneTiebreak: values.oneVsOneTiebreak,
      tiebreakers: values.doublesTiebreakers,
    };
  } else if (values.formatType === "round_robin" || values.formatType === "fixed_doubles") {
    if (
      !Number.isInteger(values.cycles) ||
      values.cycles < MIN_MATCHES_PER_OPPONENT ||
      values.cycles > MAX_MATCHES_PER_OPPONENT
    ) {
      return {
        ok: false,
        message: `As partidas contra cada adversário devem ficar entre ${MIN_MATCHES_PER_OPPONENT} e ${MAX_MATCHES_PER_OPPONENT}.`,
      };
    }
    const common: RoundRobinConfig = {
      ...DEFAULT_ROUND_ROBIN_CONFIG,
      ...matchRules,
      cycles: values.cycles,
      pointsWin: values.pointsWin,
      pointsDraw: values.pointsDraw,
      pointsLoss: values.pointsLoss,
      pointsWo: values.pointsWo,
      allowDraw: values.allowDraw,
      tiebreakers: values.tiebreakers,
      qualifyCount: values.qualifyCount,
      repechageCount: values.repechageCount,
    };
    formatConfig = values.formatType === "fixed_doubles"
      ? {
          ...DEFAULT_FIXED_DOUBLES_CONFIG,
          ...common,
          formation: values.fixedFormation,
          teams: values.fixedTeams,
          individualStandings: values.individualStandings,
        } satisfies FixedDoublesConfig
      : common;
  } else if (values.formatType === "group_stage") {
    // Mesmo teto do assistente (LIMITS.groupCount): antes uma tela aceitava
    // até 32 e a outra até 26, e a mesma fase válida aqui era inválida lá.
    if (!Number.isInteger(values.groupCount) || values.groupCount < 1 || values.groupCount > LIMITS.groupCount) {
      return { ok: false, message: `A quantidade de grupos deve ficar entre 1 e ${LIMITS.groupCount}.` };
    }
    // Quem passa sai das rotas, que o organizador já declarou. Sem elas
    // (chamador que não as tem), mantemos o que estava salvo: derivar de uma
    // lista vazia gravaria "ninguém passa" por cima de uma fase boa.
    const vagas = rotasDaFase
      ? distribuicaoDeVagas(vagasQueAvancam(rotasDaFase), values.groupCount)
      : { qualifyPerGroup: values.qualifyPerGroup, bestRemaining: values.bestRemaining };

    if (!Number.isInteger(vagas.qualifyPerGroup) || vagas.qualifyPerGroup < 0) {
      return { ok: false, message: "A quantidade de classificados por grupo é inválida." };
    }
    if (!Number.isInteger(vagas.bestRemaining) || vagas.bestRemaining < 0) {
      return { ok: false, message: "A quantidade de melhores restantes não pode ser negativa." };
    }
    if (
      !Number.isInteger(values.cycles) ||
      values.cycles < MIN_MATCHES_PER_OPPONENT ||
      values.cycles > MAX_MATCHES_PER_OPPONENT
    ) {
      return {
        ok: false,
        message: `As partidas contra cada adversário devem ficar entre ${MIN_MATCHES_PER_OPPONENT} e ${MAX_MATCHES_PER_OPPONENT}.`,
      };
    }
    formatConfig = {
      ...matchRules,
      groupCount: values.groupCount,
      distribution: values.distribution,
      cycles: values.cycles,
      doubleRound: values.cycles === 2,
      pointsWin: values.pointsWin,
      pointsDraw: values.pointsDraw,
      pointsLoss: values.pointsLoss,
      pointsWo: values.pointsWo,
      allowDraw: values.allowDraw,
      tiebreakers: values.tiebreakers,
      ...vagas,
      unequalComparison: values.unequalComparison,
      groupSizes: values.groupSizes.length ? values.groupSizes : undefined,
      pots: values.pots.length ? values.pots : undefined,
      manualGroups: values.manualGroups.length ? values.manualGroups : undefined,
    } satisfies GroupStageConfig;
  } else if (values.formatType === "swiss") {
    if (!Number.isInteger(values.swissRounds) || values.swissRounds < 1 || values.swissRounds > 20) {
      return { ok: false, message: "O Sistema suíço deve ter entre 1 e 20 rodadas." };
    }
    if (!Number.isFinite(values.pointsBye)) {
      return { ok: false, message: "Informe uma pontuação válida para a folga." };
    }
    if (values.swissTiebreakers.length === 0 || new Set(values.swissTiebreakers).size !== values.swissTiebreakers.length) {
      return { ok: false, message: "Escolha ao menos um critério de desempate, sem repetições." };
    }
    formatConfig = {
      ...matchRules,
      rounds: values.swissRounds,
      pointsWin: values.pointsWin,
      pointsDraw: values.pointsDraw,
      pointsLoss: values.pointsLoss,
      pointsBye: values.pointsBye,
      allowDraw: values.allowDraw,
      firstRound: values.swissFirstRound,
      tiebreakers: values.swissTiebreakers,
      buchholzCutMode: values.buchholzCutMode,
    } satisfies SwissConfig;
  } else if (values.formatType === "single_elimination" || values.formatType === "double_elimination") {
    if (![values.bestOf, values.semifinalBestOf, values.finalBestOf].every((value) => Number.isInteger(value) && value >= 1 && value <= 99 && value % 2 === 1)) {
      return { ok: false, message: "Os confrontos devem usar uma quantidade ímpar entre 1 e 99." };
    }
    formatConfig = {
      ...matchRules,
      allowGrandFinalReset: values.formatType === "double_elimination" ? values.allowGrandFinalReset : undefined,
      distribution: values.eliminationDistribution,
      byeAssignment: values.byeAssignment,
      bestOf: values.bestOf,
      semifinalBestOf: values.semifinalBestOf,
      finalBestOf: values.finalBestOf,
      thirdPlace: values.formatType === "single_elimination" ? "match" : "none",
      manualOrder: values.manualOrder,
      pots: values.eliminationPots,
      byePlayerIds: values.byePlayerIds,
      directEntryCount: values.directEntryCount,
      allowDraw: false,
    } satisfies EliminationConfig;
  }

  return {
    ok: true,
    fields: {
      name,
      format_type: values.formatType,
      format_config: formatConfig,
      advance_count: isFirstStage ? null : values.advanceCount,
    },
  };
}

function nextPowerOfTwo(value: number): number {
  let result = 1;
  while (result < value) result *= 2;
  return result;
}

function groupSizes(participants: number, groups: number): number[] {
  const safeGroups = Math.max(1, Math.min(groups, participants));
  return Array.from(
    { length: safeGroups },
    (_, index) => Math.floor(participants / safeGroups) + (index < participants % safeGroups ? 1 : 0)
  );
}

/** Calcula a prévia pedida pelo configurador sem gerar nem persistir partidas. */
export function estimatePhase(
  participants: number,
  formatType: FormatType,
  config: FormatConfig
): PhaseEstimate {
  if (participants < 2) {
    return {
      participants,
      rounds: 0,
      matches: 0,
      byes: 0,
      alerts: ["São necessários pelo menos 2 participantes para disputar a fase."],
    };
  }

  if (formatType === "single_elimination") {
    const bracketSize = nextPowerOfTwo(participants);
    const thirdPlaceRule = (config as Partial<EliminationConfig>).thirdPlace ?? "match";
    const thirdPlaceMatch = participants >= 4 && thirdPlaceRule === "match" ? 1 : 0;
    return {
      participants,
      rounds: Math.log2(bracketSize),
      matches: participants - 1 + thirdPlaceMatch,
      byes: bracketSize - participants,
      alerts: [],
    };
  }

  if (formatType === "double_elimination") {
    const bracketSize = nextPowerOfTwo(participants);
    const reset = (config as Partial<EliminationConfig>).allowGrandFinalReset ?? true;
    return {
      participants,
      rounds: Math.max(2, Math.log2(bracketSize) * 2),
      matches: participants * 2 - 2 + (reset ? 1 : 0),
      byes: bracketSize - participants,
      alerts: reset ? ["A estimativa inclui a possível partida extra da grande final."] : [],
    };
  }

  if (formatType === "swiss") {
    const swiss = config as Partial<SwissConfig>;
    const rounds = swiss.rounds ?? Math.ceil(Math.log2(participants));
    return {
      participants,
      rounds,
      matches: Math.floor(participants / 2) * rounds,
      byes: participants % 2 === 0 ? 0 : rounds,
      alerts: participants % 2 === 0 ? [] : ["Haverá uma folga equilibrada em cada rodada."],
    };
  }

  if (formatType === "group_stage") {
    const group = config as Partial<GroupStageConfig>;
    const sizes = groupSizes(participants, group.groupCount ?? 2);
    const cycles = groupStageCycles({
      cycles: group.cycles,
      doubleRound: group.doubleRound ?? false,
    });
    const largest = Math.max(...sizes);
    return {
      participants,
      rounds: (largest % 2 === 0 ? largest - 1 : largest) * cycles,
      matches: sizes.reduce((sum, size) => sum + (size * (size - 1)) / 2, 0) * cycles,
      byes: sizes.reduce(
        (total, size) => total + (size % 2 === 1 ? size * cycles : 0),
        0
      ),
      alerts:
        Math.max(...sizes) - Math.min(...sizes) > 0
          ? ["Os grupos terão tamanhos diferentes; a comparação geral deve usar aproveitamento."]
          : [],
    };
  }

  if (formatType === "round_robin") {
    const rules = config as Partial<RoundRobinConfig>;
    const cycles = rules.cycles ?? 1;
    return {
      participants,
      rounds: (participants % 2 === 0 ? participants - 1 : participants) * cycles,
      matches: (participants * (participants - 1)) / 2 * cycles,
      byes: participants % 2 === 0 ? 0 : cycles * participants,
      alerts: participants % 2 === 0 ? [] : ["Cada participante receberá uma folga por turno."],
    };
  }

  if (formatType === "fixed_doubles") {
    const rules = config as Partial<FixedDoublesConfig>;
    const cycles = rules.cycles ?? 1;
    const teamCount = rules.teams?.length || Math.floor(participants / 2);
    const alerts: string[] = [];
    if (participants % 2 !== 0) alerts.push("Há um jogador sem dupla; forme as duplas antes de gerar.");
    if (!rules.teams?.length) alerts.push("As duplas serão formadas automaticamente pela ordem das inscrições.");
    return {
      participants,
      rounds: teamCount < 2 ? 0 : (teamCount % 2 === 0 ? teamCount - 1 : teamCount) * cycles,
      matches: teamCount < 2 ? 0 : (teamCount * (teamCount - 1)) / 2 * cycles,
      byes: teamCount % 2 === 0 ? 0 : teamCount * cycles,
      alerts,
    };
  }

  const pairCount = (participants * (participants - 1)) / 2;
  const feasible = pairCount % 2 === 0;
  return {
    participants,
    rounds: participants % 2 === 0 ? participants - 1 : participants,
    matches: feasible ? pairCount / 2 : Math.floor(pairCount / 2),
    byes: participants % 4,
    alerts: feasible
      ? []
      : [
          "A quantidade de parcerias é ímpar: uma parceria será omitida de forma controlada e o sistema mostrará o alerta no histórico da fase.",
        ],
  };
}
