import { describe, expect, it } from "vitest";
import { planDownstreamReset, countAffectedResults } from "./editResult";
import {
  buildInitialMatchRows,
  rebuildSingleEliminationBracket,
  rebuildDoubleEliminationBracket,
} from "./index";
import { usesBracketProgression } from "./editResult";
import type { MatchRow } from "../supabase/types";

function toDbRows(newRows: ReturnType<typeof buildInitialMatchRows>): MatchRow[] {
  return newRows.map((r, i) => ({
    ...JSON.parse(JSON.stringify(r)),
    id: `row-${i + 1}`,
    created_at: "",
  }));
}

describe("propagação de resultado por formato", () => {
  it.each(["single_elimination", "double_elimination"] as const)(
    "recalcula a chave em %s",
    (format) => expect(usesBracketProgression(format)).toBe(true)
  );

  it.each(["round_robin_doubles", "group_stage", "swiss"] as const)(
    "salva somente a própria partida em %s",
    (format) => expect(usesBracketProgression(format)).toBe(false)
  );
});

describe("planDownstreamReset — single elimination", () => {
  const rows = toDbRows(buildInitialMatchRows("t", "s", "single_elimination", ["A", "B", "C", "D"]));

  it("clears the final when a semifinal result is edited", () => {
    const semi = rows.find((r) => r.round === 1 && r.position === 1)!;
    const reset = planDownstreamReset(rows, semi);

    const final = rows.find((r) => r.round === 2)!;
    expect(reset.map((u) => u.id)).toContain(final.id);
    // Participants are cleared too: the old winner had been propagated in.
    expect(reset[0].participants).toEqual({ p0: null, p1: null });
    expect(reset[0].winner).toBeNull();
    expect(reset[0].state).toBe("pending");
  });

  it("does not reset anything when the final itself is edited", () => {
    const final = rows.find((r) => r.round === 2)!;
    expect(planDownstreamReset(rows, final)).toEqual([]);
  });
});

describe("planDownstreamReset — double elimination", () => {
  const rows = toDbRows(buildInitialMatchRows("t", "s", "double_elimination", ["A", "B", "C", "D"]));

  it("resets both the winners path and the losers path fed by a match", () => {
    const wb1 = rows.find(
      (r) => (r.format_data as { bracketSection?: string }).bracketSection === "winners" && r.round === 1
    )!;
    const reset = planDownstreamReset(rows, wb1);
    const resetIds = new Set(reset.map((u) => u.id));

    const fd = wb1.format_data as { winnerNextMatchId: string; loserNextMatchId: string };
    const winnerNext = rows.find((r) => r.external_id === fd.winnerNextMatchId)!;
    const loserNext = rows.find((r) => r.external_id === fd.loserNextMatchId)!;

    expect(resetIds.has(winnerNext.id)).toBe(true);
    expect(resetIds.has(loserNext.id)).toBe(true);
  });

  it("reaches the grand final transitively", () => {
    const wb1 = rows.find(
      (r) => (r.format_data as { bracketSection?: string }).bracketSection === "winners" && r.round === 1
    )!;
    const reset = planDownstreamReset(rows, wb1);
    const gf = rows.find((r) => r.external_id === "GF-M1")!;
    expect(reset.map((u) => u.id)).toContain(gf.id);
  });

  it("never resets a structural bye", () => {
    const withByes = toDbRows(
      buildInitialMatchRows("t", "s", "double_elimination", ["A", "B", "C", "D", "E"])
    );
    const first = withByes.find(
      (r) => (r.format_data as { bracketSection?: string }).bracketSection === "winners" && r.round === 1 && !(r.format_data as { isBye?: boolean }).isBye
    )!;
    const reset = planDownstreamReset(withByes, first);
    const byeIds = new Set(
      withByes.filter((r) => (r.format_data as { isBye?: boolean }).isBye).map((r) => r.id)
    );
    expect(reset.some((u) => byeIds.has(u.id))).toBe(false);
  });
});

