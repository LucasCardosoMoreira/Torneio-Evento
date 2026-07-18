import type { RoundRobinDoublesConfig } from "../../supabase/types";
import { applyStandingAdjustments } from "../adjustments";

export type DoublesTiebreak =
  | "points"
  | "wins"
  | "head_to_head"
  | "goal_diff"
  | "score_for"
  | "score_against"
  | "win_rate"
  | "partners"
  | "fewest_losses"
  | "tiebreak_match"
  | "manual";

export interface DoublesMatchResult {
  teamA: string[];
  teamB: string[];
  /** "teamA" or "teamB", or null if not yet played. */
  winner: "teamA" | "teamB" | null;
  resultType?: "regular" | "empate" | "wo" | "cancelado";
  scoreHome?: number;
  scoreAway?: number;
  /** Confronto individual extra que não concede novos pontos. */
  isTiebreaker?: boolean;
}

export interface StandingRow {
  playerId: string;
  points: number;
  wins: number;
  losses: number;
  draws: number;
  played: number;
  partners: number;
  scoreFor: number;
  scoreAgainst: number;
  goalDiff: number;
  winRate: number;
  tiebreakReason?: string;
}

/**
 * Computes standings for the round-robin doubles points-corridos phase:
 * every member of the winning team earns `pointsPerWin`, losers earn 0.
 * Unplayed matches don't count either way.
 */
