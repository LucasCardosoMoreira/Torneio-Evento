import { describe, expect, it } from "vitest";
import {
  defaultCreationRoutes,
  draftPhaseId,
  normalizeCreationRoutes,
  routeToCreationPayload,
} from "./creation";

describe("rotas definidas durante a criação", () => {
  it("cria avanço e eliminação explícita entre fases", () => {
    const routes = defaultCreationRoutes([4, 4, 1]);
    expect(routes).toHaveLength(4);
    expect(routes[0]).toMatchObject({
      faseOrigemId: draftPhaseId(0),
      faseDestinoId: draftPhaseId(1),
      posicaoInicial: 1,
      posicaoFinal: 4,
    });
    expect(routes[1]).toMatchObject({
      faseOrigemId: draftPhaseId(0),
      faseDestinoId: null,
      posicaoInicial: 5,
      posicaoFinal: null,
      situacao: "eliminado",
    });
  });

  it("serializa o fluxo 1 → 3 → 2 sem depender da numeração", () => {
    const payload = routeToCreationPayload({
      id: "rota-1",
      faseOrigemId: draftPhaseId(2),
      faseDestinoId: draftPhaseId(1),
      nome: "1º colocado",
      tipo: "faixa_de_posicoes",
      posicaoInicial: 1,
      posicaoFinal: 1,
      situacao: "classificado",
      maximo: null,
      prioridade: 1,
      porGrupo: null,
    });
    expect(payload).toMatchObject({ sourcePhaseIndex: 2, destinationPhaseIndex: 1 });
  });

  it("rejeita autorreferência e eliminação com destino na API", () => {
    const base = {
      sourcePhaseIndex: 0,
      destinationPhaseIndex: 0,
      name: "1º colocado",
      type: "faixa_de_posicoes",
      positionStart: 1,
      positionEnd: 1,
      situation: "classificado",
      priority: 1,
      automatic: true,
      preserveSeed: true,
    };
    expect(normalizeCreationRoutes([base], 2)).toMatchObject({ ok: false });
    expect(normalizeCreationRoutes([{ ...base, destinationPhaseIndex: 1, situation: "eliminado" }], 2))
      .toMatchObject({ ok: false });
  });
});
