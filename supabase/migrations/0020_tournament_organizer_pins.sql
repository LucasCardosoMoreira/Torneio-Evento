-- PIN individual por torneio. Somente as Funções da Vercel conseguem ler ou
-- alterar os hashes; o navegador continua sem acesso direto a este conteúdo.
create table if not exists public.tournament_organizer_pins (
  tournament_id uuid primary key references public.tournaments(id) on delete cascade,
  pin_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tournament_organizer_pin_hash_format check (
    pin_hash ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$'
  )
);

alter table public.tournament_organizer_pins enable row level security;
revoke all on public.tournament_organizer_pins from public, anon, authenticated;
grant select, insert, update, delete on public.tournament_organizer_pins to anon, authenticated, service_role;

drop policy if exists "evento server select" on public.tournament_organizer_pins;
create policy "evento server select" on public.tournament_organizer_pins
  for select to anon, authenticated using (private.evento_server_authorized());
drop policy if exists "evento server insert" on public.tournament_organizer_pins;
create policy "evento server insert" on public.tournament_organizer_pins
  for insert to anon, authenticated with check (private.evento_server_authorized());
drop policy if exists "evento server update" on public.tournament_organizer_pins;
create policy "evento server update" on public.tournament_organizer_pins
  for update to anon, authenticated
  using (private.evento_server_authorized())
  with check (private.evento_server_authorized());
drop policy if exists "evento server delete" on public.tournament_organizer_pins;
create policy "evento server delete" on public.tournament_organizer_pins
  for delete to anon, authenticated using (private.evento_server_authorized());

-- A chamada da função existente e a gravação do PIN acontecem na mesma
-- transação do Postgres: não existe torneio novo sem um PIN correspondente.
create or replace function public.evento_create_tournament_with_pin(payload jsonb, organizer_pin_hash text)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  tournament_id uuid;
begin
  if organizer_pin_hash is null or organizer_pin_hash !~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$' then
    raise exception 'PIN_INVALIDO';
  end if;

  tournament_id := public.evento_create_tournament(payload);
  insert into public.tournament_organizer_pins(tournament_id, pin_hash)
  values (tournament_id, organizer_pin_hash)
  on conflict (tournament_id) do nothing;
  return tournament_id;
end;
$$;

revoke all on function public.evento_create_tournament_with_pin(jsonb, text) from public;
grant execute on function public.evento_create_tournament_with_pin(jsonb, text) to anon, authenticated, service_role;
