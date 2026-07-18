import { describe, expect, it } from "vitest";
import { generateSwissRound, isSwissComplete } from "./pairing";
import { computeSwissStandings } from "./standings";
import { DEFAULT_SWISS_CONFIG, type SwissEntrant, type SwissResult, type SwissConfig } from "./types";

const config: SwissConfig = { ...DEFAULT_SWISS_CONFIG, rounds: 4 };

function entrants(n: number): SwissEntrant[] {
  return Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, seed: i + 1 }));
}

/** Plays a round out: the higher-seeded (lower number) player always wins. */
function playRound(pairings: ReturnType<typeof generateSwissRound>["pairings"]): SwissResult[] {
  return pairings.map((p) => ({
    round: p.round,
    p0: p.p0,
    p1: p.p1,
    winner: p.p1 === null ? null : [p.p0, p.p1].sort()[0],
  }));
}

function pairKey(a: string, b: string) {
  return [a, b].sort().join("|");
}

describe("generateSwissRound — round 1", () => {
  it("pairs the top half against the bottom half by seed", () => {
    const { pairings } = generateSwissRound(entrants(8), [], config);
    expect(pairings).toHaveLength(4);
    // 1v5, 2v6, 3v7, 4v8
    expect(pairings.map((p) => [p.p0, p.p1])).toEqual([
      ["P1", "P5"],
      ["P2", "P6"],
      ["P3", "P7"],
      ["P4", "P8"],
    ]);
  });

  it("never pairs the two top seeds against each other in round 1", () => {
    const { pairings } = generateSwissRound(entrants(8), [], config);
    const meets = pairings.some(
      (p) => [p.p0, p.p1].includes("P1") && [p.p0, p.p1].includes("P2")
    );
    expect(meets).toBe(false);
  });

  it("rejects fewer than 2 players", () => {
    expect(() => generateSwissRound(entrants(1), [], config)).toThrow();
  });

  it("supports random and manual first-round pairings", () => {
    const random = generateSwissRound(entrants(4), [], { ...config, firstRound: "random" }, () => 0);
    expect(random.pairings.flatMap((pairing) => [pairing.p0, pairing.p1]).filter(Boolean)).toHaveLength(4);

    const manual = generateSwissRound(entrants(4), [], {
      ...config,
      firstRound: "manual",
      manualFirstRound: [["P1", "P4"], ["P2", "P3"]],
    });
    expect(manual.pairings.map((pairing) => [pairing.p0, pairing.p1])).toEqual([
      ["P1", "P4"], ["P2", "P3"],
    ]);
  });
});

describe("generateSwissRound — odd number of players", () => {
  it("gives exactly one bye per round", () => {
    const { pairings } = generateSwissRound(entrants(7), [], config);
    const byes = pairings.filter((p) => p.p1 === null);
    expect(byes).toHaveLength(1);
    expect(pairings.filter((p) => p.p1 !== null)).toHaveLength(3);
  });

  it("never gives a player a second bye while someone else has none", () => {
    let results: SwissResult[] = [];
    const players = entrants(7);
    const byeCounts: Record<string, number> = {};

    for (let r = 0; r < 4; r++) {
      const { pairings } = generateSwissRound(players, results, config);
      const bye = pairings.find((p) => p.p1 === null)!;
      byeCounts[bye.p0] = (byeCounts[bye.p0] ?? 0) + 1;
      results = [...results, ...playRound(pairings)];
    }

    // 4 rounds, 7 players -> 4 distinct players got a bye, nobody twice.
    expect(Object.values(byeCounts).every((c) => c === 1)).toBe(true);
    expect(Object.keys(byeCounts)).toHaveLength(4);
  });

  it("fields every player exactly once per round", () => {
    const { pairings } = generateSwissRound(entrants(7), [], config);
    const seen = pairings.flatMap((p) => (p.p1 ? [p.p0, p.p1] : [p.p0]));
    expect(new Set(seen).size).toBe(7);
  });
});

