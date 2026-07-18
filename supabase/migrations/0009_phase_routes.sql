-- ============================================================================
-- EVENTO — rotas de saída das fases.
--
-- Rode DEPOIS de 0008. Seguro rodar mais de uma vez. Aditiva.
--
-- Substitui o modelo rígido `stages.advance_count` ("os N melhores vão para a
-- fase seguinte"), que não sabia expressar repescagem, eliminação explícita
-- nem ramificação. A coluna antiga NÃO é removida: torneios já criados ainda
-- dependem dela, e o código cai de volta nela quando uma fase não tem rotas.
--
-- Exemplo que passa a ser possível:
--   Fase 1: 1º ao 6º -> Fase 3 | 7º ao 9º -> Fase 2 | 10º+ -> eliminados
--   Fase 2: 1º -> Fase 3       | demais -> eliminados
--   Fase 3: recebe 7 e cria 1 folga automática
-- ============================================================================

create table if not exists phase_routes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments(id) on delete cascade,
  source_phase_id uuid not null references stages(id) on delete cascade,
  -- NULL = ninguém avança: é o que "eliminado" e o pódio significam.
  destination_phase_id uuid references stages(id) on delete cascade,
  route_name text not null,
  selection_type text not null check (
    selection_type in (
      'faixa_de_posicoes',
      'posicao_exata',
      'melhores_gerais',
      'melhores_por_grupo',
      'melhores_terceiros',
      'campeao_da_fase',
      'vice_da_fase',
      'todos_os_ativos',
      'eliminacao'
    )
  ),
  -- 1-based e inclusivo. position_end NULL = faixa aberta ("10º em diante").
  position_start integer,
  position_end integer,
  per_group integer,
  status_result text not null check (
    status_result in (
      'classificacao_direta',
      'classificado',
      'repescagem',
      'eliminado',
      'campeao',
      'vice_campeao',
      'terceiro_lugar',
      'aguardando'
    )
  ),
  max_participants integer,
  priority integer not null default 1,
  automatic boolean not null default true,
  preserve_seed boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Uma fase não pode mandar participantes de volta para ela mesma: o torneio
  -- nunca terminaria. Barrado no banco, além da validação da interface.
  constraint phase_routes_sem_autorreferencia
    check (destination_phase_id is null or destination_phase_id <> source_phase_id),

  -- Faixa invertida (8º ao 3º) não seleciona ninguém e seria um erro silencioso.
  constraint phase_routes_faixa_valida
    check (
      position_start is null
      or position_end is null
      or position_start <= position_end
    ),

  constraint phase_routes_posicao_positiva
    check (position_start is null or position_start >= 1),

  -- "Eliminado" que vai para outra fase é contradição em termos.
  constraint phase_routes_eliminado_sem_destino
    check (status_result <> 'eliminado' or destination_phase_id is null),

  constraint phase_routes_nome_len
    check (length(btrim(route_name)) between 1 and 60),

  constraint phase_routes_max_range
    check (max_participants is null or max_participants between 1 and 512)
);

create index if not exists phase_routes_tournament_idx on phase_routes(tournament_id);
create index if not exists phase_routes_source_idx on phase_routes(source_phase_id);
create index if not exists phase_routes_destination_idx on phase_routes(destination_phase_id);

alter table phase_routes enable row level security;
drop policy if exists "public read phase_routes" on phase_routes;
drop policy if exists "public write phase_routes" on phase_routes;
create policy "public read phase_routes" on phase_routes for select using (true);
create policy "public write phase_routes" on phase_routes for all using (true) with check (true);
