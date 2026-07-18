import type { SwissConfig, SwissEntrant, SwissResult, SwissStanding, SwissTiebreak } from "./types";
import { applyStandingAdjustments } from "../adjustments";

function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

/** Every pair that has already met — used to keep pairings from repeating. */
export function playedPairs(results: SwissResult[]): Set<string> {
  const played = new Set<string>();
  for (const r of results) {
    if (r.p1) played.add(pairKey(r.p0, r.p1));
  }
  return played;
}

/**
 * Standings for a Swiss stage, sorted best-first.
 *
 * Order: points, then Buchholz, then Buchholz cut-1, then Sonneborn-Berger,
 * then head-to-head between the tied players, then wins, then seed. Seed is
 * last so the order is always total and deterministic — two players never
 * come out in an arbitrary order.
 *
 * Only decided results count; a round still being played simply does not
 * contribute yet.
 */
export function computeSwissStandings(
  entrants: SwissEntrant[],
  results: SwissResult[],
  config: SwissConfig
): SwissStanding[] {
  const rows = new Map<string, SwissStanding>(
    entrants.map((e) => [
      e.id,
      {
        playerId: e.id,
        seed: e.seed,
        points: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        byes: 0,
        opponents: [],
        buchholz: 0,
        buchholzCut1: 0,
        sonnebornBerger: 0,
        scoreFor: 0,
        scoreAgainst: 0,
        goalDiff: 0,
        opponentAverage: 0,
      },
    ])
  );

  const decided = results.filter((r) => r.p1 === null || r.winner !== null || config.allowDraw);

  for (const r of decided) {
    const home = rows.get(r.p0);
    if (!home) continue;

    if (r.p1 === null) {
      home.points += config.pointsBye;
      home.byes += 1;
      continue;
    }

    const away = rows.get(r.p1);
    if (!away) continue;

    home.opponents.push(r.p1);
    away.opponents.push(r.p0);
    home.scoreFor += r.scoreHome ?? 0;
    home.scoreAgainst += r.scoreAway ?? 0;
    away.scoreFor += r.scoreAway ?? 0;
    away.scoreAgainst += r.scoreHome ?? 0;

    if (r.winner === null) {
      home.points += config.pointsDraw;
      away.points += config.pointsDraw;
      home.draws += 1;
      away.draws += 1;
    } else {
      const winner = r.winner === r.p0 ? home : away;
      const loser = r.winner === r.p0 ? away : home;
      winner.points += config.pointsWin;
      winner.wins += 1;
      loser.points += config.pointsLoss;
      loser.losses += 1;
    }
  }

  applyStandingAdjustments(rows, config.adjustments);

  // Tiebreaks depend on final opponent scores, so they need a second pass.
  const pointsOf = (id: string) => rows.get(id)?.points ?? 0;

  for (const row of rows.values()) {
    const oppScores = row.opponents.map(pointsOf);
    row.buchholz = oppScores.reduce((a, b) => a + b, 0);
    row.buchholzCut1 =
      oppScores.length > 0
        ? row.buchholz - (config.buchholzCutMode === "highest" ? Math.max(...oppScores) : Math.min(...oppScores))
        : 0;
    row.opponentAverage = oppScores.length > 0 ? row.buchholz / oppScores.length : 0;
    row.goalDiff = row.scoreFor - row.scoreAgainst;

    row.sonnebornBerger = decided.reduce((sum, r) => {
      if (r.p1 === null) return sum;
      const isHome = r.p0 === row.playerId;
      const isAway = r.p1 === row.playerId;
      if (!isHome && !isAway) return sum;
      const opponentId = isHome ? r.p1 : r.p0;
      if (r.winner === null) return sum + pointsOf(opponentId) / 2;
      if (r.winner === row.playerId) return sum + pointsOf(opponentId);
      return sum;
    }, 0);
  }

  const headToHead = (a: SwissStanding, b: SwissStanding): number => {
    const direct = decided.find(
      (r) =>
        r.p1 !== null &&
        ((r.p0 === a.playerId && r.p1 === b.playerId) ||
          (r.p0 === b.playerId && r.p1 === a.playerId))
    );
    if (!direct || direct.winner === null) return 0;
    return direct.winner === a.playerId ? -1 : 1;
  };

  const configured = config.tiebreakers?.length
    ? config.tiebreakers
    : ["points", "buchholz", "buchholz_cut", "sonneborn_berger", "head_to_head", "wins", "seed"] as SwissTiebreak[];
  const compareCriterion = (criterion: SwissTiebreak, a: SwissStanding, b: SwissStanding) => {
    switch (criterion) {
      case "points": return b.points - a.points;
      case "buchholz": return b.buchholz - a.buchholz;
      case "buchholz_cut": return b.buchholzCut1 - a.buchholzCut1;
      case "sonneborn_berger": return b.sonnebornBerger - a.sonnebornBerger;
      case "head_to_head": return headToHead(a, b);
      case "wins": return b.wins - a.wins;
      case "goal_diff": return b.goalDiff - a.goalDiff;
      case "score_for": return b.scoreFor - a.scoreFor;
      case "opponent_average": return b.opponentAverage - a.opponentAverage;
      case "seed": return a.seed - b.seed;
      case "manual": return 0;
    }
  };
  const ordered = [...rows.values()].sort((a, b) => {
    for (const criterion of configured) {
      const difference = compareCriterion(criterion, a, b);
      if (difference !== 0) return difference;
    }
    return a.seed - b.seed;
  });
  const labels: Record<SwissTiebreak, string> = {
    points: "Pontos", buchholz: "Buchholz", buchholz_cut: "Buchholz cortado",
    sonneborn_berger: "Sonneborn-Berger", head_to_head: "Confronto direto",
    wins: "Número de vitórias", goal_diff: "Saldo", score_for: "Pontos feitos",
    opponent_average: "Força média dos adversários", seed: "Cabeça de chave inicial",
    manual: "Escolha manual",
  };
  ordered.forEach((row, index) => {
    if (index === 0) return;
    const previous = ordered[index - 1];
    const used = configured.find((criterion) => compareCriterion(criterion, previous, row) !== 0);
    row.tiebreakReason = used ? labels[used] : "Cabeça de chave inicial";
  });
  return ordered;
}
