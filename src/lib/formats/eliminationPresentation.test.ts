import { describe, expect, it } from "vitest";
import { compactEliminationRounds, knockoutRoundLabel } from "./eliminationPresentation";

interface MatchStub {
  round: number;
  position: number;
  isBye: boolean;
}

function compact(matches: MatchStub[]) {
  return compactEliminationRounds(matches, (match) => match.isBye);
}

describe("apresentação adaptável da chave eliminatória", () => {
  it("mostra cinco participantes como preliminar, semifinais e final sem partidas de folga", () => {
    const rounds = compact([
      { round: 1, position: 1, isBye: true },
      { round: 1, position: 2, isBye: false },
      { round: 1, position: 3, isBye: true },
      { round: 1, position: 4, isBye: true },
      { round: 2, position: 1, isBye: false },
      { round: 2, position: 2, isBye: false },
      { round: 3, position: 1, isBye: false },
    ]);

    expect(rounds.map((round) => round.matches.length)).toEqual([1, 2, 1]);
    expect(rounds[0]).toMatchObject({
      round: 1,
      hiddenAutomaticAdvances: 3,
      isPreliminary: true,
    });
    expect(rounds[0].matches[0].position).toBe(2);
    expect(rounds.flatMap((round) => round.matches).some((match) => match.isBye)).toBe(false);
    expect(rounds.map((round, index) => knockoutRoundLabel(index, rounds.length, round.isPreliminary)))
      .toEqual(["Rodada preliminar", "Semifinais", "Final"]);
  });

  it("preserva os nomes tradicionais quando a quantidade é potência de dois", () => {
    const rounds = compact([
      ...Array.from({ length: 4 }, (_, index) => ({ round: 1, position: index + 1, isBye: false })),
      ...Array.from({ length: 2 }, (_, index) => ({ round: 2, position: index + 1, isBye: false })),
      { round: 3, position: 1, isBye: false },
    ]);

    expect(rounds.map((round, index) => knockoutRoundLabel(index, rounds.length, round.isPreliminary)))
      .toEqual(["Quartas de final", "Semifinais", "Final"]);
  });
});
