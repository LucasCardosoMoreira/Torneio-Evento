import { describe, expect, it } from "vitest";
import {
  LEGEND_STYLE_GAME_SELECTION,
  chooseRandomGame,
  gameChoiceRuleForRound,
  minimumBestOfForGameSelection,
  normalizeGameSelectionConfig,
  resolveGameSelectionMode,
  shouldAutoAssignMatchGame,
} from "./selection";

describe("regras de escolha de jogos", () => {
  it("mantém o sorteio automático como padrão para torneios antigos", () => {
    const config = normalizeGameSelectionConfig(undefined);
    expect(config.mode).toBe("random");
    expect(shouldAutoAssignMatchGame(config.mode)).toBe(true);
  });

  it("permite uma regra diferente somente na final", () => {
    expect(resolveGameSelectionMode(LEGEND_STYLE_GAME_SELECTION, "semifinal")).toBe("participants");
    expect(resolveGameSelectionMode(LEGEND_STYLE_GAME_SELECTION, "final")).toBe("specialty_random");
  });

  it("no modelo de especialidades deixa os dois primeiros rounds para os jogadores e sorteia do terceiro em diante", () => {
    expect(gameChoiceRuleForRound(1, LEGEND_STYLE_GAME_SELECTION, "specialty_random").method).toBe("home");
    expect(gameChoiceRuleForRound(2, LEGEND_STYLE_GAME_SELECTION, "specialty_random").method).toBe("away");
    expect(gameChoiceRuleForRound(3, LEGEND_STYLE_GAME_SELECTION, "specialty_random").method).toBe("random");
    expect(LEGEND_STYLE_GAME_SELECTION.vetoesPerParticipant).toBe(1);
  });

  it("sorteia sem repetir e respeita jogos vetados", () => {
    expect(chooseRandomGame(["a", "b", "c"], {
      excludedGameIds: ["a"],
      usedGameIds: ["b"],
    }, () => 0)).toBe("c");
  });

  it("garante espaço para escolhas e desempate na série", () => {
    expect(minimumBestOfForGameSelection("random")).toBe(1);
    expect(minimumBestOfForGameSelection("participants")).toBe(3);
    expect(minimumBestOfForGameSelection("specialty_random", 2)).toBe(5);
    expect(minimumBestOfForGameSelection("specialty_random", 4)).toBe(5);
  });
});
