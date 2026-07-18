import { describe, expect, it } from "vitest";
import { pendenciasDoRascunho, type RascunhoDeTorneio } from "./pendencias";

const completo: RascunhoDeTorneio = {
  nome: "Torneio Multigames",
  pin: "1234",
  confirmacaoDoPin: "1234",
  nomesDasFases: ["Fase de grupos", "Mata-mata"],
};

describe("pendenciasDoRascunho", () => {
  it("não reclama de nada quando está tudo preenchido", () => {
    expect(pendenciasDoRascunho(completo)).toEqual([]);
  });

  it("cobra o nome do torneio", () => {
    expect(pendenciasDoRascunho({ ...completo, nome: "   " })).toEqual([
      "Dê um nome ao torneio.",
    ]);
  });

  it("cobra o PIN quando está vazio", () => {
    expect(pendenciasDoRascunho({ ...completo, pin: "", confirmacaoDoPin: "" })).toEqual([
      "Defina o PIN do organizador (de 4 a 12 números).",
    ]);
  });

  it("cobra o PIN quando é curto demais", () => {
    expect(pendenciasDoRascunho({ ...completo, pin: "12", confirmacaoDoPin: "12" })).toEqual([
      "Defina o PIN do organizador (de 4 a 12 números).",
    ]);
  });

  it("só cobra a confirmação depois do PIN estar válido", () => {
    // Cobrar "a confirmação está diferente" enquanto o PIN ainda está pela
    // metade seria acusar um erro que a pessoa está no meio de resolver.
    const pendencias = pendenciasDoRascunho({ ...completo, pin: "12", confirmacaoDoPin: "" });
    expect(pendencias).toEqual(["Defina o PIN do organizador (de 4 a 12 números)."]);
  });

  it("avisa quando a confirmação não bate", () => {
    expect(pendenciasDoRascunho({ ...completo, confirmacaoDoPin: "9999" })).toEqual([
      "A confirmação do PIN está diferente do PIN.",
    ]);
  });

  it("aponta qual fase está sem nome, pelo número", () => {
    expect(
      pendenciasDoRascunho({ ...completo, nomesDasFases: ["Fase de grupos", "  "] })
    ).toEqual(["Dê um nome à fase 2."]);
  });

  it("junta várias fases sem nome numa frase só", () => {
    expect(
      pendenciasDoRascunho({ ...completo, nomesDasFases: ["", "Mata-mata", ""] })
    ).toEqual(["Dê um nome às fases 1, 3."]);
  });

  it("lista tudo que falta de uma vez, sem obrigar a descobrir um por um", () => {
    expect(
      pendenciasDoRascunho({ nome: "", pin: "", confirmacaoDoPin: "", nomesDasFases: [""] })
    ).toEqual([
      "Dê um nome ao torneio.",
      "Defina o PIN do organizador (de 4 a 12 números).",
      "Dê um nome à fase 1.",
    ]);
  });

  it("aceita o PIN no tamanho máximo", () => {
    expect(
      pendenciasDoRascunho({ ...completo, pin: "123456789012", confirmacaoDoPin: "123456789012" })
    ).toEqual([]);
  });

  it("recusa PIN com letra", () => {
    expect(
      pendenciasDoRascunho({ ...completo, pin: "12a4", confirmacaoDoPin: "12a4" })
    ).toEqual(["Defina o PIN do organizador (de 4 a 12 números)."]);
  });
});