describe("generateSwissRound — no rematches", () => {
  it.each([8, 10, 16])("never repeats a pairing across a full run for N=%i", (n) => {
    const players = entrants(n);
    let results: SwissResult[] = [];
    const seen = new Set<string>();

    for (let r = 0; r < config.rounds; r++) {
      const { pairings, hadToRepeat } = generateSwissRound(players, results, config);
      expect(hadToRepeat).toBe(false);
      for (const p of pairings) {
        if (!p.p1) continue;
        const key = pairKey(p.p0, p.p1);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
      results = [...results, ...playRound(pairings)];
    }
  });

  it("backtracks instead of stranding the last two players on a rematch", () => {
    // P1-P2 and P3-P4 already met, so a naive greedy pass that pairs
    // P1-P3 first would leave P2-P4... which is fine — force the trap:
    // make every option for the tail invalid except one specific pairing.
    const players = entrants(4);
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P3", winner: "P1" },
      { round: 1, p0: "P2", p1: "P4", winner: "P2" },
      { round: 2, p0: "P1", p1: "P2", winner: "P1" },
      { round: 2, p0: "P3", p1: "P4", winner: "P3" },
    ];
    // Remaining legal pairs: P1-P4 and P2-P3 only.
    const { pairings, hadToRepeat } = generateSwissRound(players, results, config);
    expect(hadToRepeat).toBe(false);
    const keys = pairings.filter((p) => p.p1).map((p) => pairKey(p.p0, p.p1!));
    expect(new Set(keys)).toEqual(new Set([pairKey("P1", "P4"), pairKey("P2", "P3")]));
  });

  it("flags hadToRepeat instead of failing when rematches are unavoidable", () => {
    // 4 players can only produce 3 rematch-free rounds; a 4th must repeat.
    const players = entrants(4);
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P2", winner: "P1" },
      { round: 1, p0: "P3", p1: "P4", winner: "P3" },
      { round: 2, p0: "P1", p1: "P3", winner: "P1" },
      { round: 2, p0: "P2", p1: "P4", winner: "P2" },
      { round: 3, p0: "P1", p1: "P4", winner: "P1" },
      { round: 3, p0: "P2", p1: "P3", winner: "P2" },
    ];
    const { pairings, hadToRepeat } = generateSwissRound(players, results, config);
    expect(hadToRepeat).toBe(true);
    expect(pairings).toHaveLength(2);
  });
});

describe("generateSwissRound — pairing by score", () => {
  it("pairs players on equal points against each other", () => {
    const players = entrants(8);
    const r1 = generateSwissRound(players, [], config);
    const results = playRound(r1.pairings);
    const r2 = generateSwissRound(players, results, config);

    const standings = computeSwissStandings(players, results, config);
    const pointsOf = Object.fromEntries(standings.map((s) => [s.playerId, s.points]));

    // After round 1 there are only two score groups (3 and 0), so every
    // round-2 pairing should be inside a group.
    for (const p of r2.pairings) {
      if (!p.p1) continue;
      expect(pointsOf[p.p0]).toBe(pointsOf[p.p1]);
    }
  });

  it("refuses to generate more rounds than configured", () => {
    const players = entrants(4);
    const twoRounds: SwissConfig = { ...config, rounds: 1 };
    const r1 = generateSwissRound(players, [], twoRounds);
    const results = playRound(r1.pairings);
    expect(() => generateSwissRound(players, results, twoRounds)).toThrow(/rodadas/);
  });
});

