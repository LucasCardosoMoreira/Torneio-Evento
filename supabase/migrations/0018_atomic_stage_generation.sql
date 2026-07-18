-- Gera uma fase completa em uma única transação. O bloqueio transacional e a
-- restrição (stage_id, external_id) impedem cliques duplos e gerações concorrentes.
create or replace function public.evento_generate_stage(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  tournament_uuid uuid;
  stage_uuid uuid;
  match_rows jsonb;
  source_ids jsonb;
  applications jsonb;
  generated jsonb;
  reason text;
  inserted_count integer;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'CONFIGURACAO_DE_GERACAO_INVALIDA';
  end if;
  tournament_uuid := nullif(payload->>'tournamentId', '')::uuid;
  stage_uuid := nullif(payload->>'stageId', '')::uuid;
  match_rows := payload->'matches';
  source_ids := coalesce(payload->'sourceStageIds', '[]'::jsonb);
  applications := coalesce(payload->'routeApplications', '[]'::jsonb);
  generated := payload->'generatedData';
  reason := nullif(btrim(payload->>'justification'), '');

  if tournament_uuid is null or stage_uuid is null or jsonb_typeof(match_rows) <> 'array' or
     jsonb_array_length(match_rows) < 1 or jsonb_array_length(match_rows) > 20000 then
    raise exception 'CONFIGURACAO_DE_GERACAO_INVALIDA';
  end if;
  if not exists (select 1 from public.stages where id = stage_uuid and tournament_id = tournament_uuid) then
    raise exception 'FASE_NAO_PERTENCE_AO_TORNEIO';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(stage_uuid::text, 0));
  if exists (select 1 from public.matches where stage_id = stage_uuid) then
    raise exception 'FASE_JA_GERADA';
  end if;
  if exists (
    select 1 from jsonb_array_elements(match_rows) row
    where row->>'tournament_id' <> tournament_uuid::text or row->>'stage_id' <> stage_uuid::text
  ) then
    raise exception 'PARTIDA_FORA_DA_FASE';
  end if;

  insert into public.matches(
    tournament_id, stage_id, external_id, round, position, participants, game_id,
    winner, score, score_data, state, format_data, result_type, score_details,
    notes, confirmed_at, scheduled_at, schedule_status, schedule_notes
  )
  select
    tournament_uuid,
    stage_uuid,
    row->>'external_id',
    (row->>'round')::integer,
    (row->>'position')::integer,
    coalesce(row->'participants', '{}'::jsonb),
    nullif(row->>'game_id', '')::uuid,
    nullif(row->>'winner', ''),
    nullif(row->>'score', ''),
    case when row->'score_data' is null or row->'score_data' = 'null'::jsonb then null else row->'score_data' end,
    coalesce(nullif(row->>'state', ''), 'pending'),
    coalesce(row->'format_data', '{}'::jsonb),
    coalesce(nullif(row->>'result_type', ''), 'regular'),
    coalesce(row->'score_details', '[]'::jsonb),
    nullif(row->>'notes', ''),
    nullif(row->>'confirmed_at', '')::timestamptz,
    nullif(row->>'scheduled_at', '')::timestamptz,
    coalesce(nullif(row->>'schedule_status', ''), 'nao_agendada'),
    nullif(row->>'schedule_notes', '')
  from jsonb_array_elements(match_rows) row;
  get diagnostics inserted_count = row_count;

  update public.stages
  set status = 'in_progress', generated_data = generated
  where id = stage_uuid and tournament_id = tournament_uuid;

  update public.tournaments set status = 'in_progress'
  where id = tournament_uuid and status = 'draft';

  if jsonb_typeof(source_ids) = 'array' then
    update public.stages set status = 'completed'
    where tournament_id = tournament_uuid and id in (
      select value::text::uuid from jsonb_array_elements_text(source_ids)
    );
  end if;

  if jsonb_typeof(applications) = 'array' and jsonb_array_length(applications) > 0 then
    insert into public.phase_route_applications(
      route_id, tournament_id, source_phase_id, destination_phase_id,
      participant_ids, automatic, justification
    )
    select
      (row->>'route_id')::uuid,
      tournament_uuid,
      (row->>'source_phase_id')::uuid,
      nullif(row->>'destination_phase_id', '')::uuid,
      coalesce(
        array(
          select participant_id::uuid
          from jsonb_array_elements_text(row->'participant_ids') as participant(participant_id)
        ),
        '{}'::uuid[]
      ),
      coalesce((row->>'automatic')::boolean, true),
      coalesce(nullif(row->>'justification', ''), reason)
    from jsonb_array_elements(applications) row;
  end if;

  insert into public.audit_events(tournament_id, entity_type, entity_id, action, after_data, justification)
  values (
    tournament_uuid, 'stages', stage_uuid::text, 'fase_gerada',
    jsonb_build_object('matches', inserted_count, 'sourceStageIds', source_ids), reason
  );

  return jsonb_build_object('generated', true, 'matches', inserted_count, 'stageId', stage_uuid);
end;
$$;

revoke all on function public.evento_generate_stage(jsonb) from public, authenticated;
grant execute on function public.evento_generate_stage(jsonb) to anon, service_role;
