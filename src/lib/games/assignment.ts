export type GameParticipantMode = "individual" | "doubles" | "teams" | "free_for_all";

export interface GameAssignmentConfig {
  weight?: number;
  priority?: number;
  usageLimit?: number | null;
  fixedForStage?: boolean;
  fixedRounds?: number[];
  manualExternalIds?: string[];
  avoidPlayerRepeat?: boolean;
  /** Vazio/ausente = todas as fases; preenchido = somente as fases indicadas. */
  stageIds?: string[];
  semifinalOnly?: boolean;
  finalOnly?: boolean;
}

export interface GamePoolCandidate {
  id: string;
  /** Nome, só para as mensagens de aviso ficarem legíveis. */
  name?: string;
  minParticipants?: number;
  maxParticipants?: number | null;
  supportedModes?: string[];
  modeConfig?: GameAssignmentConfig;
}

export interface GameAssignmentContext {
  participantIds: string[];
  round: number;
  externalId: string;
  roundKind?: "regular" | "semifinal" | "final";
}

/** Como o jogo será disputado pela partida. */
export type EstiloDeDisputa =
  /** O jogo é usado normalmente, sem adaptação automática. */
  | "direto"
  /** Mantido para ler partidas antigas e para regras configuradas explicitamente. */
  | "revezamento";

/**
 * Todo jogo do catálogo pode ser usado com qualquer quantidade ou organização
 * de participantes. Os campos legados de capacidade e modos aceitos continuam
 * no tipo para que dados antigos sejam lidos, mas não filtram o sorteio nem
 * transformam duplas automaticamente em revezamento.
 */
export function estiloDeDisputa(
  candidate: GamePoolCandidate,
  participantCount: number,
  mode: GameParticipantMode
): EstiloDeDisputa {
  void candidate;
  void participantCount;
  void mode;
  return "direto";
}

/** Por que um jogo selecionado não está liberado nesta fase. */
export interface JogoIndisponivel {
  id: string;
  nome: string;
  motivo: string;
}

function motivoDaRecusa(
  candidate: GamePoolCandidate,
  _participantCount: number,
  _mode: GameParticipantMode,
  stageId: string | undefined,
  usadas: number
): string | null {
  const configuredStages = candidate.modeConfig?.stageIds ?? [];
  if (configuredStages.length > 0 && stageId && !configuredStages.includes(stageId)) {
    return "está reservado para outra fase";
  }
  const limite = candidate.modeConfig?.usageLimit;
  if (limite !== null && limite !== undefined && usadas >= limite) {
    return `atingiu o limite de ${limite} ${limite === 1 ? "uso" : "usos"}`;
  }
  return null;
}

/**
 * Explica, ANTES de gerar, quais jogos foram limitados por fase ou uso.
 *
 * Serve para a interface avisar na hora da configuração, em vez de o
 * organizador só descobrir quando o sorteio falha.
 */
export function jogosIndisponiveisParaFase(
  candidates: GamePoolCandidate[],
  participantCount: number,
  mode: GameParticipantMode,
  stageId?: string
): JogoIndisponivel[] {
  return candidates
    .map((candidate) => {
      const motivo = motivoDaRecusa(candidate, participantCount, mode, stageId, 0);
      return motivo ? { id: candidate.id, nome: candidate.name ?? candidate.id, motivo } : null;
    })
    .filter((v): v is JogoIndisponivel => v !== null);
}

function positive(value: number | undefined, fallback: number) {
  return Number.isFinite(value) && (value as number) > 0 ? (value as number) : fallback;
}

export interface AlocacaoDeJogo {
  gameId: string;
  estilo: EstiloDeDisputa;
}

export interface Alocador {
  /** `null` = nenhum jogo selecionado está liberado: a partida fica sem sorteio. */
  alocar: (context: GameAssignmentContext) => AlocacaoDeJogo | null;
  /** Partidas que ficaram sem jogo, para a interface avisar depois de gerar. */
  partidasSemJogo: () => string[];
}

/**
 * Alocador com estado para uma geração completa. Assim os limites e a regra de
 * não repetir o mesmo jogo para o participante são respeitados entre partidas.
 *
 * Nunca lança: quando nenhum jogo está liberado, a partida sai sem jogo sorteado e o
 * organizador escolhe na hora. Abortar a geração inteira do torneio por causa
 * do sorteio de um jogo — algo que dá para resolver na mesa em dez segundos —
 * é uma troca ruim.
 */
