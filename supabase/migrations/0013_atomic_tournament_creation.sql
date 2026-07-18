-- Criação atômica e idempotente do torneio, das fases e das rotas padrão.
alter table public.tournaments add column if not exists creation_key uuid;
create unique index if not exists tournaments_creation_key_unique
  on public.tournaments(creation_key) where creation_key is not null;

create or replace function public.evento_create_tournament(payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  tournament_id uuid;
  request_key uuid;
  tournament_name text;
  phases jsonb;
  phase jsonb;
  format_name text;
  stage_id uuid;
  stage_ids uuid[] := '{}';
  advances integer[] := '{}';
  phase_position integer;
  advance_count integer;
  route_count integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'CONFIGURACAO_INVALIDA';
  end if;

  request_key := nullif(payload->>'requestKey', '')::uuid;
  tournament_name := btrim(coalesce(payload->>'name', ''));
  phases := payload->'phases';

  if request_key is null then raise exception 'CHAVE_DE_CRIACAO_OBRIGATORIA'; end if;
  if length(tournament_name) < 3 or length(tournament_name) > 80 then
    raise exception 'NOME_DO_TORNEIO_INVALIDO';
  end if;
  if jsonb_typeof(phases) <> 'array' or jsonb_array_length(phases) < 1 or jsonb_array_length(phases) > 12 then
    raise exception 'FASES_INVALIDAS';
  end if;

  select id into tournament_id from public.tournaments where creation_key = request_key;
  if tournament_id is not null then return tournament_id; end if;

  phase := phases->0;
  format_name := phase->>'formatType';
  if format_name not in (
    'round_robin_doubles', 'fixed_doubles', 'round_robin', 'single_elimination',
    'double_elimination', 'group_stage', 'swiss'
  ) then raise exception 'FORMATO_INVALIDO'; end if;

  insert into public.tournaments(name, format_type, format_config, status, creation_key)
  values (tournament_name, format_name, coalesce(phase->'formatConfig', '{}'::jsonb), 'draft', request_key)
  on conflict (creation_key) where creation_key is not null do nothing
  returning id into tournament_id;

  if tournament_id is null then
    select id into tournament_id from public.tournaments where creation_key = request_key;
    return tournament_id;
  end if;

  for phase, phase_position in
    select value, ordinality::integer from jsonb_array_elements(phases) with ordinality
  loop
    format_name := phase->>'formatType';
    if format_name not in (
      'round_robin_doubles', 'fixed_doubles', 'round_robin', 'single_elimination',
      'double_elimination', 'group_stage', 'swiss'
    ) then raise exception 'FORMATO_INVALIDO_NA_FASE_%', phase_position; end if;
    if length(btrim(coalesce(phase->>'name', ''))) < 2 or length(btrim(phase->>'name')) > 60 then
      raise exception 'NOME_DA_FASE_INVALIDO_%', phase_position;
    end if;

    advance_count := case when phase_position = 1 then null
      else least(512, greatest(2, coalesce((phase->>'advanceCount')::integer, 4))) end;
    insert into public.stages(
      tournament_id, position, name, format_type, format_config, status, advance_count
    ) values (
      tournament_id, phase_position, btrim(phase->>'name'), format_name,
      coalesce(phase->'formatConfig', '{}'::jsonb), 'pending', advance_count
    ) returning id into stage_id;
    stage_ids := array_append(stage_ids, stage_id);
    advances := array_append(advances, advance_count);
  end loop;

  if array_length(stage_ids, 1) > 1 then
    for route_count in 1..array_length(stage_ids, 1) - 1 loop
      advance_count := coalesce(advances[route_count + 1], 4);
      insert into public.phase_routes(
        tournament_id, source_phase_id, destination_phase_id, route_name, selection_type,
        position_start, position_end, per_group, status_result, max_participants,
        priority, automatic, preserve_seed, config
      ) values (
        tournament_id, stage_ids[route_count], stage_ids[route_count + 1],
        case when advance_count = 1 then '1º colocado' else format('1º ao %sº', advance_count) end,
        'faixa_de_posicoes', 1, advance_count, null, 'classificado', null,
        1, true, true, '{}'::jsonb
      );
      insert into public.phase_routes(
        tournament_id, source_phase_id, destination_phase_id, route_name, selection_type,
        position_start, position_end, per_group, status_result, max_participants,
        priority, automatic, preserve_seed, config
      ) values (
        tournament_id, stage_ids[route_count], null, format('%sº em diante', advance_count + 1),
        'eliminacao', advance_count + 1, null, null, 'eliminado', null,
        2, true, true, '{}'::jsonb
      );
    end loop;
  end if;

  insert into public.audit_events(tournament_id, entity_type, entity_id, action, after_data)
  values (tournament_id, 'tournaments', tournament_id::text, 'criado', jsonb_build_object(
    'name', tournament_name, 'phaseCount', jsonb_array_length(phases), 'creationKey', request_key
  ));

  return tournament_id;
end;
$$;

revoke all on function public.evento_create_tournament(jsonb) from public, anon, authenticated;
grant execute on function public.evento_create_tournament(jsonb) to service_role;
