import { NextResponse } from "next/server";
import { isTournamentOrganizer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

type Action = "insert" | "update" | "delete" | "upsert";
type Filter =
  | { type: "eq"; field: string; value: unknown }
  | { type: "neq"; field: string; value: unknown }
  | { type: "in"; field: string; value: unknown[] };

interface MutationBody {
  table?: unknown;
  action?: unknown;
  values?: unknown;
  filters?: unknown;
  select?: unknown;
  single?: unknown;
  justification?: unknown;
  eventAction?: unknown;
  tournamentId?: unknown;
}

interface QueryResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

interface FilterableQuery extends PromiseLike<QueryResult> {
  eq(field: string, value: unknown): FilterableQuery;
  neq(field: string, value: unknown): FilterableQuery;
  in(field: string, value: unknown[]): FilterableQuery;
  select(columns: string): FilterableQuery;
  limit(count: number): FilterableQuery;
}

const COLUMNS: Record<string, ReadonlySet<string>> = {
  tournaments: new Set(["name", "format_type", "format_config", "status", "completed_at", "podium"]),
  stages: new Set([
    "tournament_id", "position", "name", "format_type", "format_config", "status",
    "advance_count", "generated_data",
  ]),
  players: new Set(["tournament_id", "person_id", "name", "seed"]),
  game_pool: new Set(["tournament_id", "game_ref_id", "name", "category", "mode_config"]),
  matches: new Set([
    "tournament_id", "stage_id", "external_id", "round", "position", "participants",
    "game_id", "winner", "score", "score_data", "state", "format_data", "result_type",
    "score_details", "notes", "confirmed_at",
    "scheduled_at", "schedule_status", "schedule_notes",
  ]),
  people: new Set(["name", "nickname", "is_active", "updated_at"]),
  games: new Set([
    "name", "category", "platform", "is_active", "updated_at", "min_participants",
    "max_participants", "supported_modes", "rules",
  ]),
  phase_routes: new Set([
    "tournament_id", "source_phase_id", "destination_phase_id", "route_name", "selection_type",
    "position_start", "position_end", "per_group", "status_result", "max_participants",
    "priority", "automatic", "preserve_seed", "config", "updated_at",
  ]),
  teams: new Set(["tournament_id", "stage_id", "name", "seed", "updated_at"]),
  team_members: new Set(["team_id", "player_id", "role"]),
  tournament_reserves: new Set(["tournament_id", "person_id", "name_snapshot", "notes"]),
  phase_route_applications: new Set([
    "route_id", "tournament_id", "source_phase_id", "destination_phase_id", "participant_ids",
    "automatic", "justification",
  ]),
  tournament_templates: new Set(["name", "description", "definition", "updated_at"]),
  challonge_links: new Set([
    "tournament_id", "external_tournament_id", "external_url", "last_synced_at", "sync_status",
    "last_error", "updated_at",
  ]),
  standing_adjustments: new Set([
    "tournament_id", "stage_id", "participant_id", "points", "reason",
  ]),
};

const FILTERS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.keys(COLUMNS).map((table) => [table, new Set(["id", ...COLUMNS[table]])])
);
FILTERS.matches = new Set([...FILTERS.matches, "result_version"]);

