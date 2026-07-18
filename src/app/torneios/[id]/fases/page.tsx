"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { organizerDb } from "@/lib/supabase/protected-client";
import { routeRowToRota, type RouteRow } from "@/lib/routing/db";
import type { RouteWriteFields } from "@/lib/routing/form";
import { validarFluxo, preverParticipantes } from "@/lib/routing/validate";
import { ordemDeExecucao } from "@/lib/routing/ordem";
import { derivarPrioridades } from "@/lib/routing/prioridade";
import { SITUACAO_LABEL, type FaseDoFluxo } from "@/lib/routing/types";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, PageLoading, PageTitle } from "@/components/ui";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import {
  PhaseRouteEditor,
  type RouteDestinationOption,
} from "@/components/tournament/phase-route-editor";
import { PhaseEditor } from "@/components/tournament/phase-editor";
import { FluxoDeFases } from "@/components/tournament/fluxo-de-fases";
import {
  estimatePhase,
  FORMAT_LABELS,
  type PhaseWriteFields,
} from "@/lib/phases/config";
import type { MatchRow, PlayerRow, StageRow, TournamentRow } from "@/lib/supabase/types";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { OrganizerRequired } from "@/components/organizer/organizer-required";
import {
  gameSelectionModeLabel,
  normalizeGameSelectionConfig,
  type GameSelectionConfig,
} from "@/lib/games/selection";

type ActiveEditor =
  | { mode: "new"; stageId: string }
  | { mode: "edit"; routeId: string }
  | null;

