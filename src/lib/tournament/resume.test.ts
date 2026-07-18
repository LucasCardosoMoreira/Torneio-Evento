import { describe, expect, it } from "vitest";
import { getTournamentResumeStep } from "./resume";

describe("retomada da configuração do torneio", () => {
  it("retoma pela definição de fases quando nenhuma existe", () => {
    expect(getTournamentResumeStep("t1", { stageCount: 0, gameCount: 0, playerCount: 0 })).toMatchObject({
      href: "/torneios/t1/fases",
      nextStep: "Definir fases e rotas",
    });
  });

  it("retoma pela escolha de jogos depois de salvar as fases", () => {
    expect(getTournamentResumeStep("t1", { stageCount: 2, gameCount: 0, playerCount: 0 })).toMatchObject({
      href: "/torneios/t1/jogos",
      nextStep: "Escolher os jogos",
    });
  });

  it("retoma pela inscrição e geração quando fases e jogos já existem", () => {
    expect(getTournamentResumeStep("t1", { stageCount: 2, gameCount: 3, playerCount: 1 })).toMatchObject({
      href: "/torneios/t1/jogadores",
      nextStep: "Completar participantes e iniciar",
    });
  });
});
