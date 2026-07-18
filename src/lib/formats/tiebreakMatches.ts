import { computeGroupStandings } from "./groupStage/standings";
import type { GroupResult, GroupStageConfig } from "./groupStage/types";
import { computeRoundRobinStandings } from "./roundRobin/standings";
import type { RoundRobinConfig, RoundRobinResult } from "./roundRobin/types";
import { computeStandings, type DoublesMatchResult } from "./roundRobinDoubles/standings";
import type {
  FormatConfig,
  FormatType,
  MatchRow,
  RoundRobinDoublesConfig,
  StageGeneratedData,
} from "../supabase/types";

export interface TiebreakGroup {
  participantIds: string[];
  points: number;
  groupIndex?: number;
}

export interface TiebreakStatus {
  enabled: boolean;
  regularComplete: boolean;
  pendingMatches: MatchRow[];
  completedMatches: MatchRow[];
  unresolvedGroups: TiebreakGroup[];
  resolved: boolean;
}

export type NewTiebreakMatchRow = Omit<
  MatchRow,
  | "id"
  | "created_at"
  | "result_version"
  | "confirmed_at"
  | "updated_at"
  | "scheduled_at"
  | "schedule_status"
  | "schedule_notes"
>;

export function isTiebreakMatch(match: MatchRow): boolean {
  return Boolean((match.format_data as { isTiebreaker?: boolean } | null)?.isTiebreaker);
}

export function hasTiebreakMatchCriterion(formatType: FormatType, config: FormatConfig): boolean {
  if (formatType === "round_robin_doubles") {
    return Boolean((config as RoundRobinDoublesConfig).tiebreakers?.includes("tiebreak_match"));
  }
  if (["round_robin", "fixed_doubles", "group_stage"].includes(formatType)) {
    return Boolean((config as Partial<RoundRobinConfig>).tiebreakers?.includes("tiebreak_match"));
  }
  return false;
}

function playableMatchesComplete(matches: MatchRow[]): boolean {
  return matches.length > 0 && matches.every((match) =>
    Boolean((match.format_data as { isBye?: boolean })?.isBye) || match.state === "done"
  );
}

function roundRobinResult(match: MatchRow): RoundRobinResult {
  const pair = match.participants as { p0: string; p1: string };
  return {
    p0: pair.p0,
    p1: pair.p1,
    winner: match.winner,
    scoreHome: match.score_data?.home,
    scoreAway: match.score_data?.away,
    resultType: match.result_type,
    isTiebreaker: isTiebreakMatch(match),
  };
}

function doublesResult(match: MatchRow): DoublesMatchResult {
  const pair = match.participants as { teamA: string[]; teamB: string[] };
  return {
    teamA: pair.teamA,
    teamB: pair.teamB,
    winner: (match.winner as "teamA" | "teamB" | null) ?? null,
    scoreHome: match.score_data?.home,
    scoreAway: match.score_data?.away,
    resultType: match.result_type,
    isTiebreaker: isTiebreakMatch(match),
  };
}

function groupResult(match: MatchRow): GroupResult {
  const pair = match.participants as { p0: string; p1: string };
  return {
    groupIndex: Number((match.format_data as { groupIndex?: number }).groupIndex ?? 0),
    p0: pair.p0,
    p1: pair.p1,
    winner: match.winner,
    scoreHome: match.score_data?.home,
    scoreAway: match.score_data?.away,
    resultType: match.result_type,
    isTiebreaker: isTiebreakMatch(match),
  };
}

function pointGroups(
  formatType: FormatType,
  matches: MatchRow[],
  config: FormatConfig,
  generatedData?: StageGeneratedData | null
): TiebreakGroup[] {
  const regular = matches.filter((match) => !isTiebreakMatch(match));
  const done = regular.filter((match) => match.state === "done");
  const buckets = new Map<string, TiebreakGroup>();
  const add = (participantId: string, points: number, groupIndex?: number) => {
    const key = `${groupIndex ?? "fase"}:${points}`;
    const current = buckets.get(key) ?? { participantIds: [], points, groupIndex };
    current.participantIds.push(participantId);
    buckets.set(key, current);
  };

  if (formatType === "round_robin_doubles") {
    for (const row of computeStandings(done.map(doublesResult), config as RoundRobinDoublesConfig)) {
      add(row.playerId, row.points);
    }
  } else if (formatType === "group_stage") {
    const groupConfig = config as GroupStageConfig;
    const results = done.map(groupResult);
    for (const group of generatedData?.groups ?? []) {
      for (const row of computeGroupStandings(group, results, groupConfig)) {
        add(row.playerId, row.points, group.index);
      }
    }
  } else {
    const participantIds = [...new Set(regular.flatMap((match) => {
      const pair = match.participants as { p0?: string; p1?: string };
      return [pair.p0, pair.p1].filter((id): id is string => Boolean(id));
    }))];
    for (const row of computeRoundRobinStandings(
      participantIds,
      done.map(roundRobinResult),
      config as Partial<RoundRobinConfig>
    )) {
      add(row.participantId, row.points);
    }
  }

  return [...buckets.values()].filter((group) => group.participantIds.length > 1);
}

