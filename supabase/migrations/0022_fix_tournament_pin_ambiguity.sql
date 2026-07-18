-- Evita colisão entre a variável PL/pgSQL e a coluna tournament_id.
-- O erro acontecia especificamente na cláusula ON CONFLICT da gravação do PIN.
create or replace function public.evento_create_tournament_with_pin(
  payload jsonb,
  organizer_pin_hash text
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  created_tournament_id uuid;
begin
  if organizer_pin_hash is null or organizer_pin_hash !~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$' then
    raise exception 'PIN_INVALIDO';
  end if;

  created_tournament_id := public.evento_create_tournament(payload);

  insert into public.tournament_organizer_pins(tournament_id, pin_hash)
  values (created_tournament_id, organizer_pin_hash)
  on conflict on constraint tournament_organizer_pins_pkey do nothing;

  return created_tournament_id;
end;
$$;

revoke all on function public.evento_create_tournament_with_pin(jsonb, text) from public;
grant execute on function public.evento_create_tournament_with_pin(jsonb, text)
  to anon, authenticated, service_role;
