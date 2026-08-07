"use client";

import { useState } from "react";
import { Alert, Card, Field, inputClass } from "@/components/ui";
import { Button } from "@/components/ui/button";
import {
  buildPhaseWriteFields,
  FORMAT_OPTIONS,
  phaseRowToFormValues,
  type PhaseFormValues,
  type PhaseWriteFields,
} from "@/lib/phases/config";
import type { FormatType, StageRow } from "@/lib/supabase/types";
import type { Rota } from "@/lib/routing/types";
import { descreverVagasDeGrupos, vagasQueAvancam } from "@/lib/routing/vagasDeGrupos";
import { descreverFaixa } from "@/lib/routing/ordem";
import type { SwissTiebreak } from "@/lib/formats/swiss/types";
import {
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
  type RoundRobinTiebreak,
} from "@/lib/formats/roundRobin/types";
import type { DoublesTiebreak } from "@/lib/formats/roundRobinDoubles/standings";
import { GameSelectionConfigEditor } from "@/components/tournament/game-selection-config-editor";
import { minimumBestOfForGameSelection } from "@/lib/games/selection";

const SWISS_TIEBREAK_OPTIONS: { value: SwissTiebreak; label: string }[] = [
  { value: "points", label: "Pontos" },
  { value: "buchholz", label: "Buchholz" },
  { value: "buchholz_cut", label: "Buchholz cortado" },
  { value: "sonneborn_berger", label: "Sonneborn-Berger" },
  { value: "head_to_head", label: "Confronto direto" },
  { value: "wins", label: "Número de vitórias" },
  { value: "goal_diff", label: "Saldo" },
  { value: "score_for", label: "Pontos feitos" },
  { value: "opponent_average", label: "Força média dos adversários" },
  { value: "seed", label: "Cabeça de chave inicial" },
  { value: "manual", label: "Escolha manual" },
];

const TABLE_TIEBREAK_OPTIONS: { value: RoundRobinTiebreak; label: string }[] = [
  { value: "points", label: "Pontos" },
  { value: "wins", label: "Número de vitórias" },
  { value: "head_to_head", label: "Confronto direto entre os empatados" },
  { value: "goal_diff", label: "Saldo" },
  { value: "score_for", label: "Pontos feitos" },
  { value: "score_against", label: "Pontos sofridos" },
  { value: "win_rate", label: "Aproveitamento" },
  { value: "fewest_losses", label: "Menor número de derrotas" },
  { value: "tiebreak_match", label: "Partida de desempate após os pontos (opcional)" },
  { value: "manual", label: "Escolha manual" },
];

const DOUBLES_TIEBREAK_OPTIONS: { value: DoublesTiebreak; label: string }[] = [
  ...TABLE_TIEBREAK_OPTIONS,
  { value: "partners", label: "Número de parceiros diferentes" },
];

function setField<K extends keyof PhaseFormValues>(
  setter: React.Dispatch<React.SetStateAction<PhaseFormValues>>,
  key: K,
  value: PhaseFormValues[K]
) {
  setter((current) => ({ ...current, [key]: value }));
}