function tiebreakWinnerId(formatType: FormatType, match: MatchRow): string | null {
  if (!match.winner) return null;
  if (formatType === "round_robin_doubles") {
    const pair = match.participants as { teamA: string[]; teamB: string[] };
    return match.winner === "teamA" ? pair.teamA[0] ?? null : pair.teamB[0] ?? null;
  }
  return match.winner;
}

export function getTiebreakStatus(
  formatType: FormatType,
  matches: MatchRow[],
  config: FormatConfig,
  generatedData?: StageGeneratedData | null
): TiebreakStatus {
  const enabled = hasTiebreakMatchCriterion(formatType, config);
  const regular = matches.filter((match) => !isTiebreakMatch(match));
  const tiebreaks = matches.filter(isTiebreakMatch);
  const pendingMatches = tiebreaks.filter(
    (match) => match.state === "pending" || match.state === "in_progress"
  );
  const completedMatches = tiebreaks.filter(
    (match) => match.state === "done" && Boolean(match.winner)
  );
  const wins = new Map<string, number>();
  for (const match of completedMatches) {
    const winner = tiebreakWinnerId(formatType, match);
    if (winner) wins.set(winner, (wins.get(winner) ?? 0) + 1);
  }

  const unresolvedGroups = enabled
    ? pointGroups(formatType, matches, config, generatedData).flatMap((pointsGroup) => {
        const byWins = new Map<number, string[]>();
        for (const participantId of pointsGroup.participantIds) {
          const total = wins.get(participantId) ?? 0;
          byWins.set(total, [...(byWins.get(total) ?? []), participantId]);
        }
        return [...byWins.values()]
          .filter((participantIds) => participantIds.length > 1)
          .map((participantIds) => ({ ...pointsGroup, participantIds }));
      })
    : [];
  const regularComplete = playableMatchesComplete(regular);

  return {
    enabled,
    regularComplete,
    pendingMatches,
    completedMatches,
    unresolvedGroups,
    resolved: !enabled || (regularComplete && pendingMatches.length === 0 && unresolvedGroups.length === 0),
  };
}

function fixedTeamData(matches: MatchRow[], participantId: string) {
  for (const match of matches.filter((item) => !isTiebreakMatch(item))) {
    const pair = match.participants as {
      p0?: string;
      p1?: string;
      team0?: string[];
      team1?: string[];
      label0?: string;
      label1?: string;
    };
    if (pair.p0 === participantId) return { members: pair.team0, label: pair.label0 };
    if (pair.p1 === participantId) return { members: pair.team1, label: pair.label1 };
  }
  return { members: undefined, label: undefined };
}

/** Cria uma rodada extra entre cada par que ainda segue empatado. */
export function buildTiebreakMatchRows(
  tournamentId: string,
  stageId: string,
  formatType: FormatType,
  matches: MatchRow[],
  groups: TiebreakGroup[]
): NewTiebreakMatchRow[] {
  const existingCycles = matches
    .filter(isTiebreakMatch)
    .map((match) => Number((match.format_data as { tiebreakCycle?: number }).tiebreakCycle ?? 0));
  const cycle = Math.max(0, ...existingCycles) + 1;
  const round = Math.max(0, ...matches.map((match) => match.round)) + 1;
  const pairings = groups.flatMap((group) => {
    const pairs: { p0: string; p1: string; group: TiebreakGroup }[] = [];
    for (let left = 0; left < group.participantIds.length; left++) {
      for (let right = left + 1; right < group.participantIds.length; right++) {
        pairs.push({ p0: group.participantIds[left], p1: group.participantIds[right], group });
      }
    }
    return pairs;
  });

  return pairings.map(({ p0, p1, group }, index) => {
    const sortedPair = [p0, p1].sort().join("-");
    let participants: Record<string, unknown> = { p0, p1 };
    if (formatType === "round_robin_doubles") {
      participants = { teamA: [p0], teamB: [p1] };
    } else if (formatType === "fixed_doubles") {
      const team0 = fixedTeamData(matches, p0);
      const team1 = fixedTeamData(matches, p1);
      participants = {
        p0,
        p1,
        team0: team0.members,
        team1: team1.members,
        label0: team0.label,
        label1: team1.label,
      };
    }

    return {
      tournament_id: tournamentId,
      stage_id: stageId,
      external_id: `DESEMPATE-${cycle}-${sortedPair}`,
      round,
      position: index + 1,
      participants,
      game_id: null,
      winner: null,
      score: null,
      score_data: null,
      state: "pending",
      format_data: {
        isTiebreaker: true,
        tiebreakCycle: cycle,
        tiebreakPoints: group.points,
        groupIndex: group.groupIndex,
        gameAssignmentStyle: null,
      },
      result_type: "regular",
      score_details: [],
      notes: null,
    };
  });
}
