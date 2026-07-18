import { describe, expect, it } from "vitest";
import { buildPhaseWriteFields, phaseRowToFormValues } from "./config";
import type { Rota } from "../routing/types";
import type { StageRow } from "../supabase/types";

/* ==========================================================================
 * "eu tenho que colocar uma faixa para falar quem passa mais tenho que colocar
 *  os classificados do grupo"
 *
 * Quem passa é dito uma vez, nas rotas. `qualifyPerGroup` e `bestRemaining`
 * saem daí — não são mais perguntados nem podem discordar da faixa.
 * ======================================================================== */

function fase(patch: Partial<StageRow> = {}): StageRow {
  return {
    id: "fase-1",
    tournament_id: "torneio-1",
    position: 1,
    name: "Fase de grupos",
    format_type: "group_stage",
    format_config: {
      groupCount: 4,
      distribution: "seeded",
      doubleRound: false,
      pointsWin: 3,
      pointsDraw: 1,
      pointsLoss: 0,
      allowDraw: false,
      qualifyPerGroup: 2,
      bestRemaining: 2,
    },
    status: "pending",
    advance_count: null,
    generated_data: null,
    created_at: "2026-07-16T00:00:00Z",
    ...patch,
  };
}

function rota(patch: Partial<Rota> & Pick<Rota, "id">): Rota {
  return {
    faseOrigemId: "fase-1",
    faseDestinoId: "fase-2",
    nome: patch.id,
    tipo: "faixa_de_posicoes",
    posicaoInicial: null,
    posicaoFinal: null,
    situacao: "classificado",
    maximo: null,
    prioridade: 1,
    porGrupo: null,
    ...patch,
  } as Rota;
}

function configSalva(resultado: ReturnType<typeof buildPhaseWriteFields>) {
  if (!resultado.ok) throw new Error(`Esperava salvar, veio: ${resultado.message}`);
  return resultado.fields.format_config as { qualifyPerGroup: number; bestRemaining: number };
}

describe("classificados por grupo deduzidos das rotas", () => {
  it("8 vagas em 4 grupos viram 2 por grupo", () => {
    const rotas = [rota({ id: "passa", posicaoInicial: 1, posicaoFinal: 8 })];
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true, rotas));
    expect(salvo).toMatchObject({ qualifyPerGroup: 2, bestRemaining: 0 });
  });

  it("a sobra vira melhores restantes", () => {
    // 10 vagas em 4 grupos: 2 de cada (8) + os 2 melhores terceiros.
    const rotas = [rota({ id: "passa", posicaoInicial: 1, posicaoFinal: 10 })];
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true, rotas));
    expect(salvo).toMatchObject({ qualifyPerGroup: 2, bestRemaining: 2 });
  });

  it("a faixa manda, mesmo contrariando o que estava salvo", () => {
    // A fase estava salva com 2 por grupo + 2 restantes (10 vagas). A faixa
    // agora diz 4. É a faixa que vale — era exatamente essa discordância
    // silenciosa que confundia o organizador.
    const rotas = [rota({ id: "passa", posicaoInicial: 1, posicaoFinal: 4 })];
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true, rotas));
    expect(salvo).toMatchObject({ qualifyPerGroup: 1, bestRemaining: 0 });
  });

  it("soma várias faixas que avançam, cada uma para o seu destino", () => {
    const rotas = [
      rota({ id: "direto", faseDestinoId: "final", posicaoInicial: 1, posicaoFinal: 4 }),
      rota({ id: "repescagem", faseDestinoId: "repescagem", situacao: "repescagem", posicaoInicial: 5, posicaoFinal: 8 }),
    ];
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true, rotas));
    expect(salvo).toMatchObject({ qualifyPerGroup: 2, bestRemaining: 0 });
  });

  it("não conta os eliminados como vaga", () => {
    const rotas = [
      rota({ id: "passa", posicaoInicial: 1, posicaoFinal: 8 }),
      rota({ id: "cai", faseDestinoId: null, tipo: "eliminacao", situacao: "eliminado", posicaoInicial: 9, posicaoFinal: null }),
    ];
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true, rotas));
    expect(salvo).toMatchObject({ qualifyPerGroup: 2, bestRemaining: 0 });
  });

  it("fase de grupos que encerra o torneio: ninguém avança", () => {
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true, []));
    expect(salvo).toMatchObject({ qualifyPerGroup: 0, bestRemaining: 0 });
  });

  it("sem receber rotas, preserva o que já estava salvo", () => {
    // Proteção contra o chamador que não tem as rotas em mãos: derivar de uma
    // lista ausente gravaria "ninguém passa" por cima de uma fase boa.
    const salvo = configSalva(buildPhaseWriteFields(phaseRowToFormValues(fase()), true));
    expect(salvo).toMatchObject({ qualifyPerGroup: 2, bestRemaining: 2 });
  });
});
