-- ============================================================================
-- EVENTO — cadastros globais de jogadores/jogos + placar detalhado.
--
-- Rode DEPOIS de 0004_combined_setup.sql. Seguro rodar mais de uma vez.
--
-- Estratégia: puramente ADITIVA. Nada é apagado nem renomeado.
--   * `people` e `games` são os cadastros GLOBAIS, reutilizáveis entre torneios.
--   * `players` e `game_pool` continuam sendo a inscrição/seleção DAQUELE
--     torneio — as partidas já referenciam esses ids, então mexer neles
--     quebraria torneios existentes. Eles apenas ganham um vínculo opcional
--     com o cadastro global.
-- ============================================================================

-- 1. Cadastro global de jogadores -------------------------------------------

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  nickname text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Vínculo do jogador inscrito num torneio com o cadastro global.
-- Nullable: torneios antigos têm jogadores digitados à mão, sem cadastro.
alter table players add column if not exists person_id uuid references people(id);

create index if not exists players_person_id_idx on players(person_id);

-- 2. Cadastro global de jogos -----------------------------------------------

create table if not exists games (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  platform text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table game_pool add column if not exists game_ref_id uuid references games(id);

create index if not exists game_pool_game_ref_id_idx on game_pool(game_ref_id);

-- 3. Placar detalhado --------------------------------------------------------

-- Ex.: {"home": 4, "away": 2, "display": "4 x 2"}. Nullable: o resultado pode
-- ser registrado só com o vencedor, sem placar.
alter table matches add column if not exists score_data jsonb;

-- 4. RLS dos novos cadastros (modelo aberto, coerente com 0004) --------------

alter table people enable row level security;
drop policy if exists "public read people" on people;
drop policy if exists "public write people" on people;
create policy "public read people" on people for select using (true);
create policy "public write people" on people for all using (true) with check (true);

alter table games enable row level security;
drop policy if exists "public read games" on games;
drop policy if exists "public write games" on games;
create policy "public read games" on games for select using (true);
create policy "public write games" on games for all using (true) with check (true);

-- 5. Backfill: promove o que já existe para os cadastros globais -------------
-- Assim os jogos/jogadores dos torneios já criados aparecem nas listas
-- globais em vez de o usuário ter que redigitar tudo.

insert into people (name)
select distinct p.name
from players p
where p.person_id is null
  and not exists (select 1 from people g where lower(g.name) = lower(p.name));

update players p
set person_id = g.id
from people g
where p.person_id is null and lower(g.name) = lower(p.name);

insert into games (name, category)
select distinct on (lower(gp.name)) gp.name, gp.category
from game_pool gp
where gp.game_ref_id is null
  and not exists (select 1 from games g where lower(g.name) = lower(gp.name))
order by lower(gp.name), gp.name;

update game_pool gp
set game_ref_id = g.id
from games g
where gp.game_ref_id is null and lower(g.name) = lower(gp.name);
