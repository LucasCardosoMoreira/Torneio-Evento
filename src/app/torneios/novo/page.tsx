"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, Field, PageTitle, inputClass } from "@/components/ui";
import type { FormatType } from "@/lib/supabase/types";
import { LIMITS } from "@/lib/limits";
import { Collapsible } from "@/components/ui/collapsible";
import { TOURNAMENT_PRESETS, type TournamentPreset } from "@/lib/phases/presets";
import { pendenciasDoRascunho } from "@/lib/phases/pendencias";
import { DraftPhaseRoutesEditor } from "@/components/tournament/draft-phase-routes-editor";
import { FluxoDeFases } from "@/components/tournament/fluxo-de-fases";
import {
  defaultCreationRoutes,
  draftPhaseId,
  routeToCreationPayload,
} from "@/lib/routing/creation";
import type { FaseDoFluxo, Rota } from "@/lib/routing/types";
import { descreverFaixa } from "@/lib/routing/ordem";
import {
  descreverVagasDeGrupos,
  distribuicaoDeVagas,
  vagasQueAvancam,
} from "@/lib/routing/vagasDeGrupos";
import { validarFluxo } from "@/lib/routing/validate";
import { DEFAULT_ROUND_ROBIN_CONFIG, type RoundRobinTiebreak } from "@/lib/formats/roundRobin/types";
import type { SwissFirstRound, SwissTiebreak } from "@/lib/formats/swiss/types";
import type { DoublesTiebreak } from "@/lib/formats/roundRobinDoubles/standings";
import { GameSelectionConfigEditor } from "@/components/tournament/game-selection-config-editor";
import {
  DEFAULT_GAME_SELECTION_CONFIG,
  minimumBestOfForGameSelection,
  normalizeGameSelectionConfig,
  type GameSelectionConfig,
} from "@/lib/games/selection";

type PhaseDraft = {
  name: string;
  formatType: FormatType;
  pointsPerWin: number;
  vetoesPerPlayer: number;
  maxPartners: number;
  minimumRestRounds: number;
  maxConsecutiveMatches: number;
  oneVsOneTiebreak: boolean;
  allowGrandFinalReset: boolean;
  /** How many players advance from the previous phase into this one. */
  advanceCount: number;
  // Fase de grupos
  groupCount: number;
  distribution: "seeded" | "random" | "serpentine" | "pots" | "manual";
  unequalComparison: "win_rate" | "points_per_match" | "average_goal_diff" | "ignore_last" | "manual" | "disabled";
  doubleRound: boolean;
  // qualifyPerGroup/bestRemaining não moram mais aqui: são deduzidos das
  // rotas por vagasDeGruposDaFase(). Guardá-los seria manter uma segunda
  // resposta para a pergunta que as faixas já respondem.
  // Sistema suíço
  swissRounds: number;
  swissFirstRound: SwissFirstRound;
  swissTiebreakers: SwissTiebreak[];
  buchholzCutMode: "lowest" | "highest";
  cycles: number;
  pointsDraw: number;
  pointsLoss: number;
  pointsWo: number;
  pointsBye: number;
  timeLimitMinutes: number;
  woWinnerScore: number;
  woLoserScore: number;
  allowDraw: boolean;
  tiebreakers: RoundRobinTiebreak[];
  doublesTiebreakers: DoublesTiebreak[];
  fixedFormation: "manual" | "random" | "seeded";
  individualStandings: boolean;
  // qualifyCount/repechageCount saíram: quem classifica e quem vai à
  // repescagem já está nas faixas, e a tabela obedece às faixas.
  bestOf: number;
  semifinalBestOf: number;
  finalBestOf: number;
  thirdPlace: "match" | "previous_campaign" | "shared" | "none";
  eliminationDistribution: "random" | "manual" | "seeded" | "ranking" | "best_vs_worst" | "pots";
  byeAssignment: "best_ranked" | "random" | "manual";
  directEntryCount: number;
  gameSelection: GameSelectionConfig;
};

const FORMAT_OPTIONS: { value: FormatType; label: string }[] = [
  { value: "round_robin_doubles", label: "Duplas rotativas (pontos corridos)" },
  { value: "fixed_doubles", label: "Duplas fixas em pontos corridos" },
  { value: "round_robin", label: "Pontos corridos" },
  { value: "group_stage", label: "Fase de grupos" },
  { value: "swiss", label: "Sistema suíço" },
  { value: "single_elimination", label: "Mata-mata simples" },
  { value: "double_elimination", label: "Mata-mata duplo (estilo Evo)" },
];

