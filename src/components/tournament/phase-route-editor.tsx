"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Card, Field, inputClass } from "@/components/ui";
import type { RouteRow } from "@/lib/routing/db";
import {
  buildRouteWriteFields,
  emptyRouteFormValues,
  routeRowToFormValues,
  type RouteFormValues,
  type RouteWriteFields,
} from "@/lib/routing/form";
import type { SituacaoRota, TipoRota } from "@/lib/routing/types";

export type RouteDestinationOption = { value: string; label: string };
export type RouteParticipantOption = { value: string; label: string };

const SITUACOES_FORM: { value: SituacaoRota; label: string }[] = [
  { value: "classificado", label: "Classificado" },
  { value: "classificacao_direta", label: "Classificação direta" },
  { value: "repescagem", label: "Repescagem" },
  { value: "eliminado", label: "Eliminado" },
  { value: "campeao", label: "Campeão" },
  { value: "vice_campeao", label: "Vice-campeão" },
  { value: "terceiro_lugar", label: "Terceiro lugar" },
];

const TIPOS_FORM: { value: TipoRota; label: string }[] = [
  { value: "faixa_de_posicoes", label: "Faixa de posições" },
  { value: "posicao_exata", label: "Posição exata" },
  { value: "melhores_gerais", label: "Melhores da classificação" },
  { value: "melhores_por_grupo", label: "Melhores de cada grupo" },
  { value: "melhores_terceiros", label: "Melhores terceiros colocados" },
  { value: "melhores_quartos", label: "Melhores quartos colocados" },
  { value: "melhores_nao_classificados", label: "Melhores ainda não classificados" },
  { value: "campeao_da_fase", label: "Campeão da fase" },
  { value: "vice_da_fase", label: "Vice-campeão da fase" },
  { value: "perdedores_semifinais", label: "Perdedores das semifinais" },
  { value: "vencedores_da_rodada", label: "Vencedores de uma rodada" },
  { value: "perdedores_da_rodada", label: "Perdedores de uma rodada" },
  { value: "selecao_manual", label: "Participantes escolhidos manualmente" },
  { value: "todos_os_ativos", label: "Todos os participantes ativos" },
  { value: "eliminacao", label: "Faixa de eliminação" },
];

function updateValue<K extends keyof RouteFormValues>(
  setter: React.Dispatch<React.SetStateAction<RouteFormValues>>,
  key: K,
  value: RouteFormValues[K]
) {
  setter((current) => ({ ...current, [key]: value }));
}

