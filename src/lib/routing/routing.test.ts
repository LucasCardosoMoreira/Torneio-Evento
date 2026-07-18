import { describe, expect, it } from "vitest";
import { resolverRotas, participantesDaFase, folgasNecessarias } from "./resolve";
import { validarFluxo, preverParticipantes } from "./validate";
import type { FaseDoFluxo, Rota } from "./types";

function rota(p: Partial<Rota> & Pick<Rota, "id" | "faseOrigemId">): Rota {
  return {
    faseDestinoId: null,
    nome: p.id,
    tipo: "faixa_de_posicoes",
    posicaoInicial: null,
    posicaoFinal: null,
    situacao: "classificado",
    maximo: null,
    prioridade: 1,
    porGrupo: null,
    ...p,
  };
}

/* ==========================================================================
 * Fluxo obrigatório da especificação (§25):
 *
 *   Fase 1 — todos participam
 *     1º ao 6º  -> Fase 3 (classificação direta)
 *     7º ao 9º  -> Fase 2 (repescagem)
 *     10º+      -> eliminados
 *   Fase 2 — repescagem: 1º -> Fase 3, demais eliminados
 *   Fase 3 — recebe 6 + 1 = 7 participantes, com 1 folga
 * ======================================================================== */

const FASES: FaseDoFluxo[] = [
  { id: "fase_1", nome: "Fase 1", ordem: 1, formato: "round_robin_doubles" },
  { id: "fase_2", nome: "Fase 2 - Repescagem", ordem: 2, formato: "round_robin_doubles" },
  { id: "fase_3", nome: "Fase 3 - Mata-mata final", ordem: 3, formato: "single_elimination" },
];

const ROTAS: Rota[] = [
  rota({
    id: "r1",
    faseOrigemId: "fase_1",
    faseDestinoId: "fase_3",
    nome: "1º ao 6º",
    posicaoInicial: 1,
    posicaoFinal: 6,
    situacao: "classificacao_direta",
    prioridade: 1,
  }),
  rota({
    id: "r2",
    faseOrigemId: "fase_1",
    faseDestinoId: "fase_2",
    nome: "7º ao 9º",
    posicaoInicial: 7,
    posicaoFinal: 9,
    situacao: "repescagem",
    prioridade: 2,
  }),
  rota({
    id: "r3",
    faseOrigemId: "fase_1",
    faseDestinoId: null,
    nome: "10º em diante",
    tipo: "eliminacao",
    posicaoInicial: 10,
    posicaoFinal: null,
    situacao: "eliminado",
    prioridade: 3,
  }),
  rota({
    id: "r4",
    faseOrigemId: "fase_2",
    faseDestinoId: "fase_3",
    nome: "Vencedor da repescagem",
    tipo: "posicao_exata",
    posicaoInicial: 1,
    posicaoFinal: 1,
    situacao: "classificado",
    prioridade: 4,
  }),
  rota({
    id: "r5",
    faseOrigemId: "fase_2",
    faseDestinoId: null,
    nome: "Demais",
    tipo: "eliminacao",
    posicaoInicial: 2,
    posicaoFinal: null,
    situacao: "eliminado",
    prioridade: 5,
  }),
];

const DEZ = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"];

describe("fluxo obrigatório — Fase 1", () => {
  const { destinos, semRota } = resolverRotas(DEZ, ROTAS.filter((r) => r.faseOrigemId === "fase_1"));

  it("envia exatamente o 1º ao 6º para a fase final", () => {
    const direta = destinos.find((d) => d.rotaId === "r1")!;
    expect(direta.participantes).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    expect(direta.faseDestinoId).toBe("fase_3");
    expect(direta.situacao).toBe("classificacao_direta");
  });

  it("manda somente o 7º ao 9º para a repescagem", () => {
    const repescagem = destinos.find((d) => d.rotaId === "r2")!;
    expect(repescagem.participantes).toEqual(["p7", "p8", "p9"]);
    expect(repescagem.faseDestinoId).toBe("fase_2");
  });

  it("não deixa o 1º ao 6º cair na repescagem", () => {
    const repescagem = destinos.find((d) => d.rotaId === "r2")!;
    for (const classificado of ["p1", "p2", "p3", "p4", "p5", "p6"]) {
      expect(repescagem.participantes).not.toContain(classificado);
    }
  });

  it("elimina o 10º em diante, sem destino", () => {
    const eliminados = destinos.find((d) => d.rotaId === "r3")!;
    expect(eliminados.participantes).toEqual(["p10"]);
    expect(eliminados.faseDestinoId).toBeNull();
    expect(eliminados.situacao).toBe("eliminado");
  });

  it("não deixa ninguém sem rota", () => {
    expect(semRota).toEqual([]);
  });

  it("nunca coloca o mesmo participante em duas rotas", () => {
    const todos = destinos.flatMap((d) => d.participantes);
    expect(new Set(todos).size).toBe(todos.length);
  });
});