export default function PhaseRoutesPage() {
  const { id } = useParams<{ id: string }>();
  const { organizer } = useOrganizer();

  const [tournament, setTournament] = useState<TournamentRow | null>(null);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [matchStages, setMatchStages] = useState<Array<Pick<MatchRow, "stage_id">>>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [activeEditor, setActiveEditor] = useState<ActiveEditor>(null);
  const [routeToRemove, setRouteToRemove] = useState<RouteRow | null>(null);
  const [stageEditorId, setStageEditorId] = useState<string | null>(null);
  const [stageToRemove, setStageToRemove] = useState<StageRow | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busyStageId, setBusyStageId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: t }, { data: s }, { data: r }, { data: p }, { data: m }] = await Promise.all([
      supabase.from("tournaments").select("*").eq("id", id).single(),
      supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
      supabase.from("phase_routes").select("*").eq("tournament_id", id).order("priority"),
      supabase.from("players").select("*").eq("tournament_id", id).order("seed"),
      supabase.from("matches").select("stage_id").eq("tournament_id", id),
    ]);
    setTournament(t);
    setStages(s ?? []);
    setRoutes((r ?? []) as RouteRow[]);
    setPlayers((p ?? []) as PlayerRow[]);
    setMatchStages((m ?? []) as Array<Pick<MatchRow, "stage_id">>);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`fases-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "stages", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "phase_routes", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `tournament_id=eq.${id}` }, load)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load]);

  const fases: FaseDoFluxo[] = useMemo(
    () =>
      stages.map((s) => ({
        id: s.id,
        nome: s.name,
        ordem: s.position,
        formato: s.format_type,
        grupos:
          s.format_type === "group_stage"
            ? Number((s.format_config as { groupCount?: number }).groupCount ?? 0)
            : null,
      })),
    [stages]
  );

  const rotas = useMemo(() => routes.map(routeRowToRota), [routes]);
  const executionPosition = useMemo(
    () => Object.fromEntries(ordemDeExecucao(fases, rotas).ordem.map((fase, index) => [fase.id, index + 1])),
    [fases, rotas]
  );

  const problemas = useMemo(
    () => (fases.length > 0 ? validarFluxo(fases, rotas, players.length) : []),
    [fases, rotas, players.length]
  );
  const previstos = useMemo(
    () => preverParticipantes(fases, rotas, players.length),
    [fases, rotas, players.length]
  );

  async function saveRoute(
    stage: StageRow,
    route: RouteRow | undefined,
    fields: RouteWriteFields
  ): Promise<string | null> {
    setError("");
    setSuccess("");

    const result = route
      ? await supabase
          .from("phase_routes")
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq("id", route.id)
          .eq("tournament_id", id)
          .select("id")
          .single()
      : await supabase.from("phase_routes").insert({
          tournament_id: id,
          source_phase_id: stage.id,
          ...fields,
        }).select("id").single();

    if (result.error) {
      return route
        ? "Não foi possível salvar as alterações desta rota."
        : "Não foi possível criar a rota.";
    }

    // A prioridade não é mais perguntada: depois de qualquer mudança, todas as
    // rotas da fase são renumeradas pela ordem natural (vaga direta primeiro,
    // posições em ordem, eliminação por último).
    const conjuntoFuturo = [
      ...routes.filter((item) => item.source_phase_id === stage.id && item.id !== route?.id),
      { ...(route ?? ({} as RouteRow)), ...fields, id: result.data.id, tournament_id: id, source_phase_id: stage.id } as RouteRow,
    ];
    const prioridades = derivarPrioridades(conjuntoFuturo.map(routeRowToRota));
    await Promise.all(
      conjuntoFuturo
        .filter((item) => prioridades.get(item.id) !== undefined && prioridades.get(item.id) !== item.priority)
        .map((item) =>
          supabase
            .from("phase_routes")
            .update({ priority: prioridades.get(item.id), updated_at: new Date().toISOString() })
            .eq("id", item.id)
            .eq("tournament_id", id)
        )
    );

    setActiveEditor(null);
    setSuccess(route ? "Rota atualizada com sucesso." : "Rota criada com sucesso.");
    await load();
    return null;
  }

  async function duplicateRoute(stage: StageRow, route: RouteRow) {
    const nextPriority = Math.max(
      0,
      ...routes.filter((item) => item.source_phase_id === stage.id).map((item) => item.priority)
    ) + 1;
    const duplicateError = await saveRoute(stage, undefined, {
      destination_phase_id: route.destination_phase_id,
      route_name: `Cópia de ${route.route_name}`.slice(0, 60),
      selection_type: route.selection_type,
      position_start: route.position_start,
      position_end: route.position_end,
      per_group: route.per_group,
      status_result: route.status_result,
      max_participants: route.max_participants,
      priority: nextPriority,
      automatic: route.automatic,
      preserve_seed: route.preserve_seed,
      config: {
        participantIds: Array.isArray(route.config?.participantIds)
          ? route.config.participantIds.filter((item): item is string => typeof item === "string")
          : [],
      },
    });
    if (duplicateError) setError(duplicateError);
  }

  async function saveStage(stage: StageRow, fields: PhaseWriteFields): Promise<string | null> {
    setError("");
    setSuccess("");
    const stageResult = await organizerDb
      .from<StageRow>("stages")
      .update(fields)
      .eq("id", stage.id)
      .eq("tournament_id", id)
      .eq("status", "pending")
      .select("*")
      .single();

    if (stageResult.error || !stageResult.data) {
      return stageResult.error?.message || "Não foi possível salvar as alterações desta fase.";
    }
    if (stage.position === 1) {
      const tournamentResult = await organizerDb
        .from<TournamentRow>("tournaments")
        .update({ format_type: fields.format_type, format_config: fields.format_config })
        .eq("id", id)
        .select("*")
        .single();
      if (tournamentResult.error || !tournamentResult.data) {
        return tournamentResult.error?.message || "A fase foi salva, mas não foi possível atualizar o torneio.";
      }
    }
    setStageEditorId(null);
    setSuccess("Fase atualizada com sucesso.");
    await load();
    return null;
  }

  async function duplicateStage(stage: StageRow) {
    const position = Math.max(0, ...stages.map((item) => item.position)) + 1;
    if (position > 20) {
      setError("O torneio já atingiu o limite de 20 fases.");
      return;
    }
    setBusyStageId(stage.id);
    setError("");
    setSuccess("");
    const { error: insertError } = await supabase.from("stages").insert({
      tournament_id: id,
      position,
      name: `Cópia de ${stage.name}`.slice(0, 60),
      format_type: stage.format_type,
      format_config: stage.format_config,
      status: "pending",
      advance_count: stage.advance_count ?? 4,
      generated_data: null,
    });
    if (insertError) setError("Não foi possível duplicar a fase.");
    else {
      setSuccess("Fase duplicada no fim do fluxo. Configure as rotas de entrada e saída.");
      await load();
    }
    setBusyStageId(null);
  }

  async function moveStage(stage: StageRow, direction: -1 | 1) {
    const ordered = [...stages].sort((a, b) => a.position - b.position);
    const index = ordered.findIndex((item) => item.id === stage.id);
    const target = ordered[index + direction];
    if (!target) return;
    const used = new Set(stages.map((item) => item.position));
    const temporary = Array.from({ length: 20 }, (_, item) => item + 1).find(
      (position) => !used.has(position)
    );
    if (!temporary) {
      setError("Não há uma posição temporária livre para reordenar as 20 fases.");
      return;
    }

    setBusyStageId(stage.id);
    setError("");
    setSuccess("");
    const first = await supabase.from("stages").update({ position: temporary }).eq("id", stage.id);
    const second = first.error
      ? first
      : await supabase.from("stages").update({ position: stage.position }).eq("id", target.id);
    const third = second.error
      ? second
      : await supabase.from("stages").update({ position: target.position }).eq("id", stage.id);

    if (first.error || second.error || third.error) {
      setError("Não foi possível reordenar as fases. O fluxo foi recarregado para conferência.");
    } else {
      const newOrder = [...ordered];
      newOrder[index] = target;
      newOrder[index + direction] = stage;
      const firstStage = newOrder[0];
      await supabase.from("stages").update({ advance_count: null }).eq("id", firstStage.id);
      await supabase
        .from("stages")
        .update({ advance_count: stage.advance_count ?? target.advance_count ?? 4 })
        .eq("tournament_id", id)
        .neq("id", firstStage.id)
        .is("advance_count", null);
      await supabase
        .from("tournaments")
        .update({ format_type: firstStage.format_type, format_config: firstStage.format_config })
        .eq("id", id);
      setSuccess("Ordem das fases atualizada. Confira as rotas após a alteração.");
    }
    await load();
    setBusyStageId(null);
  }

  async function removeRoute() {
    if (!routeToRemove) return;
    setRemoving(true);
    setError("");
    setSuccess("");
    const { error: removeError } = await supabase
      .from("phase_routes")
      .delete()
      .eq("id", routeToRemove.id)
      .eq("tournament_id", id);

    if (removeError) {
      setError("Não foi possível remover a rota. Tente novamente.");
    } else {
      setSuccess("Rota removida com sucesso.");
      setActiveEditor(null);
      setRouteToRemove(null);
      await load();
    }
    setRemoving(false);
  }

  async function removeStage() {
    if (!stageToRemove) return;
    setRemoving(true);
    setError("");
    setSuccess("");
    const { error: removeError } = await supabase
      .from("stages")
      .delete()
      .eq("id", stageToRemove.id)
      .eq("tournament_id", id)
      .eq("status", "pending");
    if (removeError) setError("Não foi possível excluir a fase.");
    else {
      const remaining = stages
        .filter((stage) => stage.id !== stageToRemove.id)
        .sort((a, b) => a.position - b.position);
      for (const [index, stage] of remaining.entries()) {
        if (stage.position !== index + 1) {
          await supabase.from("stages").update({ position: index + 1 }).eq("id", stage.id);
        }
      }
      const firstStage = remaining[0];
      if (firstStage) {
        await supabase.from("stages").update({ advance_count: null }).eq("id", firstStage.id);
        await supabase
          .from("tournaments")
          .update({ format_type: firstStage.format_type, format_config: firstStage.format_config })
          .eq("id", id);
      }
      setSuccess("Fase excluída. Confira as rotas que permaneceram no fluxo.");
      setStageToRemove(null);
      await load();
    }
    setRemoving(false);
  }

  if (!tournament) return <PageLoading />;

  if (!organizer) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <PageTitle subtitle="Fluxo configurado para consulta">Fases e rotas — {tournament.name}</PageTitle>
        <div className="mt-6 space-y-4">
          {stages.map((stage) => (
            <Card key={stage.id}>
              <Badge tone="neutral">{stage.position}ª fase</Badge>
              <p className="mt-2 font-display text-lg font-bold text-text-primary">{stage.name}</p>
              <p className="text-sm text-text-muted">{FORMAT_LABELS[stage.format_type]}</p>
              <ul className="mt-3 space-y-1 text-sm text-text-secondary">
                {routes.filter((route) => route.source_phase_id === stage.id).map((route) => (
                  <li key={route.id}>→ {route.route_name}</li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
        <OrganizerRequired><span /></OrganizerRequired>
      </main>
    );
  }

  const nameById = Object.fromEntries(stages.map((s) => [s.id, s.name]));
  const legacyWithoutRoutes = routes.length === 0 && stages.length > 1 && matchStages.length > 0;
  const erros = legacyWithoutRoutes ? [] : problemas.filter((p) => p.gravidade === "erro");
  const alertas = legacyWithoutRoutes ? [] : problemas.filter((p) => p.gravidade === "alerta");

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Defina para onde vai cada posição ao fim de cada fase.">
        Fases e rotas — {tournament.name}
      </PageTitle>
      <Link
        href={`/torneios/${id}`}
        className="mt-2 inline-block text-sm font-medium text-brand-cyan hover:underline"
      >
        ← Voltar ao torneio
      </Link>

      <div className="mt-6">
        {!legacyWithoutRoutes ? (
          <FluxoDeFases
            fases={fases}
            rotas={rotas}
            participantesIniciais={players.length}
          />
        ) : (
          <Card>
            <h2 className="font-display text-sm font-bold text-text-primary">Fluxo antigo sem rotas registradas</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Este torneio foi criado antes do editor de rotas. As partidas existentes continuam
              preservadas; novos torneios recebem as ligações e a ordem calculada automaticamente.
            </p>
          </Card>
        )}
      </div>

      {/* Prévia do fluxo */}
      <div className="mt-6">
        <Card>
          <h2 className="font-display text-sm font-bold text-text-primary">Prévia do fluxo</h2>
          <p className="mt-1 text-xs text-text-muted">
            Com {players.length || "—"} participantes inscritos:
          </p>
          <ul className="mt-3 space-y-3 text-sm text-text-secondary">
            {stages.map((stage) => {
              const participants = previstos.get(stage.id) ?? 0;
              const estimate = estimatePhase(participants, stage.format_type, stage.format_config);
              return (
                <li key={stage.id} className="rounded-lg border border-border-default bg-surface-secondary p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-text-primary">
                        {stage.position}ª fase — {stage.name}
                      </p>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {FORMAT_LABELS[stage.format_type]}
                      </p>
                      <div className="mt-2">
                        <Badge tone="cyan">
                          {gameSelectionModeLabel(normalizeGameSelectionConfig(
                            (stage.format_config as { gameSelection?: Partial<GameSelectionConfig> }).gameSelection
                          ).mode)}
                        </Badge>
                      </div>
                    </div>
                    <span className="tabular font-bold text-text-primary">
                      {participants} participantes
                    </span>
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div><dt className="text-xs text-text-muted">Rodadas</dt><dd className="font-bold text-text-primary">{estimate.rounds}</dd></div>
                    <div><dt className="text-xs text-text-muted">Partidas</dt><dd className="font-bold text-text-primary">{estimate.matches}</dd></div>
                    <div><dt className="text-xs text-text-muted">Folgas</dt><dd className="font-bold text-text-primary">{estimate.byes}</dd></div>
                  </dl>
                  {estimate.alerts.map((message) => (
                    <p key={message} className="mt-2 text-xs text-warning">{message}</p>
                  ))}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      {erros.length > 0 && (
        <div className="mt-4 space-y-2">
          {erros.map((p, i) => (
            <Alert key={i}>{p.mensagem}</Alert>
          ))}
        </div>
      )}
      {alertas.length > 0 && (
        <div className="mt-4 space-y-2">
          {alertas.map((p, i) => (
            <p
              key={i}
              className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning"
            >
              {p.mensagem}
            </p>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {success && (
        <p
          role="status"
          className="mt-4 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success"
        >
          {success}
        </p>
      )}

      <div className="mt-8 flex flex-col gap-6">
        {stages.map((stage) => {
          const daFase = routes.filter((r) => r.source_phase_id === stage.id);
          const hasMatches = matchStages.some((match) => match.stage_id === stage.id);
          const locked = stage.status !== "pending" || hasMatches;
          const orderedIndex = stages.findIndex((item) => item.id === stage.id);
          const ehPrimeira = orderedIndex === 0;
          const ehUltima = stage.position === Math.max(...stages.map((s) => s.position));
          const destinations: RouteDestinationOption[] = [
            ...stages
              .filter((candidate) => candidate.id !== stage.id)
              .map((candidate) => ({ value: candidate.id, label: candidate.name })),
            { value: "", label: "Sem fase de destino" },
          ];

          return (
            <section key={stage.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Badge tone={stage.status === "completed" ? "success" : stage.status === "in_progress" ? "purple" : "neutral"}>
                    {executionPosition[stage.id] ? `${executionPosition[stage.id]}ª na execução` : "Ordem inválida"}
                  </Badge>
                  <div>
                    <h2 className="font-display text-lg font-bold text-text-primary">{stage.name}</h2>
                    <p className="text-xs text-text-muted">{FORMAT_LABELS[stage.format_type]}</p>
                  </div>
                </div>
                {!locked && (
                  <div className="flex flex-wrap items-center justify-end gap-3">
                    <button type="button" onClick={() => moveStage(stage, -1)} disabled={ehPrimeira || busyStageId !== null} className="text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-30">↑ Subir</button>
                    <button type="button" onClick={() => moveStage(stage, 1)} disabled={ehUltima || busyStageId !== null} className="text-xs font-semibold text-text-secondary hover:text-text-primary disabled:opacity-30">↓ Descer</button>
                    <button type="button" onClick={() => setStageEditorId(stage.id)} className="text-xs font-semibold text-brand-cyan hover:underline">Editar fase</button>
                    <button type="button" onClick={() => duplicateStage(stage)} disabled={busyStageId !== null} className="text-xs font-semibold text-brand-cyan hover:underline disabled:opacity-40">Duplicar</button>
                    {stages.length > 1 && (
                      <button type="button" onClick={() => setStageToRemove(stage)} className="text-xs font-medium text-danger hover:underline">Excluir</button>
                    )}
                  </div>
                )}
              </div>

              {locked && (
                <p className="mt-2 text-xs text-text-muted">
                  A fase possui partidas ou já foi iniciada; sua configuração estrutural está bloqueada.
                </p>
              )}

              {stageEditorId === stage.id && !locked && (
                <PhaseEditor
                  stage={stage}
                  isFirstStage={ehPrimeira}
                  rotasDaFase={rotas.filter((rota) => rota.faseOrigemId === stage.id)}
                  onSave={(fields) => saveStage(stage, fields)}
                  onCancel={() => setStageEditorId(null)}
                />
              )}

              {ehUltima && (
                <p className="mt-2 text-sm text-text-muted">
                  Última fase: configure rotas sem destino para campeão, vice e terceiro lugar.
                </p>
              )}
                <>
                  <ul className="mt-3 flex flex-col gap-2">
                    {daFase.map((r, ordemDeAplicacao) => (
                      <li key={r.id}>
                        <Card className="py-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="text-sm text-text-primary">
                                <span className="font-semibold">{r.route_name}</span>
                                <span className="mx-2 text-text-muted">→</span>
                                {r.destination_phase_id
                                  ? nameById[r.destination_phase_id] ?? "Destino não encontrado"
                                  : "Ninguém avança"}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <Badge
                                  tone={
                                    r.status_result === "eliminado"
                                      ? "danger"
                                      : r.status_result === "repescagem"
                                        ? "purple"
                                        : "cyan"
                                  }
                                >
                                  {SITUACAO_LABEL[r.status_result]}
                                </Badge>
                                <span className="text-xs text-text-muted">
                                  {ordemDeAplicacao + 1}ª a ser aplicada
                                </span>
                                {!r.automatic && (
                                  <Badge tone="warning">Aplicação manual</Badge>
                                )}
                              </div>
                            </div>
                            {!locked && (
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError("");
                                    setSuccess("");
                                    setActiveEditor({ mode: "edit", routeId: r.id });
                                  }}
                                  className="text-xs font-semibold text-brand-cyan hover:underline"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => duplicateRoute(stage, r)}
                                  className="text-xs font-semibold text-brand-cyan hover:underline"
                                >
                                  Duplicar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRouteToRemove(r)}
                                  className="text-xs font-medium text-danger hover:underline"
                                >
                                  Remover
                                </button>
                              </div>
                            )}
                          </div>
                        </Card>
                        {activeEditor?.mode === "edit" && activeEditor.routeId === r.id && (
                          <PhaseRouteEditor
                            key={r.id}
                            route={r}
                            destinations={destinations}
                            nextPriority={r.priority}
                            participants={players.map((player) => ({ value: player.id, label: player.name }))}
                            onSave={(fields) => saveRoute(stage, r, fields)}
                            onCancel={() => setActiveEditor(null)}
                          />
                        )}
                      </li>
                    ))}
                    {daFase.length === 0 && (
                      <p className="text-sm text-text-muted">
                        Nenhuma rota configurada — adicione ao menos uma.
                      </p>
                    )}
                  </ul>

                  {!locked && activeEditor?.mode === "new" && activeEditor.stageId === stage.id ? (
                    <PhaseRouteEditor
                      key={`new-${stage.id}`}
                      destinations={destinations}
                      nextPriority={Math.max(0, ...daFase.map((route) => route.priority)) + 1}
                      participants={players.map((player) => ({ value: player.id, label: player.name }))}
                      onSave={(fields) => saveRoute(stage, undefined, fields)}
                      onCancel={() => setActiveEditor(null)}
                    />
                  ) : (
                    !locked && (
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setError("");
                          setSuccess("");
                          setActiveEditor({ mode: "new", stageId: stage.id });
                        }}
                        className="mt-3"
                      >
                        + Adicionar rota
                      </Button>
                    )
                  )}
                </>
            </section>
          );
        })}
      </div>

      <ConfirmationDialog
        open={Boolean(routeToRemove)}
        title="Remover rota?"
        description={`A rota “${routeToRemove?.route_name ?? ""}” deixará de direcionar participantes para a fase configurada.`}
        impact={["O direcionamento configurado nesta rota"]}
        confirmLabel="Remover rota"
        loading={removing}
        onConfirm={removeRoute}
        onCancel={() => !removing && setRouteToRemove(null)}
      />
      <ConfirmationDialog
        open={Boolean(stageToRemove)}
        title="Excluir fase?"
        description={`A fase “${stageToRemove?.name ?? ""}” será removida do fluxo. Esta ação não pode ser desfeita.`}
        impact={[
          "A configuração própria da fase",
          "As rotas que entram ou saem desta fase",
          "A ordem e a prévia do fluxo",
        ]}
        confirmLabel="Excluir fase"
        loading={removing}
        onConfirm={removeStage}
        onCancel={() => !removing && setStageToRemove(null)}
      />
    </main>
  );
}
