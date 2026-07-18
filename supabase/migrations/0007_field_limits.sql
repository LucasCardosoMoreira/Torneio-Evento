-- ============================================================================
-- EVENTO — limites de tamanho nos campos de texto.
--
-- Rode DEPOIS de 0006. Seguro rodar mais de uma vez.
--
-- POR QUE NO BANCO: o app é aberto (sem login), então qualquer pessoa pode
-- chamar a API REST do Supabase direto, sem passar pelo formulário. O
-- maxlength do <input> é só conforto para quem digita — quem quiser encher o
-- banco ignora o formulário. Só um CHECK no banco realmente impede.
--
-- Os limites são folgados para uso real e apertados o suficiente para que
-- ninguém grave um livro num campo de nome.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Normalização ANTES dos CHECK.
--
-- Os CHECK exigem `length(btrim(name)) between 1 and N`, ou seja, duas coisas:
-- não pode passar de N, e não pode ser vazio/só espaços. Portanto o preparo
-- tem que cobrir OS DOIS LADOS — cortar o que é longo demais E dar nome ao que
-- está em branco. Tratar só o excesso faz o ALTER falhar com
-- "is violated by some row" se existir um registro em branco.
--
-- Registros em branco recebem um rótulo em vez de serem apagados: uma migração
-- não deve destruir dados silenciosamente. O que sobrar é visível na interface
-- e pode ser excluído pelo botão "Excluir".
-- ---------------------------------------------------------------------------

update tournaments set name = left(name, 80) where length(name) > 80;
update tournaments set name = 'Torneio sem nome' where length(btrim(name)) = 0;

update stages set name = left(name, 60) where length(name) > 60;
update stages set name = 'Fase sem nome' where length(btrim(name)) = 0;

update players set name = left(name, 60) where length(name) > 60;
update players set name = 'Jogador sem nome' where length(btrim(name)) = 0;

update game_pool set name = left(name, 80) where length(name) > 80;
update game_pool set name = 'Jogo sem nome' where length(btrim(name)) = 0;
update game_pool set category = left(category, 30) where length(category) > 30;
update game_pool set category = null where length(btrim(category)) = 0;

update people set name = left(name, 60) where length(name) > 60;
update people set name = 'Jogador sem nome' where length(btrim(name)) = 0;
update people set nickname = left(nickname, 30) where length(nickname) > 30;
update people set nickname = null where length(btrim(nickname)) = 0;

update games set name = left(name, 80) where length(name) > 80;
update games set name = 'Jogo sem nome' where length(btrim(name)) = 0;
update games set category = left(category, 30) where length(category) > 30;
update games set category = null where length(btrim(category)) = 0;
update games set platform = left(platform, 30) where length(platform) > 30;
update games set platform = null where length(btrim(platform)) = 0;

-- Placar fora da faixa (0–999) também faria o CHECK falhar.
update matches set score_data = null
where score_data is not null
  and (
    (score_data->>'home')::int not between 0 and 999
    or (score_data->>'away')::int not between 0 and 999
  );

alter table tournaments drop constraint if exists tournaments_name_len;
alter table tournaments add constraint tournaments_name_len
  check (length(btrim(name)) between 1 and 80);

alter table stages drop constraint if exists stages_name_len;
alter table stages add constraint stages_name_len
  check (length(btrim(name)) between 1 and 60);

alter table players drop constraint if exists players_name_len;
alter table players add constraint players_name_len
  check (length(btrim(name)) between 1 and 60);

alter table game_pool drop constraint if exists game_pool_name_len;
alter table game_pool add constraint game_pool_name_len
  check (length(btrim(name)) between 1 and 80);

alter table game_pool drop constraint if exists game_pool_category_len;
alter table game_pool add constraint game_pool_category_len
  check (category is null or length(category) <= 30);

alter table people drop constraint if exists people_name_len;
alter table people add constraint people_name_len
  check (length(btrim(name)) between 1 and 60);

alter table people drop constraint if exists people_nickname_len;
alter table people add constraint people_nickname_len
  check (nickname is null or length(nickname) <= 30);

alter table games drop constraint if exists games_name_len;
alter table games add constraint games_name_len
  check (length(btrim(name)) between 1 and 80);

alter table games drop constraint if exists games_category_len;
alter table games add constraint games_category_len
  check (category is null or length(category) <= 30);

alter table games drop constraint if exists games_platform_len;
alter table games add constraint games_platform_len
  check (platform is null or length(platform) <= 30);

-- Placar: impede número negativo e valores absurdos que quebrariam o layout
-- das tabelas e do PDF.
alter table matches drop constraint if exists matches_score_range;
alter table matches add constraint matches_score_range check (
  score_data is null
  or (
    (score_data->>'home')::int between 0 and 999
    and (score_data->>'away')::int between 0 and 999
  )
);

-- Limites estruturais: sem isso alguém pode pedir 10 mil rodadas/grupos e
-- fazer o gerador produzir dezenas de milhares de partidas.
alter table stages drop constraint if exists stages_advance_count_range;
alter table stages add constraint stages_advance_count_range
  check (advance_count is null or advance_count between 2 and 512);

alter table stages drop constraint if exists stages_position_range;
alter table stages add constraint stages_position_range
  check (position between 1 and 20);
