import { generateRoundRobinDoublesSchedule } from "./roundRobinDoubles/generator";
import {
  generateSingleEliminationBracket,
  recordResult as recordSingleEliminationResult,
  type BracketMatch,
  type SingleEliminationBracket,
} from "./singleElimination/bracket";
import {
  generateDoubleEliminationBracket,
  recordResult as recordDoubleEliminationResult,
  type DEMatch,
  type DoubleEliminationBracket,
} from "./doubleElimination/bracket";
import { distributeIntoGroups, generateGroupMatches } from "./groupStage/generator";
import { generateSwissRound } from "./swiss/pairing";
import { generateRoundRobinSchedule } from "./roundRobin/generator";
import {
  DEFAULT_FIXED_DOUBLES_CONFIG,
  DEFAULT_ROUND_ROBIN_CONFIG,
  type FixedDoublesConfig,
  type FixedTeamDefinition,
  type RoundRobinConfig,
} from "./roundRobin/types";
import type { GroupStageConfig, Group } from "./groupStage/types";
import type { SwissConfig } from "./swiss/types";
import type { FormatType, MatchRow, MatchState, FormatConfig } from "../supabase/types";
import {
  createGameAssigner,
  normalizeGameCandidates,
  type GamePoolCandidate,
  type GameParticipantMode,
  type GameAssignmentContext,
} from "../games/assignment";
import {
  resolveGameSelectionMode,
  shouldAutoAssignMatchGame,
  type GameSelectionConfig,
} from "../games/selection";

export * from "./groupStage/generator";
export * from "./groupStage/standings";
export * from "./swiss/pairing";
export * from "./swiss/standings";
export * from "./roundRobin/generator";
export * from "./roundRobin/standings";
export * from "./roundRobin/types";

export { generateRoundRobinDoublesSchedule } from "./roundRobinDoubles/generator";
export { generateSingleEliminationBracket, recordResult as recordSingleEliminationResult } from "./singleElimination/bracket";
export {
  generateDoubleEliminationBracket,
  recordResult as recordDoubleEliminationResult,
  BYE,
} from "./doubleElimination/bracket";

type NewMatchRow = Omit<MatchRow, "id" | "created_at">;
type ParticipantsPair = { p0: string | null; p1: string | null };
type RoundKind = NonNullable<GameAssignmentContext["roundKind"]>;

function stageGameSelection(
  config: FormatConfig,
  roundKind: RoundKind = "regular"
) {
  const selection = (config as { gameSelection?: Partial<GameSelectionConfig> }).gameSelection;
  return resolveGameSelectionMode(selection, roundKind);
}

function createStageGameAllocator(
  gamePoolIds: Array<string | GamePoolCandidate>,
  participantMode: GameParticipantMode,
  stageId: string,
  config: FormatConfig
) {
  const assigner = createGameAssigner(
    normalizeGameCandidates(gamePoolIds),
    participantMode,
    Math.random,
    stageId
  );
  return (context: GameAssignmentContext) => {
    const mode = stageGameSelection(config, context.roundKind ?? "regular");
    return shouldAutoAssignMatchGame(mode) ? assigner.alocar(context) : null;
  };
}

/**
 * Generates the initial schedule/bracket for a tournament and maps it into
 * rows ready to insert into the `matches` table. Deterministic given the
 * same player order, so byes and bracket shape don't need to be persisted
 * separately — they can be recomputed from the match rows at read time.
 * Each match that will actually be played draws a random game from the pool
 * (bye matches, which no one plays, are left without one).
 */
