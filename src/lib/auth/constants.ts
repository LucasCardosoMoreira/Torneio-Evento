export const ORGANIZER_COOKIE = "evento_organizador";
export const TOURNAMENT_ORGANIZER_COOKIE_PREFIX = "evento_torneio_";
export const ORGANIZER_SESSION_SECONDS = 8 * 60 * 60;
export const ORGANIZER_MAX_ATTEMPTS = 5;
export const ORGANIZER_ATTEMPT_WINDOW_MINUTES = 15;
export const ORGANIZER_BLOCK_MINUTES = 15;

export function tournamentOrganizerCookie(tournamentId: string): string {
  return `${TOURNAMENT_ORGANIZER_COOKIE_PREFIX}${tournamentId.replaceAll("-", "")}`;
}
