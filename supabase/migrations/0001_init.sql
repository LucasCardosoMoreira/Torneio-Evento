-- Torneio Multigames — initial schema.
--
-- Bracket linkage (winnerNextMatchId / loserNextMatchId produced by the
-- format generators in src/lib/formats/**) is stored inside matches.format_data,
-- referencing sibling rows by their `external_id` (the generator's own string
-- id, e.g. "WB-R1-M1") rather than a separate bracket_nodes table with real
-- foreign keys — the generators emit a full batch of matches at once, and
-- cross-referencing by external_id avoids a two-pass insert-then-patch-FKs
-- step for what is otherwise just graph edges within one tournament.

create table tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  format_type text not null check (
    format_type in ('round_robin_doubles', 'single_elimination', 'double_elimination')
  ),
  format_config jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'in_progress', 'completed')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table players (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments(id) on delete cascade,
  name text not null,
  seed integer,
  created_at timestamptz not null default now()
);

create table game_pool (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments(id) on delete cascade,
  name text not null,
  category text,
  mode_config jsonb not null default '{}'::jsonb
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments(id) on delete cascade,
  external_id text not null,
  round integer not null,
  position integer not null,
  participants jsonb not null default '{}'::jsonb,
  game_id uuid references game_pool(id),
  winner text,
  score text,
  state text not null default 'pending' check (state in ('pending', 'in_progress', 'done')),
  format_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (tournament_id, external_id)
);

create index players_tournament_id_idx on players(tournament_id);
create index game_pool_tournament_id_idx on game_pool(tournament_id);
create index matches_tournament_id_idx on matches(tournament_id);

alter table tournaments enable row level security;
alter table players enable row level security;
alter table game_pool enable row level security;
alter table matches enable row level security;

-- MVP policy: anyone with the link can read (so players/spectators can watch
-- the live scoreboard without an account); only the logged-in organizer can
-- write. Single-organizer app for now — tighten to created_by-scoped writes
-- later if multiple organizers ever share one Supabase project.
create policy "public read tournaments" on tournaments for select using (true);
create policy "authenticated write tournaments" on tournaments for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "public read players" on players for select using (true);
create policy "authenticated write players" on players for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "public read game_pool" on game_pool for select using (true);
create policy "authenticated write game_pool" on game_pool for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

create policy "public read matches" on matches for select using (true);
create policy "authenticated write matches" on matches for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
