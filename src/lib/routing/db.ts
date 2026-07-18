import type { Rota, SituacaoRota, TipoRota } from "./types";

/** Linha da tabela phase_routes (migração 0009). */
export interface RouteRow {
  id: string;
  tournament_id: string;
  source_phase_id: string;
  destination_phase_id: string | null;
  route_name: string;
  selection_type: TipoRota;
  position_start: number | null;
  position_end: number | null;
  per_group: number | null;
  status_result: SituacaoRota;
  max_participants: number | null;
  priority: number;
  automatic: boolean;
  preserve_seed: boolean;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export function routeRowToRota(row: RouteRow): Rota {
  return {
    id: row.id,
    faseOrigemId: row.source_phase_id,
    faseDestinoId: row.destination_phase_id,
    nome: row.route_name,
    tipo: row.selection_type,
    posicaoInicial: row.position_start,
    posicaoFinal: row.position_end,
    situacao: row.status_result,
    maximo: row.max_participants,
    prioridade: row.priority,
    porGrupo: row.per_group,
    automatic: row.automatic,
    preserveSeed: row.preserve_seed,
    participantIds: Array.isArray(row.config?.participantIds)
      ? row.config.participantIds.filter((item): item is string => typeof item === "string")
      : [],
  };
}

type NewRouteRow = Omit<RouteRow, "id" | "created_at" | "updated_at" | "config"> & {
  config?: Record<string, unknown>;
};

/**
 * Rotas padrão equivalentes ao comportamento antigo (`advance_count`): os N
 * melhores seguem para a fase seguinte, o resto é eliminado. Geradas na
 * criação do torneio para que TODO torneio novo tenha rotas explícitas — o
 * organizador então as personaliza no editor de fases (repescagem,
 * ramificações etc.) antes de iniciar.
 */
export function defaultRoutesForStages(
  tournamentId: string,
  stages: { id: string; name: string; position: number; advance_count: number | null }[]
): NewRouteRow[] {
  const ordered = [...stages].sort((a, b) => a.position - b.position);
  const rows: NewRouteRow[] = [];

  ordered.forEach((stage, i) => {
    const next = ordered[i + 1];
    if (!next) return;

    const n = next.advance_count ?? 4;
    rows.push({
      tournament_id: tournamentId,
      source_phase_id: stage.id,
      destination_phase_id: next.id,
      route_name: n === 1 ? "1º colocado" : `1º ao ${n}º`,
      selection_type: "faixa_de_posicoes",
      position_start: 1,
      position_end: n,
      per_group: null,
      status_result: "classificado",
      max_participants: null,
      priority: 1,
      automatic: true,
      preserve_seed: true,
    });
    rows.push({
      tournament_id: tournamentId,
      source_phase_id: stage.id,
      destination_phase_id: null,
      route_name: `${n + 1}º em diante`,
      selection_type: "eliminacao",
      position_start: n + 1,
      position_end: null,
      per_group: null,
      status_result: "eliminado",
      max_participants: null,
      priority: 2,
      automatic: true,
      preserve_seed: true,
    });
  });

  return rows;
}
