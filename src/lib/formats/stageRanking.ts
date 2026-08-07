import { computeStandings } from "./roundRobinDoubles/standings";
import { computeGroupRanking } from "./groupStage/standings";
import { BYE } from "./doubleElimination/bracket";
import { computeSwissStandings } from "./swiss/standings";
import { computeRoundRobinStandings } from "./roundRobin/standings";
import type { RoundRobinConfig } from "./roundRobin/types";
import type { GroupStageConfig, GroupResult, Group } from "./groupStage/types";
import type { SwissConfig } from "./swiss/types";
import type {
  FormatType,
  FormatConfig,
  MatchRow,
  RoundRobinDoublesConfig,
  StageGeneratedData,
} from "../supabase/types";

export interface StagePodiumIds {
  champion: string | null;
  runnerUp: string | null;
  third: string | null;
  sharedThird: string[];
}

export function computeStagePodium(
  formatType: FormatType,
  matches: MatchRow[],
  config: FormatConfig,
  generatedData?: StageGeneratedData | null
): StagePodiumIds {
  if (formatType === "single_elimination") {
    const mainFinal = [...matches]
      .filter((match) => match.external_id !== "TERCEIRO-LUGAR" && match.position === 1)
      .sort((a, b) => b.round - a.round)[0];
    const finalPair = mainFinal?.participants as { p0?: string | null; p1?: string | null } | undefined;
    const champion = mainFinal?.winner ?? null;
    const runnerUp = champion && finalPair
      ? [finalPair.p0, finalPair.p1].find((id) => id && id !== champion) ?? null
      : null;
    const thirdMatch = matches.find((match) => match.external_id === "TERCEIRO-LUGAR");
    const configuredRule = (config as import("../supabase/types").EliminationConfig).thirdPlace;
    // Configuração ausente é comum em fases antigas. A presença da partida
    // distingue um torneio novo (3º ativo por padrão) de uma chave histórica que
    // foi gerada antes dessa regra e não pode ganhar uma partida retroativamente.
    const rule = configuredRule ?? (thirdMatch ? "match" : "none");
    if (rule === "match") {
      return { champion, runnerUp, third: thirdMatch?.winner ?? null, sharedThird: [] };
    }
    const semifinalRound = mainFinal ? mainFinal.round - 1 : -1;
    const semifinalLosers = matches
      .filter((match) => match.round === semifinalRound && match.external_id !== "TERCEIRO-LUGAR" && match.winner)
      .flatMap((match) => {
        const pair = match.participants as { p0: string | null; p1: string | null };
        return [pair.p0, pair.p1].filter((id): id is string => Boolean(id) && id !== match.winner);
      });
    if (rule === "shared") {
      return { champion, runnerUp, third: semifinalLosers[0] ?? null, sharedThird: semifinalLosers };
    }
    if (rule === "previous_campaign") {
      const wins = new Map<string, number>();
      matches.filter((match) => match.round < semifinalRound).forEach((match) => {
        if (match.winner) wins.set(match.winner, (wins.get(match.winner) ?? 0) + 1);
      });
      const third = [...semifinalLosers].sort((a, b) => (wins.get(b) ?? 0) - (wins.get(a) ?? 0))[0] ?? null;
      return { champion, runnerUp, third, sharedThird: [] };
    }
    return { champion, runnerUp, third: null, sharedThird: [] };
  }
  const ranking = computeFinalRanking(formatType, matches, config, generatedData);
  return {
    champion: ranking[0] ?? null,
    runnerUp: ranking[1] ?? null,
    third: ranking[2] ?? null,
    sharedThird: [],
  };
}

/**
 * Produces the final ranking of a completed stage as an ordered list of
 * player ids (best first). This is what feeds seeding into the next stage.
 *
 * - round_robin_doubles: ordered by accumulated points (the standings).
 * - single/double elimination: best-effort ordering by how far each player
 *   advanced — a player's "depth" is the highest round they won, with the
 *   number of matches won as tiebreak. The champion (won the last match)
 *   naturally lands on top. This is exact for the champion/finalist and a
 *   reasonable ordering for the rest.
 */
