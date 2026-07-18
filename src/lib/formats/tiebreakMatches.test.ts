import { describe, expect, it } from "vitest";
import type { MatchRow, RoundRobinDoublesConfig } from "../supabase/types";
import { computeStandings } from "./roundRobinDoubles/standings";
import { buildTiebreakMatchRows, getTiebreakStatus } from "./tiebreakMatches";

function match(id: string, participants: Record<string, unknown>, winner: string): MatchRow {
  return {
    id, tournament_id: "t1", stage_id: "f1", external_id: id,
    round: 1, position: 1, participants, game_id: null, winner,
    score: null, score_data: { home: 1, away: 0, display: "1 x 0" },
    state: "done", format_data: {}, result_type: "regular", score_details: [],
    created_at: "2026-01-01T00:00:00.000Z",
  };
}

const config: RoundRobinDoublesConfig = {
  pointsPerWin: 3,
  pointsDraw: 1,
  pointsLoss: 0,
  pointsWo: 3,
  vetoesPerPlayer: 0,
  tiebreakers: ["points", "tiebreak_match"],
};

describe("partidas opcionais de desempate", () => {
  it("cria um confronto individual e não concede pontos extras", () => {
    const regular = [
      match("m1", { teamA: ["a", "c"], teamB: ["b", "d"] }, "teamA"),
      match("m2", { teamA: ["b", "c"], teamB: ["a", "d"] }, "teamA"),
    ];
    const before = getTiebreakStatus("round_robin_doubles", regular, config);
    const tied = before.unresolvedGroups.find((group) =>
      group.participantIds.includes("a") && group.participantIds.includes("b")
    );
    expect(before.regularComplete).toBe(true);
    expect(tied?.participantIds).toHaveLength(2);

    const [created] = buildTiebreakMatchRows("t1", "f1", "round_robin_doubles", regular, [tied!]);
    expect(created.participants).toEqual({ teamA: ["a"], teamB: ["b"] });
    expect(created.format_data.isTiebreaker).toBe(true);

    const decided: MatchRow = {
      ...created,
      id: "tb1",
      created_at: "2026-01-01T00:00:00.000Z",
      winner: "teamA",
      state: "done",
      score_data: { home: 1, away: 0, display: "1 x 0" },
    };
    const results = [...regular, decided].map((item) => ({
      teamA: (item.participants as { teamA: string[] }).teamA,
      teamB: (item.participants as { teamB: string[] }).teamB,
      winner: item.winner as "teamA" | "teamB",
      resultType: item.result_type,
      isTiebreaker: Boolean((item.format_data as { isTiebreaker?: boolean }).isTiebreaker),
    }));
    const standings = computeStandings(results, config);
    const a = standings.find((row) => row.playerId === "a")!;
    const b = standings.find((row) => row.playerId === "b")!;

    expect(standings.indexOf(a)).toBeLessThan(standings.indexOf(b));
    expect(a.points).toBe(3);
    expect(b.points).toBe(3);
    expect(a.played).toBe(2);
    expect(a.tiebreakReason).toBe("Partida de desempate");
    expect(getTiebreakStatus("round_robin_doubles", [...regular, decided], config).resolved).toBe(true);
  });
});
