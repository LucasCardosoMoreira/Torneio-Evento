import type { MatchRow } from "../supabase/types";
import type { FormatType } from "../supabase/types";

export function usesBracketProgression(formatType: FormatType): boolean {
  return formatType === "single_elimination" || formatType === "double_elimination";
}

type Links = {
  nextMatchId?: string | null;
  winnerNextMatchId?: string | null;
  winnerNextSlotIndex?: 0 | 1 | null;
  loserNextMatchId?: string | null;
  loserNextSlotIndex?: 0 | 1 | null;
  isBye?: boolean;
};

/** Every match that reads a result out of `match`, directly or transitively. */
function downstreamOf(match: MatchRow, byExternalId: Map<string, MatchRow>): MatchRow[] {
  const out: MatchRow[] = [];
  const seen = new Set<string>();

  const walk = (m: MatchRow) => {
    const fd = m.format_data as Links;
    const nextIds = [
      fd.nextMatchId, // single elimination
      fd.winnerNextMatchId, // double elimination
      fd.loserNextMatchId,
    ].filter((v): v is string => Boolean(v));

    for (const id of nextIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const next = byExternalId.get(id);
      if (!next) continue;
      out.push(next);
      walk(next);
    }
  };

  walk(match);
  return out;
}

export type MatchResetUpdate = {
  id: string;
  winner: null;
  score_data: null;
  state: "pending";
  participants: { p0: string | null; p1: string | null };
};

/**
 * Editing a result in an elimination stage invalidates everything fed by it:
 * the old winner may have advanced through several later matches. This returns
 * the updates that clear those matches (result AND the participants that were
 * propagated into them) so the bracket can be re-played from the edited match.
 *
 * Structural byes are left alone — they are part of the bracket's shape, not a
 * result someone recorded.
 *
 * Round-robin stages need none of this: their standings are derived from the
 * match rows on read, so correcting one result re-ranks everything for free.
 */
export function planDownstreamReset(
  stageMatches: MatchRow[],
  editedMatch: MatchRow
): MatchResetUpdate[] {
  const byExternalId = new Map(stageMatches.map((m) => [m.external_id, m]));

  return downstreamOf(editedMatch, byExternalId)
    .filter((m) => !(m.format_data as Links).isBye)
    .map((m) => ({
      id: m.id,
      winner: null,
      score_data: null,
      state: "pending" as const,
      participants: { p0: null, p1: null },
    }));
}

/** How many downstream matches already have a recorded result. */
export function countAffectedResults(
  stageMatches: MatchRow[],
  editedMatch: MatchRow
): number {
  const byExternalId = new Map(stageMatches.map((m) => [m.external_id, m]));
  return downstreamOf(editedMatch, byExternalId).filter(
    (m) => m.winner !== null && !(m.format_data as Links).isBye
  ).length;
}
