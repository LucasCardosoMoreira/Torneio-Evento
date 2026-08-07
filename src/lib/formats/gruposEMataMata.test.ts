import { describe, expect, it } from "vitest";
import { buildGroupStageRows, buildInitialMatchRows } from "./index";
import { computeFinalRanking } from "./stageRanking";
import { defaultCreationRoutes } from "../routing/creation";
import { resolverRotas } from "../routing/resolve";
import { ordemDeExecucao } from "../routing/ordem";
import { validarFluxo } from "../routing/validate";
import { distribuicaoDeVagas, vagasQueAvancam } from "../routing/vagasDeGrupos";
import type { FaseDoFluxo } from "../routing/types";
import type { GroupStageConfig } from "./groupStage/types";
import type { MatchRow } from "../supabase/types";

/* ==========================================================================
 * "tentei criar uma fase de grupos e mata mata e o sistema nao permitiu"
 *
 * Percorre o caminho inteiro do assistente para esse torneio: rotas padrão,
 * validação, ordem das fases, geração dos grupos, classificação, aplicação das
 * rotas e geração do mata-mata com quem passou.
 * ======================================================================== */

const JOGADORES = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);

const FASES: FaseDoFluxo[] = [
  { id: "fase-previa-1", nome: "Fase de grupos", ordem: 1, formato: "group_stage", grupos: 2 },
  { id: "fase-previa-2", nome: "Mata-mata", ordem: 2, formato: "single_elimination" },
];

/** As rotas que o assistente cria sozinho: 4 avançam, o resto cai. */
const ROTAS = defaultCreationRoutes([8, 4]);

describe("torneio de grupos + mata-mata, do assistente até as partidas", () => {
  it("o assistente monta as rotas sem erro que impeça a criação", () => {
    const erros = validarFluxo(FASES, ROTAS, JOGADORES.length).filter((p) => p.gravidade === "erro");
    expect(erros).toEqual([]);
  });

  it("descobre que os grupos vêm antes do mata-mata", () => {
    const { ordem, emCiclo } = ordemDeExecucao(FASES, ROTAS);
    expect(ordem.map((f) => f.nome)).toEqual(["Fase de grupos", "Mata-mata"]);
    expect(emCiclo).toEqual([]);
  });

  it("deduz 2 classificados por grupo a partir da faixa declarada", () => {
    const daFase = ROTAS.filter((r) => r.faseOrigemId === "fase-previa-1");
    expect(vagasQueAvancam(daFase)).toBe(4);
    expect(distribuicaoDeVagas(4, 2)).toEqual({ qualifyPerGroup: 2, bestRemaining: 0 });
  });

  it("gera os grupos, classifica todo mundo e leva os 4 certos ao mata-mata", () => {
    const config: GroupStageConfig = {
      groupCount: 2, distribution: "seeded", doubleRound: false,
      pointsWin: 3, pointsDraw: 1, pointsLoss: 0, allowDraw: false,
      unequalComparison: "win_rate", tiebreakers: ["points", "wins"],
      ...distribuicaoDeVagas(4, 2),
    };

    const { rows: cruas, groups } = buildGroupStageRows("t", "grupos", JOGADORES, [], config);
    expect(groups).toHaveLength(2);

    // Dentro de cada grupo vence sempre quem está no slot 0.
    const rows = cruas.map((r, i) => ({
      ...r, id: `r${i}`, created_at: "", result_type: "regular",
      winner: (r.participants as { p0: string }).p0, state: "done",
      score_data: { home: 2, away: 0 },
    })) as unknown as MatchRow[];

    const classificacao = computeFinalRanking("group_stage", rows, config, { groups });

    // A correção da sessão 3: a classificação traz os 8, não só os 4 que passam.
    expect(classificacao).toHaveLength(8);

    const { destinos, semRota } = resolverRotas(
      classificacao,
      ROTAS.filter((r) => r.faseOrigemId === "fase-previa-1"),
      { grupos: groups.map((g) => g.memberIds) }
    );
    expect(semRota).toEqual([]);

    const avancam = destinos.find((d) => d.faseDestinoId === "fase-previa-2");
    const eliminados = destinos.find((d) => d.faseDestinoId === null);
    expect(avancam?.participantes).toHaveLength(4);
    expect(eliminados?.participantes).toHaveLength(4);
    // Ninguém pode avançar e ser eliminado ao mesmo tempo.
    expect(
      avancam!.participantes.filter((id) => eliminados!.participantes.includes(id))
    ).toEqual([]);

    // E o mata-mata realmente nasce com esses 4.
    const chave = buildInitialMatchRows("t", "mata", "single_elimination", avancam!.participantes, [], {});
    expect(chave).toHaveLength(4); // 2 semis + terceiro lugar + final
    expect(chave.some((partida) => partida.external_id === "TERCEIRO-LUGAR")).toBe(true);
    const naChave = new Set(
      chave.flatMap((m) => {
        const p = m.participants as { p0: string | null; p1: string | null };
        return [p.p0, p.p1].filter(Boolean);
      })
    );
    for (const id of avancam!.participantes) expect(naChave.has(id)).toBe(true);
  });
});
