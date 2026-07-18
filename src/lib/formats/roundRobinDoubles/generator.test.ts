import { describe, expect, it } from "vitest";
import { generateRoundRobinDoublesSchedule } from "./generator";

const NINE_PLAYERS = [
  "Felipe Tosta",
  "Lucas",
  "Pietro",
  "Joao Lucas",
  "Moises",
  "Eduardo",
  "Daniel",
  "Joao Paulo",
  "Felipe Sena",
];

function allPartnerships(players: string[]): Set<string> {
  const pairs = new Set<string>();
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      pairs.add([players[i], players[j]].sort().join("|"));
    }
  }
  return pairs;
}

function partnershipKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

describe("generateRoundRobinDoublesSchedule — 9-player reference case (PDF)", () => {
  const schedule = generateRoundRobinDoublesSchedule(NINE_PLAYERS);

  it("produces exactly 18 matches across 9 rounds of 2 matches each", () => {
    expect(schedule.matches).toHaveLength(18);
    const roundsUsed = new Set(schedule.matches.map((m) => m.round));
    expect(roundsUsed.size).toBe(9);
    for (let r = 1; r <= 9; r++) {
      expect(schedule.matches.filter((m) => m.round === r)).toHaveLength(2);
    }
  });

  it("has every one of the 36 unique partnerships appear exactly once", () => {
    const expected = allPartnerships(NINE_PLAYERS);
    const seen: string[] = [];
    for (const match of schedule.matches) {
      seen.push(partnershipKey(match.teamA[0], match.teamA[1]));
      seen.push(partnershipKey(match.teamB[0], match.teamB[1]));
    }
    expect(seen).toHaveLength(36);
    expect(new Set(seen).size).toBe(36);
    expect(new Set(seen)).toEqual(expected);
  });

  it("gives each player exactly one bye and 8 games", () => {
    const byeCounts: Record<string, number> = {};
    for (const player of Object.values(schedule.byeByRound)) {
      if (player) byeCounts[player] = (byeCounts[player] ?? 0) + 1;
    }
    expect(Object.keys(byeCounts)).toHaveLength(9);
    for (const player of NINE_PLAYERS) {
      expect(byeCounts[player]).toBe(1);
      expect(schedule.gamesPerPlayer[player]).toBe(8);
    }
  });

  it("never has the resting player also appear in that round's matches", () => {
    for (let r = 1; r <= 9; r++) {
      const restingPlayer = schedule.byeByRound[r];
      const playersInRound = schedule.matches
        .filter((m) => m.round === r)
        .flatMap((m) => [...m.teamA, ...m.teamB]);
      expect(playersInRound).not.toContain(restingPlayer);
      expect(playersInRound).toHaveLength(8);
      expect(new Set(playersInRound).size).toBe(8);
    }
  });

  it("never fields the same player twice within a single match", () => {
    for (const match of schedule.matches) {
      const all = [...match.teamA, ...match.teamB];
      expect(new Set(all).size).toBe(4);
    }
  });
});

describe("generateRoundRobinDoublesSchedule — general correctness across N", () => {
  // C(N,2) = N(N-1)/2 must be even for every partnership to appear exactly
  // once using only 4-player matches — true iff N mod 4 is 0 or 1. This is a
  // real mathematical constraint of doubles round-robin design, not a gap.
  const cleanSizes = [4, 5, 8, 9, 12, 13];
  const limitedSizes = [6, 7, 10, 11, 14];

  it.each(cleanSizes)("covers every unique partnership exactly once for N=%i", (n) => {
    const players = Array.from({ length: n }, (_, i) => `P${i + 1}`);
    const schedule = generateRoundRobinDoublesSchedule(players);
    const expected = allPartnerships(players);

    const seen: string[] = [];
    for (const match of schedule.matches) {
      seen.push(partnershipKey(match.teamA[0], match.teamA[1]));
      seen.push(partnershipKey(match.teamB[0], match.teamB[1]));
    }

    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(seen)).toEqual(expected);
  });

  it.each(cleanSizes)("never repeats a player within a match for N=%i", (n) => {
    const players = Array.from({ length: n }, (_, i) => `P${i + 1}`);
    const schedule = generateRoundRobinDoublesSchedule(players);
    for (const match of schedule.matches) {
      const all = [...match.teamA, ...match.teamB];
      expect(new Set(all).size).toBe(4);
    }
  });

  it.each(cleanSizes)("never fields the resting player in their own round for N=%i", (n) => {
    const players = Array.from({ length: n }, (_, i) => `P${i + 1}`);
    const schedule = generateRoundRobinDoublesSchedule(players);
    const roundNumbers = new Set(schedule.matches.map((m) => m.round));
    for (const round of roundNumbers) {
      const restingPlayer = schedule.byeByRound[round];
      if (!restingPlayer) continue;
      const playersInRound = schedule.matches
        .filter((m) => m.round === round)
        .flatMap((m) => [...m.teamA, ...m.teamB]);
      expect(playersInRound).not.toContain(restingPlayer);
    }
  });

  it.each(limitedSizes)(
    "omits one controlled partnership for N=%i when C(N,2) is odd",
    (n) => {
      const players = Array.from({ length: n }, (_, i) => `P${i + 1}`);
      const schedule = generateRoundRobinDoublesSchedule(players);
      expect(schedule.omittedPartnerships).toHaveLength(1);
      expect(Math.max(...Object.values(schedule.gamesPerPlayer)) - Math.min(...Object.values(schedule.gamesPerPlayer))).toBeLessThanOrEqual(1);
      for (const match of schedule.matches) {
        expect(new Set([...match.teamA, ...match.teamB]).size).toBe(4);
      }
    }
  );

  it("respects blocked partnerships", () => {
    const schedule = generateRoundRobinDoublesSchedule(["A", "B", "C", "D", "E"], {
      blockedPartnerships: [["A", "B"]],
    });
    const used = schedule.matches.flatMap((match) => [match.teamA, match.teamB])
      .map(([a, b]) => partnershipKey(a, b));
    expect(used).not.toContain(partnershipKey("A", "B"));
    expect(schedule.omittedPartnerships.map(([a, b]) => partnershipKey(a, b))).toContain(partnershipKey("A", "B"));
  });

  it("inserts the configured minimum rest between a player's rounds", () => {
    const players = Array.from({ length: 5 }, (_, index) => `P${index + 1}`);
    const schedule = generateRoundRobinDoublesSchedule(players, { minimumRestRounds: 1 });
    for (const player of players) {
      const rounds = schedule.matches
        .filter((match) => [...match.teamA, ...match.teamB].includes(player))
        .map((match) => match.round)
        .sort((a, b) => a - b);
      for (let index = 1; index < rounds.length; index++) {
        expect(rounds[index] - rounds[index - 1]).toBeGreaterThan(1);
      }
    }
  });

  it("rejects fewer than 4 players", () => {
    expect(() => generateRoundRobinDoublesSchedule(["A", "B", "C"])).toThrow();
  });
});
