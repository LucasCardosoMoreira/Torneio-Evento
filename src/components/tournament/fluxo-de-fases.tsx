"use client";

import { useMemo } from "react";
import { Badge, Card } from "@/components/ui";
import { ordemDeExecucao, explicarOrdem, descreverFaixa } from "@/lib/routing/ordem";
import { preverParticipantes, validarFluxo } from "@/lib/routing/validate";
import type { FaseDoFluxo, Rota, SituacaoRota } from "@/lib/routing/types";

const SITUACAO_TOM: Record<SituacaoRota, "cyan" | "purple" | "danger" | "gold" | "neutral"> = {
  classificacao_direta: "cyan",
  classificado: "cyan",
  repescagem: "purple",
  eliminado: "danger",
  campeao: "gold",
  vice_campeao: "gold",
  terceiro_lugar: "gold",
  aguardando: "neutral",
};

/**
 * Mostra o fluxo do torneio inteiro: quem vai para onde e, principalmente, em
 * que ordem as fases acontecem.
 *
 * A ordem NÃO é a numeração das fases — ela é deduzida das rotas. Se a Fase 2
 * recebe o vencedor da Fase 4, a Fase 4 acontece antes. O organizador declara
 * os destinos e o sistema resolve a sequência; esta tela existe para ele ver
 * que a conclusão do sistema bate com a intenção dele antes de gerar nada.
 */
export function FluxoDeFases({
  fases,
  rotas,
  participantesIniciais,
}: {
  fases: FaseDoFluxo[];
  rotas: Rota[];
  participantesIniciais: number | null;
}) {
  const { ordem, emCiclo } = useMemo(() => ordemDeExecucao(fases, rotas), [fases, rotas]);
  const explicacao = useMemo(() => explicarOrdem(fases, rotas), [fases, rotas]);
  const previsto = useMemo(
    () => participantesIniciais === null ? new Map<string, number>() : preverParticipantes(fases, rotas, participantesIniciais),
    [fases, rotas, participantesIniciais]
  );
  const problemas = useMemo(
    () => validarFluxo(fases, rotas, participantesIniciais ?? 0),
    [fases, rotas, participantesIniciais]
  );

  const nomePorId = useMemo(
    () => Object.fromEntries(fases.map((f) => [f.id, f.nome])),
    [fases]
  );

  const erros = problemas.filter((p) => p.gravidade === "erro");
  const alertas = problemas.filter((p) => p.gravidade === "alerta");

  if (fases.length === 0) return null;

  return (
    <Card>
      <h2 className="font-display text-sm font-bold text-text-primary">
        Ordem em que as fases vão acontecer
      </h2>
      <p className="mt-1 text-xs text-text-muted">
        Calculada a partir dos destinos que você definiu. Uma fase só entra depois de todas as que
        mandam gente para ela.
      </p>

      {emCiclo.length > 0 && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
        >
          Estas fases se alimentam em círculo e o torneio nunca terminaria:{" "}
          {emCiclo.map((id) => nomePorId[id] ?? id).join(", ")}.
        </p>
      )}

      <ol className="mt-4 flex flex-col gap-3">
        {ordem.map((fase, i) => {
          const saidas = rotas.filter((r) => r.faseOrigemId === fase.id);
          const porque = explicacao.find((e) => e.faseId === fase.id)?.porque;
          const quantos = participantesIniciais === null ? null : previsto.get(fase.id) ?? 0;

          return (
            <li key={fase.id}>
              {i > 0 && (
                <div className="mb-3 flex justify-center" aria-hidden="true">
                  <span className="text-text-muted">↓</span>
                </div>
              )}
              <div className="rounded-lg border border-border-default bg-background-tertiary/40 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xs font-bold text-text-secondary"
                  >
                    {i + 1}
                  </span>
                  <span className="font-semibold text-text-primary">{fase.nome}</span>
                  <Badge tone="neutral">
                    {quantos === null ? "Quantidade após inscrições" : `${quantos} ${quantos === 1 ? "participante" : "participantes"}`}
                  </Badge>
                </div>

                {porque && <p className="mt-1.5 pl-8 text-xs text-text-muted">{porque}</p>}

                {saidas.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-1.5 pl-8">
                    {saidas.map((rota) => (
                      <li key={rota.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                        <span className="tabular font-semibold text-text-primary">
                          {descreverFaixa(rota, fase.grupos)}
                        </span>
                        <span aria-hidden="true" className="text-text-muted">
                          →
                        </span>
                        <span className="text-text-secondary">
                          {rota.faseDestinoId ? nomePorId[rota.faseDestinoId] ?? "?" : "Fora do torneio"}
                        </span>
                        <Badge tone={SITUACAO_TOM[rota.situacao]}>
                          {rota.situacao === "eliminado"
                            ? "Eliminado"
                            : rota.situacao === "repescagem"
                              ? "Repescagem"
                              : "Classificado"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {erros.length > 0 && (
        <div className="mt-4 rounded-lg border border-danger/40 bg-danger/10 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-danger">
            Corrija antes de gerar
          </p>
          <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-text-secondary">
            {erros.map((p, i) => (
              <li key={i}>{p.mensagem}</li>
            ))}
          </ul>
        </div>
      )}

      {alertas.length > 0 && (
        <div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-warning">
            O sistema resolve, mas é bom você saber
          </p>
          <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-text-secondary">
            {alertas.map((p, i) => (
              <li key={i}>{p.mensagem}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