describe("fluxo obrigatório — Fase 2 (repescagem)", () => {
  // p7, p8, p9 disputam; p8 vence.
  const classificacaoRepescagem = ["p8", "p7", "p9"];
  const { destinos } = resolverRotas(
    classificacaoRepescagem,
    ROTAS.filter((r) => r.faseOrigemId === "fase_2")
  );

  it("envia apenas o vencedor para a fase final", () => {
    const vencedor = destinos.find((d) => d.rotaId === "r4")!;
    expect(vencedor.participantes).toEqual(["p8"]);
    expect(vencedor.faseDestinoId).toBe("fase_3");
  });

  it("elimina os demais", () => {
    const eliminados = destinos.find((d) => d.rotaId === "r5")!;
    expect(eliminados.participantes).toEqual(["p7", "p9"]);
    expect(eliminados.faseDestinoId).toBeNull();
  });
});

describe("fluxo obrigatório — Fase 3 (final)", () => {
  const resFase1 = {
    rotas: ROTAS.filter((r) => r.faseOrigemId === "fase_1"),
    resolucao: resolverRotas(DEZ, ROTAS.filter((r) => r.faseOrigemId === "fase_1")),
  };
  const resFase2 = {
    rotas: ROTAS.filter((r) => r.faseOrigemId === "fase_2"),
    resolucao: resolverRotas(["p8", "p7", "p9"], ROTAS.filter((r) => r.faseOrigemId === "fase_2")),
  };

  const finalistas = participantesDaFase("fase_3", [resFase1, resFase2]);

  it("recebe exatamente sete participantes", () => {
    expect(finalistas).toHaveLength(7);
  });

  it("junta o 1º ao 6º da Fase 1 com o vencedor da Fase 2", () => {
    expect(finalistas).toEqual(["p1", "p2", "p3", "p4", "p5", "p6", "p8"]);
  });

  it("coloca os classificados diretos à frente do vencedor da repescagem", () => {
    // A ordem vira a de cabeça de chave: quem passou direto é mais forte.
    expect(finalistas.indexOf("p8")).toBe(6);
  });

  it("não deixa o vencedor da repescagem entrar duas vezes", () => {
    expect(finalistas.filter((id) => id === "p8")).toHaveLength(1);
    expect(new Set(finalistas).size).toBe(finalistas.length);
  });

  it("não deixa nenhum eliminado entrar na fase final", () => {
    for (const eliminado of ["p9", "p10", "p7"]) {
      expect(finalistas).not.toContain(eliminado);
    }
  });

  it("cria exatamente uma folga para fechar a chave de oito", () => {
    expect(folgasNecessarias(finalistas.length, true)).toBe(1);
  });
});