export function computeFinalRanking(
  formatType: FormatType,
  matches: MatchRow[],
  config: FormatConfig,
  generatedData?: StageGeneratedData | null
): string[] {
  if (formatType === "group_stage") {
    const groups = generatedData?.groups ?? [];
    if (groups.length === 0) return [];
    // Classificação inteira, não só os classificados: as rotas endereçam por
    // posição e precisam enxergar quem caiu ("5º ao 8º vai para a repescagem").
    // Os classificados continuam na frente, então cortar os N primeiros dá o
    // mesmo resultado de antes.
    return computeGroupRanking(groups, matchRowsToGroupResults(matches), config as GroupStageConfig);
  }

  if (formatType === "swiss") {
    const entrants = swissEntrantsFromMatches(matches);
    const results = matches.map((m) => {
      const p = m.participants as { p0: string; p1: string | null };
      return { round: m.round, p0: p.p0, p1: p.p1, winner: m.winner };
    });
    return computeSwissStandings(entrants, results, config as SwissConfig).map((s) => s.playerId);
  }

  if (formatType === "round_robin_doubles") {
    const results = matches.filter((m) => m.state === "done").map((m) => {
      const p = m.participants as { teamA: [string, string]; teamB: [string, string] };
      return {
        teamA: p.teamA,
        teamB: p.teamB,
        winner: (m.winner as "teamA" | "teamB" | null) ?? null,
        resultType: m.result_type,
        scoreHome: m.score_data?.home,
        scoreAway: m.score_data?.away,
        isTiebreaker: Boolean((m.format_data as { isTiebreaker?: boolean }).isTiebreaker),
      };
    });
    return computeStandings(results, config as RoundRobinDoublesConfig).map((s) => s.playerId);
  }

  if (formatType === "round_robin" || formatType === "fixed_doubles") {
    const done = matches.filter((match) => match.state === "done");
    const participantIds = [...new Set(matches.flatMap((match) => {
      const pair = match.participants as { p0?: string; p1?: string };
      return [pair.p0, pair.p1].filter((id): id is string => Boolean(id));
    }))];
    const results = done.map((match) => {
      const pair = match.participants as { p0: string; p1: string };
      return {
        p0: pair.p0,
        p1: pair.p1,
        winner: match.winner,
        scoreHome: match.score_data?.home,
        scoreAway: match.score_data?.away,
        resultType: match.result_type,
        isTiebreaker: Boolean((match.format_data as { isTiebreaker?: boolean }).isTiebreaker),
      };
    });
    const ranking = computeRoundRobinStandings(
      participantIds,
      results,
      config as Partial<RoundRobinConfig>
    ).map((standing) => standing.participantId);
    if (formatType === "round_robin") return ranking;

    const membersByTeam = new Map<string, string[]>();
    for (const match of matches) {
      const pair = match.participants as {
        p0: string; p1: string; team0?: string[]; team1?: string[];
      };
      if (pair.team0) membersByTeam.set(pair.p0, pair.team0);
      if (pair.team1) membersByTeam.set(pair.p1, pair.team1);
    }
    return ranking.flatMap((teamId) => membersByTeam.get(teamId) ?? []);
  }

  if (formatType === "double_elimination") {
    return rankDoubleElimination(matches);
  }

  // Single elimination: a numeração das rodadas é global e crescente, então a
  // "vitória mais profunda" ordena bem — o campeão venceu a última rodada.
  const deepestWin: Record<string, number> = {};
  const winCount: Record<string, number> = {};
  const seen = new Set<string>();

  for (const m of matches) {
    const p = m.participants as { p0: string | null; p1: string | null };
    for (const id of [p.p0, p.p1]) {
      // BYE é o adversário imaginário de quem tem folga, não um participante.
      // Sem este filtro ele entra na classificação e empurra todo mundo abaixo
      // dele uma posição para baixo — e chega a ocupar vaga na fase seguinte.
      if (id && id !== BYE) seen.add(id);
    }
    if (m.winner) {
      deepestWin[m.winner] = Math.max(deepestWin[m.winner] ?? 0, m.round);
      winCount[m.winner] = (winCount[m.winner] ?? 0) + 1;
    }
  }

  const ranking = [...seen].sort(
    (a, b) => (deepestWin[b] ?? 0) - (deepestWin[a] ?? 0) || (winCount[b] ?? 0) - (winCount[a] ?? 0)
  );
  const podium = computeStagePodium(formatType, matches, config, generatedData);
  if (!podium.champion || !podium.runnerUp) return ranking;
  const officialTop = [podium.champion, podium.runnerUp, podium.third].filter(
    (id): id is string => Boolean(id)
  );
  return [...officialTop, ...ranking.filter((id) => !officialTop.includes(id))];
}

/**
 * Classificação da chave dupla (mata-mata duplo).
 *
 * A heurística de "vitória mais profunda" NÃO serve aqui: as rodadas das três
 * chaves (vencedores, repescagem, grande final) não compartilham numeração, e a
 * repescagem chega a rodadas altas — então quem venceu na repescagem ficava
 * acima do campeão da grande final (rodada 2). A ordem correta vem da estrutura:
 *
 * - 1º: vencedor da grande final decisiva (GF-M2 quando houve reset; senão GF-M1);
 * - 2º: o outro finalista (perdeu a grande final decisiva);
 * - 3º em diante: quem foi eliminado na repescagem, da rodada MAIS ALTA para a
 *   mais baixa (quem caiu mais tarde chegou mais longe). Empates de rodada saem
 *   pela ordem da partida.
 *
 * Num torneio concluído isso cobre todo mundo: só o campeão e o vice não perdem
 * na repescagem. Os que sobram (torneio em andamento) entram por profundidade.
 */