export function buildInitialMatchRows(
  tournamentId: string,
  stageId: string,
  formatType: FormatType,
  playerIds: string[],
  gamePoolIds: Array<string | GamePoolCandidate> = [],
  config: FormatConfig = {}
): NewMatchRow[] {
  if (formatType === "group_stage") {
    return buildGroupStageRows(tournamentId, stageId, playerIds, gamePoolIds, config as GroupStageConfig).rows;
  }

  if (formatType === "swiss") {
    return buildSwissRoundRows(tournamentId, stageId, playerIds, gamePoolIds, config as SwissConfig, []);
  }

  const alocar = createStageGameAllocator(
    gamePoolIds,
    formatType === "round_robin_doubles" || formatType === "fixed_doubles" ? "doubles" : "individual",
    stageId,
    config
  );

  if (formatType === "round_robin_doubles") {
    const doublesConfig = config as import("../supabase/types").RoundRobinDoublesConfig;
    const schedule = generateRoundRobinDoublesSchedule(playerIds, {
      blockedPartnerships: doublesConfig.blockedPartnerships,
      maxPartners: doublesConfig.maxPartners,
      minimumRestRounds: doublesConfig.minimumRestRounds,
      maxConsecutiveMatches: doublesConfig.maxConsecutiveMatches,
    });
    return schedule.matches.map((m) => {
      const gameAssignment = alocar({
        participantIds: [...m.teamA, ...m.teamB],
        round: m.round,
        externalId: `R${m.round}-M${m.matchNumber}`,
      });
      return ({
      tournament_id: tournamentId,
      stage_id: stageId,
      external_id: `R${m.round}-M${m.matchNumber}`,
      round: m.round,
      position: m.matchNumber,
      participants: { teamA: m.teamA, teamB: m.teamB },
      game_id: gameAssignment?.gameId ?? null,
      winner: null,
      score: null,
      score_data: null,
      state: "pending",
      format_data: {
        restingPlayers: schedule.restingByRound[m.round] ?? [],
        omittedPartnerships: m.matchNumber === 1 ? schedule.omittedPartnerships : undefined,
        oneVsOneTiebreak: gameAssignment?.estilo === "revezamento" || doublesConfig.oneVsOneTiebreak === true,
        gameAssignmentStyle: gameAssignment?.estilo ?? null,
        gameSelectionMode: stageGameSelection(config),
      },
    }); });
  }

  if (formatType === "round_robin") {
    const rules = { ...DEFAULT_ROUND_ROBIN_CONFIG, ...(config as Partial<RoundRobinConfig>) };
    const schedule = generateRoundRobinSchedule(playerIds, rules.cycles);
    return schedule.pairings.map((pairing) => {
      const gameAssignment = alocar({
        participantIds: [pairing.p0, pairing.p1],
        round: pairing.round,
        externalId: `PC-R${pairing.round}-M${pairing.position}`,
      });
      return ({
      tournament_id: tournamentId,
      stage_id: stageId,
      external_id: `PC-R${pairing.round}-M${pairing.position}`,
      round: pairing.round,
      position: pairing.position,
      participants: { p0: pairing.p0, p1: pairing.p1 },
      game_id: gameAssignment?.gameId ?? null,
      winner: null,
      score: null,
      score_data: null,
      state: "pending",
      format_data: {
        leg: pairing.leg,
        gameAssignmentStyle: gameAssignment?.estilo ?? null,
        gameSelectionMode: stageGameSelection(config),
      },
    }); });
  }

  if (formatType === "fixed_doubles") {
    const rules = { ...DEFAULT_FIXED_DOUBLES_CONFIG, ...(config as Partial<FixedDoublesConfig>) };
    const teams: FixedTeamDefinition[] = rules.teams.length > 0
      ? rules.teams
      : formFixedTeams(playerIds, rules.formation);
    validateFixedTeams(teams, playerIds);
    const schedule = generateRoundRobinSchedule(teams.map((team) => team.id), rules.cycles);
    const byId = Object.fromEntries(teams.map((team) => [team.id, team]));
    return schedule.pairings.map((pairing) => {
      const gameAssignment = alocar({
        participantIds: [...byId[pairing.p0].memberIds, ...byId[pairing.p1].memberIds],
        round: pairing.round,
        externalId: `DF-R${pairing.round}-M${pairing.position}`,
      });
      return ({
      tournament_id: tournamentId,
      stage_id: stageId,
      external_id: `DF-R${pairing.round}-M${pairing.position}`,
      round: pairing.round,
      position: pairing.position,
      participants: {
        p0: pairing.p0,
        p1: pairing.p1,
        team0: byId[pairing.p0].memberIds,
        team1: byId[pairing.p1].memberIds,
        label0: byId[pairing.p0].name,
        label1: byId[pairing.p1].name,
      },
      game_id: gameAssignment?.gameId ?? null,
      winner: null,
      score: null,
      score_data: null,
      state: "pending",
      format_data: {
        leg: pairing.leg,
        fixedDoubles: true,
        oneVsOneTiebreak: gameAssignment?.estilo === "revezamento",
        gameAssignmentStyle: gameAssignment?.estilo ?? null,
        gameSelectionMode: stageGameSelection(config),
      },
    }); });
  }

  if (formatType === "single_elimination") {
    const eliminationConfig = config as import("../supabase/types").EliminationConfig;
    const arrangedPlayers = arrangeEliminationPlayers(playerIds, eliminationConfig);
    const thirdPlaceRule = eliminationConfig.thirdPlace ?? "match";
    const bracket = generateSingleEliminationBracket(arrangedPlayers, {
      thirdPlaceMatch: thirdPlaceRule === "match",
    });
    return bracket.matches.map((m) => {
      const roundKind: RoundKind = m.id === "TERCEIRO-LUGAR"
        ? "semifinal"
        : m.round === bracket.rounds && m.slot === 1
          ? "final"
          : m.round === bracket.rounds - 1 ? "semifinal" : "regular";
      const gameAssignment = m.isBye ? null : alocar({
        participantIds: m.participants.filter((id): id is string => Boolean(id)),
        round: m.round,
        externalId: m.id,
        roundKind,
      });
      return ({
      tournament_id: tournamentId,
      stage_id: stageId,
      external_id: m.id,
      round: m.round,
      position: m.slot,
      participants: { p0: m.participants[0], p1: m.participants[1] },
      game_id: gameAssignment?.gameId ?? null,
      winner: m.winner,
      score: null,
      score_data: null,
      state: m.winner ? "done" : "pending",
      format_data: {
        isBye: m.isBye,
        nextMatchId: m.nextMatchId,
        loserNextMatchId: m.loserNextMatchId,
        bestOf: m.id === "TERCEIRO-LUGAR"
          ? eliminationConfig.semifinalBestOf ?? eliminationConfig.bestOf ?? 1
          : m.round === bracket.rounds && m.slot === 1
            ? eliminationConfig.finalBestOf ?? eliminationConfig.bestOf ?? 1
            : m.round === bracket.rounds - 1
              ? eliminationConfig.semifinalBestOf ?? eliminationConfig.bestOf ?? 1
              : eliminationConfig.bestOf ?? 1,
        thirdPlace: m.id === "TERCEIRO-LUGAR",
        gameAssignmentStyle: gameAssignment?.estilo ?? null,
        gameSelectionMode: stageGameSelection(config, roundKind),
      },
    }); });
  }

  // double_elimination
  const eliminationConfig = config as import("../supabase/types").EliminationConfig;
  const arrangedPlayers = arrangeEliminationPlayers(playerIds, eliminationConfig);
  const bracket = generateDoubleEliminationBracket(arrangedPlayers, {
    allowGrandFinalReset: eliminationConfig.allowGrandFinalReset ?? true,
  });
  const winnersFinalRound = Math.max(...bracket.matches.filter((m) => m.bracketSection === "winners").map((m) => m.round));
  const losersFinalRound = Math.max(...bracket.matches.filter((m) => m.bracketSection === "losers").map((m) => m.round));
  return bracket.matches.map((m) => {
    const roundKind: RoundKind = m.bracketSection === "grandFinal"
      ? "final"
      : (m.bracketSection === "winners" && m.round === winnersFinalRound) ||
          (m.bracketSection === "losers" && m.round === losersFinalRound)
        ? "semifinal"
        : "regular";
    const gameAssignment = m.isBye ? null : alocar({
      participantIds: m.participants.filter((id): id is string => Boolean(id)),
      round: m.round,
      externalId: m.id,
      roundKind,
    });
    return ({
    tournament_id: tournamentId,
    stage_id: stageId,
    external_id: m.id,
    round: m.round,
    position: m.slot,
    participants: { p0: m.participants[0], p1: m.participants[1] },
    game_id: gameAssignment?.gameId ?? null,
    winner: m.winner,
    score: null,
    score_data: null,
    state: m.winner ? "done" : "pending",
    format_data: {
      bracketSection: m.bracketSection,
      isBye: m.isBye,
      winnerNextMatchId: m.winnerNextMatchId,
      winnerNextSlotIndex: m.winnerNextSlotIndex,
      loserNextMatchId: m.loserNextMatchId,
      loserNextSlotIndex: m.loserNextSlotIndex,
      bestOf: m.bracketSection === "grandFinal"
        ? eliminationConfig.finalBestOf ?? eliminationConfig.bestOf ?? 1
        : (m.bracketSection === "winners" && m.round === winnersFinalRound) ||
          (m.bracketSection === "losers" && m.round === losersFinalRound)
          ? eliminationConfig.semifinalBestOf ?? eliminationConfig.bestOf ?? 1
          : eliminationConfig.bestOf ?? 1,
      gameAssignmentStyle: gameAssignment?.estilo ?? null,
      gameSelectionMode: stageGameSelection(config, roundKind),
    },
  }); });
}

