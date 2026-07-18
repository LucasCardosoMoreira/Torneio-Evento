-- ============================================================================
-- EVENTO — fase de grupos e sistema suíço.
--
-- Rode DEPOIS de 0005. Seguro rodar mais de uma vez. Puramente aditiva.
-- ============================================================================

-- 1. Novos formatos aceitos --------------------------------------------------
-- Os CHECK antigos só conheciam os 3 formatos originais e recusariam
-- 'group_stage'/'swiss'. Substituímos o CHECK preservando os valores válidos.

alter table stages drop constraint if exists stages_format_type_check;
alter table stages add constraint stages_format_type_check check (
  format_type in (
    'round_robin_doubles',
    'single_elimination',
    'double_elimination',
    'group_stage',
    'swiss'
  )
);

alter table tournaments drop constraint if exists tournaments_format_type_check;
alter table tournaments add constraint tournaments_format_type_check check (
  format_type in (
    'round_robin_doubles',
    'single_elimination',
    'double_elimination',
    'group_stage',
    'swiss'
  )
);

-- 2. Estado gerado da fase ---------------------------------------------------
-- Guarda a composição dos grupos (quem caiu em qual grupo). É estado GERADO,
-- separado de format_config (que é a configuração que o organizador escolheu),
-- para que regerar uma fase nunca sobrescreva a intenção do usuário.
-- Formato: {"groups": [{"index": 0, "name": "Grupo A", "memberIds": [...]}]}

alter table stages add column if not exists generated_data jsonb;
