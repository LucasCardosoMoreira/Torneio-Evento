"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import {
  buildInitialMatchRows,
  buildGroupStageRows,
  formFixedTeams,
} from "@/lib/formats";
import {
  groupStageCycles,
  type GroupStageConfig,
} from "@/lib/formats/groupStage/types";
import type { FixedDoublesConfig, FixedTeamDefinition } from "@/lib/formats/roundRobin/types";
import type { SwissConfig } from "@/lib/formats/swiss/types";
import { Button } from "@/components/ui/button";
import { LIMITS } from "@/lib/limits";
import { Alert, Badge, Card, Field, PageLoading, PageTitle, inputClass } from "@/components/ui";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { OrganizerRequired } from "@/components/organizer/organizer-required";
import { Avatar } from "@/components/ui/avatar";
import { estimatePhase, FORMAT_LABELS } from "@/lib/phases/config";
import { FluxoDeFases } from "@/components/tournament/fluxo-de-fases";
import { routeRowToRota, type RouteRow } from "@/lib/routing/db";
import { validarFluxo } from "@/lib/routing/validate";
import { vagasQueAvancam } from "@/lib/routing/vagasDeGrupos";
import type { FaseDoFluxo } from "@/lib/routing/types";
import type { GamePoolCandidate } from "@/lib/games/assignment";
import {
  gameSelectionModeLabel,
  normalizeGameSelectionConfig,
  type GameSelectionConfig,
} from "@/lib/games/selection";
import type {
  PersonRow,
  PlayerRow,
  StageRow,
  TournamentRow,
  FormatType,
  StageGeneratedData,
  TournamentReserveRow,
  FormatConfig,
  GamePoolRow,
} from "@/lib/supabase/types";

const MIN_PLAYERS: Record<FormatType, number> = {
  round_robin_doubles: 4,
  fixed_doubles: 4,
  round_robin: 2,
  single_elimination: 2,
  double_elimination: 2,
  group_stage: 4,
  swiss: 2,
};

function previewRules(formatType: FormatType, config: FormatConfig): string[] {
  const rules: string[] = [];
  const gameSelection = normalizeGameSelectionConfig(
    (config as { gameSelection?: Partial<GameSelectionConfig> }).gameSelection
  );
  rules.push(`Escolha dos jogos: ${gameSelectionModeLabel(gameSelection.mode)}.`);
  if (gameSelection.finalMode) {
    rules.push(`Na final: ${gameSelectionModeLabel(gameSelection.finalMode)}.`);
  }
  if (["round_robin_doubles", "fixed_doubles", "round_robin", "group_stage", "swiss"].includes(formatType)) {
    const values = config as Record<string, unknown>;
    rules.push(`Pontuação: vitória ${values.pointsWin ?? values.pointsPerWin ?? 3}, empate ${values.pointsDraw ?? 1}, derrota ${values.pointsLoss ?? 0}, W.O. ${values.pointsWo ?? values.pointsWin ?? values.pointsPerWin ?? 3}.`);
    rules.push(values.allowDraw === true ? "Empates são permitidos." : "Empates não são permitidos.");
  }
  if (formatType === "round_robin_doubles") {
    const values = config as import("@/lib/supabase/types").RoundRobinDoublesConfig;
    rules.push(values.maxPartners ? `Máximo de ${values.maxPartners} parceiros por jogador.` : "Todos devem formar dupla com todos quando a combinação for viável.");
    rules.push(`Intervalo mínimo: ${values.minimumRestRounds ?? 0} rodada(s); máximo consecutivo: ${values.maxConsecutiveMatches || "sem limite"}.`);
  }
  if (formatType === "round_robin" || formatType === "fixed_doubles") {
    const values = config as import("@/lib/formats/roundRobin/types").RoundRobinConfig;
    // Quem classifica e quem vai à repescagem está nas rotas, mostradas no
    // FluxoDeFases logo acima — repetir aqui a partir da config era exibir
    // outra fonte, que podia discordar.
    const cycles = values.cycles ?? 1;
    rules.push(`${cycles} partida(s) contra cada ${formatType === "fixed_doubles" ? "dupla" : "adversário"}.`);
  }
  if (formatType === "group_stage") {
    const values = config as GroupStageConfig;
    rules.push(`${values.groupCount} grupo(s).`);
    rules.push(`${groupStageCycles(values)} partida(s) contra cada adversário do mesmo grupo.`);
  }
  if (formatType === "swiss") {
    const values = config as SwissConfig;
    rules.push(`${values.rounds} rodada(s); folga vale ${values.pointsBye} ponto(s).`);
    rules.push(`Critérios: ${(values.tiebreakers ?? []).join(", ") || "ordem padrão do Sistema suíço"}.`);
  }
  if (formatType === "single_elimination" || formatType === "double_elimination") {
    const values = config as import("@/lib/supabase/types").EliminationConfig;
    rules.push(`Confrontos melhor de ${values.bestOf ?? 1}; semifinais melhor de ${values.semifinalBestOf ?? values.bestOf ?? 1}; final melhor de ${values.finalBestOf ?? values.bestOf ?? 1}.`);
    if (formatType === "single_elimination") {
      const thirdPlaceLabels = {
        match: "disputa entre os participantes derrotados nas semifinais",
        previous_campaign: "melhor campanha anterior entre os semifinalistas",
        shared: "compartilhado entre os semifinalistas derrotados",
        none: "não definido",
      } as const;
      rules.push(`Terceiro lugar: ${thirdPlaceLabels[values.thirdPlace ?? "match"]}.`);
    }
    if (formatType === "double_elimination") rules.push(values.allowGrandFinalReset === false ? "Sem partida extra na grande final." : "Partida extra na grande final quando necessária.");
  }
  return rules;
}