function arrangeEliminationPlayers(
  playerIds: string[],
  config: import("../supabase/types").EliminationConfig,
  rng: () => number = Math.random
) {
  const enrolled = new Set(playerIds);
  let ordered = [...playerIds];
  if (config.distribution === "manual") {
    const manual = config.manualOrder ?? [];
    if (manual.length !== playerIds.length || new Set(manual).size !== manual.length || manual.some((id) => !enrolled.has(id))) {
      throw new Error("A distribuição manual da chave deve usar cada participante exatamente uma vez.");
    }
    ordered = [...manual];
  } else if (config.distribution === "pots") {
    const pots = config.pots ?? [];
    const used = pots.flat();
    if (used.length !== playerIds.length || new Set(used).size !== used.length || used.some((id) => !enrolled.has(id))) {
      throw new Error("Os potes da chave devem usar cada participante exatamente uma vez.");
    }
    ordered = pots.flatMap((pot) => {
      const shuffled = [...pot];
      for (let index = shuffled.length - 1; index > 0; index--) {
        const chosen = Math.floor(rng() * (index + 1));
        [shuffled[index], shuffled[chosen]] = [shuffled[chosen], shuffled[index]];
      }
      return shuffled;
    });
  } else if (config.distribution === "random") {
    for (let index = ordered.length - 1; index > 0; index--) {
      const chosen = Math.floor(rng() * (index + 1));
      [ordered[index], ordered[chosen]] = [ordered[chosen], ordered[index]];
    }
  }

  if (config.byeAssignment === "random" && config.distribution !== "random") {
    for (let index = ordered.length - 1; index > 0; index--) {
      const chosen = Math.floor(rng() * (index + 1));
      [ordered[index], ordered[chosen]] = [ordered[chosen], ordered[index]];
    }
  } else if (config.byeAssignment === "manual") {
    const byes = config.byePlayerIds ?? [];
    const bracketSize = 2 ** Math.ceil(Math.log2(playerIds.length));
    const expectedByes = bracketSize - playerIds.length;
    if (byes.length !== expectedByes || new Set(byes).size !== byes.length || byes.some((id) => !enrolled.has(id))) {
      throw new Error(`Escolha exatamente ${expectedByes} participante(s) para receber folga.`);
    }
    ordered = [...byes, ...ordered.filter((id) => !byes.includes(id))];
  }
  return ordered;
}

