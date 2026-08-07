import { Avatar } from "@/components/ui/avatar";
import { Badge, Card } from "@/components/ui";
import { descreverFaixa } from "@/lib/routing/ordem";
import { draftPhaseId } from "@/lib/routing/creation";
import type { Rota } from "@/lib/routing/types";
import { formatLabel, type PhaseDraft } from "@/lib/tournament-builder/draft";
import type { GameRow, PersonRow } from "@/lib/supabase/types";

export function TournamentReview({
  name,
  people,
  selectedPeopleIds,
  games,
  selectedGameIds,
  phases,
  routes,
}: {
  name: string;
  people: PersonRow[];
  selectedPeopleIds: string[];
  games: GameRow[];
  selectedGameIds: string[];
  phases: PhaseDraft[];
  routes: Rota[];
}) {
  const selectedPeople = selectedPeopleIds
    .map((id) => people.find((person) => person.id === id))
    .filter((person): person is PersonRow => Boolean(person));
  const selectedGames = selectedGameIds
    .map((id) => games.find((game) => game.id === id))
    .filter((game): game is GameRow => Boolean(game));
  const phaseNameById = Object.fromEntries(
    phases.map((phase, index) => [draftPhaseId(index), phase.name])
  );

  return (
    <div className="space-y-4">
      <Card className="border-brand-cyan/40 bg-gradient-to-br from-brand-cyan/10 via-surface-primary to-brand-purple/10">
        <Badge tone="cyan">Pronto para criar</Badge>
        <h2 className="mt-3 font-display text-2xl font-extrabold text-text-primary">
          {name || "Torneio sem nome"}
        </h2>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <ReviewMetric value={selectedPeople.length} label="participantes" />
          <ReviewMetric value={selectedGames.length} label="jogos" />
          <ReviewMetric value={phases.length} label="fases" />
        </div>
      </Card>

      <Card>
        <h3 className="font-display text-sm font-bold text-text-primary">Participantes</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {selectedPeople.slice(0, 8).map((person) => (
            <span
              key={person.id}
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border-default bg-surface-secondary py-1 pl-1 pr-3 text-xs font-semibold text-text-secondary"
            >
              <Avatar name={person.name} avatarPath={person.avatar_path} size="sm" />
              {person.name}
            </span>
          ))}
          {selectedPeople.length > 8 && (
            <Badge tone="neutral">+{selectedPeople.length - 8} jogadores</Badge>
          )}
        </div>
      </Card>

      <Card>
        <h3 className="font-display text-sm font-bold text-text-primary">Jogos</h3>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {selectedGames.map((game) => (
            <li key={game.id} className="rounded-lg bg-surface-secondary px-3 py-2">
              <p className="text-sm font-semibold text-text-primary">{game.name}</p>
              <p className="mt-0.5 text-xs text-text-muted">
                {[game.platform, game.category].filter(Boolean).join(" · ") || "Catálogo geral"}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <div className="space-y-3">
        <h3 className="font-display text-sm font-bold text-text-primary">Resumo das fases</h3>
        {phases.map((phase, index) => {
          const phaseRoutes = routes.filter((route) => route.faseOrigemId === draftPhaseId(index));
          return (
            <Card key={`${phase.name}-${index}`}>
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-elevated font-display text-sm font-bold text-brand-cyan">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <h4 className="font-semibold text-text-primary">{phase.name}</h4>
                  <p className="mt-0.5 text-xs text-text-muted">{formatLabel(phase.formatType)}</p>
                  {["round_robin", "fixed_doubles", "group_stage"].includes(phase.formatType) && (
                    <p className="mt-1 text-xs font-medium text-brand-cyan">
                      {phase.cycles} partida(s) contra cada {phase.formatType === "fixed_doubles" ? "dupla" : "adversário"}
                    </p>
                  )}
                  {phase.formatType === "single_elimination" && (
                    <p className="mt-1 text-xs font-medium text-brand-cyan">
                      Terceiro lugar entre os derrotados das semifinais
                    </p>
                  )}
                  {phase.formatType === "double_elimination" && (
                    <p className="mt-1 text-xs font-medium text-brand-cyan">
                      Terceiro lugar definido pela chave de repescagem
                    </p>
                  )}
                  {phaseRoutes.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {phaseRoutes.map((route) => (
                        <li key={route.id} className="text-sm text-text-secondary">
                          <span className="font-semibold text-text-primary">{descreverFaixa(route, phase.groupCount)}</span>{" "}
                          <span aria-hidden="true">→</span>{" "}
                          {route.faseDestinoId
                            ? phaseNameById[route.faseDestinoId] ?? "Fase desconhecida"
                            : "Eliminados"}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function ReviewMetric({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-lg border border-border-default bg-background-tertiary/60 px-2 py-3 text-center">
      <span className="tabular block font-display text-xl font-extrabold text-text-primary">{value}</span>
      <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-text-muted">{label}</span>
    </div>
  );
}
