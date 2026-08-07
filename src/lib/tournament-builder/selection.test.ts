import { describe, expect, it } from "vitest";
import { normalizeBuilderSelection } from "./selection";

const ids = [
  "00000000-0000-4000-8000-000000000001",
  "00000000-0000-4000-8000-000000000002",
];

describe("normalizeBuilderSelection", () => {
  it("aceita UUIDs e remove duplicados mantendo a ordem", () => {
    expect(
      normalizeBuilderSelection([ids[0], ids[0], ids[1]], {
        singular: "jogador",
        plural: "jogadores",
        minimum: 2,
      })
    ).toEqual({ ok: true, ids });
  });

  it("exige a quantidade mínima", () => {
    expect(
      normalizeBuilderSelection([], {
        singular: "jogo",
        plural: "jogos",
        minimum: 1,
      })
    ).toEqual({ ok: false, message: "Selecione pelo menos 1 jogo." });
  });

  it("recusa identificador que não é UUID", () => {
    expect(
      normalizeBuilderSelection(["jogo-1"], {
        singular: "jogo",
        plural: "jogos",
        minimum: 1,
      })
    ).toEqual({ ok: false, message: "A seleção de jogos contém um item inválido." });
  });
});
