/**
 * Um cartão completo tem cabeçalho, dois participantes e rodapé do jogo.
 * O espaço adicional evita que cartões de rodadas cheias se sobreponham.
 */
export const BRACKET_MATCH_SLOT_HEIGHT = 172;

export function bracketBoardHeight(largestRound: number): number {
  return Math.max(320, Math.max(1, largestRound) * BRACKET_MATCH_SLOT_HEIGHT);
}
