import { describe, expect, it } from "vitest";
import { derivarPrioridades, ordemNaturalDasRotas } from "./prioridade";
import { resolverRotas } from "./resolve";
import type { Rota } from "./types";

function rota(p: Partial<Rota> & Pick<Rota, "id">): Rota {
  return {
    faseOrigemId: "f1",
    faseDestinoId: "f2",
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

describe("ordemNaturalDasRotas", () => {
  it("ordena faixas pela posição, não pela ordem de cadastro", () => {
    // Cadastradas de trás para a frente, como qualquer pessoa distraída faria.
    const rotas = [
      rota({ id: "repescagem", posicaoInicial: 5, posicaoFinal: 8, prioridade: 1 }),
      rota({ id: "direto", posicaoInicial: 1, posicaoFinal: 4, prioridade: 2 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["direto", "repescagem"]);
  });

  it("aplica a eliminação por último, mesmo cadastrada primeiro", () => {
    const rotas = [
      rota({ id: "cai", tipo: "eliminacao", faseDestinoId: null, situacao: "eliminado", posicaoInicial: 5, prioridade: 1 }),
      rota({ id: "passa", posicaoInicial: 1, posicaoFinal: 4, prioridade: 2 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["passa", "cai"]);
  });

  it("reserva a seleção manual antes de qualquer faixa", () => {
    // A vaga direta nomeia pessoas; se a faixa aplicar primeiro, engole-as.
    const rotas = [
      rota({ id: "faixa", posicaoInicial: 1, posicaoFinal: 4, prioridade: 1 }),
      rota({ id: "vaga-direta", tipo: "selecao_manual", participantIds: ["ana"], prioridade: 2 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["vaga-direta", "faixa"]);
  });

  it("faixa fechada vem antes da aberta que começa no mesmo lugar", () => {
    const rotas = [
      rota({ id: "aberta", posicaoInicial: 5, posicaoFinal: null, prioridade: 1 }),
      rota({ id: "fechada", posicaoInicial: 5, posicaoFinal: 6, prioridade: 2 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["fechada", "aberta"]);
  });

  it("campeão e vice contam como posições 1 e 2", () => {
    const rotas = [
      rota({ id: "terceiro", tipo: "posicao_exata", posicaoInicial: 3, posicaoFinal: 3, prioridade: 1 }),
      rota({ id: "vice", tipo: "vice_da_fase", prioridade: 2 }),
      rota({ id: "campeao", tipo: "campeao_da_fase", prioridade: 3 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["campeao", "vice", "terceiro"]);
  });

  it("coletivas disputam depois das posicionais e antes da eliminação", () => {
    const rotas = [
      rota({ id: "cai", tipo: "eliminacao", faseDestinoId: null, situacao: "eliminado", prioridade: 1 }),
      rota({ id: "melhores", tipo: "melhores_gerais", maximo: 2, prioridade: 2 }),
      rota({ id: "top4", posicaoInicial: 1, posicaoFinal: 4, prioridade: 3 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["top4", "melhores", "cai"]);
  });

  it("no empate, preserva o arranjo que o organizador já tinha", () => {
    const rotas = [
      rota({ id: "b", tipo: "melhores_gerais", maximo: 2, prioridade: 7 }),
      rota({ id: "a", tipo: "melhores_gerais", maximo: 2, prioridade: 3 }),
    ];
    expect(ordemNaturalDasRotas(rotas).map((r) => r.id)).toEqual(["a", "b"]);
  });
});

describe("derivarPrioridades", () => {
  it("numera 1..n na ordem natural", () => {
    const rotas = [
      rota({ id: "cai", tipo: "eliminacao", faseDestinoId: null, situacao: "eliminado", posicaoInicial: 9, prioridade: 1 }),
      rota({ id: "repescagem", posicaoInicial: 5, posicaoFinal: 8, prioridade: 2 }),
      rota({ id: "direto", posicaoInicial: 1, posicaoFinal: 4, prioridade: 3 }),
    ];
    const prioridades = derivarPrioridades(rotas);
    expect(prioridades.get("direto")).toBe(1);
    expect(prioridades.get("repescagem")).toBe(2);
    expect(prioridades.get("cai")).toBe(3);
  });

  it("o resultado final bate com o que resolverRotas produz", () => {
    // O cenário do usuário: 1º ao 4º direto, 5º ao 8º repescagem, resto cai —
    // cadastrado na ordem inversa. Com as prioridades derivadas, ninguém é
    // engolido pela rota errada.
    const rotas = [
      rota({ id: "cai", tipo: "eliminacao", faseDestinoId: null, situacao: "eliminado", posicaoInicial: 9, posicaoFinal: null, prioridade: 1 }),
      rota({ id: "repescagem", faseDestinoId: "f3", situacao: "repescagem", posicaoInicial: 5, posicaoFinal: 8, prioridade: 2 }),
      rota({ id: "direto", posicaoInicial: 1, posicaoFinal: 4, prioridade: 3 }),
    ];
    const prioridades = derivarPrioridades(rotas);
    const corrigidas = rotas.map((r) => ({ ...r, prioridade: prioridades.get(r.id)! }));

    const classificacao = Array.from({ length: 10 }, (_, i) => `p${i + 1}`);
    const { destinos, semRota } = resolverRotas(classificacao, corrigidas);

    expect(semRota).toEqual([]);
    expect(destinos.find((d) => d.rotaId === "direto")?.participantes).toEqual(["p1", "p2", "p3", "p4"]);
    expect(destinos.find((d) => d.rotaId === "repescagem")?.participantes).toEqual(["p5", "p6", "p7", "p8"]);
    expect(destinos.find((d) => d.rotaId === "cai")?.participantes).toEqual(["p9", "p10"]);
  });
});