describe("countAffectedResults", () => {
  it("counts only downstream matches that already have a result", () => {
    const rows = toDbRows(
      buildInitialMatchRows("t", "s", "single_elimination", ["A", "B", "C", "D"])
    );
    const semi = rows.find((r) => r.round === 1 && r.position === 1)!;
    expect(countAffectedResults(rows, semi)).toBe(0);

    const final = rows.find((r) => r.round === 2)!;
    final.winner = "A";
    expect(countAffectedResults(rows, semi)).toBe(1);
  });
});

describe("reconstrução depois de editar resultado", () => {
  it("preserva o outro semifinalista na final da chave simples", () => {
    const rows = toDbRows(buildInitialMatchRows("t", "s", "single_elimination", ["A", "B", "C", "D"]));
    const semis = rows.filter((row) => row.round === 1).sort((a, b) => a.position - b.position);
    const secondSide = semis[1].participants as { p0: string; p1: string };
    semis[1].winner = secondSide.p0;
    const firstSide = semis[0].participants as { p0: string; p1: string };

    const rebuilt = rebuildSingleEliminationBracket(rows, {
      externalId: semis[0].external_id,
      winner: firstSide.p1,
    });
    const final = rebuilt.matches.find((item) => item.round === 2)!;
    expect(final.participants).toContain(firstSide.p1);
    expect(final.participants).toContain(secondSide.p0);
  });

  it("reaplica resultados independentes na chave dupla", () => {
    const rows = toDbRows(buildInitialMatchRows("t", "s", "double_elimination", ["A", "B", "C", "D"]));
    const firstRound = rows.filter((row) =>
      (row.format_data as { bracketSection?: string }).bracketSection === "winners" && row.round === 1
    );
    const secondSide = firstRound[1].participants as { p0: string; p1: string };
    firstRound[1].winner = secondSide.p0;
    const firstSide = firstRound[0].participants as { p0: string; p1: string };

    const rebuilt = rebuildDoubleEliminationBracket(rows, true, {
      externalId: firstRound[0].external_id,
      winner: firstSide.p1,
    });
    const nextId = (firstRound[0].format_data as { winnerNextMatchId: string }).winnerNextMatchId;
    const next = rebuilt.matches.find((item) => item.id === nextId)!;
    expect(next.participants).toContain(firstSide.p1);
    expect(next.participants).toContain(secondSide.p0);
  });

  // Regressão: com número ímpar de jogadores a repescagem ganha byes. Um bye da
  // repescagem se auto-resolve no cascade quando o perdedor cai nele, e esse
  // mesmo confronto também tem vencedor no banco — a reconstrução chegava a
  // registrá-lo duas vezes e estourava "already has a recorded result".
  it.each([5, 6, 7])("joga a chave dupla inteira com byes na repescagem (%i jogadores)", (n) => {
    const players = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
    const rows = toDbRows(buildInitialMatchRows("t", "s", "double_elimination", players));

    const aplicar = (rebuilt: ReturnType<typeof rebuildDoubleEliminationBracket>) => {
      for (const m of rebuilt.matches) {
        const row = rows.find((r) => r.external_id === m.id);
        if (!row) continue;
        row.winner = m.winner;
        row.participants = { p0: m.participants[0], p1: m.participants[1] };
        row.state = m.winner ? "done" : "pending";
      }
    };
    const ehBye = (r: MatchRow) => Boolean((r.format_data as { isBye?: boolean }).isBye);

    let guarda = 0;
    for (;;) {
      if (guarda++ > 200) throw new Error("laço infinito no playthrough");
      const jogavel = rows.find((r) => {
        const p = r.participants as { p0: string | null; p1: string | null };
        return !r.winner && !ehBye(r) && p.p0 && p.p1 && p.p0 !== "__BYE__" && p.p1 !== "__BYE__";
      });
      if (!jogavel) break;
      const p = jogavel.participants as { p0: string };
      // Não deve lançar: o bye já resolvido pelo cascade é só removido da fila.
      const rebuilt = rebuildDoubleEliminationBracket(rows, true, {
        externalId: jogavel.external_id,
        winner: p.p0,
      });
      aplicar(rebuilt);
    }

    expect(rows.find((r) => r.external_id === "GF-M1")?.winner).toBeTruthy();
  });
});