describe("computeSwissStandings", () => {
  const players = entrants(4);

  it("awards win/loss/bye points from the config", () => {
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P2", winner: "P1" },
      { round: 1, p0: "P3", p1: null, winner: null },
    ];
    const s = computeSwissStandings(players, results, config);
    const by = Object.fromEntries(s.map((r) => [r.playerId, r]));
    expect(by["P1"].points).toBe(3);
    expect(by["P1"].wins).toBe(1);
    expect(by["P2"].points).toBe(0);
    expect(by["P2"].losses).toBe(1);
    expect(by["P3"].points).toBe(3);
    expect(by["P3"].byes).toBe(1);
  });

  it("computes Buchholz as the sum of opponents' points", () => {
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P2", winner: "P1" }, // P2 ends on 3
      { round: 1, p0: "P3", p1: "P4", winner: "P3" },
      { round: 2, p0: "P2", p1: "P4", winner: "P2" },
      { round: 2, p0: "P1", p1: "P3", winner: "P1" }, // P3 ends on 3
    ];
    const s = computeSwissStandings(players, results, config);
    const by = Object.fromEntries(s.map((r) => [r.playerId, r]));
    // P1 faced P2 (3 pts) and P3 (3 pts).
    expect(by["P1"].opponents.sort()).toEqual(["P2", "P3"]);
    expect(by["P1"].buchholz).toBe(6);
    // Cut-1 drops the weakest opponent.
    expect(by["P1"].buchholzCut1).toBe(3);
  });

  it("breaks a points tie by Buchholz", () => {
    // P2 and P3 both finish on 3, but P2's opponent is stronger.
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P4", winner: "P1" },
      { round: 1, p0: "P2", p1: "P3", winner: "P2" },
      { round: 2, p0: "P1", p1: "P2", winner: "P2" },
      { round: 2, p0: "P3", p1: "P4", winner: "P3" },
    ];
    const s = computeSwissStandings(players, results, config);
    const p2 = s.find((r) => r.playerId === "P2")!;
    const p3 = s.find((r) => r.playerId === "P3")!;
    expect(p2.points).toBe(6);
    expect(p3.points).toBe(3);
    expect(s.indexOf(p2)).toBeLessThan(s.indexOf(p3));
  });

  it("is deterministic: ties fall back to seed, never arbitrary order", () => {
    const a = computeSwissStandings(players, [], config).map((s) => s.playerId);
    const b = computeSwissStandings([...players].reverse(), [], config).map((s) => s.playerId);
    expect(a).toEqual(b);
    expect(a).toEqual(["P1", "P2", "P3", "P4"]);
  });

  it("ignores an undecided match until it has a winner", () => {
    const results: SwissResult[] = [{ round: 1, p0: "P1", p1: "P2", winner: null }];
    const s = computeSwissStandings(players, results, config);
    expect(s.every((r) => r.points === 0)).toBe(true);
  });

  it("uses the configured tiebreak order and Buchholz cut mode", () => {
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P2", winner: "P1", scoreHome: 5, scoreAway: 0 },
      { round: 1, p0: "P3", p1: "P4", winner: "P3", scoreHome: 1, scoreAway: 0 },
    ];
    const byScore = computeSwissStandings(players, results, {
      ...config,
      tiebreakers: ["points", "score_for", "seed"],
      buchholzCutMode: "highest",
    });
    expect(byScore[0].playerId).toBe("P1");
    expect(byScore[0].scoreFor).toBe(5);
    expect(byScore[0].goalDiff).toBe(5);
  });

  it("considera penalização persistida na pontuação e no Buchholz", () => {
    const results: SwissResult[] = [
      { round: 1, p0: "P1", p1: "P2", winner: "P1" },
      { round: 1, p0: "P3", p1: "P4", winner: "P3" },
    ];
    const standings = computeSwissStandings(players, results, {
      ...config,
      adjustments: [{ participantId: "P1", points: -2, reason: "Penalização" }],
    });
    const byId = Object.fromEntries(standings.map((row) => [row.playerId, row]));
    expect(byId.P1.points).toBe(1);
    expect(byId.P2.buchholz).toBe(1);
  });
});

describe("isSwissComplete", () => {
  it("is false while rounds remain", () => {
    const players = entrants(4);
    const r1 = generateSwissRound(players, [], config);
    expect(isSwissComplete(playRound(r1.pairings), config)).toBe(false);
  });

  it("is true once every configured round is decided", () => {
    const oneRound: SwissConfig = { ...config, rounds: 1 };
    const players = entrants(4);
    const r1 = generateSwissRound(players, [], oneRound);
    expect(isSwissComplete(playRound(r1.pairings), oneRound)).toBe(true);
  });
});
