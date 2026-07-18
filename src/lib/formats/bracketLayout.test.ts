import { describe, expect, it } from "vitest";
import { BRACKET_MATCH_SLOT_HEIGHT, bracketBoardHeight } from "./bracketLayout";

describe("altura visual da chave", () => {
  it("mantém espaço confortável para uma única partida", () => {
    expect(bracketBoardHeight(1)).toBe(320);
  });

  it.each([2, 4, 8, 16])("reserva um espaço completo para cada uma das %i partidas", (matches) => {
    expect(bracketBoardHeight(matches)).toBe(matches * BRACKET_MATCH_SLOT_HEIGHT);
  });
});
