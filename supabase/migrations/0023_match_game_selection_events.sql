-- Permite auditar a escolha e o sorteio de jogos antes do resultado.
alter table public.match_events
  drop constraint if exists match_events_action_check;

alter table public.match_events
  add constraint match_events_action_check check (action in (
    'resultado_registrado', 'resultado_editado', 'partida_reaberta',
    'partida_cancelada', 'partida_reagendada', 'jogo_definido',
    'jogos_definidos'
  ));