/**
 * Forma as duplas que não foram definidas manualmente. A ordem recebida é a
 * ordem de cabeça de chave: no modo equilibrado o primeiro joga com o último.
 */
export function formFixedTeams(
  playerIds: string[],
  formation: FixedDoublesConfig["formation"],
  rng: () => number = Math.random
): FixedTeamDefinition[] {
  if (playerIds.length < 4 || playerIds.length % 2 !== 0) {
    throw new Error("Duplas fixas exige uma quantidade par de jogadores, com ao menos duas duplas.");
  }
  if (formation === "manual") {
    throw new Error("Defina todas as duplas manuais antes de gerar as partidas.");
  }
  let ordered = [...playerIds];
  if (formation === "random") {
    for (let index = ordered.length - 1; index > 0; index--) {
      const chosen = Math.floor(rng() * (index + 1));
      [ordered[index], ordered[chosen]] = [ordered[chosen], ordered[index]];
    }
  } else {
    const balanced: string[] = [];
    while (ordered.length > 0) {
      balanced.push(ordered.shift() as string, ordered.pop() as string);
    }
    ordered = balanced;
  }
  const teams: FixedTeamDefinition[] = [];
  for (let index = 0; index < ordered.length; index += 2) {
    teams.push({
      id: `dupla-${index / 2 + 1}`,
      name: `Dupla ${index / 2 + 1}`,
      memberIds: [ordered[index], ordered[index + 1]],
      seed: index / 2 + 1,
    });
  }
  return teams;
}

