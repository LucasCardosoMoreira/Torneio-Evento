"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { Badge, Card, PageLoading, PageTitle } from "@/components/ui";
import type { AuditEventRow, TournamentRow } from "@/lib/supabase/types";
import { auditLabel } from "@/lib/audit/labels";

type RouteApplication = {
  id: number;
  participant_ids: string[];
  automatic: boolean;
  justification: string | null;
  applied_at: string;
};

export default function TournamentHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const [tournament, setTournament] = useState<TournamentRow | null>(null);
  const [events, setEvents] = useState<AuditEventRow[]>([]);
  const [applications, setApplications] = useState<RouteApplication[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [{ data: tournamentData }, { data: eventData }, { data: routeData }] = await Promise.all([
      supabase.from("tournaments").select("*").eq("id", id).single(),
      supabase.from("audit_events").select("*").eq("tournament_id", id).order("created_at", { ascending: false }).limit(300),
      supabase.from("phase_route_applications").select("*").eq("tournament_id", id).order("applied_at", { ascending: false }).limit(100),
    ]);
    setTournament(tournamentData);
    setEvents((eventData ?? []) as AuditEventRow[]);
    setApplications((routeData ?? []) as RouteApplication[]);
    setLoaded(true);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`history-${id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_events", filter: `tournament_id=eq.${id}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [id, load]);

  if (!loaded || !tournament) return <PageLoading />;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Alterações importantes, resultados e passagens entre fases">
        Histórico — {tournament.name}
      </PageTitle>
      <Link href={`/torneios/${id}`} className="mt-2 inline-block text-sm font-semibold text-brand-cyan hover:underline">← Voltar ao torneio</Link>

      {applications.length > 0 && (
        <section className="mt-7">
          <h2 className="font-display text-lg font-bold text-text-primary">Passagens entre fases</h2>
          <div className="mt-3 space-y-3">
            {applications.map((application) => (
              <Card key={application.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone={application.automatic ? "cyan" : "purple"}>{application.automatic ? "Automática" : "Manual"}</Badge>
                  <time className="text-xs text-text-muted">{new Date(application.applied_at).toLocaleString("pt-BR")}</time>
                </div>
                <p className="mt-2 text-sm text-text-secondary">{application.participant_ids.length} participante(s) direcionado(s).</p>
                {application.justification && <p className="mt-1 text-xs text-text-muted">Justificativa: {application.justification}</p>}
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="mt-7">
        <h2 className="font-display text-lg font-bold text-text-primary">Auditoria</h2>
        {events.length === 0 ? (
          <Card className="mt-3"><p className="text-sm text-text-muted">Nenhuma alteração registrada.</p></Card>
        ) : (
          <div className="mt-3 space-y-3">
            {events.map((event) => (
              <Card key={event.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-text-primary">{auditLabel(event.action, event.entity_type)}</p>
                  <time className="text-xs text-text-muted">{new Date(event.created_at).toLocaleString("pt-BR")}</time>
                </div>
                {event.justification && <p className="mt-2 text-sm text-text-secondary">{event.justification}</p>}
              </Card>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
