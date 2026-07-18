import { describe, expect, it } from "vitest";
import { hasRegistryNameConflict, registryMutationMode } from "./editing";

const rows = [
  { id: "jogo-1", name: "O SpeedRunners" },
  { id: "jogo-2", name: "Mortal Kombat 11" },
];

describe("edição dos cadastros globais", () => {
  it("mantém o modo de atualização enquanto existe um id em edição", () => {
    expect(registryMutationMode("jogo-1")).toBe("update");
    expect(registryMutationMode(null)).toBe("insert");
  });

  it("não considera o próprio registro como nome duplicado", () => {
    expect(hasRegistryNameConflict(rows, " o speedrunners ", "jogo-1")).toBe(false);
  });

  it("detecta outro registro com o mesmo nome", () => {
    expect(hasRegistryNameConflict(rows, "MORTAL KOMBAT 11", "jogo-1")).toBe(true);
  });
});