const TABLE_TIEBREAK_OPTIONS: { value: RoundRobinTiebreak; label: string }[] = [
  { value: "points", label: "Pontos" }, { value: "wins", label: "Número de vitórias" },
  { value: "head_to_head", label: "Confronto direto" }, { value: "goal_diff", label: "Saldo" },
  { value: "score_for", label: "Pontos feitos" }, { value: "score_against", label: "Pontos sofridos" },
  { value: "win_rate", label: "Aproveitamento" }, { value: "fewest_losses", label: "Menor número de derrotas" },
  { value: "tiebreak_match", label: "Partida de desempate após os pontos (opcional)" },
  { value: "manual", label: "Escolha manual" },
];
const DOUBLES_TIEBREAK_OPTIONS: { value: DoublesTiebreak; label: string }[] = [
  ...TABLE_TIEBREAK_OPTIONS, { value: "partners", label: "Parceiros diferentes" },
];
const SWISS_TIEBREAK_OPTIONS: { value: SwissTiebreak; label: string }[] = [
  { value: "points", label: "Pontos" }, { value: "buchholz", label: "Buchholz" },
  { value: "buchholz_cut", label: "Buchholz cortado" }, { value: "sonneborn_berger", label: "Sonneborn-Berger" },
  { value: "head_to_head", label: "Confronto direto" }, { value: "wins", label: "Número de vitórias" },
  { value: "goal_diff", label: "Saldo" }, { value: "score_for", label: "Pontos feitos" },
  { value: "opponent_average", label: "Força média dos adversários" }, { value: "seed", label: "Cabeça de chave inicial" },
  { value: "manual", label: "Escolha manual" },
];

function CriteriaEditor<T extends string>({ options, selected, onChange }: {
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (items: T[]) => void;
}) {
  return <div className="space-y-2">
    <p className="text-sm font-semibold text-text-primary">Critérios de desempate, em ordem</p>
    {options.map((option) => {
      const position = selected.indexOf(option.value);
      const enabled = position >= 0;
      return <div key={option.value} className="flex items-center gap-2 rounded-lg border border-border-default p-2 text-sm">
        <label className="flex flex-1 items-center gap-2 text-text-secondary">
          <input type="checkbox" checked={enabled} onChange={(event) => onChange(
            event.target.checked ? [...selected, option.value] : selected.filter((item) => item !== option.value)
          )} />
          {enabled ? `${position + 1}. ` : ""}{option.label}
        </label>
        {enabled && <>
          <button type="button" disabled={position === 0} className="px-2 text-brand-cyan disabled:opacity-30"
            aria-label={`Subir ${option.label}`} onClick={() => { const items = [...selected]; [items[position - 1], items[position]] = [items[position], items[position - 1]]; onChange(items); }}>↑</button>
          <button type="button" disabled={position === selected.length - 1} className="px-2 text-brand-cyan disabled:opacity-30"
            aria-label={`Descer ${option.label}`} onClick={() => { const items = [...selected]; [items[position], items[position + 1]] = [items[position + 1], items[position]]; onChange(items); }}>↓</button>
        </>}
      </div>;
    })}
  </div>;
}

function newPhase(index: number): PhaseDraft {
  return {
    name: index === 0 ? "Fase de pontos corridos" : "Mata-mata",
    formatType: index === 0 ? "round_robin_doubles" : "single_elimination",
    pointsPerWin: 3,
    vetoesPerPlayer: 2,
    maxPartners: 0,
    minimumRestRounds: 0,
    maxConsecutiveMatches: 0,
    oneVsOneTiebreak: false,
    allowGrandFinalReset: true,
    advanceCount: 4,
    groupCount: 2,
    distribution: "seeded",
    unequalComparison: "win_rate",
    doubleRound: false,
    swissRounds: 4,
    swissFirstRound: "split",
    swissTiebreakers: ["points", "buchholz", "buchholz_cut", "sonneborn_berger", "head_to_head", "wins", "opponent_average", "seed"],
    buchholzCutMode: "lowest",
    cycles: 1,
    pointsDraw: 1,
    pointsLoss: 0,
    pointsWo: 3,
    pointsBye: 3,
    timeLimitMinutes: 0,
    woWinnerScore: 1,
    woLoserScore: 0,
    allowDraw: true,
    tiebreakers: [...DEFAULT_ROUND_ROBIN_CONFIG.tiebreakers],
    doublesTiebreakers: ["points", "wins", "head_to_head", "goal_diff", "score_for", "partners", "fewest_losses"],
    fixedFormation: "manual",
    individualStandings: false,
    bestOf: 1,
    semifinalBestOf: 1,
    finalBestOf: 1,
    thirdPlace: "none",
    eliminationDistribution: "seeded",
    byeAssignment: "best_ranked",
    directEntryCount: 0,
    gameSelection: { ...DEFAULT_GAME_SELECTION_CONFIG },
  };
}

