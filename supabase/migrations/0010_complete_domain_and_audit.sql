-- EVENTO — modelo persistente para segurança, histórico e formatos completos.
-- Migração aditiva: a remoção das políticas públicas de escrita fica em uma
-- migração separada, aplicada somente depois que a Vercel possuir a chave
-- secreta e o PIN do organizador.

alter table public.tournaments drop constraint if exists tournaments_format_type_check;
alter table public.tournaments add constraint tournaments_format_type_check check (
  format_type in (
    'round_robin_doubles', 'fixed_doubles', 'round_robin',
    'single_elimination', 'double_elimination', 'group_stage', 'swiss'
  )
);

alter table public.stages drop constraint if exists stages_format_type_check;
alter table public.stages add constraint stages_format_type_check check (
  format_type in (
    'round_robin_doubles', 'fixed_doubles', 'round_robin',
    'single_elimination', 'double_elimination', 'group_stage', 'swiss'
  )
);

-- Duplas/equipes persistidas por fase. Uma inscrição não pode integrar duas
-- equipes titulares na mesma fase; reservas continuam possíveis.
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  stage_id uuid not null references public.stages(id) on delete cascade,
  name text not null,
  seed integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint teams_name_len check (length(btrim(name)) between 1 and 60),
  constraint teams_seed_positive check (seed is null or seed >= 1),
  unique (stage_id, name)
);

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  role text not null default 'titular' check (role in ('titular', 'reserva')),
  created_at timestamptz not null default now(),
  unique (team_id, player_id)
);

create unique index if not exists team_members_titular_unico_idx
  on public.team_members(player_id)
  where role = 'titular';
create index if not exists teams_tournament_id_idx on public.teams(tournament_id);
create index if not exists teams_stage_id_idx on public.teams(stage_id);
create index if not exists team_members_team_id_idx on public.team_members(team_id);
create index if not exists team_members_player_id_idx on public.team_members(player_id);

-- Reservas do torneio permanecem fora das chaves até serem promovidos.
create table if not exists public.tournament_reserves (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  name_snapshot text not null,
  notes text,
  created_at timestamptz not null default now(),
  constraint reserves_name_len check (length(btrim(name_snapshot)) between 1 and 60),
  constraint reserves_notes_len check (notes is null or length(notes) <= 300),
  unique (tournament_id, person_id)
);
create index if not exists tournament_reserves_tournament_idx
  on public.tournament_reserves(tournament_id);

-- Resultado rico. score_data continua guardando o placar agregado para
-- compatibilidade; score_details registra sets, mapas, rounds ou corridas.
alter table public.matches drop constraint if exists matches_state_check;
alter table public.matches add constraint matches_state_check
  check (state in ('pending', 'in_progress', 'done', 'cancelled'));
alter table public.matches add column if not exists result_type text not null default 'regular';
alter table public.matches add column if not exists score_details jsonb not null default '[]'::jsonb;
alter table public.matches add column if not exists notes text;
alter table public.matches add column if not exists result_version integer not null default 0;
alter table public.matches add column if not exists confirmed_at timestamptz;
alter table public.matches add column if not exists updated_at timestamptz not null default now();
alter table public.matches drop constraint if exists matches_result_type_check;
alter table public.matches add constraint matches_result_type_check
  check (result_type in ('regular', 'empate', 'wo', 'cancelado'));
alter table public.matches drop constraint if exists matches_notes_len;
alter table public.matches add constraint matches_notes_len
  check (notes is null or length(notes) <= 500);
alter table public.matches drop constraint if exists matches_result_version_range;
alter table public.matches add constraint matches_result_version_range
  check (result_version between 0 and 10000);
create index if not exists matches_game_id_idx on public.matches(game_id);

-- Capacidade e regras globais do jogo são validadas antes do sorteio.
alter table public.games add column if not exists min_participants integer not null default 2;
alter table public.games add column if not exists max_participants integer;
alter table public.games add column if not exists supported_modes text[] not null default array['individual']::text[];
alter table public.games add column if not exists rules jsonb not null default '{}'::jsonb;
alter table public.games drop constraint if exists games_capacity_check;
alter table public.games add constraint games_capacity_check check (
  min_participants between 1 and 512
  and (max_participants is null or max_participants between min_participants and 512)
);

-- Auditoria geral, histórico de resultado e aplicações de rotas.
create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  tournament_id uuid references public.tournaments(id) on delete set null,
  entity_type text not null,
  entity_id text,
  action text not null,
  actor text not null default 'organizador',
  before_data jsonb,
  after_data jsonb,
  justification text,
  request_id text,
  created_at timestamptz not null default now(),
  constraint audit_entity_len check (length(entity_type) between 1 and 60),
  constraint audit_action_len check (length(action) between 1 and 60),
  constraint audit_justification_len check (justification is null or length(justification) <= 500)
);
create index if not exists audit_events_tournament_idx
  on public.audit_events(tournament_id, created_at desc);
