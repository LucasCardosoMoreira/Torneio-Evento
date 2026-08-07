"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import {
  buildInitialMatchRows,
  buildGroupStageRows,
  buildSwissRoundRows,
  matchRowsToSwissResults,
} from "@/lib/formats";
import { computeStandings } from "@/lib/formats/roundRobinDoubles/standings";
import { computeGroupStandings, computeQualified } from "@/lib/formats/groupStage/standings";
import { computeSwissStandings } from "@/lib/formats/swiss/standings";
import { computeRoundRobinStandings } from "@/lib/formats/roundRobin/standings";
import {
  buildTiebreakMatchRows,
  getTiebreakStatus,
  isTiebreakMatch,
  type TiebreakStatus,
} from "@/lib/formats/tiebreakMatches";
import type { FixedDoublesConfig, RoundRobinConfig } from "@/lib/formats/roundRobin/types";
import { isSwissComplete } from "@/lib/formats/swiss/pairing";
import { agruparPartidasPorRodada, folgaDaRodada, resumoDoBloco } from "@/lib/formats/rodadas";
import { Collapsible } from "@/components/ui/collapsible";
import { Avatar } from "@/components/ui/avatar";
import { fetchAvatarByPlayerId } from "@/lib/avatars/tournament";
import { computeFinalRanking, computeStagePodium, isStageComplete, matchRowsToGroupResults } from "@/lib/formats/stageRanking";
import { classificacaoGeralDoTorneio } from "@/lib/formats/classificacaoGeral";
import type { GroupStageConfig } from "@/lib/formats/groupStage/types";
import type { SwissConfig } from "@/lib/formats/swiss/types";
import { routeRowToRota, type RouteRow } from "@/lib/routing/db";
import { resolveClassificationZones } from "@/lib/routing/classificationZones";
import { resolverRotas, participantesDaFase } from "@/lib/routing/resolve";
import { SITUACAO_LABEL } from "@/lib/routing/types";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, PageLoading, PageTitle } from "@/components/ui";
import { ClassificationTable, type ClassificationRow } from "@/components/tournament/classification-table";
import { StageBracket, type BracketPlayer } from "@/components/tournament/tournament-bracket";
import { TournamentActions, type Podium } from "@/components/tournament/tournament-actions";
import { StandingAdjustments, type AdjustmentParticipantOption } from "@/components/tournament/standing-adjustments";
import type {
  GamePoolRow,
  MatchRow,
  PlayerRow,
  StageRow,
  TournamentRow,
  RoundRobinDoublesConfig,
  StageGeneratedData,
  StandingAdjustmentRow,
} from "@/lib/supabase/types";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { organizerDb } from "@/lib/supabase/protected-client";
import type { GamePoolCandidate } from "@/lib/games/assignment";
import { getTournamentResumeStep } from "@/lib/tournament/resume";

type SwissDraftRow = ReturnType<typeof buildSwissRoundRows>[number];

