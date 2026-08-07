"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import {
  bracketMatchesToRowUpdates,
  rebuildSingleEliminationBracket,
  rebuildDoubleEliminationBracket,
} from "@/lib/formats";
import {
  planDownstreamReset,
  countAffectedResults,
  usesBracketProgression,
} from "@/lib/formats/editResult";
import { Button } from "@/components/ui/button";
import { LIMITS } from "@/lib/limits";
import { Alert, Badge, Card, PageLoading, PageTitle } from "@/components/ui";
import { Avatar } from "@/components/ui/avatar";
import { fetchAvatarByPlayerId } from "@/lib/avatars/tournament";
import { OrganizerRequired } from "@/components/organizer/organizer-required";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { organizerDb } from "@/lib/supabase/protected-client";
import {
  chooseRandomGame,
  gameChoiceRuleForRound,
  gameSelectionModeLabel,
  minimumBestOfForGameSelection,
  normalizeGameSelectionConfig,
  resolveGameSelectionMode,
  usesRoundGameChoices,
  type GameSelectionConfig,
  type GameSelectionMode,
} from "@/lib/games/selection";
import type {
  GamePoolRow,
  MatchRow,
  PlayerRow,
  StageRow,
  EliminationConfig,
  ScoreData,
  ScoreDetail,
} from "@/lib/supabase/types";

type ScoreMode = "simples" | "sets" | "mapas" | "rounds" | "corridas" | "acumulado";
type MatchEvent = {
  id: number;
  action: string;
  justification: string | null;
  created_at: string;
  previous_data: unknown;
  new_data: unknown;
};