export function createGameAssigner(
  candidates: GamePoolCandidate[],
  participantMode: GameParticipantMode,
  rng: () => number = Math.random,
  stageId?: string
): Alocador {
  const usage = new Map<string, number>();
  const playerHistory = new Map<string, Set<string>>();
  const semJogo: string[] = [];

  const alocar = ({
    participantIds,
    round,
    externalId,
    roundKind = "regular",
  }: GameAssignmentContext): AlocacaoDeJogo | null => {
    if (candidates.length === 0) return null;
    const participantCount = participantIds.length;

    const estilos = new Map<string, EstiloDeDisputa>();
    let eligible = candidates.filter((candidate) => {
      const limit = candidate.modeConfig?.usageLimit;
      const configuredStages = candidate.modeConfig?.stageIds ?? [];
      const allowedSpecialRound = candidate.modeConfig?.finalOnly
        ? roundKind === "final"
        : candidate.modeConfig?.semifinalOnly
          ? roundKind === "semifinal"
          : true;

      const estilo = estiloDeDisputa(candidate, participantCount, participantMode);
      estilos.set(candidate.id, estilo);

      return (
        allowedSpecialRound &&
        (configuredStages.length === 0 || !stageId || configuredStages.includes(stageId)) &&
        (limit === null || limit === undefined || (usage.get(candidate.id) ?? 0) < limit)
      );
    });

    if (eligible.length === 0) {
      semJogo.push(externalId);
      return null;
    }

    const manual = eligible.filter((candidate) =>
      candidate.modeConfig?.manualExternalIds?.includes(externalId)
    );
    if (manual.length > 0) eligible = manual;
    else {
      const fixedRound = eligible.filter((candidate) => candidate.modeConfig?.fixedRounds?.includes(round));
      if (fixedRound.length > 0) eligible = fixedRound;
      else {
        const fixedStage = eligible.filter((candidate) => candidate.modeConfig?.fixedForStage);
        if (fixedStage.length > 0) eligible = fixedStage;
      }
    }

    const specialRound = eligible.filter(
      (candidate) =>
        (roundKind === "final" && candidate.modeConfig?.finalOnly) ||
        (roundKind === "semifinal" && candidate.modeConfig?.semifinalOnly)
    );
    if (specialRound.length > 0) eligible = specialRound;

    const unusedByPlayers = eligible.filter((candidate) => {
      if (!candidate.modeConfig?.avoidPlayerRepeat) return true;
      return participantIds.every((id) => !playerHistory.get(id)?.has(candidate.id));
    });
    if (unusedByPlayers.length > 0) eligible = unusedByPlayers;

    const highestPriority = Math.max(...eligible.map((candidate) => candidate.modeConfig?.priority ?? 0));
    eligible = eligible.filter((candidate) => (candidate.modeConfig?.priority ?? 0) === highestPriority);

    // Prioriza os jogos menos usados nesta geração: cada jogo entra em quadra
    // antes de qualquer repetição. Dá variedade de verdade em vez de depender
    // só do acaso — entre os igualmente menos usados, o peso/sorteio decide.
    const menorUso = Math.min(...eligible.map((candidate) => usage.get(candidate.id) ?? 0));
    eligible = eligible.filter((candidate) => (usage.get(candidate.id) ?? 0) === menorUso);

    const totalWeight = eligible.reduce(
      (total, candidate) => total + positive(candidate.modeConfig?.weight, 1),
      0
    );
    let target = rng() * totalWeight;
    let selected = eligible[eligible.length - 1];
    for (const candidate of eligible) {
      target -= positive(candidate.modeConfig?.weight, 1);
      if (target < 0) {
        selected = candidate;
        break;
      }
    }

    usage.set(selected.id, (usage.get(selected.id) ?? 0) + 1);
    participantIds.forEach((id) => {
      const history = playerHistory.get(id) ?? new Set<string>();
      history.add(selected.id);
      playerHistory.set(id, history);
    });

    return { gameId: selected.id, estilo: estilos.get(selected.id) ?? "direto" };
  };

  return { alocar, partidasSemJogo: () => [...semJogo] };
}

export function normalizeGameCandidates(inputs: Array<string | GamePoolCandidate>): GamePoolCandidate[] {
  return inputs.map((input) => (typeof input === "string" ? { id: input } : input));
}