export default function TournamentOverviewPage() {
  const { id } = useParams<{ id: string }>();
  const { organizer } = useOrganizer();

  const [tournament, setTournament] = useState<TournamentRow | null>(null);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [games, setGames] = useState<GamePoolRow[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [adjustments, setAdjustments] = useState<StandingAdjustmentRow[]>([]);
  const [advancing, setAdvancing] = useState(false);
  const [error, setError] = useState("");
  // Duas visões da mesma tela: "fases" (chaves + tabelas de classificação) e
  // "partidas" (a lista onde se registram os resultados).
  const [aba, setAba] = useState<"fases" | "partidas">("partidas");
  const [review, setReview] = useState<{
    dest: StageRow;
    entrantes: string[];
    grupos: { titulo: string; situacao: string; nomes: string[] }[];
    applications: {
      route_id: string;
      tournament_id: string;
      source_phase_id: string;
      destination_phase_id: string | null;
      participant_ids: string[];
      automatic: boolean;
    }[];
  } | null>(null);
  const [routeJustification, setRouteJustification] = useState("");
  const [swissReview, setSwissReview] = useState<{
    stage: StageRow;
    rows: SwissDraftRow[];
    playerIds: string[];
    repeatedPairs: string[];
  } | null>(null);
  const [swissJustification, setSwissJustification] = useState("");

  const load = useCallback(async () => {
    const [{ data: t }, { data: s }, { data: p }, { data: m }, { data: g }, { data: r }, { data: a }] =
      await Promise.all([
        supabase.from("tournaments").select("*").eq("id", id).single(),
        supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
        supabase.from("players").select("*").eq("tournament_id", id),
        supabase.from("matches").select("*").eq("tournament_id", id).order("round").order("position"),
        supabase.from("game_pool").select("*").eq("tournament_id", id),
        supabase.from("phase_routes").select("*").eq("tournament_id", id).order("priority"),
        supabase.from("standing_adjustments").select("*").eq("tournament_id", id).order("created_at"),
      ]);
    setTournament(t);
    setStages(s ?? []);
    setPlayers(p ?? []);
    setMatches(m ?? []);
    setGames(g ?? []);
    setRoutes((r ?? []) as RouteRow[]);
    setAdjustments((a ?? []) as StandingAdjustmentRow[]);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`tournament-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches", filter: `tournament_id=eq.${id}` },
        () => load()
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "stages", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "phase_routes", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "phase_route_applications", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "tournaments", filter: `id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "standing_adjustments", filter: `tournament_id=eq.${id}` }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, load]);

  // No celular (PWA), voltar da tela da partida costuma restaurar esta página
  // do cache sem refazer a busca — o realtime pode não ter chegado e o card
  // fica com o jogo antigo. Recarregar quando a aba volta a ficar visível
  // garante que o resultado/sorteio recém-salvo apareça.
  useEffect(() => {
    const recarregarSeVisivel = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", recarregarSeVisivel);
    window.addEventListener("pageshow", recarregarSeVisivel);
    return () => {
      document.removeEventListener("visibilitychange", recarregarSeVisivel);
      window.removeEventListener("pageshow", recarregarSeVisivel);
    };
  }, [load]);

  const nameById = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p.name])),
    [players]
  );

  // Foto de cada jogador, buscada no cadastro global pelo person_id. Alimenta
  // a classificação e os cards de partida — todo lugar onde o jogador aparece.
  const [avatarById, setAvatarById] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivo = true;
    fetchAvatarByPlayerId(supabase, players).then((mapa) => {
      if (vivo) setAvatarById(mapa);
    });
    return () => { vivo = false; };
  }, [players]);
  const gameNameById = useMemo(() => Object.fromEntries(games.map((g) => [g.id, g.name])), [games]);
  // Para desenhar as chaves eliminatórias direto na aba (nome, seed e foto).
  const playerById = useMemo<Record<string, BracketPlayer>>(
    () =>
      Object.fromEntries(
        players.map((p) => [p.id, { name: p.name, seed: p.seed, avatarPath: avatarById[p.id] ?? null }])
      ),
    [players, avatarById]
  );
  const gamesForGeneration = useMemo<GamePoolCandidate[]>(() => games.map((game) => {
    const mode = (game.mode_config ?? {}) as Record<string, unknown>;
    return {
      id: game.id,
      modeConfig: {
        weight: typeof mode.weight === "number" ? mode.weight : 1,
        priority: typeof mode.priority === "number" ? mode.priority : 0,
        usageLimit: typeof mode.usageLimit === "number" ? mode.usageLimit : null,
        fixedForStage: mode.fixedForStage === true,
        fixedRounds: Array.isArray(mode.fixedRounds) ? mode.fixedRounds.filter((item): item is number => typeof item === "number") : [],
        manualExternalIds: Array.isArray(mode.manualExternalIds) ? mode.manualExternalIds.filter((item): item is string => typeof item === "string") : [],
        avoidPlayerRepeat: mode.avoidPlayerRepeat === true,
        stageIds: Array.isArray(mode.stageIds) ? mode.stageIds.filter((item): item is string => typeof item === "string") : [],
        semifinalOnly: mode.semifinalOnly === true,
        finalOnly: mode.finalOnly === true,
      },
    };
  }), [games]);

  /** Seeds the next phase from the finishing phase's ranking, then generates it. */
  async function advanceToNextStage(from: StageRow, to: StageRow) {
    setAdvancing(true);
    setError("");
    try {
      const stageMatches = matches.filter((m) => m.stage_id === from.id);
      const ranking = computeFinalRanking(
        from.format_type,
        stageMatches,
        from.format_config,
        from.generated_data
      );
      const qualified = ranking.slice(0, to.advance_count ?? ranking.length);

      if (qualified.length < 2) {
        throw new Error("Não há classificados suficientes para gerar a próxima fase.");
      }

      const gameIds = gamesForGeneration;
      let generatedData: StageGeneratedData | null = null;
      let rows;
      if (to.format_type === "group_stage") {
        const built = buildGroupStageRows(
          id,
          to.id,
          qualified,
          gameIds,
          to.format_config as GroupStageConfig
        );
        rows = built.rows;
        generatedData = { groups: built.groups };
      } else {
        rows = buildInitialMatchRows(id, to.id, to.format_type, qualified, gameIds, to.format_config);
      }

      const response = await fetch("/api/organizador/fases/gerar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tournamentId: id,
          stageId: to.id,
          matches: rows,
          generatedData,
          sourceStageIds: [from.id],
          justification: `Passagem de ${from.name} para ${to.name}`,
        }),
      });
      const payload = await response.json() as { error?: { message?: string } | string };
      if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : payload.error?.message ?? "Não foi possível gerar a fase.");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar a próxima fase.");
    } finally {
      setAdvancing(false);
    }
  }

  /** Swiss only knows the next pairings once the current round is decided. */
  async function prepareNextSwissRound(stage: StageRow) {
    setAdvancing(true);
    setError("");
    try {
      const stageMatches = matches.filter((m) => m.stage_id === stage.id);
      const currentRound = Math.max(...stageMatches.map((match) => match.round));
      const unfinished = stageMatches.some((match) =>
        match.round === currentRound &&
        !(match.format_data as { isBye?: boolean }).isBye &&
        match.state !== "done"
      );
      if (unfinished) throw new Error("Conclua e confirme todas as partidas da rodada atual antes de revisar a próxima.");
      const playerIds = [
        ...new Set(
          stageMatches
            .sort((a, b) => a.round - b.round || a.position - b.position)
            .flatMap((m) => {
              const p = m.participants as { p0: string; p1: string | null };
              return p.p1 ? [p.p0, p.p1] : [p.p0];
            })
        ),
      ];

      const rows = buildSwissRoundRows(
        id,
        stage.id,
        playerIds,
        gamesForGeneration,
        stage.format_config as SwissConfig,
        matchRowsToSwissResults(stageMatches)
      );

      const previous = new Set(matchRowsToSwissResults(stageMatches)
        .filter((result) => result.p1)
        .map((result) => [result.p0, result.p1 as string].sort().join("|")));
      const repeatedPairs = rows.flatMap((row) => {
        const pair = row.participants as { p0: string; p1: string | null };
        if (!pair.p1) return [];
        const key = [pair.p0, pair.p1].sort().join("|");
        return previous.has(key) ? [key] : [];
      });
      setSwissReview({ stage, rows, playerIds, repeatedPairs });
      setSwissJustification("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar a próxima rodada.");
    } finally {
      setAdvancing(false);
    }
  }

  function swissPairKey(a: string, b: string) {
    return [a, b].sort().join("|");
  }

  async function confirmSwissRound() {
    if (!swissReview) return;
    setAdvancing(true);
    setError("");
    try {
      const used = swissReview.rows.flatMap((row) => {
        const pair = row.participants as { p0: string; p1: string | null };
        return pair.p1 ? [pair.p0, pair.p1] : [pair.p0];
      });
      if (used.length !== swissReview.playerIds.length || new Set(used).size !== used.length || used.some((playerId) => !swissReview.playerIds.includes(playerId))) {
        throw new Error("A revisão deve usar cada participante exatamente uma vez.");
      }
      const previous = new Set(matchRowsToSwissResults(matches.filter((item) => item.stage_id === swissReview.stage.id))
        .filter((result) => result.p1)
        .map((result) => swissPairKey(result.p0, result.p1 as string)));
      const repetitions = swissReview.rows.flatMap((row) => {
        const pair = row.participants as { p0: string; p1: string | null };
        return pair.p1 && previous.has(swissPairKey(pair.p0, pair.p1))
          ? [`${nameById[pair.p0] ?? pair.p0} × ${nameById[pair.p1] ?? pair.p1}`]
          : [];
      });
      if (repetitions.length > 0 && !swissJustification.trim()) {
        throw new Error("Informe a justificativa para confirmar confrontos repetidos.");
      }
      const result = await organizerDb.from("matches")
        .insert(swissReview.rows)
        .withJustification(swissJustification.trim() || "Pareamentos revisados e validados");
      if (result.error) throw new Error(result.error.message);
      setSwissReview(null);
      setSwissJustification("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível confirmar a rodada.");
    } finally {
      setAdvancing(false);
    }
  }

  async function createTiebreakMatches(stage: StageRow, status: TiebreakStatus) {
    if (status.pendingMatches.length > 0 || status.unresolvedGroups.length === 0) return;
    const rows = buildTiebreakMatchRows(
      id,
      stage.id,
      stage.format_type,
      matches.filter((match) => match.stage_id === stage.id),
      status.unresolvedGroups
    );
    if (rows.length === 0) return;

    setAdvancing(true);
    setError("");
    try {
      const result = await organizerDb
        .from("matches")
        .insert(rows)
        .withJustification("Partidas de desempate criadas para participantes com a mesma pontuação");
      if (result.error) throw new Error(result.error.message);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível criar as partidas de desempate.");
    } finally {
      setAdvancing(false);
    }
  }

  const rotas = useMemo(() => routes.map(routeRowToRota), [routes]);

  const stageDone = useCallback(
    (st: StageRow) => {
      const ms = matches.filter((m) => m.stage_id === st.id);
      if (ms.length === 0) return false;
      if (st.format_type === "swiss") {
        return isSwissComplete(matchRowsToSwissResults(ms), st.format_config as SwissConfig);
      }
      const tiebreak = getTiebreakStatus(st.format_type, ms, st.format_config, st.generated_data);
      return tiebreak.enabled ? tiebreak.resolved : isStageComplete(ms);
    },
    [matches]
  );

  /** Classificação completa e grupos ordenados, na forma consumida pelas rotas. */
  const routingDataOf = useCallback(
    (stage: StageRow) => {
      const stageMatches = matches.filter((match) => match.stage_id === stage.id);
      const roundWinners: Record<number, string[]> = {};
      const roundLosers: Record<number, string[]> = {};
      stageMatches.filter((match) => match.state === "done" && match.winner).forEach((match) => {
        const pair = match.participants as { p0?: string | null; p1?: string | null; teamA?: string[]; teamB?: string[] };
        if (pair.teamA && pair.teamB && (match.winner === "teamA" || match.winner === "teamB")) {
          const winningTeam = match.winner === "teamA" ? pair.teamA : pair.teamB;
          const losingTeam = match.winner === "teamA" ? pair.teamB : pair.teamA;
          roundWinners[match.round] = [...(roundWinners[match.round] ?? []), ...winningTeam];
          roundLosers[match.round] = [...(roundLosers[match.round] ?? []), ...losingTeam];
          return;
        }
        roundWinners[match.round] = [...(roundWinners[match.round] ?? []), match.winner as string];
        const individual = [pair.p0, pair.p1].filter((item): item is string => Boolean(item));
        roundLosers[match.round] = [
          ...(roundLosers[match.round] ?? []),
          ...individual.filter((participantId) => participantId !== match.winner),
        ];
      });
      const finalRound = stageMatches.filter((match) => match.external_id !== "TERCEIRO-LUGAR")
        .reduce((highest, match) => Math.max(highest, match.round), 0);
      const semifinalLosers = roundLosers[finalRound - 1] ?? [];
      if (stage.format_type === "group_stage") {
        const config = stage.format_config as GroupStageConfig;
        const results = matchRowsToGroupResults(stageMatches);
        const tables = (stage.generated_data?.groups ?? []).map((group) =>
          computeGroupStandings(group, results, config)
        );
        const ranking = tables
          .flat()
          .sort(
            (a, b) =>
              a.position - b.position ||
              b.points - a.points ||
              b.goalDiff - a.goalDiff ||
              b.scoreFor - a.scoreFor ||
              b.wins - a.wins
          )
          .map((row) => row.playerId);
        return { ranking, grupos: tables.map((table) => table.map((row) => row.playerId)), roundWinners, roundLosers, semifinalLosers };
      }

      return {
        ranking: computeFinalRanking(
          stage.format_type,
          stageMatches,
          stage.format_config,
          stage.generated_data
        ),
        grupos: undefined,
        roundWinners,
        roundLosers,
        semifinalLosers,
      };
    },
    [matches]
  );

  /**
   * Monta a revisão da passagem: aplica as rotas de TODAS as fases de origem
   * concluídas e junta quem entra na fase de destino. É o que o organizador
   * confere antes de confirmar — quem classificou, quem caiu na repescagem,
   * quem foi eliminado.
   */
  function openReview(dest: StageRow) {
    setError("");
    const sourceIds = [...new Set(rotas.filter((r) => r.faseDestinoId === dest.id).map((r) => r.faseOrigemId))];
    const resolucoes = sourceIds.map((sid) => {
      const src = stages.find((st) => st.id === sid)!;
      const daFase = rotas.filter((r) => r.faseOrigemId === sid);
      const { ranking, grupos, roundWinners, roundLosers, semifinalLosers } = routingDataOf(src);
      return {
        sourceId: sid,
        rotas: daFase,
        resolucao: resolverRotas(ranking, daFase, { grupos, roundWinners, roundLosers, semifinalLosers }),
      };
    });

    const entrantes = participantesDaFase(dest.id, resolucoes);
    if (entrantes.length < 2) {
      setError("Não há classificados suficientes para gerar esta fase.");
      return;
    }

    const grupos = resolucoes.flatMap(({ resolucao }) =>
      resolucao.destinos
        .filter((d) => d.participantes.length > 0)
        .map((d) => ({
          titulo: d.rotaNome,
          situacao:
            d.faseDestinoId === dest.id
              ? SITUACAO_LABEL[d.situacao]
              : d.faseDestinoId === null
                ? "Eliminado"
                : `${SITUACAO_LABEL[d.situacao]} → outra fase`,
          nomes: d.participantes.map((pid) => nameById[pid] ?? "?"),
        }))
    );

    const applications = resolucoes.flatMap(({ sourceId, rotas: sourceRoutes, resolucao }) =>
      resolucao.destinos.map((resolved) => ({
        route_id: resolved.rotaId,
        tournament_id: id,
        source_phase_id: sourceId,
        destination_phase_id: resolved.faseDestinoId,
        participant_ids: resolved.participantes,
        automatic: sourceRoutes.find((route) => route.id === resolved.rotaId)?.automatic ?? true,
      }))
    );
    setRouteJustification("");
    setReview({ dest, entrantes, grupos, applications });
  }

  /** Confirmação da revisão: gera as partidas da fase de destino. */
  async function generateFromRoutes() {
    if (!review) return;
    const { dest, entrantes } = review;
    setAdvancing(true);
    setError("");
    try {
      if (review.applications.some((application) => !application.automatic) && !routeJustification.trim()) {
        throw new Error("Informe a justificativa para aplicar as rotas manuais.");
      }
      const gameIds = gamesForGeneration;
      let generatedData: StageGeneratedData | null = null;
      let rows;
      if (dest.format_type === "group_stage") {
        const built = buildGroupStageRows(id, dest.id, entrantes, gameIds, dest.format_config as GroupStageConfig);
        rows = built.rows;
        generatedData = { groups: built.groups };
      } else {
        rows = buildInitialMatchRows(id, dest.id, dest.format_type, entrantes, gameIds, dest.format_config);
      }

      const sourceIds = [...new Set(rotas.filter((r) => r.faseDestinoId === dest.id).map((r) => r.faseOrigemId))];
      const routeApplications = review.applications.map((application) => ({
          ...application,
          justification: application.automatic
            ? routeJustification.trim() || null
            : routeJustification.trim(),
        }));
      const response = await fetch("/api/organizador/fases/gerar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tournamentId: id,
          stageId: dest.id,
          matches: rows,
          generatedData,
          sourceStageIds: sourceIds,
          routeApplications,
          justification: routeJustification.trim() || "Passagem de fase revisada",
        }),
      });
      const payload = await response.json() as { error?: { message?: string } | string };
      if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : payload.error?.message ?? "Não foi possível gerar a fase.");

      setReview(null);
      setRouteJustification("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar a fase.");
    } finally {
      setAdvancing(false);
    }
  }

  // Pódio "ao vivo": a última fase que já tem resultado manda, porque é ela
  // que decide o torneio. É só uma prévia — o pódio oficial é o congelado em
  // tournament.podium no momento da finalização.
  const livePodium: Podium = useMemo(() => {
    const lastPlayed = [...stages]
      .reverse()
      .find((s) => matches.some((m) => m.stage_id === s.id && m.state === "done"));
    if (!lastPlayed) {
      return { champion: null, runnerUp: null, third: null, exceptional: false, reason: null };
    }
    const podiumIds = computeStagePodium(
      lastPlayed.format_type,
      matches.filter((m) => m.stage_id === lastPlayed.id),
      lastPlayed.format_config,
      lastPlayed.generated_data
    );
    return {
      champion: podiumIds.champion ? nameById[podiumIds.champion] ?? null : null,
      runnerUp: podiumIds.runnerUp ? nameById[podiumIds.runnerUp] ?? null : null,
      third: podiumIds.sharedThird.length > 1
        ? `${podiumIds.sharedThird.map((playerId) => nameById[playerId] ?? playerId).join(" e ")} (compartilhado)`
        : podiumIds.third ? nameById[podiumIds.third] ?? null : null,
      exceptional: false,
      reason: null,
    };
  }, [stages, matches, nameById]);

  // Classificação geral do torneio (todas as fases combinadas). Só faz sentido
  // com o torneio fechado; é a mesma usada no relatório em PDF.
  const classificacaoGeral = useMemo(
    () =>
      tournament?.status === "completed"
        ? classificacaoGeralDoTorneio(stages, matches, rotas)
        : [],
    [tournament?.status, stages, matches, rotas]
  );

  const nextPendingMatch = useMemo(() => {
    const stagePosition = new Map(stages.map((stage) => [stage.id, stage.position]));
    return [...matches]
      .filter(
        (match) =>
          match.state === "pending" &&
          !Boolean((match.format_data as { isBye?: boolean }).isBye)
      )
      .sort((a, b) => {
        if (a.scheduled_at && b.scheduled_at) {
          const scheduled = new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
          if (scheduled !== 0) return scheduled;
        } else if (a.scheduled_at) return -1;
        else if (b.scheduled_at) return 1;
        return (
          (stagePosition.get(a.stage_id) ?? 0) - (stagePosition.get(b.stage_id) ?? 0) ||
          a.round - b.round ||
          a.position - b.position
        );
      })[0] ?? null;
  }, [matches, stages]);

  if (!tournament) return <PageLoading />;

  const resumeStep = getTournamentResumeStep(id, {
    stageCount: stages.length,
    gameCount: games.length,
    playerCount: players.length,
  });
  const canResumeSetup = organizer && tournament.status !== "completed" && matches.length === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle
          subtitle={`${stages.length} ${stages.length === 1 ? "fase" : "fases"} · ${players.length} jogadores`}
        >
          {tournament.name}
        </PageTitle>
        <div className="hidden flex-wrap gap-2 sm:flex">
          <Link
            href={`/torneios/${id}/fases`}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-highlight bg-surface-secondary px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:bg-surface-elevated"
          >
            Fases e rotas
          </Link>
          <Link
            href={`/torneios/${id}/historico`}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border-highlight bg-surface-secondary px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:bg-surface-elevated"
          >
            Histórico
          </Link>
          <a
            href={`/api/torneios/${id}/relatorio`}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-brand-gold/50 bg-brand-gold/10 px-4 py-2.5 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/20"
          >
            Baixar relatório PDF
          </a>
        </div>
        <details className="relative sm:hidden">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-center rounded-xl border border-border-highlight bg-surface-secondary px-4 text-sm font-semibold text-text-primary marker:hidden">
            Mais ações
          </summary>
          <div className="absolute right-0 z-20 mt-2 flex w-56 flex-col overflow-hidden rounded-xl border border-border-highlight bg-surface-elevated p-1 shadow-2xl">
            <Link href={`/torneios/${id}/fases`} className="flex min-h-12 items-center rounded-lg px-3 text-sm font-semibold text-text-primary">
              Fases e rotas
            </Link>
            <Link href={`/torneios/${id}/historico`} className="flex min-h-12 items-center rounded-lg px-3 text-sm font-semibold text-text-primary">
              Histórico
            </Link>
            <a href={`/api/torneios/${id}/relatorio`} className="flex min-h-12 items-center rounded-lg px-3 text-sm font-semibold text-brand-gold">
              Baixar relatório PDF
            </a>
          </div>
        </details>
      </div>

      {canResumeSetup && (
        <Card className="mt-6 border-brand-cyan/40 bg-gradient-to-br from-brand-cyan/10 via-surface-secondary to-brand-purple/10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <Badge tone="cyan">Configuração em andamento</Badge>
              <h2 className="mt-3 font-display text-xl font-bold text-text-primary">
                Continue de onde parou
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                <span className="font-semibold text-text-primary">Próxima etapa: {resumeStep.nextStep}.</span>{" "}
                {resumeStep.description}
              </p>
            </div>
            <Link
              href={resumeStep.href}
              className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-lg bg-gradient-to-r from-brand-cyan to-brand-purple px-5 py-3 text-center text-sm font-bold text-white shadow-lg shadow-brand-purple/15 transition hover:brightness-110 sm:min-w-52"
            >
              Continuar configuração
            </Link>
          </div>
        </Card>
      )}

      {tournament.status === "in_progress" && nextPendingMatch && (
        <section className="mt-6" aria-labelledby="proxima-partida">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div>
              <p id="proxima-partida" className="text-xs font-bold uppercase tracking-[0.16em] text-brand-cyan">
                Próxima partida
              </p>
              <p className="mt-1 text-xs text-text-muted">
                {stages.find((stage) => stage.id === nextPendingMatch.stage_id)?.name}
                {nextPendingMatch.scheduled_at
                  ? ` · ${new Date(nextPendingMatch.scheduled_at).toLocaleString("pt-BR")}`
                  : " · pronta para jogar"}
              </p>
            </div>
            <Badge tone="purple">Agora</Badge>
          </div>
          <ul>
            <MatchRowItem
              match={nextPendingMatch}
              tournamentId={id}
              nameById={nameById}
              avatarById={avatarById}
              gameNameById={gameNameById}
              isRoundRobin={
                stages.find((stage) => stage.id === nextPendingMatch.stage_id)?.format_type ===
                "round_robin_doubles"
              }
            />
          </ul>
        </section>
      )}

      {tournament.status === "completed" && tournament.podium && (
        <div className="mt-6">
          <Card>
            <div className="flex items-center gap-2">
              <Badge tone="success">Concluído</Badge>
              {tournament.completed_at && (
                <span className="text-xs text-text-muted">
                  em {new Date(tournament.completed_at).toLocaleDateString("pt-BR")}
                </span>
              )}
            </div>
            <p className="mt-3 font-display text-2xl font-extrabold text-brand-gold">
              🏆 {tournament.podium.champion ?? "—"}
            </p>
            <p className="mt-1 text-sm text-text-secondary">
              2º {tournament.podium.runnerUp ?? "—"} · 3º {tournament.podium.third ?? "—"}
            </p>
            {tournament.podium.exceptional && (
              <p className="mt-2 text-xs text-warning">
                Finalizado em caráter excepcional: {tournament.podium.reason}
              </p>
            )}
          </Card>
        </div>
      )}

      {classificacaoGeral.length > 0 && (
        <div className="mt-6">
          <Card>
            <div className="flex items-center gap-2">
              <Badge tone="gold">Classificação geral</Badge>
              <span className="text-xs text-text-muted">todas as fases combinadas</span>
            </div>
            <ol className="mt-4 flex flex-col gap-1.5">
              {classificacaoGeral.map((linha, i) => (
                <li
                  key={linha.playerId}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2 ${i === 0 ? "bg-brand-gold/10" : "bg-surface-secondary"}`}
                >
                  <span className={`w-7 shrink-0 text-center font-display text-sm font-bold ${i === 0 ? "text-brand-gold" : "text-text-muted"}`}>
                    {linha.position}º
                  </span>
                  <Avatar name={nameById[linha.playerId] ?? "?"} avatarPath={avatarById[linha.playerId]} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary">
                    {nameById[linha.playerId] ?? "—"}
                  </span>
                  <span className="shrink-0 text-xs text-text-muted">
                    {i === 0 ? "Campeão" : `até ${linha.stageName}`}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}

      {error && (
        <div className="mt-6">
          <Alert>{error}</Alert>
        </div>
      )}

      {swissReview && (
        <Card className="mt-6 border-brand-cyan/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-display text-lg font-bold text-text-primary">Revisar próxima rodada</p>
              <p className="mt-1 text-sm text-text-secondary">
                Confira ou ajuste os adversários antes de criar as partidas.
              </p>
            </div>
            <Badge tone="cyan">{swissReview.stage.name}</Badge>
          </div>
          {swissReview.repeatedPairs.length > 0 && (
            <div className="mt-4"><Alert>
              Não existe uma combinação totalmente inédita. Revise os confrontos repetidos e registre uma justificativa.
            </Alert></div>
          )}
          <div className="mt-4 space-y-3">
            {swissReview.rows.map((row, rowIndex) => {
              const pair = row.participants as { p0: string; p1: string | null };
              return (
                <div key={row.external_id} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <select value={pair.p0}
                    onChange={(event) => setSwissReview((current) => current ? {
                      ...current,
                      rows: current.rows.map((item, index) => index === rowIndex
                        ? { ...item, participants: { ...(item.participants as Record<string, unknown>), p0: event.target.value } }
                        : item),
                    } : null)}
                    className="rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary">
                    {swissReview.playerIds.map((playerId) => <option key={playerId} value={playerId}>{nameById[playerId] ?? playerId}</option>)}
                  </select>
                  <span className="text-text-muted">×</span>
                  {pair.p1 ? (
                    <select value={pair.p1}
                      onChange={(event) => setSwissReview((current) => current ? {
                        ...current,
                        rows: current.rows.map((item, index) => index === rowIndex
                          ? { ...item, participants: { ...(item.participants as Record<string, unknown>), p1: event.target.value } }
                          : item),
                      } : null)}
                      className="rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary">
                      {swissReview.playerIds.map((playerId) => <option key={playerId} value={playerId}>{nameById[playerId] ?? playerId}</option>)}
                    </select>
                  ) : <span className="rounded-lg border border-border-default px-3 py-2 text-sm font-semibold text-text-muted">Folga</span>}
                </div>
              );
            })}
          </div>
          <textarea value={swissJustification} onChange={(event) => setSwissJustification(event.target.value)}
            maxLength={500} placeholder="Justificativa obrigatória quando houver confronto repetido"
            className="mt-4 min-h-20 w-full rounded-lg border border-border-default bg-background-tertiary p-3 text-sm text-text-primary" />
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Button onClick={confirmSwissRound} loading={advancing}>Confirmar e criar rodada</Button>
            <Button variant="secondary" onClick={() => setSwissReview(null)} disabled={advancing}>Cancelar revisão</Button>
          </div>
        </Card>
      )}

      <div className="mt-8 grid grid-cols-2 gap-1 rounded-xl border border-border-default bg-surface-secondary p-1">
        {([
          ["fases", "Chaves e tabelas"],
          ["partidas", "Partidas"],
        ] as const).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            onClick={() => setAba(valor)}
            className={`min-h-11 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              aba === valor
                ? "bg-surface-primary text-text-primary shadow-sm"
                : "text-text-muted hover:text-text-secondary"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-8">
        {stages.map((stage, i) => {
          const stageMatches = matches.filter((m) => m.stage_id === stage.id);
          const nextStage = stages[i + 1];
          const isRoundRobin = stage.format_type === "round_robin_doubles";
          const isTableFormat =
            stage.format_type === "round_robin" || stage.format_type === "fixed_doubles";
          const isGroups = stage.format_type === "group_stage";
          const isSwiss = stage.format_type === "swiss";
          const isElimination =
            stage.format_type === "single_elimination" ||
            stage.format_type === "double_elimination";
          const stageAdjustmentRows = adjustments.filter((item) => item.stage_id === stage.id);
          const stageAdjustments = stageAdjustmentRows.map((item) => ({
            participantId: item.participant_id,
            points: Number(item.points),
            reason: item.reason,
          }));
          const adjustmentOptions = adjustmentOptionsForStage(stageMatches, nameById, stage.format_type);

          const swissConfig = stage.format_config as SwissConfig;
          const swissResults = isSwiss ? matchRowsToSwissResults(stageMatches) : [];
          const swissDone = isSwiss && isSwissComplete(swissResults, swissConfig);
          const swissRoundOpen =
            isSwiss && stageMatches.some((m) => m.state === "pending");

          const tiebreakStatus = getTiebreakStatus(
            stage.format_type,
            stageMatches,
            stage.format_config,
            stage.generated_data
          );
          const complete = isSwiss
            ? swissDone
            : tiebreakStatus.enabled
              ? tiebreakStatus.resolved
              : isStageComplete(stageMatches);

          return (
            <section key={stage.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Badge tone={stage.status === "in_progress" ? "purple" : stage.status === "completed" ? "success" : "neutral"}>
                    {i + 1}ª fase
                  </Badge>
                  <h2 className="font-display text-lg font-bold text-text-primary">{stage.name}</h2>
                </div>
                {aba === "fases" && isElimination && stageMatches.length > 0 && (
                  <Link
                    href={`/torneios/${id}/chave?fase=${stage.id}`}
                    className="text-sm font-medium text-brand-cyan hover:underline"
                  >
                    Tela cheia →
                  </Link>
                )}
              </div>

              {aba === "fases" && (<>
              {stageMatches.length === 0 &&
                (() => {
                  const entradas = rotas.filter((r) => r.faseDestinoId === stage.id);
                  if (entradas.length === 0) {
                    return (
                      <p className="mt-3 text-sm text-text-muted">
                        Esta fase ainda não foi gerada.
                        {stage.advance_count
                          ? ` Os ${stage.advance_count} melhores da fase anterior avançam para cá.`
                          : ""}
                      </p>
                    );
                  }

                  const origens = [...new Set(entradas.map((r) => r.faseOrigemId))]
                    .map((sid) => stages.find((st) => st.id === sid))
                    .filter((st): st is StageRow => Boolean(st));
                  const pendentes = origens.filter((st) => !stageDone(st));

                  if (pendentes.length > 0) {
                    return (
                      <p className="mt-3 text-sm text-text-muted">
                        Aguardando: {pendentes.map((st) => st.name).join(", ")}.{" "}
                        {entradas
                          .filter((r) => r.faseDestinoId === stage.id)
                          .map((r) => r.nome)
                          .join(" + ")}{" "}
                        entram nesta fase.
                      </p>
                    );
                  }

                  return (
                    <div className="mt-3">
                      <Card highlight>
                        <p className="text-sm text-text-secondary">
                          Todas as fases de origem terminaram. Revise quem avança antes de gerar as
                          partidas.
                        </p>
                        {organizer && <Button onClick={() => openReview(stage)} className="mt-3 w-full">
                          Revisar e gerar {stage.name}
                        </Button>}
                      </Card>
                    </div>
                  );
                })()}

              {isElimination && stageMatches.length > 0 && (
                <div className="mt-4">
                  <StageBracket
                    stage={stage}
                    matches={stageMatches}
                    tournamentId={id}
                    playerById={playerById}
                    gameNameById={gameNameById}
                  />
                </div>
              )}

              {isRoundRobin && stageMatches.length > 0 && (
                <StandingsTable
                  matches={stageMatches}
                  config={{ ...(stage.format_config as RoundRobinDoublesConfig), adjustments: stageAdjustments }}
                  nameById={nameById}
                  avatarById={avatarById}
                  stageName={stage.name}
                  qualifySlots={nextStage?.advance_count ?? undefined}
                  stageId={stage.id}
                  routes={routes}
                  stages={stages}
                  nextStageName={nextStage?.name}
                  isFinal={complete}
                />
              )}

              {isTableFormat && stageMatches.length > 0 && (
                <RoundRobinTable
                  matches={stageMatches}
                  config={{ ...(stage.format_config as RoundRobinConfig), adjustments: stageAdjustments }}
                  nameById={nameById}
                  avatarById={avatarById}
                  stageName={stage.name}
                  fixedDoubles={stage.format_type === "fixed_doubles"}
                  stageId={stage.id}
                  routes={routes}
                  stages={stages}
                  nextStageName={nextStage?.name}
                  isFinal={complete}
                />
              )}

              {isGroups && stageMatches.length > 0 && (
                <GroupTables stage={stage} matches={stageMatches} nameById={nameById}
                  avatarById={avatarById}
                  adjustments={stageAdjustments} routes={routes} stages={stages}
                  nextStageName={nextStage?.name} isFinal={complete} />
              )}

              {isSwiss && stageMatches.length > 0 && (
                <SwissTable
                  matches={stageMatches}
                  config={{ ...swissConfig, adjustments: stageAdjustments }}
                  nameById={nameById}
                  avatarById={avatarById}
                  stageName={stage.name}
                  qualifySlots={nextStage?.advance_count ?? undefined}
                  stageId={stage.id}
                  routes={routes}
                  stages={stages}
                  nextStageName={nextStage?.name}
                  isFinal={complete}
                />
              )}

              {tiebreakStatus.enabled && tiebreakStatus.regularComplete &&
                (tiebreakStatus.pendingMatches.length > 0 ||
                  tiebreakStatus.completedMatches.length > 0 ||
                  tiebreakStatus.unresolvedGroups.length > 0) && (
                <Card className="mt-4 border-brand-purple/35">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-text-primary">Partida de desempate</p>
                      <p className="mt-1 text-xs text-text-muted">
                        Não concede pontos adicionais; serve somente para definir a ordem na classificação.
                      </p>
                    </div>
                    <Badge tone={tiebreakStatus.resolved ? "success" : "purple"}>
                      {tiebreakStatus.resolved ? "Desempate concluído" : "Desempate necessário"}
                    </Badge>
                  </div>

                  {tiebreakStatus.pendingMatches.length > 0 ? (
                    <p className="mt-3 text-sm text-text-secondary">
                      {tiebreakStatus.pendingMatches.length === 1
                        ? "Há uma partida de desempate pendente."
                        : `Há ${tiebreakStatus.pendingMatches.length} partidas de desempate pendentes.`}
                    </p>
                  ) : tiebreakStatus.unresolvedGroups.length > 0 ? (
                    <>
                      <div className="mt-3 space-y-2">
                        {tiebreakStatus.unresolvedGroups.map((group, groupIndex) => (
                          <p key={`${group.points}-${group.groupIndex ?? "fase"}-${groupIndex}`}
                            className="rounded-lg bg-background-tertiary px-3 py-2 text-sm text-text-secondary">
                            <span className="font-semibold text-text-primary">{group.points} pontos:</span>{" "}
                            {group.participantIds.map((participantId) => nameById[participantId] ?? participantId).join(" · ")}
                          </p>
                        ))}
                      </div>
                      {organizer ? (
                        <Button onClick={() => createTiebreakMatches(stage, tiebreakStatus)}
                          loading={advancing} className="mt-3 w-full">
                          Criar {tiebreakMatchCount(tiebreakStatus)} {tiebreakMatchCount(tiebreakStatus) === 1
                            ? "partida de desempate"
                            : "partidas de desempate"}
                        </Button>
                      ) : (
                        <p className="mt-3 text-xs text-text-muted">Aguardando o organizador criar o desempate.</p>
                      )}
                    </>
                  ) : null}
                </Card>
              )}

              {organizer && stageMatches.length > 0 && (isRoundRobin || isTableFormat || isGroups || isSwiss) && (
                <StandingAdjustments
                  tournamentId={id}
                  stageId={stage.id}
                  options={adjustmentOptions}
                  adjustments={stageAdjustmentRows}
                  onChanged={load}
                />
              )}
              </>)}

              {aba === "partidas" && (<>
              {stageMatches.length === 0 && (
                <p className="mt-3 text-sm text-text-muted">
                  Nenhuma partida gerada nesta fase ainda. Veja a aba “Chaves e tabelas”.
                </p>
              )}
              {organizer && isSwiss && stageMatches.length > 0 && !swissDone && !swissRoundOpen && (
                <div className="mt-4">
                  <Card highlight>
                    <p className="text-sm text-text-secondary">
                      Rodada concluída. Os pareamentos da próxima rodada são calculados a partir da
                      classificação atual, sem repetir confrontos.
                    </p>
                    <Button
                      onClick={() => prepareNextSwissRound(stage)}
                      loading={advancing}
                      className="mt-3 w-full"
                    >
                      Revisar próxima rodada
                    </Button>
                  </Card>
                </div>
              )}

              {stageMatches.length > 0 && (() => {
                /*
                 * Uma rodada por bloco, em vez de todas as partidas numa lista
                 * corrida: com muitos participantes o organizador rolava por
                 * dezenas de linhas para achar a partida que ia marcar. Só o
                 * bloco da rodada em disputa abre sozinho; os demais mostram o
                 * resumo fechados.
                 */
                const blocos = agruparPartidasPorRodada(stage.format_type, stageMatches);
                const rodadaEmDisputa = blocos.findIndex((bloco) =>
                  bloco.partidas.some((partida) => partida.state === "pending")
                );
                return (
                  <div className="mt-4 flex flex-col gap-2">
                    {blocos.map((bloco, indice) => {
                      const folga = isRoundRobin ? folgaDaRodada(bloco.partidas, nameById) : null;
                      return (
                        <Collapsible
                          key={`${stage.id}-${bloco.chave}`}
                          title={bloco.titulo}
                          hint={`${resumoDoBloco(bloco.partidas)}${folga ? ` · Folga: ${folga}` : ""}`}
                          defaultOpen={indice === rodadaEmDisputa}
                        >
                          {folga && (
                            <p className="text-xs text-text-muted">Folga nesta rodada: {folga}</p>
                          )}
                          <ul className="flex flex-col gap-2">
                            {bloco.partidas.map((m) => (
                              <MatchRowItem
                                key={m.id}
                                match={m}
                                tournamentId={id}
                                nameById={nameById}
                                avatarById={avatarById}
                                gameNameById={gameNameById}
                                isRoundRobin={isRoundRobin}
                              />
                            ))}
                          </ul>
                        </Collapsible>
                      );
                    })}
                  </div>
                );
              })()}
              </>)}

              {aba === "fases" && organizer && rotas.length === 0 && complete && nextStage && stageMatches.length > 0 && (
                <div className="mt-4">
                  <Card highlight>
                    <p className="text-sm text-text-secondary">
                      Fase concluída. Os{" "}
                      <span className="font-semibold text-text-primary">
                        {nextStage.advance_count}
                      </span>{" "}
                      melhores avançam para{" "}
                      <span className="font-semibold text-text-primary">{nextStage.name}</span>.
                    </p>
                    <Button
                      onClick={() => advanceToNextStage(stage, nextStage)}
                      loading={advancing}
                      disabled={matches.some((m) => m.stage_id === nextStage.id)}
                      className="mt-3 w-full"
                    >
                      Gerar {nextStage.name}
                    </Button>
                  </Card>
                </div>
              )}
            </section>
          );
        })}
      </div>

      <TournamentActions
        tournament={tournament}
        stages={stages}
        matches={matches}
        podium={livePodium}
        onChanged={load}
      />

      {review && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          onClick={() => !advancing && setReview(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rev-titulo"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border-highlight bg-surface-primary p-5 shadow-2xl"
          >
            <h2 id="rev-titulo" className="font-display text-lg font-bold text-text-primary">
              Revisão — {review.dest.name}
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {review.entrantes.length} participantes entram nesta fase.
            </p>

            <div className="mt-4 flex flex-col gap-3">
              {review.grupos.map((g, i) => (
                <div key={i} className="rounded-lg border border-border-default bg-background-tertiary p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {g.titulo} · {g.situacao}
                  </p>
                  <p className="mt-1 text-sm text-text-primary">{g.nomes.join(" · ")}</p>
                </div>
              ))}
            </div>

            <textarea
              value={routeJustification}
              onChange={(event) => setRouteJustification(event.target.value)}
              maxLength={500}
              placeholder={review.applications.some((application) => !application.automatic)
                ? "Justificativa obrigatória para aplicar rotas manuais"
                : "Observação da passagem de fase (opcional)"}
              className="mt-4 min-h-20 w-full rounded-lg border border-border-default bg-background-tertiary p-3 text-sm text-text-primary"
            />

            {error && (
              <div className="mt-3">
                <Alert>{error}</Alert>
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <Button onClick={generateFromRoutes} loading={advancing}>
                Confirmar e gerar partidas
              </Button>
              <Button variant="secondary" onClick={() => setReview(null)} disabled={advancing}>
                Voltar
              </Button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function adjustmentReason(
  adjustments: { participantId: string; points: number; reason?: string | null }[] | undefined,
  participantId: string
) {
  const items = (adjustments ?? []).filter((item) => item.participantId === participantId);
  if (items.length === 0) return undefined;
  return items
    .map((item) => `${item.points > 0 ? "+" : ""}${item.points}: ${item.reason || "ajuste manual"}`)
    .join("; ");
}

function adjustmentOptionsForStage(
  matches: MatchRow[],
  nameById: Record<string, string>,
  formatType: string
): AdjustmentParticipantOption[] {
  const labels = new Map<string, string>();
  for (const match of matches) {
    const participants = match.participants as Record<string, unknown>;
    if (formatType === "round_robin_doubles") {
      for (const key of ["teamA", "teamB"] as const) {
        const members = Array.isArray(participants[key])
          ? (participants[key] as unknown[]).filter((value): value is string => typeof value === "string")
          : [];
        for (const member of members) labels.set(member, nameById[member] ?? "Participante");
      }
      continue;
    }
    for (const [idKey, labelKey, teamKey] of [
      ["p0", "label0", "team0"],
      ["p1", "label1", "team1"],
    ] as const) {
      const participantId = typeof participants[idKey] === "string" ? participants[idKey] as string : "";
      if (!participantId) continue;
      const team = Array.isArray(participants[teamKey])
        ? (participants[teamKey] as unknown[]).filter((value): value is string => typeof value === "string")
        : [];
      const explicit = typeof participants[labelKey] === "string" ? participants[labelKey] as string : "";
      labels.set(
        participantId,
        explicit || (team.length ? team.map((id) => nameById[id] ?? "?").join(" + ") : nameById[participantId] ?? "Participante")
      );
    }
  }
  return [...labels].map(([id, name]) => ({ id, name }));
}

type TableRoutingProps = {
  stageId: string;
  routes: RouteRow[];
  stages: StageRow[];
  nextStageName?: string;
  isFinal: boolean;
};

function fallbackZone(
  situation: NonNullable<ClassificationRow["situation"]>,
  destination?: string
) {
  if (situation === "repescagem") {
    return { destination: destination ?? "Repescagem", zoneLabel: destination ? `Repescagem · ${destination}` : "Repescagem" };
  }
  if (situation === "eliminado") return { destination: "Encerrado", zoneLabel: "Eliminados" };
  if (situation === "classificado") {
    return { destination: destination ?? "Próxima fase", zoneLabel: `Classificados para ${destination ?? "a próxima fase"}` };
  }
  return { destination: undefined, zoneLabel: undefined };
}

function tiebreakMatchCount(status: TiebreakStatus): number {
  return status.unresolvedGroups.reduce(
    (total, group) => total + (group.participantIds.length * (group.participantIds.length - 1)) / 2,
    0
  );
}

function StandingsTable({
  matches,
  config,
  nameById,
  avatarById,
  stageName,
  qualifySlots,
  stageId,
  routes,
  stages,
  nextStageName,
  isFinal,
}: {
  matches: MatchRow[];
  config: RoundRobinDoublesConfig;
  nameById: Record<string, string>;
  avatarById: Record<string, string>;
  stageName: string;
  /** Quantos avançam para a próxima fase (pinta a zona de classificação). */
  qualifySlots?: number;
} & TableRoutingProps) {
  const completed = matches.filter((m) => m.state === "done");
  const standings = computeStandings(
    completed.map((m) => {
      const p = m.participants as { teamA: string[]; teamB: string[] };
      return {
        teamA: p.teamA,
        teamB: p.teamB,
        winner: (m.winner as "teamA" | "teamB" | null) ?? null,
        resultType: m.result_type,
        scoreHome: m.score_data?.home,
        scoreAway: m.score_data?.away,
        isTiebreaker: isTiebreakMatch(m),
      };
    }),
    config
  );

  const played = completed.filter((match) => !isTiebreakMatch(match)).length;
  const routeZones = resolveClassificationZones(
    stageId,
    standings.map((standing) => standing.playerId),
    routes,
    stages
  );
  const rows: ClassificationRow[] = standings.map((s, i) => ({
    playerId: s.playerId,
    name: nameById[s.playerId] ?? "—",
    avatarPath: avatarById[s.playerId],
    position: i + 1,
    played: s.played,
    wins: s.wins,
    draws: s.draws,
    losses: s.losses,
    points: s.points,
    goalDiff: s.goalDiff,
    scoreFor: s.scoreFor,
    scoreAgainst: s.scoreAgainst,
    winRate: s.winRate,
    partners: s.partners,
    tiebreakReason: s.tiebreakReason,
    adjustmentReason: adjustmentReason(config.adjustments, s.playerId),
    situation: routeZones.get(s.playerId)?.situation ?? (qualifySlots
      ? i < qualifySlots ? "classificado" : "eliminado"
      : "neutro"),
    ...(routeZones.get(s.playerId) ?? fallbackZone(
      qualifySlots ? (i < qualifySlots ? "classificado" : "eliminado") : "neutro",
      i < (qualifySlots ?? 0) ? nextStageName : undefined
    )),
  }));

  return (
    <div className="mt-4">
      <ClassificationTable
        title={`Classificação — ${stageName}`}
        rows={rows}
        matchesPlayed={played}
        isFinal={isFinal}
      />
    </div>
  );
}

function RoundRobinTable({
  matches,
  config,
  nameById,
  avatarById,
  stageName,
  fixedDoubles,
  stageId,
  routes,
  stages,
  nextStageName,
  isFinal,
}: {
  matches: MatchRow[];
  config: RoundRobinConfig;
  nameById: Record<string, string>;
  avatarById: Record<string, string>;
  stageName: string;
  fixedDoubles: boolean;
} & TableRoutingProps) {
  const participantIds = [...new Set(matches.flatMap((match) => {
    const pair = match.participants as { p0?: string; p1?: string };
    return [pair.p0, pair.p1].filter((id): id is string => Boolean(id));
  }))];
  const results = matches.filter((match) => match.state === "done").map((match) => {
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
  });
  const teamLabels = new Map<string, string>();
  const membersByTeam = new Map<string, string[]>();
  if (fixedDoubles) {
    for (const match of matches) {
      const pair = match.participants as {
        p0: string; p1: string; label0?: string; label1?: string;
        team0?: string[]; team1?: string[];
      };
      const label = (explicit: string | undefined, members: string[] | undefined, fallback: string) =>
        explicit || members?.map((id) => nameById[id] ?? "?").join(" + ") || fallback;
      teamLabels.set(pair.p0, label(pair.label0, pair.team0, pair.p0));
      teamLabels.set(pair.p1, label(pair.label1, pair.team1, pair.p1));
      if (pair.team0) membersByTeam.set(pair.p0, pair.team0);
      if (pair.team1) membersByTeam.set(pair.p1, pair.team1);
    }
  }

  const standings = computeRoundRobinStandings(participantIds, results, config);
  const direct = Math.max(0, config.qualifyCount ?? 0);
  const repechage = Math.max(0, config.repechageCount ?? 0);
  const routeZones = resolveClassificationZones(
    stageId,
    standings.map((standing) => standing.participantId),
    routes,
    stages
  );
  const rows: ClassificationRow[] = standings.map((standing, index) => {
    const fallbackSituation: NonNullable<ClassificationRow["situation"]> = index < direct
      ? "classificado"
      : index < direct + repechage
        ? "repescagem"
        : direct + repechage > 0 ? "eliminado" : "neutro";
    const routed = routeZones.get(standing.participantId);
    return {
      playerId: standing.participantId,
      name: fixedDoubles
        ? teamLabels.get(standing.participantId) ?? standing.participantId
        : nameById[standing.participantId] ?? "—",
      avatarPath: fixedDoubles ? undefined : avatarById[standing.participantId],
      position: standing.position,
      played: standing.played,
      wins: standing.wins,
      draws: standing.draws,
      losses: standing.losses,
      points: standing.points,
      goalDiff: standing.goalDiff,
      scoreFor: standing.scoreFor,
      scoreAgainst: standing.scoreAgainst,
      winRate: standing.winRate,
      tiebreakReason: standing.tiebreakReason,
      adjustmentReason: adjustmentReason(config.adjustments, standing.participantId),
      situation: routed?.situation ?? fallbackSituation,
      ...(routed ?? fallbackZone(
        fallbackSituation,
        fallbackSituation === "classificado" ? nextStageName : undefined
      )),
    };
  });
  const individualRows: ClassificationRow[] = fixedDoubles && (config as FixedDoublesConfig).individualStandings
    ? standings.flatMap((standing, teamIndex) =>
        (membersByTeam.get(standing.participantId) ?? []).map((playerId, memberIndex) => ({
          ...rows[teamIndex],
          playerId,
          name: nameById[playerId] ?? "—",
          avatarPath: avatarById[playerId],
          position: teamIndex * 2 + memberIndex + 1,
        }))
      )
    : [];
  return (
    <div className="mt-4 space-y-4">
      <ClassificationTable
        title={`Classificação — ${stageName}`}
        rows={rows}
        matchesPlayed={results.filter((result) => !result.isTiebreaker).length}
        isFinal={isFinal}
      />
      {individualRows.length > 0 && (
        <ClassificationTable
          title={`Classificação individual — ${stageName}`}
          rows={individualRows}
          matchesPlayed={results.filter((result) => !result.isTiebreaker).length}
          isFinal={isFinal}
        />
      )}
    </div>
  );
}

function GroupTables({
  stage,
  matches,
  nameById,
  avatarById,
  adjustments,
  routes,
  stages,
  nextStageName,
  isFinal,
}: {
  stage: StageRow;
  matches: MatchRow[];
  nameById: Record<string, string>;
  avatarById: Record<string, string>;
  adjustments: { participantId: string; points: number; reason?: string | null }[];
  routes: RouteRow[];
  stages: StageRow[];
  nextStageName?: string;
  isFinal: boolean;
}) {
  const groups = (stage.generated_data as StageGeneratedData | null)?.groups ?? [];
  const config = { ...(stage.format_config as GroupStageConfig), adjustments };
  const results = matchRowsToGroupResults(matches);
  const qualifiedIds = new Set(computeQualified(groups, results, config));

  if (groups.length === 0) return null;

  const tables = groups.map((group) => computeGroupStandings(group, results, config));
  const routingRanking = tables
    .flat()
    .sort((a, b) => a.position - b.position || b.points - a.points || b.goalDiff - a.goalDiff || b.scoreFor - a.scoreFor)
    .map((row) => row.playerId);
  const routeZones = resolveClassificationZones(stage.id, routingRanking, routes, stages, {
    grupos: tables.map((table) => table.map((row) => row.playerId)),
  });

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      {groups.map((group, groupIndex) => {
        const table = tables[groupIndex];
        const groupMatches = matches.filter(
          (m) => (m.format_data as { groupIndex?: number })?.groupIndex === group.index
        );
        const played = groupMatches.filter((m) => m.state === "done" && !isTiebreakMatch(m)).length;

        const rows: ClassificationRow[] = table.map((r) => {
          const fallbackSituation: NonNullable<ClassificationRow["situation"]> = qualifiedIds.has(r.playerId)
            ? "classificado"
            : "eliminado";
          const routed = routeZones.get(r.playerId);
          return {
          playerId: r.playerId,
          name: nameById[r.playerId] ?? "—",
          avatarPath: avatarById[r.playerId],
          position: r.position,
          played: r.played,
          wins: r.wins,
          draws: r.draws,
          losses: r.losses,
          points: r.points,
          goalDiff: r.goalDiff,
          scoreFor: r.scoreFor,
          scoreAgainst: r.scoreAgainst,
          winRate: r.winRate,
          tiebreakReason: r.tiebreakReason,
          adjustmentReason: adjustmentReason(config.adjustments, r.playerId),
          situation: routed?.situation ?? fallbackSituation,
          ...(routed ?? fallbackZone(fallbackSituation, fallbackSituation === "classificado" ? nextStageName : undefined)),
          };
        });

        return (
          <ClassificationTable
            key={group.index}
            title={group.name}
            rows={rows}
            matchesPlayed={played}
            isFinal={isFinal}
          />
        );
      })}
    </div>
  );
}

function SwissTable({
  matches,
  config,
  nameById,
  avatarById,
  stageName,
  qualifySlots,
  stageId,
  routes,
  stages,
  nextStageName,
  isFinal,
}: {
  matches: MatchRow[];
  config: SwissConfig;
  nameById: Record<string, string>;
  avatarById: Record<string, string>;
  stageName: string;
  qualifySlots?: number;
} & TableRoutingProps) {
  const results = matchRowsToSwissResults(matches);
  const entrants = [
    ...new Set(
      [...matches]
        .sort((a, b) => a.round - b.round || a.position - b.position)
        .flatMap((m) => {
          const p = m.participants as { p0: string; p1: string | null };
          return p.p1 ? [p.p0, p.p1] : [p.p0];
        })
    ),
  ].map((id, i) => ({ id, seed: i + 1 }));

  const standings = computeSwissStandings(entrants, results, config);
  const playedRounds = matches.length > 0 ? Math.max(...matches.map((m) => m.round)) : 0;
  const played = matches.filter(
    (m) => m.state === "done" && !(m.format_data as { isBye?: boolean }).isBye
  ).length;

  const routeZones = resolveClassificationZones(
    stageId,
    standings.map((standing) => standing.playerId),
    routes,
    stages
  );
  const rows: ClassificationRow[] = standings.map((s, i) => {
    const fallbackSituation: NonNullable<ClassificationRow["situation"]> = qualifySlots
      ? i < qualifySlots ? "classificado" : "eliminado"
      : "neutro";
    const routed = routeZones.get(s.playerId);
    return {
    playerId: s.playerId,
    name: nameById[s.playerId] ?? "—",
    avatarPath: avatarById[s.playerId],
    position: i + 1,
    played: s.wins + s.losses + s.draws + s.byes,
    wins: s.wins,
    draws: s.draws,
    losses: s.losses,
    points: s.points,
    buchholz: s.buchholz,
    scoreFor: s.scoreFor,
    scoreAgainst: s.scoreAgainst,
    goalDiff: s.goalDiff,
    tiebreakReason: s.tiebreakReason,
    adjustmentReason: adjustmentReason(config.adjustments, s.playerId),
    situation: routed?.situation ?? fallbackSituation,
    ...(routed ?? fallbackZone(
      fallbackSituation,
      fallbackSituation === "classificado" ? nextStageName : undefined
    )),
    };
  });

  return (
    <div className="mt-4">
      <ClassificationTable
        title={`${stageName} — rodada ${playedRounds} de ${config.rounds}`}
        rows={rows}
        matchesPlayed={played}
        isFinal={isFinal}
      />
    </div>
  );
}

function MatchRowItem({
  match,
  tournamentId,
  nameById,
  avatarById,
  gameNameById,
  isRoundRobin,
}: {
  match: MatchRow;
  tournamentId: string;
  nameById: Record<string, string>;
  avatarById: Record<string, string>;
  gameNameById: Record<string, string>;
  isRoundRobin: boolean;
}) {
  const { organizer } = useOrganizer();
  const isBye = Boolean((match.format_data as { isBye?: boolean })?.isBye);
  const isRankingTiebreak = isTiebreakMatch(match);

  const label = isRoundRobin
    ? (() => {
        const p = match.participants as { teamA: [string, string]; teamB: [string, string] };
        const a = p.teamA.map((pid) => nameById[pid] ?? "?").join(" + ");
        const b = p.teamB.map((pid) => nameById[pid] ?? "?").join(" + ");
        return `${a}  vs  ${b}`;
      })()
    : (() => {
        const p = match.participants as {
          p0: string | null; p1: string | null; label0?: string; label1?: string;
          team0?: string[]; team1?: string[];
        };
        const teamName = (explicit: string | undefined, members: string[] | undefined) =>
          explicit || members?.map((id) => nameById[id] ?? "?").join(" + ");
        const a = p.p0 ? teamName(p.label0, p.team0) ?? nameById[p.p0] ?? "?" : "—";
        const b = p.p1 ? teamName(p.label1, p.team1) ?? nameById[p.p1] ?? "?" : "aguardando";
        return `${a}  vs  ${b}`;
      })();

  const winnerLabel = isRoundRobin
    ? (() => {
        const p = match.participants as { teamA: [string, string]; teamB: [string, string] };
        const team = match.winner === "teamA" ? p.teamA : p.teamB;
        return team.map((pid) => nameById[pid] ?? "?").join(" + ");
      })()
    : match.winner
      ? (() => {
          const p = match.participants as {
            p0?: string; p1?: string; label0?: string; label1?: string;
            team0?: string[]; team1?: string[];
          };
          if (match.winner === p.p0) {
            return p.label0 || p.team0?.map((id) => nameById[id] ?? "?").join(" + ") || nameById[match.winner] || match.winner;
          }
          if (match.winner === p.p1) {
            return p.label1 || p.team1?.map((id) => nameById[id] ?? "?").join(" + ") || nameById[match.winner] || match.winner;
          }
          return nameById[match.winner] ?? match.winner;
        })()
      : "Empate";

  const playable = match.state === "pending" && !isBye;

  // O jogo da partida pode morar em `game_id` (jogo único) ou, nas séries em
  // que cada round tem seu jogo, em `score_details`. A tela principal lia só o
  // primeiro, então série aparecia como "a escolher" mesmo já definida. Aqui
  // resolvemos os dois casos para o card refletir o que está no banco.
  const seriesGameNames = (match.score_details ?? [])
    .map((detail) => (detail.gameId ? gameNameById[detail.gameId] : null))
    .filter((name): name is string => Boolean(name));
  const singleGameName = match.game_id ? gameNameById[match.game_id] : null;
  const gameLine = singleGameName ?? (seriesGameNames.length > 0 ? seriesGameNames.join(" · ") : null);

  // Os ids de quem joga a partida, na ordem do confronto. Em duplas são os dois
  // de cada lado; individual, um de cada. Alimenta as fotinhas do card.
  const participantIds: string[] = isRoundRobin
    ? (() => {
        const p = match.participants as { teamA?: string[]; teamB?: string[] };
        return [...(p.teamA ?? []), ...(p.teamB ?? [])];
      })()
    : (() => {
        const p = match.participants as {
          p0?: string | null; p1?: string | null; team0?: string[]; team1?: string[];
        };
        const lado = (unico: string | null | undefined, time: string[] | undefined) =>
          time && time.length ? time : unico ? [unico] : [];
        return [...lado(p.p0, p.team0), ...lado(p.p1, p.team1)];
      })();

  return (
    <li>
      <Card className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {/* As fotinhas dos participantes, na ordem em que aparecem no confronto. */}
          {participantIds.length > 0 && (
            <span className="flex shrink-0 -space-x-1.5">
              {participantIds.slice(0, 4).map((pid, i) => (
                <span key={`${pid}-${i}`} className="rounded-full ring-2 ring-surface-primary">
                  <Avatar name={nameById[pid] ?? "?"} avatarPath={avatarById[pid]} size="sm" />
                </span>
              ))}
            </span>
          )}
          <div className="min-w-0">
          <p className="text-sm text-text-primary">
            {/* A rodada está no título do bloco; repetir "R1" em cada linha era ruído. */}
            {isRankingTiebreak && (
              <span className="mr-2 inline-flex rounded-full bg-brand-purple/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-violet">
                Desempate
              </span>
            )}
            {label}
          </p>
          {gameLine && (
            <p className="mt-0.5 text-xs text-text-muted">{gameLine}</p>
          )}
          {!gameLine && !isBye && (
            <p className="mt-0.5 text-xs text-warning">
              {match.state === "pending" ? "Jogo a escolher na hora" : "Sem jogo registrado"}
            </p>
          )}
          {(match.format_data as { gameAssignmentStyle?: string }).gameAssignmentStyle === "revezamento" && (
            <p className="mt-0.5 text-xs text-brand-cyan">Jogo 1x1 em revezamento · melhor de 3</p>
          )}
          </div>
        </div>

        {match.state === "done" ? (
          <Link
            href={`/torneios/${tournamentId}/partidas/${match.id}`}
            className="flex min-h-11 w-full items-center justify-end gap-2 rounded-lg px-2 sm:w-auto"
          >
            {match.score_data && (
              <span className="tabular font-display text-sm font-bold text-text-primary">
                {match.score_data.display}
              </span>
            )}
            <Badge tone="success">{winnerLabel}</Badge>
          </Link>
        ) : playable ? (
          <Link
            href={`/torneios/${tournamentId}/partidas/${match.id}`}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-cyan/10 px-4 text-sm font-semibold text-brand-cyan active:bg-brand-cyan/20 sm:min-h-11 sm:w-auto"
          >
            {organizer ? "Registrar resultado" : "Ver partida"}
          </Link>
        ) : (
          <Badge tone="neutral">{isBye ? "Folga" : "Aguardando"}</Badge>
        )}
      </Card>
    </li>
  );
}
