"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, Field, inputClass } from "@/components/ui";
import { descreverFaixa } from "@/lib/routing/ordem";
import { derivarPrioridades } from "@/lib/routing/prioridade";
import type { FaseDoFluxo, Rota } from "@/lib/routing/types";

type RouteOutcome = "classificado" | "repescagem" | "eliminado";

interface RouteDraftForm {
  inicio: number;
  fim: number | "";
  resultado: RouteOutcome;
  destino: string;
}

function routeOutcome(route: Rota): RouteOutcome {
  if (route.situacao === "eliminado" || route.faseDestinoId === null) return "eliminado";
  return route.situacao === "repescagem" ? "repescagem" : "classificado";
}

function nextFreePosition(routes: Rota[]): number {
  for (let position = 1; position <= 512; position += 1) {
    const covered = routes.some((route) => {
      const start = route.posicaoInicial ?? 1;
      const end = route.posicaoFinal ?? Number.POSITIVE_INFINITY;
      return position >= start && position <= end;
    });
    if (!covered) return position;
  }
  return 1;
}

function rangesOverlap(start: number, end: number | null, route: Rota): boolean {
  const otherStart = route.posicaoInicial ?? 1;
  const otherEnd = route.posicaoFinal ?? Number.POSITIVE_INFINITY;
  return start <= otherEnd && otherStart <= (end ?? Number.POSITIVE_INFINITY);
}

