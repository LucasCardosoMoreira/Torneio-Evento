-- Multi-stage tournaments: a tournament is now an ordered list of stages,
-- each with its own format. The best-ranked players of one stage advance
-- into the next. Run this in the Supabase SQL Editor of project
-- yqkohfompkelunngtfsh AFTER 0002 (public write policies).

create table stages (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments(id) on delete cascade,
  position integer not null,
  name text not null,
  format_type text not null check (
    format_type in ('round_robin_doubles', 'single_elimination', 'double_elimination')
  ),
  format_config jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  -- How many players advance FROM the previous stage INTO this one.
  -- NULL for the first stage (its players come from the roster directly).
  advance_count integer,
  created_at timestamptz not null default now(),
  unique (tournament_id, position)
);

alter table matches add column stage_id uuid references stages(id) on delete cascade;

-- external_id (e.g. "WB-R1-M1") is only unique within a stage now, since each
-- stage regenerates its own bracket with the same internal id scheme.
alter table matches drop constraint if exists matches_tournament_id_external_id_key;
alter table matches add constraint matches_stage_external_key unique (stage_id, external_id);

create index stages_tournament_id_idx on stages(tournament_id);
create index matches_stage_id_idx on matches(stage_id);

alter table stages enable row level security;
create policy "public read stages" on stages for select using (true);
create policy "public write stages" on stages for all using (true) with check (true);
