import { describe, expect, it } from "vitest";
import {
  buildInitialMatchRows,
  buildGroupStageRows,
  matchRowsToSingleEliminationBracket,
  matchRowsToDoubleEliminationBracket,
  bracketMatchesToRowUpdates,
  matchRowsToSwissResults,
  recordSingleEliminationResult,
  recordDoubleEliminationResult,
} from "./index";
import { DEFAULT_GROUP_STAGE_CONFIG } from "./groupStage/types";
import type { MatchRow } from "../supabase/types";

/** Simulates rows coming back from Postgres: real DB ids + a jsonb round-trip. */
function toDbRows(newRows: ReturnType<typeof buildInitialMatchRows>): MatchRow[] {
  return newRows.map((r, i) => ({
    ...JSON.parse(JSON.stringify(r)),
    id: `row-${i + 1}`,
    created_at: new Date().toISOString(),
  }));
}

describe("resultados do Sistema suíço", () => {
  it("gera confrontos individuais como em um torneio de xadrez", () => {
    const rows = buildInitialMatchRows(
      "t1",
      "s1",
      "swiss",
      ["A", "B", "C", "D"],
      [],
      { rounds: 3, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsBye: 3, allowDraw: true }
    );

    expect(rows).toHaveLength(2);
    expect(rows.every((row) =>
      Object.keys(row.participants).sort().join(",") === "p0,p1"
    )).toBe(true);
    expect(rows.flatMap((row) => Object.values(row.participants))).toHaveLength(4);
  });

  it("ignora pareamentos ainda pendentes", () => {
    const rows = toDbRows(
      buildInitialMatchRows(
        "t1",
        "s1",
        "swiss",
        ["A", "B", "C", "D"],
        [],
        { rounds: 3, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsBye: 3, allowDraw: true }
      )
    );
    expect(matchRowsToSwissResults(rows)).toEqual([]);
    rows[0].state = "done";
    rows[0].winner = null;
    expect(matchRowsToSwissResults(rows)).toHaveLength(1);
  });
});

