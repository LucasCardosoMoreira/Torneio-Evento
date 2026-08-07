import { describe, expect, it } from "vitest";
import { buildPhaseWriteFields, estimatePhase, phaseRowToFormValues } from "./config";
import { groupStageCycles, type GroupStageConfig } from "../formats/groupStage/types";
import type { StageRow } from "../supabase/types";

function stage(patch: Partial<StageRow> = {}): StageRow {
  return {
    id: "fase-1",
    tournament_id: "torneio-1",
    position: 1,
    name: "Grupos",
    format_type: "group_stage",
    format_config: {
      groupCount: 4,
      distribution: "random",
      doubleRound: true,
      pointsWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      allowDraw: true,
      qualifyPerGroup: 2,
      bestRemaining: 2,
    },
    status: "pending",
    advance_count: null,
    generated_data: null,
    created_at: "2026-07-16T00:00:00Z",
    ...patch,
  };
}

describe("configuração de fases", () => {
  it("carrega uma fase existente sem perder a configuração própria do formato", () => {
    expect(phaseRowToFormValues(stage())).toMatchObject({
      name: "Grupos",
      formatType: "group_stage",
      groupCount: 4,
      distribution: "random",
      doubleRound: true,
      cycles: 2,
      allowDraw: true,
      bestRemaining: 2,
    });
  });

  it("normaliza a configuração de grupos antes de persistir", () => {
    const values = phaseRowToFormValues(stage({ position: 2, advance_count: 12 }));
    const result = buildPhaseWriteFields({ ...values, name: "  Classificatória  " }, false);
    expect(result).toMatchObject({
      ok: true,
      fields: {
        name: "Classificatória",
        advance_count: 12,
        format_type: "group_stage",
        format_config: { groupCount: 4, pointsWin: 3, allowDraw: true },
      },
    });
  });

  it("persiste pontos de W.O. e critérios ordenados da fase de grupos", () => {
    const values = phaseRowToFormValues(stage());
    const result = buildPhaseWriteFields({
      ...values,
      pointsWo: 2,
      tiebreakers: ["points", "head_to_head", "score_against"],
    }, true);
    expect(result).toMatchObject({
      ok: true,
      fields: { format_config: { pointsWo: 2, tiebreakers: ["points", "head_to_head", "score_against"] } },
    });
  });

  it("mantém a regra de escolha de jogos ao editar a fase", () => {
    const values = phaseRowToFormValues(stage({
      format_config: {
        ...(stage().format_config as Record<string, unknown>),
        gameSelection: {
          mode: "home", specialtyRounds: 2, tiebreakSelection: "organizer",
          vetoesPerParticipant: 0, allowProductionOverride: true,
          avoidRepeatedGame: true,
        },
      },
    }));
    const result = buildPhaseWriteFields(values, true);
    expect(result).toMatchObject({
      ok: true,
      fields: { format_config: { gameSelection: { mode: "home" } } },
    });
  });

  it("mantém a primeira fase sem quantidade de avanço de uma fase anterior", () => {
    const result = buildPhaseWriteFields(phaseRowToFormValues(stage()), true);
    expect(result).toMatchObject({ ok: true, fields: { advance_count: null } });
  });

  it("estima mata-mata com terceiro lugar ativo e sem criar partida falsa para a folga", () => {
    expect(estimatePhase(7, "single_elimination", {})).toEqual({
      participants: 7,
      rounds: 3,
      matches: 7,
      byes: 1,
      alerts: [],
    });
  });

  it("carrega ida e volta legada como dois encontros por adversário", () => {
    const legacy = stage({
      format_config: {
        ...(stage().format_config as Record<string, unknown>),
        cycles: undefined,
        doubleRound: true,
      } as StageRow["format_config"],
    });
    expect(phaseRowToFormValues(legacy).cycles).toBe(2);
  });

  it("persiste e estima três encontros por adversário nos grupos", () => {
    const values = { ...phaseRowToFormValues(stage()), groupCount: 2, cycles: 3 };
    const result = buildPhaseWriteFields(values, true);
    expect(result).toMatchObject({
      ok: true,
      fields: { format_config: { cycles: 3, doubleRound: false } },
    });
    if (!result.ok) throw new Error(result.message);
    expect(groupStageCycles(result.fields.format_config as GroupStageConfig)).toBe(3);
    expect(estimatePhase(8, "group_stage", result.fields.format_config))
      .toMatchObject({ rounds: 9, matches: 36 });
  });

  it("conta uma folga por participante e por ciclo em grupo ímpar", () => {
    expect(estimatePhase(5, "group_stage", {
      groupCount: 1,
      distribution: "seeded",
      cycles: 3,
      doubleRound: false,
      pointsWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      allowDraw: false,
      qualifyPerGroup: 2,
      bestRemaining: 0,
    })).toMatchObject({ rounds: 15, matches: 30, byes: 15 });
  });

  it.each([0, 1.5, 21])("recusa %s encontros por adversário", (cycles) => {
    const result = buildPhaseWriteFields({ ...phaseRowToFormValues(stage()), cycles }, true);
    expect(result).toMatchObject({ ok: false });
  });

  it("estima grupos desiguais e avisa sobre a comparação geral", () => {
    const estimate = estimatePhase(10, "group_stage", {
      groupCount: 3,
      distribution: "seeded",
      doubleRound: false,
      pointsWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      allowDraw: false,
      qualifyPerGroup: 2,
      bestRemaining: 0,
    });
    expect(estimate).toMatchObject({ rounds: 3, matches: 12 });
    expect(estimate.alerts).toHaveLength(1);
  });

  it("estima o Sistema suíço ímpar sem contar folga como partida", () => {
    expect(
      estimatePhase(9, "swiss", {
        rounds: 4,
        pointsWin: 3,
        pointsDraw: 1,
        pointsLoss: 0,
        pointsBye: 3,
        allowDraw: false,
      })
    ).toMatchObject({ rounds: 4, matches: 16, byes: 4 });
  });

  it("preserva o formato suíço ao salvar uma fase editada", () => {
    const swissStage = stage({
      name: "Sistema suíço",
      format_type: "swiss",
      format_config: {
        rounds: 4,
        firstRound: "split",
        pointsWin: 3,
        pointsDraw: 1,
        pointsLoss: 0,
        pointsBye: 3,
        allowDraw: true,
        tiebreakers: ["buchholz", "sonneborn_berger"],
      },
    });

    const result = buildPhaseWriteFields(phaseRowToFormValues(swissStage), true);
    expect(result).toMatchObject({
      ok: true,
      fields: {
        format_type: "swiss",
        format_config: {
          rounds: 4,
          firstRound: "split",
        },
      },
    });
  });
});
