"use client";

import { GameSelectionConfigEditor } from "@/components/tournament/game-selection-config-editor";
import { Collapsible } from "@/components/ui/collapsible";
import { Field, inputClass } from "@/components/ui";
import {
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
  type RoundRobinTiebreak,
} from "@/lib/formats/roundRobin/types";
import type { DoublesTiebreak } from "@/lib/formats/roundRobinDoubles/standings";
import type { SwissTiebreak } from "@/lib/formats/swiss/types";
import { minimumBestOfForGameSelection } from "@/lib/games/selection";
import type { PhaseDraft } from "@/lib/tournament-builder/draft";

const TABLE_TIEBREAK_OPTIONS: { value: RoundRobinTiebreak; label: string }[] = [
  { value: "points", label: "Pontos" },
  { value: "wins", label: "Número de vitórias" },
  { value: "head_to_head", label: "Confronto direto" },
  { value: "goal_diff", label: "Saldo" },
  { value: "score_for", label: "Pontos feitos" },
  { value: "score_against", label: "Pontos sofridos" },
  { value: "win_rate", label: "Aproveitamento" },
  { value: "fewest_losses", label: "Menor número de derrotas" },
  { value: "tiebreak_match", label: "Partida de desempate" },
  { value: "manual", label: "Escolha manual" },
];

const DOUBLES_TIEBREAK_OPTIONS: { value: DoublesTiebreak; label: string }[] = [
  ...TABLE_TIEBREAK_OPTIONS,
  { value: "partners", label: "Parceiros diferentes" },
];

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

