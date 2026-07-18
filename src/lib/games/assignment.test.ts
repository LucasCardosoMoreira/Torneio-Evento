import { describe, expect, it } from "vitest";
import { createGameAssigner, estiloDeDisputa, jogosIndisponiveisParaFase } from "./assignment";

/** Açúcar: o alocador devolve { gameId, estilo } e aqui quase sempre só o id importa. */
function idDe(resultado: { gameId: string } | null) {
  return resultado?.gameId ?? null;
}

describe("alocação de jogos", () => {
  it("não filtra nem prioriza jogos por capacidade ou modo cadastrado", () => {
    const { alocar } = createGameAssigner(
      [
        { id: "um-contra-um", maxParticipants: 2 },
        { id: "duplas", minParticipants: 4, maxParticipants: 4, supportedModes: ["doubles"] },
      ],
      "doubles",
      () => 0
    );
    const escolha = alocar({ participantIds: ["a", "b", "c", "d"], round: 1, externalId: "M1" });
    expect(escolha?.gameId).toBe("um-contra-um");
    expect(escolha?.estilo).toBe("direto");
  });

  it("usa diretamente um jogo cadastrado como individual numa partida de duplas", () => {
    const { alocar } = createGameAssigner(
      [{ id: "arms", maxParticipants: 2, supportedModes: ["individual"] }],
      "doubles",
      () => 0
    );
    const escolha = alocar({ participantIds: ["a", "b", "c", "d"], round: 1, externalId: "M1" });
    expect(escolha?.gameId).toBe("arms");
    expect(escolha?.estilo).toBe("direto");
  });

  it("aplica jogo fixo por rodada, prioridade e limite de uso", () => {
    const { alocar } = createGameAssigner(
      [
        { id: "normal", modeConfig: { priority: 1 } },
        { id: "rodada-dois", modeConfig: { fixedRounds: [2], usageLimit: 1 } },
      ],
      "individual",
      () => 0
    );
    expect(idDe(alocar({ participantIds: ["a", "b"], round: 2, externalId: "M1" }))).toBe("rodada-dois");
    expect(idDe(alocar({ participantIds: ["c", "d"], round: 2, externalId: "M2" }))).toBe("normal");
  });

  it("evita repetição por participante enquanto existe alternativa", () => {
    const { alocar } = createGameAssigner(
      [
        { id: "g1", modeConfig: { avoidPlayerRepeat: true } },
        { id: "g2", modeConfig: { avoidPlayerRepeat: true } },
      ],
      "individual",
      () => 0
    );
    expect(idDe(alocar({ participantIds: ["a", "b"], round: 1, externalId: "M1" }))).toBe("g1");
    expect(idDe(alocar({ participantIds: ["a", "c"], round: 2, externalId: "M2" }))).toBe("g2");
  });

  it("usa somente jogos liberados para a fase atual", () => {
    const candidates = [
      { id: "fase-a", modeConfig: { stageIds: ["A"] } },
      { id: "fase-b", modeConfig: { stageIds: ["B"] } },
      { id: "todas", modeConfig: { stageIds: [] } },
    ];
    const { alocar } = createGameAssigner(candidates, "individual", () => 0, "B");
    expect(idDe(alocar({ participantIds: ["a", "b"], round: 1, externalId: "M1" }))).toBe("fase-b");
  });

  it("deixa a partida sem jogo em vez de abortar a geração do torneio", () => {
    // Antes isto lançava e derrubava a geração inteira. Um sorteio de jogo que
    // não fecha se resolve na mesa em dez segundos; perder o torneio, não.
    const { alocar, partidasSemJogo } = createGameAssigner(
      [{ id: "somente-a", modeConfig: { stageIds: ["A"] } }],
      "individual",
      () => 0,
      "B"
    );
    expect(alocar({ participantIds: ["a", "b"], round: 1, externalId: "M1" })).toBeNull();
    expect(partidasSemJogo()).toEqual(["M1"]);
  });

  it("reserva jogos exclusivos para semifinal e final", () => {
    const candidates = [
      { id: "normal" },
      { id: "semi", modeConfig: { semifinalOnly: true } },
      { id: "final", modeConfig: { finalOnly: true } },
    ];
    const { alocar } = createGameAssigner(candidates, "individual", () => 0);
    expect(idDe(alocar({ participantIds: ["a", "b"], round: 2, externalId: "S1", roundKind: "semifinal" }))).toBe("semi");
    expect(idDe(alocar({ participantIds: ["c", "d"], round: 3, externalId: "F1", roundKind: "final" }))).toBe("final");
    expect(idDe(alocar({ participantIds: ["e", "f"], round: 1, externalId: "R1", roundKind: "regular" }))).toBe("normal");
  });
});

describe("estiloDeDisputa", () => {
  it("sempre usa o jogo diretamente, independentemente de quantidade e modo", () => {
    const modos = ["individual", "doubles", "teams", "free_for_all"] as const;
    const quantidades = [1, 2, 4, 6, 12];

    for (const modo of modos) {
      for (const quantidade of quantidades) {
        expect(estiloDeDisputa(
          { id: "g", minParticipants: 8, maxParticipants: 2, supportedModes: ["outro-modo"] },
          quantidade,
          modo
        )).toBe("direto");
      }
    }
  });
});

describe("jogosIndisponiveisParaFase", () => {
  it("considera somente as restrições explícitas da fase", () => {
    const problemas = jogosIndisponiveisParaFase(
      [
        { id: "ok", name: "Mario Kart" },
        { id: "grande", name: "Jogo de 8", minParticipants: 8 },
        { id: "outra-fase", name: "Só na final", modeConfig: { stageIds: ["A"] } },
      ],
      4,
      "doubles",
      "B"
    );
    expect(problemas.map((p) => p.id)).toEqual(["outra-fase"]);
    expect(problemas[0].motivo).toContain("reservado para outra fase");
  });

  it("não acusa nada quando o catálogo inteiro serve", () => {
    expect(jogosIndisponiveisParaFase([{ id: "a" }, { id: "b" }], 2, "individual")).toEqual([]);
  });

  it("não acusa incompatibilidade de capacidade ou modo", () => {
    expect(jogosIndisponiveisParaFase(
      [{ id: "arms", name: "ARMS", minParticipants: 2, maxParticipants: 4, supportedModes: ["individual"] }],
      4,
      "doubles"
    )).toEqual([]);
  });
});
