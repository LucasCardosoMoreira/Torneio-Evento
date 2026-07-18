import { describe, expect, it } from "vitest";
import type { RouteRow } from "./db";
import { buildRouteWriteFields, emptyRouteFormValues, routeRowToFormValues } from "./form";

function row(patch: Partial<RouteRow> = {}): RouteRow {
  return {
    id: "rota-1",
    tournament_id: "torneio-1",
    source_phase_id: "fase-1",
    destination_phase_id: "fase-2",
    route_name: "1º ao 4º",
    selection_type: "faixa_de_posicoes",
    position_start: 1,
    position_end: 4,
    per_group: null,
    status_result: "classificado",
    max_participants: null,
    priority: 2,
    automatic: true,
    preserve_seed: true,
    config: {},
    created_at: "2026-07-16T00:00:00Z",
    updated_at: "2026-07-16T00:00:00Z",
    ...patch,
  };
}

describe("formulário de rotas", () => {
  it("preenche a edição com todos os valores persistidos", () => {
    expect(
      routeRowToFormValues(
        row({
          route_name: "Repescagem",
          position_start: 5,
          position_end: 8,
          status_result: "repescagem",
          priority: 3,
          automatic: false,
          preserve_seed: false,
        })
      )
    ).toEqual({
      nome: "Repescagem",
      tipo: "faixa_de_posicoes",
      inicio: 5,
      fim: 8,
      porGrupo: "",
      maximo: "",
      destino: "fase-2",
      situacao: "repescagem",
      prioridade: 3,
      automatico: false,
      preservarCabeca: false,
      participantIds: [],
    });
  });

  it("gera um nome em português quando o organizador deixa o nome vazio", () => {
    const result = buildRouteWriteFields({
      ...emptyRouteFormValues("fase-2", 1),
      inicio: 7,
      fim: 10,
    });
    expect(result).toMatchObject({ ok: true, fields: { route_name: "7º ao 10º" } });
  });

  it("transforma uma faixa sem destino em eliminação", () => {
    const result = buildRouteWriteFields({
      ...emptyRouteFormValues("", 2),
      inicio: 9,
      fim: "",
      situacao: "eliminado",
    });
    expect(result).toMatchObject({
      ok: true,
      fields: {
        destination_phase_id: null,
        selection_type: "eliminacao",
        status_result: "eliminado",
        position_start: 9,
        position_end: null,
      },
    });
  });

  it("mantém destino, situação e prioridade ao editar uma repescagem", () => {
    const result = buildRouteWriteFields({
      ...routeRowToFormValues(row()),
      nome: "7º ao 9º para a repescagem",
      inicio: 7,
      fim: 9,
      destino: "fase-repescagem",
      situacao: "repescagem",
      prioridade: 4,
    });
    expect(result).toMatchObject({
      ok: true,
      fields: {
        route_name: "7º ao 9º para a repescagem",
        destination_phase_id: "fase-repescagem",
        status_result: "repescagem",
        priority: 4,
      },
    });
  });

  it("permite registrar o campeão sem enviar para outra fase", () => {
    const result = buildRouteWriteFields({
      ...emptyRouteFormValues("", 1),
      tipo: "campeao_da_fase",
      situacao: "campeao",
    });
    expect(result).toMatchObject({
      ok: true,
      fields: {
        destination_phase_id: null,
        selection_type: "campeao_da_fase",
        status_result: "campeao",
      },
    });
  });

  it("rejeita uma faixa invertida antes de chamar o banco", () => {
    const result = buildRouteWriteFields({
      ...emptyRouteFormValues("fase-2", 1),
      inicio: 8,
      fim: 3,
    });
    expect(result).toEqual({
      ok: false,
      message: "A posição final deve ser igual ou maior que a inicial.",
    });
  });

  it("persiste e exige os participantes da seleção manual", () => {
    expect(buildRouteWriteFields({
      ...emptyRouteFormValues("fase-2", 1),
      tipo: "selecao_manual",
      participantIds: [],
    })).toMatchObject({ ok: false });

    expect(buildRouteWriteFields({
      ...emptyRouteFormValues("fase-2", 1),
      tipo: "selecao_manual",
      participantIds: ["jogador-1", "jogador-2"],
    })).toMatchObject({
      ok: true,
      fields: { config: { participantIds: ["jogador-1", "jogador-2"] } },
    });
  });
});
