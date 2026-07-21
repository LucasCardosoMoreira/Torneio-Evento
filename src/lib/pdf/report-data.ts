import { computeStandings } from "../formats/roundRobinDoubles/standings";
import { computeGroupStandings } from "../formats/groupStage/standings";
import { computeSwissStandings } from "../formats/swiss/standings";
import { computeStagePodium, matchRowsToGroupResults } from "../formats/stageRanking";
import { classificacaoGeralDoTorneio } from "../formats/classificacaoGeral";
import { matchRowsToSwissResults } from "../formats";
import type { Rota } from "../routing/types";
import type { GroupStageConfig } from "../formats/groupStage/types";
import type { SwissConfig } from "../formats/swiss/types";
import type {
  GamePoolRow,
  MatchRow,
  PlayerRow,
  RoundRobinDoublesConfig,
  StageRow,
  TournamentRow,
} from "../supabase/types";

export interface ReportStandingRow {
  position: number;
  name: string;
  points: number;
  wins: number;
  losses: number;
  extra?: string;
}

export interface ReportMatch {
  externalId: string;
  round: number;
  position: number;
  label: string;
  game: string | null;
  score: string | null;
  winner: string | null;
  group?: string;
  participantA: string;
  participantB: string;
  participantASeed: number | null;
  participantBSeed: number | null;
  scoreHome: number | null;
  scoreAway: number | null;
  state: MatchRow["state"];
  section?: "winners" | "losers" | "grandFinal";
  isBye: boolean;
  isThirdPlace: boolean;
  nextMatchId: string | null;
}

export interface ReportStage {
  name: string;
  formatLabel: string;
  status: string;
  isElimination: boolean;
  tables: { title: string; rows: ReportStandingRow[] }[];
  matches: ReportMatch[];
}

export interface ReportStats {
  totalMatches: number;
  playedMatches: number;
  /** Partidas concluídas com um vencedor (fora empates e W.O.). */
  decidedMatches: number;
  draws: number;
  walkovers: number;
  totalPlayers: number;
  totalStages: number;
  /** Total de jogos disputados, contando cada round das séries. */
  totalGamesPlayed: number;
  /** Quantos títulos diferentes do catálogo entraram em quadra. */
  distinctGamesPlayed: number;
  /** Soma de todos os pontos marcados no torneio. */
  totalPoints: number;
  mostUsedGame: string | null;
  topWinner: string | null;
  biggestScore: string | null;
}

/** Uma linha da tabela "jogos mais disputados". */
export interface ReportGameUsage {
  name: string;
  count: number;
}

/** Uma linha do ranking de vitórias. */
export interface ReportWinnerRow {
  name: string;
  wins: number;
}

/** Estatística de um jogador somando TODAS as fases do torneio. */
export interface ReportPlayerStat {
  name: string;
  avatar: string | null;
  /** Partidas disputadas (concluídas, fora folgas). */
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  /** Pontos a favor (soma dos placares). */
  pointsFor: number;
  /** Pontos contra. */
  pointsAgainst: number;
  /** Saldo = a favor − contra. */
  diff: number;
}

export interface ReportPlayer {
  name: string;
  /** Data URI da foto, ou null. Ver o comentário de `avatarByPlayerId`. */
  avatar: string | null;
}

/** Uma linha da classificação geral: posição no torneio inteiro. */
export interface ReportOverallRow {
  position: number;
  name: string;
  avatar: string | null;
  /** Até onde o jogador chegou — a fase mais avançada que disputou. */
  stageName: string;
}

export interface ReportData {
  tournamentName: string;
  status: string;
  generatedAt: string;
  stages: ReportStage[];
  players: ReportPlayer[];
  games: string[];
  /** Classificação geral combinando todas as fases (vazia sem resultados). */
  overall: ReportOverallRow[];
  /** Jogos mais disputados, do mais usado ao menos usado. */
  gameUsage: ReportGameUsage[];
  /** Ranking de vitórias (até os 6 primeiros). */
  topWinners: ReportWinnerRow[];
  /** Estatística por jogador combinando todas as fases. */
  playerStats: ReportPlayerStat[];
  champion: string | null;
  championAvatar: string | null;
  runnerUp: string | null;
  runnerUpAvatar: string | null;
  third: string | null;
  thirdAvatar: string | null;
  stats: ReportStats;
}