describe("validarFluxo", () => {
  it("aceita o fluxo obrigatório, avisando da folga", () => {
    const problemas = validarFluxo(FASES, ROTAS, 10);
    expect(problemas.filter((p) => p.gravidade === "erro")).toEqual([]);

    const alerta = problemas.find((p) => p.gravidade === "alerta");
    expect(alerta?.mensagem).toContain("7 participantes");
    expect(alerta?.mensagem).toContain("8 posições");
    expect(alerta?.mensagem).toContain("1 folga");
  });

  it("acusa posições sobrepostas em duas rotas", () => {
    const comConflito = [
      ...ROTAS,
      rota({
        id: "r6",
        faseOrigemId: "fase_1",
        faseDestinoId: "fase_2",
        nome: "5º e 6º também",
        posicaoInicial: 5,
        posicaoFinal: 6,
        prioridade: 9,
      }),
    ];
    const problemas = validarFluxo(FASES, comConflito, 10);
    expect(
      problemas.some((p) => p.gravidade === "erro" && /5º e 6º.*duas rotas/.test(p.mensagem))
    ).toBe(true);
  });

  it("acusa ciclo entre fases", () => {
    const comCiclo = [
      ...ROTAS,
      rota({
        id: "r7",
        faseOrigemId: "fase_3",
        faseDestinoId: "fase_1",
        nome: "Volta pro começo",
        posicaoInicial: 1,
        posicaoFinal: 1,
        prioridade: 9,
      }),
    ];
    const problemas = validarFluxo(FASES, comCiclo, 10);
    expect(problemas.some((p) => p.gravidade === "erro" && /ciclo/.test(p.mensagem))).toBe(true);
  });

  it("acusa fase que aponta para si mesma", () => {
    const problemas = validarFluxo(FASES, [
      ...ROTAS,
      rota({
        id: "r8",
        faseOrigemId: "fase_2",
        faseDestinoId: "fase_2",
        nome: "Loop",
        posicaoInicial: 1,
        posicaoFinal: 1,
        prioridade: 9,
      }),
    ], 10);
    expect(
      problemas.some((p) => p.gravidade === "erro" && /de volta para a própria fase/.test(p.mensagem))
    ).toBe(true);
  });

  it("acusa fase sem rota de saída", () => {
    const semSaida = ROTAS.filter((r) => r.faseOrigemId !== "fase_2");
    const problemas = validarFluxo(FASES, semSaida, 10);
    expect(
      problemas.some((p) => p.gravidade === "erro" && /não possui nenhuma rota de saída/.test(p.mensagem))
    ).toBe(true);
  });

  it("acusa fase sem origem", () => {
    const orfa: FaseDoFluxo[] = [...FASES, { id: "fase_4", nome: "Fase 4", ordem: 4, formato: "single_elimination" }];
    const problemas = validarFluxo(orfa, ROTAS, 10);
    expect(
      problemas.some((p) => p.gravidade === "erro" && /não recebe participantes/.test(p.mensagem))
    ).toBe(true);
  });

  it("acusa rota de eliminação que manda gente para outra fase", () => {
    const problemas = validarFluxo(FASES, [
      ...ROTAS.filter((r) => r.id !== "r3"),
      rota({
        id: "r3b",
        faseOrigemId: "fase_1",
        faseDestinoId: "fase_2",
        nome: "10º em diante",
        tipo: "eliminacao",
        posicaoInicial: 10,
        posicaoFinal: null,
        situacao: "eliminado",
        prioridade: 3,
      }),
    ], 10);
    expect(
      problemas.some((p) => p.gravidade === "erro" && /eliminados mas os envia/.test(p.mensagem))
    ).toBe(true);
  });

  it("acusa posição inicial maior que a final", () => {
    const problemas = validarFluxo(FASES, [
      ...ROTAS,
      rota({
        id: "r9",
        faseOrigemId: "fase_1",
        faseDestinoId: "fase_2",
        nome: "Invertida",
        posicaoInicial: 8,
        posicaoFinal: 3,
        prioridade: 9,
      }),
    ], 10);
    expect(problemas.some((p) => p.gravidade === "erro" && /maior que a final/.test(p.mensagem))).toBe(true);
  });

  it("acusa fase que receberia um único participante", () => {
    const fases: FaseDoFluxo[] = [
      { id: "a", nome: "Fase A", ordem: 1, formato: "round_robin_doubles" },
      { id: "b", nome: "Fase B", ordem: 2, formato: "single_elimination" },
    ];
    const rotas = [
      rota({
        id: "x",
        faseOrigemId: "a",
        faseDestinoId: "b",
        nome: "Só o campeão",
        tipo: "posicao_exata",
        posicaoInicial: 1,
        posicaoFinal: 1,
        prioridade: 1,
      }),
    ];
    const problemas = validarFluxo(fases, rotas, 8);
    expect(problemas.some((p) => p.gravidade === "erro" && /apenas 1 participante/.test(p.mensagem))).toBe(
      true
    );
  });
});

