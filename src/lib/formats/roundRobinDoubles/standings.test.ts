import { describe, expect, it } from "vitest";
import { computeStandings } from "./standings";

describe("computeStandings", () => {
  it("awards points to both members of the winning team, none to losers", () => {
    const standings = computeStandings(
      [{ teamA: ["A", "B"], teamB: ["C", "D"], winner: "teamA" }],
      3
    );
    const byId = Object.fromEntries(standings.map((s) => [s.playerId, s]));
    expect(byId["A"].points).toBe(3);
    expect(byId["B"].points).toBe(3);
    expect(byId["C"].points).toBe(0);
    expect(byId["D"].points).toBe(0);
  });

  it("ignores unplayed matches but still lists their players at 0 points", () => {
    const standings = computeStandings(
      [{ teamA: ["A", "B"], teamB: ["C", "D"], winner: null }],
      3
    );
    expect(standings.every((s) => s.points === 0)).toBe(true);
    expect(standings).toHaveLength(4);
  });

  it("sorts descending by points across multiple matches", () => {
    const standings = computeStandings(
      [
        { teamA: ["A", "B"], teamB: ["C", "D"], winner: "teamA" },
        { teamA: ["A", "C"], teamB: ["B", "D"], winner: "teamB" },
      ],
      3
    );
    expect(standings[0].points).toBeGreaterThanOrEqual(standings[1].points);
    expect(standings[1].points).toBeGreaterThanOrEqual(standings[2].points);
    expect(standings[2].points).toBeGreaterThanOrEqual(standings[3].points);
  });

  it("tracks draws, different partners, scores and win rate", () => {
    const standings = computeStandings([
      { teamA: ["A", "B"], teamB: ["C", "D"], winner: "teamA", scoreHome: 4, scoreAway: 2 },
      { teamA: ["A", "C"], teamB: ["B", "D"], winner: null, resultType: "empate", scoreHome: 1, scoreAway: 1 },
    ], { pointsPerWin: 3, pointsDraw: 1, pointsLoss: 0, vetoesPerPlayer: 0 });
    const a = standings.find((row) => row.playerId === "A")!;
    expect(a.played).toBe(2);
    expect(a.partners).toBe(2);
    expect(a.draws).toBe(1);
    expect(a.points).toBe(4);
    expect(a.scoreFor).toBe(5);
    expect(a.goalDiff).toBe(2);
    expect(a.winRate).toBe(50);
  });

  it("usa pontos de W.O. e critérios individuais na ordem configurada", () => {
    const standings = computeStandings([
      { teamA: ["A", "B"], teamB: ["C", "D"], winner: "teamA", resultType: "wo" },
      { teamA: ["A", "C"], teamB: ["E", "F"], winner: "teamB" },
      { teamA: ["E", "F"], teamB: ["G", "H"], winner: "teamB" },
    ], {
      pointsPerWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      pointsWo: 3,
      vetoesPerPlayer: 0,
      tiebreakers: ["points", "partners", "fewest_losses"],
    });
    const a = standings.find((row) => row.playerId === "A")!;
    const e = standings.find((row) => row.playerId === "E")!;
    expect(a.points).toBe(3);
    expect(e.points).toBe(3);
    expect(standings.indexOf(a)).toBeLessThan(standings.indexOf(e));
    expect(a.tiebreakReason).toBe("Número de parceiros diferentes");
  });
});
