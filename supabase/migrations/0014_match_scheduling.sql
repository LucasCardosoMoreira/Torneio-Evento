alter table public.matches
  add column if not exists scheduled_at timestamptz,
  add column if not exists schedule_status text not null default 'nao_agendada',
  add column if not exists schedule_notes text;

alter table public.matches drop constraint if exists matches_schedule_status_check;
alter table public.matches add constraint matches_schedule_status_check check (
  schedule_status in ('nao_agendada', 'agendada', 'reagendada', 'adiada', 'antecipada')
);
alter table public.matches drop constraint if exists matches_schedule_notes_check;
alter table public.matches add constraint matches_schedule_notes_check check (
  schedule_notes is null or length(btrim(schedule_notes)) between 1 and 500
);
create index if not exists matches_scheduled_at_idx
  on public.matches(tournament_id, scheduled_at) where scheduled_at is not null;
