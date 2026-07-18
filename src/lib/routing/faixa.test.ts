import { describe, expect, it } from "vitest";
import { descreverFaixa } from "./ordem";
import type { Rota } from "./types";

function rota(inicio: number | null, fim: number | null): Rota {
  return {
    id: "r", faseOrigemId: "f", faseDestinoId: null, nome: "r",
    tipo: "faixa_de_posicoes", posicaoInicial: inicio, posicaoFinal: fim,
    situacao: "classificado", maximo: null, prioridade: 1, porGrupo: null,
  } as Rota;
}

describe("descreverFaixa — a regra em linguagem de gente", () => {
  it("descreve um intervalo", () => {
    expect(descreverFaixa(rota(1, 4))).toBe("1º ao 4º");
  });

  it("usa 'e' para duas posições vizinhas, como se falaria", () => {
    expect(descreverFaixa(rota(9, 10))).toBe("9º e 10º");
  });

  it("descreve uma posição só", () => {
    expect(descreverFaixa(rota(1, 1))).toBe("1º");
  });

  it("descreve faixa aberta", () => {
    expect(descreverFaixa(rota(10, null))).toBe("10º em diante");
  });

  it("descreve todos", () => {
    expect(descreverFaixa(rota(null, null))).toBe("Todos");
  });
});

describe("descreverFaixa numa fase de grupos", () => {
  const faixa = (ini: number | null, fim: number | null) =>
    ({ posicaoInicial: ini, posicaoFinal: fim } as Rota);

  it("fala a língua dos grupos em vez da posição geral", () => {
    // O caso da tela: 2 grupos, "1º ao 4º" é "os 2 primeiros de cada grupo".
    expect(descreverFaixa(faixa(1, 4), 2)).toBe("Os 2 primeiros de cada grupo");
  });

  it("descreve a faixa seguinte pelas posições dentro do grupo", () => {
    // 5º ao 8º com 2 grupos = o 3º e o 4º de cada grupo.
    expect(descreverFaixa(faixa(5, 8), 2)).toBe("3º e 4º de cada grupo");
  });

  it("usa o singular quando passa só um de cada grupo", () => {
    expect(descreverFaixa(faixa(1, 4), 4)).toBe("O 1º de cada grupo");
    expect(descreverFaixa(faixa(5, 8), 4)).toBe("O 2º de cada grupo");
  });

  it("descreve faixas largas dentro do grupo", () => {
    expect(descreverFaixa(faixa(5, 16), 4)).toBe("Do 2º ao 4º de cada grupo");
  });

  it("volta à posição geral quando a faixa não se alinha aos grupos", () => {
    // 10 vagas em 4 grupos: entram os melhores terceiros, e a conta "por
    // grupo" seria mentira. Melhor dizer a verdade em posição geral.
    expect(descreverFaixa(faixa(1, 10), 4)).toBe("1º ao 10º");
    expect(descreverFaixa(faixa(2, 4), 2)).toBe("2º ao 4º");
  });

  it("faixa aberta continua em posição geral: não dá para saber o tamanho", () => {
    expect(descreverFaixa(faixa(9, null), 2)).toBe("9º em diante");
  });

  it("sem grupos, nada muda", () => {
    expect(descreverFaixa(faixa(1, 4))).toBe("1º ao 4º");
    expect(descreverFaixa(faixa(1, 4), null)).toBe("1º ao 4º");
    expect(descreverFaixa(faixa(1, 4), 1)).toBe("1º ao 4º");
  });
});
