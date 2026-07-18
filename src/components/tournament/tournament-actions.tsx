"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { deleteTournament } from "@/lib/deletion";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Alert, Card } from "@/components/ui";
import type { MatchRow, StageRow, TournamentRow } from "@/lib/supabase/types";
import { useOrganizer } from "@/components/organizer/organizer-context";

export interface Podium {
  champion: string | null;
  runnerUp: string | null;
  third: string | null;
  exceptional: boolean;
  reason: string | null;
}

/**
 * Ações destrutivas/irreversíveis do torneio: finalizar e excluir.
 *
 * As duas exigem confirmação explícita, e excluir exige digitar o nome —
 * são ações que não dão para desfazer.
 */
export function TournamentActions({
  tournament,
  stages,
  matches,
  podium,
  onChanged,
}: {
  tournament: TournamentRow;
  stages: StageRow[];
  matches: MatchRow[];
  /** Pódio calculado a partir da última fase com resultados. */
  podium: Podium;
  onChanged: () => void;
}) {
  const { organizer } = useOrganizer();
  const router = useRouter();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(tournament.name);

  const isCompleted = tournament.status === "completed";

  if (!organizer) return null;

  const pending = matches.filter((m) => {
    const isBye = Boolean((m.format_data as { isBye?: boolean })?.isBye);
    return !isBye && m.state !== "done";
  });
  const ungeneratedStages = stages.filter((s) => !matches.some((m) => m.stage_id === s.id));

  const blockers = [
    ...(pending.length > 0
      ? [`${pending.length} ${pending.length === 1 ? "partida sem resultado" : "partidas sem resultado"}`]
      : []),
    ...(ungeneratedStages.length > 0
      ? [
          `${ungeneratedStages.length} ${
            ungeneratedStages.length === 1 ? "fase não gerada" : "fases não geradas"
          }: ${ungeneratedStages.map((s) => s.name).join(", ")}`,
        ]
      : []),
  ];

  async function finish(exceptional: boolean, reason: string | null) {
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase
        .from("tournaments")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
          podium: { ...podium, exceptional, reason },
        })
        .eq("id", tournament.id)
        // Só finaliza se ainda NÃO estiver concluído: se dois cliques (ou duas
        // abas) chegarem juntos, o segundo não encontra linha e não sobrescreve
        // o pódio já registrado.
        .neq("status", "completed");
      if (updateError) throw new Error(updateError.message);

      await supabase.from("stages").update({ status: "completed" }).eq("tournament_id", tournament.id);

      setConfirmingFinish(false);
      onChanged();
    } catch {
      setError("Não foi possível finalizar o torneio. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await deleteTournament(tournament.id);
      router.push("/torneios");
    } catch {
      setError("Não foi possível excluir o torneio. Tente novamente.");
      setBusy(false);
    }
  }

  async function renameTournament(event: React.FormEvent) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setError("");
    const { error: updateError } = await supabase.from("tournaments").update({ name }).eq("id", tournament.id);
    if (updateError) setError(updateError.message);
    else {
      setEditingName(false);
      onChanged();
    }
    setBusy(false);
  }

  async function duplicateTournament() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/organizador/torneios/${tournament.id}/duplicar`, {
        method: "POST",
        credentials: "same-origin",
      });
      const payload = await response.json() as { id?: string; error?: string };
      if (!response.ok || !payload.id) throw new Error(payload.error || "Não foi possível duplicar o torneio.");
      router.push(`/torneios/${payload.id}/fases`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível duplicar o torneio.");
      setBusy(false);
    }
  }

  const deletionImpact = [
    `${stages.length} ${stages.length === 1 ? "fase" : "fases"}`,
    `${matches.length} ${matches.length === 1 ? "partida" : "partidas"} e seus placares`,
    "As classificações e a chave",
    ...(isCompleted && podium.champion ? [`O campeão registrado (${podium.champion})`] : []),
    "O relatório em PDF deste torneio",
  ];

  return (
    <>
      <Card className="mt-8">
        <h2 className="font-display text-sm font-bold text-text-primary">Ações do torneio</h2>
        <p className="mt-1 text-xs text-text-muted">
          Os jogos e jogadores do catálogo global não são afetados por nada aqui.
        </p>

        {error && (
          <div className="mt-3">
            <Alert>{error}</Alert>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {!isCompleted && (
            <Button variant="gold" onClick={() => setConfirmingFinish(true)} className="sm:flex-1">
              Finalizar torneio
            </Button>
          )}
          <Button variant="danger" onClick={() => setConfirmingDelete(true)} className="sm:flex-1">
            Excluir torneio
          </Button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setEditingName((value) => !value)} disabled={busy}>
            Editar nome
          </Button>
          <Button variant="secondary" onClick={duplicateTournament} loading={busy}>
            Duplicar configuração
          </Button>
        </div>
        {editingName && (
          <form onSubmit={renameTournament} className="mt-3 flex gap-2">
            <input value={newName} onChange={(event) => setNewName(event.target.value)} maxLength={80}
              className="min-w-0 flex-1 rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary" />
            <Button type="submit" loading={busy}>Salvar</Button>
          </form>
        )}
      </Card>

      <FinishDialog
        open={confirmingFinish}
        tournamentName={tournament.name}
        podium={podium}
        blockers={blockers}
        loading={busy}
        error={error}
        onConfirm={finish}
        onCancel={() => setConfirmingFinish(false)}
      />

      <ConfirmationDialog
        open={confirmingDelete}
        title="Excluir torneio"
        description="Esta ação excluirá permanentemente o torneio e todos os seus resultados. Não é possível desfazer."
        impact={deletionImpact}
        confirmText={tournament.name}
        confirmLabel="Excluir definitivamente"
        loading={busy}
        error={error}
        onConfirm={remove}
        onCancel={() => setConfirmingDelete(false)}
      />
    </>
  );
}

function FinishDialog({
  open,
  tournamentName,
  podium,
  blockers,
  loading,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  tournamentName: string;
  podium: Podium;
  blockers: string[];
  loading: boolean;
  error: string;
  onConfirm: (exceptional: boolean, reason: string | null) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [forcing, setForcing] = useState(false);

  if (!open) return null;

  const hasBlockers = blockers.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onClick={() => !loading && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fin-titulo"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border-highlight bg-surface-primary p-5 shadow-2xl"
      >
        <h2 id="fin-titulo" className="font-display text-lg font-bold text-text-primary">
          Finalizar {tournamentName}
        </h2>

        {hasBlockers ? (
          <>
            <p className="mt-2 text-sm text-text-secondary">
              O torneio ainda tem pendências. Resolva-as ou finalize de forma excepcional,
              justificando.
            </p>
            <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-warning">Pendências</p>
              <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-text-secondary">
                {blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-text-secondary">
              Confira o pódio antes de concluir. Depois de finalizado, ele fica registrado.
            </p>
            <div className="mt-4 rounded-lg border border-brand-gold/40 bg-brand-gold/10 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-gold">Pódio</p>
              <p className="mt-2 text-base font-bold text-brand-gold">
                🏆 {podium.champion ?? "—"}
              </p>
              <p className="text-sm text-text-secondary">2º {podium.runnerUp ?? "—"}</p>
              <p className="text-sm text-text-secondary">3º {podium.third ?? "—"}</p>
            </div>
          </>
        )}

        {hasBlockers && forcing && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm text-text-secondary">
              Justificativa (obrigatória)
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={300}
              rows={3}
              className="w-full rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary"
              placeholder="Ex.: partida cancelada por falta de tempo no evento."
            />
          </label>
        )}

        {error && (
          <div className="mt-3">
            <Alert>{error}</Alert>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2">
          {!hasBlockers && (
            <Button variant="gold" loading={loading} onClick={() => onConfirm(false, null)}>
              Concluir torneio
            </Button>
          )}
          {hasBlockers && !forcing && (
            <Button variant="secondary" onClick={() => setForcing(true)}>
              Finalizar mesmo com pendências
            </Button>
          )}
          {hasBlockers && forcing && (
            <Button
              variant="danger"
              loading={loading}
              disabled={reason.trim().length === 0}
              onClick={() => onConfirm(true, reason.trim())}
            >
              Finalizar em caráter excepcional
            </Button>
          )}
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancelar
          </Button>
        </div>
      </div>
    </div>
  );
}
