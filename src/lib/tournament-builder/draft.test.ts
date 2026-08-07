import { describe, expect, it } from "vitest";
import { defaultCreationRoutes } from "@/lib/routing/creation";
import {
  cloneTournamentPhase,
  newTournamentPhase,
  phaseConfigFor,
} from "./draft";

describe("rascunho do construtor de torneio", () => {
  it("começa com padrões seguros e sem compartilhar arrays ao duplicar", () => {
    const original = newTournamentPhase(0);
    const copy = cloneTournamentPhase(original);

    copy.tiebreakers.push("manual");
    copy.gameSelection.mode = "organizer";

    expect(original.tiebreakers).not.toContain("manual");
    expect(original.gameSelection.mode).toBe("random");
    expect(copy.name).toContain("cópia");
  });

  it("deduz as vagas de grupos das faixas, sem pedir a mesma resposta duas vezes", () => {
    const group = {
      ...newTournamentPhase(0),
      formatType: "group_stage" as const,
      groupCount: 2,
    };
    const final = {
      ...newTournamentPhase(1),
      formatType: "single_elimination" as const,
      advanceCount: 4,
    };
    const routes = defaultCreationRoutes([group.advanceCount, final.advanceCount]);
    const config = phaseConfigFor(group, 0, routes) as {
      qualifyPerGroup: number;
      bestRemaining: number;
    };

    expect(config.qualifyPerGroup).toBe(2);
    expect(config.bestRemaining).toBe(0);
  });
});