describe("formatos de pontos corridos completos", () => {
  it("gera pontos corridos normal em turno único", () => {
    const rows = buildInitialMatchRows("t", "s", "round_robin", ["A", "B", "C", "D"], [], {
      cycles: 1, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsWo: 3,
      allowDraw: true, tiebreakers: ["points", "wins"], qualifyCount: 2, repechageCount: 0,
    });
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((row) => row.round))).toEqual(new Set([1, 2, 3]));
  });

  it("forma duplas fixas automaticamente sem duplicar jogador", () => {
    const rows = buildInitialMatchRows("t", "s", "fixed_doubles", ["A", "B", "C", "D", "E", "F"], [], {
      cycles: 1, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsWo: 3,
      allowDraw: true, tiebreakers: ["points", "wins"], qualifyCount: 0, repechageCount: 0,
      formation: "seeded", teams: [], individualStandings: false,
    });
    expect(rows).toHaveLength(3);
    const teams = rows.flatMap((row) => {
      const participants = row.participants as { team0: string[]; team1: string[] };
      return [participants.team0, participants.team1];
    });
    expect(new Set(teams.map((team) => team.join("+"))).size).toBe(3);
  });

  it("repete três vezes o confronto entre cada dupla fixa", () => {
    const rows = buildInitialMatchRows("t", "s", "fixed_doubles", ["A", "B", "C", "D"], [], {
      cycles: 3, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsWo: 3,
      allowDraw: true, tiebreakers: ["points"], qualifyCount: 0, repechageCount: 0,
      formation: "seeded", teams: [], individualStandings: false,
    });

    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((row) => row.round))).toEqual(new Set([1, 2, 3]));
  });

  it("persiste três ciclos de grupos com rodadas e IDs únicos", () => {
    const { rows } = buildGroupStageRows(
      "t",
      "s",
      ["A", "B", "C", "D"],
      [],
      { ...DEFAULT_GROUP_STAGE_CONFIG, groupCount: 1, cycles: 3 }
    );

    expect(rows).toHaveLength(18);
    expect(new Set(rows.map((row) => row.external_id)).size).toBe(rows.length);
    expect(new Set(rows.map((row) => row.round))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]));
    expect(new Set(rows.map((row) => (row.format_data as { cycle: number }).cycle))).toEqual(
      new Set([1, 2, 3])
    );
    for (const round of new Set(rows.map((row) => row.round))) {
      const participants = rows
        .filter((row) => row.round === round)
        .flatMap((row) => Object.values(row.participants));
      expect(new Set(participants).size).toBe(participants.length);
    }
  });

  it("usa diretamente em duplas um jogo cadastrado como 1x1", () => {
    const rows = buildInitialMatchRows("t", "s", "fixed_doubles", ["A", "B", "C", "D"], [{
      id: "luta-1x1",
      minParticipants: 2,
      maxParticipants: 2,
      supportedModes: ["doubles"],
    }], {
      cycles: 1, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsWo: 3,
      allowDraw: false, tiebreakers: ["points"], qualifyCount: 0, repechageCount: 0,
      formation: "seeded", teams: [], individualStandings: false,
    });
    expect(rows[0].game_id).toBe("luta-1x1");
    expect(rows[0].format_data).toMatchObject({
      gameAssignmentStyle: "direto",
      oneVsOneTiebreak: false,
    });
  });

  it("sorteia diretamente jogo individual em duplas rotativas", () => {
    const rows = buildInitialMatchRows(
      "t",
      "s",
      "round_robin_doubles",
      ["A", "B", "C", "D"],
      [{
        id: "arms",
        minParticipants: 2,
        maxParticipants: 4,
        supportedModes: ["individual"],
      }],
      {
        pointsPerWin: 3,
        vetoesPerPlayer: 0,
        gameSelection: {
          mode: "random",
          finalMode: null,
          specialtyRounds: 2,
          tiebreakSelection: "organizer",
          vetoesPerParticipant: 0,
          allowProductionOverride: true,
          avoidRepeatedGame: true,
        },
      }
    );

    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.game_id === "arms")).toBe(true);
    expect(rows.every((row) => row.format_data.gameAssignmentStyle === "direto")).toBe(true);
    expect(rows.every((row) => row.format_data.oneVsOneTiebreak === false)).toBe(true);
  });

  it("usa o jogo mesmo quando a capacidade cadastrada é diferente", () => {
    const rows = buildInitialMatchRows("t", "s", "round_robin", ["A", "B"], [{
      id: "somente-quatro",
      minParticipants: 4,
      maxParticipants: 4,
    }]);
    expect(rows).toHaveLength(1);
    expect(rows[0].game_id).toBe("somente-quatro");
    expect(rows[0].format_data.gameAssignmentStyle).toBe("direto");
  });

  it("deixa o jogo pendente quando o mandante tem o direito de escolha", () => {
    const rows = buildInitialMatchRows("t", "s", "round_robin", ["A", "B"], [{
      id: "jogo-1x1",
      minParticipants: 2,
      maxParticipants: 2,
    }], {
      cycles: 2, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsWo: 3,
      allowDraw: true, tiebreakers: ["points"], qualifyCount: 0, repechageCount: 0,
      gameSelection: {
        mode: "home", finalMode: null, specialtyRounds: 2,
        tiebreakSelection: "organizer", vetoesPerParticipant: 0,
        allowProductionOverride: true, avoidRepeatedGame: true,
      },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.game_id === null)).toBe(true);
    expect(rows.every((row) => row.format_data.gameSelectionMode === "home")).toBe(true);
    expect(rows.map((row) => row.participants)).toEqual([
      { p0: "A", p1: "B" },
      { p0: "B", p1: "A" },
    ]);
  });

  it("impede jogador em duas duplas fixas", () => {
    expect(() => buildInitialMatchRows("t", "s", "fixed_doubles", ["A", "B", "C", "D"], [], {
      cycles: 1, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, pointsWo: 3,
      allowDraw: true, tiebreakers: ["points"], qualifyCount: 0, repechageCount: 0,
      formation: "manual",
      teams: [
        { id: "T1", name: "Um", memberIds: ["A", "B"] },
        { id: "T2", name: "Dois", memberIds: ["A", "C"] },
      ],
      individualStandings: false,
    })).toThrow(/duas duplas/i);
  });
});