export default function RecordMatchPage() {
  const { id, matchId } = useParams<{ id: string; matchId: string }>();
  const router = useRouter();
  const { organizer } = useOrganizer();

  const [stages, setStages] = useState<StageRow[]>([]);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [games, setGames] = useState<GamePoolRow[]>([]);
  const [history, setHistory] = useState<MatchEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [home, setHome] = useState(0);
  const [away, setAway] = useState(0);
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [scoreMode, setScoreMode] = useState<ScoreMode>("simples");
  const [details, setDetails] = useState<ScoreDetail[]>([]);
  const [notes, setNotes] = useState("");
  const [selectedGameId, setSelectedGameId] = useState("");

  const load = useCallback(async () => {
    const [{ data: s }, { data: p }, { data: m }, { data: g }, { data: h }] = await Promise.all([
      supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
      supabase.from("players").select("*").eq("tournament_id", id),
      supabase.from("matches").select("*").eq("tournament_id", id),
      supabase.from("game_pool").select("*").eq("tournament_id", id),
      supabase.from("match_events").select("*").eq("match_id", matchId).order("created_at", { ascending: false }),
    ]);
    setStages(s ?? []);
    setPlayers(p ?? []);
    setMatches(m ?? []);
    setGames(g ?? []);
    setHistory((h ?? []) as MatchEvent[]);
    setLoaded(true);
  }, [id, matchId]);

  useEffect(() => {
    load();
  }, [load]);

  const nameById = useMemo(
    () => Object.fromEntries(players.map((p) => [p.id, p.name])),
    [players]
  );

  const match = matches.find((m) => m.id === matchId);
  const stage = stages.find((s) => s.id === match?.stage_id);
  const matchRules = stage?.format_config as {
    timeLimitMinutes?: number;
    woWinnerScore?: number;
    woLoserScore?: number;
  } | undefined;
  const woWinnerScore = Math.max(0, Number(matchRules?.woWinnerScore ?? 1));
  const woLoserScore = Math.max(0, Number(matchRules?.woLoserScore ?? 0));
  const isRotatingDoubles = stage?.format_type === "round_robin_doubles";
  const isFixedDoubles = stage?.format_type === "fixed_doubles";
  const isRankingTiebreak = Boolean(
    (match?.format_data as { isTiebreaker?: boolean } | undefined)?.isTiebreaker
  );
  const isOneVsOneSpecial = (isRotatingDoubles || isFixedDoubles) &&
    Boolean((match?.format_data as { oneVsOneTiebreak?: boolean } | undefined)?.oneVsOneTiebreak);
  const specialTeams = useMemo(() => {
    if (!match || !isOneVsOneSpecial) return null;
    if (isRotatingDoubles) {
      const participants = match.participants as { teamA: [string, string]; teamB: [string, string] };
      return { teamA: participants.teamA, teamB: participants.teamB };
    }
    const participants = match.participants as { team0?: string[]; team1?: string[] };
    return participants.team0?.length === 2 && participants.team1?.length === 2
      ? { teamA: participants.team0 as [string, string], teamB: participants.team1 as [string, string] }
      : null;
  }, [match, isOneVsOneSpecial, isRotatingDoubles]);

  // Pre-fill the steppers when editing a match that already has a score.
  useEffect(() => {
    if (match?.score_data) {
      setHome(match.score_data.home);
      setAway(match.score_data.away);
    }
    if (match?.score_details) setDetails(match.score_details);
    if (match?.notes) setNotes(match.notes);
    setSelectedGameId(match?.game_id ?? "");
  }, [match?.score_data, match?.score_details, match?.notes, match?.game_id]);

  useEffect(() => {
    if (!match || !specialTeams || match.score_details?.length) return;
    setScoreMode("sets");
    setDetails([
      { label: "Confronto individual 1", home: 0, away: 0, participantHome: specialTeams.teamA[0], participantAway: specialTeams.teamB[0] },
      { label: "Confronto individual 2", home: 0, away: 0, participantHome: specialTeams.teamA[1], participantAway: specialTeams.teamB[1] },
    ]);
  }, [match, specialTeams]);

  const needsBracketProgression = stage ? usesBracketProgression(stage.format_type) : false;
  const allowDraw = !isRankingTiebreak && Boolean(
    (stage?.format_config as { allowDraw?: boolean } | undefined)?.allowDraw
  );

  const sides = useMemo(() => {
    if (!match) return null;
    if (isRotatingDoubles) {
      const p = match.participants as { teamA: [string, string]; teamB: [string, string] };
      return {
        homeKey: "teamA",
        awayKey: "teamB",
        homeLabel: p.teamA.map((pid) => nameById[pid] ?? "?").join(" + "),
        awayLabel: p.teamB.map((pid) => nameById[pid] ?? "?").join(" + "),
        homeIds: [...p.teamA],
        awayIds: [...p.teamB],
      };
    }
    const p = match.participants as {
      p0: string | null; p1: string | null; label0?: string; label1?: string;
      team0?: string[]; team1?: string[];
    };
    if (isFixedDoubles) {
      const fixedLabel = (explicit: string | undefined, members: string[] | undefined) =>
        explicit || members?.map((pid) => nameById[pid] ?? "?").join(" + ");
      return {
        homeKey: p.p0 ?? "",
        awayKey: p.p1 ?? "",
        homeLabel: p.p0 ? fixedLabel(p.label0, p.team0) ?? nameById[p.p0] ?? "?" : "Aguardando",
        awayLabel: p.p1 ? fixedLabel(p.label1, p.team1) ?? nameById[p.p1] ?? "?" : "Aguardando",
        homeIds: p.team0?.length ? p.team0 : p.p0 ? [p.p0] : [],
        awayIds: p.team1?.length ? p.team1 : p.p1 ? [p.p1] : [],
      };
    }
    return {
      homeKey: p.p0 ?? "",
      awayKey: p.p1 ?? "",
      homeLabel: p.p0 ? nameById[p.p0] ?? p.label0 ?? "?" : "Aguardando",
      awayLabel: p.p1 ? nameById[p.p1] ?? p.label1 ?? "?" : "Aguardando",
      homeIds: p.p0 ? [p.p0] : [],
      awayIds: p.p1 ? [p.p1] : [],
    };
  }, [match, isFixedDoubles, isRotatingDoubles, nameById]);

  const gameSelectionConfig = normalizeGameSelectionConfig(
    (stage?.format_config as { gameSelection?: Partial<GameSelectionConfig> } | undefined)?.gameSelection
  );
  const matchRoundKind: "regular" | "semifinal" | "final" = (() => {
    if (!match || !stage) return "regular";
    const formatData = match.format_data as {
      bracketSection?: "winners" | "losers" | "grandFinal";
      thirdPlace?: boolean;
    };
    if (formatData.bracketSection === "grandFinal") return "final";
    if (stage.format_type !== "single_elimination" && stage.format_type !== "double_elimination") {
      return "regular";
    }
    if (formatData.thirdPlace) return "semifinal";
    const sameSection = matches.filter((candidate) => {
      if (candidate.stage_id !== stage.id) return false;
      const candidateSection = (candidate.format_data as { bracketSection?: string }).bracketSection;
      return stage.format_type === "single_elimination" || candidateSection === formatData.bracketSection;
    });
    const lastRound = Math.max(0, ...sameSection.map((candidate) => candidate.round));
    if (stage.format_type === "single_elimination" && match.round === lastRound && match.position === 1) {
      return "final";
    }
    return match.round === lastRound || match.round === lastRound - 1 ? "semifinal" : "regular";
  })();
  const gameSelectionMode = resolveGameSelectionMode(gameSelectionConfig, matchRoundKind);
  const hasRoundGameChoices = usesRoundGameChoices(gameSelectionMode);
  const configuredBestOf = Math.max(
    1,
    Number((match?.format_data as { bestOf?: number } | undefined)?.bestOf ?? 1)
  );
  const bestOf = Math.max(
    configuredBestOf,
    minimumBestOfForGameSelection(gameSelectionMode, gameSelectionConfig.specialtyRounds)
  );
  const [avatarByPlayerId, setAvatarByPlayerId] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivo = true;
    fetchAvatarByPlayerId(supabase, players).then((mapa) => {
      if (vivo) setAvatarByPlayerId(mapa);
    });
    return () => { vivo = false; };
  }, [players]);

  /**
   * Jogos já disputados em QUALQUER partida do torneio (não conta a partida
   * atual). Serve para o sorteio priorizar jogos inéditos: quem ainda não foi
   * jogado entra na frente, e só quando todos já rodaram é que se repete.
   */
  const usedGameIdsInTournament = useMemo(() => {
    const ids = new Set<string>();
    for (const item of matches) {
      if (item.id === matchId) continue;
      if (item.game_id) ids.add(item.game_id);
      for (const detail of item.score_details ?? []) {
        if (detail.gameId) ids.add(detail.gameId);
      }
    }
    return [...ids];
  }, [matches, matchId]);

  const eligibleGames = games.filter((candidate) => {
    if (!stage || !match) return false;
    const mode = (candidate.mode_config ?? {}) as Record<string, unknown>;
    const stageIds = Array.isArray(mode.stageIds)
      ? mode.stageIds.filter((value): value is string => typeof value === "string")
      : [];
    if (stageIds.length > 0 && !stageIds.includes(stage.id)) return false;
    if (mode.finalOnly === true && matchRoundKind !== "final") return false;
    if (mode.semifinalOnly === true && matchRoundKind !== "semifinal") return false;

    const usageLimit = typeof mode.usageLimit === "number" ? mode.usageLimit : null;
    if (usageLimit === null) return true;
    const uses = matches
      .filter((item) => item.stage_id === stage.id)
      .reduce((total, item) => total +
        (item.game_id === candidate.id ? 1 : 0) +
        (item.score_details ?? []).filter((detail) => detail.gameId === candidate.id).length, 0);
    const currentUses = (match.game_id === candidate.id ? 1 : 0) +
      (match.score_details ?? []).filter((detail) => detail.gameId === candidate.id).length;
    return uses < usageLimit || currentUses > 0;
  });

  async function save(
    winnerKey: string | null,
    scoreData: ScoreData | null,
    scoreDetails: ScoreDetail[] = [],
    resultType: "regular" | "empate" | "wo" = winnerKey ? "regular" : "empate"
  ) {
    if (!stage || !match) return;
    if (resultType !== "wo") {
      if (hasRoundGameChoices && (scoreDetails.length === 0 || scoreDetails.some((detail) => !detail.gameId))) {
        setError("Defina o jogo de cada round antes de registrar o resultado.");
        return;
      }
      if (!hasRoundGameChoices && !match.game_id) {
        setError("Defina o jogo desta partida antes de registrar o resultado.");
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      if (!needsBracketProgression) {
        const update = await organizerDb
          .from<MatchRow>("matches")
          .update({
            winner: winnerKey,
            score_data: scoreData,
            score_details: scoreDetails,
            result_type: resultType,
            notes: notes.trim() || null,
            confirmed_at: new Date().toISOString(),
            state: "done",
          })
          .eq("id", match.id)
          .eq("result_version", match.result_version ?? 0)
          .withMatchEvent(alreadyRecorded ? "resultado_editado" : "resultado_registrado")
          .withJustification(alreadyRecorded ? notes.trim() || "Correção do resultado" : "")
          .single();
        if (update.error) throw new Error(update.error.message);
        if (!update.data) throw new Error("O resultado foi alterado em outra tela. Recarregue antes de salvar.");
      } else {
        const stageMatches = matches.filter((m) => m.stage_id === stage.id);

        if (!match.winner) {
          const claim = await organizerDb
            .from<MatchRow>("matches")
            .update({ state: "in_progress" })
            .eq("id", match.id)
            .eq("result_version", match.result_version ?? 0)
            .single();
          if (claim.error || !claim.data) {
            throw new Error("Este resultado já está sendo registrado em outra tela.");
          }
        }

        // Editing an already-recorded result invalidates whatever the old
        // winner fed into, so clear that first and rebuild from a clean slate.
        if (match.winner) {
          const resets = planDownstreamReset(stageMatches, match);
          await Promise.all(
            resets.map((u) =>
              organizerDb
                .from("matches")
                .update({
                  winner: u.winner,
                  score_data: u.score_data,
                  state: u.state,
                  participants: u.participants,
                })
                .eq("id", u.id)
            )
          );
          await organizerDb
            .from("matches")
            .update({
              winner: null,
              score_data: null,
              score_details: [],
              result_type: "regular",
              confirmed_at: null,
              state: "pending",
            })
            .eq("id", match.id);
        }

        const fresh = await supabase
          .from("matches")
          .select("*")
          .eq("tournament_id", id)
          .eq("stage_id", stage.id);
        const freshMatches = (fresh.data ?? []) as MatchRow[];
        const externalIdToRowId = Object.fromEntries(
          freshMatches.map((m) => [m.external_id, m.id])
        );
        const formatDataByRowId = Object.fromEntries(
          freshMatches.map((item) => [item.id, item.format_data ?? {}])
        );

        const updates =
          stage.format_type === "single_elimination"
            ? (() => {
                const bracket = rebuildSingleEliminationBracket(freshMatches, {
                  externalId: match.external_id,
                  winner: winnerKey!,
                });
                return bracketMatchesToRowUpdates(bracket.matches, externalIdToRowId);
              })()
            : (() => {
                const allowReset =
                  (stage.format_config as EliminationConfig).allowGrandFinalReset ?? true;
                const bracket = rebuildDoubleEliminationBracket(freshMatches, allowReset, {
                  externalId: match.external_id,
                  winner: winnerKey!,
                });
                return bracketMatchesToRowUpdates(bracket.matches, externalIdToRowId);
              })();

        await Promise.all(
          updates.map((u) =>
            organizerDb
              .from("matches")
              .update({
                winner: u.winner,
                participants: u.participants,
                state: u.state,
                format_data: { ...formatDataByRowId[u.id], ...u.format_data },
              })
              .eq("id", u.id)
          )
        );

        const finalUpdate = await organizerDb
          .from<MatchRow>("matches")
          .update({
            winner: winnerKey,
            score_data: scoreData,
            score_details: scoreDetails,
            result_type: resultType,
            notes: notes.trim() || null,
            confirmed_at: new Date().toISOString(),
            state: "done",
          })
          .eq("id", match.id)
          .withMatchEvent(alreadyRecorded ? "resultado_editado" : "resultado_registrado")
          .withJustification(alreadyRecorded ? notes.trim() || "Correção do resultado" : "")
          .single();
        if (finalUpdate.error || !finalUpdate.data) {
          throw new Error(finalUpdate.error?.message || "Não foi possível confirmar o resultado.");
        }
      }
      router.push(`/torneios/${id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar o resultado. Tente novamente.");
      setSubmitting(false);
    }
  }

  function buildRoundGameDetail(index: number, current: ScoreDetail[]): ScoreDetail {
    const rule = gameChoiceRuleForRound(index + 1, gameSelectionConfig, gameSelectionMode);
    const usedGameIds = current
      .map((detail) => detail.gameId)
      .filter((id): id is string => Boolean(id));
    const gameId = rule.method === "random"
      ? chooseRandomGame(
          eligibleGames.map((candidate) => candidate.id),
          {
            usedGameIds,
            avoidRepeatedGame: gameSelectionConfig.avoidRepeatedGame,
          }
        ) ?? undefined
      : undefined;
    const gameChosenBy = !sides
      ? null
      : rule.chosenBySide === "home"
        ? sides.homeKey
        : rule.chosenBySide === "away" ? sides.awayKey : null;

    return {
      label: `Jogo ${index + 1}`,
      home: 0,
      away: 0,
      gameId,
      gameSelectionMethod: rule.method,
      gameChosenBy,
      gameVetoes: [],
    };
  }

  function prepareRoundGameChoices() {
    if (!hasRoundGameChoices || !match) return;
    const initialCount = Math.min(2, bestOf);
    const prepared: ScoreDetail[] = [];
    for (let index = 0; index < initialCount; index++) {
      prepared.push(buildRoundGameDetail(index, prepared));
    }
    setScoreMode("sets");
    setDetails(prepared);
    if (prepared.some((detail) => detail.gameSelectionMethod === "random" && !detail.gameId)) {
      setError("Nenhum jogo liberado está disponível para o sorteio desta série.");
    } else {
      setError("");
    }
  }

  function updateRoundGame(index: number, gameId: string) {
    const rule = gameChoiceRuleForRound(index + 1, gameSelectionConfig, gameSelectionMode);
    const next = details.map((detail, itemIndex) => itemIndex === index
      ? {
          ...detail,
          gameId: gameId || undefined,
          gameSelectionMethod: rule.method,
          gameChosenBy: !sides
            ? null
            : rule.chosenBySide === "home"
              ? sides.homeKey
              : rule.chosenBySide === "away" ? sides.awayKey : null,
        }
      : detail);
    setDetails(next);
    void persistSeriesDetails(next);
  }

  function rerollRoundGame(index: number) {
    const currentDetail = details[index];
    if (!currentDetail) return;
    const excluded = [
      currentDetail.gameId,
      ...(currentDetail.gameVetoes ?? []).map((veto) => veto.gameId),
    ].filter((id): id is string => Boolean(id));
    // Prioriza jogos ainda inéditos no torneio inteiro, sem repetir os outros
    // rounds desta mesma série.
    const usedGameIds = [
      ...usedGameIdsInTournament,
      ...details.filter((_, itemIndex) => itemIndex !== index)
        .map((detail) => detail.gameId)
        .filter((id): id is string => Boolean(id)),
    ];
    const next = chooseRandomGame(
      eligibleGames.map((candidate) => candidate.id),
      { excludedGameIds: excluded, usedGameIds, avoidRepeatedGame: true }
    );
    if (!next) {
      setError("Não há outro jogo liberado disponível para um novo sorteio.");
      return;
    }
    const nextDetails = details.map((detail, itemIndex) => itemIndex === index
      ? { ...detail, gameId: next, gameSelectionMethod: "random" as const, gameChosenBy: null }
      : detail);
    setDetails(nextDetails);
    setError("");
    void persistSeriesDetails(nextDetails);
  }

  function vetoRoundGame(index: number, participantId: string) {
    const usedVetoes = details.flatMap((detail) => detail.gameVetoes ?? [])
      .filter((veto) => veto.participantId === participantId).length;
    if (usedVetoes >= gameSelectionConfig.vetoesPerParticipant) {
      setError("Este participante já utilizou todos os vetos disponíveis.");
      return;
    }
    const detail = details[index];
    if (!detail?.gameId) {
      setError("Sorteie um jogo antes de usar o veto.");
      return;
    }
    const vetoedGameId = detail.gameId;
    const excluded = [
      vetoedGameId,
      ...(detail.gameVetoes ?? []).map((veto) => veto.gameId),
    ];
    const usedGameIds = [
      ...usedGameIdsInTournament,
      ...details.filter((_, itemIndex) => itemIndex !== index)
        .map((item) => item.gameId)
        .filter((id): id is string => Boolean(id)),
    ];
    const next = chooseRandomGame(
      eligibleGames.map((candidate) => candidate.id),
      { excludedGameIds: excluded, usedGameIds, avoidRepeatedGame: true }
    );
    if (!next) {
      setError("O veto não pode ser aplicado porque não existe outro jogo liberado disponível.");
      return;
    }
    const nextDetails = details.map((item, itemIndex) => itemIndex === index
      ? {
          ...item,
          gameId: next,
          gameSelectionMethod: "random" as const,
          gameChosenBy: null,
          gameVetoes: [...(item.gameVetoes ?? []), { participantId, gameId: vetoedGameId }],
        }
      : item);
    setDetails(nextDetails);
    setError("");
    void persistSeriesDetails(nextDetails);
  }

  async function saveSeriesGameChoices() {
    if (!match || details.length === 0) return;
    if (details.some((detail) => !detail.gameId)) {
      setError("Defina o jogo de todos os rounds preparados antes de salvar as escolhas.");
      return;
    }
    setSubmitting(true);
    setError("");
    const result = await organizerDb.from<MatchRow>("matches")
      .update({ score_details: details })
      .eq("id", match.id)
      .withMatchEvent("jogos_definidos")
      .withJustification("Jogos da série definidos conforme a regra da fase")
      .single();
    setSubmitting(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    await load();
  }

  /**
   * Grava os jogos da série no banco na hora.
   *
   * O sorteio/escolha de cada round mexia só no estado local: o organizador
   * refazia o sorteio, via o jogo novo na tela, mas o banco continuava com o
   * antigo — e o relatório e a tela principal mostravam o jogo velho. Quando a
   * série já existe no banco (a partida já tem jogos salvos), cada mudança é
   * persistida na hora, igual ao sorteio do jogo único. Durante o preparo
   * inicial (série ainda não salva) segue valendo o botão "Salvar escolhas".
   */
  async function persistSeriesDetails(next: ScoreDetail[]) {
    if (!match) return;
    const jaSalva = (match.score_details ?? []).some((detail) => detail.gameId);
    if (!jaSalva) return;
    if (next.some((detail) => !detail.gameId)) return;
    const result = await organizerDb
      .from<MatchRow>("matches")
      .update({ score_details: next })
      .eq("id", match.id)
      .withMatchEvent("jogos_definidos")
      .withJustification("Novo sorteio do jogo da série")
      .single();
    if (result.error) {
      setError(result.error.message);
      return;
    }
    await load();
  }

  function saveWithScore() {
    if (!sides) return;
    if (hasRoundGameChoices) {
      if (details.length === 0 || details.some((detail) => !detail.gameId)) {
        setError("Defina e salve o jogo de cada round antes de registrar o placar.");
        return;
      }
    } else if (!match?.game_id) {
      setError("Defina o jogo desta partida antes de registrar o placar.");
      return;
    }
    if (isOneVsOneSpecial && match && specialTeams) {
      const teams = specialTeams;
      if (details.length < 2 || details.length > 3 || details.some((detail) => detail.home === detail.away)) {
        setError("Registre os dois confrontos individuais sem empate e, quando necessário, o desempate.");
        return;
      }
      const firstTwo = details.slice(0, 2);
      if (
        new Set(firstTwo.map((detail) => detail.participantHome)).size !== 2 ||
        new Set(firstTwo.map((detail) => detail.participantAway)).size !== 2 ||
        firstTwo.some((detail) => !teams.teamA.includes(detail.participantHome ?? "") || !teams.teamB.includes(detail.participantAway ?? ""))
      ) {
        setError("Nos dois primeiros confrontos, cada integrante da dupla deve jogar uma vez.");
        return;
      }
      const firstHomeWins = firstTwo.filter((detail) => detail.home > detail.away).length;
      const firstAwayWins = firstTwo.length - firstHomeWins;
      if (firstHomeWins === firstAwayWins && details.length !== 3) {
        setError("O confronto ficou 1 a 1. Escolha um representante de cada dupla para o desempate.");
        return;
      }
      if (firstHomeWins !== firstAwayWins && details.length === 3) {
        setError("O desempate não deve ser disputado quando uma dupla venceu os dois confrontos iniciais.");
        return;
      }
      const homeWins = details.filter((detail) => detail.home > detail.away).length;
      const awayWins = details.length - homeWins;
      const winner = homeWins > awayWins ? sides.homeKey : sides.awayKey;
      save(winner, { home: homeWins, away: awayWins, display: `${homeWins} x ${awayWins}` }, details);
      return;
    }
    if (scoreMode !== "simples" || bestOf > 1) {
      if (details.length === 0) {
        setError("Adicione ao menos uma etapa do placar detalhado.");
        return;
      }
      const homeWins = details.filter((detail) => detail.home > detail.away).length;
      const awayWins = details.filter((detail) => detail.away > detail.home).length;
      const required = Math.floor(bestOf / 2) + 1;
      if (bestOf > 1 && homeWins < required && awayWins < required) {
        setError(`A série termina quando um lado alcançar ${required} vitórias.`);
        return;
      }
      if (!allowDraw && homeWins === awayWins) {
        setError("O placar detalhado ainda não definiu um vencedor.");
        return;
      }
      const aggregate = scoreMode === "rounds" || scoreMode === "corridas" || scoreMode === "acumulado";
      const totalHome = aggregate ? details.reduce((sum, detail) => sum + detail.home, 0) : homeWins;
      const totalAway = aggregate ? details.reduce((sum, detail) => sum + detail.away, 0) : awayWins;
      const winner = totalHome === totalAway ? null : totalHome > totalAway ? sides.homeKey : sides.awayKey;
      save(
        winner,
        { home: totalHome, away: totalAway, display: `${totalHome} x ${totalAway}` },
        details,
        winner ? "regular" : "empate"
      );
      return;
    }
    if (home === away) {
      if (!allowDraw) {
        setError("Empate não é permitido: a partida precisa de um vencedor.");
        return;
      }
      save(null, { home, away, display: `${home} x ${away}` }, [], "empate");
      return;
    }
    const winnerKey = home > away ? sides.homeKey : sides.awayKey;
    save(winnerKey, { home, away, display: `${home} x ${away}` });
  }

  function updateDetail(index: number, side: "home" | "away", value: number) {
    setDetails((current) => current.map((detail, item) =>
      item === index
        ? { ...detail, [side]: Math.min(LIMITS.score, Math.max(0, value)) }
        : detail
    ));
  }

  function addDetail() {
    if (isOneVsOneSpecial && match && specialTeams) {
      if (details.length >= 3) {
        setError("A regra 1x1 permite somente dois confrontos e um desempate.");
        return;
      }
      const teams = specialTeams;
      setDetails((current) => [...current, {
        label: "Desempate",
        home: 0,
        away: 0,
        participantHome: teams.teamA[0],
        participantAway: teams.teamB[0],
        tiebreakRepresentative: true,
      }]);
      return;
    }
    if (hasRoundGameChoices) {
      if (details.length >= bestOf) {
        setError("O limite de jogos desta série foi atingido.");
        return;
      }
      setDetails((current) => [...current, buildRoundGameDetail(current.length, current)]);
      setError("");
      return;
    }
    const detailBestOf = Math.max(1, Number((match?.format_data as { bestOf?: number } | undefined)?.bestOf ?? 1));
    const detailLimit = detailBestOf > 1 ? detailBestOf : 20;
    if (details.length >= detailLimit) {
      setError("O limite de etapas deste confronto foi atingido.");
      return;
    }
    const labels: Record<ScoreMode, string> = {
      simples: "Etapa", sets: "Set", mapas: "Mapa", rounds: "Round",
      corridas: "Corrida", acumulado: "Etapa",
    };
    setDetails((current) => [
      ...current,
      { label: `${labels[scoreMode]} ${current.length + 1}`, home: 0, away: 0 },
    ]);
  }

  async function resetDownstream() {
    if (!match || !stage || !needsBracketProgression || !match.winner) return;
    const resets = planDownstreamReset(matches.filter((item) => item.stage_id === stage.id), match);
    await Promise.all(resets.map((update) => organizerDb
      .from("matches")
      .update({
        winner: update.winner,
        score_data: update.score_data,
        score_details: [],
        confirmed_at: null,
        result_type: "regular",
        state: update.state,
        participants: update.participants,
      })
      .eq("id", update.id)));
  }

  async function reopenMatch() {
    if (!match) return;
    if (!notes.trim()) {
      setError("Informe nas observações o motivo para reabrir a partida.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await resetDownstream();
      const result = await organizerDb
        .from<MatchRow>("matches")
        .update({
          winner: null,
          score_data: null,
          score_details: [],
          result_type: "regular",
          confirmed_at: null,
          notes: notes.trim(),
          state: "pending",
        })
        .eq("id", match.id)
        .withMatchEvent("partida_reaberta")
        .withJustification(notes.trim())
        .single();
      if (result.error || !result.data) throw new Error(result.error?.message || "Falha ao reabrir.");
      setEditing(true);
      setHome(0);
      setAway(0);
      setDetails([]);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível reabrir a partida.");
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelMatch() {
    if (!match) return;
    if (!notes.trim()) {
      setError("Informe nas observações o motivo do cancelamento.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await resetDownstream();
      const result = await organizerDb
        .from<MatchRow>("matches")
        .update({
          winner: null,
          score_data: null,
          score_details: [],
          result_type: "cancelado",
          confirmed_at: null,
          notes: notes.trim(),
          state: "cancelled",
        })
        .eq("id", match.id)
        .withMatchEvent("partida_cancelada")
        .withJustification(notes.trim())
        .single();
      if (result.error || !result.data) throw new Error(result.error?.message || "Falha ao cancelar.");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível cancelar a partida.");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveGameChoice(
    gameId = selectedGameId,
    selectionMethod: GameSelectionMode = gameSelectionMode
  ) {
    if (!match || !stage || !sides) return;
    const selectedGame = eligibleGames.find((item) => item.id === gameId);
    if (!selectedGame) {
      setError("Escolha um jogo selecionado e liberado para esta fase.");
      return;
    }
    setSubmitting(true);
    setError("");
    const currentFormat = (match.format_data ?? {}) as Record<string, unknown>;
    const result = await organizerDb.from<MatchRow>("matches").update({
      game_id: selectedGame?.id ?? null,
      format_data: {
        ...currentFormat,
        gameAssignmentStyle: "direto",
        oneVsOneTiebreak: currentFormat.oneVsOneTiebreak === true,
        gameSelectionMode: selectionMethod,
        gameChosenBy: selectionMethod === "home" ? sides.homeKey : null,
      },
    }).eq("id", match.id)
      .withMatchEvent("jogo_definido")
      .withJustification(`${gameSelectionModeLabel(selectionMethod)}: ${selectedGame.name}`)
      .single();
    setSubmitting(false);
    if (result.error) return setError(result.error.message);
    await load();
  }

  async function drawMatchGame() {
    const gameIds = eligibleGames.map((candidate) => candidate.id);
    // 1ª tentativa: um jogo ainda inédito no torneio e diferente do atual.
    let selected = chooseRandomGame(gameIds, {
      excludedGameIds: match?.game_id ? [match.game_id] : [],
      usedGameIds: usedGameIdsInTournament,
      avoidRepeatedGame: true,
    });
    // 2ª: todos já rodaram — aceita repetir, mas ainda evita o jogo atual.
    if (!selected) selected = chooseRandomGame(gameIds, {
      excludedGameIds: match?.game_id ? [match.game_id] : [],
      avoidRepeatedGame: false,
    });
    // 3ª: só existe um jogo liberado — repete o mesmo.
    if (!selected) selected = chooseRandomGame(gameIds, { avoidRepeatedGame: false });
    if (!selected) {
      setError("Nenhum jogo selecionado e liberado está disponível para sorteio nesta partida.");
      return;
    }
    setSelectedGameId(selected);
    await saveGameChoice(selected, "random");
  }

  if (!loaded) return <PageLoading />;

  if (!match || !stage || !sides) {
    return (
      <main className="mx-auto max-w-md px-4 py-8">
        <Alert>Partida não encontrada.</Alert>
      </main>
    );
  }

  const alreadyRecorded = match.state === "done";
  const stageMatches = matches.filter((m) => m.stage_id === stage.id);
  const affected = alreadyRecorded && needsBracketProgression
    ? countAffectedResults(stageMatches, match)
    : 0;
  const game = games.find((g) => g.id === match.game_id);

  if (match.state === "cancelled") {
    return (
      <main className="mx-auto max-w-md px-4 py-8 sm:px-6">
        <PageTitle subtitle={`${stage.name} · Rodada ${match.round}`}>Partida cancelada</PageTitle>
        <Card className="mt-6">
          <Badge tone="danger">Cancelada</Badge>
          <p className="mt-3 text-sm text-text-secondary">{match.notes || "Sem justificativa registrada."}</p>
        </Card>
        {organizer && (
          <div className="mt-5 space-y-3">
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500}
              placeholder="Motivo para reabrir" className="min-h-24 w-full rounded-lg border border-border-default bg-background-tertiary p-3 text-sm text-text-primary" />
            {error && <Alert>{error}</Alert>}
            <Button onClick={reopenMatch} loading={submitting} className="w-full">Reabrir partida</Button>
          </div>
        )}
        <MatchHistory history={history} />
      </main>
    );
  }

  if (alreadyRecorded && !editing) {
    const winnerLabel = match.winner
      ? match.winner === sides.homeKey
        ? sides.homeLabel
        : sides.awayLabel
      : null;
    return (
      <main className="mx-auto max-w-md px-4 py-8 sm:px-6">
        <PageTitle subtitle={`${stage.name} · Rodada ${match.round}`}>Resultado</PageTitle>
        <div className="mt-6">
          <Card>
            {match.score_data ? (
              <p className="tabular text-center font-display text-4xl font-extrabold text-text-primary">
                {match.score_data.display}
              </p>
            ) : (
              <p className="text-center text-sm text-text-muted">Registrado sem placar</p>
            )}
            <p className="mt-3 text-center text-sm text-text-secondary">
              {winnerLabel ? (
                <>Vencedor: <span className="font-bold text-success">{winnerLabel}</span></>
              ) : (
                <span className="font-bold text-warning">Empate</span>
              )}
            </p>
            {match.score_details && match.score_details.length > 0 && (
              <ul className="mt-4 divide-y divide-border-default text-sm text-text-secondary">
                {match.score_details.map((detail, index) => (
                  <li key={`${detail.label}-${index}`} className="flex justify-between py-2">
                    <span>
                      {detail.label}
                      {detail.participantHome && detail.participantAway && (
                        <small className="mt-0.5 block text-text-muted">
                          {nameById[detail.participantHome] ?? detail.participantHome} × {nameById[detail.participantAway] ?? detail.participantAway}
                        </small>
                      )}
                      {detail.gameId && (
                        <small className="mt-0.5 block text-text-muted">
                          {games.find((item) => item.id === detail.gameId)?.name ?? "Jogo removido"}
                          {detail.gameSelectionMethod
                            ? ` · ${roundSelectionMethodLabel(detail.gameSelectionMethod)}`
                            : ""}
                        </small>
                      )}
                      {(detail.gameVetoes ?? []).length > 0 && (
                        <small className="mt-0.5 block text-warning">
                          {(detail.gameVetoes ?? []).length} veto(s) registrado(s)
                        </small>
                      )}
                    </span>
                    <span className="tabular font-bold text-text-primary">{detail.home} x {detail.away}</span>
                  </li>
                ))}
              </ul>
            )}
            {match.result_type === "wo" && <p className="mt-3 text-center text-xs font-bold text-warning">Resultado por W.O.</p>}
            {match.notes && <p className="mt-3 text-xs text-text-muted">Observação: {match.notes}</p>}
          </Card>
        </div>
        <div className="mt-6 flex flex-col gap-3">
          {organizer && (
            <>
              <Button variant="secondary" onClick={() => setEditing(true)}>Editar resultado</Button>
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500}
                placeholder="Justificativa obrigatória para reabrir ou cancelar"
                className="min-h-24 w-full rounded-lg border border-border-default bg-background-tertiary p-3 text-sm text-text-primary" />
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" onClick={reopenMatch} loading={submitting}>Reabrir</Button>
                <Button variant="danger" onClick={cancelMatch} loading={submitting}>Cancelar partida</Button>
              </div>
            </>
          )}
          <Button variant="secondary" onClick={() => router.push(`/torneios/${id}`)}>
            Voltar
          </Button>
        </div>
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        <MatchHistory history={history} />
      </main>
    );
  }

  const disabled = !sides.homeKey || !sides.awayKey;

  if (!organizer) {
    return (
      <main className="mx-auto max-w-md px-4 py-8 sm:px-6">
        <PageTitle subtitle={`${stage.name} · Rodada ${match.round}`}>Partida pendente</PageTitle>
        <Card className="mt-6 text-center">
          <p className="font-bold text-text-primary">{sides.homeLabel} × {sides.awayLabel}</p>
          <div className="mt-3"><Badge tone="purple">{gameSelectionModeLabel(gameSelectionMode)}</Badge></div>
          {game && <p className="mt-3 text-sm text-brand-cyan">Jogo: {game.name}</p>}
          {match.score_details && match.score_details.some((detail) => detail.gameId) && (
            <ul className="mt-3 space-y-1 text-left text-xs text-text-secondary">
              {match.score_details.filter((detail) => detail.gameId).map((detail, index) => (
                <li key={`${detail.label}-${index}`}>
                  {detail.label}: {games.find((item) => item.id === detail.gameId)?.name ?? "Jogo removido"}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-sm text-text-muted">Aguardando o organizador registrar o resultado.</p>
        </Card>
        <OrganizerRequired><span /></OrganizerRequired>
        <MatchHistory history={history} />
      </main>
    );
  }

  const oneVsOneTeams = specialTeams;

  return (
    <main className="mx-auto max-w-md px-4 py-8 pb-40 sm:px-6 md:pb-8">
      <PageTitle subtitle={`${stage.name} · Rodada ${match.round}`}>
        {editing ? "Editar resultado" : isRankingTiebreak ? "Partida de desempate" : "Registrar resultado"}
      </PageTitle>

      <div className="fixed inset-x-0 bottom-[60px] z-30 border-t border-border-default bg-background-secondary/97 px-4 py-3 shadow-[0_-8px_30px_rgba(0,0,0,0.35)] backdrop-blur md:hidden">
        <Button
          onClick={saveWithScore}
          loading={submitting}
          disabled={disabled}
          className="mx-auto w-full max-w-md"
        >
          {editing ? "Salvar alterações" : "Salvar resultado"}
        </Button>
      </div>

      {sides && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-border-default bg-surface-primary px-3 py-3">
          <MatchupSide ids={sides.homeIds} label={sides.homeLabel} nameById={nameById} avatarByPlayerId={avatarByPlayerId} />
          <span className="shrink-0 px-1 text-xs font-bold text-text-muted">×</span>
          <MatchupSide ids={sides.awayIds} label={sides.awayLabel} nameById={nameById} avatarByPlayerId={avatarByPlayerId} align="right" />
        </div>
      )}

      {isRankingTiebreak && (
        <div className="mt-3">
          <Badge tone="purple">Não concede pontos · define a ordem dos empatados</Badge>
        </div>
      )}

      <div className="mt-3">
        <Badge tone="purple">{gameSelectionModeLabel(gameSelectionMode)}</Badge>
      </div>

      {!hasRoundGameChoices && game && (
        <div className="mt-3">
          <Badge tone="cyan">{game.name}</Badge>
        </div>
      )}
      {!hasRoundGameChoices && !game && (
        <div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-text-secondary">
          {gameSelectionMode === "random"
            ? "O jogo ainda não foi sorteado. Use o botão abaixo quando os participantes estiverem definidos."
            : gameSelectionMode === "home"
              ? `O mandante ${sides.homeLabel} deve escolher um dos jogos permitidos.`
              : "A organização deve escolher um dos jogos permitidos antes do resultado."}
        </div>
      )}
      {hasRoundGameChoices && (
        <div className="mt-3 rounded-lg border border-brand-cyan/40 bg-brand-cyan/10 px-3 py-2 text-sm text-text-secondary">
          {gameSelectionMode === "participants"
            ? `${sides.homeLabel} escolhe o primeiro jogo; ${sides.awayLabel} escolhe o segundo. O desempate segue a configuração da fase.`
            : `Os ${gameSelectionConfig.specialtyRounds} primeiros rounds são de especialidade. Do round ${gameSelectionConfig.specialtyRounds + 1} em diante, os jogos são sorteados.`}
        </div>
      )}
      {(match.format_data as { gameAssignmentStyle?: string }).gameAssignmentStyle === "revezamento" && (
        <div className="mt-3 rounded-lg border border-brand-cyan/40 bg-brand-cyan/10 px-3 py-2 text-sm text-text-secondary">
          Jogo 1x1 em confronto de duplas: cada integrante disputa uma vez. Se ficar 1 a 1,
          cada dupla escolhe um representante para o desempate.
        </div>
      )}
      {matchRules?.timeLimitMinutes ? (
        <p className="mt-2 text-xs text-text-muted">
          Limite configurado: {matchRules.timeLimitMinutes} minuto(s) por partida.
        </p>
      ) : null}

      {!hasRoundGameChoices ? (
        <Card className="mt-5">
          <p className="text-sm font-bold text-text-primary">Jogo da partida</p>
          {gameSelectionMode === "home" && (
            <p className="mt-1 text-xs text-brand-cyan">Direito de escolha: {sides.homeLabel}, o mandante.</p>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <label className="text-xs font-semibold text-text-secondary">
              {gameSelectionMode === "random"
                ? gameSelectionConfig.allowProductionOverride ? "Jogo (sorteado ou escolhido)" : "Resultado do sorteio"
                : "Jogo escolhido"}
              <select
                value={selectedGameId}
                disabled={gameSelectionMode === "random" && !gameSelectionConfig.allowProductionOverride}
                onChange={(event) => setSelectedGameId(event.target.value)}
                className="mt-1 w-full rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary disabled:opacity-60"
              >
                <option value="">Selecione um jogo</option>
                {eligibleGames.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {gameSelectionMode === "random" ? (
              <div className="flex flex-col gap-2">
                <Button type="button" variant="secondary" onClick={drawMatchGame} loading={submitting}>
                  {game ? "Sortear novamente" : "Sortear jogo"}
                </Button>
                {/* No sorteio, trocar o jogo na lista não salvava nada — só o
                    "Sortear novamente" gravava. Quando a organização pode
                    sobrepor, este botão persiste a escolha manual. */}
                {gameSelectionConfig.allowProductionOverride && selectedGameId && selectedGameId !== match.game_id && (
                  <Button type="button" onClick={() => saveGameChoice(selectedGameId, "organizer")} loading={submitting}>
                    Salvar jogo escolhido
                  </Button>
                )}
              </div>
            ) : (
              <Button type="button" variant="secondary" onClick={() => saveGameChoice()} loading={submitting}>
                Salvar escolha
              </Button>
            )}
          </div>
          {gameSelectionMode === "random" && gameSelectionConfig.allowProductionOverride && (
            <p className="mt-2 text-xs text-text-muted">
              Sorteie de novo ou escolha um jogo na lista e toque em “Salvar jogo escolhido”.
            </p>
          )}
          {eligibleGames.length === 0 && (
            <p className="mt-3 text-xs text-warning">
              Nenhum jogo selecionado para o torneio está liberado para esta fase.
            </p>
          )}
        </Card>
      ) : (
        <Card className="mt-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-bold text-text-primary">Jogos da série</p>
              <p className="mt-1 text-xs text-text-muted">
                As escolhas e os vetos ficam salvos no histórico antes de o placar ser registrado.
              </p>
            </div>
            {details.length === 0 ? (
              <Button type="button" variant="secondary" onClick={prepareRoundGameChoices}>
                Preparar escolhas
              </Button>
            ) : (
              <Button type="button" variant="secondary" onClick={saveSeriesGameChoices} loading={submitting}>
                Salvar escolhas
              </Button>
            )}
          </div>
          {eligibleGames.length === 0 && (
            <p className="mt-3 text-xs text-warning">
              Selecione ao menos um jogo para esta fase antes de preparar a série.
            </p>
          )}
        </Card>
      )}

      <div className="mt-5">
        <label className="text-xs font-semibold uppercase tracking-wide text-text-secondary" htmlFor="score-mode">
          Formato do placar
        </label>
        <select id="score-mode" value={bestOf > 1 || isOneVsOneSpecial || hasRoundGameChoices ? "sets" : scoreMode}
          disabled={bestOf > 1 || isOneVsOneSpecial || hasRoundGameChoices}
          onChange={(event) => {
            setScoreMode(event.target.value as ScoreMode);
            setDetails([]);
          }}
          className="mt-2 w-full rounded-lg border border-border-default bg-background-tertiary px-3 py-3 text-sm text-text-primary">
          <option value="simples">Placar simples</option>
          <option value="sets">Sets</option>
          <option value="mapas">Mapas</option>
          <option value="rounds">Rounds</option>
          <option value="corridas">Corridas</option>
          <option value="acumulado">Pontuação acumulada</option>
        </select>
        {bestOf > 1 && (
          <p className="mt-2 text-xs text-text-muted">
            Confronto melhor de {bestOf}: vence quem alcançar {Math.floor(bestOf / 2) + 1} vitórias.
          </p>
        )}
        {isOneVsOneSpecial && (
          <p className="mt-2 text-xs text-text-muted">
            Dois confrontos 1x1. Se ficar 1 a 1, adicione o desempate e escolha os representantes.
          </p>
        )}
      </div>

      {editing && affected > 0 && (
        <div className="mt-4">
          <Alert>
            Atenção: {affected} {affected === 1 ? "partida seguinte já tem" : "partidas seguintes já têm"}{" "}
            resultado e {affected === 1 ? "será apagada" : "serão apagadas"}, porque{" "}
            {affected === 1 ? "depende" : "dependem"} de quem venceu aqui.
          </Alert>
        </div>
      )}

      {scoreMode === "simples" && bestOf === 1 && !hasRoundGameChoices ? <div className="mt-6">
        <Card>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <ScoreSide label={sides.homeLabel} value={home} onChange={setHome} disabled={disabled} />
            <span className="pb-6 text-center text-xl font-bold text-text-muted">×</span>
            <ScoreSide label={sides.awayLabel} value={away} onChange={setAway} disabled={disabled} />
          </div>
        </Card>
      </div> : (
        <Card className="mt-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold text-text-primary">Placar detalhado</p>
            <Button type="button" variant="secondary" onClick={addDetail}>
              {isOneVsOneSpecial
                ? "+ Adicionar desempate"
                : hasRoundGameChoices ? "+ Adicionar jogo" : "+ Adicionar etapa"}
            </Button>
          </div>
          {details.length === 0 ? (
            <p className="mt-4 text-sm text-text-muted">
              {hasRoundGameChoices
                ? "Prepare as escolhas acima para definir os jogos da série."
                : "Adicione os sets, mapas, rounds, corridas ou etapas realizadas."}
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {details.map((detail, index) => {
                const choiceRule = gameChoiceRuleForRound(index + 1, gameSelectionConfig, gameSelectionMode);
                const chooserLabel = choiceRule.chosenBySide === "home"
                  ? sides.homeLabel
                  : choiceRule.chosenBySide === "away" ? sides.awayLabel : null;
                const vetoesUsedByHome = details.flatMap((item) => item.gameVetoes ?? [])
                  .filter((veto) => veto.participantId === sides.homeKey).length;
                const vetoesUsedByAway = details.flatMap((item) => item.gameVetoes ?? [])
                  .filter((veto) => veto.participantId === sides.awayKey).length;
                const unusedEligibleGames = eligibleGames.filter((candidate) =>
                  candidate.id === detail.gameId ||
                  !details.some((item, itemIndex) => itemIndex !== index && item.gameId === candidate.id)
                );
                const eligibleGamesForRound = gameSelectionConfig.avoidRepeatedGame && unusedEligibleGames.length > 0
                  ? unusedEligibleGames
                  : eligibleGames;
                const homeScoreLabel = detail.participantHome
                  ? nameById[detail.participantHome] ?? detail.participantHome
                  : sides.homeLabel;
                const awayScoreLabel = detail.participantAway
                  ? nameById[detail.participantAway] ?? detail.participantAway
                  : sides.awayLabel;
                return (
                <li key={index} className="rounded-lg border border-border-default bg-background-tertiary p-3">
                  <div className="flex items-center justify-between gap-2">
                    <input value={detail.label} maxLength={30}
                      onChange={(event) => setDetails((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))}
                      className="min-w-0 flex-1 bg-transparent text-sm font-bold text-text-primary outline-none" />
                    {(!isOneVsOneSpecial || index >= 2) && (
                      <button type="button" onClick={() => setDetails((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                        className="text-xs font-semibold text-danger">Remover</button>
                    )}
                  </div>
                  {hasRoundGameChoices && (
                    <div className="mt-3 rounded-lg border border-brand-cyan/25 bg-brand-cyan/5 p-3">
                      <p className="text-xs font-bold text-brand-cyan">
                        {choiceRule.label}{chooserLabel ? `: ${chooserLabel}` : ""}
                      </p>
                      <select
                        value={detail.gameId ?? ""}
                        disabled={choiceRule.method === "random" && !gameSelectionConfig.allowProductionOverride}
                        onChange={(event) => updateRoundGame(index, event.target.value)}
                        aria-label={`Jogo do round ${index + 1}`}
                        className="mt-2 w-full rounded-lg border border-border-default bg-surface-secondary p-2 text-sm text-text-primary disabled:opacity-60"
                      >
                        <option value="">Selecione um jogo</option>
                        {eligibleGamesForRound.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>{candidate.name}</option>
                        ))}
                      </select>
                      {choiceRule.method === "random" && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {gameSelectionConfig.allowProductionOverride && (
                            <Button type="button" variant="secondary" onClick={() => rerollRoundGame(index)}>
                              Sortear novamente
                            </Button>
                          )}
                          {gameSelectionConfig.vetoesPerParticipant > 0 && detail.gameId && (
                            <>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={vetoesUsedByHome >= gameSelectionConfig.vetoesPerParticipant}
                                onClick={() => vetoRoundGame(index, sides.homeKey)}
                              >
                                Veto de {sides.homeLabel} ({gameSelectionConfig.vetoesPerParticipant - vetoesUsedByHome})
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={vetoesUsedByAway >= gameSelectionConfig.vetoesPerParticipant}
                                onClick={() => vetoRoundGame(index, sides.awayKey)}
                              >
                                Veto de {sides.awayLabel} ({gameSelectionConfig.vetoesPerParticipant - vetoesUsedByAway})
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                      {(detail.gameVetoes ?? []).length > 0 && (
                        <ul className="mt-2 text-xs text-text-muted">
                          {(detail.gameVetoes ?? []).map((veto, vetoIndex) => (
                            <li key={`${veto.participantId}-${veto.gameId}-${vetoIndex}`}>
                              {nameById[veto.participantId] ?? veto.participantId} vetou {games.find((item) => item.id === veto.gameId)?.name ?? "jogo anterior"}.
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {oneVsOneTeams && (
                    <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <select value={detail.participantHome ?? ""}
                        onChange={(event) => setDetails((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, participantHome: event.target.value } : item))}
                        className="rounded-lg border border-border-default bg-surface-secondary p-2 text-sm text-text-primary">
                        {oneVsOneTeams.teamA.map((playerId) => <option key={playerId} value={playerId}>{nameById[playerId] ?? playerId}</option>)}
                      </select>
                      <span className="text-text-muted">×</span>
                      <select value={detail.participantAway ?? ""}
                        onChange={(event) => setDetails((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, participantAway: event.target.value } : item))}
                        className="rounded-lg border border-border-default bg-surface-secondary p-2 text-sm text-text-primary">
                        {oneVsOneTeams.teamB.map((playerId) => <option key={playerId} value={playerId}>{nameById[playerId] ?? playerId}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
                    <label className="min-w-0 text-center">
                      <span className="mb-1 flex min-h-8 items-end justify-center break-words text-xs font-bold leading-tight text-text-secondary">
                        {homeScoreLabel}
                      </span>
                      <input type="number" min={0} max={LIMITS.score} value={detail.home}
                        aria-label={`Pontos de ${homeScoreLabel} em ${detail.label}`}
                        onChange={(event) => updateDetail(index, "home", Number(event.target.value))}
                        className="tabular w-full rounded-lg border border-border-default bg-surface-secondary p-2 text-center text-xl font-bold text-text-primary" />
                    </label>
                    <span className="pb-3 text-text-muted" aria-hidden="true">×</span>
                    <label className="min-w-0 text-center">
                      <span className="mb-1 flex min-h-8 items-end justify-center break-words text-xs font-bold leading-tight text-text-secondary">
                        {awayScoreLabel}
                      </span>
                      <input type="number" min={0} max={LIMITS.score} value={detail.away}
                        aria-label={`Pontos de ${awayScoreLabel} em ${detail.label}`}
                        onChange={(event) => updateDetail(index, "away", Number(event.target.value))}
                        className="tabular w-full rounded-lg border border-border-default bg-surface-secondary p-2 text-center text-xl font-bold text-text-primary" />
                    </label>
                  </div>
                </li>
              );})}
            </ul>
          )}
        </Card>
      )}

      <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500}
        placeholder="Observação ou justificativa da alteração (opcional em resultado novo)"
        className="mt-4 min-h-24 w-full rounded-lg border border-border-default bg-background-tertiary p-3 text-sm text-text-primary" />

      {error && (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3">
        <Button onClick={saveWithScore} loading={submitting} disabled={disabled}>
          Salvar placar
        </Button>

        <p className="mt-2 text-center text-xs text-text-muted">ou registre só quem venceu</p>
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="secondary"
            disabled={submitting || disabled}
            onClick={() => save(sides.homeKey, null, hasRoundGameChoices ? details : [])}
          >
            {sides.homeLabel}
          </Button>
          <Button
            variant="secondary"
            disabled={submitting || disabled}
            onClick={() => save(sides.awayKey, null, hasRoundGameChoices ? details : [])}
          >
            {sides.awayLabel}
          </Button>
        </div>

        <p className="mt-2 text-center text-xs text-text-muted">W.O.</p>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" disabled={submitting || disabled}
            onClick={() => save(sides.homeKey, {
              home: woWinnerScore, away: woLoserScore,
              display: `${woWinnerScore} x ${woLoserScore} (W.O.)`,
            }, [], "wo")}>
            W.O. para {sides.homeLabel}
          </Button>
          <Button variant="secondary" disabled={submitting || disabled}
            onClick={() => save(sides.awayKey, {
              home: woLoserScore, away: woWinnerScore,
              display: `${woLoserScore} x ${woWinnerScore} (W.O.)`,
            }, [], "wo")}>
            W.O. para {sides.awayLabel}
          </Button>
        </div>

        <Button variant="danger" onClick={cancelMatch} disabled={submitting}>
          Cancelar partida
        </Button>

        <Button
          variant="secondary"
          onClick={() => (editing ? setEditing(false) : router.push(`/torneios/${id}`))}
        >
          Cancelar
        </Button>
      </div>
      <MatchHistory history={history} />
    </main>
  );
}

function roundSelectionMethodLabel(method: NonNullable<ScoreDetail["gameSelectionMethod"]>) {
  const labels: Record<NonNullable<ScoreDetail["gameSelectionMethod"]>, string> = {
    home: "escolha do mandante",
    away: "escolha do visitante",
    random: "sorteio",
    organizer: "escolha da organização",
  };
  return labels[method];
}

function MatchHistory({ history }: { history: MatchEvent[] }) {
  if (history.length === 0) return null;
  const labels: Record<string, string> = {
    resultado_registrado: "Resultado registrado",
    resultado_editado: "Resultado editado",
    partida_reaberta: "Partida reaberta",
    partida_cancelada: "Partida cancelada",
    partida_reagendada: "Partida reagendada",
    jogo_definido: "Jogo da partida definido",
    jogos_definidos: "Jogos da série definidos",
  };
  return (
    <section className="mt-8">
      <h2 className="font-display text-base font-bold text-text-primary">Histórico da partida</h2>
      <ul className="mt-3 space-y-2">
        {history.map((event) => (
          <li key={event.id} className="rounded-lg border border-border-default bg-surface-secondary p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-text-primary">{labels[event.action] ?? event.action}</span>
              <time className="text-xs text-text-muted" dateTime={event.created_at}>
                {new Date(event.created_at).toLocaleString("pt-BR")}
              </time>
            </div>
            {event.justification && <p className="mt-2 text-xs text-text-secondary">{event.justification}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ScoreSide({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="text-center">
      <p className="mb-2 min-h-10 text-sm font-semibold text-text-primary">{label}</p>
      <input
        type="number"
        min={0}
        max={LIMITS.score}
        inputMode="numeric"
        value={value}
        disabled={disabled}
        aria-label={`Placar de ${label}`}
        onChange={(e) => onChange(Math.min(LIMITS.score, Math.max(0, Number(e.target.value))))}
        className="tabular w-full rounded-lg border border-border-default bg-background-tertiary py-3 text-center font-display text-4xl font-extrabold text-text-primary disabled:opacity-40"
      />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={disabled || value <= 0}
          onClick={() => onChange(Math.max(0, value - 1))}
          aria-label={`Diminuir placar de ${label}`}
          className="min-h-11 rounded-lg border border-border-highlight bg-surface-secondary text-lg font-bold text-text-primary disabled:opacity-40"
        >
          −
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(Math.min(LIMITS.score, value + 1))}
          aria-label={`Aumentar placar de ${label}`}
          className="min-h-11 rounded-lg border border-border-highlight bg-surface-secondary text-lg font-bold text-text-primary disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}

/** Um lado do confronto: as fotos de quem joga, mais o rótulo já pronto. */
function MatchupSide({
  ids,
  label,
  nameById,
  avatarByPlayerId,
  align = "left",
}: {
  ids: string[];
  label: string;
  nameById: Record<string, string>;
  avatarByPlayerId: Record<string, string>;
  align?: "left" | "right";
}) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${align === "right" ? "flex-row-reverse text-right" : ""}`}>
      <span className="flex shrink-0 -space-x-1.5">
        {ids.slice(0, 2).map((pid, i) => (
          <span key={`${pid}-${i}`} className="rounded-full ring-2 ring-surface-primary">
            <Avatar name={nameById[pid] ?? "?"} avatarPath={avatarByPlayerId[pid]} size="md" />
          </span>
        ))}
      </span>
      <span className="min-w-0 truncate text-sm font-semibold text-text-primary">{label}</span>
    </div>
  );
}
