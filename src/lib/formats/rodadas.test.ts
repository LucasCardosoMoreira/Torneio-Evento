import { describe, expect, it } from "vitest";
import { agruparPartidasPorRodada, resumoDoBloco, folgaDaRodada } from "./rodadas";
import { buildInitialMatchRows } from "./index";
import type { FormatType, MatchRow } from "../supabase/types";

const jogadores = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

function gerar(formato: FormatType, n: number, config: Record<string, unknown> = {}): MatchRow[] {
  return buildInitialMatchRows("t", "s", formato, jogadores(n), [], config as never)
    .map((r, i) => ({ ...r, id: `r${i}`, created_at: "", result_type: "regular" })) as unknown as MatchRow[];
}

describe("agruparPartidasPorRodada", () => {
  it("duplas rotativas: um bloco por rodada, com todas as partidas dentro", () => {
    // O cenário da reclamação: 8 jogadores geram uma lista grande e corrida.
    const partidas = gerar("round_robin_doubles", 8);
    const blocos = agruparPartidasPorRodada("round_robin_doubles", partidas);

    expect(blocos.length).toBeGreaterThan(1);
    expect(blocos[0].titulo).toBe("Rodada 1");
    // Nenhuma partida some nem aparece duas vezes.
    const total = blocos.reduce((soma, bloco) => soma + bloco.partidas.length, 0);
    expect(total).toBe(partidas.length);
    // Cada bloco só tem partidas da própria rodada.
    for (const bloco of blocos) {
      expect(new Set(bloco.partidas.map((p) => p.round)).size).toBe(1);
    }
  });

  it("mata-mata: usa os nomes de verdade e esconde folgas estruturais", () => {
    const partidas = gerar("single_elimination", 8);
    const blocos = agruparPartidasPorRodada("single_elimination", partidas);
    expect(blocos.map((b) => b.titulo)).toEqual([
      "Quartas de final", "Semifinais", "Disputa de 3º lugar", "Final",
    ]);
  });

  it("mata-mata com 6: a folga não vira partida na tela", () => {
    const partidas = gerar("single_elimination", 6);
    const blocos = agruparPartidasPorRodada("single_elimination", partidas);
    for (const bloco of blocos) {
      for (const partida of bloco.partidas) {
        expect((partida.format_data as { isBye?: boolean }).isBye).not.toBe(true);
      }
    }
  });

  it("disputa de 3º lugar explícita entra antes da final, que é a ordem de jogo", () => {
    const partidas = gerar("single_elimination", 8, { thirdPlace: "match" });
    const blocos = agruparPartidasPorRodada("single_elimination", partidas);
    expect(blocos.map((b) => b.titulo)).toEqual([
      "Quartas de final", "Semifinais", "Disputa de 3º lugar", "Final",
    ]);
  });

  it("eliminação dupla: separa vencedores, repescagem e grande final, nessa ordem", () => {
    const partidas = gerar("double_elimination", 8);
    const blocos = agruparPartidasPorRodada("double_elimination", partidas);
    const titulos = blocos.map((b) => b.titulo);

    const primeiroVencedores = titulos.findIndex((t) => t.startsWith("Chave dos vencedores"));
    const primeiraRepescagem = titulos.findIndex((t) => t.startsWith("Chave da repescagem"));
    const grandeFinal = titulos.findIndex((t) => t === "Grande final");

    expect(primeiroVencedores).toBeGreaterThanOrEqual(0);
    expect(primeiraRepescagem).toBeGreaterThan(primeiroVencedores);
    expect(grandeFinal).toBe(titulos.length - 1);
  });

  it("partidas de desempate ficam num bloco próprio, no fim", () => {
    const partidas = gerar("round_robin", 4);
    const desempate = {
      ...partidas[0],
      id: "desempate-1",
      external_id: "DESEMPATE-1",
      format_data: { isTiebreaker: true },
    } as MatchRow;
    const blocos = agruparPartidasPorRodada("round_robin", [...partidas, desempate]);

    const ultimo = blocos[blocos.length - 1];
    expect(ultimo.titulo).toBe("Partidas de desempate");
    expect(ultimo.partidas.map((p) => p.id)).toEqual(["desempate-1"]);
    // E não aparece também numa rodada comum.
    const nasRodadas = blocos.slice(0, -1).flatMap((b) => b.partidas.map((p) => p.id));
    expect(nasRodadas).not.toContain("desempate-1");
  });
});

describe("resumoDoBloco", () => {
  const partida = (state: string) => ({ state } as MatchRow);

  it("diz quantas faltam sem precisar abrir", () => {
    expect(resumoDoBloco([partida("done"), partida("pending"), partida("pending")]))
      .toBe("3 partidas · 1 encerrada");
  });

  it("resume quando está tudo encerrado", () => {
    expect(resumoDoBloco([partida("done"), partida("done")])).toBe("2 partidas · todas encerradas");
  });

  it("não anuncia zero encerradas", () => {
    expect(resumoDoBloco([partida("pending"), partida("pending")])).toBe("2 partidas");
  });
});

describe("folgaDaRodada", () => {
  it("nomeia quem descansa na rodada de duplas rotativas", () => {
    // 9 jogadores: alguém folga em cada rodada — informação que o organizador
    // procura na hora de chamar as pessoas para a mesa.
    const partidas = gerar("round_robin_doubles", 9);
    const blocos = agruparPartidasPorRodada("round_robin_doubles", partidas);
    const nomes = Object.fromEntries(jogadores(9).map((id) => [id, id.toUpperCase()]));

    const comFolga = blocos.filter((b) => folgaDaRodada(b.partidas, nomes) !== null);
    expect(comFolga.length).toBeGreaterThan(0);
    expect(folgaDaRodada(comFolga[0].partidas, nomes)).toMatch(/^P\d/);
  });

  it("devolve null quando ninguém descansa", () => {
    const partidas = gerar("round_robin", 4);
    expect(folgaDaRodada(partidas, {})).toBeNull();
  });
});