describe("preverParticipantes", () => {
  it("prevê o fluxo obrigatório: 10 -> 3 na repescagem -> 7 na final", () => {
    const previsto = preverParticipantes(FASES, ROTAS, 10);
    expect(previsto.get("fase_1")).toBe(10);
    expect(previsto.get("fase_2")).toBe(3);
    expect(previsto.get("fase_3")).toBe(7);
  });

  it("estima rotas de classificação por grupo", () => {
    const fases: FaseDoFluxo[] = [
      { id: "grupos", nome: "Grupos", ordem: 1, formato: "group_stage", grupos: 4 },
      { id: "final", nome: "Final", ordem: 2, formato: "single_elimination" },
    ];
    const rotas = [
      rota({
        id: "melhores-grupo",
        faseOrigemId: "grupos",
        faseDestinoId: "final",
        tipo: "melhores_por_grupo",
        porGrupo: 2,
      }),
    ];
    expect(preverParticipantes(fases, rotas, 16).get("final")).toBe(8);
  });

  it("combina vagas diretas escolhidas com vencedores da fase preliminar", () => {
    const fases: FaseDoFluxo[] = [
      { id: "preliminar", nome: "Fase preliminar", ordem: 1, formato: "single_elimination" },
      { id: "final", nome: "Chave final", ordem: 2, formato: "single_elimination" },
    ];
    const rotas = [
      rota({
        id: "diretos",
        faseOrigemId: "preliminar",
        faseDestinoId: "final",
        tipo: "selecao_manual",
        participantIds: ["p1", "p2", "p3", "p4", "p5", "p6"],
        maximo: 6,
        prioridade: 0,
      }),
      rota({
        id: "vencedores",
        faseOrigemId: "preliminar",
        faseDestinoId: "final",
        posicaoInicial: 1,
        posicaoFinal: 2,
        prioridade: 1,
      }),
    ];

    expect(preverParticipantes(fases, rotas, 10).get("final")).toBe(8);
  });
});

describe("mata-mata guiado em duas fases", () => {
  it("preserva os classificados diretos antes dos vencedores da preliminar", () => {
    const directRoute = rota({
      id: "diretos",
      faseOrigemId: "preliminar",
      faseDestinoId: "final",
      tipo: "selecao_manual",
      participantIds: ["p1", "p2", "p3", "p4", "p5", "p6"],
      maximo: 6,
      prioridade: 0,
    });
    const winnerRoute = rota({
      id: "vencedores",
      faseOrigemId: "preliminar",
      faseDestinoId: "final",
      posicaoInicial: 1,
      posicaoFinal: 2,
      prioridade: 1,
    });
    const direct = resolverRotas(["p7", "p8", "p9", "p10"], [directRoute, winnerRoute]);

    expect(participantesDaFase("final", [{ rotas: [directRoute, winnerRoute], resolucao: direct }]))
      .toEqual(["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"]);
    expect(folgasNecessarias(8, true)).toBe(0);
  });
});

describe("rotas específicas de grupos", () => {
  const grupos = [
    ["a1", "a2", "a3", "a4"],
    ["b1", "b2", "b3", "b4"],
    ["c1", "c2", "c3", "c4"],
  ];
  const classificacao = ["a1", "b1", "c1", "a2", "b2", "c2", "b3", "a3", "c3"];

  it("seleciona a quantidade configurada de cada grupo", () => {
    const route = rota({
      id: "top-2",
      faseOrigemId: "grupos",
      faseDestinoId: "final",
      tipo: "melhores_por_grupo",
      porGrupo: 2,
    });
    const result = resolverRotas(classificacao, [route], { grupos });
    expect(result.destinos[0].participantes).toEqual(["a1", "b1", "c1", "a2", "b2", "c2"]);
  });

  it("compara somente terceiros e respeita o limite", () => {
    const route = rota({
      id: "terceiros",
      faseOrigemId: "grupos",
      faseDestinoId: "final",
      tipo: "melhores_terceiros",
      maximo: 2,
    });
    const result = resolverRotas(classificacao, [route], { grupos });
    expect(result.destinos[0].participantes).toEqual(["b3", "a3"]);
  });
});

describe("folgasNecessarias", () => {
  it.each([
    [8, 0],
    [7, 1],
    [5, 3],
    [4, 0],
  ])("com %i participantes numa chave, cria %i folgas", (n, esperado) => {
    expect(folgasNecessarias(n, true)).toBe(esperado);
  });

  it("não cria folga em formato sem chave fixa", () => {
    expect(folgasNecessarias(7, false)).toBe(0);
  });
});
