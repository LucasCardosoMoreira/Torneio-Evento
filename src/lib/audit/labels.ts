export const AUDIT_ACTION_LABELS: Record<string, string> = {
  insert: "Criação",
  update: "Alteração",
  delete: "Exclusão",
  criado: "Criação do torneio",
  duplicado: "Duplicação",
  fase_gerada: "Geração da fase",
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  tournaments: "Torneio",
  stages: "Fase",
  phase_routes: "Rota entre fases",
  phase_route_applications: "Aplicação de rota",
  players: "Inscrição",
  people: "Jogador global",
  games: "Jogo global",
  game_pool: "Jogo do torneio",
  matches: "Partida",
  teams: "Dupla ou equipe",
  team_members: "Integrante da dupla ou equipe",
  tournament_reserves: "Reserva",
  tournament_templates: "Modelo reutilizável",
  challonge_links: "Integração externa",
  standing_adjustments: "Bônus ou penalização da classificação",
};

export function auditLabel(action: string, entity: string) {
  return `${AUDIT_ACTION_LABELS[action] ?? "Alteração"} · ${AUDIT_ENTITY_LABELS[entity] ?? "Registro"}`;
}