export function computeStandings(
  matches: DoublesMatchResult[],
  pointsOrConfig: number | RoundRobinDoublesConfig
): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  const partnerIds = new Map<string, Set<string>>();
  const config: RoundRobinDoublesConfig = typeof pointsOrConfig === "number"
    ? { pointsPerWin: pointsOrConfig, vetoesPerPlayer: 0, pointsDraw: 0, pointsLoss: 0, pointsWo: pointsOrConfig }
    : pointsOrConfig;

  const ensure = (playerId: string) => {
    if (!rows.has(playerId)) {
      rows.set(playerId, {
        playerId, points: 0, wins: 0, losses: 0, draws: 0, played: 0,
        partners: 0, scoreFor: 0, scoreAgainst: 0, goalDiff: 0, winRate: 0,
      });
    }
    return rows.get(playerId)!;
  };

  const regularMatches = matches.filter((match) => !match.isTiebreaker);
  const tiebreakMatches = matches.filter(
    (match) => match.isTiebreaker && match.resultType !== "cancelado" && match.winner
  );

  for (const match of regularMatches) {
    for (const p of [...match.teamA, ...match.teamB]) ensure(p);
    if (!match.winner && match.resultType !== "empate") continue;

    const teamData = [
      { members: match.teamA, made: match.scoreHome ?? 0, conceded: match.scoreAway ?? 0 },
      { members: match.teamB, made: match.scoreAway ?? 0, conceded: match.scoreHome ?? 0 },
    ] as const;
    for (const team of teamData) {
      const [first, second] = team.members;
      const firstPartners = partnerIds.get(first) ?? new Set<string>();
      const secondPartners = partnerIds.get(second) ?? new Set<string>();
      firstPartners.add(second);
      secondPartners.add(first);
      partnerIds.set(first, firstPartners);
      partnerIds.set(second, secondPartners);
      for (const playerId of team.members) {
        const row = ensure(playerId);
        row.played += 1;
        row.scoreFor += team.made;
        row.scoreAgainst += team.conceded;
      }
    }

    if (!match.winner) {
      for (const playerId of [...match.teamA, ...match.teamB]) {
        const row = ensure(playerId);
        row.points += config.pointsDraw ?? 0;
        row.draws += 1;
      }
      continue;
    }

    const winningTeam = match.winner === "teamA" ? match.teamA : match.teamB;
    const losingTeam = match.winner === "teamA" ? match.teamB : match.teamA;

    for (const p of winningTeam) {
      const row = ensure(p);
      row.points += match.resultType === "wo" ? config.pointsWo ?? config.pointsPerWin : config.pointsPerWin;
      row.wins += 1;
    }
    for (const p of losingTeam) {
      const row = ensure(p);
      row.points += config.pointsLoss ?? 0;
      row.losses += 1;
    }
  }

  for (const row of rows.values()) {
    row.partners = partnerIds.get(row.playerId)?.size ?? 0;
    row.goalDiff = row.scoreFor - row.scoreAgainst;
    row.winRate = row.played > 0 ? (row.wins / row.played) * 100 : 0;
  }
  applyStandingAdjustments(rows, config.adjustments);

  const configuredCriteria = config.tiebreakers?.length
    ? config.tiebreakers
    : ["points", "wins", "head_to_head", "goal_diff", "score_for", "partners", "fewest_losses"] satisfies DoublesTiebreak[];
  const criteria = configuredCriteria.includes("tiebreak_match")
    ? [
        "points",
        "tiebreak_match",
        ...configuredCriteria.filter((criterion) => criterion !== "points" && criterion !== "tiebreak_match"),
      ] satisfies DoublesTiebreak[]
    : configuredCriteria;
  const labels: Record<DoublesTiebreak, string> = {
    points: "Pontos",
    wins: "Número de vitórias",
    head_to_head: "Confronto direto entre os empatados",
    goal_diff: "Saldo",
    score_for: "Pontos feitos",
    score_against: "Pontos sofridos",
    win_rate: "Aproveitamento",
    partners: "Número de parceiros diferentes",
    fewest_losses: "Menor número de derrotas",
    tiebreak_match: "Partida de desempate",
    manual: "Escolha manual",
  };
  const ascending = new Set<DoublesTiebreak>(["score_against", "fewest_losses"]);
  const directPoints = (playerId: string, tied: Set<string>) => {
    let points = 0;
    for (const match of regularMatches) {
      if (!match.winner && match.resultType !== "empate") continue;
      const own = match.teamA.includes(playerId) ? "teamA" : match.teamB.includes(playerId) ? "teamB" : null;
      if (!own) continue;
      const opponents = own === "teamA" ? match.teamB : match.teamA;
      if (!opponents.some((opponent) => tied.has(opponent))) continue;
      if (match.winner === null) points += config.pointsDraw ?? 0;
      else if (match.winner === own) points += match.resultType === "wo" ? config.pointsWo ?? config.pointsPerWin : config.pointsPerWin;
      else points += config.pointsLoss ?? 0;
    }
    return points;
  };
  const valueOf = (criterion: DoublesTiebreak, row: StandingRow, group: StandingRow[]) => {
    if (criterion === "points") return row.points;
    if (criterion === "wins") return row.wins;
    if (criterion === "head_to_head") return directPoints(row.playerId, new Set(group.map((item) => item.playerId)));
    if (criterion === "goal_diff") return row.goalDiff;
    if (criterion === "score_for") return row.scoreFor;
    if (criterion === "score_against") return row.scoreAgainst;
    if (criterion === "win_rate") return row.winRate;
    if (criterion === "partners") return row.partners;
    if (criterion === "fewest_losses") return row.losses;
    if (criterion === "tiebreak_match") {
      return tiebreakMatches.filter((match) => {
        const winners = match.winner === "teamA" ? match.teamA : match.teamB;
        return winners.includes(row.playerId);
      }).length;
    }
    return 0;
  };
  const sortGroup = (group: StandingRow[], index: number): StandingRow[] => {
    if (group.length <= 1) return group;
    if (index >= criteria.length) {
      return [...group].sort((a, b) => a.playerId.localeCompare(b.playerId))
        .map((row) => ({ ...row, tiebreakReason: row.tiebreakReason ?? "Ordem inicial" }));
    }
    const criterion = criteria[index];
    const values = new Map(group.map((row) => [row.playerId, valueOf(criterion, row, group)]));
    const sorted = [...group].sort((a, b) => {
      const difference = (values.get(b.playerId) ?? 0) - (values.get(a.playerId) ?? 0);
      return ascending.has(criterion) ? -difference : difference;
    });
    const partitions: StandingRow[][] = [];
    for (const row of sorted) {
      const current = partitions.at(-1);
      if (!current || values.get(current[0].playerId) !== values.get(row.playerId)) partitions.push([row]);
      else current.push(row);
    }
    if (partitions.length === 1) return sortGroup(group, index + 1);
    return partitions.flatMap((partition) => sortGroup(
      partition.map((row) => ({ ...row, tiebreakReason: labels[criterion] })),
      index + 1
    ));
  };

  return sortGroup([...rows.values()], 0);
}
