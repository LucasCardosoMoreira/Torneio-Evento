"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { organizerDb } from "@/lib/supabase/protected-client";
import type { StandingAdjustmentRow } from "@/lib/supabase/types";

export interface AdjustmentParticipantOption {
  id: string;
  name: string;
}

export function StandingAdjustments({
  tournamentId,
  stageId,
  options,
  adjustments,
  onChanged,
}: {
  tournamentId: string;
  stageId: string;
  options: AdjustmentParticipantOption[];
  adjustments: StandingAdjustmentRow[];
  onChanged: () => void | Promise<void>;
}) {
  const sortedOptions = useMemo(
    () => [...options].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [options]
  );
  const [participantId, setParticipantId] = useState(sortedOptions[0]?.id ?? "");
  const [points, setPoints] = useState("1");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const nameById = Object.fromEntries(options.map((option) => [option.id, option.name]));

  async function addAdjustment() {
    const numericPoints = Number(points.replace(",", "."));
    if (!participantId) return setError("Escolha um participante.");
    if (!Number.isFinite(numericPoints) || numericPoints === 0) {
      return setError("Informe um valor diferente de zero. Use valor negativo para penalizar.");
    }
    if (reason.trim().length < 3) return setError("Explique o motivo do ajuste.");
    setSaving(true);
    setError("");
    const { error: mutationError } = await organizerDb
      .from<StandingAdjustmentRow>("standing_adjustments")
      .insert({
        tournament_id: tournamentId,
        stage_id: stageId,
        participant_id: participantId,
        points: numericPoints,
        reason: reason.trim(),
      })
      .withJustification(reason.trim());
    setSaving(false);
    if (mutationError) return setError(mutationError.message);
    setReason("");
    setPoints("1");
    await onChanged();
  }

  async function removeAdjustment(adjustment: StandingAdjustmentRow) {
    setSaving(true);
    setError("");
    const { error: mutationError } = await organizerDb
      .from("standing_adjustments")
      .delete()
      .eq("id", adjustment.id)
      .withJustification(`Remoção do ajuste: ${adjustment.reason}`);
    setSaving(false);
    if (mutationError) return setError(mutationError.message);
    await onChanged();
  }

  if (options.length === 0) return null;

  return (
    <Card className="mt-4">
      <h3 className="font-display text-sm font-bold text-text-primary">Bônus e penalizações</h3>
      <p className="mt-1 text-xs text-text-muted">
        O valor altera a pontuação da classificação. Use números negativos para penalizações.
      </p>

      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.5fr)_auto] md:items-end">
        <label className="text-xs font-semibold text-text-secondary">
          Participante
          <select
            value={participantId}
            onChange={(event) => setParticipantId(event.target.value)}
            className="mt-1 w-full rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary"
          >
            {sortedOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.name}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-text-secondary">
          Pontos
          <input
            inputMode="decimal"
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            className="mt-1 w-full rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary"
          />
        </label>
        <label className="text-xs font-semibold text-text-secondary">
          Motivo
          <input
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ex.: penalização por atraso"
            className="mt-1 w-full rounded-lg border border-border-default bg-background-tertiary px-3 py-2 text-sm text-text-primary"
          />
        </label>
        <Button onClick={addAdjustment} loading={saving}>Aplicar</Button>
      </div>

      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      {adjustments.length > 0 && (
        <ul className="mt-4 divide-y divide-border-default rounded-lg border border-border-default">
          {adjustments.map((adjustment) => (
            <li key={adjustment.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="text-text-secondary">
                <strong className="text-text-primary">{nameById[adjustment.participant_id] ?? "Participante"}</strong>
                {" · "}
                <span className={adjustment.points > 0 ? "text-success" : "text-danger"}>
                  {adjustment.points > 0 ? "+" : ""}{adjustment.points} ponto(s)
                </span>
                {" · "}{adjustment.reason}
              </span>
              <Button variant="secondary" className="min-h-9 px-3 py-1 text-xs" onClick={() => removeAdjustment(adjustment)} disabled={saving}>
                Remover
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
