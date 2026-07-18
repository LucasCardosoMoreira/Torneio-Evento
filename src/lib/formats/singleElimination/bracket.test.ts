import { describe, expect, it } from "vitest";
import { generateSingleEliminationBracket, recordResult } from "./bracket";

function players(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `P${i + 1}`);
}

describe("generateSingleEliminationBracket — N=4 (no byes)", () => {
  const bracket = generateSingleEliminationBracket(players(4));

  it("has 2 rounds and 3 matches total, no byes", () => {
    expect(bracket.bracketSize).toBe(4);
    expect(bracket.rounds).toBe(2);
    expect(bracket.matches).toHaveLength(3);
    expect(bracket.matches.every((m) => !m.isBye)).toBe(true);
  });

  it("seeds 1 and 2 (the top two) only meet in the final, not round 1", () => {
    const round1 = bracket.matches.filter((m) => m.round === 1);
    const facesEachOtherR1 = round1.some(
      (m) => m.participants.includes("P1") && m.participants.includes("P2")
    );
    expect(facesEachOtherR1).toBe(false);
  });

  it("propagates winners through recordResult to the final", () => {
    const r1m1 = bracket.matches.find((m) => m.round === 1 && m.slot === 1)!;
    const r1m2 = bracket.matches.find((m) => m.round === 1 && m.slot === 2)!;
    recordResult(bracket, r1m1.id, r1m1.participants[0]!);
    recordResult(bracket, r1m2.id, r1m2.participants[0]!);
    const final = bracket.matches.find((m) => m.round === 2)!;
    expect(final.participants).toEqual([r1m1.participants[0], r1m2.participants[0]]);
  });
});

describe("generateSingleEliminationBracket — N=8 (no byes)", () => {
  const bracket = generateSingleEliminationBracket(players(8));

  it("has 3 rounds and 7 matches total, no byes", () => {
    expect(bracket.bracketSize).toBe(8);
    expect(bracket.rounds).toBe(3);
    expect(bracket.matches).toHaveLength(7);
    expect(bracket.matches.every((m) => !m.isBye)).toBe(true);
  });

  it("every player appears in exactly one round-1 match", () => {
    const round1 = bracket.matches.filter((m) => m.round === 1);
    const allPlayers = round1.flatMap((m) => m.participants);
    expect(new Set(allPlayers).size).toBe(8);
  });

  it("a full run of recordResult reaches a single champion", () => {
    let currentRound = 1;
    while (currentRound <= bracket.rounds) {
      const matches = bracket.matches.filter(
        (m) => m.round === currentRound && !m.winner
      );
      for (const m of matches) {
        recordResult(bracket, m.id, m.participants[0]!);
      }
      currentRound++;
    }
    const final = bracket.matches.find((m) => m.round === bracket.rounds)!;
    expect(final.winner).not.toBeNull();
  });
});

describe("disputa de terceiro lugar", () => {
  it("recebe automaticamente os perdedores das semifinais", () => {
    const bracket = generateSingleEliminationBracket(players(4), { thirdPlaceMatch: true });
    const semifinals = bracket.matches.filter((match) => match.round === 1);
    for (const semifinal of semifinals) {
      recordResult(bracket, semifinal.id, semifinal.participants[0]!);
    }
    const third = bracket.matches.find((match) => match.id === "TERCEIRO-LUGAR")!;
    expect(third.participants).toEqual([
      semifinals[0].participants[1],
      semifinals[1].participants[1],
    ]);
    recordResult(bracket, third.id, third.participants[0]!);
    expect(third.winner).toBe(third.participants[0]);
  });
});

describe("generateSingleEliminationBracket — N=5 (non-power-of-2, byes required)", () => {
  const bracket = generateSingleEliminationBracket(players(5));

  it("pads to bracket size 8 with 3 byes", () => {
    expect(bracket.bracketSize).toBe(8);
    const round1 = bracket.matches.filter((m) => m.round === 1);
    const byeMatches = round1.filter((m) => m.isBye);
    expect(byeMatches).toHaveLength(3);
  });

  it("auto-resolves bye matches with the present player as winner", () => {
    const round1 = bracket.matches.filter((m) => m.round === 1);
    for (const m of round1.filter((mm) => mm.isBye)) {
      expect(m.winner).not.toBeNull();
      expect(m.participants).toContain(m.winner);
    }
  });

  it("no two byes face each other in round 1", () => {
    const round1 = bracket.matches.filter((m) => m.round === 1);
    for (const m of round1) {
      const bothNull = m.participants[0] === null && m.participants[1] === null;
      expect(bothNull).toBe(false);
    }
  });

  it("top seed (P1) never has to play round 1 against a real opponent while byes exist unused inconsistently — every real player appears exactly once across round 1", () => {
    const round1 = bracket.matches.filter((m) => m.round === 1);
    const realPlayers = round1
      .flatMap((m) => m.participants)
      .filter((p): p is string => p !== null);
    expect(new Set(realPlayers).size).toBe(5);
    expect(realPlayers).toHaveLength(5);
  });

  it("does not require recordResult for a bye match to advance the winner into round 2", () => {
    const byeMatch = bracket.matches.find((m) => m.round === 1 && m.isBye)!;
    const nextMatch = bracket.matches.find((m) => m.id === byeMatch.nextMatchId)!;
    expect(nextMatch.participants).toContain(byeMatch.winner);
  });

  it("does not falsely mark a later-round match as a bye just because one feeder is still pending", () => {
    const round1 = bracket.matches.filter((m) => m.round === 1 && !m.isBye);
    const [firstRealMatch] = round1;
    recordResult(bracket, firstRealMatch.id, firstRealMatch.participants[0]!);
    const nextMatch = bracket.matches.find((m) => m.id === firstRealMatch.nextMatchId)!;
    expect(nextMatch.isBye).toBe(false);
    expect(nextMatch.winner).toBeNull();
  });

  it("rejects fewer than 2 players", () => {
    expect(() => generateSingleEliminationBracket(["A"])).toThrow();
  });
});