export function PhaseRouteEditor({
  route,
  destinations,
  nextPriority,
  participants,
  onSave,
  onCancel,
}: {
  route?: RouteRow;
  destinations: RouteDestinationOption[];
  nextPriority: number;
  participants: RouteParticipantOption[];
  onSave: (fields: RouteWriteFields) => Promise<string | null>;
  onCancel: () => void;
}) {
  const destinationOptions =
    route?.destination_phase_id &&
    !destinations.some((destination) => destination.value === route.destination_phase_id)
      ? [
          { value: route.destination_phase_id, label: "Destino atual (revise o fluxo)" },
          ...destinations,
        ]
      : destinations;
  const firstDestination =
    destinationOptions.find((destination) => destination.value)?.value ?? "";
  const [values, setValues] = useState<RouteFormValues>(() =>
    route
      ? routeRowToFormValues(route)
      : emptyRouteFormValues(firstDestination, nextPriority)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const usaFaixa = values.tipo === "faixa_de_posicoes" || values.tipo === "eliminacao";
  const usaPosicao = usaFaixa || values.tipo === "posicao_exata" || values.tipo === "vencedores_da_rodada" || values.tipo === "perdedores_da_rodada";
  const usaLimite = ["melhores_gerais", "melhores_terceiros", "melhores_quartos", "melhores_nao_classificados"].includes(values.tipo);
  const usaPorGrupo = values.tipo === "melhores_por_grupo";

  // Uma rota antiga de tipo mais específico continua editável, mesmo que esse
  // tipo não seja oferecido para novas rotas nesta versão da interface.
  const typeOptions = TIPOS_FORM.some((option) => option.value === values.tipo)
    ? TIPOS_FORM
    : [{ value: values.tipo, label: "Tipo atual" }, ...TIPOS_FORM];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const result = buildRouteWriteFields(values);
    if (!result.ok) {
      setError(result.message);
      return;
    }

    setSaving(true);
    try {
      const saveError = await onSave(result.fields);
      if (saveError) setError(saveError);
    } catch {
      setError("Não foi possível salvar a rota. Verifique a conexão e tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  function changeDestination(destination: string) {
    setValues((current) => ({
      ...current,
      destino: destination,
      situacao: destination === ""
        ? (["campeao", "vice_campeao", "terceiro_lugar"].includes(current.situacao)
            ? current.situacao
            : "eliminado")
        : (["eliminado", "campeao", "vice_campeao", "terceiro_lugar"].includes(current.situacao)
            ? "classificado"
            : current.situacao),
    }));
  }

  function changeSituation(situation: SituacaoRota) {
    const terminal = ["eliminado", "campeao", "vice_campeao", "terceiro_lugar"].includes(situation);
    setValues((current) => ({
      ...current,
      situacao: situation,
      destino: terminal ? "" : current.destino || firstDestination,
    }));
  }

  return (
    <Card className="mt-3 border-brand-cyan/40">
      <form onSubmit={submit}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-text-primary">
              {route ? "Editar rota" : "Nova rota"}
            </h3>
            <p className="mt-1 text-xs text-text-muted">
              Defina quem sai desta fase, a situação e o destino.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nome da rota" hint="Se ficar vazio, o nome será gerado automaticamente.">
            <input
              value={values.nome}
              maxLength={60}
              onChange={(event) => updateValue(setValues, "nome", event.target.value)}
              className={inputClass}
              placeholder="Ex.: Vaga direta para a fase final"
            />
          </Field>

          <Field label="Forma de seleção">
            <select
              value={values.tipo}
              onChange={(event) => updateValue(setValues, "tipo", event.target.value as TipoRota)}
              className={inputClass}
            >
              {typeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          {usaPosicao && (
            <Field label={values.tipo === "posicao_exata" ? "Posição" : ["vencedores_da_rodada", "perdedores_da_rodada"].includes(values.tipo) ? "Rodada" : "Da posição"}>
              <input
                type="number"
                min={1}
                value={values.inicio}
                onChange={(event) => updateValue(setValues, "inicio", Number(event.target.value))}
                className={inputClass}
              />
            </Field>
          )}

          {usaFaixa && (
            <Field label="Até a posição" hint="Vazio significa desta posição em diante.">
              <input
                type="number"
                min={values.inicio}
                value={values.fim}
                onChange={(event) =>
                  updateValue(
                    setValues,
                    "fim",
                    event.target.value === "" ? "" : Number(event.target.value)
                  )
                }
                className={inputClass}
              />
            </Field>
          )}

          {usaLimite && (
            <Field label="Quantidade máxima de participantes">
              <input
                type="number"
                min={1}
                max={512}
                value={values.maximo}
                onChange={(event) =>
                  updateValue(
                    setValues,
                    "maximo",
                    event.target.value === "" ? "" : Number(event.target.value)
                  )
                }
                className={inputClass}
              />
            </Field>
          )}

          {usaPorGrupo && (
            <Field label="Quantidade por grupo">
              <input
                type="number"
                min={1}
                value={values.porGrupo}
                onChange={(event) =>
                  updateValue(
                    setValues,
                    "porGrupo",
                    event.target.value === "" ? "" : Number(event.target.value)
                  )
                }
                className={inputClass}
              />
            </Field>
          )}

          {values.tipo === "selecao_manual" && (
            <fieldset className="sm:col-span-2 rounded-lg border border-border-default p-3">
              <legend className="px-1 text-sm font-semibold text-text-primary">Participantes da rota manual</legend>
              <p className="mb-3 text-xs text-text-muted">A seleção fica registrada na rota e será mostrada para revisão antes da passagem.</p>
              {participants.length === 0 ? (
                <p className="text-sm text-warning">Inscreva os participantes antes de configurar esta seleção.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {participants.map((participant) => (
                    <label key={participant.value} className="flex items-center gap-2 text-sm text-text-secondary">
                      <input type="checkbox" checked={values.participantIds.includes(participant.value)}
                        onChange={(event) => updateValue(setValues, "participantIds", event.target.checked
                          ? [...values.participantIds, participant.value]
                          : values.participantIds.filter((id) => id !== participant.value))} />
                      {participant.label}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}

          <Field label="Destino">
            <select
              value={values.destino}
              onChange={(event) => changeDestination(event.target.value)}
              className={inputClass}
            >
              {destinationOptions.map((destination) => (
                <option key={destination.value || "nenhum"} value={destination.value}>
                  {destination.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Situação após a fase">
            <select
              value={values.situacao}
              onChange={(event) => changeSituation(event.target.value as SituacaoRota)}
              className={inputClass}
            >
              {SITUACOES_FORM.map((situation) => (
                <option key={situation.value} value={situation.value}>
                  {situation.label}
                </option>
              ))}
            </select>
          </Field>

          {/*
            O campo "Prioridade" saiu: a ordem de aplicação é deduzida do que
            cada rota seleciona (vaga direta primeiro, posições em ordem,
            eliminação por último) e renumerada a cada salvamento. Era o último
            lugar onde o organizador respondia de novo o que já tinha declarado.
          */}
        </div>

        <div className="mt-4 grid gap-3 rounded-lg border border-border-default bg-surface-secondary p-3 sm:grid-cols-2">
          <label className="flex items-start gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              className="mt-1"
              checked={values.automatico}
              onChange={(event) => updateValue(setValues, "automatico", event.target.checked)}
            />
            Aplicar automaticamente quando a fase terminar
          </label>
          <label className="flex items-start gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              className="mt-1"
              checked={values.preservarCabeca}
              onChange={(event) =>
                updateValue(setValues, "preservarCabeca", event.target.checked)
              }
            />
            Preservar a ordem de cabeça de chave no destino
          </label>
        </div>

        {error && (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button type="submit" loading={saving}>
            {route ? "Salvar alterações" : "Salvar rota"}
          </Button>
          <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
            Cancelar
          </Button>
        </div>
      </form>
    </Card>
  );
}
