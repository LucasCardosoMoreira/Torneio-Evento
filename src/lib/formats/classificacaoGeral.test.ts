import { describe, expect, it } from "vitest";
import { classificacaoGeralDoTorneio } from "./classificacaoGeral";
import type { Rota } from "../routing/types";
import type { MatchRow, StageRow } from "../supabase/types";

/* ==========================================================================
 * "quero que todos os pdf façam uma classificação geral do torneio usando
 *  todas as fases"
 *
 * A regra: quem chegou mais longe fica na frente; entre quem parou na mesma
 * fase, vale a classificação daquela fase. Este teste reproduz o formato do
 * torneio real do usuário (pontos corridos → repescagem → mata-mata final).
 * ======================================================================== */

const DANIEL = "daniel";
const EDUARDO = "eduardo";
const JOAO_PAULO = "joao-paulo";
const LUCAS = "lucas";
const MOISES = "moises";
const PIETRO = "pietro";
const SENA = "sena";

function stage(patch: Partial<StageRow> & Pick<StageRow, "id" | "name" | "position" | "format_type">): StageRow {
  return {
    tournament_id: "t",
    format_config: {},
    status: "completed",
    advance_count: null,
    generated_data: null,
    created_at: "",
    ...patch,
  } as StageRow;
}

let seq = 0;
function partida(
  stageId: string,
  round: number,
  position: number,
  p0: string | null,
  p1: string | null,
  winner: string | null,
  externalId?: string
): MatchRow {
  return {
    id: `m${seq++}`,
    tournament_id: "t",
    stage_id: stageId,
    external_id: externalId ?? `${stageId}-R${round}-M${position}`,
    round,
    position,
    participants: { p0, p1 },
    game_id: null,
    winner,
    score: null,
    score_data: winner ? { home: 2, away: 0, display: "2 x 0" } : null,
    state: winner ? "done" : "pending",
    format_data: {},
    result_type: "regular",
    created_at: "",
  } as unknown as MatchRow;
}

function rota(p: Partial<Rota> & Pick<Rota, "id" | "faseOrigemId">): Rota {
  return {
    faseDestinoId: null,
    nome: p.id,
    tipo: "faixa_de_posicoes",
    posicaoInicial: null,
    posicaoFinal: null,
    situacao: "classificado",
    maximo: null,
    prioridade: 1,
    porGrupo: null,
    ...p,
  } as Rota;
}

/** Pontos corridos: quem vem antes nesta lista vence todos os de trás. */
function pontosCorridos(stageId: string, ordemDeForca: string[]): MatchRow[] {
  const rows: MatchRow[] = [];
  let pos = 1;
  for (let i = 0; i < ordemDeForca.length; i++) {
    for (let j = i + 1; j < ordemDeForca.length; j++) {
      rows.push(partida(stageId, 1, pos++, ordemDeForca[i], ordemDeForca[j], ordemDeForca[i]));
    }
  }
  return rows;
}