function rankDoubleElimination(matches: MatchRow[]): string[] {
  const sectionOf = (m: MatchRow) =>
    (m.format_data as { bracketSection?: string }).bracketSection ?? "winners";
  const loserOf = (m: MatchRow): string | null => {
    if (!m.winner) return null;
    const p = m.participants as { p0: string | null; p1: string | null };
    return [p.p0, p.p1].find((id) => id && id !== BYE && id !== m.winner) ?? null;
  };

  const ranked: string[] = [];
  const placed = new Set<string>();
  const place = (id: string | null | undefined) => {
    if (id && id !== BYE && !placed.has(id)) {
      placed.add(id);
      ranked.push(id);
    }
  };

  // Grande final decisiva: a de maior rodada que já terminou (GF-M2 no reset).
  const gfDecisiva = matches
    .filter((m) => sectionOf(m) === "grandFinal" && m.state === "done" && m.winner)
    .sort((a, b) => b.round - a.round)[0];
  if (gfDecisiva) {
    const champion = gfDecisiva.winner!;
    const pair = gfDecisiva.participants as { p0: string | null; p1: string | null };
    place(champion);
    place([pair.p0, pair.p1].find((id) => id && id !== champion) ?? null);
  }

  // Eliminados na repescagem, da rodada mais alta para a mais baixa.
  const perdedoresLB = matches
    .filter((m) => sectionOf(m) === "losers" && m.winner)
    .map((m) => ({ id: loserOf(m), round: m.round, position: m.position }))
    .filter((x): x is { id: string; round: number; position: number } => Boolean(x.id))
    .sort((a, b) => b.round - a.round || a.position - b.position);
  for (const item of perdedoresLB) place(item.id);

  // Sobra (torneio em andamento): completa a lista por profundidade, para o
  // seeding/rotas nunca perderem um participante.
  const restantes = new Set<string>();
  const deepest: Record<string, number> = {};
  for (const m of matches) {
    const p = m.participants as { p0: string | null; p1: string | null };
    for (const id of [p.p0, p.p1]) if (id && id !== BYE) restantes.add(id);
    if (m.winner) deepest[m.winner] = Math.max(deepest[m.winner] ?? 0, m.round);
  }
  for (const id of [...restantes].sort((a, b) => (deepest[b] ?? 0) - (deepest[a] ?? 0))) {
    place(id);
  }

  return ranked;
}

/** Reads persisted group-stage rows back into the results the engine expects. */
export function matchRowsToGroupResults(matches: MatchRow[]): GroupResult[] {
  return matches.filter((match) => match.state === "done").map((m) => {
    const p = m.participants as { p0: string; p1: string };
    const fd = m.format_data as { groupIndex?: number };
    return {
      groupIndex: fd.groupIndex ?? 0,
      p0: p.p0,
      p1: p.p1,
      winner: m.winner,
      scoreHome: m.score_data?.home,
      scoreAway: m.score_data?.away,
      resultType: m.result_type,
      isTiebreaker: Boolean((m.format_data as { isTiebreaker?: boolean }).isTiebreaker),
    };
  });
}

/**
 * Recovers the Swiss field from its own matches. Seed order is round 1's
 * pairing order, which is exactly the order the stage was generated with.
 */
function swissEntrantsFromMatches(matches: MatchRow[]): { id: string; seed: number }[] {
  const seen: string[] = [];
  for (const m of [...matches].sort((a, b) => a.round - b.round || a.position - b.position)) {
    const p = m.participants as { p0: string; p1: string | null };
    for (const id of [p.p0, p.p1]) {
      if (id && !seen.includes(id)) seen.push(id);
    }
  }
  return seen.map((id, i) => ({ id, seed: i + 1 }));
}

/** Group membership of a stage, as drawn when it was generated. */
export function stageGroups(generatedData?: StageGeneratedData | null): Group[] {
  return generatedData?.groups ?? [];
}

/**
 * Whether every playable match in a stage has a recorded result (byes don't
 * need one). Used to know when a stage can hand off to the next.
 */
export function isStageComplete(matches: MatchRow[]): boolean {
  if (matches.length === 0) return false;
  return matches.every((m) => {
    const isBye = Boolean((m.format_data as { isBye?: boolean })?.isBye);
    return isBye || m.state === "done";
  });
}
