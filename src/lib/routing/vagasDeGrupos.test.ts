import { describe, expect, it } from "vitest";
import { distribuicaoDeVagas, vagasQueAvancam, descreverVagasDeGrupos } from "./vagasDeGrupos";
import { computeQualified } from "../formats/groupStage/standings";
import type { Rota } from "./types";
import type { Group, GroupResult, GroupStageConfig } from "../formats/groupStage/types";

function rota(p: Partial<Rota> & Pick<Rota, "id" | "faseOrigemId">): Rota {
  return {
    faseDestinoId: "destino",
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

describe("vagasQueAvancam", () => {
  it("soma o tamanho das faixas que levam a alguma fase", () => {
    const rotas = [
      rota({ id: "a", faseOrigemId: "f1", posicaoInicial: 1, posicaoFinal: 4 }),
      rota({ id: "b", faseOrigemId: "f1", posicaoInicial: 5, posicaoFinal: 8 }),
    ];
    expect(vagasQueAvancam(rotas)).toBe(8);
  });

  it("não conta quem foi eliminado", () => {
    const rotas = [
      rota({ id: "a", faseOrigemId: "f1", posicaoInicial: 1, posicaoFinal: 4 }),
      rota({ id: "b", faseOrigemId: "f1", faseDestinoId: null, tipo: "eliminacao", situacao: "eliminado", posicaoInicial: 5, posicaoFinal: 12 }),
    ];
    expect(vagasQueAvancam(rotas)).toBe(4);
  });

  it("ignora faixa aberta, que não tem tamanho conhecido antes da classificação", () => {
    const rotas = [
      rota({ id: "a", faseOrigemId: "f1", posicaoInicial: 1, posicaoFinal: 4 }),
      rota({ id: "b", faseOrigemId: "f1", posicaoInicial: 5, posicaoFinal: null }),
    ];
    expect(vagasQueAvancam(rotas)).toBe(4);
  });

  it("conta uma posição exata como uma vaga", () => {
    expect(vagasQueAvancam([rota({ id: "a", faseOrigemId: "f1", posicaoInicial: 1, posicaoFinal: 1 })])).toBe(1);
  });
});

describe("distribuicaoDeVagas", () => {
  it("divide igualmente quando as vagas cabem nos grupos", () => {
    // Copa do mundo clássica: 8 grupos, 16 vagas, 2 de cada.
    expect(distribuicaoDeVagas(16, 8)).toEqual({ qualifyPerGroup: 2, bestRemaining: 0 });
  });

  it("sobra vira melhores restantes", () => {
    // 6 grupos, 16 vagas: 2 de cada (12) + os 4 melhores terceiros.
    expect(distribuicaoDeVagas(16, 6)).toEqual({ qualifyPerGroup: 2, bestRemaining: 4 });
  });

  it("o caso da tela: 2 grupos e 4 vagas", () => {
    expect(distribuicaoDeVagas(4, 2)).toEqual({ qualifyPerGroup: 2, bestRemaining: 0 });
  });

  it("menos vagas que grupos: ninguém passa direto, valem os melhores no geral", () => {
    expect(distribuicaoDeVagas(2, 4)).toEqual({ qualifyPerGroup: 0, bestRemaining: 2 });
  });

  it("não quebra sem vaga nenhuma nem sem grupo", () => {
    expect(distribuicaoDeVagas(0, 2)).toEqual({ qualifyPerGroup: 0, bestRemaining: 0 });
    expect(distribuicaoDeVagas(4, 0)).toEqual({ qualifyPerGroup: 0, bestRemaining: 4 });
  });
});

describe("a derivação bate com o motor da fase de grupos", () => {
  /** 4 grupos de 4. Dentro de cada grupo o de menor número vence sempre. */
  function cenario(): { groups: Group[]; results: GroupResult[] } {
    const groups: Group[] = Array.from({ length: 4 }, (_, index) => ({
      index,
      name: `Grupo ${String.fromCharCode(65 + index)}`,
      memberIds: Array.from({ length: 4 }, (_, j) => `g${index}p${j}`),
    }));
    const results: GroupResult[] = [];
    for (const group of groups) {
      for (let i = 0; i < group.memberIds.length; i++) {
        for (let j = i + 1; j < group.memberIds.length; j++) {
          results.push({
            groupIndex: group.index,
            p0: group.memberIds[i],
            p1: group.memberIds[j],
            winner: group.memberIds[i],
            scoreHome: 2,
            scoreAway: 0,
          });
        }
      }
    }
    return { groups, results };
  }

  function config(d: { qualifyPerGroup: number; bestRemaining: number }): GroupStageConfig {
    return {
      groupCount: 4, distribution: "seeded", doubleRound: false,
      pointsWin: 3, pointsDraw: 1, pointsLoss: 0, allowDraw: false,
      unequalComparison: "win_rate",
      tiebreakers: ["points", "wins"],
      ...d,
    };
  }

  it("entrega exatamente o número de vagas que as rotas pediram", () => {
    const { groups, results } = cenario();
    for (const vagas of [1, 2, 4, 6, 8, 12, 16]) {
      const derivado = distribuicaoDeVagas(vagas, 4);
      const classificados = computeQualified(groups, results, config(derivado));
      expect({ vagas, entregues: classificados.length }).toEqual({ vagas, entregues: vagas });
    }
  });

  it("com menos vagas que grupos, escolhe os melhores primeiros colocados", () => {
    const { groups, results } = cenario();
    // 2 vagas em 4 grupos → qualifyPerGroup 0. Tem de sair 2 vencedores de
    // grupo, não 2 jogadores quaisquer.
    const classificados = computeQualified(groups, results, config(distribuicaoDeVagas(2, 4)));
    expect(classificados).toHaveLength(2);
    for (const id of classificados) expect(id).toMatch(/p0$/);
  });
});

describe("descreverVagasDeGrupos", () => {
  it("explica a divisão exata", () => {
    expect(descreverVagasDeGrupos(4, 2)).toBe(
      "Passam os 2 primeiros de cada grupo — 4 vagas em 2 grupos."
    );
  });

  it("explica os melhores terceiros", () => {
    expect(descreverVagasDeGrupos(16, 6)).toBe(
      "Passam os 2 primeiros de cada grupo e os 4 melhores entre os 3º colocados — 16 vagas em 6 grupos."
    );
  });

  it("explica quando só os melhores no geral passam", () => {
    expect(descreverVagasDeGrupos(2, 4)).toBe(
      "Passam os 2 melhores no geral — 2 vagas em 4 grupos."
    );
  });

  it("avisa quando nenhuma rota leva ninguém adiante", () => {
    expect(descreverVagasDeGrupos(0, 2)).toBe("Nenhuma rota manda gente para a frente ainda.");
  });
});
