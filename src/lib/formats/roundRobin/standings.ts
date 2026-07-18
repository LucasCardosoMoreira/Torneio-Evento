import {
  DEFAULT_ROUND_ROBIN_CONFIG,
  type RoundRobinConfig,
  type RoundRobinResult,
  type RoundRobinStanding,
  type RoundRobinTiebreak,
} from "./types";
import { applyStandingAdjustments } from "../adjustments";

export function computeRoundRobinStandings(
  participantIds: string[],
  results: RoundRobinResult[],
  config: Partial<RoundRobinConfig> = {}
): RoundRobinStanding[] {
  const rules = { ...DEFAULT_ROUND_ROBIN_CONFIG, ...config };
  const rows = new Map<string, RoundRobinStanding>();
  for (const participantId of participantIds) {
    rows.set(participantId, {
      participantId, position: 0, played: 0, wins: 0, draws: 0, losses: 0,
      points: 0, scoreFor: 0, scoreAgainst: 0, goalDiff: 0, winRate: 0,
    });
  }

  const completed = results.filter(
    (result) => result.resultType !== "cancelado" && !result.isTiebreaker
  );
  const tiebreakMatches = results.filter(
    (result) => result.resultType !== "cancelado" && result.isTiebreaker && result.winner
  );
  for (const result of completed) {
    const home = rows.get(result.p0);
    const away = rows.get(result.p1);
    if (!home || !away) continue;
    home.played++;
    away.played++;
    const homeScore = Number.isFinite(result.scoreHome) ? Number(result.scoreHome) : 0;
    const awayScore = Number.isFinite(result.scoreAway) ? Number(result.scoreAway) : 0;
    home.scoreFor += homeScore;
    home.scoreAgainst += awayScore;
    away.scoreFor += awayScore;
    away.scoreAgainst += homeScore;

    if (result.winner === null) {
      home.draws++;
      away.draws++;
      home.points += rules.pointsDraw;
      away.points += rules.pointsDraw;
    } else {
      const winner = result.winner === result.p0 ? home : away;
      const loser = result.winner === result.p0 ? away : home;
      winner.wins++;
      loser.losses++;
      winner.points += result.resultType === "wo" ? rules.pointsWo : rules.pointsWin;
      loser.points += rules.pointsLoss;
    }
  }

  applyStandingAdjustments(rows, rules.adjustments);

  for (const row of rows.values()) {
    row.goalDiff = row.scoreFor - row.scoreAgainst;
    row.winRate = row.played ? (row.wins / row.played) * 100 : 0;
  }

  const headToHeadPoints = (participantId: string, tiedIds: Set<string>) => {
    let points = 0;
    for (const result of completed) {
      if (!tiedIds.has(result.p0) || !tiedIds.has(result.p1)) continue;
      if (result.winner === participantId) points += rules.pointsWin;
      else if (result.winner === null && [result.p0, result.p1].includes(participantId)) points += rules.pointsDraw;
    }
    return points;
  };

  const criterionValue = (name: RoundRobinTiebreak, row: RoundRobinStanding, group: RoundRobinStanding[]) => {
    if (name === "points") return row.points;
    if (name === "wins") return row.wins;
    if (name === "head_to_head") return headToHeadPoints(row.participantId, new Set(group.map((item) => item.participantId)));
    if (name === "goal_diff") return row.goalDiff;
    if (name === "score_for") return row.scoreFor;
    if (name === "score_against") return row.scoreAgainst;
    if (name === "fewest_losses") return row.losses;
    if (name === "win_rate") return row.winRate;
    if (name === "tiebreak_match") {
      return tiebreakMatches.filter((result) => result.winner === row.participantId).length;
    }
    return 0;
  };

  const configuredTiebreakers = rules.tiebreakers.length
    ? rules.tiebreakers
    : DEFAULT_ROUND_ROBIN_CONFIG.tiebreakers;
  const tiebreakers = configuredTiebreakers.includes("tiebreak_match")
    ? [
        "points",
        "tiebreak_match",
        ...configuredTiebreakers.filter((criterion) => criterion !== "points" && criterion !== "tiebreak_match"),
      ] satisfies RoundRobinTiebreak[]
    : configuredTiebreakers;
  const labels: Record<RoundRobinTiebreak, string> = {
    points: "Pontos",
    wins: "Número de vitórias",
    head_to_head: "Confronto direto entre os empatados",
    goal_diff: "Saldo",
    score_for: "Pontos feitos",
    score_against: "Pontos sofridos",
    fewest_losses: "Menor número de derrotas",
    win_rate: "Aproveitamento",
    tiebreak_match: "Partida de desempate",
    manual: "Escolha manual",
  };
  const ascending = new Set<RoundRobinTiebreak>(["score_against", "fewest_losses"]);

  const sortGroup = (group: RoundRobinStanding[], criterionIndex: number): RoundRobinStanding[] => {
    if (group.length <= 1) return group;
    if (criterionIndex >= tiebreakers.length) {
      return [...group]
        .sort((left, right) => participantIds.indexOf(left.participantId) - participantIds.indexOf(right.participantId))
        .map((row) => ({ ...row, tiebreakReason: row.tiebreakReason ?? "Ordem inicial" }));
    }

    const criterion = tiebreakers[criterionIndex];
    const values = new Map(group.map((row) => [row.participantId, criterionValue(criterion, row, group)]));
    const sorted = [...group].sort((left, right) => {
      const difference = (values.get(right.participantId) ?? 0) - (values.get(left.participantId) ?? 0);
      return ascending.has(criterion) ? -difference : difference;
    });
    const partitions: RoundRobinStanding[][] = [];
    for (const row of sorted) {
      const current = partitions.at(-1);
      if (!current || values.get(current[0].participantId) !== values.get(row.participantId)) partitions.push([row]);
      else current.push(row);
    }
    if (partitions.length === 1) return sortGroup(group, criterionIndex + 1);
    return partitions.flatMap((partition) => {
      const annotated = partition.map((row) => ({ ...row, tiebreakReason: labels[criterion] }));
      return sortGroup(annotated, criterionIndex + 1);
    });
  };

  const sorted = sortGroup([...rows.values()], 0);
  return sorted.map((row, index) => ({ ...row, position: index + 1 }));
}
