-- APLICAR SOMENTE depois de configurar na Vercel:
--   SUPABASE_SECRET_KEY, ORGANIZER_PIN_HASH e ORGANIZER_SESSION_SECRET.
-- Mantém leitura pública e remove completamente escrita anônima.

drop policy if exists "public write tournaments" on public.tournaments;
drop policy if exists "public write players" on public.players;
drop policy if exists "public write game_pool" on public.game_pool;
drop policy if exists "public write matches" on public.matches;
drop policy if exists "public write stages" on public.stages;
drop policy if exists "public write people" on public.people;
drop policy if exists "public write games" on public.games;
drop policy if exists "public write phase_routes" on public.phase_routes;

-- Concede somente leitura aos papéis expostos. A chave secreta usa um papel
-- de servidor e continua podendo executar as mutações protegidas.
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
grant select on public.tournaments, public.players, public.game_pool, public.matches,
  public.stages, public.people, public.games, public.phase_routes, public.teams,
  public.team_members, public.tournament_reserves, public.audit_events,
  public.match_events, public.phase_route_applications, public.tournament_templates,
  public.challonge_links to anon, authenticated;

