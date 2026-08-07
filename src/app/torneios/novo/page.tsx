"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { GameSelector } from "@/components/tournament-builder/game-selector";
import {
  MobileWizardHeader,
  TOURNAMENT_WIZARD_STEPS,
  WizardActions,
} from "@/components/tournament-builder/mobile-wizard";
import { PhaseStructureCard } from "@/components/tournament-builder/phase-structure-card";
import { PlayerSelector } from "@/components/tournament-builder/player-selector";
import { Alert, Badge, Card, Field, PageTitle, inputClass } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { Collapsible } from "@/components/ui/collapsible";
import { LIMITS } from "@/lib/limits";
import { pendenciasDoRascunho } from "@/lib/phases/pendencias";
import { TOURNAMENT_PRESETS, type TournamentPreset } from "@/lib/phases/presets";
import {
  defaultCreationRoutes,
  draftPhaseId,
  routeToCreationPayload,
} from "@/lib/routing/creation";
import type { FaseDoFluxo, ProblemaValidacao, Rota } from "@/lib/routing/types";
import { validarFluxo } from "@/lib/routing/validate";
import { supabase } from "@/lib/supabase/client";
import type { GameRow, PersonRow } from "@/lib/supabase/types";
import {
  MIN_PLAYERS_BY_FORMAT,
  cloneTournamentPhase,
  formatLabel,
  newTournamentPhase,
  normalizeTournamentPhaseDraft,
  phaseConfigFor,
  phaseDraftMatchLimitProblems,
  phaseDraftRuleProblems,
  type PhaseDraft,
} from "@/lib/tournament-builder/draft";

const DRAFT_KEY = "evento_tournament_builder_v2";
const DRAFT_VERSION = 2;

const PhaseRulesEditor = dynamic(() =>
  import("@/components/tournament-builder/phase-rules-editor").then(
    (module) => module.PhaseRulesEditor
  )
);
const TournamentReview = dynamic(() =>
  import("@/components/tournament-builder/tournament-review").then(
    (module) => module.TournamentReview
  )
);
const FluxoDeFases = dynamic(() =>
  import("@/components/tournament/fluxo-de-fases").then((module) => module.FluxoDeFases)
);

interface PersistedDraft {
  version: number;
  name: string;
  phases: PhaseDraft[];
  routes: Rota[];
  selectedPersonIds: string[];
  selectedGameIds: string[];
  presetId: string | null;
  step: number;
  requestKey: string | null;
}

function routesFor(phases: PhaseDraft[]): Rota[] {
  return defaultCreationRoutes(phases.map((phase) => phase.advanceCount));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function loadPersistedDraft(): PersistedDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedDraft>;
    if (
      parsed.version !== DRAFT_VERSION ||
      typeof parsed.name !== "string" ||
      !Array.isArray(parsed.phases) ||
      parsed.phases.length === 0 ||
      !Array.isArray(parsed.routes) ||
      !isStringArray(parsed.selectedPersonIds) ||
      !isStringArray(parsed.selectedGameIds)
    ) {
      return null;
    }
    return {
      version: DRAFT_VERSION,
      name: parsed.name,
      phases: parsed.phases.map((phase, index) =>
        normalizeTournamentPhaseDraft(phase as Partial<PhaseDraft>, index)
      ),
      routes: parsed.routes as Rota[],
      selectedPersonIds: parsed.selectedPersonIds,
      selectedGameIds: parsed.selectedGameIds,
      presetId: typeof parsed.presetId === "string" ? parsed.presetId : null,
      requestKey: typeof parsed.requestKey === "string" ? parsed.requestKey : null,
      step:
        typeof parsed.step === "number"
          ? Math.min(TOURNAMENT_WIZARD_STEPS.length - 1, Math.max(0, Math.trunc(parsed.step)))
          : 0,
    };
  } catch {
    return null;
  }
}