export function DraftPhaseRoutesEditor({
  fases,
  rotas,
  onChange,
  sourcePhaseId,
  embedded = false,
}: {
  fases: FaseDoFluxo[];
  rotas: Rota[];
  onChange: (routes: Rota[]) => void;
  sourcePhaseId?: string;
  embedded?: boolean;
}) {
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [form, setForm] = useState<RouteDraftForm | null>(null);
  const [error, setError] = useState("");
  const names = useMemo(() => new Map(fases.map((phase) => [phase.id, phase.nome])), [fases]);
  const visiblePhases = sourcePhaseId
    ? fases.filter((phase) => phase.id === sourcePhaseId)
    : fases;

  function cancelEditing() {
    setSourceId(null);
    setRouteId(null);
    setForm(null);
    setError("");
  }

  function startAdding(phaseId: string) {
    const phaseRoutes = rotas.filter((route) => route.faseOrigemId === phaseId);
    const firstDestination = fases.find((phase) => phase.id !== phaseId)?.id ?? "";
    const start = nextFreePosition(phaseRoutes);
    setSourceId(phaseId);
    setRouteId(null);
    setForm({
      inicio: start,
      fim: start,
      resultado: firstDestination ? "classificado" : "eliminado",
      destino: firstDestination,
    });
    setError("");
  }

  function startEditing(route: Rota) {
    setSourceId(route.faseOrigemId);
    setRouteId(route.id);
    setForm({
      inicio: route.posicaoInicial ?? 1,
      fim: route.posicaoFinal ?? "",
      resultado: routeOutcome(route),
      destino: route.faseDestinoId ?? "",
    });
    setError("");
  }

  function saveRoute() {
    if (!sourceId || !form) return;
    const start = Math.trunc(Number(form.inicio));
    const end = form.fim === "" ? null : Math.trunc(Number(form.fim));
    const destination = form.resultado === "eliminado" ? null : form.destino;

    if (!Number.isFinite(start) || start < 1 || start > 512) {
      setError("Informe uma posição inicial entre 1 e 512.");
      return;
    }
    if (end !== null && (!Number.isFinite(end) || end < start || end > 512)) {
      setError("A posição final deve ser igual ou maior que a inicial, até 512.");
      return;
    }
    if (form.resultado !== "eliminado" && !destination) {
      setError("Escolha a fase para onde os participantes irão.");
      return;
    }
    if (destination === sourceId) {
      setError("Uma fase não pode enviar participantes para ela mesma.");
      return;
    }

    const siblings = rotas.filter((route) => route.faseOrigemId === sourceId && route.id !== routeId);
    if (siblings.some((route) => rangesOverlap(start, end, route))) {
      setError("Essa faixa se sobrepõe a outra faixa da mesma fase. Ajuste ou exclua a faixa existente.");
      return;
    }

    const current = routeId ? rotas.find((route) => route.id === routeId) : undefined;
    const automaticName = end === null
      ? `${start}º em diante`
      : start === end
        ? `${start}º colocado`
        : `${start}º ao ${end}º`;
    const nextRoute: Rota = {
      id: current?.id ?? `rota-previa-${crypto.randomUUID()}`,
      faseOrigemId: sourceId,
      faseDestinoId: destination,
      nome: automaticName,
      tipo: form.resultado === "eliminado" ? "eliminacao" : "faixa_de_posicoes",
      posicaoInicial: start,
      posicaoFinal: end,
      situacao: form.resultado,
      maximo: null,
      prioridade: 0, // renumerada logo abaixo, junto com as irmãs
      porGrupo: null,
      automatic: true,
      preserveSeed: true,
    };

    // A ordem de aplicação sai da própria faixa: renumeramos a fase inteira a
    // cada mudança, em vez de perguntar (ou adivinhar) um número.
    const conjunto = current
      ? rotas.map((route) => route.id === current.id ? nextRoute : route)
      : [...rotas, nextRoute];
    const prioridades = derivarPrioridades(conjunto.filter((route) => route.faseOrigemId === sourceId));
    onChange(conjunto.map((route) =>
      prioridades.has(route.id) ? { ...route, prioridade: prioridades.get(route.id)! } : route
    ));
    cancelEditing();
  }

  function deleteRoute(id: string) {
    onChange(rotas.filter((route) => route.id !== id));
    if (routeId === id) cancelEditing();
  }

  const editor = (
      <div className={embedded ? "flex flex-col gap-3" : "mt-4 flex flex-col gap-4"}>
        {visiblePhases.map((phase) => {
          const phaseIndex = fases.findIndex((item) => item.id === phase.id);
          const phaseRoutes = rotas
            .filter((route) => route.faseOrigemId === phase.id)
            .sort((a, b) => a.prioridade - b.prioridade);
          const editingThisPhase = sourceId === phase.id && form !== null;

          return (
            <section
              key={phase.id}
              className={embedded ? "" : "rounded-xl border border-border-default bg-background-tertiary/40 p-3"}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!embedded && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                      {phaseIndex + 1}ª fase
                    </p>
                    <h3 className="font-semibold text-text-primary">{phase.nome}</h3>
                  </div>
                )}
                {!editingThisPhase && (
                  <Button
                    type="button"
                    variant="secondary"
                    className={embedded ? "w-full" : ""}
                    onClick={() => startAdding(phase.id)}
                  >
                    + Adicionar faixa
                  </Button>
                )}
              </div>

              {phaseRoutes.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-border-default px-3 py-3 text-sm text-text-muted">
                  Nenhuma faixa sai desta fase. Se ela encerrar o fluxo, será tratada como a fase final.
                </p>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {phaseRoutes.map((route) => {
                    const outcome = routeOutcome(route);
                    return (
                      <li key={route.id} className="rounded-lg border border-border-default bg-surface-primary p-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-text-primary">
                                {descreverFaixa(route, phase.grupos)}
                              </span>
                              <Badge tone={outcome === "eliminado" ? "danger" : outcome === "repescagem" ? "purple" : "cyan"}>
                                {outcome === "eliminado" ? "Eliminado" : outcome === "repescagem" ? "Repescagem" : "Classificado"}
                              </Badge>
                            </div>
                            <p className="mt-1 text-sm text-text-secondary">
                              {route.faseDestinoId
                                ? `Vai para ${names.get(route.faseDestinoId) ?? "fase desconhecida"}`
                                : "Sai do torneio"}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <Button type="button" variant="secondary" className="flex-1 sm:flex-none" onClick={() => startEditing(route)}>
                              Editar
                            </Button>
                            <Button type="button" variant="danger" className="flex-1 sm:flex-none" onClick={() => deleteRoute(route.id)}>
                              Excluir
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {editingThisPhase && (
                <div className="mt-3 rounded-lg border border-brand-cyan/40 bg-surface-primary p-3">
                  <h4 className="font-semibold text-text-primary">
                    {routeId ? "Editar faixa" : "Nova faixa"}
                  </h4>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label="Da posição">
                      <input
                        type="number"
                        min={1}
                        max={512}
                        value={form.inicio}
                        onChange={(event) => setForm({ ...form, inicio: Number(event.target.value) })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Até a posição" hint="Deixe vazio para 'em diante'.">
                      <input
                        type="number"
                        min={form.inicio}
                        max={512}
                        value={form.fim}
                        onChange={(event) => setForm({
                          ...form,
                          fim: event.target.value === "" ? "" : Number(event.target.value),
                        })}
                        className={inputClass}
                      />
                    </Field>
                    <Field label="O que acontece">
                      <select
                        value={form.resultado}
                        onChange={(event) => {
                          const result = event.target.value as RouteOutcome;
                          const firstDestination = fases.find((item) => item.id !== phase.id)?.id ?? "";
                          setForm({
                            ...form,
                            resultado: result,
                            destino: result === "eliminado" ? "" : form.destino || firstDestination,
                          });
                        }}
                        className={inputClass}
                      >
                        <option value="classificado">Avança para outra fase</option>
                        <option value="repescagem">Vai para repescagem</option>
                        <option value="eliminado">É eliminado</option>
                      </select>
                    </Field>
                    {form.resultado !== "eliminado" && (
                      <Field label="Fase de destino">
                        <select
                          value={form.destino}
                          onChange={(event) => setForm({ ...form, destino: event.target.value })}
                          className={inputClass}
                        >
                          <option value="">Escolha a fase</option>
                          {fases.filter((item) => item.id !== phase.id).map((item) => (
                            <option key={item.id} value={item.id}>{item.nome}</option>
                          ))}
                        </select>
                      </Field>
                    )}
                  </div>

                  {error && <div className="mt-3"><Alert>{error}</Alert></div>}

                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <Button type="button" onClick={saveRoute}>Salvar faixa</Button>
                    <Button type="button" variant="secondary" onClick={cancelEditing}>Cancelar</Button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
  );

  if (embedded) {
    return (
      <div className="rounded-lg border border-brand-cyan/30 bg-background-tertiary/40 p-3">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-text-primary">
            Destino das posições ao terminar esta fase
          </h3>
          <p className="mt-1 text-xs text-text-muted">
            Configure quem avança, vai para a repescagem ou é eliminado.
          </p>
        </div>
        {editor}
      </div>
    );
  }

  return (
    <Card className="border-brand-cyan/40">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-base font-bold text-text-primary">
          Destino de cada posição
        </h2>
        <p className="text-sm text-text-secondary">
          Defina o que acontece com cada faixa ao terminar uma fase. A ordem do torneio será
          recalculada automaticamente.
        </p>
      </div>
      {editor}
    </Card>
  );
}
