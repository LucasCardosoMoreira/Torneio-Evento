import { describe, expect, it } from "vitest";
import type { GroupStageConfig } from "../formats/groupStage/types";
import type { SwissConfig } from "../formats/swiss/types";
import {
  buildChallongeMatchResultDocument,
  buildChallongeParticipantsDocument,
  buildChallongeTournamentPlan,
} from "./payloads";

const groupConfig: GroupStageConfig = {
  groupCount: 2,
  distribution: "seeded",
  doubleRound: false,
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  allowDraw: true,
  qualifyPerGroup: 2,
  bestRemaining: 0,
};

const swissConfig: SwissConfig = {
  rounds: 4,
  pointsWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  pointsBye: 3,
  allowDraw: true,
};

describe("integração opcional com Challonge", () => {
  it("traduz mata-mata simples sem expor configuração privada", () => {
    const result = buildChallongeTournamentPlan({
      name: " Copa EVENTO ",
      participantCount: 8,
      stages: [{ formatType: "single_elimination", formatConfig: {} }],
    });

    expect(result).toMatchObject({
      ok: true,
      document: {
        data: {
          type: "tournament",
          attributes: {
            name: "Copa EVENTO",
            tournament_type: "single elimination",
            private: true,
          },
        },
      },
    });
  });

  it("traduz Sistema suíço e sua pontuação compatível", () => {
    const result = buildChallongeTournamentPlan({
      name: "Suíço",
      participantCount: 12,
      stages: [{ formatType: "swiss", formatConfig: swissConfig }],
    });

    expect(result).toMatchObject({
      ok: true,
      document: {
        data: {
          attributes: {
            tournament_type: "swiss",
            swiss_options: { rounds: 4, pts_for_match_win: 3, pts_for_match_tie: 1 },
          },
        },
      },
    });
  });

  it("traduz grupos iguais seguidos de mata-mata", () => {
    const result = buildChallongeTournamentPlan({
      name: "Grupos e final",
      participantCount: 8,
      stages: [
        { formatType: "group_stage", formatConfig: groupConfig },
        { formatType: "single_elimination", formatConfig: {} },
      ],
    });

    expect(result).toMatchObject({
      ok: true,
      document: {
        data: {
          attributes: {
            tournament_type: "single elimination",
            group_stage_enabled: true,
            group_stage_options: {
              group_size: 4,
              participant_count_to_advance_per_group: 2,
              rr_pts_for_match_win: 3,
              rr_pts_for_match_tie: 1,
            },
          },
        },
      },
    });
  });

  it("preserva três encontros por adversário no plano do Challonge", () => {
    const result = buildChallongeTournamentPlan({
      name: "Grupos em três turnos",
      participantCount: 8,
      stages: [
        { formatType: "group_stage", formatConfig: { ...groupConfig, cycles: 3 } },
        { formatType: "single_elimination", formatConfig: {} },
      ],
    });
    expect(result).toMatchObject({
      ok: true,
      document: { data: { attributes: { group_stage_options: { rr_iterations: 3 } } } },
    });
  });

  it("recusa uma quantidade de encontros fora do limite local", () => {
    const result = buildChallongeTournamentPlan({
      name: "Grupos inválidos",
      participantCount: 8,
      stages: [
        { formatType: "group_stage", formatConfig: { ...groupConfig, cycles: 21 } },
        { formatType: "single_elimination", formatConfig: {} },
      ],
    });

    expect(result).toMatchObject({ ok: false });
  });

  it("recusa grupos desiguais para não perder regras do EVENTO", () => {
    const result = buildChallongeTournamentPlan({
      name: "Grupos desiguais",
      participantCount: 10,
      stages: [
        { formatType: "group_stage", formatConfig: { ...groupConfig, groupCount: 3 } },
        { formatType: "single_elimination", formatConfig: {} },
      ],
    });

    expect(result).toEqual({
      ok: false,
      reasons: ["Os grupos precisam ter o mesmo tamanho para sincronizar com o Challonge."],
    });
  });

  it("mantém duplas rotativas no motor próprio", () => {
    const result = buildChallongeTournamentPlan({
      name: "Duplas",
      participantCount: 8,
      stages: [
        {
          formatType: "round_robin_doubles",
          formatConfig: { pointsPerWin: 3, vetoesPerPlayer: 2 },
        },
      ],
    });

    expect(result).toEqual({
      ok: false,
      reasons: ["Duplas rotativas não podem ser representadas sem perda de regras no Challonge."],
    });
  });

  it("ordena participantes pelo cabeça de chave e preserva o vínculo local", () => {
    const result = buildChallongeParticipantsDocument([
      { eventPlayerId: "p3", name: "Terceiro", seed: null },
      { eventPlayerId: "p2", name: "Segundo", seed: 2 },
      { eventPlayerId: "p1", name: "Primeiro", seed: 1 },
    ]);

    expect(result.sourcePlayerIds).toEqual(["p1", "p2", "p3"]);
    expect(result.document.data.attributes.participants).toEqual([
      { name: "Primeiro" },
      { name: "Segundo" },
      { name: "Terceiro" },
    ]);
  });

  it("gera o documento de resultado com apenas o vencedor avançando", () => {
    expect(
      buildChallongeMatchResultDocument({
        homeParticipantId: "11",
        awayParticipantId: "22",
        homeScore: 4,
        awayScore: 2,
        winnerParticipantId: "11",
      })
    ).toEqual({
      data: {
        type: "Match",
        attributes: {
          match: [
            { participant_id: "11", score_set: "4", advancing: true },
            { participant_id: "22", score_set: "2" },
          ],
        },
      },
    });
  });
});
