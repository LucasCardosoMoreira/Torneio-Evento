type MutationAction = "insert" | "update" | "delete" | "upsert";
type MutationFilter =
  | { type: "eq"; field: string; value: unknown }
  | { type: "neq"; field: string; value: unknown }
  | { type: "in"; field: string; value: unknown[] };

export interface ProtectedResult<T = unknown> {
  data: T | null;
  error: { message: string } | null;
}

class ProtectedMutationBuilder<T = unknown> implements PromiseLike<ProtectedResult<T>> {
  private action: MutationAction | null = null;
  private values: unknown;
  private filters: MutationFilter[] = [];
  private wantsSingle = false;
  private justification?: string;
  private eventAction?: string;

  constructor(private readonly table: string) {}

  insert(values: unknown) { this.action = "insert"; this.values = values; return this; }
  update(values: unknown) { this.action = "update"; this.values = values; return this; }
  delete() { this.action = "delete"; return this; }
  upsert(values: unknown) { this.action = "upsert"; this.values = values; return this; }
  select(columns = "*") { void columns; return this; }
  eq(field: string, value: unknown) { this.filters.push({ type: "eq", field, value }); return this; }
  neq(field: string, value: unknown) { this.filters.push({ type: "neq", field, value }); return this; }
  in(field: string, value: unknown[]) { this.filters.push({ type: "in", field, value }); return this; }
  single() { this.wantsSingle = true; return this; }
  maybeSingle() { this.wantsSingle = true; return this; }
  withJustification(value: string) { this.justification = value; return this; }
  withMatchEvent(value: string) { this.eventAction = value; return this; }

  private async execute(): Promise<ProtectedResult<T>> {
    if (!this.action) return { data: null, error: { message: "Operação protegida não definida." } };
    try {
      const tournamentId = typeof window === "undefined"
        ? null
        : window.location.pathname.match(/^\/torneios\/([0-9a-f-]{36})(?:\/|$)/i)?.[1] ?? null;
      const response = await fetch("/api/organizador/dados", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table: this.table,
          action: this.action,
          values: this.values,
          filters: this.filters,
          single: this.wantsSingle,
          justification: this.justification,
          eventAction: this.eventAction,
          tournamentId,
        }),
      });
      const payload = (await response.json()) as ProtectedResult<T> & { error?: { message?: string } | string };
      if (!response.ok) {
        const message = typeof payload.error === "string" ? payload.error : payload.error?.message;
        return { data: null, error: { message: message || "Alteração não autorizada." } };
      }
      return { data: payload.data ?? null, error: payload.error && typeof payload.error !== "string" ? { message: payload.error.message || "Erro" } : null };
    } catch {
      return { data: null, error: { message: "Não foi possível acessar o servidor da Vercel." } };
    }
  }

  then<TResult1 = ProtectedResult<T>, TResult2 = never>(
    onfulfilled?: ((value: ProtectedResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export const organizerDb = {
  from<T = unknown>(table: string) {
    return new ProtectedMutationBuilder<T>(table);
  },
};
