import { describe, expect, it } from "vitest";
import { ordemDeExecucao, descreverOrdem, explicarOrdem } from "./ordem";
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
  } as Rota;
}

/* ==========================================================================
 * Cenário do organizador:
 *
 *   Fase 1 (pontos corridos, todos)
 *     1º ao 4º   -> Fase 3 (mata-mata final)
 *     5º ao 8º   -> Fase 2
 *     9º e 10º   -> Fase 4
 *   Fase 4: quem vencer -> Fase 2
 *   Fase 2: quem vencer -> Fase 3
 *
 * A ordem de disputa NÃO é a numeração das fases: a Fase 4 alimenta a Fase 2,
 * então tem de acontecer antes dela. Ordem correta: 1, 4, 2, 3.
 * ======================================================================== */

const FASES: FaseDoFluxo[] = [
  { id: "f1", nome: "Fase 1", ordem: 1, formato: "round_robin" },
  { id: "f2", nome: "Fase 2", ordem: 2, formato: "single_elimination" },
  { id: "f3", nome: "Fase 3", ordem: 3, formato: "single_elimination" },
  { id: "f4", nome: "Fase 4", ordem: 4, formato: "single_elimination" },
];

const ROTAS: Rota[] = [
  rota({ id: "a", faseOrigemId: "f1", faseDestinoId: "f3", nome: "1º ao 4º", posicaoInicial: 1, posicaoFinal: 4, prioridade: 1 }),
  rota({ id: "b", faseOrigemId: "f1", faseDestinoId: "f2", nome: "5º ao 8º", posicaoInicial: 5, posicaoFinal: 8, prioridade: 2 }),
  rota({ id: "c", faseOrigemId: "f1", faseDestinoId: "f4", nome: "9º e 10º", posicaoInicial: 9, posicaoFinal: 10, prioridade: 3 }),
  rota({ id: "d", faseOrigemId: "f4", faseDestinoId: "f2", nome: "Vencedor da Fase 4", tipo: "posicao_exata", posicaoInicial: 1, posicaoFinal: 1, prioridade: 4 }),
  rota({ id: "e", faseOrigemId: "f2", faseDestinoId: "f3", nome: "Vencedor da Fase 2", tipo: "posicao_exata", posicaoInicial: 1, posicaoFinal: 1, prioridade: 5 }),
];

describe("ordemDeExecucao — cenário com fase que fura a numeração", () => {
  const { ordem, fasesIniciais, emCiclo } = ordemDeExecucao(FASES, ROTAS);

  it("descobre sozinho que a Fase 4 vem antes da Fase 2", () => {
    expect(ordem.map((f) => f.id)).toEqual(["f1", "f4", "f2", "f3"]);
  });

  it("põe a Fase 4 antes da Fase 2 mesmo ela sendo a última na numeração", () => {
    const posicao = (id: string) => ordem.findIndex((f) => f.id === id);
    expect(posicao("f4")).toBeLessThan(posicao("f2"));
  });

  it("só disputa a final depois de tudo que a alimenta", () => {
    const posicao = (id: string) => ordem.findIndex((f) => f.id === id);
    expect(posicao("f3")).toBeGreaterThan(posicao("f1"));
    expect(posicao("f3")).toBeGreaterThan(posicao("f2"));
    expect(posicao("f3")).toBe(3);
  });

  it("identifica a Fase 1 como a única que recebe os inscritos", () => {
    expect(fasesIniciais).toEqual(["f1"]);
  });

  it("não deixa nenhuma fase de fora", () => {
    expect(ordem).toHaveLength(4);
    expect(emCiclo).toEqual([]);
  });
});

