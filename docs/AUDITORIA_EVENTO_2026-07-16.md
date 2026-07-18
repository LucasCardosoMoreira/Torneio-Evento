# Auditoria do EVENTO — 16/07/2026

Escopo comparado com `Prompt_Configuracao_Avancada_de_Fases_EVENTO.pdf` e
`Prompt_Completo_Projeto_EVENTO.pdf`.

## Estado verificado

O EVENTO está publicado em Next.js/Vercel e usa Supabase/PostgreSQL. Não depende de
servidor local. O modo organizador usa PIN validado no servidor, cookie seguro, limite
persistente de tentativas e proxy de mutações protegido. As tabelas públicas mantêm
leitura pública e recusam escrita anônima sem o segredo restrito da Vercel.

| Área | Estado atual | Evidência |
|---|---|---|
| Interface em português e mobile | Concluído | Assistente recolhível, modelos prontos, navegação responsiva e teste em 375 px sem transbordamento |
| Cadastro global de jogos | Concluído no fluxo principal | Criar, editar, ativar/desativar, capacidade, modos, regras e auditoria |
| Cadastro global de jogadores | Concluído no fluxo principal | Criar, editar, ativar/desativar, reservas, inscrição e auditoria |
| Torneios | Concluído no fluxo principal | Criação atômica, múltiplas fases, edição de nome, duplicação integral, conclusão, exclusão e PDF |
| Editor de fases | Concluído no fluxo principal | Configuração própria por formato, modelos, edição, duplicação, exclusão, prévia e bloqueio após iniciar |
| Rotas entre fases | Concluído no fluxo principal | Origens combinadas, revisão, justificativa, aplicações persistidas, ciclos/sobreposição e ordem topológica |
| Mata-mata simples | Concluído | Qualquer quantidade, folgas reais, distribuição, séries, semifinais/final próprias, terceiro lugar e avanço |
| Mata-mata duplo | Concluído no modelo Evo | Chaves conectadas, repescagem, grande final e partida extra configurável |
| Mata-mata com duas fases | Concluído | Modelo guiado sobre o sistema geral de fases e rotas, incluindo vagas diretas |
| Duplas rotativas | Concluído | Parcerias, bloqueios, folgas equilibradas, pontuação individual e regra 1x1 com desempate |
| Duplas fixas | Concluído | Formação manual/sorteada/equilibrada, persistência, reservas e classificação da dupla/individual opcional |
| Pontos corridos | Concluído | Individual, turno único, ida e volta, rodadas, W.O., zonas e classificação |
| Fase de grupos | Concluído no fluxo principal | Distribuições aleatória/manual/cabeças/potes/serpentina, grupos desiguais e melhores restantes |
| Sistema suíço | Concluído no fluxo principal | Pareamento por pontuação, revisão manual, folga, repetição justificada, Buchholz e Sonneborn-Berger |
| Jogos por fase/rodada | Concluído | Peso, prioridade, limite, fase/rodada/partida, semifinal/final, capacidade e escolha manual |
| Jogos 1x1 em duplas | Concluído | Persistência do estilo revezamento e melhor de 3 com representantes |
| Placar e resultado | Concluído no fluxo principal | Simples, sets, mapas, rounds, corridas, acumulado, séries, empate, W.O., cancelar, reabrir e histórico |
| Classificação | Concluído no fluxo principal | Critérios ordenáveis, zonas, motivo do desempate e bônus/penalização auditados |
| Prévia | Concluído | Formato, participantes, rodadas, partidas, folgas, regras, jogos, destino e alertas |
| Atualização em tempo real | Concluído nas telas operacionais | Partidas, fases, rotas, inscrições, jogos e ajustes de classificação |
| Segurança sem login | Concluído | PIN/HMAC/scrypt, cookie HttpOnly/Secure/SameSite, limitação e RLS sem escrita pública |
| Auditoria | Concluído | Eventos gerais, eventos de partida, justificativas e histórico global/por torneio |
| Challonge Connect | Preparado, inativo | Plano gratuito obrigatório e limite mensal 450; falta somente o token da conta gratuita |
| Testes | 232 testes passando | 18 arquivos; motores, formatos, rotas, jogos, autenticação, edição e integração externa |

## Ordem automática das fases

A execução não depende mais da numeração visual. As rotas formam um grafo e uma
ordenação topológica determina a sequência. O cenário `Fase 1 → Fase 4 → Fase 2 →
Fase 3` está coberto por teste, inclusive a soma das entradas combinadas na Fase 2.

O componente visível `FluxoDeFases` está montado:

- no assistente de criação;
- no editor de fases e rotas;
- antes da geração inicial, já com a quantidade de inscritos.

O editor permite apontar uma rota para qualquer outra fase. Ciclos e sobreposições
aparecem como erro e impedem o início do torneio.

## Jogos e geração tolerante

A capacidade do jogo representa quantas pessoas jogam ao mesmo tempo. Uma partida de
duplas com quatro envolvidos pode usar jogo 1x1 por revezamento. Se nenhum jogo for
compatível ou o limite de uso acabar, a geração não é perdida: a partida fica com
“Jogo a escolher na hora”, e o organizador seleciona um jogo compatível na tela da
partida.

## Evidências da entrega

- `npx tsc --noEmit`: aprovado;
- `npm run lint`: aprovado;
- `npm test`: 232/232 aprovados;
- `npm run build`: aprovado com Next.js 16.2.10;
- produção: `https://evento-peach-theta.vercel.app`;
- teste do navegador: login do organizador, assistente, fluxo visual e largura mobile;
- console do navegador: sem erros;
- Supabase: migração `0019_standing_adjustments` aplicada com RLS e Realtime.

## Challonge Connect

O código recusa planos diferentes de `free`, limita o orçamento a 450 requisições por
mês e mantém o EVENTO como fonte principal. A integração permanece desligada enquanto
`CHALLONGE_API_TOKEN` não for configurado na Vercel. Não há cobrança nem consumo sem
esse token.
