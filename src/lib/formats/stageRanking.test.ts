import { describe, expect, it } from "vitest";
import { computeFinalRanking, computeStagePodium, isStageComplete, matchRowsToGroupResults } from "./stageRanking";
import type { MatchRow } from "../supabase/types";

function rrMatch(teamA: [string, string], teamB: [string, string], winner: "teamA" | "teamB" | null): MatchRow {
  return {
    id: crypto.randomUUID(),
    tournament_id: "t",
    stage_id: "s",
    external_id: crypto.randomUUID(),
    round: 1,
    position: 1,
    participants: { teamA, teamB },
    game_id: null,
    winner,
    score: null,
    score_data: null,
    state: winner ? "done" : "pending",
    format_data: {},
    created_at: "",
  };
}

function elimMatch(round: number, p0: string | null, p1: string | null, winner: string | null, isBye = false): MatchRow {
  return {
    id: crypto.randomUUID(),
    tournament_id: "t",
    stage_id: "s",
    external_id: `R${round}`,
    round,
    position: 1,
    participants: { p0, p1 },
    game_id: null,
    winner,
    score: null,
    score_data: null,
    state: winner ? "done" : "pending",
    format_data: { isBye },
    created_at: "",
  };
}

describe("computeFinalRanking — round robin doubles", () => {
  it("orders players by accumulated points", () => {
    const matches = [
      rrMatch(["A", "B"], ["C", "D"], "teamA"), // A,B +3
      rrMatch(["A", "C"], ["B", "D"], "teamA"), // A,C +3
    ];
    const ranking = computeFinalRanking("round_robin_doubles", matches, { pointsPerWin: 3, vetoesPerPlayer: 2 });
    // A won twice (6 pts) -> first. Everyone appears.
    expect(ranking[0]).toBe("A");
    expect(ranking).toHaveLength(4);
    expect(new Set(ranking)).toEqual(new Set(["A", "B", "C", "D"]));
  });
});

describe("computeFinalRanking — elimination", () => {
  it("puts the champion (deepest win) first", () => {
    const matches = [
      elimMatch(1, "A", "B", "A"),
      elimMatch(1, "C", "D", "C"),
      elimMatch(2, "A", "C", "A"), // final, A champion
    ];
    const ranking = computeFinalRanking("single_elimination", matches, {});
    expect(ranking[0]).toBe("A");
    expect(new Set(ranking)).toEqual(new Set(["A", "B", "C", "D"]));
  });

  it("respects match, shared and disabled third-place rules", () => {
    const semifinalA = elimMatch(1, "A", "B", "A");
    const semifinalB = elimMatch(1, "C", "D", "C");
    semifinalB.position = 2;
    const final = elimMatch(2, "A", "C", "A");
    const thirdMatch = elimMatch(2, "B", "D", "D");
    thirdMatch.external_id = "TERCEIRO-LUGAR";
    thirdMatch.position = 2;
    const matches = [semifinalA, semifinalB, final, thirdMatch];

    expect(computeStagePodium("single_elimination", matches, { thirdPlace: "match" }).third).toBe("D");
    expect(computeStagePodium("single_elimination", matches, {}).third).toBe("D");
    expect(computeStagePodium("single_elimination", matches, { thirdPlace: "shared" }).sharedThird).toEqual(["B", "D"]);
    expect(computeStagePodium("single_elimination", matches, { thirdPlace: "none" }).third).toBeNull();
    expect(computeFinalRanking("single_elimination", matches, {})).toEqual(["A", "C", "D", "B"]);
  });

  it("não inventa disputa de terceiro lugar em uma chave antiga", () => {
    const matches = [
      elimMatch(1, "A", "B", "A"),
      { ...elimMatch(1, "C", "D", "C"), position: 2 },
      elimMatch(2, "A", "C", "A"),
    ];

    expect(computeStagePodium("single_elimination", matches, {}).third).toBeNull();
  });
});

describe("computeFinalRanking — double elimination", () => {
  function de(
    section: "winners" | "losers" | "grandFinal",
    round: number,
    position: number,
    p0: string | null,
    p1: string | null,
    winner: string | null
  ): MatchRow {
    return {
      id: crypto.randomUUID(),
      tournament_id: "t",
      stage_id: "s",
      external_id: `${section}-${round}-${position}`,
      round,
      position,
      participants: { p0, p1 },
      game_id: null,
      winner,
      score: null,
      score_data: null,
      state: winner ? "done" : "pending",
      format_data: { bracketSection: section },
      created_at: "",
    };
  }

  it("campeão é quem venceu a grande final decisiva, não a repescagem mais profunda", () => {
    // Lucas ganha toda a repescagem (rodada 3, a mais alta) e o GF-M1 (reset),
    // mas PERDE o GF-M2. A heurística antiga de "vitória mais profunda" o punha
    // em 1º porque venceu na rodada 3 da repescagem.
    const matches = [
      de("losers", 1, 1, "Lucas", "P1", "Lucas"),
      de("losers", 2, 1, "Lucas", "P2", "Lucas"),
      de("losers", 3, 1, "Lucas", "Moises", "Lucas"),
      de("grandFinal", 1, 1, "JL", "Lucas", "Lucas"), // reset
      de("grandFinal", 2, 1, "JL", "Lucas", "JL"), // decisiva: JL campeão
    ];
    const ranking = computeFinalRanking("double_elimination", matches, {});
    expect(ranking).toEqual(["JL", "Lucas", "Moises", "P2", "P1"]);

    const podium = computeStagePodium("double_elimination", matches, {});
    expect(podium.champion).toBe("JL");
    expect(podium.runnerUp).toBe("Lucas");
    expect(podium.third).toBe("Moises");
  });

  it("sem reset, o campeão é o vencedor de GF-M1", () => {
    const matches = [
      de("losers", 1, 1, "Lucas", "P1", "Lucas"),
      de("grandFinal", 1, 1, "JL", "Lucas", "JL"),
    ];
    expect(computeFinalRanking("double_elimination", matches, {})[0]).toBe("JL");
    expect(computeStagePodium("double_elimination", matches, {}).champion).toBe("JL");
  });
});

describe("isStageComplete", () => {
  it("is false while a playable match is undecided", () => {
    expect(isStageComplete([elimMatch(1, "A", "B", null)])).toBe(false);
  });
  it("ignores byes and is true once all playable matches are decided", () => {
    expect(isStageComplete([elimMatch(1, "A", null, "A", true), elimMatch(1, "B", "C", "B")])).toBe(true);
  });
  it("is false for an empty stage (not generated yet)", () => {
    expect(isStageComplete([])).toBe(false);
  });

  it("aceita empate confirmado como resultado concluído", () => {
    const draw = elimMatch(1, "A", "B", null);
    draw.state = "done";
    draw.score_data = { home: 2, away: 2, display: "2 x 2" };
    expect(isStageComplete([draw])).toBe(true);
  });
});

describe("resultados de grupos", () => {
  it("não transforma uma partida pendente em empate", () => {
    const pending = elimMatch(1, "A", "B", null);
    const draw = elimMatch(1, "C", "D", null);
    draw.state = "done";
    expect(matchRowsToGroupResults([pending, draw])).toHaveLength(1);
    expect(matchRowsToGroupResults([pending, draw])[0]).toMatchObject({ p0: "C", p1: "D" });
  });
});