function validateFixedTeams(teams: FixedTeamDefinition[], enrolledIds: string[]) {
  if (teams.length < 2) throw new Error("Cadastre ao menos duas duplas fixas.");
  const members = teams.flatMap((team) => team.memberIds);
  if (teams.some((team) => team.memberIds.length !== 2)) {
    throw new Error("Cada dupla fixa precisa ter exatamente dois titulares.");
  }
  if (new Set(members).size !== members.length) {
    throw new Error("Um jogador não pode participar de duas duplas fixas.");
  }
  const enrolled = new Set(enrolledIds);
  if (members.some((member) => !enrolled.has(member))) {
    throw new Error("Todas as duplas devem usar jogadores inscritos no torneio.");
  }
}

/**
 * Group stage: draws the groups and lays out the round-robin inside each one.
 * Returns the groups alongside the rows because the draw is generated state
 * that has to be persisted (stages.generated_data) — it cannot be recovered
 * from config alone once a random draw has been made.
 */
export function buildGroupStageRows(
  tournamentId: string,
  stageId: string,
  playerIds: string[],
  gamePoolIds: Array<string | GamePoolCandidate>,
  config: GroupStageConfig
): { rows: NewMatchRow[]; groups: Group[] } {
  const entrants = playerIds.map((id, i) => ({ id, seed: i + 1 }));
  const groups = distributeIntoGroups(entrants, config);
  const matches = generateGroupMatches(groups, config);
  const alocar = createStageGameAllocator(gamePoolIds, "individual", stageId, config);

  const rows = matches.map((m, i) => {
    const gameAssignment = alocar({
      participantIds: [m.p0, m.p1],
      round: m.round,
      externalId: `G${m.groupIndex}-R${m.round}-M${m.position}`,
    });
    return ({
    tournament_id: tournamentId,
    stage_id: stageId,
    external_id: `G${m.groupIndex}-R${m.round}-M${m.position}`,
    round: m.round,
    position: i + 1,
    participants: { p0: m.p0, p1: m.p1 },
    game_id: gameAssignment?.gameId ?? null,
    winner: null,
    score: null,
    score_data: null,
    state: "pending" as MatchState,
    format_data: {
      groupIndex: m.groupIndex,
      cycle: m.cycle,
      gameAssignmentStyle: gameAssignment?.estilo ?? null,
      gameSelectionMode: stageGameSelection(config),
    },
  }); });

  return { rows, groups };
}

/**
 * Swiss: one round at a time. Unlike a bracket, the next round's pairings only
 * exist once the current round is decided, so this is called again per round
 * with the results so far.
 */