export default function TournamentPlayersPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { organizer } = useOrganizer();

  const [tournament, setTournament] = useState<TournamentRow | null>(null);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [reserves, setReserves] = useState<TournamentReserveRow[]>([]);
  const [gamePool, setGamePool] = useState<GamePoolRow[]>([]);
  const [routeRows, setRouteRows] = useState<RouteRow[]>([]);
  const [fixedTeams, setFixedTeams] = useState<FixedTeamDefinition[]>([]);
  const [assignments, setAssignments] = useState<Record<string, number>>({});
  const [swissPairs, setSwissPairs] = useState<[string, string | null][]>([]);
  const [blockedPairs, setBlockedPairs] = useState<[string, string][]>([]);
  const [eliminationOrder, setEliminationOrder] = useState<string[]>([]);
  const [groupPotCount, setGroupPotCount] = useState(2);
  const [eliminationPotCount, setEliminationPotCount] = useState(2);
  const [byePlayerIds, setByePlayerIds] = useState<string[]>([]);
  const [directEntryIds, setDirectEntryIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [quickName, setQuickName] = useState("");
  const [error, setError] = useState("");
  const enrollmentLocks = useRef(new Set<string>());
  const [bulkEnrollmentBusy, setBulkEnrollmentBusy] = useState(false);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    const [{ data: t }, { data: s }, { data: ppl }, { data: p }, { data: r }, { data: games }, { data: routes }] = await Promise.all([
      supabase.from("tournaments").select("*").eq("id", id).single(),
      supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
      supabase.from("people").select("*").eq("is_active", true).order("name"),
      supabase.from("players").select("*").eq("tournament_id", id).order("created_at"),
      supabase.from("tournament_reserves").select("*").eq("tournament_id", id).order("created_at"),
      supabase.from("game_pool").select("*").eq("tournament_id", id).order("name"),
      supabase.from("phase_routes").select("*").eq("tournament_id", id).order("priority"),
    ]);
    setTournament(t);
    setStages(s ?? []);
    setPeople(ppl ?? []);
    setPlayers(p ?? []);
    setReserves(r ?? []);
    setGamePool(games ?? []);
    setRouteRows((routes ?? []) as RouteRow[]);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`inscricoes-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "tournament_reserves", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "stages", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_pool", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "phase_routes", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "people" }, load)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load]);

  const enrolledPersonIds = useMemo(
    () => new Set(players.map((p) => p.person_id).filter(Boolean)),
    [players]
  );

  // Foto de cada jogador inscrito, achada pelo vínculo com o cadastro global.
  // `people` já está carregado, então não custa uma consulta a mais.
  const avatarByPlayerId = useMemo(() => {
    const porPessoa = new Map(people.map((person) => [person.id, person.avatar_path]));
    const out: Record<string, string | null> = {};
    for (const player of players) {
      out[player.id] = player.person_id ? porPessoa.get(player.person_id) ?? null : null;
    }
    return out;
  }, [people, players]);

  const reservePersonIds = useMemo(
    () => new Set(reserves.map((reserve) => reserve.person_id).filter(Boolean)),
    [reserves]
  );

  const firstStage = stages[0];
  const fixedConfig = firstStage?.format_type === "fixed_doubles"
    ? firstStage.format_config as FixedDoublesConfig
    : null;
  const groupConfig = firstStage?.format_type === "group_stage"
    ? firstStage.format_config as GroupStageConfig
    : null;
  const swissConfig = firstStage?.format_type === "swiss"
    ? firstStage.format_config as SwissConfig
    : null;
  const rotatingConfig = firstStage?.format_type === "round_robin_doubles"
    ? firstStage.format_config as import("@/lib/supabase/types").RoundRobinDoublesConfig
    : null;
  const eliminationConfig = firstStage && ["single_elimination", "double_elimination"].includes(firstStage.format_type)
    ? firstStage.format_config as import("@/lib/supabase/types").EliminationConfig
    : null;
  const directDestination = stages.find((stage, index) =>
    index > 0 && Number((stage.format_config as import("@/lib/supabase/types").EliminationConfig).directEntryCount ?? 0) > 0
  );
  const directDestinationConfig = directDestination
    ? directDestination.format_config as import("@/lib/supabase/types").EliminationConfig
    : null;

  useEffect(() => {
    if (!fixedConfig || fixedConfig.formation !== "manual") return;
    if (fixedConfig.teams?.length) {
      setFixedTeams(fixedConfig.teams);
      return;
    }
    setFixedTeams(Array.from({ length: Math.floor(players.length / 2) }, (_, index) => ({
      id: `dupla-${index + 1}`,
      name: `Dupla ${index + 1}`,
      memberIds: [players[index * 2]?.id ?? "", players[index * 2 + 1]?.id ?? ""],
      seed: index + 1,
    })));
  }, [fixedConfig, players]);

  useEffect(() => {
    if (!groupConfig || !["pots", "manual"].includes(groupConfig.distribution)) return;
    const restored: Record<string, number> = {};
    if (groupConfig.distribution === "pots") {
      setGroupPotCount(Math.max(
        2,
        groupConfig.pots?.length ?? Math.ceil(players.length / Math.max(1, groupConfig.groupCount))
      ));
      groupConfig.pots?.forEach((pot, slot) => pot.forEach((playerId) => { restored[playerId] = slot; }));
    } else {
      groupConfig.manualGroups?.forEach((group, slot) => group.memberIds.forEach((playerId) => { restored[playerId] = slot; }));
    }
    players.forEach((player, index) => {
      if (restored[player.id] === undefined) {
        restored[player.id] = groupConfig.distribution === "pots"
          ? Math.floor(index / Math.max(1, groupConfig.groupCount))
          : index % Math.max(1, groupConfig.groupCount);
      }
    });
    setAssignments(restored);
  }, [groupConfig, players]);

  useEffect(() => {
    if (!swissConfig || swissConfig.firstRound !== "manual") return;
    if (swissConfig.manualFirstRound?.length) {
      setSwissPairs(swissConfig.manualFirstRound);
      return;
    }
    const pairs: [string, string | null][] = [];
    for (let index = 0; index < players.length; index += 2) {
      pairs.push([players[index]?.id ?? "", players[index + 1]?.id ?? null]);
    }
    setSwissPairs(pairs);
  }, [swissConfig, players]);

  useEffect(() => {
    if (rotatingConfig) setBlockedPairs(rotatingConfig.blockedPartnerships ?? []);
  }, [rotatingConfig]);

  useEffect(() => {
    if (!eliminationConfig) return;
    setEliminationOrder(
      eliminationConfig.manualOrder?.length ? eliminationConfig.manualOrder : players.map((player) => player.id)
    );
    setByePlayerIds(eliminationConfig.byePlayerIds ?? []);
    if (eliminationConfig.pots?.length) {
      setEliminationPotCount(eliminationConfig.pots.length);
      const restored: Record<string, number> = {};
      eliminationConfig.pots.forEach((pot, index) => pot.forEach((playerId) => { restored[playerId] = index; }));
      setAssignments(restored);
    } else if (eliminationConfig.distribution === "pots") {
      setAssignments(Object.fromEntries(players.map((player, index) => [player.id, index % 2])));
    }
  }, [eliminationConfig, players]);

  useEffect(() => {
    if (!directDestinationConfig) return;
    const count = directDestinationConfig.directEntryCount ?? 0;
    setDirectEntryIds(
      directDestinationConfig.directEntryIds?.length
        ? directDestinationConfig.directEntryIds
        : players.slice(0, count).map((player) => player.id)
    );
  }, [directDestinationConfig, players]);

  async function setPersonEnrollment(person: PersonRow, shouldEnroll: boolean) {
    if (!organizer) return;
    if (enrollmentLocks.current.has(person.id)) return;
    enrollmentLocks.current.add(person.id);
    try {
      setError("");
      const { data: currentRows, error: lookupError } = await supabase.from("players").select("id")
        .eq("tournament_id", id).eq("person_id", person.id).limit(1);
      if (lookupError) throw lookupError;

      const existing = currentRows?.[0];
      if (shouldEnroll && !existing) {
        // O nome é copiado para a inscrição: renomear a pessoa depois não
        // reescreve o histórico de um torneio já disputado.
        const { error: insertError } = await supabase
          .from("players")
          .insert({ tournament_id: id, person_id: person.id, name: person.name });
        if (insertError && !insertError.message.includes("duplicate")) throw insertError;
      } else if (!shouldEnroll && existing) {
        const { error: deleteError } = await supabase.from("players").delete().eq("id", existing.id);
        if (deleteError) throw deleteError;
      }
      await load();
    } catch {
      setError(shouldEnroll
        ? `Não foi possível inscrever ${person.name}. Tente novamente.`
        : `Não foi possível retirar ${person.name}. Tente novamente.`);
    } finally {
      enrollmentLocks.current.delete(person.id);
    }
  }

  async function setAllPeopleEnrollment(shouldEnroll: boolean) {
    if (!organizer || bulkEnrollmentBusy) return;
    setBulkEnrollmentBusy(true);
    setError("");
    try {
      if (shouldEnroll) {
        const { data: currentRows, error: lookupError } = await supabase
          .from("players")
          .select("person_id")
          .eq("tournament_id", id);
        if (lookupError) throw lookupError;

        const currentPersonIds = new Set(
          (currentRows ?? []).map((row) => row.person_id).filter(Boolean)
        );
        const rows = people
          .filter((person) => !reservePersonIds.has(person.id) && !currentPersonIds.has(person.id))
          .map((person) => ({ tournament_id: id, person_id: person.id, name: person.name }));
        if (rows.length > 0) {
          const { error: insertError } = await supabase.from("players").insert(rows);
          if (insertError) throw insertError;
        }
      } else {
        const { error: deleteError } = await supabase
          .from("players")
          .delete()
          .eq("tournament_id", id);
        if (deleteError) throw deleteError;
      }
      await load();
    } catch {
      setError(shouldEnroll
        ? "Não foi possível inscrever todos os jogadores. Tente novamente."
        : "Não foi possível retirar todos os jogadores. Tente novamente.");
    } finally {
      setBulkEnrollmentBusy(false);
    }
  }

  async function toggleReserve(person: PersonRow) {
    if (!organizer) return;
    if (enrolledPersonIds.has(person.id)) {
      setError("Retire o jogador da lista de inscritos antes de marcá-lo como reserva.");
      return;
    }
    const existing = reserves.find((reserve) => reserve.person_id === person.id);
    const result = existing
      ? await supabase.from("tournament_reserves").delete().eq("id", existing.id)
      : await supabase.from("tournament_reserves").insert({
          tournament_id: id,
          person_id: person.id,
          name_snapshot: person.name,
        });
    if (result.error) setError(result.error.message);
    else {
      setError("");
      load();
    }
  }

  /** Cadastra no catálogo global e já inscreve neste torneio. */
  async function quickCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;

    const existing = people.find((p) => p.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setError(`"${trimmed}" já está cadastrado — é só marcar na lista.`);
      setQuickName("");
      return;
    }

    const { data: created, error: createError } = await supabase
      .from("people")
      .insert({ name: trimmed })
      .select()
      .single();
    if (createError || !created) {
      setError("Não foi possível cadastrar o jogador. Tente novamente.");
      return;
    }
    await supabase
      .from("players")
      .insert({ tournament_id: id, person_id: created.id, name: created.name });
    setQuickName("");
    setError("");
    load();
  }

  async function saveParticipantConfiguration(): Promise<FormatConfig | null> {
    if (!firstStage) return null;
    setError("");
    if (firstStage.format_type === "fixed_doubles") {
      const config = firstStage.format_config as FixedDoublesConfig;
      if (config.formation !== "manual") return config;
      const members = fixedTeams.flatMap((team) => team.memberIds);
      if (
        players.length % 2 !== 0 ||
        fixedTeams.length !== players.length / 2 ||
        fixedTeams.some((team) => !team.name.trim() || team.memberIds.length !== 2 || team.memberIds.some((member) => !member)) ||
        members.length !== new Set(members).size ||
        members.length !== players.length
      ) {
        setError("Defina duplas completas, sem repetir nem deixar jogador de fora.");
        return null;
      }
      const normalized = fixedTeams.map((team, index) => ({
        ...team,
        id: `dupla-${index + 1}`,
        name: team.name.trim(),
        seed: index + 1,
      }));
      const { error: stageError } = await supabase.from("stages").update({
        format_config: { ...config, teams: normalized },
      }).eq("id", firstStage.id);
      if (stageError) {
        setError(stageError.message);
        return null;
      }
      await persistNormalizedTeams(firstStage.id, normalized);
      return { ...config, teams: normalized };
    }
    if (firstStage.format_type === "group_stage") {
      const config = firstStage.format_config as GroupStageConfig;
      if (config.distribution === "pots") {
        const pots = Array.from({ length: groupPotCount }, () => [] as string[]);
        players.forEach((player) => pots[assignments[player.id] ?? 0]?.push(player.id));
        if (pots.some((pot) => pot.length === 0) || pots.flat().length !== players.length) {
          setError("Distribua todos os participantes em potes não vazios. Cada pote pode receber vários nomes.");
          return null;
        }
        const { error: stageError } = await supabase.from("stages").update({
          format_config: { ...config, pots, manualGroups: undefined },
        }).eq("id", firstStage.id);
        if (stageError) { setError(stageError.message); return null; }
        return { ...config, pots, manualGroups: undefined };
      } else if (config.distribution === "manual") {
        const manualGroups = Array.from({ length: config.groupCount }, (_, index) => ({
          name: `Grupo ${String.fromCharCode(65 + index)}`,
          memberIds: players.filter((player) => (assignments[player.id] ?? 0) === index).map((player) => player.id),
        }));
        if (manualGroups.some((group) => group.memberIds.length < 2)) {
          setError("Cada grupo manual precisa ter ao menos dois participantes.");
          return null;
        }
        const { error: stageError } = await supabase.from("stages").update({
          format_config: { ...config, manualGroups, pots: undefined },
        }).eq("id", firstStage.id);
        if (stageError) { setError(stageError.message); return null; }
        return { ...config, manualGroups, pots: undefined };
      }
    }
    if (firstStage.format_type === "round_robin_doubles") {
      const config = firstStage.format_config as import("@/lib/supabase/types").RoundRobinDoublesConfig;
      const enrolled = new Set(players.map((player) => player.id));
      const normalizedKeys = blockedPairs.map(([a, b]) => [a, b].sort().join("|"));
      if (blockedPairs.some(([a, b]) => !a || !b || a === b || !enrolled.has(a) || !enrolled.has(b)) || new Set(normalizedKeys).size !== normalizedKeys.length) {
        setError("As parcerias bloqueadas devem usar dois inscritos diferentes, sem repetição.");
        return null;
      }
      const updated = { ...config, blockedPartnerships: blockedPairs };
      const { error: stageError } = await supabase.from("stages").update({ format_config: updated }).eq("id", firstStage.id);
      if (stageError) { setError(stageError.message); return null; }
      return updated;
    }
    if (firstStage.format_type === "single_elimination" || firstStage.format_type === "double_elimination") {
      const config = firstStage.format_config as import("@/lib/supabase/types").EliminationConfig;
      const enrolled = new Set(players.map((player) => player.id));
      let manualOrder = config.manualOrder;
      let pots = config.pots;
      if (config.distribution === "manual") {
        if (eliminationOrder.length !== players.length || new Set(eliminationOrder).size !== players.length || eliminationOrder.some((playerId) => !enrolled.has(playerId))) {
          setError("A ordem manual deve usar cada participante exatamente uma vez.");
          return null;
        }
        manualOrder = eliminationOrder;
      }
      if (config.distribution === "pots") {
        pots = Array.from({ length: eliminationPotCount }, () => [] as string[]);
        players.forEach((player) => pots?.[assignments[player.id] ?? 0]?.push(player.id));
        if (pots.some((pot) => pot.length === 0) || pots.flat().length !== players.length) {
          setError("Distribua todos os participantes em potes não vazios.");
          return null;
        }
      }
      if (config.byeAssignment === "manual") {
        const bracketSize = 2 ** Math.ceil(Math.log2(players.length));
        const expected = bracketSize - players.length;
        if (byePlayerIds.length !== expected || new Set(byePlayerIds).size !== expected || byePlayerIds.some((playerId) => !enrolled.has(playerId))) {
          setError(`Escolha exatamente ${expected} participante(s) para receber folga.`);
          return null;
        }
      }
      const updated = { ...config, manualOrder, pots, byePlayerIds };
      const { error: stageError } = await supabase.from("stages").update({ format_config: updated }).eq("id", firstStage.id);
      if (stageError) { setError(stageError.message); return null; }
      return updated;
    }
    if (firstStage.format_type === "swiss") {
      const config = firstStage.format_config as SwissConfig;
      if (config.firstRound !== "manual") return config;
      const used = swissPairs.flatMap(([p0, p1]) => p1 ? [p0, p1] : [p0]);
      const enrolled = new Set(players.map((player) => player.id));
      const expectedByes = players.length % 2;
      if (
        used.length !== players.length ||
        new Set(used).size !== used.length ||
        used.some((playerId) => !enrolled.has(playerId)) ||
        swissPairs.filter(([, p1]) => p1 === null).length !== expectedByes
      ) {
        setError("O pareamento manual deve usar cada participante uma vez e ter somente a folga necessária.");
        return null;
      }
      const updated = { ...config, manualFirstRound: swissPairs };
      const { error: stageError } = await supabase.from("stages").update({ format_config: updated }).eq("id", firstStage.id);
      if (stageError) { setError(stageError.message); return null; }
      return updated;
    }
    return firstStage.format_config;
  }

  async function persistNormalizedTeams(stageId: string, teams: FixedTeamDefinition[]) {
    const { data: existing } = await supabase.from("teams").select("id").eq("stage_id", stageId);
    if (existing?.length) await supabase.from("teams").delete().eq("stage_id", stageId);
    for (const team of teams) {
      const { data: row, error: teamError } = await supabase.from("teams").insert({
        tournament_id: id,
        stage_id: stageId,
        name: team.name,
        seed: team.seed,
      }).select().single();
      if (teamError || !row) throw new Error(teamError?.message ?? "Não foi possível salvar a dupla.");
      const { error: membersError } = await supabase.from("team_members").insert(
        team.memberIds.map((playerId) => ({ team_id: row.id, player_id: playerId, role: "titular" }))
      );
      if (membersError) throw new Error(membersError.message);
    }
  }

  async function saveDirectEntries() {
    if (!directDestination || !directDestinationConfig || !firstStage) return true;
    const expected = directDestinationConfig.directEntryCount ?? 0;
    const enrolled = new Set(players.map((player) => player.id));
    if (directEntryIds.length !== expected || new Set(directEntryIds).size !== expected || directEntryIds.some((playerId) => !enrolled.has(playerId))) {
      setError(`Escolha exatamente ${expected} participante(s) com vaga direta.`);
      return false;
    }
    const updatedDestination = { ...directDestinationConfig, directEntryIds };
    const { error: destinationError } = await supabase.from("stages").update({ format_config: updatedDestination }).eq("id", directDestination.id);
    if (destinationError) { setError(destinationError.message); return false; }
    const { data: existing } = await supabase.from("phase_routes").select("id")
      .eq("source_phase_id", firstStage.id)
      .eq("destination_phase_id", directDestination.id)
      .eq("selection_type", "selecao_manual")
      .maybeSingle();
    const fields = {
      tournament_id: id,
      source_phase_id: firstStage.id,
      destination_phase_id: directDestination.id,
      route_name: "Participantes com vaga direta",
      selection_type: "selecao_manual",
      position_start: null,
      position_end: null,
      per_group: null,
      status_result: "classificacao_direta",
      max_participants: expected,
      priority: 0,
      automatic: true,
      preserve_seed: true,
      config: { participantIds: directEntryIds, origin: "vaga_direta" },
    };
    const result = existing
      ? await supabase.from("phase_routes").update(fields).eq("id", existing.id)
      : await supabase.from("phase_routes").insert(fields);
    if (result.error) { setError(result.error.message); return false; }
    return true;
  }

  async function startTournament() {
    const firstStage = stages[0];
    if (!firstStage || !organizer) return;
    setError("");
    setGenerating(true);
    try {
      if (!(await saveDirectEntries())) return;
      const configured = await saveParticipantConfiguration();
      if (!configured) return;
      let effectiveConfig = configured;

      const { data: existingMatches } = await supabase
        .from("matches")
        .select("id")
        .eq("stage_id", firstStage.id)
        .limit(1);
      if (existingMatches?.length) {
        throw new Error("Esta fase já possui partidas geradas. A geração duplicada foi bloqueada.");
      }

      const { data: games } = await supabase
        .from("game_pool")
        .select("id, mode_config")
        .eq("tournament_id", id);

      const gameIds: GamePoolCandidate[] = (games ?? []).map((game) => {
        const mode = (game.mode_config ?? {}) as Record<string, unknown>;
        return {
          id: game.id,
          modeConfig: {
            weight: typeof mode.weight === "number" ? mode.weight : 1,
            priority: typeof mode.priority === "number" ? mode.priority : 0,
            usageLimit: typeof mode.usageLimit === "number" ? mode.usageLimit : null,
            fixedForStage: mode.fixedForStage === true,
            fixedRounds: Array.isArray(mode.fixedRounds)
              ? mode.fixedRounds.filter((value): value is number => typeof value === "number")
              : [],
            manualExternalIds: Array.isArray(mode.manualExternalIds)
              ? mode.manualExternalIds.filter((value): value is string => typeof value === "string")
              : [],
            avoidPlayerRepeat: mode.avoidPlayerRepeat === true,
            stageIds: Array.isArray(mode.stageIds)
              ? mode.stageIds.filter((value): value is string => typeof value === "string")
              : [],
            semifinalOnly: mode.semifinalOnly === true,
            finalOnly: mode.finalOnly === true,
          },
        };
      });
      const playerIds = players.filter((player) => !directEntryIds.includes(player.id)).map((p) => p.id);
      if (playerIds.length < minPlayers) {
        throw new Error("Restaram poucos participantes na fase preliminar depois das vagas diretas.");
      }

      if (firstStage.format_type === "fixed_doubles") {
        const rules = effectiveConfig as FixedDoublesConfig;
        if (rules.formation !== "manual") {
          const teams = formFixedTeams(playerIds, rules.formation);
          effectiveConfig = { ...rules, teams };
          const { error: configError } = await supabase.from("stages").update({
            format_config: effectiveConfig,
          }).eq("id", firstStage.id);
          if (configError) throw new Error(configError.message);
          await persistNormalizedTeams(firstStage.id, teams);
        }
      }

      // A fase de grupos sorteia os grupos: isso é estado gerado e precisa ser
      // salvo, senão a classificação não sabe quem está em qual grupo.
      let generatedData: StageGeneratedData | null = null;
      let rows;
      if (firstStage.format_type === "group_stage") {
        const built = buildGroupStageRows(
          id,
          firstStage.id,
          playerIds,
          gameIds,
          effectiveConfig as GroupStageConfig
        );
        rows = built.rows;
        generatedData = { groups: built.groups };
      } else {
        rows = buildInitialMatchRows(
          id,
          firstStage.id,
          firstStage.format_type,
          playerIds,
          gameIds,
          effectiveConfig
        );
      }

      const generationResponse = await fetch("/api/organizador/fases/gerar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tournamentId: id,
          stageId: firstStage.id,
          matches: rows,
          generatedData,
          justification: "Geração inicial confirmada pelo organizador",
        }),
      });
      const generationPayload = await generationResponse.json() as { error?: { message?: string } | string };
      if (!generationResponse.ok) {
        throw new Error(typeof generationPayload.error === "string"
          ? generationPayload.error
          : generationPayload.error?.message ?? "Não foi possível gerar a fase.");
      }

      router.push(`/torneios/${id}`);
    } catch (err) {
      // Erros do gerador (ex.: nº de jogadores impossível para duplas
      // rotativas) trazem a explicação que o organizador precisa ler.
      setError(err instanceof Error ? err.message : "Não foi possível gerar o sorteio.");
    } finally {
      setGenerating(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return people;
    return people.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.nickname ?? "").toLowerCase().includes(q)
    );
  }, [people, search]);

  if (!tournament) return <PageLoading />;

  const locked = tournament.status !== "draft";
  const minPlayers = firstStage ? MIN_PLAYERS[firstStage.format_type] : 2;
  const preliminaryPlayerCount = Math.max(0, players.length - directEntryIds.length);
  const preview = firstStage
    ? estimatePhase(preliminaryPlayerCount, firstStage.format_type, firstStage.format_config)
    : null;
  const rulesPreview = firstStage ? previewRules(firstStage.format_type, firstStage.format_config) : [];
  const eligiblePreviewGames = firstStage ? gamePool.filter((game) => {
    const mode = (game.mode_config ?? {}) as Record<string, unknown>;
    const stageIds = Array.isArray(mode.stageIds)
      ? mode.stageIds.filter((value): value is string => typeof value === "string")
      : [];
    const usageLimit = typeof mode.usageLimit === "number" ? mode.usageLimit : null;
    return (stageIds.length === 0 || stageIds.includes(firstStage.id)) &&
      (usageLimit === null || usageLimit > 0);
  }) : [];
  const expectedEliminationByes = preliminaryPlayerCount > 0
    ? 2 ** Math.ceil(Math.log2(preliminaryPlayerCount)) - preliminaryPlayerCount
    : 0;
  const groupPotPreview = groupConfig?.distribution === "pots"
    ? Array.from({ length: groupPotCount }, (_, potIndex) =>
        players.filter((player) => (assignments[player.id] ?? 0) === potIndex)
      )
    : [];
  const flowPhases: FaseDoFluxo[] = stages.map((stage) => ({
    id: stage.id,
    nome: stage.name,
    ordem: stage.position,
    formato: stage.format_type,
    grupos: stage.format_type === "group_stage"
      ? Number((stage.format_config as { groupCount?: number }).groupCount ?? 0)
      : null,
  }));
  const flowRoutes = routeRows.map(routeRowToRota);
  const flowErrors = validarFluxo(flowPhases, flowRoutes, players.length)
    .filter((problem) => problem.gravidade === "erro");

  // Quantos a fase inicial manda para a fase de vaga direta, contado nas
  // rotas — que são a fonte da verdade. O `advance_count` da primeira fase é
  // null por design (migração 0021), então o antigo `?? 0` fazia esta tela
  // afirmar "0 avançam" para todo torneio com vaga direta.
  const vagasVindasDaFaseInicial = firstStage && directDestination
    ? vagasQueAvancam(flowRoutes.filter(
        (rota) => rota.faseOrigemId === firstStage.id && rota.faseDestinoId === directDestination.id
      ))
    : 0;

  if (locked) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <PageTitle subtitle="Jogadores inscritos">{tournament.name}</PageTitle>
        <ul className="mt-6 flex flex-col gap-2">
          {players.map((p, i) => (
            <li key={p.id}>
              <Card className="py-3">
                <span className="text-sm text-text-primary">
                  <span className="tabular mr-2 text-text-muted">{i + 1}.</span>
                  <span className="font-semibold">{p.name}</span>
                </span>
              </Card>
            </li>
          ))}
        </ul>
        <div className="mt-6">
          <Card className="mt-4">
            <div className="flex items-center gap-2">
              <Badge tone="purple">Em andamento</Badge>
              <p className="text-sm text-text-secondary">O sorteio já foi gerado.</p>
            </div>
            <Link
              href={`/torneios/${id}`}
              className="mt-3 inline-block text-sm font-medium text-brand-cyan hover:underline"
            >
              Ver torneio →
            </Link>
          </Card>
        </div>
      </main>
    );
  }

  if (!organizer) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <PageTitle subtitle="Participantes já inscritos">{tournament.name}</PageTitle>
        <Card className="mt-6">
          {players.length ? players.map((player, index) => (
            <p key={player.id} className="flex items-center gap-2 py-1 text-sm text-text-secondary">
              <span className="tabular w-5 shrink-0 text-right text-text-muted">{index + 1}.</span>
              <Avatar name={player.name} avatarPath={avatarByPlayerId[player.id]} size="sm" />
              <span className="font-semibold text-text-primary">{player.name}</span>
            </p>
          )) : <p className="text-sm text-text-muted">Ainda não há participantes inscritos.</p>}
        </Card>
        <OrganizerRequired><span /></OrganizerRequired>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Marque quem vai disputar este torneio.">{tournament.name}</PageTitle>

      <Link
        href={`/torneios/${id}/jogos`}
        className="mt-2 inline-block text-sm font-medium text-brand-cyan hover:underline"
      >
        ← Editar jogos do torneio
      </Link>

      <Card className="mt-6">
        <form onSubmit={quickCreate} className="flex gap-2">
          <input
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            maxLength={LIMITS.playerName}
            placeholder="Cadastrar um jogador novo"
            aria-label="Cadastrar um jogador novo"
            className={inputClass}
          />
          <Button type="submit" variant="secondary" disabled={bulkEnrollmentBusy}>
            Cadastrar
          </Button>
        </form>
        <p className="mt-2 text-xs text-text-muted">
          Jogadores cadastrados ficam disponíveis para os próximos torneios.
        </p>
      </Card>

      {error && (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {people.length > 3 && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar jogador"
          aria-label="Buscar jogador"
          className={`${inputClass} mt-6`}
        />
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-text-secondary">
            {players.length} {players.length === 1 ? "jogador inscrito" : "jogadores inscritos"}
          </p>
          {reserves.length > 0 && (
            <p className="mt-1 text-xs text-text-muted">Reservas não são incluídas ao selecionar todos.</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            variant="primary"
            loading={bulkEnrollmentBusy}
            disabled={people.every((person) => reservePersonIds.has(person.id) || enrolledPersonIds.has(person.id))}
            onClick={() => setAllPeopleEnrollment(true)}
          >
            Selecionar todos
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={bulkEnrollmentBusy || players.length === 0}
            onClick={() => setAllPeopleEnrollment(false)}
          >
            Desmarcar todos
          </Button>
        </div>
      </div>

      {people.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">
          Nenhum jogador cadastrado. Cadastre acima, ou vá em{" "}
          <Link href="/jogadores" className="font-medium text-brand-cyan hover:underline">
            Jogadores
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {filtered.map((person) => (
            <li key={person.id}>
              <Card className="py-0">
                <div className="flex min-h-11 items-center justify-between gap-3 py-3">
                  <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={enrolledPersonIds.has(person.id)}
                    onChange={(event) => setPersonEnrollment(person, event.target.checked)}
                    disabled={bulkEnrollmentBusy || reservePersonIds.has(person.id)}
                    className="h-4 w-4"
                  />
                  <Avatar name={person.name} avatarPath={person.avatar_path} size="md" />
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-text-primary">{person.name}</span>
                    {person.nickname && (
                      <span className="text-xs text-text-muted">“{person.nickname}”</span>
                    )}
                  </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => toggleReserve(person)}
                    disabled={bulkEnrollmentBusy || enrolledPersonIds.has(person.id)}
                    className="text-xs font-semibold text-brand-cyan hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {reservePersonIds.has(person.id) ? "Retirar da reserva" : "Marcar reserva"}
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {reserves.length > 0 && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">Reservas</p>
          <p className="mt-1 text-xs text-text-muted">
            Reservas não entram na geração enquanto não forem promovidos à lista de inscritos.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {reserves.map((reserve) => <Badge key={reserve.id} tone="neutral">{reserve.name_snapshot}</Badge>)}
          </div>
        </Card>
      )}

      {directDestination && directDestinationConfig && (directDestinationConfig.directEntryCount ?? 0) > 0 && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">Vagas diretas para {directDestination.name}</p>
          <p className="mt-1 text-xs text-text-muted">
            Escolha exatamente {directDestinationConfig.directEntryCount} participante(s). Eles não disputam {firstStage?.name}
            {" "}e entram diretamente na chave seguinte, preservando a ordem de cabeça de chave.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {players.map((player) => {
              const checked = directEntryIds.includes(player.id);
              const atLimit = directEntryIds.length >= (directDestinationConfig.directEntryCount ?? 0);
              return (
                <label key={player.id} className="flex items-center gap-2 text-sm text-text-secondary">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && atLimit}
                    onChange={(event) => setDirectEntryIds((current) =>
                      event.target.checked
                        ? [...current, player.id]
                        : current.filter((participantId) => participantId !== player.id)
                    )}
                  />
                  {player.name}
                </label>
              );
            })}
          </div>
          <p className="mt-3 text-xs font-semibold text-text-secondary">
            {directEntryIds.length} de {directDestinationConfig.directEntryCount} vagas diretas escolhidas
          </p>
          <Button type="button" variant="secondary" onClick={saveDirectEntries} className="mt-3">
            Salvar vagas diretas
          </Button>
        </Card>
      )}

      {firstStage?.format_type === "fixed_doubles" && fixedConfig?.formation === "manual" && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">Formação manual das duplas</p>
          <p className="mt-1 text-xs text-text-muted">Cada inscrito deve aparecer uma única vez.</p>
          <div className="mt-4 flex flex-col gap-4">
            {fixedTeams.map((team, teamIndex) => (
              <div key={team.id} className="rounded-xl border border-border-subtle p-3">
                <Field label={`Nome da dupla ${teamIndex + 1}`}>
                  <input
                    value={team.name}
                    maxLength={60}
                    onChange={(event) => setFixedTeams((current) => current.map((item, index) =>
                      index === teamIndex ? { ...item, name: event.target.value } : item
                    ))}
                    className={inputClass}
                  />
                </Field>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {[0, 1].map((memberIndex) => (
                    <Field key={memberIndex} label={`Titular ${memberIndex + 1}`}>
                      <select
                        value={team.memberIds[memberIndex] ?? ""}
                        onChange={(event) => setFixedTeams((current) => current.map((item, index) => {
                          if (index !== teamIndex) return item;
                          const memberIds = [...item.memberIds];
                          memberIds[memberIndex] = event.target.value;
                          return { ...item, memberIds };
                        }))}
                        className={inputClass}
                      >
                        <option value="">Selecione</option>
                        {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                      </select>
                    </Field>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <Button type="button" variant="secondary" onClick={saveParticipantConfiguration} className="mt-4">
            Salvar duplas
          </Button>
        </Card>
      )}

      {firstStage?.format_type === "fixed_doubles" && fixedConfig?.formation !== "manual" && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">Formação automática das duplas</p>
          <p className="mt-1 text-sm text-text-secondary">
            {fixedConfig?.formation === "random"
              ? "As duplas serão sorteadas quando o torneio for iniciado."
              : "Os melhores cabeças de chave serão combinados com os últimos para equilibrar as duplas."}
          </p>
        </Card>
      )}

      {firstStage?.format_type === "group_stage" && groupConfig && ["pots", "manual"].includes(groupConfig.distribution) && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">
            {groupConfig.distribution === "pots" ? "Definição dos potes" : "Distribuição manual nos grupos"}
          </p>
          <p className="mt-1 text-xs text-text-muted">
            {groupConfig.distribution === "pots"
              ? "Cada pote aceita vários participantes. O sistema embaralha um pote por vez e sorteia seus nomes, um a um, para os grupos."
              : "Cada grupo precisa ter pelo menos dois participantes."}
          </p>
          {groupConfig.distribution === "pots" && (
            <div className="mt-4">
              <Field
                label="Quantidade de potes"
                hint={`Sugestão para ${groupConfig.groupCount} grupo(s): ${Math.max(2, Math.ceil(players.length / Math.max(1, groupConfig.groupCount)))} pote(s).`}
              >
                <input
                  type="number"
                  min={2}
                  max={Math.max(2, players.length)}
                  value={groupPotCount}
                  aria-label="Quantidade de potes"
                  onChange={(event) => {
                    const nextCount = Math.max(
                      2,
                      Math.min(Math.max(2, players.length), Number(event.target.value) || 2)
                    );
                    setGroupPotCount(nextCount);
                    setAssignments((current) => Object.fromEntries(
                      Object.entries(current).map(([playerId, potIndex]) => [playerId, potIndex % nextCount])
                    ));
                  }}
                  className={inputClass}
                />
              </Field>
              <p className="mt-2 rounded-lg border border-brand-cyan/30 bg-brand-cyan/5 px-3 py-2 text-xs text-text-secondary">
                Se um pote tiver mais nomes do que a quantidade de grupos, o sorteio inicia uma nova volta e continua pelos grupos com menos participantes.
              </p>
            </div>
          )}
          <div className="mt-4 flex flex-col gap-3">
            {players.map((player) => {
              const optionCount = groupConfig.distribution === "pots"
                ? groupPotCount
                : groupConfig.groupCount;
              return (
                <div key={player.id} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_11rem] sm:items-center sm:gap-3">
                  <span className="text-sm font-semibold text-text-primary">{player.name}</span>
                  <select
                    value={assignments[player.id] ?? 0}
                    aria-label={groupConfig.distribution === "pots"
                      ? `Pote de ${player.name}`
                      : `Grupo de ${player.name}`}
                    onChange={(event) => setAssignments((current) => ({
                      ...current,
                      [player.id]: Number(event.target.value),
                    }))}
                    className={inputClass}
                  >
                    {Array.from({ length: optionCount }, (_, index) => (
                      <option key={index} value={index}>
                        {groupConfig.distribution === "pots" ? `Pote ${index + 1}` : `Grupo ${String.fromCharCode(65 + index)}`}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
          {groupConfig.distribution === "pots" && (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {groupPotPreview.map((potPlayers, potIndex) => (
                <div key={potIndex} className="rounded-lg border border-border-default bg-background-tertiary/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-text-primary">Pote {potIndex + 1}</p>
                    <Badge tone={potPlayers.length > 0 ? "cyan" : "warning"}>
                      {potPlayers.length} {potPlayers.length === 1 ? "participante" : "participantes"}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-text-muted">
                    {potPlayers.length > 0
                      ? potPlayers.map((player) => player.name).join(", ")
                      : "Pote vazio — mova ao menos um participante para cá."}
                  </p>
                </div>
              ))}
            </div>
          )}
          <Button type="button" variant="secondary" onClick={saveParticipantConfiguration} className="mt-4">
            {groupConfig.distribution === "pots" ? "Salvar potes" : "Salvar distribuição"}
          </Button>
        </Card>
      )}

      {firstStage?.format_type === "swiss" && swissConfig?.firstRound === "manual" && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">Primeira rodada manual</p>
          <p className="mt-1 text-xs text-text-muted">Use cada participante uma única vez. Com quantidade ímpar, deixe apenas uma folga.</p>
          <div className="mt-4 space-y-3">
            {swissPairs.map((pair, pairIndex) => (
              <div key={pairIndex} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <select value={pair[0]}
                  onChange={(event) => setSwissPairs((current) => current.map((item, index) => index === pairIndex ? [event.target.value, item[1]] : item))}
                  className={inputClass}>
                  <option value="">Selecione</option>
                  {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                </select>
                <span className="text-text-muted">×</span>
                {pair[1] === null ? (
                  <span className="rounded-lg border border-border-default px-3 py-3 text-sm font-semibold text-text-muted">Folga</span>
                ) : (
                  <select value={pair[1]}
                    onChange={(event) => setSwissPairs((current) => current.map((item, index) => index === pairIndex ? [item[0], event.target.value] : item))}
                    className={inputClass}>
                    <option value="">Selecione</option>
                    {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
          <Button type="button" variant="secondary" onClick={saveParticipantConfiguration} className="mt-4">
            Salvar primeira rodada
          </Button>
        </Card>
      )}

      {firstStage?.format_type === "round_robin_doubles" && rotatingConfig && (
        <Card className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-text-primary">Parcerias bloqueadas</p>
              <p className="mt-1 text-xs text-text-muted">Estas combinações não serão formadas pelo gerador.</p>
            </div>
            <Button type="button" variant="secondary" disabled={players.length < 2}
              onClick={() => setBlockedPairs((current) => [...current, [players[0]?.id ?? "", players[1]?.id ?? ""]])}>
              + Bloquear parceria
            </Button>
          </div>
          <div className="mt-4 space-y-3">
            {blockedPairs.map((pair, pairIndex) => (
              <div key={pairIndex} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                <select value={pair[0]} onChange={(event) => setBlockedPairs((current) => current.map((item, index) => index === pairIndex ? [event.target.value, item[1]] : item))} className={inputClass}>
                  {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                </select>
                <span className="text-text-muted">+</span>
                <select value={pair[1]} onChange={(event) => setBlockedPairs((current) => current.map((item, index) => index === pairIndex ? [item[0], event.target.value] : item))} className={inputClass}>
                  {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                </select>
                <button type="button" onClick={() => setBlockedPairs((current) => current.filter((_, index) => index !== pairIndex))}
                  className="text-xs font-semibold text-danger hover:underline">Remover</button>
              </div>
            ))}
          </div>
          <Button type="button" variant="secondary" onClick={saveParticipantConfiguration} className="mt-4">
            Salvar bloqueios
          </Button>
        </Card>
      )}

      {eliminationConfig && (
        <Card className="mt-6">
          <p className="text-sm font-bold text-text-primary">Distribuição da chave e folgas</p>
          {eliminationConfig.distribution === "manual" && (
            <div className="mt-4 space-y-3">
              <p className="text-xs text-text-muted">Defina a ordem dos cabeças de chave. Cada inscrito deve aparecer uma vez.</p>
              {eliminationOrder.map((playerId, index) => (
                <div key={index} className="grid grid-cols-[7rem_1fr] items-center gap-3">
                  <span className="text-xs font-semibold text-text-muted">{index + 1}º cabeça</span>
                  <select value={playerId} onChange={(event) => setEliminationOrder((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} className={inputClass}>
                    {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
          {eliminationConfig.distribution === "pots" && (
            <div className="mt-4">
              <Field label="Quantidade de potes">
                <input type="number" min={2} max={Math.max(2, players.length)} value={eliminationPotCount}
                  onChange={(event) => setEliminationPotCount(Math.max(2, Number(event.target.value)))} className={inputClass} />
              </Field>
              <div className="mt-3 space-y-2">
                {players.map((player) => (
                  <div key={player.id} className="grid grid-cols-[1fr_10rem] items-center gap-3">
                    <span className="text-sm font-semibold text-text-primary">{player.name}</span>
                    <select value={assignments[player.id] ?? 0}
                      onChange={(event) => setAssignments((current) => ({ ...current, [player.id]: Number(event.target.value) }))}
                      className={inputClass}>
                      {Array.from({ length: eliminationPotCount }, (_, index) => <option key={index} value={index}>Pote {index + 1}</option>)}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
          {eliminationConfig.byeAssignment === "manual" && (
            <div className="mt-4">
              <p className="text-xs text-text-muted">Escolha {expectedEliminationByes} participante(s) para receber folga.</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {players.map((player) => {
                  const checked = byePlayerIds.includes(player.id);
                  return (
                    <label key={player.id} className="flex items-center gap-2 text-sm text-text-secondary">
                      <input type="checkbox" checked={checked}
                        disabled={!checked && byePlayerIds.length >= expectedEliminationByes}
                        onChange={(event) => setByePlayerIds((current) => event.target.checked ? [...current, player.id] : current.filter((id) => id !== player.id))} />
                      {player.name}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {["manual", "pots"].includes(eliminationConfig.distribution ?? "") || eliminationConfig.byeAssignment === "manual" ? (
            <Button type="button" variant="secondary" onClick={saveParticipantConfiguration} className="mt-4">Salvar distribuição</Button>
          ) : (
            <p className="mt-3 text-sm text-text-secondary">A distribuição será aplicada automaticamente ao iniciar.</p>
          )}
        </Card>
      )}

      {firstStage && (
        <div className="mt-8">
          <FluxoDeFases fases={flowPhases} rotas={flowRoutes} participantesIniciais={players.length} />
          <Card>
            <p className="text-sm text-text-secondary">
              O sorteio da <span className="font-semibold text-text-primary">{firstStage.name}</span>{" "}
              será gerado com {preliminaryPlayerCount} participante(s).
            </p>
            {directEntryIds.length > 0 && (
              <p className="mt-1 text-xs text-text-muted">
                {directEntryIds.length} participante(s) têm vaga direta em {directDestination?.name}; total previsto na fase final:{" "}
                {(directDestinationConfig?.directEntryCount ?? directEntryIds.length) + vagasVindasDaFaseInicial}.
              </p>
            )}
            <p className="mt-1 text-xs text-text-muted">
              Mínimo de {minPlayers} jogadores para este formato.
            </p>
            {preview && (
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-border-subtle p-3 text-sm sm:grid-cols-4">
                <span><b>{preview.participants}</b><br /><small className="text-text-muted">Participantes</small></span>
                <span><b>{preview.rounds}</b><br /><small className="text-text-muted">Rodadas</small></span>
                <span><b>{preview.matches}</b><br /><small className="text-text-muted">Partidas</small></span>
                <span><b>{preview.byes}</b><br /><small className="text-text-muted">Folgas</small></span>
              </div>
            )}
            <div className="mt-4 rounded-xl border border-border-subtle p-3 text-sm text-text-secondary">
              <p><b className="text-text-primary">Formato:</b> {FORMAT_LABELS[firstStage.format_type]}</p>
              <p className="mt-1"><b className="text-text-primary">Jogos permitidos:</b>{" "}
                {eligiblePreviewGames.length ? eligiblePreviewGames.map((game) => game.name).join(", ") : "nenhum jogo liberado para esta fase"}
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs">
                {rulesPreview.map((rule) => <li key={rule}>{rule}</li>)}
              </ul>
              {directDestination && (
                <p className="mt-2 text-xs"><b className="text-text-primary">Destino:</b>{" "}
                  {vagasVindasDaFaseInicial} avançam para {directDestination.name}; os demais seguem as rotas configuradas.
                </p>
              )}
            </div>
            {preview?.alerts.map((message) => <p key={message} className="mt-2 text-xs text-warning">{message}</p>)}
            {eligiblePreviewGames.length === 0 && (
              <p className="mt-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
                {gamePool.length === 0
                  ? "Nenhum jogo foi selecionado para o torneio."
                  : "Nenhum dos jogos selecionados está liberado para esta fase."}{" "}
                <Link href={`/torneios/${id}/jogos`} className="font-semibold underline">
                  Revisar jogos do torneio
                </Link>
                . As partidas serão criadas sem jogo definido enquanto nenhum jogo estiver liberado.
              </p>
            )}
            <Button
              onClick={startTournament}
              loading={generating}
              disabled={preliminaryPlayerCount < minPlayers || flowErrors.length > 0 || directEntryIds.length !== (directDestinationConfig?.directEntryCount ?? 0)}
              className="mt-4 w-full"
            >
              {generating ? "Gerando..." : "Gerar sorteio e iniciar"}
            </Button>
          </Card>
        </div>
      )}
    </main>
  );
}