describe("DB row <-> in-memory bracket round-trip — single elimination", () => {
  it("cria por padrão a disputa entre os perdedores das semifinais", () => {
    const rows = buildInitialMatchRows(
      "t1",
      "s1",
      "single_elimination",
      ["P1", "P2", "P3", "P4"],
      [{ id: "jogo-da-semifinal", modeConfig: { semifinalOnly: true } }],
      { semifinalBestOf: 3 }
    );
    expect(rows.find((row) => row.external_id === "TERCEIRO-LUGAR")).toMatchObject({
      game_id: "jogo-da-semifinal",
      format_data: { thirdPlace: true, bestOf: 3 },
    });
  });

  it("propagates a recorded winner into the next round's row update", () => {
    const players = ["P1", "P2", "P3", "P4"];
    const newRows = buildInitialMatchRows("t1", "s1", "single_elimination", players);
    const rows = toDbRows(newRows);
    const externalIdToRowId = Object.fromEntries(rows.map((r) => [r.external_id, r.id]));

    const bracket = matchRowsToSingleEliminationBracket(rows);
    const round1Match = bracket.matches.find((m) => m.round === 1)!;
    const winner = round1Match.participants[0]!;
    recordSingleEliminationResult(bracket, round1Match.id, winner);

    const updates = bracketMatchesToRowUpdates(bracket.matches, externalIdToRowId);
    const recordedUpdate = updates.find((u) => u.id === externalIdToRowId[round1Match.id])!;
    expect(recordedUpdate.winner).toBe(winner);
    expect(recordedUpdate.state).toBe("done");

    const nextMatch = bracket.matches.find((m) => m.id === round1Match.nextMatchId)!;
    const nextUpdate = updates.find((u) => u.id === externalIdToRowId[nextMatch.id])!;
    expect(Object.values(nextUpdate.participants)).toContain(winner);
  });
});

describe("DB row <-> in-memory bracket round-trip — double elimination with byes", () => {
  it("preserves the BYE marker through a JSON round-trip and cascades a bye winner", () => {
    const players = ["P1", "P2", "P3", "P4", "P5"]; // non-power-of-2, forces byes
    const newRows = buildInitialMatchRows("t1", "s1", "double_elimination", players);
    const rows = toDbRows(newRows);
    const externalIdToRowId = Object.fromEntries(rows.map((r) => [r.external_id, r.id]));

    const bracket = matchRowsToDoubleEliminationBracket(rows, true);
    const byeMatch = bracket.matches.find(
      (m) => m.bracketSection === "winners" && m.round === 1 && m.isBye
    )!;
    expect(byeMatch.winner).not.toBeNull();

    // The bye's winner should already be visible in the next match's row update,
    // without needing an explicit recordResult call.
    const updates = bracketMatchesToRowUpdates(bracket.matches, externalIdToRowId);
    const nextMatch = bracket.matches.find((m) => m.id === byeMatch.winnerNextMatchId)!;
    const nextUpdate = updates.find((u) => u.id === externalIdToRowId[nextMatch.id])!;
    expect(Object.values(nextUpdate.participants)).toContain(byeMatch.winner);
  });

  it("drops a winners-bracket loser into the losers bracket row update", () => {
    const players = ["P1", "P2", "P3", "P4"];
    const newRows = buildInitialMatchRows("t1", "s1", "double_elimination", players);
    const rows = toDbRows(newRows);
    const externalIdToRowId = Object.fromEntries(rows.map((r) => [r.external_id, r.id]));

    const bracket = matchRowsToDoubleEliminationBracket(rows, true);
    const wbMatch = bracket.matches.find((m) => m.bracketSection === "winners" && m.round === 1)!;
    const winner = wbMatch.participants[0]!;
    const loser = wbMatch.participants[1]!;
    recordDoubleEliminationResult(bracket, wbMatch.id, winner);

    const updates = bracketMatchesToRowUpdates(bracket.matches, externalIdToRowId);
    const lbMatch = bracket.matches.find((m) => m.id === wbMatch.loserNextMatchId)!;
    const lbUpdate = updates.find((u) => u.id === externalIdToRowId[lbMatch.id])!;
    expect(Object.values(lbUpdate.participants)).toContain(loser);
  });
});
