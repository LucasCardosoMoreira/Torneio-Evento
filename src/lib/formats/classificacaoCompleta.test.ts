import { describe, expect, it } from "vitest";
import { buildInitialMatchRows } from "./index";
import { computeFinalRanking, matchRowsToGroupResults } from "./stageRanking";
import { computeQualified } from "./groupStage/standings";
import { BYE } from "./doubleElimination/bracket";
import type { FormatType, MatchRow } from "../supabase/types";

/* ==========================================================================
 * A classificação final de uma fase tem de conter TODO participante, do 1º ao
 * último. As rotas endereçam por posição — inclusive as de queda ("9º e 10º
 * vão para a repescagem") — e `advanceToNextStage` corta os N primeiros desta
 * lista. Quem sumir daqui some do torneio; quem entrar aqui sem ser jogador
 * rouba a vaga de alguém.
 * ======================================================================== */

const jogadores = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

const CONFIG: Partial<Record<FormatType, Record<string, unknown>>> = {
  group_stage: {
    groupCount: 2, distribution: "seeded", qualifyPerGroup: 2, bestRemaining: 0,
    doubleRound: false, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, allowDraw: false,
    tiebreakers: ["points", "wins"],
  },
  swiss: {
    rounds: 3, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsBye: 3,
    allowDraw: false, firstRound: "split",
  },
  fixed_doubles: { formation: "seeded", teams: [], cycles: 1 },
};

/** Gera a fase e decide todas as partidas: vence sempre quem está no slot 0. */
function disputar(formato: FormatType, n: number) {
  return jogar(formato, n).ranking;
}

function jogar(formato: FormatType, n: number) {
  const config = CONFIG[formato] ?? {};
  const rows = buildInitialMatchRows("t", "s", formato, jogadores(n), [], config as never)
    .map((r, i) => ({ ...r, id: `r${i}`, created_at: "", result_type: "regular" })) as unknown as MatchRow[];

  for (const row of rows) {
    if (row.state === "done") continue;
    const p = row.participants as Record<string, unknown>;
    if (p.teamA && p.teamB) {
      row.winner = "teamA";
    } else {
      const a = p.p0 as string | null;
      const b = p.p1 as string | null;
      if (!a && !b) continue;
      row.winner = a ?? b;
    }
    row.state = "done";
    row.score_data = { home: 2, away: 1 } as never;
  }

  const grupos = formato === "group_stage" ? gruposDe(rows) : [];
  const generated = formato === "group_stage" ? { groups: grupos } : null;
  return {
    ranking: computeFinalRanking(formato, rows, config as never, generated as never),
    rows,
    grupos,
    config,
  };
}

function gruposDe(rows: MatchRow[]) {
  const porGrupo = new Map<number, Set<string>>();
  for (const r of rows) {
    const gi = (r.format_data as { groupIndex?: number }).groupIndex ?? 0;
    const p = r.participants as { p0: string; p1: string };
    if (!porGrupo.has(gi)) porGrupo.set(gi, new Set());
    porGrupo.get(gi)!.add(p.p0);
    porGrupo.get(gi)!.add(p.p1);
  }
  return [...porGrupo.entries()].map(([index, ids]) => ({
    index,
    name: `Grupo ${String.fromCharCode(65 + index)}`,
    memberIds: [...ids],
  }));
}

const FORMATOS: FormatType[] = [
  "round_robin", "round_robin_doubles", "fixed_doubles",
  "single_elimination", "double_elimination", "group_stage", "swiss",
];

describe.each(FORMATOS)("classificação final de %s", (formato) => {
  // 4 a 20: cobre chaves com folga (5, 6, 7…), grupos desiguais e duplas.
  for (let n = 4; n <= 20; n++) {
    const invalido =
      (formato === "fixed_doubles" && n % 2 !== 0) ||
      (formato === "round_robin_doubles" && n < 4);
    if (invalido) continue;

    it(`classifica os ${n} participantes, sem sobrar nem faltar ninguém`, () => {
      const ranking = disputar(formato, n);
      expect(ranking).toHaveLength(n);
      expect(new Set(ranking).size).toBe(n);
      expect(ranking).not.toContain(BYE);
    });
  }
});

describe("regressões que motivaram estes testes", () => {
  it("não deixa o adversário imaginário da folga entrar na classificação", () => {
    // Com 5 jogadores a chave dupla tem folgas. O BYE chegava a terminar em
    // 3º, empurrando p4, p3 e p5 uma posição para baixo — e, como a passagem
    // de fase corta os N primeiros, ele era inscrito na fase seguinte.
    const ranking = disputar("double_elimination", 5);
    expect(ranking).not.toContain(BYE);
    expect(ranking).toHaveLength(5);
  });

  it("mantém os eliminados na classificação da fase de grupos", () => {
    // Antes devolvia só os classificados (4 de 8), então uma rota
    // "5º ao 8º vai para a repescagem" não encontrava ninguém.
    const ranking = disputar("group_stage", 8);
    expect(ranking).toHaveLength(8);
  });

  it("põe os classificados da fase de grupos à frente dos eliminados", () => {
    // Garante que cortar os N primeiros continua entregando exatamente quem se
    // classificou — a passagem de fase depende disso.
    const { ranking, rows, grupos, config } = jogar("group_stage", 8);
    const classificados = computeQualified(grupos, matchRowsToGroupResults(rows), config as never);

    expect(classificados.length).toBe(4);
    expect([...ranking.slice(0, classificados.length)].sort()).toEqual([...classificados].sort());
  });
});
