"use client";

import { Button } from "@/components/ui/button";

export const TOURNAMENT_WIZARD_STEPS = [
  { title: "Informações", description: "Nome e acesso do organizador" },
  { title: "Participantes", description: "Quem vai disputar" },
  { title: "Jogos", description: "Catálogo disponível nas partidas" },
  { title: "Estrutura", description: "Fases e destinos" },
  { title: "Regras", description: "Ajustes de cada formato" },
  { title: "Revisão", description: "Confira antes de criar" },
] as const;

export function MobileWizardHeader({
  step,
  draftStatus,
}: {
  step: number;
  draftStatus?: string;
}) {
  const current = TOURNAMENT_WIZARD_STEPS[step];
  const progress = ((step + 1) / TOURNAMENT_WIZARD_STEPS.length) * 100;

  return (
    <header className="sticky top-[73px] z-20 -mx-4 border-y border-border-default bg-background-primary/95 px-4 py-3 backdrop-blur sm:top-[65px] sm:-mx-6 sm:px-6 md:static md:mx-0 md:rounded-xl md:border md:bg-surface-primary md:px-5 md:py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-cyan">
            Etapa {step + 1} de {TOURNAMENT_WIZARD_STEPS.length}
          </p>
          <h2 className="mt-1 font-display text-xl font-extrabold text-text-primary">
            {current.title}
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">{current.description}</p>
        </div>
        {draftStatus && (
          <span className="shrink-0 text-xs font-medium text-success" role="status" aria-live="polite">
            {draftStatus}
          </span>
        )}
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-elevated"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={TOURNAMENT_WIZARD_STEPS.length}
        aria-valuenow={step + 1}
        aria-label={`Etapa ${step + 1} de ${TOURNAMENT_WIZARD_STEPS.length}`}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand-cyan to-brand-purple transition-[width]"
          style={{ width: `${progress}%` }}
        />
      </div>
    </header>
  );
}

export function WizardActions({
  step,
  canContinue,
  loading,
  hint,
  onBack,
  onContinue,
}: {
  step: number;
  canContinue: boolean;
  loading: boolean;
  hint?: string;
  onBack: () => void;
  onContinue: () => void;
}) {
  const isLast = step === TOURNAMENT_WIZARD_STEPS.length - 1;

  return (
    <div className="fixed inset-x-0 bottom-[60px] z-30 border-t border-border-default bg-background-secondary/97 px-4 py-3 shadow-[0_-8px_30px_rgba(0,0,0,0.35)] backdrop-blur md:sticky md:bottom-0 md:-mx-2 md:mt-8 md:rounded-xl md:border md:px-4">
      <div className="mx-auto max-w-2xl">
        {hint && <p className="mb-2 text-center text-xs text-warning">{hint}</p>}
        <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onBack}
            disabled={step === 0 || loading}
            className="w-full"
          >
            Voltar
          </Button>
          <Button
            type={isLast ? "submit" : "button"}
            onClick={isLast ? undefined : onContinue}
            loading={loading}
            disabled={!canContinue}
            className="w-full"
          >
            {isLast ? "Criar torneio" : "Continuar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
