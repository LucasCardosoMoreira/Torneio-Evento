"use client";

import { DraftPhaseRoutesEditor } from "@/components/tournament/draft-phase-routes-editor";
import { Badge, Card, Field, inputClass } from "@/components/ui";
import { LIMITS } from "@/lib/limits";
import { draftPhaseId } from "@/lib/routing/creation";
import type { FaseDoFluxo, Rota } from "@/lib/routing/types";
import {
  FORMAT_OPTIONS,
  formatLabel,
  type PhaseDraft,
} from "@/lib/tournament-builder/draft";
import type { FormatType } from "@/lib/supabase/types";

export function PhaseStructureCard({
  phase,
  index,
  phaseCount,
  flowPhases,
  routes,
  onUpdate,
  onRoutesChange,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onRemove,
}: {
  phase: PhaseDraft;
  index: number;
  phaseCount: number;
  flowPhases: FaseDoFluxo[];
  routes: Rota[];
  onUpdate: (patch: Partial<PhaseDraft>) => void;
  onRoutesChange: (routes: Rota[]) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  return (
    <div>
      {index > 0 && (
        <div className="flex h-8 items-center justify-center" aria-hidden="true">
          <span className="text-xl text-brand-purple">↓</span>
        </div>
      )}
      <Card className="overflow-visible">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={index === 0 ? "cyan" : "purple"}>Fase {index + 1}</Badge>
              <Badge tone="neutral">{formatLabel(phase.formatType)}</Badge>
            </div>
            <p className="mt-2 truncate font-display font-bold text-text-primary">
              {phase.name || `Fase ${index + 1}`}
            </p>
          </div>

          <details className="relative shrink-0">
            <summary
              className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-border-default bg-surface-secondary text-xl text-text-secondary marker:hidden"
              aria-label={`Ações da fase ${index + 1}`}
            >
              ⋮
            </summary>
            <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-xl border border-border-highlight bg-surface-elevated p-1 shadow-2xl">
              <PhaseMenuButton onClick={onMoveUp} disabled={index === 0}>Mover para cima</PhaseMenuButton>
              <PhaseMenuButton onClick={onMoveDown} disabled={index === phaseCount - 1}>Mover para baixo</PhaseMenuButton>
              <PhaseMenuButton onClick={onDuplicate}>Duplicar fase</PhaseMenuButton>
              <PhaseMenuButton danger onClick={onRemove} disabled={phaseCount === 1}>Excluir fase</PhaseMenuButton>
            </div>
          </details>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nome da fase">
            <input
              required
              value={phase.name}
              maxLength={LIMITS.stageName}
              onChange={(event) => onUpdate({ name: event.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="Formato">
            <select
              value={phase.formatType}
              onChange={(event) => onUpdate({ formatType: event.target.value as FormatType })}
              className={inputClass}
            >
              {FORMAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          {phase.formatType === "group_stage" && (
            <Field label="Quantidade de grupos">
              <input
                type="number"
                min={1}
                max={LIMITS.groupCount}
                value={phase.groupCount}
                onChange={(event) => onUpdate({ groupCount: Number(event.target.value) })}
                className={inputClass}
              />
            </Field>
          )}
        </div>

        <div className="mt-4">
          <DraftPhaseRoutesEditor
            fases={flowPhases}
            rotas={routes}
            sourcePhaseId={draftPhaseId(index)}
            embedded
            onChange={onRoutesChange}
          />
        </div>
      </Card>
    </div>
  );
}

function PhaseMenuButton({
  children,
  danger = false,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => {
        onClick();
        event.currentTarget.closest("details")?.removeAttribute("open");
      }}
      className={`flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium disabled:opacity-35 ${
        danger ? "text-danger" : "text-text-secondary hover:bg-surface-secondary"
      }`}
    >
      {children}
    </button>
  );
}