function CriteriaEditor<T extends string>({
  options,
  selected,
  onChange,
}: {
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (items: T[]) => void;
}) {
  return (
    <div className="space-y-2">
      {options.map((option) => {
        const position = selected.indexOf(option.value);
        const enabled = position >= 0;
        return (
          <div
            key={option.value}
            className="flex min-h-12 items-center gap-2 rounded-lg border border-border-default p-2 text-sm"
          >
            <label className="flex min-h-10 flex-1 cursor-pointer items-center gap-3 text-text-secondary">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-brand-cyan"
                checked={enabled}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, option.value]
                      : selected.filter((item) => item !== option.value)
                  )
                }
              />
              <span>{enabled ? `${position + 1}. ` : ""}{option.label}</span>
            </label>
            {enabled && (
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  disabled={position === 0}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-default text-brand-cyan disabled:opacity-30"
                  aria-label={`Subir ${option.label}`}
                  onClick={() => {
                    const items = [...selected];
                    [items[position - 1], items[position]] = [items[position], items[position - 1]];
                    onChange(items);
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={position === selected.length - 1}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-border-default text-brand-cyan disabled:opacity-30"
                  aria-label={`Descer ${option.label}`}
                  onClick={() => {
                    const items = [...selected];
                    [items[position], items[position + 1]] = [items[position + 1], items[position]];
                    onChange(items);
                  }}
                >
                  ↓
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PhaseRulesEditor({
  phase,
  phaseIndex,
  onChange,
}: {
  phase: PhaseDraft;
  phaseIndex: number;
  onChange: (patch: Partial<PhaseDraft>) => void;
}) {
  const usesPoints = [
    "round_robin_doubles",
    "fixed_doubles",
    "round_robin",
    "group_stage",
    "swiss",
  ].includes(phase.formatType);
  const isElimination =
    phase.formatType === "single_elimination" || phase.formatType === "double_elimination";

  return (
    <div className="flex flex-col gap-4">
      <GameSelectionConfigEditor
        value={phase.gameSelection}
        onChange={(gameSelection) => {
          const mainMinimum = minimumBestOfForGameSelection(
            gameSelection.mode,
            gameSelection.specialtyRounds
          );
          const finalMinimum = minimumBestOfForGameSelection(
            gameSelection.finalMode ?? gameSelection.mode,
            gameSelection.specialtyRounds
          );
          onChange({
            gameSelection,
            ...(isElimination
              ? {
                  bestOf: Math.max(phase.bestOf, mainMinimum),
                  semifinalBestOf: Math.max(phase.semifinalBestOf, mainMinimum),
                  finalBestOf: Math.max(phase.finalBestOf, finalMinimum),
                }
              : {}),
          });
        }}
        showFinalOverride={isElimination}
        allowHomeChoice={usesPoints}
      />

      {phase.formatType === "round_robin_doubles" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vetos por jogador">
            <input
              type="number"
              min={0}
              value={phase.vetoesPerPlayer}
              onChange={(event) => onChange({ vetoesPerPlayer: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
          <Field label="Máximo de parceiros" hint="0 permite todos.">
            <input
              type="number"
              min={0}
              value={phase.maxPartners}
              onChange={(event) => onChange({ maxPartners: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
          <Field label="Intervalo mínimo entre jogos">
            <input
              type="number"
              min={0}
              value={phase.minimumRestRounds}
              onChange={(event) => onChange({ minimumRestRounds: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
          <Field label="Máximo de jogos consecutivos" hint="0 significa sem limite.">
            <input
              type="number"
              min={0}
              value={phase.maxConsecutiveMatches}
              onChange={(event) => onChange({ maxConsecutiveMatches: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
          <label className="flex min-h-12 items-start gap-3 rounded-lg border border-border-default p-3 text-sm text-text-secondary sm:col-span-2">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 accent-brand-cyan"
              checked={phase.oneVsOneTiebreak}
              onChange={(event) => onChange({ oneVsOneTiebreak: event.target.checked })}
            />
            Usar melhor de 3 com representantes quando um jogo 1x1 receber uma partida de duplas.
          </label>
        </div>
      )}

      {phase.formatType === "group_stage" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Distribuição nos grupos">
            <select
              value={phase.distribution}
              onChange={(event) =>
                onChange({ distribution: event.target.value as PhaseDraft["distribution"] })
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
              value={phase.unequalComparison}
              onChange={(event) =>
                onChange({
                  unequalComparison: event.target.value as PhaseDraft["unequalComparison"],
                })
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
              value={phase.cycles}
              onChange={(event) => {
                const cycles = Number(event.target.value);
                onChange({ cycles, doubleRound: cycles === 2 });
              }}
              className={inputClass}
            />
          </Field>
        </div>
      )}

      {(phase.formatType === "round_robin" || phase.formatType === "fixed_doubles") && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={phase.formatType === "fixed_doubles"
              ? "Partidas contra cada dupla"
              : "Partidas contra cada adversário"}
            hint="1 = uma vez; 2 = ida e volta; use até 20 encontros."
          >
            <input
              type="number"
              inputMode="numeric"
              min={MIN_MATCHES_PER_OPPONENT}
              max={MAX_MATCHES_PER_OPPONENT}
              value={phase.cycles}
              onChange={(event) => onChange({ cycles: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
          {phase.formatType === "fixed_doubles" && (
            <Field label="Formação das duplas">
              <select
                value={phase.fixedFormation}
                onChange={(event) =>
                  onChange({ fixedFormation: event.target.value as PhaseDraft["fixedFormation"] })
                }
                className={inputClass}
              >
                <option value="manual">Manual</option>
                <option value="random">Sorteio</option>
                <option value="seeded">Por cabeça de chave</option>
              </select>
            </Field>
          )}
          {phase.formatType === "fixed_doubles" && (
            <label className="flex min-h-12 items-center gap-3 rounded-lg border border-border-default p-3 text-sm text-text-secondary sm:col-span-2">
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand-cyan"
                checked={phase.individualStandings}
                onChange={(event) => onChange({ individualStandings: event.target.checked })}
              />
              Mostrar também a classificação individual
            </label>
          )}
        </div>
      )}

      {phase.formatType === "swiss" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Número de rodadas">
            <input
              type="number"
              min={1}
              max={30}
              value={phase.swissRounds}
              onChange={(event) => onChange({ swissRounds: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
          <Field label="Primeira rodada">
            <select
              value={phase.swissFirstRound}
              onChange={(event) =>
                onChange({ swissFirstRound: event.target.value as PhaseDraft["swissFirstRound"] })
              }
              className={inputClass}
            >
              <option value="split">Metade superior contra inferior</option>
              <option value="seeded">Por cabeça de chave</option>
              <option value="random">Sorteio aleatório</option>
              <option value="manual">Manual após inscrições</option>
            </select>
          </Field>
          <Field label="Buchholz cortado">
            <select
              value={phase.buchholzCutMode}
              onChange={(event) =>
                onChange({ buchholzCutMode: event.target.value as "lowest" | "highest" })
              }
              className={inputClass}
            >
              <option value="lowest">Remover o pior adversário</option>
              <option value="highest">Remover o melhor adversário</option>
            </select>
          </Field>
          <Field label="Pontos por folga">
            <input
              type="number"
              value={phase.pointsBye}
              onChange={(event) => onChange({ pointsBye: Number(event.target.value) })}
              className={inputClass}
            />
          </Field>
        </div>
      )}

      {isElimination && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Confrontos">
            <BestOfSelect
              value={phase.bestOf}
              onChange={(bestOf) => onChange({ bestOf })}
            />
          </Field>
          <Field label="Semifinais">
            <BestOfSelect
              value={phase.semifinalBestOf}
              onChange={(semifinalBestOf) => onChange({ semifinalBestOf })}
            />
          </Field>
          <Field label="Final">
            <BestOfSelect
              value={phase.finalBestOf}
              onChange={(finalBestOf) => onChange({ finalBestOf })}
            />
          </Field>
          <Field label="Distribuição na chave">
            <select
              value={phase.eliminationDistribution}
              onChange={(event) =>
                onChange({
                  eliminationDistribution: event.target.value as PhaseDraft["eliminationDistribution"],
                })
              }
              className={inputClass}
            >
              <option value="seeded">Por cabeça de chave</option>
              <option value="ranking">Classificação anterior</option>
              <option value="best_vs_worst">Melhor contra pior</option>
              <option value="random">Sorteio aleatório</option>
              <option value="pots">Por potes</option>
              <option value="manual">Manual</option>
            </select>
          </Field>
          <Field label="Distribuição das folgas">
            <select
              value={phase.byeAssignment}
              onChange={(event) =>
                onChange({ byeAssignment: event.target.value as PhaseDraft["byeAssignment"] })
              }
              className={inputClass}
            >
              <option value="best_ranked">Melhores classificados</option>
              <option value="random">Sorteio</option>
              <option value="manual">Escolha manual</option>
            </select>
          </Field>
          {phaseIndex > 0 && (
            <Field label="Vagas diretas" hint="Entram nesta fase sem disputar a anterior.">
              <input
                type="number"
                min={0}
                value={phase.directEntryCount}
                onChange={(event) => onChange({ directEntryCount: Number(event.target.value) })}
                className={inputClass}
              />
            </Field>
          )}
          {phase.formatType === "single_elimination" && (
            <div className="rounded-xl border border-brand-cyan/30 bg-brand-cyan/5 p-3 sm:col-span-2">
              <p className="text-sm font-semibold text-text-primary">Disputa de terceiro lugar ativa</p>
              <p className="mt-1 text-xs leading-5 text-text-secondary">
                Os dois participantes derrotados nas semifinais disputam o terceiro lugar. A partida é criada automaticamente quando houver pelo menos quatro participantes.
              </p>
            </div>
          )}
          {phase.formatType === "double_elimination" && (
            <label className="flex min-h-12 items-center gap-3 rounded-lg border border-border-default p-3 text-sm text-text-secondary sm:col-span-2">
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand-cyan"
                checked={phase.allowGrandFinalReset}
                onChange={(event) => onChange({ allowGrandFinalReset: event.target.checked })}
              />
              Permitir partida extra na grande final
            </label>
          )}
        </div>
      )}

      {usesPoints && (
        <Collapsible title="Pontuação" hint="Vitória 3 · empate 1 · derrota 0">
          <div className="grid gap-3 sm:grid-cols-4">
            <NumberField label="Vitória" value={phase.pointsPerWin} onChange={(pointsPerWin) => onChange({ pointsPerWin })} />
            <NumberField label="Empate" value={phase.pointsDraw} onChange={(pointsDraw) => onChange({ pointsDraw })} />
            <NumberField label="Derrota" value={phase.pointsLoss} onChange={(pointsLoss) => onChange({ pointsLoss })} />
            <NumberField label="W.O." value={phase.pointsWo} onChange={(pointsWo) => onChange({ pointsWo })} />
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm text-text-secondary">
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand-cyan"
              checked={phase.allowDraw}
              onChange={(event) => onChange({ allowDraw: event.target.checked })}
            />
            Permitir empate
          </label>
        </Collapsible>
      )}

      <Collapsible title="Tempo e W.O." hint="Sem limite · W.O. vence por 1 × 0">
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField
            label="Limite (minutos)"
            min={0}
            value={phase.timeLimitMinutes}
            onChange={(timeLimitMinutes) => onChange({ timeLimitMinutes })}
          />
          <NumberField
            label="Placar do vencedor"
            min={0}
            value={phase.woWinnerScore}
            onChange={(woWinnerScore) => onChange({ woWinnerScore })}
          />
          <NumberField
            label="Placar do perdedor"
            min={0}
            value={phase.woLoserScore}
            onChange={(woLoserScore) => onChange({ woLoserScore })}
          />
        </div>
      </Collapsible>

      {(phase.formatType === "round_robin" ||
        phase.formatType === "fixed_doubles" ||
        phase.formatType === "group_stage") && (
        <Collapsible title="Critérios de desempate" hint="Pontos · vitórias · confronto direto">
          <CriteriaEditor
            options={TABLE_TIEBREAK_OPTIONS}
            selected={phase.tiebreakers}
            onChange={(tiebreakers) => onChange({ tiebreakers })}
          />
        </Collapsible>
      )}

      {phase.formatType === "round_robin_doubles" && (
        <Collapsible title="Critérios de desempate" hint="Pontos · vitórias · parceiros">
          <CriteriaEditor
            options={DOUBLES_TIEBREAK_OPTIONS}
            selected={phase.doublesTiebreakers}
            onChange={(doublesTiebreakers) => onChange({ doublesTiebreakers })}
          />
        </Collapsible>
      )}

      {phase.formatType === "swiss" && (
        <Collapsible title="Critérios de desempate" hint="Pontos · Buchholz · Sonneborn-Berger">
          <CriteriaEditor
            options={SWISS_TIEBREAK_OPTIONS}
            selected={phase.swissTiebreakers}
            onChange={(swissTiebreakers) => onChange({ swissTiebreakers })}
          />
        </Collapsible>
      )}
    </div>
  );
}

function BestOfSelect({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      className={inputClass}
    >
      <option value={1}>Partida única</option>
      <option value={3}>Melhor de 3</option>
      <option value={5}>Melhor de 5</option>
      <option value={7}>Melhor de 7</option>
    </select>
  );
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className={inputClass}
      />
    </Field>
  );
}
