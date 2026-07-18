-- Escrita restrita às Funções da Vercel sem depender de um servidor local.
-- O segredo aleatório nunca fica no repositório: somente seu SHA-256.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.evento_server_config (
  singleton boolean primary key default true check (singleton),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  updated_at timestamptz not null default now()
);
insert into private.evento_server_config(singleton, secret_hash)
values (true, 'ba2684f9856d3ad90babbbda0e3efc4a43c77e46ea91de4f31f87123aa5865d3')
on conflict (singleton) do update set secret_hash = excluded.secret_hash, updated_at = now();

create or replace function public.evento_server_authorized()
returns boolean
language sql
stable
security definer
set search_path = private, extensions, pg_temp
as $$
  select coalesce(
    (select secret_hash from private.evento_server_config where singleton)
      = encode(extensions.digest(
          coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-evento-server-secret', ''),
          'sha256'
        ), 'hex'),
    false
  );
$$;
revoke all on function public.evento_server_authorized() from public;
grant execute on function public.evento_server_authorized() to anon, authenticated, service_role;

-- Remove as oito políticas antigas que autorizavam qualquer visitante.
drop policy if exists "public write tournaments" on public.tournaments;
drop policy if exists "public write players" on public.players;
drop policy if exists "public write game_pool" on public.game_pool;
drop policy if exists "public write matches" on public.matches;
drop policy if exists "public write stages" on public.stages;
drop policy if exists "public write people" on public.people;
drop policy if exists "public write games" on public.games;
drop policy if exists "public write phase_routes" on public.phase_routes;
drop policy if exists "authenticated write tournaments" on public.tournaments;
drop policy if exists "authenticated write players" on public.players;
drop policy if exists "authenticated write game_pool" on public.game_pool;
drop policy if exists "authenticated write matches" on public.matches;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'tournaments','players','game_pool','matches','stages','people','games','phase_routes',
    'teams','team_members','tournament_reserves','audit_events','match_events',
    'phase_route_applications','tournament_templates','challonge_links','organizer_login_attempts'
  ] loop
    execute format('drop policy if exists "evento server insert" on public.%I', table_name);
    execute format('drop policy if exists "evento server update" on public.%I', table_name);
    execute format('drop policy if exists "evento server delete" on public.%I', table_name);
    execute format('create policy "evento server insert" on public.%I for insert to anon, authenticated with check (public.evento_server_authorized())', table_name);
    execute format('create policy "evento server update" on public.%I for update to anon, authenticated using (public.evento_server_authorized()) with check (public.evento_server_authorized())', table_name);
    execute format('create policy "evento server delete" on public.%I for delete to anon, authenticated using (public.evento_server_authorized())', table_name);
    execute format('grant insert, update, delete on public.%I to anon, authenticated', table_name);
  end loop;
end;
$$;
grant usage, select on all sequences in schema public to anon, authenticated;

-- A função atômica continua inacessível sem o cabeçalho secreto, pois todas
-- as inserções feitas como anon passam pelas políticas acima.
grant execute on function public.evento_create_tournament(jsonb) to anon, authenticated;

create or replace function public.evento_consume_challonge_budget(request_limit integer default 450)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_month date := date_trunc('month', now())::date;
  new_count integer;
  safe_limit integer := least(greatest(request_limit, 1), 450);
begin
  if not public.evento_server_authorized() then raise exception 'SERVIDOR_NAO_AUTORIZADO'; end if;
  insert into public.challonge_usage(month_start, request_count, updated_at)
  values (current_month, 1, now())
  on conflict (month_start) do update
    set request_count = public.challonge_usage.request_count + 1,
        updated_at = now()
    where public.challonge_usage.request_count < safe_limit
  returning request_count into new_count;
  if new_count is null then raise exception 'CHALLONGE_FREE_LIMIT_REACHED'; end if;
  return new_count;
end;
$$;
revoke all on function public.evento_consume_challonge_budget(integer) from public;
grant execute on function public.evento_consume_challonge_budget(integer) to anon, authenticated, service_role;
