-- Permite que o assistente de criação grave as rotas escolhidas pelo
-- organizador na mesma transação que cria torneio, fases e PIN.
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
  routes jsonb;
  route jsonb;
  format_name text;
  stage_id uuid;
  stage_ids uuid[] := '{}';
  advances integer[] := '{}';
  phase_position integer;
  advance_count integer;
  route_count integer;
  custom_routes boolean := false;
  source_index integer;
  destination_index integer;
  route_name text;
  route_type text;
  route_start integer;
  route_end integer;
  route_situation text;
  route_priority integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'CONFIGURACAO_INVALIDA';
  end if;

  request_key := nullif(payload->>'requestKey', '')::uuid;
  tournament_name := btrim(coalesce(payload->>'name', ''));
  phases := payload->'phases';
  routes := payload->'routes';

  if request_key is null then raise exception 'CHAVE_DE_CRIACAO_OBRIGATORIA'; end if;
  if length(tournament_name) < 3 or length(tournament_name) > 80 then
    raise exception 'NOME_DO_TORNEIO_INVALIDO';
  end if;
  if jsonb_typeof(phases) <> 'array' or jsonb_array_length(phases) < 1 or jsonb_array_length(phases) > 12 then
    raise exception 'FASES_INVALIDAS';
  end if;
  if routes is not null then
    if jsonb_typeof(routes) <> 'array' or jsonb_array_length(routes) > 144 then
      raise exception 'ROTAS_INVALIDAS';
    end if;
    custom_routes := true;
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

  if custom_routes then
    for route in select value from jsonb_array_elements(routes)
    loop
      source_index := (route->>'sourcePhaseIndex')::integer + 1;
      destination_index := case
        when route->>'destinationPhaseIndex' is null then null
        else (route->>'destinationPhaseIndex')::integer + 1
      end;
      route_name := btrim(coalesce(route->>'name', ''));
      route_type := route->>'type';
      route_start := (route->>'positionStart')::integer;
      route_end := nullif(route->>'positionEnd', '')::integer;
      route_situation := route->>'situation';
      route_priority := (route->>'priority')::integer;

      if source_index < 1 or source_index > array_length(stage_ids, 1) then
        raise exception 'FASE_DE_ORIGEM_INVALIDA';
      end if;
      if destination_index is not null and (
        destination_index < 1 or destination_index > array_length(stage_ids, 1)
        or destination_index = source_index
      ) then
        raise exception 'FASE_DE_DESTINO_INVALIDA';
      end if;
      if length(route_name) < 1 or length(route_name) > 60 then
        raise exception 'NOME_DA_ROTA_INVALIDO';
      end if;
      if route_type not in ('faixa_de_posicoes', 'eliminacao') then
        raise exception 'TIPO_DA_ROTA_INVALIDO';
      end if;
      if route_start < 1 or route_start > 512 or route_end is not null and (route_end < route_start or route_end > 512) then
        raise exception 'FAIXA_DA_ROTA_INVALIDA';
      end if;
      if route_situation not in ('classificacao_direta', 'classificado', 'repescagem', 'eliminado') then
        raise exception 'SITUACAO_DA_ROTA_INVALIDA';
      end if;
      if (route_situation = 'eliminado') <> (destination_index is null) then
        raise exception 'DESTINO_DA_ROTA_INCOMPATIVEL';
      end if;
      if route_priority < 1 or route_priority > 144 then
        raise exception 'PRIORIDADE_DA_ROTA_INVALIDA';
      end if;

      insert into public.phase_routes(
        tournament_id, source_phase_id, destination_phase_id, route_name, selection_type,
        position_start, position_end, per_group, status_result, max_participants,
        priority, automatic, preserve_seed, config
      ) values (
        tournament_id, stage_ids[source_index],
        case when destination_index is null then null else stage_ids[destination_index] end,
        route_name, route_type, route_start, route_end, null, route_situation, null,
        route_priority, coalesce((route->>'automatic')::boolean, true),
        coalesce((route->>'preserveSeed')::boolean, true), '{}'::jsonb
      );
    end loop;
  elsif array_length(stage_ids, 1) > 1 then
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
    'name', tournament_name,
    'phaseCount', jsonb_array_length(phases),
    'routeCount', case when custom_routes then jsonb_array_length(routes) else greatest(jsonb_array_length(phases) - 1, 0) * 2 end,
    'creationKey', request_key
  ));

  return tournament_id;
end;
$$;

revoke all on function public.evento_create_tournament(jsonb) from public;
grant execute on function public.evento_create_tournament(jsonb) to anon, authenticated, service_role;