const MATCH_EVENT_ACTIONS = new Set([
  "resultado_registrado", "resultado_editado", "partida_reaberta",
  "partida_cancelada", "partida_reagendada", "jogo_definido", "jogos_definidos",
]);
const PUBLIC_EDIT_TABLES = new Set(["people", "games"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validateRows(table: string, values: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(values) ? values : [values];
  if (rows.length < 1 || rows.length > 1000 || rows.some((row) => !isPlainObject(row))) {
    throw new Error("Dados da operação inválidos.");
  }
  for (const row of rows as Record<string, unknown>[]) {
    for (const key of Object.keys(row)) {
      if (!COLUMNS[table].has(key)) throw new Error(`Campo não permitido: ${key}.`);
    }
  }
  return rows as Record<string, unknown>[];
}

function validateFilters(table: string, input: unknown): Filter[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 10) throw new Error("Filtros inválidos.");
  return input.map((candidate) => {
    if (!isPlainObject(candidate) || !["eq", "neq", "in"].includes(String(candidate.type))) {
      throw new Error("Filtro inválido.");
    }
    const field = typeof candidate.field === "string" ? candidate.field : "";
    if (!FILTERS[table].has(field)) throw new Error(`Filtro não permitido: ${field}.`);
    if (candidate.type === "in") {
      if (!Array.isArray(candidate.value) || candidate.value.length < 1 || candidate.value.length > 1000) {
        throw new Error("Lista de filtro inválida.");
      }
      return { type: "in", field, value: candidate.value };
    }
    return { type: candidate.type as "eq" | "neq", field, value: candidate.value };
  });
}

function asFilterable(query: unknown): FilterableQuery {
  return query as FilterableQuery;
}

function applyFilters(query: unknown, filters: Filter[]) {
  let result = asFilterable(query);
  for (const filter of filters) {
    result = filter.type === "eq"
      ? result.eq(filter.field, filter.value)
      : filter.type === "neq"
        ? result.neq(filter.field, filter.value)
        : result.in(filter.field, filter.value);
  }
  return result;
}

function tournamentIdFor(table: string, rows: Record<string, unknown>[]): string | null {
  const first = rows[0];
  if (!first) return null;
  if (table === "tournaments") return typeof first.id === "string" ? first.id : null;
  return typeof first.tournament_id === "string" ? first.tournament_id : null;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function mutationTournamentIds(
  admin: ReturnType<typeof getSupabaseAdmin>,
  table: string,
  rows: Record<string, unknown>[]
): Promise<string[]> {
  const direct = new Set<string>();
  for (const row of rows) {
    const candidate = table === "tournaments" ? row.id : row.tournament_id;
    if (uuid(candidate)) direct.add(candidate);
  }
  if (direct.size > 0) return [...direct];

  if (table === "team_members") {
    const teamIds = rows.map((row) => row.team_id).filter(uuid);
    if (teamIds.length === 0) return [];
    const { data, error } = await admin.from("teams").select("tournament_id").in("id", teamIds);
    if (error) throw error;
    return [...new Set((data ?? []).map((team) => team.tournament_id).filter(uuid))];
  }
  return [];
}

export async function POST(request: Request) {
  let body: MutationBody;
  try {
    body = (await request.json()) as MutationBody;
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }

  const table = typeof body.table === "string" ? body.table : "";
  const action = body.action as Action;
  if (!COLUMNS[table] || !["insert", "update", "delete", "upsert"].includes(action)) {
    return NextResponse.json({ error: "Operação não permitida." }, { status: 400 });
  }

  try {
    const filters = validateFilters(table, body.filters);
    if ((action === "update" || action === "delete") && filters.length === 0) {
      throw new Error("Uma alteração ou exclusão precisa de filtro.");
    }
    const rows = action === "delete" ? [] : validateRows(table, body.values);
    const admin = getSupabaseAdmin();

    let before: Record<string, unknown>[] = [];
    if (action === "update" || action === "delete") {
      const previousQuery = applyFilters(admin.from(table).select("*"), filters);
      const { data, error } = await previousQuery.limit(1000);
      if (error) throw error;
      before = (data ?? []) as Record<string, unknown>[];
    }

    const scopeRows = action === "update" || action === "delete" ? before : rows;
    if (!PUBLIC_EDIT_TABLES.has(table)) {
      const claimedTournamentId = typeof body.tournamentId === "string" ? body.tournamentId : "";
      const actualTournamentIds = await mutationTournamentIds(admin, table, scopeRows);
      if (
        !uuid(claimedTournamentId)
        || actualTournamentIds.length !== 1
        || actualTournamentIds[0] !== claimedTournamentId
        || !(await isTournamentOrganizer(claimedTournamentId))
      ) {
        return NextResponse.json({ error: "Entre como organizador deste torneio para fazer alterações." }, { status: 401 });
      }
    }

    let query: FilterableQuery;
    if (action === "insert") query = asFilterable(admin.from(table).insert(Array.isArray(body.values) ? rows : rows[0]));
    else if (action === "upsert") query = asFilterable(admin.from(table).upsert(Array.isArray(body.values) ? rows : rows[0]));
    else if (action === "update") query = applyFilters(admin.from(table).update(rows[0]), filters);
    else query = applyFilters(admin.from(table).delete(), filters);

    const { data, error } = await query.select("*");
    if (error) throw error;
    const after = (data ?? []) as Record<string, unknown>[];
    const auditRows = action === "delete" ? before : after;
    const justification = typeof body.justification === "string" ? body.justification.trim().slice(0, 500) : null;
    const requestId = request.headers.get("x-vercel-id") || request.headers.get("x-request-id");
    // O torneio já não existe depois da exclusão. A auditoria preserva o
    // snapshot em before_data, mas não pode manter uma chave estrangeira para
    // a linha removida.
    const auditTournamentId = table === "tournaments" && action === "delete"
      ? null
      : tournamentIdFor(table, auditRows);

    const { error: auditError } = await admin.from("audit_events").insert({
      tournament_id: auditTournamentId,
      entity_type: table,
      entity_id: typeof auditRows[0]?.id === "string" ? auditRows[0].id : null,
      action,
      before_data: before.length ? before : null,
      after_data: after.length ? after : null,
      justification,
      request_id: requestId,
      actor: PUBLIC_EDIT_TABLES.has(table) ? "acesso público" : "organizador",
    });
    if (auditError) console.error("Falha ao registrar auditoria", auditError.message);

    const eventAction = typeof body.eventAction === "string" ? body.eventAction : "";
    if (table === "matches" && MATCH_EVENT_ACTIONS.has(eventAction) && auditRows[0]) {
      const match = auditRows[0];
      const { error: matchEventError } = await admin.from("match_events").insert({
        tournament_id: match.tournament_id,
        match_id: match.id,
        action: eventAction,
        previous_data: before[0] ?? null,
        new_data: after[0] ?? null,
        justification,
      });
      if (matchEventError) console.error("Falha ao registrar histórico da partida", matchEventError.message);
    }

    const responseData = body.single === true ? after[0] ?? null : after;
    return NextResponse.json({ data: responseData, error: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível concluir a alteração.";
    return NextResponse.json({ data: null, error: { message } }, { status: 400 });
  }
}