const FORMAT_LABELS: Record<string, string> = {
  round_robin_doubles: "Duplas rotativas",
  fixed_doubles: "Duplas fixas em pontos corridos",
  round_robin: "Pontos corridos",
  single_elimination: "Mata-mata simples",
  double_elimination: "Mata-mata duplo",
  group_stage: "Fase de grupos",
  swiss: "Sistema suíço",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Rascunho",
  in_progress: "Em andamento",
  completed: "Concluído",
  pending: "Não iniciada",
};

/**
 * Turns the raw rows into everything the PDF prints.
 *
 * Deliberately does all the computing here rather than in the document: the
 * PDF stays a dumb renderer, and the standings it prints come from the exact
 * same engines the screen uses, so a report can never disagree with the app.
 */
export function buildReportData(
  tournament: TournamentRow,
  stages: StageRow[],
  players: PlayerRow[],
  matches: MatchRow[],
  games: GamePoolRow[],
  /**
   * Foto de cada jogador **já embutida como data URI**, indexada pelo id do
   * jogador no torneio.
   *
   * Tem de vir pronta, e não como URL: o PDF é montado no servidor e o
   * @react-pdf busca sozinho qualquer endereço que receba em <Image src>.
   * Quem baixa a foto é a rota, de um endereço que ela mesma constrói — aqui
   * chegam só bytes.
   */
  avatarByPlayerId: Record<string, string> = {},
  /**
   * Rotas entre as fases: dizem a ordem REAL de disputa para a classificação
   * geral (uma repescagem pode vir "fora" da numeração). Sem elas, vale a
   * numeração das fases — o correto para torneios criados antes das rotas.
   */
  rotas: Rota[] = []
): ReportData {
  const nameById = Object.fromEntries(players.map((p) => [p.id, p.name]));
  const seedById = Object.fromEntries(players.map((p) => [p.id, p.seed]));
  const gameNameById = Object.fromEntries(games.map((g) => [g.id, g.name]));
  const nameOf = (id: string | null) => (id ? nameById[id] ?? "-" : "-");
  const participantNameOf = (id: string | null) =>
    id ? nameById[id] ?? "Participante desconhecido" : "Aguardando definição";
  const gameIdsOf = (match: MatchRow) => {
    const detailedIds = (match.score_details ?? [])
      .map((detail) => detail.gameId)
      .filter((gameId): gameId is string => Boolean(gameId));
    return detailedIds.length > 0
      ? detailedIds
      : match.game_id ? [match.game_id] : [];
  };
  const gamesOf = (match: MatchRow) => {
    const detailedGames = (match.score_details ?? [])
      .map((detail, index) => {
        if (!detail.gameId) return null;
        const label = detail.label.trim() || `Jogo ${index + 1}`;
        return `${label}: ${gameNameById[detail.gameId] ?? "Jogo removido do torneio"}`;
      })
      .filter((description): description is string => Boolean(description));
    if (detailedGames.length > 0) return detailedGames.join("\n");
    return match.game_id ? gameNameById[match.game_id] ?? "Jogo removido do torneio" : null;
  };

  const reportStages: ReportStage[] = stages.map((stage) => {
    const stageMatches = matches
      .filter((m) => m.stage_id === stage.id)
      .sort((a, b) => a.round - b.round || a.position - b.position);

    const tables: ReportStage["tables"] = [];

    if (stage.format_type === "round_robin_doubles") {
      const config = stage.format_config as RoundRobinDoublesConfig;
      const standings = computeStandings(
        stageMatches.filter((m) => m.state === "done").map((m) => {
          const p = m.participants as { teamA: [string, string]; teamB: [string, string] };
          return {
            teamA: p.teamA,
            teamB: p.teamB,
            winner: (m.winner as "teamA" | "teamB" | null) ?? null,
            resultType: m.result_type,
            scoreHome: m.score_data?.home,
            scoreAway: m.score_data?.away,
          };
        }),
        config
      );
      tables.push({
        title: "Classificação",
        rows: standings.map((s, i) => ({
          position: i + 1,
          name: nameOf(s.playerId),
          points: s.points,
          wins: s.wins,
          losses: s.losses,
        })),
      });
    }

    if (stage.format_type === "group_stage") {
      const config = stage.format_config as GroupStageConfig;
      const results = matchRowsToGroupResults(stageMatches);
      for (const group of stage.generated_data?.groups ?? []) {
        const table = computeGroupStandings(group, results, config);
        tables.push({
          title: group.name,
          rows: table.map((r) => ({
            position: r.position,
            name: nameOf(r.playerId),
            points: r.points,
            wins: r.wins,
            losses: r.losses,
            extra: `SG ${r.goalDiff > 0 ? "+" : ""}${r.goalDiff}`,
          })),
        });
      }
    }

    if (stage.format_type === "swiss") {
      const config = stage.format_config as SwissConfig;
      const results = matchRowsToSwissResults(stageMatches);
      const entrants = [
        ...new Set(
          stageMatches.flatMap((m) => {
            const p = m.participants as { p0: string; p1: string | null };
            return p.p1 ? [p.p0, p.p1] : [p.p0];
          })
        ),
      ].map((id, i) => ({ id, seed: i + 1 }));
      const standings = computeSwissStandings(entrants, results, config);
      tables.push({
        title: "Classificação",
        rows: standings.map((s, i) => ({
          position: i + 1,
          name: nameOf(s.playerId),
          points: s.points,
          wins: s.wins,
          losses: s.losses,
          extra: `BH ${s.buchholz}`,
        })),
      });
    }

    const isRoundRobin = stage.format_type === "round_robin_doubles";

    const isElimination =
      stage.format_type === "single_elimination" || stage.format_type === "double_elimination";

    const reportMatches: ReportMatch[] = stageMatches.map((m) => {
      const isBye = Boolean((m.format_data as { isBye?: boolean })?.isBye);
      let label: string;
      let winner: string | null = null;
      let participantA = "Aguardando definição";
      let participantB = "Aguardando definição";
      let participantASeed: number | null = null;
      let participantBSeed: number | null = null;

      if (isRoundRobin) {
        const p = m.participants as { teamA: [string, string]; teamB: [string, string] };
        participantA = p.teamA.map(nameOf).join(" + ");
        participantB = p.teamB.map(nameOf).join(" + ");
        label = `${participantA}  x  ${participantB}`;
        if (m.winner) {
          const team = m.winner === "teamA" ? p.teamA : p.teamB;
          winner = team.map(nameOf).join(" + ");
        }
      } else {
        const p = m.participants as { p0: string | null; p1: string | null };
        participantA = participantNameOf(p.p0);
        participantB = participantNameOf(p.p1);
        participantASeed = p.p0 ? seedById[p.p0] ?? null : null;
        participantBSeed = p.p1 ? seedById[p.p1] ?? null : null;
        label = isBye ? `${participantA} (folga)` : `${participantA}  x  ${participantB}`;
        winner = m.winner ? nameOf(m.winner) : null;
      }

      const groupIndex = (m.format_data as { groupIndex?: number })?.groupIndex;
      const group =
        groupIndex !== undefined
          ? stage.generated_data?.groups?.find((g) => g.index === groupIndex)?.name
          : undefined;

      return {
        externalId: m.external_id,
        round: m.round,
        position: m.position,
        label,
        game: gamesOf(m),
        score: m.score_data?.display ?? null,
        winner,
        group,
        participantA,
        participantB,
        participantASeed,
        participantBSeed,
        scoreHome: m.score_data?.home ?? null,
        scoreAway: m.score_data?.away ?? null,
        state: m.state,
        section: isElimination
          ? ((m.format_data as { bracketSection?: "winners" | "losers" | "grandFinal" })
              .bracketSection ?? "winners")
          : undefined,
        isBye,
        isThirdPlace: Boolean((m.format_data as { thirdPlace?: boolean }).thirdPlace),
        nextMatchId:
          (m.format_data as { nextMatchId?: string | null }).nextMatchId ??
          (m.format_data as { winnerNextMatchId?: string | null }).winnerNextMatchId ??
          null,
      };
    });

    return {
      name: stage.name,
      formatLabel: FORMAT_LABELS[stage.format_type] ?? stage.format_type,
      status: STATUS_LABELS[stage.status] ?? stage.status,
      isElimination,
      tables,
      matches: reportMatches,
    };
  });

  // Podium comes from the last stage that has any result at all — a partial
  // report simply has no champion yet.
  const lastPlayed = [...stages]
    .reverse()
    .find((s) => matches.some((m) => m.stage_id === s.id && m.state === "done"));

  let champion: string | null = null;
  let runnerUp: string | null = null;
  let third: string | null = null;
  let championAvatar: string | null = null;
  let runnerUpAvatar: string | null = null;
  let thirdAvatar: string | null = null;

  if (lastPlayed && tournament.status === "completed") {
    const podium = computeStagePodium(
      lastPlayed.format_type,
      matches.filter((m) => m.stage_id === lastPlayed.id),
      lastPlayed.format_config,
      lastPlayed.generated_data
    );
    const fotoDe = (id: string | null) => (id ? avatarByPlayerId[id] ?? null : null);
    champion = podium.champion ? nameOf(podium.champion) : null;
    championAvatar = fotoDe(podium.champion);
    runnerUp = podium.runnerUp ? nameOf(podium.runnerUp) : null;
    runnerUpAvatar = fotoDe(podium.runnerUp);
    if (podium.sharedThird.length > 1) {
      // Terceiro lugar compartilhado: são duas pessoas numa linha só, então
      // não há uma foto que represente a frase.
      third = `${podium.sharedThird.map(nameOf).join(" e ")} (compartilhado)`;
    } else {
      third = podium.third ? nameOf(podium.third) : null;
      thirdAvatar = fotoDe(podium.third);
    }
  }

  const isBye = (m: MatchRow) => Boolean((m.format_data as { isBye?: boolean }).isBye);
  const doneMatches = matches.filter((m) => m.state === "done" && !isBye(m));

  // Uso dos jogos: conta cada round das séries e só o que foi realmente jogado.
  const gameUses = new Map<string, number>();
  let totalGamesPlayed = 0;
  for (const m of doneMatches) {
    for (const gameId of gameIdsOf(m)) {
      const name = gameNameById[gameId];
      if (!name) continue;
      gameUses.set(name, (gameUses.get(name) ?? 0) + 1);
      totalGamesPlayed++;
    }
  }
  const gameUsage: ReportGameUsage[] = [...gameUses.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const mostUsedGame = gameUsage[0]?.name ?? null;

  const winCounts = new Map<string, number>();
  for (const m of doneMatches) {
    if (!m.winner) continue;
    // Team wins are credited per player; individual wins to the player.
    const p = m.participants as {
      teamA?: [string, string];
      teamB?: [string, string];
      p0?: string | null;
    };
    if (p.teamA && p.teamB) {
      const team = m.winner === "teamA" ? p.teamA : p.teamB;
      for (const id of team) winCounts.set(id, (winCounts.get(id) ?? 0) + 1);
    } else {
      winCounts.set(m.winner, (winCounts.get(m.winner) ?? 0) + 1);
    }
  }
  const topWinners: ReportWinnerRow[] = [...winCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id, wins]) => ({ name: nameOf(id), wins }));
  const topWinner = topWinners[0] ? `${topWinners[0].name} (${topWinners[0].wins})` : null;

  const scored = doneMatches.filter((m) => m.score_data);
  const biggest = [...scored].sort(
    (a, b) =>
      Math.abs(b.score_data!.home - b.score_data!.away) -
      Math.abs(a.score_data!.home - a.score_data!.away)
  )[0];
  const totalPoints = scored.reduce(
    (sum, m) => sum + (m.score_data!.home ?? 0) + (m.score_data!.away ?? 0),
    0
  );

  const draws = doneMatches.filter((m) => m.result_type === "empate").length;
  const walkovers = doneMatches.filter((m) => m.result_type === "wo").length;
  const decidedMatches = doneMatches.filter((m) => m.winner && m.result_type !== "wo").length;

  /*
   * Estatística por jogador somando TODAS as fases. Cada partida concluída
   * rende, para cada participante, +1 jogo, o resultado (V/E/D) e os pontos
   * a favor/contra. Duplas creditam os dois integrantes do time; individual,
   * o próprio jogador. É o "raio-x" do torneio inteiro num lugar só.
   */
  const stageFormatById = Object.fromEntries(stages.map((s) => [s.id, s.format_type]));
  type Agg = { matches: number; wins: number; draws: number; losses: number; pointsFor: number; pointsAgainst: number };
  const perPlayer = new Map<string, Agg>();
  const aggOf = (id: string): Agg => {
    let agg = perPlayer.get(id);
    if (!agg) {
      agg = { matches: 0, wins: 0, draws: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 };
      perPlayer.set(id, agg);
    }
    return agg;
  };

  for (const m of doneMatches) {
    const format = stageFormatById[m.stage_id];
    let homeIds: string[];
    let awayIds: string[];
    let winnerSide: "home" | "away" | null;

    if (format === "round_robin_doubles") {
      const p = m.participants as { teamA?: string[]; teamB?: string[] };
      homeIds = p.teamA ?? [];
      awayIds = p.teamB ?? [];
      winnerSide = m.winner === "teamA" ? "home" : m.winner === "teamB" ? "away" : null;
    } else {
      const p = m.participants as { p0?: string | null; p1?: string | null; team0?: string[]; team1?: string[] };
      homeIds = p.team0?.length ? p.team0 : p.p0 ? [p.p0] : [];
      awayIds = p.team1?.length ? p.team1 : p.p1 ? [p.p1] : [];
      winnerSide = m.winner && m.winner === p.p0 ? "home" : m.winner && m.winner === p.p1 ? "away" : null;
    }
    if (homeIds.length === 0 || awayIds.length === 0) continue; // folga/bye

    const homeScore = m.score_data?.home ?? 0;
    const awayScore = m.score_data?.away ?? 0;
    const empate = m.result_type === "empate" || (!m.winner && winnerSide === null);

    for (const id of homeIds) {
      const agg = aggOf(id);
      agg.matches++;
      agg.pointsFor += homeScore;
      agg.pointsAgainst += awayScore;
      if (empate) agg.draws++;
      else if (winnerSide === "home") agg.wins++;
      else agg.losses++;
    }
    for (const id of awayIds) {
      const agg = aggOf(id);
      agg.matches++;
      agg.pointsFor += awayScore;
      agg.pointsAgainst += homeScore;
      if (empate) agg.draws++;
      else if (winnerSide === "away") agg.wins++;
      else agg.losses++;
    }
  }

  const playerStats: ReportPlayerStat[] = [...perPlayer.entries()]
    .map(([id, agg]) => ({
      name: nameOf(id),
      avatar: avatarByPlayerId[id] ?? null,
      matches: agg.matches,
      wins: agg.wins,
      draws: agg.draws,
      losses: agg.losses,
      pointsFor: agg.pointsFor,
      pointsAgainst: agg.pointsAgainst,
      diff: agg.pointsFor - agg.pointsAgainst,
    }))
    .sort(
      (a, b) =>
        b.wins - a.wins ||
        b.diff - a.diff ||
        b.pointsFor - a.pointsFor ||
        a.name.localeCompare(b.name)
    );

  return {
    tournamentName: tournament.name,
    status: STATUS_LABELS[tournament.status] ?? tournament.status,
    generatedAt: new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    stages: reportStages,
    players: players.map((p) => ({ name: p.name, avatar: avatarByPlayerId[p.id] ?? null })),
    games: games.map((g) => g.name),
    overall: classificacaoGeralDoTorneio(stages, matches, rotas).map((linha) => ({
      position: linha.position,
      name: nameOf(linha.playerId),
      avatar: avatarByPlayerId[linha.playerId] ?? null,
      stageName: linha.stageName,
    })),
    gameUsage,
    topWinners,
    playerStats,
    champion,
    championAvatar,
    runnerUp,
    runnerUpAvatar,
    third,
    thirdAvatar,
    stats: {
      totalMatches: matches.length,
      playedMatches: doneMatches.length,
      decidedMatches,
      draws,
      walkovers,
      totalPlayers: players.length,
      totalStages: stages.length,
      totalGamesPlayed,
      distinctGamesPlayed: gameUsage.length,
      totalPoints,
      mostUsedGame,
      topWinner,
      biggestScore: biggest?.score_data?.display ?? null,
    },
  };
}