describe("ordemDeExecucao — casos gerais", () => {
  it("conta duas rotas da mesma origem como uma dependência só", () => {
    // Se "1º ao 4º" e "5º ao 8º" saem da Fase 1 para a Fase 2, a Fase 2
    // depende da Fase 1 uma vez — não duas. Contar duas travaria a ordenação.
    const fases: FaseDoFluxo[] = [
      { id: "a", nome: "A", ordem: 1, formato: "round_robin" },
      { id: "b", nome: "B", ordem: 2, formato: "single_elimination" },
    ];
    const rotas = [
      rota({ id: "r1", faseOrigemId: "a", faseDestinoId: "b", posicaoInicial: 1, posicaoFinal: 4 }),
      rota({ id: "r2", faseOrigemId: "a", faseDestinoId: "b", posicaoInicial: 5, posicaoFinal: 8 }),
    ];
    const { ordem, emCiclo } = ordemDeExecucao(fases, rotas);
    expect(ordem.map((f) => f.id)).toEqual(["a", "b"]);
    expect(emCiclo).toEqual([]);
  });

  it("ignora rotas de eliminação, que não criam dependência", () => {
    const fases: FaseDoFluxo[] = [
      { id: "a", nome: "A", ordem: 1, formato: "round_robin" },
      { id: "b", nome: "B", ordem: 2, formato: "single_elimination" },
    ];
    const rotas = [
      rota({ id: "r1", faseOrigemId: "a", faseDestinoId: "b", posicaoInicial: 1, posicaoFinal: 4 }),
      rota({ id: "r2", faseOrigemId: "a", faseDestinoId: null, tipo: "eliminacao", situacao: "eliminado", posicaoInicial: 5 }),
    ];
    expect(ordemDeExecucao(fases, rotas).ordem.map((f) => f.id)).toEqual(["a", "b"]);
  });

  it("devolve as fases presas em ciclo em vez de travar", () => {
    const fases: FaseDoFluxo[] = [
      { id: "a", nome: "A", ordem: 1, formato: "round_robin" },
      { id: "b", nome: "B", ordem: 2, formato: "single_elimination" },
      { id: "c", nome: "C", ordem: 3, formato: "single_elimination" },
    ];
    const rotas = [
      rota({ id: "r1", faseOrigemId: "a", faseDestinoId: "b", posicaoInicial: 1 }),
      rota({ id: "r2", faseOrigemId: "b", faseDestinoId: "c", posicaoInicial: 1 }),
      rota({ id: "r3", faseOrigemId: "c", faseDestinoId: "b", posicaoInicial: 1 }),
    ];
    const { ordem, emCiclo } = ordemDeExecucao(fases, rotas);
    expect(ordem.map((f) => f.id)).toEqual(["a"]);
    expect(emCiclo.sort()).toEqual(["b", "c"]);
  });

  it("desempata pela numeração do organizador quando duas fases ficam prontas juntas", () => {
    const fases: FaseDoFluxo[] = [
      { id: "raiz", nome: "Raiz", ordem: 1, formato: "round_robin" },
      { id: "tarde", nome: "Tarde", ordem: 9, formato: "single_elimination" },
      { id: "cedo", nome: "Cedo", ordem: 2, formato: "single_elimination" },
    ];
    const rotas = [
      rota({ id: "r1", faseOrigemId: "raiz", faseDestinoId: "tarde", posicaoInicial: 1 }),
      rota({ id: "r2", faseOrigemId: "raiz", faseDestinoId: "cedo", posicaoInicial: 2 }),
    ];
    expect(ordemDeExecucao(fases, rotas).ordem.map((f) => f.id)).toEqual(["raiz", "cedo", "tarde"]);
  });

  it("lida com uma fase única sem rotas", () => {
    const fases: FaseDoFluxo[] = [{ id: "u", nome: "Única", ordem: 1, formato: "single_elimination" }];
    const { ordem, fasesIniciais } = ordemDeExecucao(fases, []);
    expect(ordem.map((f) => f.id)).toEqual(["u"]);
    expect(fasesIniciais).toEqual(["u"]);
  });
});

describe("descreverOrdem", () => {
  it("descreve a ordem em texto legível", () => {
    const { ordem } = ordemDeExecucao(FASES, ROTAS);
    expect(descreverOrdem(ordem)).toBe("1º Fase 1 · 2º Fase 4 · 3º Fase 2 · 4º Fase 3");
  });
});

describe("explicarOrdem", () => {
  const explicacao = explicarOrdem(FASES, ROTAS);

  it("explica que a primeira fase recebe os inscritos", () => {
    expect(explicacao[0].nome).toBe("Fase 1");
    expect(explicacao[0].porque).toContain("todos os inscritos");
  });

  it("explica por que a Fase 2 espera a Fase 1 e a Fase 4", () => {
    const fase2 = explicacao.find((e) => e.faseId === "f2")!;
    expect(fase2.porque).toContain("Fase 1");
    expect(fase2.porque).toContain("Fase 4");
  });

  it("numera na ordem real de disputa, não na numeração das fases", () => {
    expect(explicacao.map((e) => `${e.posicao}:${e.nome}`)).toEqual([
      "1:Fase 1",
      "2:Fase 4",
      "3:Fase 2",
      "4:Fase 3",
    ]);
  });
});

describe("preverParticipantes segue a ordem real de disputa", () => {
  it("conta o vencedor da Fase 4 dentro da Fase 2, mesmo ela vindo depois na numeração", async () => {
    const { preverParticipantes } = await import("./validate");
    const previsto = preverParticipantes(FASES, ROTAS, 10);

    expect(previsto.get("f1")).toBe(10);
    // 9º e 10º disputam a Fase 4.
    expect(previsto.get("f4")).toBe(2);
    // 5º ao 8º (4) + o vencedor da Fase 4 (1) = 5. Antes de ordenar
    // topologicamente isto dava 4: a Fase 4 era processada tarde demais.
    expect(previsto.get("f2")).toBe(5);
    // 1º ao 4º (4) + o vencedor da Fase 2 (1) = 5.
    expect(previsto.get("f3")).toBe(5);
  });
});