export function buildSwissRoundRows(
  tournamentId: string,
  stageId: string,
  playerIds: string[],
  gamePoolIds: Array<string | GamePoolCandidate>,
  config: SwissConfig,
  previousResults: Parameters<typeof generateSwissRound>[1]
): NewMatchRow[] {
  const entrants = playerIds.map((id, i) => ({ id, seed: i + 1 }));
  const { pairings, hadToRepeat } = generateSwissRound(entrants, previousResults, config);
  const alocar = createStageGameAllocator(gamePoolIds, "individual", stageId, config);

  return pairings.map((p) => {
    const gameAssignment = p.p1 === null ? null : alocar({
      participantIds: [p.p0, p.p1],
      round: p.round,
      externalId: `S-R${p.round}-M${p.position}`,
    });
    return ({
    tournament_id: tournamentId,
    stage_id: stageId,
    external_id: `S-R${p.round}-M${p.position}`,
    round: p.round,
    position: p.position,
    participants: { p0: p.p0, p1: p.p1 },
    game_id: gameAssignment?.gameId ?? null,
    // A bye is decided the moment it is drawn: nobody plays it.
    winner: p.p1 === null ? p.p0 : null,
    score: null,
    score_data: null,
    state: (p.p1 === null ? "done" : "pending") as MatchState,
    format_data: {
      isBye: p.p1 === null,
      hadToRepeat,
      gameAssignmentStyle: gameAssignment?.estilo ?? null,
      gameSelectionMode: stageGameSelection(config),
    },
  }); });
}

/** Reads persisted Swiss rows back into the results the pairing engine expects. */
export function matchRowsToSwissResults(
  rows: MatchRow[]
): Parameters<typeof generateSwissRound>[1] {
  return rows.filter((row) => row.state === "done").map((r) => {
    const p = r.participants as ParticipantsPair;
    return {
      round: r.round,
      p0: p.p0 as string,
      p1: p.p1,
      winner: r.winner,
      scoreHome: r.score_data?.home,
      scoreAway: r.score_data?.away,
    };
  });
}

/** Reconstructs an in-memory single-elimination bracket from persisted match rows. */
export function matchRowsToSingleEliminationBracket(rows: MatchRow[]): SingleEliminationBracket {
  const matches: BracketMatch[] = rows.map((r) => {
    const p = r.participants as ParticipantsPair;
    const fd = r.format_data as {
      isBye?: boolean; nextMatchId?: string | null; loserNextMatchId?: string | null;
    };
    return {
      id: r.external_id,
      round: r.round,
      slot: r.position,
      participants: [p.p0, p.p1],
      winner: r.winner,
      isBye: fd.isBye ?? false,
      nextMatchId: fd.nextMatchId ?? null,
      loserNextMatchId: fd.loserNextMatchId ?? null,
    };
  });
  const rounds = matches.length ? Math.max(...matches.map((m) => m.round)) : 0;
  return { bracketSize: 2 ** rounds, rounds, matches };
}

/** Reconstructs an in-memory double-elimination bracket from persisted match rows. */
export function matchRowsToDoubleEliminationBracket(
  rows: MatchRow[],
  allowGrandFinalReset: boolean
): DoubleEliminationBracket {
  const matches: DEMatch[] = rows.map((r) => {
    const p = r.participants as ParticipantsPair;
    const fd = r.format_data as {
      bracketSection: DEMatch["bracketSection"];
      isBye?: boolean;
      winnerNextMatchId?: string | null;
      winnerNextSlotIndex?: 0 | 1 | null;
      loserNextMatchId?: string | null;
      loserNextSlotIndex?: 0 | 1 | null;
    };
    return {
      id: r.external_id,
      bracketSection: fd.bracketSection,
      round: r.round,
      slot: r.position,
      participants: [p.p0, p.p1],
      winner: r.winner,
      isBye: fd.isBye ?? false,
      winnerNextMatchId: fd.winnerNextMatchId ?? null,
      winnerNextSlotIndex: fd.winnerNextSlotIndex ?? null,
      loserNextMatchId: fd.loserNextMatchId ?? null,
      loserNextSlotIndex: fd.loserNextSlotIndex ?? null,
    };
  });
  return { bracketSize: 0, matches, allowGrandFinalReset };
}