export default function NewTournamentPage() {
  const router = useRouter();

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [organizerPin, setOrganizerPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [phases, setPhases] = useState<PhaseDraft[]>(() => [newTournamentPhase(0)]);
  const [draftRoutes, setDraftRoutes] = useState<Rota[]>([]);
  const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>([]);
  const [selectedGameIds, setSelectedGameIds] = useState<string[]>([]);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [creationRequestKey, setCreationRequestKey] = useState<string | null>(null);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [games, setGames] = useState<GameRow[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [draftStatus, setDraftStatus] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = loadPersistedDraft();
    if (saved) {
      setName(saved.name);
      setPhases(saved.phases);
      setDraftRoutes(saved.routes);
      setSelectedPersonIds(saved.selectedPersonIds);
      setSelectedGameIds(saved.selectedGameIds);
      setPresetId(saved.presetId);
      setCreationRequestKey(saved.requestKey);
      setStep(saved.step);
      setDraftStatus("Rascunho recuperado");
    }
    setHydrated(true);
  }, []);

  const loadCatalogs = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError("");
    const [{ data: peopleData, error: peopleError }, { data: gamesData, error: gamesError }] =
      await Promise.all([
        supabase.from("people").select("*").eq("is_active", true).order("name"),
        supabase.from("games").select("*").eq("is_active", true).order("name"),
      ]);

    if (peopleError || gamesError) {
      setCatalogError("Não foi possível carregar jogadores e jogos. Verifique a conexão e tente novamente.");
    }
    setPeople((peopleData ?? []) as PersonRow[]);
    setGames((gamesData ?? []) as GameRow[]);
    setCatalogLoading(false);
  }, []);

  useEffect(() => {
    void loadCatalogs();
  }, [loadCatalogs]);

  useEffect(() => {
    if (!hydrated) return;
    setDraftStatus("Salvando…");
    const timeout = window.setTimeout(() => {
      const draft: PersistedDraft = {
        version: DRAFT_VERSION,
        name,
        phases,
        routes: draftRoutes,
        selectedPersonIds,
        selectedGameIds,
        presetId,
        step,
        requestKey: creationRequestKey,
      };
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      setDraftStatus("Rascunho salvo");
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [creationRequestKey, draftRoutes, hydrated, name, phases, presetId, selectedGameIds, selectedPersonIds, step]);

  const flowPhases = useMemo<FaseDoFluxo[]>(
    () =>
      phases.map((phase, index) => ({
        id: draftPhaseId(index),
        nome: phase.name || `Fase ${index + 1}`,
        ordem: index + 1,
        formato: phase.formatType,
        grupos: phase.formatType === "group_stage" ? phase.groupCount : null,
      })),
    [phases]
  );

  const flowProblems = useMemo(
    () => validarFluxo(flowPhases, draftRoutes, selectedPersonIds.length),
    [draftRoutes, flowPhases, selectedPersonIds.length]
  );

  const matchLimitProblems = useMemo(
    () => phaseDraftMatchLimitProblems(phases, draftRoutes, selectedPersonIds.length),
    [draftRoutes, phases, selectedPersonIds.length]
  );

  const draftRequirements = useMemo(
    () =>
      pendenciasDoRascunho({
        nome: name,
        pin: organizerPin,
        confirmacaoDoPin: confirmPin,
        nomesDasFases: phases.map((phase) => phase.name),
      }),
    [confirmPin, name, organizerPin, phases]
  );

  function updatePhase(index: number, patch: Partial<PhaseDraft>) {
    setPhases((current) =>
      current.map((phase, phaseIndex) =>
        phaseIndex === index ? { ...phase, ...patch } : phase
      )
    );
    setPresetId(null);
  }

  function applyPreset(preset: TournamentPreset) {
    const next = preset.fases.map((presetPhase, index) => ({
      ...newTournamentPhase(index),
      name: presetPhase.name,
      formatType: presetPhase.formatType,
      ...(presetPhase.advanceCount !== undefined
        ? { advanceCount: presetPhase.advanceCount }
        : {}),
      ...(presetPhase.groupCount !== undefined ? { groupCount: presetPhase.groupCount } : {}),
      ...(presetPhase.swissRounds !== undefined ? { swissRounds: presetPhase.swissRounds } : {}),
    }));
    setPhases(next);
    setDraftRoutes(routesFor(next));
    setPresetId(preset.id);
  }

  function addPhase() {
    const next = [...phases, newTournamentPhase(phases.length)];
    setPhases(next);
    setDraftRoutes(routesFor(next));
    setPresetId(null);
  }

  function removePhase(index: number) {
    if (phases.length === 1) return;
    const next = phases.filter((_, phaseIndex) => phaseIndex !== index);
    setPhases(next);
    setDraftRoutes(routesFor(next));
    setPresetId(null);
  }

  function movePhase(index: number, direction: -1 | 1) {
    const destination = index + direction;
    if (destination < 0 || destination >= phases.length) return;
    const next = [...phases];
    [next[index], next[destination]] = [next[destination], next[index]];
    setPhases(next);
    setDraftRoutes(routesFor(next));
    setPresetId(null);
  }

  function duplicatePhase(index: number) {
    const next = [
      ...phases.slice(0, index + 1),
      cloneTournamentPhase(phases[index]),
      ...phases.slice(index + 1),
    ];
    setPhases(next);
    setDraftRoutes(routesFor(next));
    setPresetId(null);
  }

  function clearDraft() {
    const next = newTournamentPhase(0);
    window.localStorage.removeItem(DRAFT_KEY);
    setCreationRequestKey(null);
    setName("");
    setOrganizerPin("");
    setConfirmPin("");
    setPhases([next]);
    setDraftRoutes([]);
    setSelectedPersonIds([]);
    setSelectedGameIds([]);
    setPresetId(null);
    setStep(0);
    setDraftStatus("Novo rascunho");
    setError("");
  }

  function validationFor(targetStep: number): string[] {
    if (targetStep === 0) return draftRequirements.filter((item) => !item.includes("fase"));
    if (targetStep === 1) {
      return selectedPersonIds.length >= 2 ? [] : ["Selecione pelo menos 2 participantes."];
    }
    if (targetStep === 2) {
      return selectedGameIds.length > 0 ? [] : ["Selecione pelo menos 1 jogo."];
    }
    if (targetStep === 3) {
      return [
        ...draftRequirements.filter((item) => item.includes("fase")),
        ...flowProblems
          .filter((problem) => problem.gravidade === "erro")
          .map((problem) => problem.mensagem),
      ];
    }
    if (targetStep === 4) {
      return [
        ...phases.flatMap((phase, index) => phaseDraftRuleProblems(phase, index)),
        ...matchLimitProblems,
      ];
    }

    const minimumPlayers = MIN_PLAYERS_BY_FORMAT[phases[0]?.formatType ?? "round_robin"];
    const finalProblems = [
      ...draftRequirements,
      ...(selectedPersonIds.length < minimumPlayers
        ? [
            `${formatLabel(phases[0]?.formatType ?? "round_robin")} exige pelo menos ${minimumPlayers} participantes.`,
          ]
        : []),
      ...(selectedGameIds.length === 0 ? ["Selecione pelo menos 1 jogo."] : []),
      ...phases.flatMap((phase, index) => phaseDraftRuleProblems(phase, index)),
      ...matchLimitProblems,
      ...flowProblems
        .filter((problem) => problem.gravidade === "erro")
        .map((problem) => problem.mensagem),
    ];
    return [...new Set(finalProblems)];
  }

  const stepProblems = validationFor(step);
  const canContinue = stepProblems.length === 0 && !catalogLoading;

  function goToStep(nextStep: number) {
    setError("");
    setStep(Math.min(TOURNAMENT_WIZARD_STEPS.length - 1, Math.max(0, nextStep)));
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== TOURNAMENT_WIZARD_STEPS.length - 1) return;
    const problems = validationFor(step);
    if (problems.length > 0) {
      setError(problems[0]);
      return;
    }

    setSubmitting(true);
    setError("");
    const nextRequestKey = creationRequestKey ?? crypto.randomUUID();
    setCreationRequestKey(nextRequestKey);

    try {
      const response = await fetch("/api/organizador/torneios/criar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKey: nextRequestKey,
          name: name.trim(),
          organizerPin,
          participantIds: selectedPersonIds,
          gameIds: selectedGameIds,
          phases: phases.map((phase, index) => ({
            name: phase.name.trim(),
            formatType: phase.formatType,
            formatConfig: phaseConfigFor(phase, index, draftRoutes),
            advanceCount: phase.advanceCount,
          })),
          routes: draftRoutes.map(routeToCreationPayload),
        }),
      });
      const payload = (await response.json()) as {
        data?: { id?: string };
        error?: { message?: string } | string;
      };
      if (!response.ok || !payload.data?.id) {
        throw new Error(
          typeof payload.error === "string"
            ? payload.error
            : payload.error?.message ?? "Não foi possível criar o torneio."
        );
      }
      window.localStorage.removeItem(DRAFT_KEY);
      router.push(`/torneios/${payload.data.id}/jogadores`);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível criar o torneio. Tente novamente."
      );
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-5 pb-44 sm:px-6 sm:py-8 md:pb-8">
      <div className="flex items-start justify-between gap-3">
        <PageTitle subtitle="Criação guiada para organizar tudo pelo celular.">
          Novo torneio
        </PageTitle>
        <button
          type="button"
          onClick={clearDraft}
          className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-text-muted hover:text-text-primary"
        >
          Começar de novo
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5">
        <MobileWizardHeader step={step} draftStatus={draftStatus} />

        {catalogError && (
          <div className="mt-4">
            <Alert>{catalogError}</Alert>
            <Button type="button" variant="secondary" onClick={loadCatalogs} className="mt-2 w-full">
              Tentar novamente
            </Button>
          </div>
        )}

        <div className="mt-5">
          {step === 0 && (
            <Card>
              <div className="flex flex-col gap-4">
                <Field label="Nome do torneio">
                  <input
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className={inputClass}
                    maxLength={LIMITS.tournamentName}
                    placeholder="Campeonato Multigames 2026"
                    autoFocus
                  />
                </Field>
                <Field
                  label="PIN do organizador"
                  hint="De 4 a 12 números. Ele não é salvo no rascunho deste aparelho."
                >
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{4,12}"
                    minLength={4}
                    maxLength={12}
                    value={organizerPin}
                    onChange={(event) =>
                      setOrganizerPin(event.target.value.replace(/\D/g, "").slice(0, 12))
                    }
                    className={inputClass}
                    placeholder="••••••"
                  />
                </Field>
                <Field label="Confirmar PIN">
                  <input
                    required
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{4,12}"
                    minLength={4}
                    maxLength={12}
                    value={confirmPin}
                    onChange={(event) =>
                      setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 12))
                    }
                    className={inputClass}
                    placeholder="Repita o PIN"
                  />
                </Field>
              </div>
              <p className="mt-4 rounded-lg border border-border-default bg-background-tertiary/50 px-3 py-2 text-xs text-text-muted">
                Espectadores acompanham partidas e classificação sem o PIN. Só o organizador pode alterar o torneio.
              </p>
            </Card>
          )}

          {step === 1 && (
            <PlayerSelector
              people={people}
              selectedIds={selectedPersonIds}
              onChange={setSelectedPersonIds}
              loading={catalogLoading}
            />
          )}

          {step === 2 && (
            <GameSelector
              games={games}
              selectedIds={selectedGameIds}
              onChange={setSelectedGameIds}
              loading={catalogLoading}
            />
          )}

          {step === 3 && (
            <div>
              <Collapsible
                title="Usar um modelo pronto"
                hint={presetId ? TOURNAMENT_PRESETS.find((item) => item.id === presetId)?.nome : "Opcional"}
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  {TOURNAMENT_PRESETS.map((preset) => {
                    const active = presetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        aria-pressed={active}
                        className={`min-h-20 rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-brand-cyan bg-brand-cyan/10"
                            : "border-border-default bg-surface-primary"
                        }`}
                      >
                        <span className="block text-sm font-semibold text-text-primary">{preset.nome}</span>
                        <span className="mt-1 block text-xs text-text-muted">{preset.descricao}</span>
                      </button>
                    );
                  })}
                </div>
              </Collapsible>

              <div className="mt-4">
                {phases.map((phase, index) => (
                  <PhaseStructureCard
                    key={index}
                    phase={phase}
                    index={index}
                    phaseCount={phases.length}
                    flowPhases={flowPhases}
                    routes={draftRoutes}
                    onUpdate={(patch) => updatePhase(index, patch)}
                    onRoutesChange={setDraftRoutes}
                    onMoveUp={() => movePhase(index, -1)}
                    onMoveDown={() => movePhase(index, 1)}
                    onDuplicate={() => duplicatePhase(index)}
                    onRemove={() => removePhase(index)}
                  />
                ))}
              </div>

              <Button type="button" variant="secondary" onClick={addPhase} className="mt-4 w-full">
                + Adicionar fase
              </Button>

              <div className="mt-5">
                <FluxoDeFases
                  fases={flowPhases}
                  rotas={draftRoutes}
                  participantesIniciais={selectedPersonIds.length}
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3">
              {phases.map((phase, index) => (
                <Collapsible
                  key={`${phase.name}-${index}`}
                  title={`${index + 1}. ${phase.name}`}
                  hint={formatLabel(phase.formatType)}
                  defaultOpen={index === 0}
                >
                  <PhaseRulesEditor
                    phase={phase}
                    phaseIndex={index}
                    onChange={(patch) => updatePhase(index, patch)}
                  />
                </Collapsible>
              ))}
            </div>
          )}

          {step === 5 && (
            <div>
              <TournamentReview
                name={name}
                people={people}
                selectedPeopleIds={selectedPersonIds}
                games={games}
                selectedGameIds={selectedGameIds}
                phases={phases}
                routes={draftRoutes}
              />
              {flowProblems.some((problem) => problem.gravidade === "alerta") && (
                <div className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-warning">Atenção</p>
                  <ul className="mt-2 space-y-1 text-sm text-text-secondary">
                    {flowProblems
                      .filter((problem): problem is ProblemaValidacao => problem.gravidade === "alerta")
                      .map((problem) => <li key={problem.mensagem}>• {problem.mensagem}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        )}

        {stepProblems.length > 0 && (
          <div className="mt-4 rounded-xl border border-warning/40 bg-warning/10 p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-warning">Antes de continuar</p>
                <p className="mt-1 text-sm text-text-secondary">{stepProblems[0]}</p>
              </div>
              <Badge tone="warning">Corrigir</Badge>
            </div>
          </div>
        )}

        <WizardActions
          step={step}
          canContinue={canContinue}
          loading={submitting}
          hint={stepProblems[0]}
          onBack={() => goToStep(step - 1)}
          onContinue={() => {
            if (canContinue) goToStep(step + 1);
          }}
        />
      </form>
    </main>
  );
}
