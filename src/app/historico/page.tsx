"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { auditLabel, AUDIT_ENTITY_LABELS } from "@/lib/audit/labels";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { OrganizerRequired } from "@/components/organizer/organizer-required";
import { Badge, Card, PageLoading, PageTitle, inputClass } from "@/components/ui";
import type { AuditEventRow } from "@/lib/supabase/types";

export default function GeneralHistoryPage() {
  const { organizer } = useOrganizer();
  const [events, setEvents] = useState<AuditEventRow[] | null>(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.from("audit_events").select("*")
      .order("created_at", { ascending: false }).limit(500);
    setEvents((data ?? []) as AuditEventRow[]);
  }, []);

  useEffect(() => {
    if (!organizer) return;
    load();
    const channel = supabase.channel("historico-geral")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_events" }, load)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [organizer, load]);

  const visible = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase("pt-BR");
    if (!events || !query) return events ?? [];
    return events.filter((event) => [
      auditLabel(event.action, event.entity_type), event.justification ?? "", event.entity_id ?? "",
    ].some((value) => value.toLocaleLowerCase("pt-BR").includes(query)));
  }, [events, filter]);

  if (!organizer) return <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6"><PageTitle>Histórico geral</PageTitle><OrganizerRequired><span /></OrganizerRequired></main>;
  if (!events) return <PageLoading />;

  return <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
    <PageTitle subtitle="Alterações importantes em jogos, jogadores, torneios, fases, rotas e partidas">Histórico geral</PageTitle>
    <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filtrar histórico"
      aria-label="Filtrar histórico" className={`${inputClass} mt-6`} />
    <p className="mt-3 text-xs text-text-muted">{visible.length} de {events.length} registros recentes</p>
    <div className="mt-4 space-y-3">
      {visible.map((event) => <Card key={event.id}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-text-primary">{auditLabel(event.action, event.entity_type)}</p>
          <time className="text-xs text-text-muted" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString("pt-BR")}</time>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone={event.action === "delete" ? "danger" : event.action === "insert" || event.action === "criado" ? "success" : "cyan"}>
            {AUDIT_ENTITY_LABELS[event.entity_type] ?? "Registro"}
          </Badge>
          {event.entity_id && <span className="text-xs text-text-muted">Código {event.entity_id}</span>}
        </div>
        {event.justification && <p className="mt-2 text-sm text-text-secondary">Justificativa: {event.justification}</p>}
      </Card>)}
      {visible.length === 0 && <Card><p className="text-sm text-text-muted">Nenhum registro encontrado.</p></Card>}
    </div>
  </main>;
}