/** Reconstrói toda a chave simples a partir dos resultados ainda válidos. */
export function rebuildSingleEliminationBracket(
  rows: MatchRow[],
  replacement?: { externalId: string; winner: string }
): SingleEliminationBracket {
  const recorded = rows
    .filter((row) => row.winner || row.external_id === replacement?.externalId)
    .map((row) => ({
      externalId: row.external_id,
      winner: row.external_id === replacement?.externalId ? replacement.winner : row.winner as string,
      round: row.round,
      position: row.position,
    }))
    .sort((a, b) => a.round - b.round || a.position - b.position);
  const bracket = matchRowsToSingleEliminationBracket(rows);
  bracket.matches.forEach((item) => {
    item.winner = null;
    if (item.round > 1 || item.id === "TERCEIRO-LUGAR") item.participants = [null, null];
  });
  for (const result of recorded) {
    recordSingleEliminationResult(bracket, result.externalId, result.winner);
  }
  return bracket;
}

/**
 * Reconstrói a chave dupla por dependência. As rodadas das duas chaves não
 * compartilham uma numeração global, por isso resultados ainda sem seus dois
 * alimentadores ficam para a próxima passagem.
 */
export function rebuildDoubleEliminationBracket(
  rows: MatchRow[],
  allowGrandFinalReset: boolean,
  replacement?: { externalId: string; winner: string }
): DoubleEliminationBracket {
  const bracket = matchRowsToDoubleEliminationBracket(rows, allowGrandFinalReset);
  const pending = rows
    .filter((row) => row.winner || row.external_id === replacement?.externalId)
    .map((row) => ({
      externalId: row.external_id,
      winner: row.external_id === replacement?.externalId ? replacement.winner : row.winner as string,
    }));
  bracket.matches.forEach((item) => { item.winner = null; });

  while (pending.length > 0) {
    let progressed = false;
    for (let index = pending.length - 1; index >= 0; index--) {
      const result = pending[index];
      const target = bracket.matches.find((item) => item.id === result.externalId);
      if (!target?.participants.includes(result.winner)) continue;
      // Byes da repescagem se auto-resolvem no cascade quando o perdedor cai
      // nesse slot (setSlotAndCascade). Esse mesmo confronto também está no
      // `pending` (tem vencedor no banco), e registrar de novo estouraria com
      // "already has a recorded result". Se o vencedor já é o esperado, basta
      // tirar da fila; só registramos quando ainda não foi resolvido.
      if (target.winner === null) {
        recordDoubleEliminationResult(bracket, result.externalId, result.winner);
      }
      pending.splice(index, 1);
      progressed = true;
    }
    if (!progressed) {
      throw new Error("Não foi possível reconstruir a chave dupla com os resultados restantes.");
    }
  }
  return bracket;
}

/**
 * Converts mutated in-memory bracket matches back into `matches` table
 * update payloads, keyed by DB row id (looked up via each match's
 * `external_id`, since the generators only know their own string ids).
 */
export function bracketMatchesToRowUpdates(
  matches: (BracketMatch | DEMatch)[],
  externalIdToRowId: Record<string, string>
): { id: string; winner: string | null; participants: ParticipantsPair; state: MatchState; format_data: Record<string, unknown> }[] {
  return matches
    .filter((m) => externalIdToRowId[m.id])
    .map((m) => {
      const isDE = "bracketSection" in m;
      return {
        id: externalIdToRowId[m.id],
        winner: m.winner,
        participants: { p0: m.participants[0], p1: m.participants[1] },
        state: (m.winner ? "done" : "pending") as MatchState,
        format_data: isDE
          ? {
              bracketSection: (m as DEMatch).bracketSection,
              isBye: m.isBye,
              winnerNextMatchId: (m as DEMatch).winnerNextMatchId,
              winnerNextSlotIndex: (m as DEMatch).winnerNextSlotIndex,
              loserNextMatchId: (m as DEMatch).loserNextMatchId,
              loserNextSlotIndex: (m as DEMatch).loserNextSlotIndex,
            }
          : {
              isBye: m.isBye,
              nextMatchId: (m as BracketMatch).nextMatchId,
              loserNextMatchId: (m as BracketMatch).loserNextMatchId,
            },
      };
    });
}
