export interface CompactEliminationRound<T> {
  round: number;
  matches: T[];
  hiddenAutomaticAdvances: number;
  isPreliminary: boolean;
}

/**
 * Prepares an elimination bracket for presentation without turning structural
 * padding into fake matches. The generator may keep automatic-advance rows so
 * winner propagation remains deterministic, while the screen and PDF display
 * only confrontations that can actually be played.
 */
export function compactEliminationRounds<T extends { round: number; position: number }>(
  matches: T[],
  isAutomaticAdvance: (match: T) => boolean
): CompactEliminationRound<T>[] {
  const roundNumbers = [...new Set(matches.map((match) => match.round))].sort((a, b) => a - b);

  return roundNumbers.flatMap((round) => {
    const roundMatches = matches
      .filter((match) => match.round === round)
      .sort((a, b) => a.position - b.position);
    const playableMatches = roundMatches.filter((match) => !isAutomaticAdvance(match));
    const hiddenAutomaticAdvances = roundMatches.length - playableMatches.length;

    if (playableMatches.length === 0) return [];

    return [{
      round,
      matches: playableMatches,
      hiddenAutomaticAdvances,
      isPreliminary: hiddenAutomaticAdvances > 0,
    }];
  });
}

export function knockoutRoundLabel(
  index: number,
  total: number,
  isPreliminary = false
): string {
  if (isPreliminary) return "Rodada preliminar";

  const distanceFromFinal = total - index - 1;
  if (distanceFromFinal === 0) return "Final";
  if (distanceFromFinal === 1) return "Semifinais";
  if (distanceFromFinal === 2) return "Quartas de final";
  if (distanceFromFinal === 3) return "Oitavas de final";
  return `${index + 1}ª rodada`;
}
