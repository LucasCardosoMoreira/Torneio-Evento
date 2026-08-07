import { describe, expect, it } from "vitest";
import { generateRoundRobinSchedule } from "./generator";
import { computeRoundRobinStandings } from "./standings";

describe("pontos corridos", () => {
  it("gera turno único sem repetir confronto nem participante na rodada", () => {
    const schedule = generateRoundRobinSchedule(["A", "B", "C", "D", "E", "F"]);
    expect(schedule.rounds).toBe(5);
    expect(schedule.pairings).toHaveLength(15);
    expect(new Set(schedule.pairings.map((p) => [p.p0, p.p1].sort().join("-"))).size).toBe(15);
    for (let round = 1; round <= schedule.rounds; round++) {
      const ids = schedule.pairings.filter((p) => p.round === round).flatMap((p) => [p.p0, p.p1]);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("gera ida e volta e inverte o mando", () => {
    const schedule = generateRoundRobinSchedule(["A", "B", "C", "D"], 2);
    expect(schedule.rounds).toBe(6);
    expect(schedule.pairings).toHaveLength(12);
    const first = schedule.pairings[0];
    expect(schedule.pairings).toContainEqual(expect.objectContaining({ p0: first.p1, p1: first.p0, leg: 2 }));
  });

  it("permite definir três encontros entre cada par", () => {
    const schedule = generateRoundRobinSchedule(["A", "B", "C", "D"], 3);
    expect(schedule.rounds).toBe(9);
    expect(schedule.pairings).toHaveLength(18);

    const meetings = new Map<string, number>();
    for (const pairing of schedule.pairings) {
      const key = [pairing.p0, pairing.p1].sort().join("|");
      meetings.set(key, (meetings.get(key) ?? 0) + 1);
    }
    expect([...meetings.values()]).toEqual(Array(6).fill(3));
  });

  it("equilibra folgas quando a quantidade é ímpar", () => {
    const schedule = generateRoundRobinSchedule(["A", "B", "C", "D", "E"]);
    const rests = Object.values(schedule.byes).flat();
    expect(rests).toHaveLength(5);
    expect(new Set(rests)).toEqual(new Set(["A", "B", "C", "D", "E"]));
  });

  it("calcula pontuação, empate, saldo, W.O. e desempate", () => {
    const rows = computeRoundRobinStandings(
      ["A", "B", "C"],
      [
        { p0: "A", p1: "B", winner: "A", scoreHome: 2, scoreAway: 0 },
        { p0: "B", p1: "C", winner: null, scoreHome: 1, scoreAway: 1, resultType: "empate" },
        { p0: "C", p1: "A", winner: "C", resultType: "wo", scoreHome: 3, scoreAway: 0 },
      ],
      { pointsWo: 4 }
    );
    expect(rows[0]).toMatchObject({ participantId: "C", points: 5, wins: 1, draws: 1 });
    expect(rows.find((row) => row.participantId === "A")).toMatchObject({ points: 3, goalDiff: -1 });
  });

  it("resolve empate triplo pelo minitorneio entre os participantes empatados", () => {
    const rows = computeRoundRobinStandings(
      ["A", "B", "C", "D"],
      [
        { p0: "A", p1: "B", winner: "A" },
        { p0: "A", p1: "C", winner: "A" },
        { p0: "B", p1: "C", winner: "B" },
        { p0: "D", p1: "A", winner: "D" },
        { p0: "B", p1: "D", winner: "B" },
        { p0: "C", p1: "D", winner: "C" },
        { p0: "C", p1: "D", winner: "C" },
      ],
      { tiebreakers: ["points", "head_to_head"] }
    );

    expect(rows.slice(0, 3).map((row) => row.participantId)).toEqual(["A", "B", "C"]);
    expect(rows[0].points).toBe(6);
    expect(rows[0].tiebreakReason).toBe("Confronto direto entre os empatados");
  });

  it("aplica bônus e penalizações uma única vez antes de ordenar", () => {
    const rows = computeRoundRobinStandings(
      ["A", "B"],
      [{ p0: "A", p1: "B", winner: "A" }],
      {
        adjustments: [
          { participantId: "A", points: -4, reason: "Atraso" },
          { participantId: "B", points: 2, reason: "Bônus" },
        ],
      }
    );
    expect(rows.map((row) => [row.participantId, row.points])).toEqual([["B", 2], ["A", -1]]);
  });
});
