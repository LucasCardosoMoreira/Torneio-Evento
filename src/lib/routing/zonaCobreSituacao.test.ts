import { describe, expect, it } from "vitest";
import { resolveClassificationZones } from "./classificationZones";
import type { RouteRow } from "./db";

/* ==========================================================================
 * A tabela de classificação deixou de ter a coluna "Situação" porque a faixa
 * que separa os blocos já diz a mesma coisa — e era a coluna que estourava a
 * largura da página, criando barra de rolagem permanente.
 *
 * Isso só é seguro enquanto TODA situação vier acompanhada de uma faixa que a
 * expressa. Estes testes travam essa invariante na origem.
 * ======================================================================== */

function routeRow(patch: Partial<RouteRow> & Pick<RouteRow, "id">): RouteRow {
  return {
    tournament_id: "t",
    source_phase_id: "f1",
    destination_phase_id: "f2",
    route_name: patch.id,
    selection_type: "faixa_de_posicoes",
    position_start: null,
    position_end: null,
    per_group: null,
    status_result: "classificado",
    max_participants: null,
    priority: 1,
    automatic: true,
    preserve_seed: true,
    config: {},
    created_at: "",
    updated_at: "",
    ...patch,
  } as RouteRow;
}

const FASES = [
  { id: "f1", name: "Fase de pontos corridos" },
  { id: "f2", name: "Mata-mata Final" },
  { id: "f3", name: "Mata-mata Repescagem" },
];

const CLASSIFICACAO = Array.from({ length: 9 }, (_, i) => `p${i + 1}`);

// O cenário do print do organizador: 3 classificados, 5 na repescagem, 1 fora.
const ROTAS = [
  routeRow({ id: "classificados", destination_phase_id: "f2", position_start: 1, position_end: 3, priority: 1 }),
  routeRow({ id: "repescagem", destination_phase_id: "f3", status_result: "repescagem", position_start: 4, position_end: 8, priority: 2 }),
  routeRow({ id: "eliminados", destination_phase_id: null, selection_type: "eliminacao", status_result: "eliminado", position_start: 9, position_end: null, priority: 3 }),
];

describe("toda situação vem com uma faixa que a expressa", () => {
  const zonas = resolveClassificationZones("f1", CLASSIFICACAO, ROTAS, FASES);

  it("cobre todo participante da classificação", () => {
    expect(zonas.size).toBe(9);
  });

  it("nenhuma zona tem situação sem faixa — é o que permite tirar a coluna", () => {
    for (const [, zona] of zonas) {
      expect(zona.zoneLabel).toBeTruthy();
    }
  });

  it("a faixa do classificado nomeia o destino, então a coluna era supérflua", () => {
    const zona = zonas.get("p1")!;
    expect(zona.situation).toBe("classificado");
    expect(zona.destination).toBe("Mata-mata Final");
    expect(zona.zoneLabel).toBe("Classificados para Mata-mata Final");
    // A faixa contém o destino: é isto que a tabela usa para não repeti-lo.
    expect(zona.zoneLabel).toContain(zona.destination);
  });

  it("a faixa da repescagem também carrega o destino, sem gaguejar", () => {
    const zona = zonas.get("p4")!;
    expect(zona.situation).toBe("repescagem");
    expect(zona.destination).toBe("Mata-mata Repescagem");
    // O nome da fase já diz "Repescagem": usá-lo sozinho evita
    // "Repescagem · Mata-mata Repescagem" sem perder o destino.
    expect(zona.zoneLabel).toBe("Mata-mata Repescagem");
    expect(zona.zoneLabel).toContain(zona.destination);
  });

  it("prefixa a repescagem quando o nome da fase não a menciona", () => {
    const zonasChaveB = resolveClassificationZones(
      "f1",
      CLASSIFICACAO,
      [routeRow({ id: "r", destination_phase_id: "f4", status_result: "repescagem", position_start: 1, position_end: 2 })],
      [...FASES, { id: "f4", name: "Chave B" }]
    );
    expect(zonasChaveB.get("p1")!.zoneLabel).toBe("Repescagem · Chave B");
  });

  it("duas repescagens para fases diferentes não colapsam na mesma faixa", () => {
    // Antes, quando os dois nomes continham "repescagem", ambas viravam a
    // faixa "Repescagem" — os dois blocos se fundiam num só na tela e o
    // organizador não via para onde cada grupo ia.
    const zonasDuplas = resolveClassificationZones(
      "f1",
      CLASSIFICACAO,
      [
        routeRow({ id: "rA", destination_phase_id: "fA", status_result: "repescagem", position_start: 1, position_end: 2, priority: 1 }),
        routeRow({ id: "rB", destination_phase_id: "fB", status_result: "repescagem", position_start: 3, position_end: 4, priority: 2 }),
      ],
      [...FASES, { id: "fA", name: "Repescagem A" }, { id: "fB", name: "Repescagem B" }]
    );
    expect(zonasDuplas.get("p1")!.zoneLabel).toBe("Repescagem A");
    expect(zonasDuplas.get("p3")!.zoneLabel).toBe("Repescagem B");
    expect(zonasDuplas.get("p1")!.zoneLabel).not.toBe(zonasDuplas.get("p3")!.zoneLabel);
  });

  it("o eliminado tem faixa própria e destino sem informação nova", () => {
    const zona = zonas.get("p9")!;
    expect(zona.situation).toBe("eliminado");
    expect(zona.zoneLabel).toBe("Eliminados");
    expect(zona.destination).toBe("Encerrado");
  });

  it("as faixas mudam entre os blocos, senão não haveria separação visível", () => {
    const faixas = CLASSIFICACAO.map((id) => zonas.get(id)!.zoneLabel);
    expect(new Set(faixas).size).toBe(3);
  });

  it("sem rota nenhuma, não há zona — e a tabela cai no modo neutro", () => {
    expect(resolveClassificationZones("f1", CLASSIFICACAO, [], FASES).size).toBe(0);
  });
});
