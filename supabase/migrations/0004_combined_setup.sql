-- ============================================================================
-- EVENTO — rode este bloco INTEIRO no SQL Editor do Supabase.
--
-- Ele faz duas coisas:
--   1. Libera a escrita sem login (corrige o erro "row-level security policy").
--   2. Cria a tabela de fases (stages), permitindo vários formatos por torneio.
--
-- É seguro rodar mais de uma vez: usa "if exists" / "if not exists".
--
-- AVISO DE SEGURANÇA: com estas políticas, QUALQUER pessoa com o link pode
-- criar, alterar e apagar torneios e resultados. É o modelo "app aberto",
-- escolhido conscientemente. Não divulgue o link publicamente.
-- ============================================================================

-- 1. Escrita pública (substitui as políticas que exigiam login) -------------

drop policy if exists "authenticated write tournaments" on tournaments;
drop policy if exists "authenticated write players" on players;
drop policy if exists "authenticated write game_pool" on game_pool;
drop policy if exists "authenticated write matches" on matches;

drop policy if exists "public write tournaments" on tournaments;
drop policy if exists "public write players" on players;
drop policy if exists "public write game_pool" on game_pool;
drop policy if exists "public write matches" on matches;

create policy "public write tournaments" on tournaments for all using (true) with check (true);
create policy "public write players" on players for all using (true) with check (true);
create policy "public write game_pool" on game_pool for all using (true) with check (true);
create policy "public write matches" on matches for all using (true) with check (true);

-- created_by referenciava auth.users e não é mais preenchido (não há login).
alter table tournaments alter column created_by drop not null;

-- 2. Fases (stages) ---------------------------------------------------------

create table if not exists stages (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments(id) on delete cascade,
  position integer not null,
  name text not null,
  format_type text not null check (
    format_type in ('round_robin_doubles', 'single_elimination', 'double_elimination')
  ),
  format_config jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  -- Quantos jogadores avançam DA fase anterior PARA esta. NULL na 1ª fase.
  advance_count integer,
  created_at timestamptz not null default now(),
  unique (tournament_id, position)
);

alter table matches add column if not exists stage_id uuid references stages(id) on delete cascade;

-- external_id ("WB-R1-M1") só é único dentro de uma fase, já que cada fase
-- gera sua própria chave com o mesmo esquema de ids.
alter table matches drop constraint if exists matches_tournament_id_external_id_key;
alter table matches drop constraint if exists matches_stage_external_key;
alter table matches add constraint matches_stage_external_key unique (stage_id, external_id);

create index if not exists stages_tournament_id_idx on stages(tournament_id);
create index if not exists matches_stage_id_idx on matches(stage_id);

alter table stages enable row level security;
drop policy if exists "public read stages" on stages;
drop policy if exists "public write stages" on stages;
create policy "public read stages" on stages for select using (true);
create policy "public write stages" on stages for all using (true) with check (true);