export default function NewTournamentPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [organizerPin, setOrganizerPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [phases, setPhases] = useState<PhaseDraft[]>([newPhase(0)]);
  const [draftFlowRoutes, setDraftFlowRoutes] = useState<Rota[]>([]);
  const [routesCustomized, setRoutesCustomized] = useState(false);
  const [presetEscolhido, setPresetEscolhido] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const pendencias = useMemo(
    () =>
      pendenciasDoRascunho({
        nome: name,
        pin: organizerPin,
        confirmacaoDoPin: confirmPin,
        nomesDasFases: phases.map((phase) => phase.name),
      }),
    [name, organizerPin, confirmPin, phases]
  );

  const draftFlowPhases = useMemo<FaseDoFluxo[]>(() => phases.map((phase, index) => ({
    id: draftPhaseId(index),
    nome: phase.name || `Fase ${index + 1}`,
    ordem: index + 1,
    formato: phase.formatType,
    grupos: phase.formatType === "group_stage" ? phase.groupCount : null,
  })), [phases]);

  function updatePhase(index: number, patch: Partial<PhaseDraft>) {
    setPhases((current) => current.map(
      (phase, phaseIndex) => phaseIndex === index ? { ...phase, ...patch } : phase
    ));
    if (patch.advanceCount !== undefined && !routesCustomized) {
      const advanceCounts = phases.map(
        (phase, phaseIndex) => phaseIndex === index ? patch.advanceCount! : phase.advanceCount
      );
      setDraftFlowRoutes(defaultCreationRoutes(advanceCounts));
    }
  }

  function addPhase() {
    const next = [...phases, newPhase(phases.length)];
    setPhases(next);
    setDraftFlowRoutes(defaultCreationRoutes(next.map((phase) => phase.advanceCount)));
    setRoutesCustomized(false);
  }

  /**
   * Um modelo só troca as fases pelos padrões dele; o resto da configuração
   * segue nos valores neutros de newPhase(). É por isso que dá para escolher
   * um modelo e gerar o torneio sem abrir uma única seção avançada.
   */
  function aplicarPreset(preset: TournamentPreset) {
    setPresetEscolhido(preset.id);
    const next = preset.fases.map((fase, i) => ({
        ...newPhase(i),
        name: fase.name,
        formatType: fase.formatType,
        ...(fase.advanceCount !== undefined ? { advanceCount: fase.advanceCount } : {}),
        ...(fase.groupCount !== undefined ? { groupCount: fase.groupCount } : {}),
        ...(fase.swissRounds !== undefined ? { swissRounds: fase.swissRounds } : {}),
      }));
    setPhases(next);
    setDraftFlowRoutes(defaultCreationRoutes(next.map((phase) => phase.advanceCount)));
    setRoutesCustomized(false);
  }

  function removePhase(index: number) {
    const next = phases.filter((_, phaseIndex) => phaseIndex !== index);
    setPhases(next);
    setDraftFlowRoutes(defaultCreationRoutes(next.map((phase) => phase.advanceCount)));
    setRoutesCustomized(false);
  }

  /** As rotas que saem de uma fase do rascunho. */
  function rotasDaFase(index: number) {
    return draftFlowRoutes.filter((rota) => rota.faseOrigemId === draftPhaseId(index));
  }

  /**
   * Quantos classificados por grupo, deduzido das rotas em vez de perguntado.
   *
   * O organizador já disse quem passa quando declarou a faixa ("1º ao 4º vai
   * para o mata-mata"). Perguntar de novo em "Classificados por grupo" era
   * pedir a mesma informação duas vezes — e as duas respostas podiam se
   * contradizer, porque "1º e 2º" são 2 pessoas e "2 por grupo" em 2 grupos
   * são 4.
   */
  function vagasDeGruposDaFase(p: PhaseDraft, index: number) {
    return distribuicaoDeVagas(vagasQueAvancam(rotasDaFase(index)), p.groupCount);
  }

  /**
   * As faixas desta fase já se descrevem em termos de grupo ("Os 2 primeiros
   * de cada grupo")? Se sim, a frase-resumo abaixo delas seria a mesma coisa
   * dita de novo. Ela só volta quando alguma faixa não se alinha aos grupos —
   * aí o resumo é a única forma de saber o que acontece.
   */
  function faixasFalamDeGrupos(index: number, grupos: number) {
    const rotas = rotasDaFase(index).filter((rota) => rota.faseDestinoId !== null);
    return rotas.length > 0 && rotas.every(
      (rota) => descreverFaixa(rota, grupos) !== descreverFaixa(rota)
    );
  }

  function configFor(p: PhaseDraft, index: number) {
    const matchRules = {
      timeLimitMinutes: p.timeLimitMinutes || undefined,
      woWinnerScore: p.woWinnerScore,
      woLoserScore: p.woLoserScore,
      gameSelection: normalizeGameSelectionConfig(p.gameSelection),
    };
    if (p.formatType === "round_robin_doubles") {
      return {
        ...matchRules,
        pointsPerWin: p.pointsPerWin,
        pointsDraw: p.pointsDraw,
        pointsLoss: p.pointsLoss,
        pointsWo: p.pointsWo,
        allowDraw: p.allowDraw,
        vetoesPerPlayer: p.vetoesPerPlayer,
        maxPartners: p.maxPartners > 0 ? p.maxPartners : null,
        blockedPartnerships: [],
        minimumRestRounds: p.minimumRestRounds,
        maxConsecutiveMatches: p.maxConsecutiveMatches,
        oneVsOneTiebreak: p.oneVsOneTiebreak,
        tiebreakers: p.doublesTiebreakers,
      };
    }
    if (p.formatType === "double_elimination") {
      return {
        ...matchRules,
        allowGrandFinalReset: p.allowGrandFinalReset,
        bestOf: p.bestOf,
        semifinalBestOf: p.semifinalBestOf,
        finalBestOf: p.finalBestOf,
        thirdPlace: p.thirdPlace,
        distribution: p.eliminationDistribution,
        byeAssignment: p.byeAssignment,
        directEntryCount: p.directEntryCount,
      };
    }
    if (p.formatType === "single_elimination") {
      return {
        ...matchRules,
        bestOf: p.bestOf,
        semifinalBestOf: p.semifinalBestOf,
        finalBestOf: p.finalBestOf,
        thirdPlace: p.thirdPlace,
        distribution: p.eliminationDistribution,
        byeAssignment: p.byeAssignment,
        directEntryCount: p.directEntryCount,
      };
    }
    if (p.formatType === "round_robin" || p.formatType === "fixed_doubles") {
      const common = {
        ...DEFAULT_ROUND_ROBIN_CONFIG,
        ...matchRules,
        cycles: p.cycles,
        pointsWin: p.pointsPerWin,
        pointsDraw: p.pointsDraw,
        pointsLoss: p.pointsLoss,
        pointsWo: p.pointsWo,
        allowDraw: p.allowDraw,
        tiebreakers: p.tiebreakers,
      };
      return p.formatType === "fixed_doubles"
        ? { ...common, formation: p.fixedFormation, teams: [], individualStandings: p.individualStandings }
        : common;
    }
    if (p.formatType === "group_stage") {
      return {
        ...matchRules,
        groupCount: p.groupCount,
        distribution: p.distribution,
        doubleRound: p.doubleRound,
        pointsWin: p.pointsPerWin,
        pointsDraw: p.pointsDraw,
        pointsLoss: p.pointsLoss,
        pointsWo: p.pointsWo,
        allowDraw: p.allowDraw,
        tiebreakers: p.tiebreakers,
        ...vagasDeGruposDaFase(p, index),
        unequalComparison: p.unequalComparison,
      };
    }
    if (p.formatType === "swiss") {
      return {
        ...matchRules,
        rounds: p.swissRounds,
        pointsWin: p.pointsPerWin,
        pointsDraw: p.pointsDraw,
        pointsLoss: p.pointsLoss,
        pointsBye: p.pointsBye,
        allowDraw: p.allowDraw,
        firstRound: p.swissFirstRound,
        tiebreakers: p.swissTiebreakers,
        buchholzCutMode: p.buchholzCutMode,
      };
    }
    return {};
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      if (!/^\d{4,12}$/.test(organizerPin)) throw new Error("Defina um PIN numérico de 4 a 12 dígitos.");
      if (organizerPin !== confirmPin) throw new Error("A confirmação do PIN está diferente.");
      const flowErrors = validarFluxo(draftFlowPhases, draftFlowRoutes, 0)
        .filter((problem) => problem.gravidade === "erro");
      if (flowErrors.length > 0) {
        throw new Error(flowErrors[0].mensagem);
      }
      const requestKey = crypto.randomUUID();
      const response = await fetch("/api/organizador/torneios/criar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestKey,
          name: name.trim(),
          organizerPin,
          phases: phases.map((phase, index) => ({
            name: phase.name.trim(),
            formatType: phase.formatType,
            formatConfig: configFor(phase, index),
            advanceCount: phase.advanceCount,
          })),
          routes: draftFlowRoutes.map(routeToCreationPayload),
        }),
      });
      const payload = await response.json() as { data?: { id?: string }; error?: { message?: string } | string };
      if (!response.ok || !payload.data?.id) {
        throw new Error(typeof payload.error === "string" ? payload.error : payload.error?.message ?? "Não foi possível criar o torneio.");
      }
      router.push(`/torneios/${payload.data.id}/jogos`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Não foi possível criar o torneio. Tente novamente.");
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Monte as fases; o sistema deduz a ordem real pelas ligações entre elas.">
        Novo torneio
      </PageTitle>

      <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-6">
        {/* Identidade primeiro: nome e PIN são o começo natural do cadastro. */}
        <Card>
          <Field label="Nome do torneio">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              maxLength={LIMITS.tournamentName}
              placeholder="Campeonato Multigames 2026"
            />
          </Field>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="PIN do organizador" hint="Crie um PIN só para este torneio (4 a 12 números).">
              <input
                required
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                pattern="[0-9]{4,12}"
                minLength={4}
                maxLength={12}
                value={organizerPin}
                onChange={(event) => setOrganizerPin(event.target.value.replace(/\D/g, "").slice(0, 12))}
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
                onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 12))}
                className={inputClass}
                placeholder="Repita o PIN"
              />
            </Field>
          </div>
          <p className="mt-3 text-xs text-text-muted">
            Quem não tiver o PIN ainda poderá acompanhar resultados no modo espectador.
          </p>
        </Card>

        <Card>
          <h2 className="font-display text-sm font-bold text-text-primary">
            Como vai ser o torneio?
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            Escolha um modelo pronto. Dá para ajustar tudo depois — ou montar fase por fase do zero.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {TOURNAMENT_PRESETS.map((preset) => {
              const ativo = presetEscolhido === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => aplicarPreset(preset)}
                  aria-pressed={ativo}
                  className={`rounded-lg border p-3 text-left transition ${
                    ativo
                      ? "border-brand-cyan bg-brand-cyan/10"
                      : "border-border-default bg-background-tertiary/40 hover:border-border-highlight"
                  }`}
                >
                  <span className="block text-sm font-semibold text-text-primary">{preset.nome}</span>
                  <span className="mt-1 block text-xs text-text-secondary">{preset.descricao}</span>
                  <span className="mt-1.5 block text-xs text-text-muted">{preset.indicado}</span>
                </button>
              );
            })}
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          {phases.map((phase, i) => (
            <div key={i} className="relative">
              {i > 0 && (
                <div className="mb-4 flex justify-center" aria-hidden="true">
                  <span className="text-text-muted">↓</span>
                </div>
              )}
              <Card>
                <div className="flex items-center justify-between gap-3">
                  <Badge tone={i === 0 ? "cyan" : "purple"}>{i + 1}ª fase</Badge>
                  {phases.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removePhase(i)}
                      className="text-xs font-medium text-danger hover:underline"
                    >
                      Remover fase
                    </button>
                  )}
                </div>

                <div className="mt-4 flex flex-col gap-4">
                  <Field label="Nome da fase">
                    <input
                      required
                      maxLength={LIMITS.stageName}
                      value={phase.name}
                      onChange={(e) => updatePhase(i, { name: e.target.value })}
                      className={inputClass}
                    />
                  </Field>

                  <Field label="Formato">
                    <select
                      value={phase.formatType}
                      onChange={(e) => updatePhase(i, { formatType: e.target.value as FormatType })}
                      className={inputClass}
                    >
                      {FORMAT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>

                  <GameSelectionConfigEditor
                    value={phase.gameSelection}
                    onChange={(gameSelection) => {
                      const isElimination = phase.formatType === "single_elimination" ||
                        phase.formatType === "double_elimination";
                      const mainMinimum = minimumBestOfForGameSelection(
                        gameSelection.mode,
                        gameSelection.specialtyRounds
                      );
                      const finalMinimum = minimumBestOfForGameSelection(
                        gameSelection.finalMode ?? gameSelection.mode,
                        gameSelection.specialtyRounds
                      );
                      updatePhase(i, {
                        gameSelection,
                        ...(isElimination ? {
                          bestOf: Math.max(phase.bestOf, mainMinimum),
                          semifinalBestOf: Math.max(phase.semifinalBestOf, mainMinimum),
                          finalBestOf: Math.max(phase.finalBestOf, finalMinimum),
                        } : {}),
                      });
                    }}
                    showFinalOverride={
                      phase.formatType === "single_elimination" ||
                      phase.formatType === "double_elimination"
                    }
                    allowHomeChoice={
                      phase.formatType === "round_robin" ||
                      phase.formatType === "group_stage" ||
                      phase.formatType === "fixed_doubles" ||
                      phase.formatType === "round_robin_doubles"
                    }
                  />

                  {/*
                    A quantidade de grupos vem ANTES das faixas de propósito: é
                    ela que dá sentido a "os 2 primeiros de cada grupo". Pedir a
                    faixa primeiro obrigava a declarar quem passa antes de dizer
                    de onde essa gente sai.
                  */}
                  {phase.formatType === "group_stage" && (
                    <Field label="Quantidade de grupos">
                      <input
                        type="number"
                        min={1}
                        max={LIMITS.groupCount}
                        value={phase.groupCount}
                        onChange={(e) => updatePhase(i, { groupCount: Number(e.target.value) })}
                        className={inputClass}
                      />
                    </Field>
                  )}

                  <DraftPhaseRoutesEditor
                    fases={draftFlowPhases}
                    rotas={draftFlowRoutes}
                    sourcePhaseId={draftPhaseId(i)}
                    embedded
                    onChange={(routes) => {
                      setDraftFlowRoutes(routes);
                      setRoutesCustomized(true);
                    }}
                  />

                  {phase.formatType === "round_robin_doubles" && (
                    <>
                      <div className="grid grid-cols-2 gap-4">
                        <Field label="Pontos por vitória"><input type="number" value={phase.pointsPerWin}
                          onChange={(e) => updatePhase(i, { pointsPerWin: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="Vetos por jogador"><input type="number" min={0} value={phase.vetoesPerPlayer}
                          onChange={(e) => updatePhase(i, { vetoesPerPlayer: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="Máximo de parceiros" hint="0 para todos"><input type="number" min={0} value={phase.maxPartners}
                          onChange={(e) => updatePhase(i, { maxPartners: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="Intervalo mínimo"><input type="number" min={0} value={phase.minimumRestRounds}
                          onChange={(e) => updatePhase(i, { minimumRestRounds: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="Máximo consecutivo" hint="0 sem limite"><input type="number" min={0} value={phase.maxConsecutiveMatches}
                          onChange={(e) => updatePhase(i, { maxConsecutiveMatches: Number(e.target.value) })} className={inputClass} /></Field>
                      </div>
                      <label className="flex items-start gap-2 text-sm text-text-secondary">
                        <input type="checkbox" className="mt-1" checked={phase.oneVsOneTiebreak}
                          onChange={(e) => updatePhase(i, { oneVsOneTiebreak: e.target.checked })} />
                        Regra especial para jogos exclusivamente 1x1, com representante no desempate
                      </label>
                    </>
                  )}

                  {phase.formatType === "group_stage" && (
                    <>
                      {/*
                        Aqui já não se pergunta nem se repete nada sobre quem
                        passa: "Classificados por grupo" e "Melhores restantes"
                        saíram (as faixas dizem), a quantidade de grupos subiu
                        para antes das faixas, e a frase derivada só aparece
                        quando a faixa não consegue se explicar sozinha.
                      */}
                      {!faixasFalamDeGrupos(i, phase.groupCount) && (
                        <p className="rounded-lg border border-border-default bg-background-tertiary/40 px-3 py-2 text-sm text-text-secondary">
                          {descreverVagasDeGrupos(
                            vagasQueAvancam(rotasDaFase(i)),
                            phase.groupCount
                          )}
                        </p>
                      )}
                      <Field label="Distribuição nos grupos">
                        <select
                          value={phase.distribution}
                          onChange={(e) =>
                            updatePhase(i, { distribution: e.target.value as PhaseDraft["distribution"] })
                          }
                          className={inputClass}
                        >
                          <option value="seeded">Por cabeça de chave (equilibrada)</option>
                          <option value="random">Sorteio aleatório</option>
                          <option value="serpentine">Serpentina</option>
                          <option value="pots">Por potes (definir após inscrições)</option>
                          <option value="manual">Manual (definir após inscrições)</option>
                        </select>
                      </Field>
                      <Field label="Comparação entre grupos desiguais">
                        <select value={phase.unequalComparison}
                          onChange={(e) => updatePhase(i, { unequalComparison: e.target.value as PhaseDraft["unequalComparison"] })}
                          className={inputClass}>
                          <option value="win_rate">Percentual de aproveitamento</option>
                          <option value="points_per_match">Pontos por partida</option>
                          <option value="average_goal_diff">Saldo médio</option>
                          <option value="ignore_last">Ignorar resultado contra o último</option>
                          <option value="disabled">Não comparar</option>
                          <option value="manual">Resolver manualmente</option>
                        </select>
                      </Field>
                      <label className="flex items-start gap-2 text-sm text-text-secondary">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={phase.doubleRound}
                          onChange={(e) => updatePhase(i, { doubleRound: e.target.checked })}
                        />
                        Ida e volta (cada dupla de jogadores se enfrenta duas vezes)
                      </label>
                    </>
                  )}

                  {(phase.formatType === "round_robin" || phase.formatType === "fixed_doubles") && (
                    <>
                      <div className="grid grid-cols-2 gap-4">
                        <Field label="Quantidade de turnos">
                          <input type="number" min={1} max={20} value={phase.cycles}
                            onChange={(e) => updatePhase(i, { cycles: Number(e.target.value) })} className={inputClass} />
                        </Field>
                      </div>
                      {/*
                        "Classificados diretamente" e "Participantes na
                        repescagem" saíram: as faixas acima já dizem quem
                        classifica e quem vai à repescagem, e a tabela de
                        classificação sempre obedece às faixas — a resposta
                        daqui era ignorada em silêncio quando discordava.
                      */}
                      {phase.formatType === "fixed_doubles" && (
                        <Field label="Formação das duplas">
                          <select value={phase.fixedFormation}
                            onChange={(e) => updatePhase(i, { fixedFormation: e.target.value as PhaseDraft["fixedFormation"] })}
                            className={inputClass}>
                            <option value="manual">Manual</option>
                            <option value="random">Sorteio</option>
                            <option value="seeded">Por cabeça de chave</option>
                          </select>
                        </Field>
                      )}
                    </>
                  )}

                  {phase.formatType === "swiss" && (
                    <>
                      <p className="rounded-lg border border-brand-cyan/30 bg-brand-cyan/5 px-3 py-2 text-xs text-text-secondary">
                        Os pareamentos são sempre individuais: um jogador contra outro, como no xadrez.
                        A cada rodada, o sistema aproxima participantes com pontuações semelhantes e evita reencontros.
                      </p>
                      <Field
                        label="Número de rodadas"
                        hint="No Sistema suíço todos jogam todas as rodadas — ninguém é eliminado."
                      >
                        <input
                          type="number"
                          min={1}
                          max={LIMITS.swissRounds}
                          value={phase.swissRounds}
                          onChange={(e) => updatePhase(i, { swissRounds: Number(e.target.value) })}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Pareamento da primeira rodada">
                        <select value={phase.swissFirstRound}
                          onChange={(e) => updatePhase(i, { swissFirstRound: e.target.value as SwissFirstRound })}
                          className={inputClass}>
                          <option value="split">Metade superior contra inferior</option>
                          <option value="seeded">Por cabeça de chave</option>
                          <option value="random">Sorteio aleatório</option>
                          <option value="manual">Manual após as inscrições</option>
                        </select>
                      </Field>
                      <Field label="Buchholz cortado">
                        <select value={phase.buchholzCutMode}
                          onChange={(e) => updatePhase(i, { buchholzCutMode: e.target.value as "lowest" | "highest" })}
                          className={inputClass}>
                          <option value="lowest">Remover o pior adversário</option>
                          <option value="highest">Remover o melhor adversário</option>
                        </select>
                      </Field>
                      <Field label="Pontos por folga">
                        <input type="number" value={phase.pointsBye}
                          onChange={(e) => updatePhase(i, { pointsBye: Number(e.target.value) })} className={inputClass} />
                      </Field>
                      <CriteriaEditor options={SWISS_TIEBREAK_OPTIONS} selected={phase.swissTiebreakers}
                        onChange={(items) => updatePhase(i, { swissTiebreakers: items })} />
                    </>
                  )}

                  {(["round_robin_doubles", "group_stage", "swiss", "round_robin", "fixed_doubles"] as FormatType[]).includes(phase.formatType) && (
                    <Collapsible title="Pontuação" hint="Vitória 3, empate 1, derrota 0">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Field label="Vitória"><input type="number" value={phase.pointsPerWin} onChange={(e) => updatePhase(i, { pointsPerWin: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="Empate"><input type="number" value={phase.pointsDraw} onChange={(e) => updatePhase(i, { pointsDraw: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="Derrota"><input type="number" value={phase.pointsLoss} onChange={(e) => updatePhase(i, { pointsLoss: Number(e.target.value) })} className={inputClass} /></Field>
                        <Field label="W.O."><input type="number" value={phase.pointsWo} onChange={(e) => updatePhase(i, { pointsWo: Number(e.target.value) })} className={inputClass} /></Field>
                      </div>
                      <label className="flex items-start gap-2 text-sm text-text-secondary">
                        <input type="checkbox" className="mt-1" checked={phase.allowDraw}
                          onChange={(e) => updatePhase(i, { allowDraw: e.target.checked })} />
                        Permitir empate
                      </label>
                    </Collapsible>
                  )}

                  <Collapsible title="Tempo e W.O." hint="Sem limite de tempo; W.O. vence por 1 x 0">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Limite por partida (min; 0 = sem limite)">
                      <input type="number" min={0} max={1440} value={phase.timeLimitMinutes}
                        onChange={(e) => updatePhase(i, { timeLimitMinutes: Number(e.target.value) })} className={inputClass} />
                    </Field>
                    <Field label="Placar do vencedor por W.O.">
                      <input type="number" min={0} value={phase.woWinnerScore}
                        onChange={(e) => updatePhase(i, { woWinnerScore: Number(e.target.value) })} className={inputClass} />
                    </Field>
                    <Field label="Placar do perdedor por W.O.">
                      <input type="number" min={0} value={phase.woLoserScore}
                        onChange={(e) => updatePhase(i, { woLoserScore: Number(e.target.value) })} className={inputClass} />
                    </Field>
                  </div>
                  </Collapsible>

                  {(["group_stage", "round_robin", "fixed_doubles"] as FormatType[]).includes(phase.formatType) && (
                    <Collapsible title="Critérios de desempate" hint="Pontos, vitórias, confronto direto, saldo">
                      <CriteriaEditor options={TABLE_TIEBREAK_OPTIONS} selected={phase.tiebreakers}
                        onChange={(items) => updatePhase(i, { tiebreakers: items })} />
                    </Collapsible>
                  )}

                  {phase.formatType === "round_robin_doubles" && (
                    <Collapsible title="Critérios de desempate" hint="Pontos, vitórias, confronto direto, saldo">
                      <CriteriaEditor options={DOUBLES_TIEBREAK_OPTIONS} selected={phase.doublesTiebreakers}
                        onChange={(items) => updatePhase(i, { doublesTiebreakers: items })} />
                    </Collapsible>
                  )}

                  {(phase.formatType === "single_elimination" || phase.formatType === "double_elimination") && (
                    <Collapsible title="Formato dos confrontos e da chave" hint="Partida única, chave por cabeça de chave, folga para os melhores">
                      <div className="grid grid-cols-2 gap-4">
                        <Field label="Confrontos"><select value={phase.bestOf} onChange={(e) => updatePhase(i, { bestOf: Number(e.target.value) })} className={inputClass}>
                          <option value={1}>Partida única</option><option value={3}>Melhor de 3</option><option value={5}>Melhor de 5</option><option value={7}>Melhor de 7</option>
                        </select></Field>
                        <Field label="Final"><select value={phase.finalBestOf} onChange={(e) => updatePhase(i, { finalBestOf: Number(e.target.value) })} className={inputClass}>
                          <option value={1}>Partida única</option><option value={3}>Melhor de 3</option><option value={5}>Melhor de 5</option><option value={7}>Melhor de 7</option>
                        </select></Field>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <Field label="Distribuição na chave"><select value={phase.eliminationDistribution}
                          onChange={(e) => updatePhase(i, { eliminationDistribution: e.target.value as PhaseDraft["eliminationDistribution"] })} className={inputClass}>
                          <option value="seeded">Por cabeça de chave</option><option value="ranking">Classificação anterior</option>
                          <option value="best_vs_worst">Melhor contra pior</option><option value="random">Sorteio aleatório</option>
                          <option value="pots">Por potes</option><option value="manual">Manual</option>
                        </select></Field>
                        <Field label="Folgas"><select value={phase.byeAssignment}
                          onChange={(e) => updatePhase(i, { byeAssignment: e.target.value as PhaseDraft["byeAssignment"] })} className={inputClass}>
                          <option value="best_ranked">Melhores classificados</option><option value="random">Sorteio</option><option value="manual">Escolha manual</option>
                        </select></Field>
                      </div>
                      <Field label="Semifinais"><select value={phase.semifinalBestOf} onChange={(e) => updatePhase(i, { semifinalBestOf: Number(e.target.value) })} className={inputClass}>
                        <option value={1}>Partida única</option><option value={3}>Melhor de 3</option><option value={5}>Melhor de 5</option><option value={7}>Melhor de 7</option>
                      </select></Field>
                      {i > 0 && (
                        <Field label="Participantes com vaga direta" hint="Entram nesta fase sem disputar a anterior.">
                          <input type="number" min={0} value={phase.directEntryCount}
                            onChange={(e) => updatePhase(i, { directEntryCount: Number(e.target.value) })} className={inputClass} />
                        </Field>
                      )}
                      {phase.formatType === "single_elimination" && (
                        <Field label="Terceiro lugar"><select value={phase.thirdPlace} onChange={(e) => updatePhase(i, { thirdPlace: e.target.value as PhaseDraft["thirdPlace"] })} className={inputClass}>
                          <option value="none">Não definir</option><option value="match">Disputa entre semifinalistas</option><option value="previous_campaign">Campanha anterior</option><option value="shared">Compartilhado</option>
                        </select></Field>
                      )}
                    </Collapsible>
                  )}

                  {phase.formatType === "double_elimination" && (
                    <label className="flex items-start gap-2 text-sm text-text-secondary">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={phase.allowGrandFinalReset}
                        onChange={(e) =>
                          updatePhase(i, { allowGrandFinalReset: e.target.checked })
                        }
                      />
                      Permitir nova partida na grande final (se o finalista da chave da repescagem
                      vencer a primeira partida)
                    </label>
                  )}
                </div>
              </Card>
            </div>
          ))}
        </div>

        <Button type="button" variant="secondary" onClick={addPhase}>
          + Adicionar fase
        </Button>

        <div>
          <FluxoDeFases
            fases={draftFlowPhases}
            rotas={draftFlowRoutes}
            participantesIniciais={null}
          />
          <p className="mt-2 text-xs text-text-muted">
            Estas ligações serão salvas junto com o torneio. Você também poderá alterá-las depois,
            antes de iniciar as fases.
          </p>
        </div>

        {error && <Alert>{error}</Alert>}

        {/*
          O botão desabilitado não explicava nada: apagava e o organizador
          ficava adivinhando. Quase sempre o culpado é o PIN, lá no topo da
          página, enquanto ele está olhando para a fase que acabou de montar.
        */}
        {pendencias.length > 0 && (
          <div
            id="pendencias-do-rascunho"
            className="rounded-lg border border-warning/40 bg-warning/10 p-3"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-warning">
              Falta isto para criar o torneio
            </p>
            <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-text-secondary">
              {pendencias.map((pendencia) => (
                <li key={pendencia}>{pendencia}</li>
              ))}
            </ul>
          </div>
        )}

        <Button
          type="submit"
          loading={submitting}
          disabled={pendencias.length > 0}
          aria-describedby={pendencias.length > 0 ? "pendencias-do-rascunho" : undefined}
        >
          {submitting ? "Criando..." : "Criar e escolher jogos"}
        </Button>
      </form>
    </main>
  );
}
