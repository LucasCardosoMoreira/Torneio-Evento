import { groupStageCycles, type GroupStageConfig } from "../formats/groupStage/types";
import {
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
} from "../formats/roundRobin/types";
import type { SwissConfig } from "../formats/swiss/types";
import type {
  ChallongeGroupStageOptions,
  ChallongeMatchResultDocument,
  ChallongeMatchResultInput,
  ChallongeParticipantSource,
  ChallongeParticipantsDocument,
  ChallongePlanResult,
  ChallongeRoundRobinOptions,
  ChallongeStageInput,
  ChallongeSwissOptions,
  ChallongeTournamentAttributes,
  ChallongeTournamentPlanInput,
  ChallongeTournamentType,
} from "./types";

const CORE_LIMITATIONS = [
  "O EVENTO continua responsável por jogos por fase, séries, W.O., histórico e rotas personalizadas.",
];

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function tournamentTypeForElimination(stage: ChallongeStageInput): ChallongeTournamentType | null {
  if (stage.formatType === "single_elimination") return "single elimination";
  if (stage.formatType === "double_elimination") return "double elimination";
  return null;
}

function validateGroupConfig(config: GroupStageConfig): string[] {
  const reasons: string[] = [];
  const cycles = groupStageCycles(config);
  if (!isPositiveInteger(config.groupCount)) reasons.push("A quantidade de grupos é inválida.");
  if (!isPositiveInteger(config.qualifyPerGroup)) reasons.push("A quantidade de classificados por grupo é inválida.");
  if (
    !Number.isInteger(cycles) ||
    cycles < MIN_MATCHES_PER_OPPONENT ||
    cycles > MAX_MATCHES_PER_OPPONENT
  ) {
    reasons.push(
      `As partidas contra cada adversário devem ficar entre ${MIN_MATCHES_PER_OPPONENT} e ${MAX_MATCHES_PER_OPPONENT}.`
    );
  }
  if (config.bestRemaining !== 0) {
    reasons.push("A classificação de melhores não classificados deve continuar no motor do EVENTO.");
  }
  if (config.pointsLoss !== 0) {
    reasons.push("O Challonge não expõe pontuação por derrota nessa configuração.");
  }
  return reasons;
}

function roundRobinOptions(config: GroupStageConfig): ChallongeRoundRobinOptions {
  return {
    iterations: groupStageCycles(config),
    pts_for_game_win: 0,
    pts_for_game_tie: 0,
    pts_for_match_win: config.pointsWin,
    pts_for_match_tie: config.allowDraw ? config.pointsDraw : 0,
  };
}

function swissOptions(config: SwissConfig): ChallongeSwissOptions {
  return {
    rounds: config.rounds,
    pts_for_game_win: 0,
    pts_for_game_tie: 0,
    pts_for_match_win: config.pointsWin,
    pts_for_match_tie: config.allowDraw ? config.pointsDraw : 0,
  };
}

function groupStageOptions(
  config: GroupStageConfig,
  participantCount: number
): ChallongeGroupStageOptions {
  return {
    stage_type: "round robin",
    group_size: participantCount / config.groupCount,
    participant_count_to_advance_per_group: config.qualifyPerGroup,
    rr_iterations: groupStageCycles(config),
    rr_pts_for_game_win: 0,
    rr_pts_for_game_tie: 0,
    rr_pts_for_match_win: config.pointsWin,
    rr_pts_for_match_tie: config.allowDraw ? config.pointsDraw : 0,
    split_participants: false,
  };
}

function baseAttributes(
  input: ChallongeTournamentPlanInput,
  tournamentType: ChallongeTournamentType
): ChallongeTournamentAttributes {
  const gameName = input.gameName?.trim();
  return {
    name: input.name.trim(),
    tournament_type: tournamentType,
    private: input.private ?? true,
    ...(gameName ? { game_name: gameName } : {}),
    description: "Sincronizado pelo EVENTO.",
  };
}

/**
 * Traduz somente a interseção segura entre os motores do EVENTO e do Challonge.
 * Quando alguma regra seria perdida, o plano é recusado em vez de degradar o torneio silenciosamente.
 */
