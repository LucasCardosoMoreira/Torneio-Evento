import { describe, expect, it } from "vitest";
import { defaultCreationRoutes } from "@/lib/routing/creation";
import {
  cloneTournamentPhase,
  newTournamentPhase,
  normalizeTournamentPhaseDraft,
  phaseConfigFor,
  phaseDraftMatchLimitProblems,
} from "./draft";

describe("rascunho do construtor de torneio", () => {
  it("começa com padrões seguros e sem compartilhar arrays ao duplicar", () => {
    const original = newTournamentPhase(0);
    const copy = cloneTournamentPhase(original);

    copy.tiebreakers.push("manual");
    copy.gameSelection.mode = "organizer";

    expect(original.tiebreakers).not.toContain("manual");
    expect(original.gameSelection.mode).toBe("random");
    expect(original.thirdPlace).toBe("match");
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

  it("persiste três encontros por adversário em uma fase de grupos", () => {
    const phase = {
      ...newTournamentPhase(0),
      formatType: "group_stage" as const,
      cycles: 3,
    };
    expect(phaseConfigFor(phase, 0, [])).toMatchObject({ cycles: 3, doubleRound: false });
  });

  it("migra rascunho antigo de ida e volta e ativa o terceiro lugar", () => {
    expect(normalizeTournamentPhaseDraft({
      formatType: "group_stage",
      cycles: 1,
      doubleRound: true,
    }, 0)).toMatchObject({ cycles: 2, doubleRound: true });
    expect(normalizeTournamentPhaseDraft({
      formatType: "single_elimination",
      thirdPlace: "none",
    }, 1).thirdPlace).toBe("match");
  });

  it("avisa antes de ultrapassar o limite de partidas da geração", () => {
    const phase = {
      ...newTournamentPhase(0),
      formatType: "round_robin" as const,
      cycles: 20,
    };

    expect(phaseDraftMatchLimitProblems([phase], [], 45)).toEqual([]);
    expect(phaseDraftMatchLimitProblems([phase], [], 46)[0]).toMatch(/acima do limite/);
  });

  it("retira as vagas diretas da estimativa da fase preliminar", () => {
    const preliminary = {
      ...newTournamentPhase(0),
      formatType: "round_robin" as const,
      cycles: 20,
    };
    const final = {
      ...newTournamentPhase(1),
      formatType: "single_elimination" as const,
      directEntryCount: 1,
    };
    const routes = defaultCreationRoutes([preliminary.advanceCount, final.advanceCount]);

    expect(phaseDraftMatchLimitProblems([preliminary, final], routes, 46)).toEqual([]);
    expect(phaseDraftMatchLimitProblems([preliminary, final], routes, 47)[0]).toMatch(
      /acima do limite/
    );
  });
});
