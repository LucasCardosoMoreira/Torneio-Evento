-- A mesma pessoa só pode ocupar uma inscrição por torneio. Inscrições antigas
-- sem person_id continuam permitidas para preservar históricos desvinculados.
create unique index if not exists players_tournament_person_unique
  on public.players(tournament_id, person_id)
  where person_id is not null;
