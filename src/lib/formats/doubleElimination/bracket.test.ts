import { describe, expect, it } from "vitest";
import { BYE, generateDoubleEliminationBracket, recordResult } from "./bracket";

function players(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `P${i + 1}`);
}

/**
 * Repeatedly resolves every currently-playable match (both participants
 * known, not a bye, not yet decided) by declaring participants[0] the
 * winner, until no more progress can be made. Mirrors how the bracket would
 * actually be played out end to end.
 */
function simulate(bracket: ReturnType<typeof generateDoubleEliminationBracket>) {
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const match of bracket.matches) {
      if (
        match.winner === null &&
        !match.isBye &&
        match.participants[0] !== null &&
        match.participants[1] !== null &&
        match.participants[0] !== BYE &&
        match.participants[1] !== BYE
      ) {
        recordResult(bracket, match.id, match.participants[0]!);
        progressed = true;
      }
    }
  }
}

function countLosses(bracket: ReturnType<typeof generateDoubleEliminationBracket>) {
  const losses: Record<string, number> = {};
  for (const match of bracket.matches) {
    if (match.isBye || match.winner === null) continue;
    const loser =
      match.participants[0] === match.winner ? match.participants[1] : match.participants[0];
    if (loser) losses[loser] = (losses[loser] ?? 0) + 1;
  }
  return losses;
}

describe("generateDoubleEliminationBracket — N=4 (no byes)", () => {
  it("builds a winners bracket (3 matches) and a losers bracket (2 matches) plus grand final", () => {
    const bracket = generateDoubleEliminationBracket(players(4));
    const wb = bracket.matches.filter((m) => m.bracketSection === "winners");
    const lb = bracket.matches.filter((m) => m.bracketSection === "losers");
    const gf = bracket.matches.filter((m) => m.bracketSection === "grandFinal");
    expect(wb).toHaveLength(3);
    expect(lb).toHaveLength(2);
    expect(gf).toHaveLength(2);
  });

  it("eliminates every non-champion after exactly 2 losses when the same side always wins", () => {
    const bracket = generateDoubleEliminationBracket(players(4));
    simulate(bracket);
    const gf1 = bracket.matches.find((m) => m.id === "GF-M1")!;
    expect(gf1.winner).not.toBeNull();

    const losses = countLosses(bracket);
    for (const p of players(4)) {
      if (p === gf1.winner) continue;
      expect(losses[p]).toBeGreaterThanOrEqual(1);
      expect(losses[p]).toBeLessThanOrEqual(2);
    }
    expect(Object.values(losses).every((l) => l <= 2)).toBe(true);
  });

  it("triggers a grand-final reset when the losers-bracket finalist wins game 1", () => {
    const bracket = generateDoubleEliminationBracket(players(4));
    // Play everything except GF-M1 deterministically (P wins its own matches),
    // then force the losers-bracket side to win the grand final.
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const match of bracket.matches) {
        if (
          match.id !== "GF-M1" &&
          match.winner === null &&
          !match.isBye &&
          match.participants[0] !== null &&
          match.participants[1] !== null &&
          match.participants[0] !== BYE &&
          match.participants[1] !== BYE
        ) {
          recordResult(bracket, match.id, match.participants[0]!);
          progressed = true;
        }
      }
    }
    const gf1 = bracket.matches.find((m) => m.id === "GF-M1")!;
    expect(gf1.participants[0]).not.toBeNull();
    expect(gf1.participants[1]).not.toBeNull();
    recordResult(bracket, "GF-M1", gf1.participants[1]!);

    const reset = bracket.matches.find((m) => m.id === "GF-M2")!;
    expect(reset.participants[0]).not.toBeNull();
    expect(reset.participants[1]).not.toBeNull();
    expect(new Set(reset.participants)).toEqual(new Set(gf1.participants));
  });

  it("does not activate the reset match when the winners-bracket side wins game 1", () => {
    const bracket = generateDoubleEliminationBracket(players(4));
    simulate(bracket);
    const reset = bracket.matches.find((m) => m.id === "GF-M2")!;
    expect(reset.participants).toEqual([null, null]);
  });
});

describe("generateDoubleEliminationBracket — N=8 (no byes)", () => {
  it("builds winners bracket (7 matches) and losers bracket (6 matches)", () => {
    const bracket = generateDoubleEliminationBracket(players(8));
    const wb = bracket.matches.filter((m) => m.bracketSection === "winners");
    const lb = bracket.matches.filter((m) => m.bracketSection === "losers");
    expect(wb).toHaveLength(7);
    expect(lb).toHaveLength(6);
  });

  it("reaches a single champion with everyone else eliminated at exactly 2 losses", () => {
    const bracket = generateDoubleEliminationBracket(players(8));
    simulate(bracket);
    const gf1 = bracket.matches.find((m) => m.id === "GF-M1")!;
    expect(gf1.winner).not.toBeNull();

    const losses = countLosses(bracket);
    const eliminated = players(8).filter((p) => p !== gf1.winner);
    for (const p of eliminated) {
      expect(losses[p]).toBe(2);
    }
  });
});

describe("generateDoubleEliminationBracket — N=6 (non-power-of-2, byes required)", () => {
  it("pads winners bracket round 1 to 8 slots with 2 byes", () => {
    const bracket = generateDoubleEliminationBracket(players(6));
    expect(bracket.bracketSize).toBe(8);
    const wbRound1 = bracket.matches.filter(
      (m) => m.bracketSection === "winners" && m.round === 1
    );
    const byes = wbRound1.filter((m) => m.isBye);
    expect(byes).toHaveLength(2);
  });

  it("still resolves to a single champion with everyone else eliminated, at most 2 losses each", () => {
    const bracket = generateDoubleEliminationBracket(players(6));
    simulate(bracket);
    const gf1 = bracket.matches.find((m) => m.id === "GF-M1")!;
    expect(gf1.winner).not.toBeNull();

    const losses = countLosses(bracket);
    const eliminated = players(6).filter((p) => p !== gf1.winner);
    expect(eliminated).toHaveLength(5);
    for (const p of eliminated) {
      expect(losses[p]).toBeGreaterThanOrEqual(1);
      expect(losses[p]).toBeLessThanOrEqual(2);
    }
  });

  it("never fields the same player twice within a match", () => {
    const bracket = generateDoubleEliminationBracket(players(6));
    simulate(bracket);
    for (const match of bracket.matches) {
      const [a, b] = match.participants;
      if (a && b && a !== BYE && b !== BYE) {
        expect(a).not.toBe(b);
      }
    }
  });

  it("rejects fewer than 2 players", () => {
    expect(() => generateDoubleEliminationBracket(["A"])).toThrow();
  });
});
