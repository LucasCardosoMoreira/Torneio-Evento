export type GameSelectionMode =
  | "random"
  | "organizer"
  | "home"
  | "participants"
  | "specialty_random";

export type TiebreakGameSelection = "random" | "organizer";
export type RoundGameSelectionMethod = "home" | "away" | "random" | "organizer";

export interface GameSelectionConfig {
  /** Regra normal da fase. */
  mode: GameSelectionMode;
  /** Regra opcional somente para a grande final. */
  finalMode?: GameSelectionMode | null;
  /** Quantos rounds iniciais são escolhidos alternadamente pelos participantes. */
  specialtyRounds: number;
  /** Como definir o desempate no modo em que cada participante escolhe um jogo. */
  tiebreakSelection: TiebreakGameSelection;
  /** Quantidade de vetos disponível para cada participante nos sorteios da série. */
  vetoesPerParticipant: number;
  /** Permite à organização substituir um sorteio ou uma escolha excepcionalmente. */
  allowProductionOverride: boolean;
  /** Evita repetir um jogo na mesma série enquanto houver alternativa. */
  avoidRepeatedGame: boolean;
}

export const DEFAULT_GAME_SELECTION_CONFIG: GameSelectionConfig = {
  mode: "random",
  finalMode: null,
  specialtyRounds: 2,
  tiebreakSelection: "organizer",
  vetoesPerParticipant: 0,
  allowProductionOverride: true,
  avoidRepeatedGame: true,
};

export const LEGEND_STYLE_GAME_SELECTION: GameSelectionConfig = {
  mode: "participants",
  finalMode: "specialty_random",
  specialtyRounds: 2,
  tiebreakSelection: "organizer",
  vetoesPerParticipant: 1,
  allowProductionOverride: true,
  avoidRepeatedGame: true,
};

export function normalizeGameSelectionConfig(
  input: Partial<GameSelectionConfig> | null | undefined
): GameSelectionConfig {
  const validModes: GameSelectionMode[] = [
    "random", "organizer", "home", "participants", "specialty_random",
  ];
  const mode = validModes.includes(input?.mode as GameSelectionMode)
    ? input?.mode as GameSelectionMode
    : DEFAULT_GAME_SELECTION_CONFIG.mode;
  const finalMode = validModes.includes(input?.finalMode as GameSelectionMode)
    ? input?.finalMode as GameSelectionMode
    : null;

  return {
    mode,
    finalMode,
    specialtyRounds: Number.isInteger(input?.specialtyRounds) && Number(input?.specialtyRounds) >= 1
      ? Math.min(20, Number(input?.specialtyRounds))
      : DEFAULT_GAME_SELECTION_CONFIG.specialtyRounds,
    tiebreakSelection: input?.tiebreakSelection === "random" ? "random" : "organizer",
    vetoesPerParticipant:
      Number.isInteger(input?.vetoesPerParticipant) && Number(input?.vetoesPerParticipant) >= 0
        ? Math.min(20, Number(input?.vetoesPerParticipant))
        : DEFAULT_GAME_SELECTION_CONFIG.vetoesPerParticipant,
    allowProductionOverride: input?.allowProductionOverride !== false,
    avoidRepeatedGame: input?.avoidRepeatedGame !== false,
  };
}

export function resolveGameSelectionMode(
  config: Partial<GameSelectionConfig> | null | undefined,
  roundKind: "regular" | "semifinal" | "final" = "regular"
): GameSelectionMode {
  const normalized = normalizeGameSelectionConfig(config);
  return roundKind === "final" && normalized.finalMode
    ? normalized.finalMode
    : normalized.mode;
}

export function shouldAutoAssignMatchGame(mode: GameSelectionMode): boolean {
  return mode === "random";
}

export function usesRoundGameChoices(mode: GameSelectionMode): boolean {
  return mode === "participants" || mode === "specialty_random";
}

/** Evita que a série termine antes de todas as escolhas previstas. */
export function minimumBestOfForGameSelection(
  mode: GameSelectionMode,
  specialtyRounds = DEFAULT_GAME_SELECTION_CONFIG.specialtyRounds
): number {
  if (mode === "participants") return 3;
  if (mode !== "specialty_random") return 1;
  const minimum = Math.max(5, specialtyRounds + 1);
  return minimum % 2 === 0 ? minimum + 1 : minimum;
}

export interface RoundGameChoiceRule {
  method: RoundGameSelectionMethod;
  chosenBySide: "home" | "away" | null;
  label: string;
}

export function gameChoiceRuleForRound(
  roundNumber: number,
  config: Partial<GameSelectionConfig> | null | undefined,
  modeOverride?: GameSelectionMode
): RoundGameChoiceRule {
  const normalized = normalizeGameSelectionConfig(config);
  const mode = modeOverride ?? normalized.mode;
  const safeRound = Math.max(1, Math.floor(roundNumber));

  if (mode === "participants") {
    if (safeRound === 1) return { method: "home", chosenBySide: "home", label: "Escolha do primeiro participante" };
    if (safeRound === 2) return { method: "away", chosenBySide: "away", label: "Escolha do segundo participante" };
    return normalized.tiebreakSelection === "random"
      ? { method: "random", chosenBySide: null, label: "Jogo de desempate sorteado" }
      : { method: "organizer", chosenBySide: null, label: "Jogo de desempate definido pela organização" };
  }

  if (mode === "specialty_random") {
    if (safeRound <= normalized.specialtyRounds) {
      const homeChooses = safeRound % 2 === 1;
      return homeChooses
        ? { method: "home", chosenBySide: "home", label: "Round de especialidade do primeiro participante" }
        : { method: "away", chosenBySide: "away", label: "Round de especialidade do segundo participante" };
    }
    return { method: "random", chosenBySide: null, label: "Round definido por sorteio" };
  }

  if (mode === "home") {
    return { method: "home", chosenBySide: "home", label: "Escolha do mandante" };
  }
  if (mode === "organizer") {
    return { method: "organizer", chosenBySide: null, label: "Escolha da organização" };
  }
  return { method: "random", chosenBySide: null, label: "Jogo sorteado" };
}

/** Sorteia sem repetir ou reutilizar um jogo vetado enquanto houver alternativa. */
export function chooseRandomGame(
  gameIds: string[],
  options: { excludedGameIds?: string[]; usedGameIds?: string[]; avoidRepeatedGame?: boolean } = {},
  rng: () => number = Math.random
): string | null {
  if (gameIds.length === 0) return null;
  const excluded = new Set(options.excludedGameIds ?? []);
  let eligible = gameIds.filter((id) => !excluded.has(id));
  if (eligible.length === 0) return null;

  if (options.avoidRepeatedGame !== false) {
    const used = new Set(options.usedGameIds ?? []);
    const unused = eligible.filter((id) => !used.has(id));
    if (unused.length > 0) eligible = unused;
  }

  const index = Math.min(eligible.length - 1, Math.floor(Math.max(0, rng()) * eligible.length));
  return eligible[index] ?? null;
}

export function gameSelectionModeLabel(mode: GameSelectionMode): string {
  const labels: Record<GameSelectionMode, string> = {
    random: "Sorteio automático",
    organizer: "Escolha da organização",
    home: "Escolha do mandante",
    participants: "Cada participante escolhe um jogo",
    specialty_random: "Especialidades e depois sorteio",
  };
  return labels[mode];
}
