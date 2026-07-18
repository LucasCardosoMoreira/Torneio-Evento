function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Garante que formatos individuais não recebam acidentalmente a estrutura de
 * uma partida de duplas. O Sistema suíço sempre representa um confronto como
 * dois jogadores, da mesma forma que um torneio de xadrez.
 */
export function participantsMatchFormat(formatType: string, participants: unknown): boolean {
  if (formatType !== "swiss") return true;
  if (!isRecord(participants)) return false;

  const hasFirstPlayer = typeof participants.p0 === "string" && participants.p0.length > 0;
  const hasOpponentOrBye = participants.p1 === null ||
    (typeof participants.p1 === "string" && participants.p1.length > 0);
  const hasTeamShape = "teamA" in participants || "teamB" in participants ||
    "team0" in participants || "team1" in participants;

  return hasFirstPlayer && hasOpponentOrBye && !hasTeamShape;
}
