-- A função que compara o segredo fica fora do esquema exposto pelo PostgREST.
create or replace function private.evento_server_authorized()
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
revoke all on function private.evento_server_authorized() from public;
grant usage on schema private to anon, authenticated, service_role;
grant execute on function private.evento_server_authorized() to anon, authenticated, service_role;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'tournaments','players','game_pool','matches','stages','people','games','phase_routes',
    'teams','team_members','tournament_reserves','audit_events','match_events',
    'phase_route_applications','tournament_templates','challonge_links',
    'organizer_login_attempts','challonge_usage'
  ] loop
    execute format('drop policy if exists "evento server insert" on public.%I', table_name);
    execute format('drop policy if exists "evento server update" on public.%I', table_name);
    execute format('drop policy if exists "evento server delete" on public.%I', table_name);
    execute format('create policy "evento server insert" on public.%I for insert to anon, authenticated with check (private.evento_server_authorized())', table_name);
    execute format('create policy "evento server update" on public.%I for update to anon, authenticated using (private.evento_server_authorized()) with check (private.evento_server_authorized())', table_name);
    execute format('create policy "evento server delete" on public.%I for delete to anon, authenticated using (private.evento_server_authorized())', table_name);
    execute format('grant insert, update, delete on public.%I to anon, authenticated', table_name);
  end loop;
end;
$$;

drop function if exists public.evento_server_authorized();

create or replace function public.evento_consume_challonge_budget(request_limit integer default 450)
returns integer
language plpgsql
security invoker
set search_path = public, private, pg_temp
as $$
declare
  current_month date := date_trunc('month', now())::date;
  new_count integer;
  safe_limit integer := least(greatest(request_limit, 1), 450);
begin
  if not private.evento_server_authorized() then raise exception 'SERVIDOR_NAO_AUTORIZADO'; end if;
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
