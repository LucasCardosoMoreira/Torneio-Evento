import { computeFinalRanking, computeStagePodium } from "./stageRanking";
import { ordemDeExecucao } from "../routing/ordem";
import type { Rota } from "../routing/types";
import type { MatchRow, StageRow } from "../supabase/types";

export interface PosicaoGeral {
  position: number;
  playerId: string;
  /** Fase mais avançada que o jogador disputou — até onde ele chegou. */
  stageId: string;
  stageName: string;
}

/**
 * A classificação geral do torneio, combinando todas as fases.
 *
 * A regra é a que qualquer pessoa usaria de cabeça: quem chegou mais longe
 * fica na frente; entre quem parou na mesma fase, vale a classificação
 * daquela fase. Num torneio "pontos corridos → repescagem → mata-mata",
 * os quatro do mata-mata abrem a lista (na ordem do mata-mata), depois vêm
 * os eliminados da repescagem (na ordem da repescagem) e por fim quem caiu
 * na primeira fase (na ordem dela).
 *
 * "Mais longe" segue a ordem REAL de disputa, deduzida das rotas — não a
 * numeração das fases. Sem rotas (torneios antigos), cai na numeração.
 *
 * Cada jogador aparece uma única vez: percorremos as fases da última para a
 * primeira e cada fase só acrescenta quem ainda não entrou. É o mesmo motor
 * de classificação que a passagem de fase usa, então o PDF nunca discorda
 * do que o app fez durante o torneio.
 */
export function classificacaoGeralDoTorneio(
  stages: StageRow[],
  matches: MatchRow[],
  rotas: Rota[] = []
): PosicaoGeral[] {
  const fases = stages.map((stage) => ({
    id: stage.id,
    nome: stage.name,
    ordem: stage.position,
    formato: stage.format_type,
  }));
  const { ordem, emCiclo } = ordemDeExecucao(fases, rotas);
  // Fases presas em ciclo não têm ordem definível; entram no fim para os
  // seus jogadores não sumirem da lista.
  const ordenadas = [...ordem, ...emCiclo.map((id) => fases.find((f) => f.id === id)!)];

  const geral: Omit<PosicaoGeral, "position">[] = [];
  const usados = new Set<string>();

  for (const fase of [...ordenadas].reverse()) {
    const stage = stages.find((s) => s.id === fase.id);
    if (!stage) continue;
    const stageMatches = matches.filter((m) => m.stage_id === stage.id);
    if (stageMatches.length === 0) continue;

    for (const playerId of rankingDaFase(stage, stageMatches)) {
      if (usados.has(playerId)) continue;
      usados.add(playerId);
      geral.push({ playerId, stageId: stage.id, stageName: stage.name });
    }
  }

  return geral.map((linha, i) => ({ ...linha, position: i + 1 }));
}

/**
 * A classificação de uma fase, com o pódio mandando nas primeiras posições.
 *
 * O ajuste existe por causa da disputa de 3º lugar: ela é gravada com o mesmo
 * número de rodada da final, então a heurística "venceu mais fundo" colocaria
 * o 3º colocado ACIMA do vice. O pódio oficial da fase (campeão, vice, 3º)
 * corrige a frente da lista; o resto segue a ordem normal.
 */
function rankingDaFase(stage: StageRow, stageMatches: MatchRow[]): string[] {
  const ranking = computeFinalRanking(
    stage.format_type,
    stageMatches,
    stage.format_config,
    stage.generated_data
  );

  const ehEliminatoria =
    stage.format_type === "single_elimination" || stage.format_type === "double_elimination";
  if (!ehEliminatoria) return ranking;

  const podium = computeStagePodium(
    stage.format_type,
    stageMatches,
    stage.format_config,
    stage.generated_data
  );
  const destaque = [podium.champion, podium.runnerUp, podium.third].filter(
    (id): id is string => Boolean(id)
  );
  if (destaque.length === 0) return ranking;

  return [...destaque, ...ranking.filter((id) => !destaque.includes(id))];
}
