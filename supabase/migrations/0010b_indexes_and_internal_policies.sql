-- Ajustes indicados pelo consultor de desempenho após 0010.

drop index if exists public.team_members_titular_unico_idx;
create index if not exists team_members_titular_idx
  on public.team_members(player_id)
  where role = 'titular';

create index if not exists match_events_tournament_idx
  on public.match_events(tournament_id, created_at desc);
create index if not exists phase_route_applications_route_idx
  on public.phase_route_applications(route_id);
create index if not exists phase_route_applications_source_idx
  on public.phase_route_applications(source_phase_id);
create index if not exists phase_route_applications_destination_idx
  on public.phase_route_applications(destination_phase_id);
create index if not exists tournament_reserves_person_idx
  on public.tournament_reserves(person_id);
create index if not exists tournaments_created_by_idx
  on public.tournaments(created_by);

-- As duas tabelas são internas. A política nomeada deixa explícito para o
-- consultor que só o papel de servidor pode acessá-las; anon não recebe nada.
drop policy if exists "server only challonge usage" on public.challonge_usage;
create policy "server only challonge usage" on public.challonge_usage
  for all to service_role using (true) with check (true);
drop policy if exists "server only organizer attempts" on public.organizer_login_attempts;
create policy "server only organizer attempts" on public.organizer_login_attempts
  for all to service_role using (true) with check (true);