create index if not exists audit_events_entity_idx
  on public.audit_events(entity_type, entity_id, created_at desc);

create table if not exists public.match_events (
  id bigint generated always as identity primary key,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  action text not null check (action in (
    'resultado_registrado', 'resultado_editado', 'partida_reaberta',
    'partida_cancelada', 'partida_reagendada'
  )),
  previous_data jsonb,
  new_data jsonb,
  justification text,
  created_at timestamptz not null default now(),
  constraint match_events_justification_len
    check (justification is null or length(btrim(justification)) between 1 and 500)
);
create index if not exists match_events_match_idx
  on public.match_events(match_id, created_at desc);

create table if not exists public.phase_route_applications (
  id bigint generated always as identity primary key,
  route_id uuid not null references public.phase_routes(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  source_phase_id uuid not null references public.stages(id) on delete cascade,
  destination_phase_id uuid references public.stages(id) on delete set null,
  participant_ids uuid[] not null default '{}',
  automatic boolean not null,
  justification text,
  applied_at timestamptz not null default now(),
  constraint route_application_justification check (
    automatic or length(btrim(coalesce(justification, ''))) between 1 and 500
  )
);
create index if not exists phase_route_applications_tournament_idx
  on public.phase_route_applications(tournament_id, applied_at desc);

-- Modelos reutilizáveis e orçamento gratuito do Challonge.
create table if not exists public.tournament_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  definition jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tournament_templates_name_len check (length(btrim(name)) between 1 and 80),
  constraint tournament_templates_description_len check (description is null or length(description) <= 300)
);

create table if not exists public.challonge_links (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null unique references public.tournaments(id) on delete cascade,
  external_tournament_id text not null,
  external_url text,
  last_synced_at timestamptz,
  sync_status text not null default 'manual' check (sync_status in ('manual', 'sincronizando', 'sincronizado', 'erro')),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.challonge_usage (
  month_start date primary key,
  request_count integer not null default 0 check (request_count between 0 and 450),
  updated_at timestamptz not null default now()
);

-- Tentativas de PIN ficam inacessíveis ao navegador e expiram naturalmente.
create table if not exists public.organizer_login_attempts (
  fingerprint text primary key,
  failed_count integer not null default 0 check (failed_count between 0 and 1000),
  first_failed_at timestamptz not null default now(),
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Leitura pública somente para entidades exibidas. As tabelas internas não
-- recebem políticas públicas. A escrita aberta antiga será removida em 0011.
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.tournament_reserves enable row level security;
alter table public.audit_events enable row level security;
alter table public.match_events enable row level security;
alter table public.phase_route_applications enable row level security;
alter table public.tournament_templates enable row level security;
alter table public.challonge_links enable row level security;
alter table public.challonge_usage enable row level security;
alter table public.organizer_login_attempts enable row level security;

drop policy if exists "public read teams" on public.teams;
create policy "public read teams" on public.teams for select to anon, authenticated using (true);
drop policy if exists "public read team members" on public.team_members;
create policy "public read team members" on public.team_members for select to anon, authenticated using (true);
drop policy if exists "public read reserves" on public.tournament_reserves;
create policy "public read reserves" on public.tournament_reserves for select to anon, authenticated using (true);
drop policy if exists "public read audit" on public.audit_events;
create policy "public read audit" on public.audit_events for select to anon, authenticated using (true);
drop policy if exists "public read match events" on public.match_events;
create policy "public read match events" on public.match_events for select to anon, authenticated using (true);
drop policy if exists "public read route applications" on public.phase_route_applications;
create policy "public read route applications" on public.phase_route_applications for select to anon, authenticated using (true);
drop policy if exists "public read templates" on public.tournament_templates;
create policy "public read templates" on public.tournament_templates for select to anon, authenticated using (true);
drop policy if exists "public read challonge links" on public.challonge_links;
create policy "public read challonge links" on public.challonge_links for select to anon, authenticated using (true);

-- Evita duplicação de resultado e incrementa a versão em toda alteração.
create or replace function public.evento_match_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if row(new.winner, new.score_data, new.score_details, new.result_type, new.state)
     is distinct from
     row(old.winner, old.score_data, old.score_details, old.result_type, old.state) then
    new.result_version := old.result_version + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists evento_match_version_trigger on public.matches;
create trigger evento_match_version_trigger
before update on public.matches
for each row execute function public.evento_match_version();

-- Realtime das entidades visíveis. Blocos idempotentes porque ALTER
-- PUBLICATION não possui IF NOT EXISTS para tabelas.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'tournaments','stages','players','matches','game_pool','phase_routes',
    'teams','team_members','match_events','phase_route_applications'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;

