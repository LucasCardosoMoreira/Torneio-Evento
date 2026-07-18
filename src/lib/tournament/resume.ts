export interface TournamentSetupProgress {
  stageCount: number;
  gameCount: number;
  playerCount: number;
}

export interface TournamentResumeStep {
  href: string;
  nextStep: string;
  description: string;
}

/**
 * Retoma um torneio não iniciado no primeiro passo ainda incompleto.
 * A geração das partidas permanece na tela de participantes, onde também
 * ficam as configurações específicas que dependem dos jogadores inscritos.
 */
export function getTournamentResumeStep(
  tournamentId: string,
  progress: TournamentSetupProgress
): TournamentResumeStep {
  if (progress.stageCount === 0) {
    return {
      href: `/torneios/${tournamentId}/fases`,
      nextStep: "Definir fases e rotas",
      description: "Crie ou revise as fases que formarão o torneio.",
    };
  }

  if (progress.gameCount === 0) {
    return {
      href: `/torneios/${tournamentId}/jogos`,
      nextStep: "Escolher os jogos",
      description: "Selecione os jogos permitidos e como serão usados nas partidas.",
    };
  }

  return {
    href: `/torneios/${tournamentId}/jogadores`,
    nextStep: progress.playerCount === 0
      ? "Inscrever participantes"
      : "Completar participantes e iniciar",
    description: progress.playerCount === 0
      ? "Escolha quem disputará o torneio e depois gere a primeira fase."
      : "Continue a lista de inscritos, revise a prévia e gere a primeira fase.",
  };
}