function OrderedCriteria<T extends string>({
  title,
  options,
  selected,
  onChange,
}: {
  title: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (items: T[]) => void;
}) {
  return (
    <div className="sm:col-span-2">
      <p className="text-sm font-semibold text-text-primary">{title}</p>
      <p className="mt-1 text-xs text-text-muted">Marque e ordene os critérios. O primeiro critério capaz de separar os empatados será exibido na classificação.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const position = selected.indexOf(option.value);
          const enabled = position >= 0;
          return (
            <div key={option.value} className="flex items-center gap-2 rounded-lg border border-border-default p-2 text-sm">
              <label className="flex flex-1 items-center gap-2 text-text-secondary">
                <input type="checkbox" checked={enabled} onChange={(event) => onChange(
                  event.target.checked ? [...selected, option.value] : selected.filter((item) => item !== option.value)
                )} />
                {enabled ? `${position + 1}. ` : ""}{option.label}
              </label>
              {enabled && (
                <>
                  <button type="button" disabled={position === 0} aria-label={`Subir ${option.label}`}
                    className="px-2 text-brand-cyan disabled:opacity-30" onClick={() => {
                      const items = [...selected];
                      [items[position - 1], items[position]] = [items[position], items[position - 1]];
                      onChange(items);
                    }}>↑</button>
                  <button type="button" disabled={position === selected.length - 1} aria-label={`Descer ${option.label}`}
                    className="px-2 text-brand-cyan disabled:opacity-30" onClick={() => {
                      const items = [...selected];
                      [items[position], items[position + 1]] = [items[position + 1], items[position]];
                      onChange(items);
                    }}>↓</button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PhaseEditor({
  stage,
  isFirstStage,
  rotasDaFase = [],
  onSave,
  onCancel,
}: {
  stage: StageRow;
  isFirstStage: boolean;
  /** Rotas que saem desta fase. Delas sai quem passa, na fase de grupos. */
  rotasDaFase?: Rota[];
  onSave: (fields: PhaseWriteFields) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState(() => phaseRowToFormValues(stage));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // As faixas já se descrevem por grupo ("Os 2 primeiros de cada grupo")? Se
  // sim, o resumo abaixo delas seria a mesma frase de novo.
  const rotasQueAvancam = rotasDaFase.filter((rota) => rota.faseDestinoId !== null);
  const faixasFalamDeGrupos = rotasQueAvancam.length > 0 && rotasQueAvancam.every(
    (rota) => descreverFaixa(rota, values.groupCount) !== descreverFaixa(rota)
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const result = buildPhaseWriteFields(values, isFirstStage, rotasDaFase);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    setSaving(true);
    try {
      const saveError = await onSave(result.fields);
      if (saveError) setError(saveError);
    } catch {
      setError("Não foi possível salvar a fase. Verifique a conexão e tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  const usesPoints =
    values.formatType === "round_robin_doubles" ||
    values.formatType === "fixed_doubles" ||
    values.formatType === "round_robin" ||
    values.formatType === "group_stage" ||
    values.formatType === "swiss";

  return (
    <Card className="mt-3 border-brand-cyan/40">
      <form onSubmit={submit}>
        <h3 className="font-display text-base font-bold text-text-primary">Editar fase</h3>
        <p className="mt-1 text-xs text-text-muted">
          A configuração só pode ser alterada antes da geração das partidas.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nome da fase">
            <input
              required
              maxLength={60}
              value={values.name}
              onChange={(event) => setField(setValues, "name", event.target.value)}
              className={inputClass}
            />
          </Field>

          <Field label="Formato">
            <select
              value={values.formatType}
              onChange={(event) =>
                setField(setValues, "formatType", event.target.value as FormatType)
              }
              className={inputClass}
            >
              {FORMAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <GameSelectionConfigEditor
            value={values.gameSelection}
            onChange={(gameSelection) => setValues((current) => {
              const isElimination = current.formatType === "single_elimination" ||
                current.formatType === "double_elimination";
              const mainMinimum = minimumBestOfForGameSelection(
                gameSelection.mode,
                gameSelection.specialtyRounds
              );
              const finalMinimum = minimumBestOfForGameSelection(
                gameSelection.finalMode ?? gameSelection.mode,
                gameSelection.specialtyRounds
              );
              return {
                ...current,
                gameSelection,
                ...(isElimination ? {
                  bestOf: Math.max(current.bestOf, mainMinimum),
                  semifinalBestOf: Math.max(current.semifinalBestOf, mainMinimum),
                  finalBestOf: Math.max(current.finalBestOf, finalMinimum),
                } : {}),
              };
            })}
            showFinalOverride={
              values.formatType === "single_elimination" ||
              values.formatType === "double_elimination"
            }
            allowHomeChoice={
              values.formatType === "round_robin" ||
              values.formatType === "group_stage" ||
              values.formatType === "fixed_doubles" ||
              values.formatType === "round_robin_doubles"
            }
          />

          {!isFirstStage && (
            <Field label="Participantes previstos" hint="Usado como referência quando não há rota explícita.">
              <input
                type="number"
                min={2}
                max={512}
                value={values.advanceCount}
                onChange={(event) => setField(setValues, "advanceCount", Number(event.target.value))}
                className={inputClass}
              />
            </Field>
          )}

          {values.formatType === "round_robin_doubles" && (
            <>
              <Field label="Vetos por jogador">
                <input type="number" min={0} value={values.vetoesPerPlayer}
                  onChange={(event) => setField(setValues, "vetoesPerPlayer", Number(event.target.value))}
                  className={inputClass} />
              </Field>
              <Field label="Máximo de parceiros" hint="Use 0 para formar dupla com todos.">
                <input type="number" min={0} value={values.maxPartners}
                  onChange={(event) => setField(setValues, "maxPartners", Number(event.target.value))}
                  className={inputClass} />
              </Field>
              <Field label="Intervalo mínimo entre partidas">
                <input type="number" min={0} value={values.minimumRestRounds}
                  onChange={(event) => setField(setValues, "minimumRestRounds", Number(event.target.value))}
                  className={inputClass} />
              </Field>
              <Field label="Máximo de partidas consecutivas" hint="Use 0 para não limitar.">
                <input type="number" min={0} value={values.maxConsecutiveMatches}
                  onChange={(event) => setField(setValues, "maxConsecutiveMatches", Number(event.target.value))}
                  className={inputClass} />
              </Field>
            </>
          )}

          {(values.formatType === "round_robin" || values.formatType === "fixed_doubles") && (
            <>
              <Field
                label={values.formatType === "fixed_doubles"
                  ? "Partidas contra cada dupla"
                  : "Partidas contra cada adversário"}
                hint="1 = uma vez; 2 = ida e volta; use até 20 encontros."
              >
                <input
                  type="number"
                  inputMode="numeric"
                  min={MIN_MATCHES_PER_OPPONENT}
                  max={MAX_MATCHES_PER_OPPONENT}
                  value={values.cycles}
                  onChange={(event) => setField(setValues, "cycles", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
              {/*
                "Classificados diretamente" e "Faixa de repescagem" não são
                mais perguntados: as rotas da fase já dizem quem classifica e
                quem vai à repescagem, e a tabela de classificação obedece às
                rotas — a resposta daqui era ignorada quando discordava. Os
                valores antigos seguem preservados no salvamento como reserva
                para torneio sem rota.
              */}
              {values.formatType === "fixed_doubles" && (
                <Field label="Formação inicial das duplas">
                  <select
                    value={values.fixedFormation}
                    onChange={(event) =>
                      setField(
                        setValues,
                        "fixedFormation",
                        event.target.value as "manual" | "random" | "seeded"
                      )
                    }
                    className={inputClass}
                  >
                    <option value="manual">Manual</option>
                    <option value="random">Sorteio</option>
                    <option value="seeded">Por cabeça de chave</option>
                  </select>
                </Field>
              )}
            </>
          )}

          {(values.formatType === "single_elimination" || values.formatType === "double_elimination") && (
            <>
              <Field label="Distribuição na chave">
                <select value={values.eliminationDistribution}
                  onChange={(event) => setField(setValues, "eliminationDistribution", event.target.value as PhaseFormValues["eliminationDistribution"])}
                  className={inputClass}>
                  <option value="seeded">Por cabeça de chave</option>
                  <option value="best_vs_worst">Melhor contra pior</option>
                  <option value="ranking">Classificação anterior</option>
                  <option value="random">Sorteio aleatório</option>
                  <option value="pots">Por potes, após inscrições</option>
                  <option value="manual">Manual, após inscrições</option>
                </select>
              </Field>
              <Field label="Distribuição das folgas">
                <select value={values.byeAssignment}
                  onChange={(event) => setField(setValues, "byeAssignment", event.target.value as PhaseFormValues["byeAssignment"])}
                  className={inputClass}>
                  <option value="best_ranked">Melhores classificados</option>
                  <option value="random">Sorteio</option>
                  <option value="manual">Escolha manual após inscrições</option>
                </select>
              </Field>
              <Field label="Confrontos">
                <input type="number" min={1} max={99} step={2} value={values.bestOf}
                  onChange={(event) => setField(setValues, "bestOf", Number(event.target.value))} className={inputClass} />
              </Field>
              <Field label="Semifinais">
                <input type="number" min={1} max={99} step={2} value={values.semifinalBestOf}
                  onChange={(event) => setField(setValues, "semifinalBestOf", Number(event.target.value))} className={inputClass} />
              </Field>
              <Field label="Final">
                <input type="number" min={1} max={99} step={2} value={values.finalBestOf}
                  onChange={(event) => setField(setValues, "finalBestOf", Number(event.target.value))} className={inputClass} />
              </Field>
              {values.formatType === "single_elimination" && (
                <div className="rounded-xl border border-brand-cyan/30 bg-brand-cyan/5 p-3 sm:col-span-2">
                  <p className="text-sm font-semibold text-text-primary">Disputa de terceiro lugar ativa</p>
                  <p className="mt-1 text-xs leading-5 text-text-secondary">
                    Os dois participantes derrotados nas semifinais disputam o terceiro lugar. A partida é criada automaticamente quando houver pelo menos quatro participantes.
                  </p>
                </div>
              )}
              {!isFirstStage && (
                <Field label="Participantes com vaga direta" hint="Entram nesta fase sem disputar a anterior.">
                  <input type="number" min={0} max={512} value={values.directEntryCount}
                    onChange={(event) => setField(setValues, "directEntryCount", Number(event.target.value))}
                    className={inputClass} />
                </Field>
              )}
            </>
          )}

          {values.formatType === "group_stage" && (
            <>
              <Field label="Quantidade de grupos">
                <input
                  type="number"
                  min={1}
                  max={32}
                  value={values.groupCount}
                  onChange={(event) => setField(setValues, "groupCount", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
              <Field label="Distribuição">
                <select
                  value={values.distribution}
                  onChange={(event) =>
                    setField(setValues, "distribution", event.target.value as PhaseFormValues["distribution"])
                  }
                  className={inputClass}
                >
                  <option value="seeded">Por cabeça de chave</option>
                  <option value="random">Sorteio aleatório</option>
                  <option value="serpentine">Serpentina</option>
                  <option value="pots">Por potes</option>
                  <option value="manual">Manual</option>
                </select>
              </Field>
              <Field label="Comparação entre grupos desiguais">
                <select
                  value={values.unequalComparison}
                  onChange={(event) =>
                    setField(setValues, "unequalComparison", event.target.value as PhaseFormValues["unequalComparison"])
                  }
                  className={inputClass}
                >
                  <option value="win_rate">Percentual de aproveitamento</option>
                  <option value="points_per_match">Pontos por partida</option>
                  <option value="average_goal_diff">Saldo médio</option>
                  <option value="ignore_last">Ignorar resultado contra o último</option>
                  <option value="disabled">Não comparar</option>
                  <option value="manual">Resolver manualmente</option>
                </select>
              </Field>
              <Field
                label="Partidas contra cada adversário"
                hint="Dentro do grupo: 1 = uma vez; 2 = ida e volta; 3 ou mais = novos encontros."
              >
                <input
                  type="number"
                  inputMode="numeric"
                  min={MIN_MATCHES_PER_OPPONENT}
                  max={MAX_MATCHES_PER_OPPONENT}
                  value={values.cycles}
                  onChange={(event) => {
                    const cycles = Number(event.target.value);
                    setValues((current) => ({
                      ...current,
                      cycles,
                      doubleRound: cycles === 2,
                    }));
                  }}
                  className={inputClass}
                />
              </Field>
              {/*
                "Classificados por grupo" e "Melhores restantes" não são mais
                perguntados: as rotas desta fase já dizem quem passa, e
                perguntar de novo deixava responder duas coisas diferentes
                ("1º e 2º" são 2 pessoas; "2 por grupo" em 2 grupos são 4).

                O resumo só aparece quando as faixas não conseguem se descrever
                em termos de grupo — quando conseguem, elas próprias já dizem
                "os 2 primeiros de cada grupo" e repetir aqui seria eco.
              */}
              {!faixasFalamDeGrupos && (
                <p className="rounded-lg border border-border-default bg-background-tertiary/40 px-3 py-2 text-sm text-text-secondary">
                  {descreverVagasDeGrupos(vagasQueAvancam(rotasDaFase), values.groupCount)}
                </p>
              )}
            </>
          )}

          {values.formatType === "swiss" && (
            <>
              <p className="rounded-lg border border-brand-cyan/30 bg-brand-cyan/5 px-3 py-2 text-xs text-text-secondary sm:col-span-2">
                Os pareamentos são sempre individuais: um jogador contra outro, como no xadrez.
                Duplas e equipes não são geradas neste formato.
              </p>
              <Field label="Quantidade de rodadas">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={values.swissRounds}
                  onChange={(event) => setField(setValues, "swissRounds", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
              <Field label="Pontos por folga">
                <input
                  type="number"
                  value={values.pointsBye}
                  onChange={(event) => setField(setValues, "pointsBye", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
              <Field label="Primeira rodada">
                <select
                  value={values.swissFirstRound}
                  onChange={(event) => setField(setValues, "swissFirstRound", event.target.value as PhaseFormValues["swissFirstRound"])}
                  className={inputClass}
                >
                  <option value="split">Metade superior contra inferior</option>
                  <option value="seeded">Por cabeça de chave</option>
                  <option value="random">Sorteio aleatório</option>
                  <option value="manual">Manual após as inscrições</option>
                </select>
              </Field>
              <Field label="Buchholz cortado">
                <select
                  value={values.buchholzCutMode}
                  onChange={(event) => setField(setValues, "buchholzCutMode", event.target.value as "lowest" | "highest")}
                  className={inputClass}
                >
                  <option value="lowest">Remover o pior adversário</option>
                  <option value="highest">Remover o melhor adversário</option>
                </select>
              </Field>
              <div className="sm:col-span-2">
                <p className="text-sm font-semibold text-text-primary">Critérios de desempate, em ordem</p>
                <p className="mt-1 text-xs text-text-muted">
                  Buchholz soma os pontos dos adversários. Sonneborn-Berger valoriza resultados contra adversários de boa campanha.
                </p>
                <div className="mt-3 space-y-2">
                  {SWISS_TIEBREAK_OPTIONS.map((option) => {
                    const position = values.swissTiebreakers.indexOf(option.value);
                    const enabled = position >= 0;
                    return (
                      <div key={option.value} className="flex items-center gap-2 rounded-lg border border-border-default p-2 text-sm">
                        <label className="flex flex-1 items-center gap-2 text-text-secondary">
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(event) => setField(
                              setValues,
                              "swissTiebreakers",
                              event.target.checked
                                ? [...values.swissTiebreakers, option.value]
                                : values.swissTiebreakers.filter((item) => item !== option.value)
                            )}
                          />
                          {enabled ? `${position + 1}. ` : ""}{option.label}
                        </label>
                        {enabled && (
                          <>
                            <button type="button" disabled={position === 0}
                              onClick={() => setValues((current) => {
                                const items = [...current.swissTiebreakers];
                                [items[position - 1], items[position]] = [items[position], items[position - 1]];
                                return { ...current, swissTiebreakers: items };
                              })}
                              className="px-2 text-brand-cyan disabled:opacity-30" aria-label={`Subir ${option.label}`}>↑</button>
                            <button type="button" disabled={position === values.swissTiebreakers.length - 1}
                              onClick={() => setValues((current) => {
                                const items = [...current.swissTiebreakers];
                                [items[position], items[position + 1]] = [items[position + 1], items[position]];
                                return { ...current, swissTiebreakers: items };
                              })}
                              className="px-2 text-brand-cyan disabled:opacity-30" aria-label={`Descer ${option.label}`}>↓</button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {(values.formatType === "round_robin" || values.formatType === "fixed_doubles" || values.formatType === "group_stage") && (
            <OrderedCriteria
              title="Critérios de desempate, em ordem"
              options={TABLE_TIEBREAK_OPTIONS}
              selected={values.tiebreakers}
              onChange={(items) => setField(setValues, "tiebreakers", items)}
            />
          )}

          {values.formatType === "round_robin_doubles" && (
            <OrderedCriteria
              title="Critérios da classificação individual, em ordem"
              options={DOUBLES_TIEBREAK_OPTIONS}
              selected={values.doublesTiebreakers}
              onChange={(items) => setField(setValues, "doublesTiebreakers", items)}
            />
          )}

          {usesPoints && (
            <>
              <Field label="Pontos por vitória">
                <input
                  type="number"
                  value={values.pointsWin}
                  onChange={(event) => setField(setValues, "pointsWin", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
              <Field label="Pontos por empate">
                <input type="number" value={values.pointsDraw}
                  onChange={(event) => setField(setValues, "pointsDraw", Number(event.target.value))}
                  className={inputClass} />
              </Field>
              <Field label="Pontos por derrota">
                <input type="number" value={values.pointsLoss}
                  onChange={(event) => setField(setValues, "pointsLoss", Number(event.target.value))}
                  className={inputClass} />
              </Field>
              <Field label="Pontos por W.O.">
                <input type="number" value={values.pointsWo}
                  onChange={(event) => setField(setValues, "pointsWo", Number(event.target.value))}
                  className={inputClass} />
              </Field>
            </>
          )}
          <Field label="Limite de tempo por partida (minutos; 0 = sem limite)">
            <input type="number" min={0} max={1440} value={values.timeLimitMinutes}
              onChange={(event) => setField(setValues, "timeLimitMinutes", Number(event.target.value))}
              className={inputClass} />
          </Field>
          <Field label="Placar do vencedor por W.O.">
            <input type="number" min={0} value={values.woWinnerScore}
              onChange={(event) => setField(setValues, "woWinnerScore", Number(event.target.value))}
              className={inputClass} />
          </Field>
          <Field label="Placar do perdedor por W.O.">
            <input type="number" min={0} value={values.woLoserScore}
              onChange={(event) => setField(setValues, "woLoserScore", Number(event.target.value))}
              className={inputClass} />
          </Field>
        </div>

        <div className="mt-4 space-y-3 rounded-lg border border-border-default bg-surface-secondary p-3">
          {values.formatType === "fixed_doubles" && (
            <label className="flex items-start gap-2 text-sm text-text-secondary">
              <input
                type="checkbox"
                className="mt-1"
                checked={values.individualStandings}
                onChange={(event) => setField(setValues, "individualStandings", event.target.checked)}
              />
              Mostrar também a classificação individual dos integrantes
            </label>
          )}
          {values.formatType === "round_robin_doubles" && (
            <label className="flex items-start gap-2 text-sm text-text-secondary">
              <input type="checkbox" className="mt-1" checked={values.oneVsOneTiebreak}
                onChange={(event) => setField(setValues, "oneVsOneTiebreak", event.target.checked)} />
              Em jogos exclusivamente 1x1, realizar dois confrontos e um desempate com representante quando necessário
            </label>
          )}
          {(values.formatType === "round_robin_doubles" || values.formatType === "group_stage" || values.formatType === "swiss" || values.formatType === "round_robin" || values.formatType === "fixed_doubles") && (
            <label className="flex items-start gap-2 text-sm text-text-secondary">
              <input
                type="checkbox"
                className="mt-1"
                checked={values.allowDraw}
                onChange={(event) => setField(setValues, "allowDraw", event.target.checked)}
              />
              Permitir empate
            </label>
          )}
          {values.formatType === "double_elimination" && (
            <label className="flex items-start gap-2 text-sm text-text-secondary">
              <input
                type="checkbox"
                className="mt-1"
                checked={values.allowGrandFinalReset}
                onChange={(event) =>
                  setField(setValues, "allowGrandFinalReset", event.target.checked)
                }
              />
              Permitir partida extra na grande final
            </label>
          )}
        </div>

        {error && (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button type="submit" loading={saving}>Salvar fase</Button>
          <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  );
}
