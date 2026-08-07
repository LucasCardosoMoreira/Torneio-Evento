import {
  groupStageCycles,
  type Group,
  type GroupResult,
  type GroupStageConfig,
  type GroupStanding,
} from "./types";
import { computeRoundRobinStandings } from "../roundRobin/standings";
import { DEFAULT_ROUND_ROBIN_CONFIG } from "../roundRobin/types";

/**
 * Standings for one group, sorted best-first.
 *
 * Order: points, goal difference, goals for, head-to-head, wins. Nothing
 * random: what survives all of that keeps the group's member order (which is
 * seed-derived), so the table is stable across reloads.
 */
export function computeGroupStandings(
  group: Group,
  results: GroupResult[],
  config: GroupStageConfig
): GroupStanding[] {
  const decided = results.filter(
    (result) => result.groupIndex === group.index && result.resultType !== "cancelado" &&
      (result.winner !== null || config.allowDraw)
  );
  return computeRoundRobinStandings(
    group.memberIds,
    decided.map((result) => ({
      p0: result.p0,
      p1: result.p1,
      winner: result.winner,
      scoreHome: result.scoreHome,
      scoreAway: result.scoreAway,
      resultType: result.resultType,
      isTiebreaker: result.isTiebreaker,
    })),
    {
      ...DEFAULT_ROUND_ROBIN_CONFIG,
      cycles: groupStageCycles(config),
      pointsWin: config.pointsWin,
      pointsDraw: config.pointsDraw,
      pointsLoss: config.pointsLoss,
      pointsWo: config.pointsWo ?? config.pointsWin,
      allowDraw: config.allowDraw,
      tiebreakers: config.tiebreakers ?? DEFAULT_ROUND_ROBIN_CONFIG.tiebreakers,
      adjustments: config.adjustments,
    }
  ).map((row) => ({ ...row, playerId: row.participantId, groupIndex: group.index }));
}

export function computeAllGroupStandings(
  groups: Group[],
  results: GroupResult[],
  config: GroupStageConfig
): GroupStanding[][] {
  return groups.map((g) => computeGroupStandings(g, results, config));
}

/**
 * Who advances: the top `qualifyPerGroup` of every group, plus the
 * `bestRemaining` best players among those who missed that cut (the classic
 * "melhores terceiros"). The remainder are compared across groups on the same
 * criteria, and only at equal position — comparing a 3rd place against a 4th
 * would be meaningless.
 */
/**
 * A classificação completa da fase de grupos, do 1º ao último.
 *
 * Os classificados vêm primeiro e na mesma ordem que `computeQualified`
 * devolve — quem corta os N primeiros continua recebendo exatamente o mesmo
 * conjunto. A diferença é que os eliminados não somem: eles seguem depois, em
 * ordem de mérito, porque as rotas endereçam por posição e precisam poder
 * dizer "5º ao 8º vai para a repescagem".
 */
export function computeGroupRanking(
  groups: Group[],
  results: GroupResult[],
  config: GroupStageConfig
): string[] {
  const { classificados, demais } = classificarGrupos(groups, results, config);
  return [...classificados, ...demais].map((r) => r.playerId);
}

export function computeQualified(
  groups: Group[],
  results: GroupResult[],
  config: GroupStageConfig
): string[] {
  return classificarGrupos(groups, results, config).classificados.map((r) => r.playerId);
}

function classificarGrupos(
  groups: Group[],
  results: GroupResult[],
  config: GroupStageConfig
): { classificados: GroupStanding[]; demais: GroupStanding[] } {
  const tables = computeAllGroupStandings(groups, results, config);

  const direct: GroupStanding[] = [];
  const rest: GroupStanding[] = [];

  for (const table of tables) {
    table.forEach((row, i) => {
      if (i < config.qualifyPerGroup) direct.push(row);
      else rest.push(row);
    });
  }

  const comparison = config.unequalComparison ?? "win_rate";
  const smallestGroup = Math.min(...tables.map((table) => table.length));
  const comparisonRows = new Map<string, GroupStanding>();
  tables.forEach((table) => {
    const last = table[table.length - 1];
    table.forEach((original) => {
      const row = { ...original };
      if (comparison === "ignore_last" && table.length > smallestGroup && original.playerId !== last.playerId) {
        const ignored = results.filter((result) =>
          result.groupIndex === original.groupIndex &&
          ((result.p0 === original.playerId && result.p1 === last.playerId) ||
            (result.p1 === original.playerId && result.p0 === last.playerId))
        );
        for (const result of ignored) {
          row.played = Math.max(0, row.played - 1);
          const isHome = result.p0 === original.playerId;
          const made = isHome ? result.scoreHome ?? 0 : result.scoreAway ?? 0;
          const conceded = isHome ? result.scoreAway ?? 0 : result.scoreHome ?? 0;
          row.scoreFor -= made;
          row.scoreAgainst -= conceded;
          if (result.winner === null) {
            row.draws = Math.max(0, row.draws - 1);
            row.points -= config.pointsDraw;
          } else if (result.winner === original.playerId) {
            row.wins = Math.max(0, row.wins - 1);
            row.points -= result.resultType === "wo" ? config.pointsWo ?? config.pointsWin : config.pointsWin;
          } else {
            row.losses = Math.max(0, row.losses - 1);
            row.points -= config.pointsLoss;
          }
        }
        row.goalDiff = row.scoreFor - row.scoreAgainst;
        row.winRate = row.played > 0 ? (row.wins / row.played) * 100 : 0;
      }
      comparisonRows.set(`${row.groupIndex}:${row.playerId}`, row);
    });
  });
  const byMerit = (a: GroupStanding, b: GroupStanding) => {
    const meritA = comparisonRows.get(`${a.groupIndex}:${a.playerId}`) ?? a;
    const meritB = comparisonRows.get(`${b.groupIndex}:${b.playerId}`) ?? b;
    if (comparison === "disabled" || comparison === "manual") return a.groupIndex - b.groupIndex;
    if (comparison === "points_per_match") {
      const difference = (meritB.played ? meritB.points / meritB.played : 0) - (meritA.played ? meritA.points / meritA.played : 0);
      if (difference) return difference;
    } else if (comparison === "average_goal_diff") {
      const difference = (meritB.played ? meritB.goalDiff / meritB.played : 0) - (meritA.played ? meritA.goalDiff / meritA.played : 0);
      if (difference) return difference;
    } else {
      const maxPoints = Math.max(1, config.pointsWin, config.pointsDraw, config.pointsLoss);
      const difference = (meritB.played ? meritB.points / (meritB.played * maxPoints) : 0) -
        (meritA.played ? meritA.points / (meritA.played * maxPoints) : 0);
      if (difference) return difference;
    }
    return meritB.goalDiff - meritA.goalDiff || meritB.scoreFor - meritA.scoreFor || meritB.wins - meritA.wins;
  };

  // Seed the next phase strongest-first: group winners lead, then runners-up…
  direct.sort((a, b) => a.position - b.position || byMerit(a, b));

  const extra = rest
    .filter((r) => r.position === config.qualifyPerGroup + 1)
    .sort(byMerit)
    .slice(0, config.bestRemaining);

  const classificados = [...direct, ...extra];
  const jaClassificado = new Set(classificados.map((r) => `${r.groupIndex}:${r.playerId}`));
  const demais = rest
    .filter((r) => !jaClassificado.has(`${r.groupIndex}:${r.playerId}`))
    .sort((a, b) => a.position - b.position || byMerit(a, b));

  return { classificados, demais };
}
