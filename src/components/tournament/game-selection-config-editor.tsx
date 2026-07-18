"use client";

import { Badge, Field, inputClass } from "@/components/ui";
import { Button } from "@/components/ui/button";
import {
  LEGEND_STYLE_GAME_SELECTION,
  gameSelectionModeLabel,
  type GameSelectionConfig,
  type GameSelectionMode,
} from "@/lib/games/selection";

const MODES: Array<{ value: GameSelectionMode; label: string; description: string }> = [
  {
    value: "random",
    label: "Sorteio automático",
    description: "O sistema sorteia um dos jogos selecionados e liberados ao gerar cada partida.",
  },
  {
    value: "organizer",
    label: "Escolha da organização",
    description: "A partida fica sem jogo até a organização escolher um dos jogos permitidos.",
  },
  {
    value: "home",
    label: "Escolha do mandante",
    description: "O primeiro participante do confronto escolhe. Em ida e volta, o mandante é invertido.",
  },
  {
    value: "participants",
    label: "Cada participante escolhe um jogo",
    description: "Um escolhe o primeiro jogo, o adversário escolhe o segundo e o desempate segue a regra abaixo.",
  },
  {
    value: "specialty_random",
    label: "Especialidades e depois sorteio",
    description: "Os primeiros rounds são escolhidos alternadamente; os seguintes são sorteados e podem ter vetos.",
  },
];

function modeDescription(mode: GameSelectionMode) {
  return MODES.find((option) => option.value === mode)?.description ?? "";
}

export function GameSelectionConfigEditor({
  value,
  onChange,
  showFinalOverride = false,
  allowHomeChoice = false,
}: {
  value: GameSelectionConfig;
  onChange: (value: GameSelectionConfig) => void;
  showFinalOverride?: boolean;
  allowHomeChoice?: boolean;
}) {
  const availableModes = MODES.filter((mode) =>
    mode.value !== "home" || allowHomeChoice || value.mode === "home" || value.finalMode === "home"
  );
  const activeModes = [value.mode, value.finalMode].filter(Boolean) as GameSelectionMode[];
  const usesParticipantChoices = activeModes.some(
    (mode) => mode === "participants" || mode === "specialty_random"
  );
  const usesDrawWithVeto = activeModes.includes("specialty_random");

  function set<K extends keyof GameSelectionConfig>(key: K, next: GameSelectionConfig[K]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <section className="rounded-xl border border-brand-cyan/25 bg-brand-cyan/5 p-4 sm:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-text-primary">Escolha dos jogos desta fase</h3>
            <Badge tone="cyan">Por fase</Badge>
          </div>
          <p className="mt-1 text-xs text-text-muted">
            Define quem escolhe o jogo e em qual momento. Todo jogo selecionado pode ser usado em qualquer formação.
          </p>
        </div>
        {showFinalOverride && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => onChange({ ...LEGEND_STYLE_GAME_SELECTION })}
          >
            Usar modelo especialidades
          </Button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={showFinalOverride ? "Quartas, semifinais e demais partidas" : "Regra da fase"}>
          <select
            value={value.mode}
            onChange={(event) => set("mode", event.target.value as GameSelectionMode)}
            className={inputClass}
          >
            {availableModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
          </select>
        </Field>

        {showFinalOverride && (
          <Field label="Regra exclusiva da final" hint="Opcional: deixe igual para usar a regra principal.">
            <select
              value={value.finalMode ?? ""}
              onChange={(event) => set("finalMode", event.target.value
                ? event.target.value as GameSelectionMode
                : null)}
              className={inputClass}
            >
              <option value="">Igual às demais partidas</option>
              {availableModes.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
            </select>
          </Field>
        )}
      </div>

      <div className="mt-3 space-y-1 rounded-lg border border-border-default bg-surface-primary/60 px-3 py-2 text-xs text-text-secondary">
        <p><strong>{gameSelectionModeLabel(value.mode)}:</strong> {modeDescription(value.mode)}</p>
        {showFinalOverride && value.finalMode && (
          <p><strong>Na final, {gameSelectionModeLabel(value.finalMode).toLowerCase()}:</strong> {modeDescription(value.finalMode)}</p>
        )}
      </div>

      {usesParticipantChoices && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Jogo de desempate">
            <select
              value={value.tiebreakSelection}
              onChange={(event) => set(
                "tiebreakSelection",
                event.target.value as GameSelectionConfig["tiebreakSelection"]
              )}
              className={inputClass}
            >
              <option value="organizer">Definido pela organização</option>
              <option value="random">Sorteado pelo sistema</option>
            </select>
          </Field>
          {usesDrawWithVeto && (
            <>
              <Field label="Rounds iniciais de especialidade">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={value.specialtyRounds}
                  onChange={(event) => set("specialtyRounds", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
              <Field label="Vetos por participante">
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={value.vetoesPerParticipant}
                  onChange={(event) => set("vetoesPerParticipant", Number(event.target.value))}
                  className={inputClass}
                />
              </Field>
            </>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-col gap-3 text-sm text-text-secondary sm:flex-row sm:flex-wrap">
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1"
            checked={value.avoidRepeatedGame}
            onChange={(event) => set("avoidRepeatedGame", event.target.checked)}
          />
          Evitar repetir o mesmo jogo na série enquanto houver alternativa
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1"
            checked={value.allowProductionOverride}
            onChange={(event) => set("allowProductionOverride", event.target.checked)}
          />
          Permitir ajuste excepcional pela organização
        </label>
      </div>
    </section>
  );
}