export function buildChallongeTournamentPlan(
  input: ChallongeTournamentPlanInput
): ChallongePlanResult {
  const commonReasons: string[] = [];
  if (!input.name.trim()) commonReasons.push("O torneio precisa ter nome.");
  if (!Number.isInteger(input.participantCount) || input.participantCount < 2) {
    commonReasons.push("São necessários pelo menos dois participantes.");
  }
  if (input.stages.length === 0) commonReasons.push("O torneio precisa ter ao menos uma fase.");
  if (input.stages.length > 2) {
    commonReasons.push("Fluxos com mais de duas fases permanecem no motor de rotas do EVENTO.");
  }
  if (commonReasons.length > 0) return { ok: false, reasons: commonReasons };

  const [first, second] = input.stages;

  if (input.stages.length === 1) {
    const eliminationType = tournamentTypeForElimination(first);
    if (eliminationType) {
      return {
        ok: true,
        document: { data: { type: "tournament", attributes: baseAttributes(input, eliminationType) } },
        limitations: CORE_LIMITATIONS,
      };
    }

    if (first.formatType === "swiss") {
      const config = first.formatConfig as SwissConfig;
      const reasons: string[] = [];
      if (!isPositiveInteger(config.rounds)) reasons.push("A quantidade de rodadas do Sistema suíço é inválida.");
      if (config.pointsLoss !== 0) reasons.push("O Challonge não expõe pontuação por derrota no Sistema suíço.");
      if (config.pointsBye !== config.pointsWin) {
        reasons.push("A pontuação por folga precisa ser igual à pontuação por vitória para sincronizar.");
      }
      if (reasons.length > 0) return { ok: false, reasons };

      const attributes = baseAttributes(input, "swiss");
      attributes.swiss_options = swissOptions(config);
      return {
        ok: true,
        document: { data: { type: "tournament", attributes } },
        limitations: CORE_LIMITATIONS,
      };
    }

    if (first.formatType === "group_stage") {
      const config = first.formatConfig as GroupStageConfig;
      const reasons = validateGroupConfig(config);
      if (config.groupCount !== 1) {
        reasons.push("Vários grupos no Challonge exigem uma segunda fase eliminatória compatível.");
      }
      if (reasons.length > 0) return { ok: false, reasons };

      const attributes = baseAttributes(input, "round robin");
      attributes.round_robin_options = roundRobinOptions(config);
      return {
        ok: true,
        document: { data: { type: "tournament", attributes } },
        limitations: CORE_LIMITATIONS,
      };
    }

    return {
      ok: false,
      reasons: ["Duplas rotativas não podem ser representadas sem perda de regras no Challonge."],
    };
  }

  if (first.formatType !== "group_stage") {
    return {
      ok: false,
      reasons: ["O formato de duas fases do Challonge exige grupos seguidos de uma fase eliminatória."],
    };
  }

  const finalType = tournamentTypeForElimination(second);
  if (!finalType) {
    return {
      ok: false,
      reasons: ["A segunda fase precisa ser mata-mata simples ou mata-mata duplo."],
    };
  }

  const config = first.formatConfig as GroupStageConfig;
  const reasons = validateGroupConfig(config);
  if (config.groupCount < 2) reasons.push("A primeira fase precisa ter pelo menos dois grupos.");
  if (input.participantCount % config.groupCount !== 0) {
    reasons.push("Os grupos precisam ter o mesmo tamanho para sincronizar com o Challonge.");
  }
  if (isPositiveInteger(config.groupCount)) {
    const groupSize = input.participantCount / config.groupCount;
    if (Number.isInteger(groupSize) && config.qualifyPerGroup >= groupSize) {
      reasons.push("A quantidade de classificados deve ser menor que o tamanho do grupo.");
    }
  }
  if (reasons.length > 0) return { ok: false, reasons };

  const attributes = baseAttributes(input, finalType);
  attributes.group_stage_enabled = true;
  attributes.group_stage_options = groupStageOptions(config, input.participantCount);
  return {
    ok: true,
    document: { data: { type: "tournament", attributes } },
    limitations: CORE_LIMITATIONS,
  };
}

export function buildChallongeParticipantsDocument(
  participants: ChallongeParticipantSource[]
): { document: ChallongeParticipantsDocument; sourcePlayerIds: string[] } {
  if (participants.length < 2) throw new Error("São necessários pelo menos dois participantes.");

  const ordered = participants
    .map((participant, index) => ({ ...participant, index, name: participant.name.trim() }))
    .sort((a, b) => {
      if (a.seed === null && b.seed === null) return a.index - b.index;
      if (a.seed === null) return 1;
      if (b.seed === null) return -1;
      return a.seed - b.seed || a.index - b.index;
    });

  if (ordered.some((participant) => !participant.eventPlayerId.trim() || !participant.name)) {
    throw new Error("Todos os participantes precisam ter identificador e nome.");
  }
  if (new Set(ordered.map((participant) => participant.eventPlayerId)).size !== ordered.length) {
    throw new Error("O mesmo participante não pode ser enviado duas vezes.");
  }

  return {
    document: {
      data: {
        type: "Participants",
        attributes: { participants: ordered.map((participant) => ({ name: participant.name })) },
      },
    },
    sourcePlayerIds: ordered.map((participant) => participant.eventPlayerId),
  };
}

export function buildChallongeMatchResultDocument(
  input: ChallongeMatchResultInput
): ChallongeMatchResultDocument {
  const ids = [input.homeParticipantId.trim(), input.awayParticipantId.trim()];
  if (!ids[0] || !ids[1] || ids[0] === ids[1]) {
    throw new Error("Os dois participantes externos precisam ser diferentes e válidos.");
  }
  if (!Number.isFinite(input.homeScore) || !Number.isFinite(input.awayScore)) {
    throw new Error("O placar precisa ser numérico.");
  }
  if (input.winnerParticipantId !== null && !ids.includes(input.winnerParticipantId)) {
    throw new Error("O vencedor precisa participar da partida.");
  }
  if (input.winnerParticipantId === null && input.homeScore !== input.awayScore) {
    throw new Error("Somente placares iguais podem ser enviados como empate.");
  }

  return {
    data: {
      type: "Match",
      attributes: {
        match: [
          {
            participant_id: ids[0],
            score_set: String(input.homeScore),
            ...(input.winnerParticipantId === ids[0] ? { advancing: true as const } : {}),
          },
          {
            participant_id: ids[1],
            score_set: String(input.awayScore),
            ...(input.winnerParticipantId === ids[1] ? { advancing: true as const } : {}),
          },
        ],
      },
    },
  };
}
