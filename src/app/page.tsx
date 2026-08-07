"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageTitle, Skeleton, type BadgeTone } from "@/components/ui";
import { EventoLogoFull } from "@/components/brand/logo";
import type { StageRow, TournamentRow, TournamentStatus, FormatType, PlayerRow } from "@/lib/supabase/types";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { deleteTournament } from "@/lib/deletion";

export const FORMAT_LABELS: Record<FormatType, string> = {
  round_robin_doubles: "Duplas rotativas",
  fixed_doubles: "Duplas fixas em pontos corridos",
  round_robin: "Pontos corridos",
  single_elimination: "Mata-mata simples",
  double_elimination: "Mata-mata duplo",
  group_stage: "Fase de grupos",
  swiss: "Sistema suíço",
};

const STATUS: Record<TournamentStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Rascunho", tone: "neutral" },
  in_progress: { label: "Em andamento", tone: "purple" },
  completed: { label: "Concluído", tone: "success" },
};

export default function Dashboard() {
  const [tournaments, setTournaments] = useState<TournamentRow[] | null>(null);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [deleting, setDeleting] = useState<TournamentRow | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [{ data: t }, { data: s }, { data: p }] = await Promise.all([
      supabase.from("tournaments").select("*").order("created_at", { ascending: false }),
      supabase.from("stages").select("*").order("position"),
      supabase.from("players").select("id, tournament_id"),
    ]);
    setTournaments(t ?? []);
    setStages(s ?? []);
    setPlayers((p ?? []) as PlayerRow[]);
  }, []);

  async function confirmDelete() {
    if (!deleting) return;
    setRemoving(true);
    setError("");
    try {
      await deleteTournament(deleting.id);
      setDeleting(null);
      load();
    } catch {
      setError("Não foi possível excluir o torneio. Tente novamente.");
    } finally {
      setRemoving(false);
    }
  }

  useEffect(() => {
    load();
    const channel = supabase.channel("dashboard").on(
      "postgres_changes", { event: "*", schema: "public", table: "tournaments" }, load
    ).on("postgres_changes", { event: "*", schema: "public", table: "stages" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, load)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  const orderedTournaments = tournaments
    ? [...tournaments].sort((a, b) => {
        const priority: Record<TournamentStatus, number> = {
          in_progress: 0,
          draft: 1,
          completed: 2,
        };
        return priority[a.status] - priority[b.status] ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      })
    : null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle subtitle="Jogue. Compita. Conquiste.">Torneios</PageTitle>
        <ButtonLink href="/torneios/novo" className="hidden sm:inline-flex">Criar torneio</ButtonLink>
      </div>

      <ButtonLink
        href="/torneios/novo"
        className="fixed bottom-[76px] right-4 z-30 shadow-2xl shadow-brand-purple/30 sm:hidden"
      >
        + Criar torneio
      </ButtonLink>

      {tournaments === null && (
        <div className="mt-8 space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {tournaments?.length === 0 && (
        <div className="mt-8">
          <div className="mx-auto mb-8 max-w-xs">
            <EventoLogoFull />
          </div>
          <EmptyState
            title="Nenhum torneio ainda"
            description="Crie seu primeiro torneio: escolha os jogos, os jogadores e monte as fases do jeito que quiser."
            action={<ButtonLink href="/torneios/novo">Criar torneio</ButtonLink>}
          />
        </div>
      )}

      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {orderedTournaments?.map((t) => {
          const phases = stages.filter((s) => s.tournament_id === t.id);
          const current = phases.find((s) => s.status === "in_progress");
          const status = STATUS[t.status];

          return (
            <li key={t.id}>
              <Card highlight={t.status === "in_progress"}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display font-bold text-text-primary">{t.name}</h2>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>
                <p className="mt-2 text-sm text-text-secondary">
                  {phases.length > 0
                    ? `${phases.length} ${phases.length === 1 ? "fase" : "fases"} · ${phases
                        .map((p) => FORMAT_LABELS[p.format_type])
                        .join(" → ")}`
                    : FORMAT_LABELS[t.format_type]}
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  {players.filter((p) => p.tournament_id === t.id).length} jogadores ·{" "}
                  {new Date(t.created_at).toLocaleDateString("pt-BR")}
                </p>
                {current && (
                  <p className="mt-2 text-xs font-medium text-brand-cyan">
                    Fase atual: {current.name}
                  </p>
                )}
                {t.status === "completed" && t.podium?.champion && (
                  <p className="mt-2 text-xs font-bold text-brand-gold">
                    🏆 {t.podium.champion}
                  </p>
                )}
                <div className="mt-4 flex items-center justify-between gap-3">
                  <Link
                    href={`/torneios/${t.id}`}
                    className="text-sm font-semibold text-brand-cyan hover:underline"
                  >
                    Abrir →
                  </Link>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>

      <ConfirmationDialog
        open={Boolean(deleting)}
        title="Excluir torneio"
        description="Esta ação excluirá permanentemente o torneio e todos os seus resultados. Não é possível desfazer."
        impact={[
          "As fases e as partidas",
          "Os placares e a classificação",
          ...(deleting?.podium?.champion ? [`O campeão registrado (${deleting.podium.champion})`] : []),
          "O relatório em PDF deste torneio",
        ]}
        confirmText={deleting?.name}
        confirmLabel="Excluir definitivamente"
        loading={removing}
        error={error}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </main>
  );
}