describe("classificação geral do torneio (todas as fases)", () => {
  const STAGES: StageRow[] = [
    stage({ id: "f1", name: "Duplas rotativas", position: 1, format_type: "round_robin" }),
    stage({ id: "f2", name: "Repescagem", position: 2, format_type: "single_elimination" }),
    stage({
      id: "f3",
      name: "Mata-mata final",
      position: 3,
      format_type: "single_elimination",
      format_config: { thirdPlace: "match" },
    }),
  ];

  const ROTAS: Rota[] = [
    rota({ id: "a", faseOrigemId: "f1", faseDestinoId: "f3", posicaoInicial: 1, posicaoFinal: 3 }),
    rota({ id: "b", faseOrigemId: "f1", faseDestinoId: "f2", situacao: "repescagem", posicaoInicial: 4, posicaoFinal: 7 }),
    rota({ id: "c", faseOrigemId: "f1", tipo: "eliminacao", situacao: "eliminado", posicaoInicial: 8 }),
    rota({ id: "d", faseOrigemId: "f2", faseDestinoId: "f3", posicaoInicial: 1, posicaoFinal: 1 }),
    rota({ id: "e", faseOrigemId: "f2", tipo: "eliminacao", situacao: "eliminado", posicaoInicial: 2 }),
  ];

  // Fase 1: Daniel > Eduardo > João Paulo > Lucas > Moisés > Pietro > Sena.
  const fase1 = pontosCorridos("f1", [DANIEL, EDUARDO, JOAO_PAULO, LUCAS, MOISES, PIETRO, SENA]);

  // Repescagem (4º–7º): Lucas x Sena e Moisés x Pietro; final Lucas x Moisés.
  const fase2 = [
    partida("f2", 1, 1, LUCAS, SENA, LUCAS),
    partida("f2", 1, 2, MOISES, PIETRO, MOISES),
    partida("f2", 2, 1, LUCAS, MOISES, LUCAS),
  ];

  // Mata-mata final: Daniel x Lucas e Eduardo x João Paulo; Eduardo campeão;
  // João Paulo vence a disputa de 3º lugar contra Lucas.
  const fase3 = [
    partida("f3", 1, 1, DANIEL, LUCAS, DANIEL),
    partida("f3", 1, 2, EDUARDO, JOAO_PAULO, EDUARDO),
    partida("f3", 2, 1, DANIEL, EDUARDO, EDUARDO),
    partida("f3", 2, 2, LUCAS, JOAO_PAULO, JOAO_PAULO, "TERCEIRO-LUGAR"),
  ];

  const geral = classificacaoGeralDoTorneio(STAGES, [...fase1, ...fase2, ...fase3], ROTAS);

  it("monta a ordem geral: mata-mata primeiro, depois repescagem, depois a fase 1", () => {
    expect(geral.map((g) => g.playerId)).toEqual([
      EDUARDO,     // campeão
      DANIEL,      // vice
      JOAO_PAULO,  // 3º (venceu a disputa de 3º lugar)
      LUCAS,       // 4º do mata-mata
      MOISES,      // perdeu a final da repescagem
      SENA,        // caiu na 1ª rodada da repescagem
      PIETRO,      // idem
    ]);
  });

  it("a disputa de 3º lugar não passa por cima do vice", () => {
    // A partida de 3º lugar é gravada na MESMA rodada da final; sem o ajuste
    // pelo pódio, João Paulo (venceu na rodada 2) ficaria acima de Daniel
    // (venceu na rodada 1). O vice vem do pódio, não da heurística.
    expect(geral[1].playerId).toBe(DANIEL);
    expect(geral[2].playerId).toBe(JOAO_PAULO);
  });

  it("diz até onde cada um chegou", () => {
    expect(geral.slice(0, 4).every((g) => g.stageName === "Mata-mata final")).toBe(true);
    expect(geral.slice(4).every((g) => g.stageName === "Repescagem")).toBe(true);
  });

  it("cada jogador aparece exatamente uma vez, numerado de 1 em diante", () => {
    expect(geral).toHaveLength(7);
    expect(new Set(geral.map((g) => g.playerId)).size).toBe(7);
    expect(geral.map((g) => g.position)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("quem cai na fase 1 entra no fim, na ordem da fase 1", () => {
    // Sem repescagem para o 8º/9º: um torneio onde só 4º–7º seguem.
    const soFase1 = classificacaoGeralDoTorneio(
      [STAGES[0]],
      fase1,
      []
    );
    expect(soFase1.map((g) => g.playerId)).toEqual([
      DANIEL, EDUARDO, JOAO_PAULO, LUCAS, MOISES, PIETRO, SENA,
    ]);
  });

  it("sem rotas (torneio antigo), usa a numeração das fases como ordem", () => {
    const semRotas = classificacaoGeralDoTorneio(STAGES, [...fase1, ...fase2, ...fase3], []);
    expect(semRotas[0].playerId).toBe(EDUARDO);
    expect(semRotas).toHaveLength(7);
  });

  it("fase ainda não gerada (sem partidas) não interfere", () => {
    const comFaseVazia = classificacaoGeralDoTorneio(STAGES, [...fase1], ROTAS);
    expect(comFaseVazia.map((g) => g.playerId)).toEqual([
      DANIEL, EDUARDO, JOAO_PAULO, LUCAS, MOISES, PIETRO, SENA,
    ]);
    expect(comFaseVazia.every((g) => g.stageName === "Duplas rotativas")).toBe(true);
  });
});
