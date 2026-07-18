import { describe, expect, it } from "vitest";
import { participantsMatchFormat } from "./participantSchema";

describe("participantsMatchFormat", () => {
  it("aceita somente dois jogadores individuais no Sistema suíço", () => {
    expect(participantsMatchFormat("swiss", { p0: "jogador-a", p1: "jogador-b" })).toBe(true);
  });

  it("aceita a folga individual de uma rodada com quantidade ímpar", () => {
    expect(participantsMatchFormat("swiss", { p0: "jogador-a", p1: null })).toBe(true);
  });

  it("rejeita duplas rotativas no Sistema suíço", () => {
    expect(participantsMatchFormat("swiss", {
      teamA: ["a", "b"],
      teamB: ["c", "d"],
    })).toBe(false);
  });

  it("rejeita arrays de equipes mesmo quando há p0 e p1", () => {
    expect(participantsMatchFormat("swiss", {
      p0: "a",
      p1: "b",
      team0: ["a", "extra"],
      team1: ["b", "extra"],
    })).toBe(false);
  });

  it("não altera o esquema dos demais formatos", () => {
    expect(participantsMatchFormat("round_robin_doubles", {
      teamA: ["a", "b"],
      teamB: ["c", "d"],
    })).toBe(true);
  });
});
