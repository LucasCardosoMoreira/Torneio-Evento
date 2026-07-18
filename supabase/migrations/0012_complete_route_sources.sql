-- Origens adicionais do editor avançado de rotas.
alter table public.phase_routes drop constraint if exists phase_routes_selection_type_check;
alter table public.phase_routes add constraint phase_routes_selection_type_check check (
  selection_type in (
    'faixa_de_posicoes', 'posicao_exata', 'melhores_gerais',
    'melhores_por_grupo', 'melhores_terceiros', 'melhores_quartos',
    'melhores_nao_classificados', 'campeao_da_fase', 'vice_da_fase',
    'perdedores_semifinais', 'vencedores_da_rodada', 'perdedores_da_rodada',
    'selecao_manual', 'todos_os_ativos', 'eliminacao'
  )
);
