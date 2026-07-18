create table if not exists public.standing_adjustments (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  stage_id uuid not null references public.stages(id) on delete cascade,
  participant_id text not null check (length(trim(participant_id)) > 0),
  points numeric not null check (points between -100000 and 100000 and points <> 0),
  reason text not null check (length(trim(reason)) between 3 and 500),
  created_at timestamptz not null default now()
);

create index if not exists standing_adjustments_tournament_idx
  on public.standing_adjustments(tournament_id, created_at desc);
create index if not exists standing_adjustments_stage_participant_idx
  on public.standing_adjustments(stage_id, participant_id);

alter table public.standing_adjustments enable row level security;

drop policy if exists "standing adjustments public read" on public.standing_adjustments;
create policy "standing adjustments public read"
  on public.standing_adjustments for select
  to anon, authenticated
  using (true);

drop policy if exists "evento server insert" on public.standing_adjustments;
drop policy if exists "evento server update" on public.standing_adjustments;
drop policy if exists "evento server delete" on public.standing_adjustments;
create policy "evento server insert"
  on public.standing_adjustments for insert
  to anon, authenticated
  with check (private.evento_server_authorized());
create policy "evento server update"
  on public.standing_adjustments for update
  to anon, authenticated
  using (private.evento_server_authorized())
  with check (private.evento_server_authorized());
create policy "evento server delete"
  on public.standing_adjustments for delete
  to anon, authenticated
  using (private.evento_server_authorized());

grant select, insert, update, delete on public.standing_adjustments to anon, authenticated;
grant all on public.standing_adjustments to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'standing_adjustments'
  ) then
    alter publication supabase_realtime add table public.standing_adjustments;
  end if;
end;
$$;
