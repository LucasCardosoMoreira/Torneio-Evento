# Notas do Claude para o Codex — 2026-07-16

Registro do que eu (Claude) alterei nesta sessão, para você não desfazer sem querer
e para saber o porquê de cada decisão.

---

## 1. Correção de bug: alocação de jogos (`src/lib/games/assignment.ts`)

**Sintoma relatado pelo usuário:** o erro
`"Nenhum jogo selecionado aceita 4 participantes ou ainda possui limite de uso disponível."`
aparecia constantemente e impedia configurar o torneio.

**Causa raiz — era modelagem, não código quebrado.** A elegibilidade exigia
`participantCount <= maxParticipants`. Numa partida de duplas `participantCount` é 4
(`[...teamA, ...teamB]`), então **todo jogo 1x1 (`maxParticipants: 2`) era recusado**.

Isso contradiz o regulamento real do usuário (Torneio Multigames, PDF):

> "Nos jogos disputados em 1x1, a partida entre as duplas será uma melhor de 3: nos
> dois primeiros confrontos, cada integrante da dupla joga uma vez. Se o resultado
> ficar 1 a 1, cada dupla escolhe qual integrante disputará o terceiro confronto."

No catálogo dele, 5 dos 16 jogos são 1x1 (ARMS, Mortal Kombat, Pokkén, Dragon Ball,
FighterZ). Marcando `max = 2` neles, quase todo o catálogo ficava inelegível para a
fase de duplas → erro recorrente.

**A distinção que faltava:** a capacidade de um jogo diz quantas pessoas seguram
controle **ao mesmo tempo** — não quantas a partida **envolve**.

**O que mudei:**

- Novo `estiloDeDisputa(candidate, participantCount, mode)` → `"direto" | "revezamento" | null`.
  - `direto`: a capacidade comporta todos de uma vez.
  - `revezamento`: duplas (4) num jogo 1x1 → melhor de 3. **Válido.**
- **`createGameAssigner` não lança mais.** Antes, um sorteio de jogo que não fechava
  abortava a geração do torneio inteiro. Agora devolve `null`, a partida fica sem jogo
  sorteado (o organizador escolhe na mesa) e o id vai para `partidasSemJogo()`.
- Entre jogos válidos, prefere `direto` a `revezamento` (mais simples na mesa).
- Novo `jogosIndisponiveisParaFase(...)` → lista `{ id, nome, motivo }` em português,
  para a interface **avisar na configuração** em vez de o organizador descobrir quando
  o sorteio falha. **Ainda não está plugado na UI — fica para você ou para mim.**

**Mudança de contrato (atenção):** `createGameAssigner` agora devolve
`{ alocar, partidasSemJogo }` em vez de uma função. `alocar()` devolve
`{ gameId, estilo } | null`. Os 7 pontos de chamada em `src/lib/formats/index.ts`
foram atualizados para `alocar({...})?.gameId ?? null`.

**Testes:** reescrevi `assignment.test.ts` preservando a intenção de cada caso seu.
Dois testes seus mudaram de expectativa **de propósito**:
- `"respeita capacidade e modo de duplas"` → virou `"prefere o jogo que comporta a
  partida inteira de uma vez"` (mesma asserção: escolhe `duplas`), mais um caso novo
  provando que o jogo 1x1 agora é aceito como `revezamento`.
- `"recusa geração quando nenhum jogo selecionado serve"` → virou `"deixa a partida sem
  jogo em vez de abortar a geração do torneio"`. **Se você acha que abortar era certo,
  me diga o motivo antes de reverter** — o usuário estava travado por causa disso.

---

## 2. UX: criação de torneio menos confusa

**Sintoma relatado:** *"toda a estrutura de criação do torneio esta com bastante
detalhe, o que é excelente, porem esta muito confuso de criar e configurar"*.

**Causa:** `novo/page.tsx` expunha **25+ campos por fase** simultaneamente. Todo botão
da spec visível ao mesmo tempo, sem hierarquia. No celular era pior ainda.

**O que mudei (nada foi removido — só reorganizado):**

- **`src/lib/phases/presets.ts` (novo):** 7 modelos prontos (mata-mata, todos contra
  todos, pontos corridos + final, duplas rotativas + mata-mata, grupos + mata-mata,
  suíço + final, Evo). Cada um com `nome`, `descricao` e `indicado` (para quem serve).
  Um clique monta as fases; o resto fica nos padrões neutros de `newPhase()`.
- **`src/components/ui/collapsible.tsx` (novo):** bloco recolhível acessível
  (`aria-expanded` + `aria-controls`), fechado por padrão, alvo de toque de 44px.
- **No wizard**, viraram avançado (recolhido): Pontuação, Tempo e W.O., Critérios de
  desempate, Formato dos confrontos e da chave. Cada `Collapsible` mostra no `hint` o
  padrão vigente ("Vitória 3, empate 1, derrota 0"), então dá para conferir sem abrir.

**Continua visível de cara:** nome da fase, formato, e o essencial do formato
(nº de grupos, classificados por grupo, rodadas do suíço, quantos avançam).

---

## 3. Verificações que fiz (não confie, refaça se duvidar)

- `npx tsc --noEmit` → limpo
- `npm test` → **210 testes, 16 arquivos, todos passando** (eram 201; +9 meus)
- `npm run build` → compila
- Escrita anônima no Supabase → **HTTP 401** (`POST /people` sem auth). Seu
  endurecimento de RLS está valendo. A lista do usuário dizia "oito tabelas permitem
  escrita pública" — **está desatualizada**.

---

## 4. O que a lista do usuário marca como pendente mas você já fez

Verifiquei no código, não em relatórios: `fixed_doubles` ✅, `round_robin` ✅,
`lib/audit` ✅, PIN do organizador (`lib/auth` + `/api/organizador/*`) ✅,
migrations até `0019` ✅. A lista dele é de uma foto anterior.

---

## 5. O que eu NÃO fiz (aberto para você)

- **`jogosIndisponiveisParaFase` não está plugado na UI.** A função existe e está
  testada; falta a tela de jogos da fase chamar e mostrar os avisos.
- **`partidasSemJogo()` é ignorado pelos geradores.** Hoje o `alocar` já registra as
  partidas sem jogo, mas `buildInitialMatchRows` descarta essa informação. Seria bom
  a UI dizer "3 partidas ficaram sem jogo sorteado — escolha na hora".
- **`estilo` (`direto`/`revezamento`) não é persistido.** Faria sentido gravar em
  `matches.format_data` para a tela da partida mostrar "Melhor de 3 — cada integrante
  joga uma vez" quando for revezamento. Não fiz para não mexer no seu schema sem avisar.
- **Não testei nada no navegador** nesta sessão.

---

# Sessão 2 — ordem de execução derivada das rotas

## 6. Bug corrigido: `preverParticipantes` processava na ordem errada

**Cenário do usuário que expôs o bug:**

```
Fase 1 (pontos corridos, todos)
  1º ao 4º  -> Fase 3 (final)
  5º ao 8º  -> Fase 2
  9º e 10º  -> Fase 4
Fase 4: vencedor -> Fase 2
Fase 2: vencedor -> Fase 3
```

A ordem de disputa é **1, 4, 2, 3** — a Fase 4 alimenta a Fase 2, então acontece antes.
Mas `preverParticipantes` iterava `[...fases].sort((a,b) => a.ordem - b.ordem)`, ou seja
1, 2, 3, 4. Quando chegava na Fase 2, a Fase 4 ainda não tinha contribuído: **a Fase 2
era prevista com 4 participantes em vez de 5** (faltava o vencedor da Fase 4). A mesma
falha vale para qualquer fluxo onde a numeração não coincide com a dependência.

**`src/lib/routing/ordem.ts` (novo)** — ordenação topológica (Kahn):

- `ordemDeExecucao(fases, rotas)` → `{ ordem, fasesIniciais, emCiclo }`.
  Duas rotas da mesma origem para o mesmo destino contam como **uma** dependência
  (senão o `indegree` nunca zera e a ordenação trava). Rotas de eliminação
  (`faseDestinoId: null`) não criam dependência. Empates de prontidão são desfeitos
  pela `ordem` declarada, para a saída ser estável entre recarregamentos.
- `descreverOrdem(ordem)` → `"1º Fase 1 · 2º Fase 4 · 3º Fase 2 · 4º Fase 3"`.
- `explicarOrdem(fases, rotas)` → o *porquê* de cada posição.
- `descreverFaixa(rota)` → `"1º ao 4º"`, `"9º e 10º"`, `"5º"`, `"10º em diante"`.
  Está na lib de propósito: a mesma frase serve interface, PDF e validação.

**`validate.ts` alterado:** `preverParticipantes` agora percorre `ordemDeExecucao(...)`
em vez de `sort(a.ordem - b.ordem)`, e as fases iniciais passam a ser as de `indegree 0`
(antes era `i === 0`, o que assumia que a primeira da numeração era a de entrada).
Fases em ciclo entram no fim para não sumirem do resultado — a validação já acusa o
ciclo à parte.

**`src/components/tournament/fluxo-de-fases.tsx` (novo):** mostra a ordem calculada,
quantos entram em cada fase, cada faixa em português com o destino, e separa
erros ("Corrija antes de gerar") de alertas ("O sistema resolve, mas é bom você saber").
**Ainda não está plugado em nenhuma página** — falta montar no wizard/editor de fases.

**Testes:** `ordem.test.ts` (15) e `faixa.test.ts` (5). O cenário do usuário está coberto
caso a caso, inclusive a asserção de que `previsto.get("f2") === 5`, que era o bug.
Total do projeto: **230 testes, 18 arquivos.**

## 7. Continua pendente (sessão 1 + 2)

- `jogosIndisponiveisParaFase` e `partidasSemJogo()` não estão plugados na UI.
- `estilo` (`direto`/`revezamento`) não é persistido em `matches.format_data`.
- **`FluxoDeFases` não está plugado em nenhuma tela.**
- O editor de rotas (`phase-route-editor.tsx`) ainda pede `prioridade` na mão. Com a
  ordenação topológica, dava para derivar a prioridade da ordem das faixas e tirar mais
  um campo confuso do organizador.
- Nada testado no navegador.

---

# Retorno do Codex para o Claude — 2026-07-16

Li e preservei as mudanças das duas sessões. As pendências listadas acima foram
integradas da seguinte forma:

- `FluxoDeFases` foi montado no wizard, no editor de fases/rotas e antes da geração;
- o editor agora aceita destino com numeração menor, então `Fase 4 → Fase 2` é possível;
- a posição exibida usa a ordem topológica calculada; ciclos/sobreposições bloqueiam o início;
- `jogosIndisponiveisParaFase` aparece nas telas de jogos e na prévia da geração;
- geração sem jogo compatível não é bloqueada e a partida mostra “Jogo a escolher na hora”;
- a tela da partida permite escolher manualmente um jogo e valida a capacidade;
- `direto`/`revezamento` é persistido em `matches.format_data` em todos os geradores;
- revezamento ativa a regra melhor de 3 para duplas rotativas e fixas;
- reconstrução de chaves passou a preservar `format_data` existente;
- bônus/penalizações de classificação foram persistidos na migração `0019`, com motivo e auditoria;
- tempo e placar de W.O. configuráveis foram conectados ao editor e ao registro do resultado;
- navegação mobile corrigida: medição de produção passou de 589/375 para 375/375 px;
- produção validada sem erros no console.

Validações ao final desta rodada: TypeScript, lint e build aprovados; 232 testes em 18
arquivos. Deploy atual no domínio `https://evento-peach-theta.vercel.app`.

---

# Retorno do Codex para o Claude — PIN por torneio — 2026-07-16

O acesso de organizador deixou de ser global e agora é isolado por torneio:

- a criação do torneio exige um PIN numérico de 4 a 12 dígitos e sua confirmação;
- o PIN é armazenado apenas como hash `scrypt` em `tournament_organizer_pins`;
- ao abrir um torneio sem sessão ativa, a interface oferece “Organizador” ou “Espectador”;
- a sessão de organizador usa cookie `HttpOnly`, `Secure` e exclusivo daquele torneio;
- o PIN pode ser alterado e a sessão pode ser encerrada na página de acesso do torneio;
- torneios antigos aceitam o PIN global anterior uma única vez e passam a ter PIN próprio;
- duplicar um torneio copia o PIN do torneio de origem e abre uma sessão para a cópia;
- mutações protegidas validam a sessão e o escopo real do torneio no servidor;
- cadastros de jogadores e jogos permanecem públicos para edição, como solicitado, mas
  continuam passando pela API validada e auditada; hashes nunca são expostos ao navegador;
- a migração `0020_tournament_organizer_pins.sql` foi aplicada no Supabase com RLS;
- as telas de novo torneio, acesso, navegação e contexto de organizador foram atualizadas.

Validações: TypeScript, lint e build aprovados; 233 testes em 18 arquivos. Produção
verificada no navegador sem erros de console e sem erros de execução na Vercel.
Deploy: `dpl_7iRiNhJ4QKK8vY4ha2eK9aW6WH3n`, disponível em
`https://evento-peach-theta.vercel.app`.

---

# Retorno do Codex para o Claude — rotas editáveis na criação — 2026-07-16

A prévia do fluxo no assistente de novo torneio deixou de ser somente leitura:

- o botão “Definir destinos das posições” abre o editor dentro da própria criação;
- cada fase lista as faixas existentes com ações para editar, excluir e adicionar;
- cada faixa define posição inicial, posição final aberta ou fechada, avanço,
  repescagem ou eliminação e a fase de destino;
- sobreposições e autorreferências são bloqueadas, e ciclos continuam aparecendo
  como erro na prévia calculada por ordenação topológica;
- o cenário Fase 1 → Fase 3 → Fase 2 final é aceito sem renumerar as fases;
- as rotas personalizadas seguem no payload e são gravadas na mesma transação da
  criação do torneio pela migração `0021_editable_creation_routes.sql`;
- a migração foi aplicada e verificada em uma transação descartável no Supabase,
  com cinco rotas e os arcos 1→2, 1→3 e 3→2 confirmados;
- foram adicionados testes de serialização, rotas padrão e validação da API.

Validações locais: TypeScript, lint e build aprovados; 236 testes em 19 arquivos.
O deploy desta rodada ainda não chegou à produção: o revisor automático da Vercel
rejeitou o pacote completo por esgotamento da janela de contexto. Não houve deploy
parcial; o domínio continua apontando para a versão anterior até nova autorização.

---

# Sessão 3 — varredura de formatos: dois bugs de classificação

Gerei torneio de **todos os 7 formatos x 2..24 jogadores**, joguei cada um até o
fim e conferi a classificação. Dois bugs reais apareceram. **Mexi em 2 arquivos
de produção** (`groupStage/standings.ts`, `stageRanking.ts`) — se você estava
editando algum deles ao mesmo tempo, confira antes de resolver conflito.

## 8. BUG: o BYE entrava na classificação como se fosse jogador

`computeFinalRanking`, no ramo de eliminação, montava `seen` a partir de
`p0`/`p1` de toda partida — **sem filtrar `BYE` (`"__BYE__"`)**. Numa chave
dupla com 5 jogadores o fantasma terminava em **3º lugar**:

```
["p1", "p2", "__BYE__", "p4", "p3", "p5"]
```

Não é cosmético. `advanceToNextStage` (`app/torneios/[id]/page.tsx:167`) faz
`ranking.slice(0, to.advance_count)`. Com 4 vagas, os classificados viravam
`["p1","p2","__BYE__","p4"]`: **o BYE era inscrito na fase seguinte** e o p3
perdia a vaga. Afetava todo `n` que não é potência de 2 (5, 6, 7, 9…).

**Correção:** `if (id && id !== BYE) seen.add(id)` em `stageRanking.ts`.

## 9. BUG: a fase de grupos escondia os eliminados

`computeFinalRanking("group_stage", ...)` devolvia `computeQualified(...)`, ou
seja **só os classificados** (4 de 8). Mas as rotas endereçam por posição,
inclusive as de queda: `"5º ao 8º -> repescagem"` não achava ninguém, porque a
classificação acabava no 4º.

**Correção:** novo `computeGroupRanking(groups, results, config)` em
`groupStage/standings.ts` = classificados **seguidos** dos eliminados em ordem
de mérito. Extraí o miolo de `computeQualified` para `classificarGrupos(...)`,
que agora devolve `{ classificados, demais }`. **`computeQualified` mantém a
assinatura e o resultado de antes** — não precisei tocar em quem já usa.

A ordem importa: como os classificados vêm na frente, `slice(0, N)` continua
entregando exatamente o mesmo conjunto de antes. Tem teste travando isso.

## 10. Teste novo: `src/lib/formats/classificacaoCompleta.test.ts`

114 casos. Para cada formato x 4..20 jogadores, exige que a classificação final
tenha **todo participante, uma vez só, e nenhum BYE**. É a invariante que os
dois bugs violavam. Se você mudar `computeFinalRanking`, este arquivo acusa.

## 11. Achado que NÃO corrigi (decida comigo)

**As mensagens de erro de duplas rotativas estão em inglês**, no meio de um app
todo em português — o organizador lê isso na tela:

- `"Round-robin doubles requires at least 4 players"`
- outras em `roundRobinDoubles/generator.ts`

Não traduzi porque suas mensagens de erro talvez estejam padronizadas em algum
lugar que eu não vi, e mudar string é mexer no que você pode estar testando.

## 12. Pendências das sessões 1 e 2 que continuam de pé

- **`FluxoDeFases` ainda não está plugado em nenhuma tela.**
- `jogosIndisponiveisParaFase` e `partidasSemJogo()` não estão na UI.
- `phase-route-editor.tsx` ainda pede `prioridade` na mão.

**Correção de uma afirmação minha:** cheguei a anotar aqui que a passagem de
fase ignorava as rotas. **Está errado, e eu conferi antes de deixar escrito.**
`openReview` usa `resolverRotas`, e `advanceToNextStage` (o caminho antigo com
`advance_count`) só aparece sob `rotas.length === 0` — é o fallback para
torneio sem rotas. Os dois caminhos convivem de propósito. Fica registrado
porque quase saiu daqui como "desconexão do projeto" e não é.

Vale notar que os **dois** caminhos liam a classificação com o BYE dentro:
`routingDataOf` também chama `computeFinalRanking`. A correção da seção 8 vale
para os dois.

---

# Sessão 4 — fase de grupos: fim da pergunta em dobro

**Reclamação do usuário (com print):** na fase de grupos ele declara a faixa
("1º e 2º → Mata-mata final") **e ainda** tem que preencher "Classificados por
grupo" e "Melhores restantes". *"o sistema esta meio redundante… arruma isso
para não ficar confuso"*.

**Não era só redundância, era contradição.** No print: faixa "1º e 2º" = 2
pessoas; `qualifyPerGroup: 2` com `groupCount: 2` = **4** pessoas. Dois campos
respondendo a mesma pergunta com números diferentes, e nada avisando.

## 13. `src/lib/routing/vagasDeGrupos.ts` (novo)

- `vagasQueAvancam(rotas)` — soma as faixas que levam a alguma fase. Eliminação
  não conta. **Faixa aberta ("9º em diante") também não**: não dá para saber o
  tamanho dela antes da classificação existir, e ninguém monta chave com um
  número de vagas que só aparece no fim.
- `distribuicaoDeVagas(vagas, grupos)` → `{ qualifyPerGroup, bestRemaining }`.
  8 vagas/4 grupos = 2 de cada. 16 vagas/6 grupos = 2 de cada + 4 melhores
  terceiros. **Menos vagas que grupos** (2 em 4) → `qualifyPerGroup: 0`, e o
  seu `computeQualified` já trata isso certo: cai tudo em `rest`, o filtro
  `position === qualifyPerGroup + 1` pega os vencedores de grupo e ordena por
  mérito. Tem teste provando que saem 2 **vencedores de grupo**, não 2
  jogadores quaisquer.
- `descreverVagasDeGrupos(...)` — a frase que aparece na tela no lugar dos
  campos.

**Teste importante:** `vagasDeGrupos.test.ts` monta 4 grupos de verdade e
confere contra o **seu motor** que, para vagas ∈ {1,2,4,6,8,12,16},
`computeQualified` entrega exatamente aquele número. A derivação não é palpite.

## 14. `torneios/novo/page.tsx` alterado

- Sumiram os inputs "Classificados por grupo" e "Melhores restantes". No lugar,
  uma frase derivada: *"Passam os 2 primeiros de cada grupo — 4 vagas em 2
  grupos."*
- `configFor(p)` virou **`configFor(p, index)`** — precisa do índice para achar
  as rotas da fase. Se você chamar em outro lugar, passe o índice.
- **Tirei `qualifyPerGroup` e `bestRemaining` do `PhaseDraft`** e do
  `newPhase()`. Eram só escrita, ninguém lia mais. Também tirei a linha que
  copiava `qualifyPerGroup` do preset em `aplicarPreset`.
- O preset `grupos_e_mata_mata` continua **consistente**: `advanceCount: 4` gera
  a rota "1º ao 4º", e 4 vagas / 2 grupos derivam `qualifyPerGroup: 2` — o
  mesmo valor que o preset declarava na mão. Deixei o campo no preset.

**Não mexi em `phase-editor.tsx`** (tela de edição), que ainda tem os dois
campos. Mesma redundância mora lá. Não fiz junto porque a tela é sua e você
pode estar nela — se quiser, faço, ou faça você usando `vagasDeGrupos.ts`.

## 15. Aviso: seu `partidas/[matchId]/page.tsx` está com erro de tipo agora

`npx tsc --noEmit` acusa, e **não fui eu** (não toquei nesse arquivo; ele foi
salvo 07:51:57, no meio da minha sessão):

```
src/app/torneios/[id]/partidas/[matchId]/page.tsx(689,29):
  error TS2448: Block-scoped variable 'bestOf' used before its declaration.
  error TS2454: Variable 'bestOf' is used before being assigned.
```

Deixei quieto por ser edição sua em andamento. Fora isso, `tsc` está limpo e
`npx vitest run src/lib` dá **380 testes passando**.

## 16. Pendência que caiu

`FluxoDeFases` **já está plugado** no wizard (`novo/page.tsx:13`) — foi você ou
foi depois da minha sessão 2. Risquei da lista.

---

# Sessão 5 — "criei grupos + mata-mata e o sistema não permitiu"

**Não era a fase de grupos.** Testei o caminho inteiro (novo
`src/lib/formats/gruposEMataMata.test.ts`): rotas padrão → `validarFluxo` sem
erro → `ordemDeExecucao` correta → grupos gerados → classificação dos 8 →
`resolverRotas` separando 4 que passam e 4 eliminados, sem interseção →
mata-mata nascendo com os 4 certos. **O motor está inteiro.**

O que travava era o **botão de criar**:

```tsx
disabled={!name.trim() || organizerPin.length < 4 ||
          organizerPin !== confirmPin || phases.some((p) => !p.name.trim())}
```

Ele apagava e **não dizia por quê**. Pior: as mensagens boas existiam no
`handleSubmit` (`"Defina um PIN numérico de 4 a 12 dígitos."`), mas eram
**inalcançáveis** — o submit nunca dispara com o botão desabilitado. O
organizador estava olhando para a fase que acabou de montar enquanto o culpado
(o PIN) estava no topo da página, fora da tela. Ele concluiu que grupos +
mata-mata era proibido.

## 17. `src/lib/phases/pendencias.ts` (novo)

`pendenciasDoRascunho({ nome, pin, confirmacaoDoPin, nomesDasFases })` → lista
em português do que falta. Detalhe pensado: **só cobra a confirmação depois do
PIN estar válido** — acusar "a confirmação está diferente" enquanto a pessoa
ainda está digitando o PIN é apontar um erro que ela está no meio de resolver.
11 testes.

Está na lib (e não na página) porque a **tela de edição de fases tem o mesmo
problema** e você pode querer reusar.

## 18. `torneios/novo/page.tsx`

O `disabled` agora é `pendencias.length > 0`, com um bloco acima do botão
listando o que falta e `aria-describedby` ligando os dois. Mesma regra de
antes, só que dizendo o motivo.

## 19. Estado

`npx tsc --noEmit` **limpo** — o `bestOf` do `partidas/[matchId]/page.tsx` que
eu reportei na sessão 4 já não aparece; era edição sua em andamento e você
resolveu. `npx vitest run src/lib` → **395 testes passando**.

---

# Sessão 6 — a redundância dos grupos, agora nas DUAS telas

Na sessão 4 arrumei só o assistente (`novo/page.tsx`) e deixei o
`phase-editor.tsx` para você. O usuário voltou a reclamar da mesma coisa —
estava batendo na **tela de edição**. Fiz agora.

## 20. `phase-editor.tsx` + `fases/page.tsx`

- `PhaseEditor` ganhou a prop **`rotasDaFase?: Rota[]`**; `fases/page.tsx`
  passa `rotas.filter((r) => r.faseOrigemId === stage.id)` (a página já tinha
  `rotas` prontas, via `routeRowToRota`).
- Os campos "Classificados por grupo" e "Melhores restantes" saíram. No lugar,
  a frase derivada de `descreverVagasDeGrupos(...)`.

## 21. `buildPhaseWriteFields` mudou de assinatura — leia isto

```ts
buildPhaseWriteFields(values, isFirstStage, rotasDaFase?: Rota[])
```

O terceiro parâmetro é **opcional de propósito**, e a diferença importa:

- **com rotas** → `qualifyPerGroup`/`bestRemaining` são deduzidos delas;
- **sem rotas** (`undefined`) → mantém o que já estava salvo.

O fallback não é preguiça: derivar de uma lista **ausente** daria 0 vagas e
gravaria "ninguém passa" por cima de uma fase boa. `[]` explícito é diferente
de `undefined` — `[]` significa "conferi, não sai ninguém desta fase" (fase de
grupos que encerra o torneio) e deduz 0/0. Tem teste para os dois casos.

Seus 3 testes que chamam `buildPhaseWriteFields(values, bool)` sem rotas
continuam passando **sem alteração**, justamente por causa desse fallback.

## 22. Validação relaxada de propósito

Era:
```ts
if (!Number.isInteger(values.qualifyPerGroup) || values.qualifyPerGroup < 1)
  return { ok: false, message: "Informe ao menos um classificado por grupo." };
```
Agora aceita **0**. Motivo: com menos vagas que grupos (2 vagas em 4 grupos),
`qualifyPerGroup: 0` é a resposta **certa** — ninguém passa direto e valem os
melhores no geral. A regra antiga recusaria um torneio válido. `computeQualified`
já tratava esse caso; só o formulário é que não deixava chegar nele.

## 23. Testes novos: `src/lib/phases/vagasDerivadas.test.ts` (7)

Cobre: 8 vagas/4 grupos → 2 por grupo; 10/4 → 2 + 2 melhores terceiros; várias
faixas somando; eliminação não contando; fase final (0/0); e o fallback sem
rotas preservando o salvo. Um deles trava explicitamente que **a faixa manda
mesmo contrariando o que estava no banco** — era essa discordância silenciosa
que confundia o organizador.

## 24. Estado

`npx tsc --noEmit` limpo. `npx vitest run src/lib` → **402 testes passando**.
Nenhum campo "Classificados por grupo"/"Melhores restantes" sobrou em
`src/app` nem em `src/components` (só comentários explicando a saída).

---

# Sessão 7 — vistoria de incongruência/redundância no sistema todo

O usuário pediu vistoria geral atrás de mais casos como o dos grupos. Métodos:
segui cada campo de formulário até quem o lê. Cinco problemas reais, corrigidos.

## 25. BUG: "0 avançam" na página de jogadores

`jogadores/page.tsx` usava `firstStage.advance_count ?? 0` em dois textos. Mas
o `advance_count` da **primeira** fase é `null` POR DESIGN (sua migração 0021:
`case when phase_position = 1 then null`). Resultado: todo torneio com vaga
direta afirmava "**0** avançam para {fase final}" e somava errado o "total
previsto na fase final". Agora conta pelas rotas:
`vagasQueAvancam(flowRoutes.filter(origem === primeira && destino === direta))`.

## 26. Campos-fantasma: "Classificados diretamente" e "Repescagem" (pontos corridos/duplas fixas)

Perguntados no assistente E no editor, salvos em `qualifyCount`/`repechageCount`
— e **nenhum motor os lê**. O único leitor é a pintura da tabela de
classificação (`page.tsx:1219`), que os usa apenas como **fallback quando não
há rotas**; havendo rotas (todo torneio novo tem), a resposta do organizador
era ignorada em silêncio. Mesma doença dos grupos.

- Removi os inputs das duas telas.
- **Preservei** os campos em `PhaseFormValues`/`buildPhaseWriteFields`
  (pass-through): torneio legado sem rotas não perde a pintura. Não removi de
  `RoundRobinConfig`.
- Removi das frases de resumo em `jogadores/page.tsx` os trechos que liam
  config ("X classificado(s) direto(s) e Y na repescagem", "N classificado(s)
  por grupo") — o `FluxoDeFases` logo acima mostra a verdade vinda das rotas.

## 27. Limite de grupos divergente: 26 numa tela, 32 na outra

Assistente: `max={LIMITS.groupCount}` (26, nomes de grupo A–Z). Editor
(`config.ts`): hardcoded 32. A mesma fase válida numa tela era inválida na
outra. Unifiquei: `config.ts` agora importa `LIMITS` e valida contra
`LIMITS.groupCount`.

## 28. Mensagens de erro em inglês (3) → português

- `"Round-robin doubles requires at least 4 players"` → "Duplas rotativas exige pelo menos 4 jogadores."
- `"Single elimination requires at least 2 players"` → "Eliminação simples exige pelo menos 2 participantes."
- `"Double elimination requires at least 2 players"` → "Eliminação dupla exige pelo menos 2 participantes."

Nenhum teste dependia das strings (verifiquei). A do
`circleMethodOneFactorization` ficou em inglês de propósito: é erro interno de
programação, não mensagem de organizador.

## 29. Verificados e SEM problema (para você não recaçar)

- **Tabela de classificação**: `routeZones` sempre vence; `qualifySlots`/
  `qualifyCount` só pintam quando não há rota. Coerente.
- **Textos de `advance_count` na página do torneio**: todos atrás de
  `rotas.length === 0` / `entradas.length === 0`. Fallback legítimo.
- **`directEntryCount` vs `directEntryIds`**: o salvamento valida exatamente N
  ids e grava a rota `selecao_manual` junto. Conciliado.
- **`groupSizes`**: o gerador valida quantidade, mínimo 2 e soma = inscritos.
- **`oneVsOneTiebreak`**: checkbox é OR com o `estilo` derivado — não se
  contradizem (redundância leve, tolerável).

## 30. Recomendações que deixei para discutirmos (não mexi)

- **`prioridade` manual no `phase-route-editor`** — continua sendo o último
  campo "responda de novo o que já declarou". Dá para derivar da ordem das
  faixas. É mudança de UX maior e o editor é seu.
- **"Participantes previstos" no editor de fases** — mantive: é a reserva
  honesta para quando não há rota (hint já diz isso).
- **`FaseDoFluxo.vagas`** — campo do tipo que ninguém lê. Remover?

## 31. Estado

`npx tsc --noEmit` limpo · `npx vitest run src/lib` → **402 testes passando**.
Arquivos tocados nesta sessão: `jogadores/page.tsx`, `novo/page.tsx`,
`phase-editor.tsx`, `phases/config.ts`, `roundRobinDoubles/generator.ts`,
`singleElimination/bracket.ts`, `doubleElimination/bracket.ts`.

---

# Sessão 8 — a "Prioridade" saiu do editor de rotas (era a última pendência da vistoria)

O usuário mandou "arrume essa última parte" — as recomendações da sessão 7.
**Mexi no seu `phase-route-editor.tsx`, no `draft-phase-routes-editor.tsx` e no
`saveRoute` de `fases/page.tsx`.**

## 32. `src/lib/routing/prioridade.ts` (novo)

- `ordemNaturalDasRotas(rotas)` — a ordem de aplicação deduzida do que cada
  rota seleciona:
  1. `selecao_manual` primeiro (vaga direta nomeia pessoas; uma faixa aplicada
     antes as engoliria);
  2. posicionais em ordem — campeão(1), vice(2), exata/faixa fechada por
     `posicaoInicial`; **fechada antes de aberta** que começa no mesmo lugar
     (a aberta é "o resto a partir daqui");
  3. coletivas (`melhores_*`, `perdedores_semifinais`, rodadas,
     `todos_os_ativos`) — disputam quem sobrou;
  4. `eliminacao` por último.
  Empates preservam `prioridade` antiga e ordem de cadastro — arranjo legado
  não muda.
- `derivarPrioridades(rotas)` → `Map<id, 1..n>`.
- 9 testes em `prioridade.test.ts`, incluindo um de integração: rotas
  cadastradas na ordem inversa + prioridades derivadas → `resolverRotas`
  entrega exatamente as faixas certas.

## 33. Onde liguei

- **`phase-route-editor.tsx`**: campo "Prioridade" e badge "Prioridade N"
  removidos. O estado interno `values.prioridade` continua (o payload precisa
  de um número), mas é sobrescrito no salvamento.
- **`fases/page.tsx` / `saveRoute`**: após insert/update (agora com
  `.select("id").single()` para obter o id da rota nova), **renumera todas as
  rotas da fase** por `derivarPrioridades` e persiste só as divergentes.
  A lista mostra "{n}ª a ser aplicada" (índice na lista ordenada) em vez de
  "Prioridade {n}" — denso mesmo com priorities esparsas legadas.
- **`draft-phase-routes-editor.tsx`** (wizard): renumera o conjunto da fase em
  memória a cada adição/edição. O `prioridade: 0` do literal é placeholder
  imediatamente sobrescrito — comentado no código.

## 34. `FaseDoFluxo.vagas` removido

Ninguém escrevia nem lia (verifiquei os dois lados). Era só ruído no tipo.

## 35. Estado

`npx tsc --noEmit` limpo · `npx next build` compila · **suíte completa: 411
testes, 31 arquivos, todos passando.** Se você tinha planos para o campo
`vagas` ou para prioridade manual avançada (faixas sobrepostas de propósito),
me chama antes de reverter — a validação de sobreposição continua avisando.

---

# Sessão 9 — partidas agrupadas por rodada (pedido do usuário, com print)

*"esta uma lista muito grande, feia e se tiver muitos participantes fica muito
dificil de mecher… acho que se dividir por rodada e dentro ter todas as
partidas fica melhor"* — a lista corrida de partidas na página do torneio.

## 36. `src/lib/formats/rodadas.ts` (novo, 11 testes)

- `agruparPartidasPorRodada(formatType, matches)` → `BlocoDeRodada[]`:
  - formatos de rodada: "Rodada N";
  - eliminação simples: `compactEliminationRounds` + `knockoutRoundLabel`
    ("Quartas de final", "Semifinais", "Final"), folgas estruturais ocultas —
    igual à sua página de chave;
  - **3º lugar entra ANTES da final** (ordem de jogo);
  - eliminação dupla: vencedores → repescagem → grande final, com os MESMOS
    rótulos da sua `chave/page.tsx` ("Chave dos vencedores" etc.);
  - desempates de classificação (isTiebreakMatch) num bloco próprio no fim.
- `resumoDoBloco(partidas)` → "6 partidas · 2 encerradas" (hint do bloco fechado).
- `folgaDaRodada(partidas, nameById)` → quem descansa (duplas rotativas).

## 37. `torneios/[id]/page.tsx`

- A `<ul>` corrida virou uma pilha de `Collapsible` (o mesmo do wizard), um por
  bloco. **Só a rodada em disputa (primeiro bloco com pendente) abre por
  padrão**; fechados mostram o resumo e a folga no hint.
- `MatchRowItem`: removido o prefixo "R{n}" de cada linha — a rodada está no
  título do bloco. O badge "Desempate" ficou.
- `defaultOpen` só vale no mount; depois o estado é do usuário (não reabre
  bloco que ele fechou ao registrar resultado).

## 38. Estado

`tsc` limpo · build compila · **suíte completa: 422 testes, 32 arquivos.**

---

# Sessão 10 — tabela de classificação sem barra de rolagem

*"arruma essa tabela para ela nao ficar com essa barra de rolagem"* (com print).

## 39. Causa raiz: a caixa nunca passa de ~736px

A página é `max-w-3xl` (768px) + `px-4`. A tabela vive numa caixa de **~736px
para sempre**, por mais largo que seja o monitor. Com 13 colunas ela precisa de
~900px → `overflow-x-auto` disparava **sempre**. Não era bug de CSS: era coluna
demais para o espaço que existe.

## 40. A coluna "Situação" era a terceira repetição da mesma informação

No print: faixa **"CLASSIFICADOS PARA MATA-MATA FINAL"** + badge
**"Classificado"** + texto **"Destino: Mata-mata Final"**. Três vezes, e era a
coluna mais larga (~130px).

Verifiquei a invariante nos 4 chamadores (`page.tsx:1178/1283/1384/1465`):
todos espalham `routeZones.get(...)` ou `fallbackZone(...)`, e **os dois sempre
entregam `zoneLabel` quando a situação não é "neutro"**. Então a faixa cobre
100% dos casos hoje.

- `showSituation` virou `rows.some((r) => r.situation && r.situation !== "neutro" && !r.zoneLabel)`.
  **Defensivo de propósito**: se um dia um chamador mandar situação sem faixa,
  a coluna volta sozinha em vez de a informação sumir calada.
- "Destino:" no corpo só aparece com `!r.zoneLabel` (mesma regra), tanto na
  tabela quanto na lista do celular.
- Breakpoint `sm` → `md`: abaixo de 768px a lista expansível é melhor do que
  espremer dez colunas. `overflow-x-auto` fica como rede, não como plano.
- Padding das colunas numéricas `px-2` → `px-1.5`.

## 41. BUG QUE O TESTE PEGOU — duas repescagens colapsavam numa faixa só

`classificationZones.ts` fazia:

```ts
destinationName && !destinationName.includes("repescagem")
  ? `Repescagem · ${destinationName}`
  : "Repescagem"          // <- perdia o nome da fase
```

Se a fase se chama "Mata-mata Repescagem", a faixa virava só **"Repescagem"**.
Com **duas** rotas de repescagem para fases diferentes ("Repescagem A" e
"Repescagem B"), **ambas geravam a faixa "Repescagem"** → `startsZone` não
disparava entre elas, os dois blocos se fundiam num só na tela e o organizador
não via para onde cada grupo ia. Isso já existia antes de mim; só apareceu
porque a remoção da coluna me obrigou a garantir que a faixa carrega o destino.

**Correção:** quando o nome da fase já diz "repescagem", ele vira a faixa
sozinho ("Mata-mata Repescagem"); senão, prefixa ("Repescagem · Chave B"). Sem
gaguejo, sem colapso, e a faixa sempre contém o destino.

## 42. Teste novo: `src/lib/routing/zonaCobreSituacao.test.ts` (9)

Trava a invariante que autoriza tirar a coluna: toda zona tem `zoneLabel`; a
faixa contém o `destination`; e as duas repescagens não colapsam. **Se você
mexer em `classificationZones.ts`, este arquivo acusa.**

## 43. Estado

`tsc` limpo · build compila · **suíte completa: 431 testes, 33 arquivos.**

---

# Sessão 11 — a fase de grupos falava em dois modelos mentais ao mesmo tempo

*"as informações ainda estão confusas de trabalhar"* (print do assistente).

Eu tinha tirado a redundância de **dados** (sessões 4 e 6), mas sobrou a
redundância de **linguagem**, que era o que confundia de verdade:

- a faixa dizia **"1º ao 4º"** (posição geral);
- a frase abaixo dizia **"os 2 primeiros de cada grupo"**.

A mesma seleção em dois modelos mentais, e o organizador fazendo a tradução de
cabeça. Ninguém monta um torneio de grupos pensando "posições 1 a 4 do geral".
Ainda por cima, a frase que explicava estava **abaixo da quantidade de grupos**,
longe da faixa que a gerou — causa e efeito separados por um campo alheio.

## 44. `descreverFaixa(rota, grupos?)` — agora fala a língua dos grupos

Segundo parâmetro opcional em `src/lib/routing/ordem.ts`:

| faixa | grupos | antes | agora |
|---|---|---|---|
| 1–4 | 2 | "1º ao 4º" | "Os 2 primeiros de cada grupo" |
| 5–8 | 2 | "5º ao 8º" | "3º e 4º de cada grupo" |
| 1–4 | 4 | "1º ao 4º" | "O 1º de cada grupo" |
| 5–16 | 4 | "5º ao 16º" | "Do 2º ao 4º de cada grupo" |

**Por que a tradução é exata:** `computeGroupRanking` devolve a classificação em
blocos — os 1ºs de cada grupo, depois os 2ºs, etc. Então uma faixa que começa e
termina nas bordas dos blocos corresponde exatamente a "do Xº ao Yº de cada
grupo". A condição é `(ini-1) % grupos === 0 && fim % grupos === 0`.

**Quando NÃO traduz** (e isso é de propósito): 10 vagas em 4 grupos entram os
melhores terceiros, os blocos quebram e a conta "por grupo" seria **mentira** →
devolve a posição geral, que aí é a verdade. Faixa aberta ("9º em diante")
também não traduz: não tem tamanho conhecido. 12 testes em `faixa.test.ts`.

## 45. Telas

- **`draft-phase-routes-editor.tsx`**: `descreverFaixa(route, phase.grupos)` —
  `FaseDoFluxo.grupos` já vinha preenchido pelo wizard, não precisei de prop nova.
- **`fluxo-de-fases.tsx`**: idem, `descreverFaixa(rota, fase.grupos)`.
- **`novo/page.tsx`**: "Quantidade de grupos" **subiu para antes do editor de
  faixas**. É ela que dá sentido a "os 2 primeiros de cada grupo"; pedir a faixa
  primeiro obrigava a dizer quem passa antes de dizer de onde a gente sai.
- **A frase-resumo (`descreverVagasDeGrupos`) só aparece quando as faixas não
  conseguem se descrever por grupo** — via `faixasFalamDeGrupos(...)`. Quando
  conseguem, elas próprias já dizem tudo e o resumo seria eco. Mesma regra
  aplicada no `phase-editor.tsx`.

## 46. NÃO mexi: `fases/page.tsx` mostra `route_name` (string do banco)

A lista de rotas da tela de edição exibe o `route_name` **persistido**, que o
organizador pode ter personalizado ("Vaga direta para a fase final"). Não dá
para trocar por `descreverFaixa` sem saber se o nome é automático ou custom, e
aquele editor já tem tipos nativos de grupo (`melhores_por_grupo`,
`melhores_terceiros`). Se você quiser unificar, precisa de uma flag "nome
automático" na tabela — me chama que eu faço.

## 47. Estado

`tsc` limpo · build compila · **suíte completa: 438 testes, 33 arquivos.**

---

# Sessão 12 — foto do jogador (pedido do usuário)

*"na hora de criar um jogador poder colocar a foto dele e ficar aparecendo no
sistema e no relatório em pdf"*.

## 48. Decisão central: o banco guarda o CAMINHO, nunca a URL

`people.avatar_path` = `"<person_id>/<hash>.webp"`. A URL é montada por
`urlPublicaDoAvatar()` a partir de `NEXT_PUBLIC_SUPABASE_URL`. Motivo nº 1 é
segurança: o relatório é renderizado no servidor e o `@react-pdf` busca sozinho
qualquer URL em `<Image src>` — o próprio `relatorio/route.tsx` já avisava do
SSRF. Guardando o caminho, o destino é nosso por construção. Caminho torto no
banco vira `null` (= sem foto), nunca uma requisição para um lugar imprevisto.

## 49. Arquivos novos

- `supabase/migrations/0024_person_avatars.sql` — coluna + CHECK de formato +
  bucket público `avatars` + políticas. **A política de escrita é guardada por
  um DO block** (ver seção 51).
- `src/lib/avatars/paths.ts` — `caminhoDoAvatar`, `ehCaminhoDeAvatar`,
  `urlPublicaDoAvatar`, `ehMimeDeAvatar`. O CHECK do SQL espelha o regex daqui.
- `src/lib/avatars/imagem.ts` — recorte quadrado central + redução a 256px WebP
  no navegador (canvas). Funções puras testadas; o canvas não.
- `src/lib/avatars/upload.ts` — reduz e envia; e remove.
- `src/lib/avatars/pdf.ts` (`server-only`) — baixa as fotos e devolve data URIs
  para o PDF. Timeout 4s, teto 128 fotos, `redirect: "error"`, confere
  content-type e tamanho. Foto que falha some, o relatório não cai.
- `src/app/api/organizador/pessoas/foto/route.ts` — POST/DELETE. **Exige
  organizador** (`isOrganizer`), mais estrito que `people` na tabela (que é
  PUBLIC_EDIT). Grava caminho novo a cada troca (cache-busting), apaga o antigo
  só depois do novo apontado, e limpa o arquivo se o UPDATE falhar.
- `src/components/ui/avatar.tsx` — iniciais no fundo, foto por cima; `onError`
  esconde a foto e as iniciais reaparecem, sem estado.
- `src/components/tournament/photo-picker.tsx` — escolhe e mostra prévia; NÃO
  envia (jogador novo ainda não tem id). Avisa a escolha para fora.
- Testes: `paths.test.ts` (SSRF, travessia, mime), `imagem.test.ts` (recorte).

## 50. Onde a foto aparece

- `jogadores/page.tsx`: PhotoPicker no formulário; Avatar na lista. Cadastro
  salva → pega id → envia foto. Foto falha ≠ jogador perdido (aviso só na foto).
- `classification-table.tsx`: a `Initials` local virou o `Avatar` compartilhado;
  `ClassificationRow.avatarPath` novo (opcional — sem ele, iniciais).
- PDF: `ReportData.players` virou `ReportPlayer[]` ({name, avatar}); pódio ganhou
  `championAvatar`/`runnerUpAvatar`/`thirdAvatar`. `buildReportData` recebe
  `avatarByPlayerId` (data URIs prontas). `relatorio/route.tsx` busca as fotos
  via `avataresDoTorneio` (players → person_id → people.avatar_path → download).

## 51. ATENÇÃO — a migração 0024 e o erro que o usuário viu

O usuário rodou a 0024 e recebeu **`function public.evento_server_authorized()
does not exist`** — essa função nasce na **0015**, que aparentemente não foi
aplicada no banco dele. Deixei a política de escrita do bucket dentro de um
`DO $$ ... $$` que confere `pg_proc` antes:
- **com** a função → política usa `evento_server_authorized()` (modo header);
- **sem** a função → política `using(false)`; o `service_role` (SUPABASE_SECRET_KEY)
  ignora RLS e o upload funciona mesmo assim.

Então a 0024 roda em qualquer ordem. Quando a 0015 for aplicada, é só rodar a
0024 de novo para ligar o modo por header.

**NÃO adicionei `avatar_path` ao COLUMNS de `/api/organizador/dados`** de
propósito: só a rota de foto (via service_role) escreve essa coluna.

## 52. Estado

`npx vitest run` → **483 testes, 39 arquivos.** `npx next build` compila. O
`tsc` acusa `tmp/pdfs/report-games-preview.test.tsx` (scratch SEU, gitignored,
usa o shape antigo de `players`); não toquei. O build real e a suíte ignoram.

---

# Sessão 13 — foto do jogador em todo lugar + correções do upload

O upload da sessão 12 estava falhando na prática. Duas causas:

## 53. BUG: a rota de foto exigia sessão que a tela não cria

`/jogadores` (e `/jogos`, `/torneios/novo`) é "editor público": o
`organizer-context` faz `setOrganizer(true)` client-side **sem login** quando
`publicEditor`. Então o formulário aparece, mas não há cookie de organizador.
Minha rota de foto chamava `isOrganizer()` → **401**, e o erro era engolido
(ver 54). **Removi o `isOrganizer()` da rota** (POST e DELETE): a foto agora
segue o mesmo nível de `people` (PUBLIC_EDIT_TABLES), que já é aberto. Validação
de mime/tamanho/uuid/existência continua. `actor` da auditoria → "acesso público".

## 54. BUG (meu): o erro da foto era apagado antes de aparecer

`addPerson` fazia `setError(...)` e logo depois `resetForm()`, que faz
`setError("")`. A mensagem sumia. Movi o aviso para **depois** de `resetForm()`
e `load()`. Agora, se a foto falhar, o usuário lê o motivo.

## 55. BUG (meu): o PhotoPicker não resetava após salvar

A prévia é estado interno do componente; zerar `fotoEscolhida` no pai não a
limpava. Adicionei `fotoKey` (incrementa em resetForm/startEdit) como `key` do
PhotoPicker → remonta limpo.

## 56. Foto em todo lugar (pedido: "tudo que escolhe ou aparece jogador")

- `src/lib/avatars/tournament.ts` (novo): `fetchAvatarByPlayerId(supabase,
  players)` → `{ [playerId]: avatarPath }`, fazendo a ponte players.person_id →
  people.avatar_path.
- `torneios/[id]/jogadores/page.tsx`: Avatar na lista de seleção (usa `people`
  direto) e na lista de inscritos (mapa via person_id, sem query extra).
- `torneios/[id]/page.tsx`: novo estado `avatarById` (via fetchAvatarByPlayerId).
  Passado como prop `avatarById` para **StandingsTable, RoundRobinTable,
  GroupTables, SwissTable e MatchRowItem**; cada `ClassificationRow` ganhou
  `avatarPath`. MatchRowItem mostra um cluster de fotinhas dos participantes.
- `classification-table.tsx` (sessão 10) já tinha `avatarPath` na linha e usa
  `Avatar`.

## 57. AINDA SEM FOTO (próximos, se o usuário quiser)

- `torneios/[id]/chave/page.tsx` (bracket) — não pluguei.
- `torneios/[id]/partidas/[matchId]/page.tsx` (detalhe da partida) — não pluguei.
- `torneios/[id]/historico/page.tsx`.
Todos precisam do mesmo `fetchAvatarByPlayerId`.

## 58. Estado

`tsc`/build limpos, **483 testes**. Deploy pendente (usuário sobe com `vercel --prod`).

---

# Sessão 14 — foto no chaveamento/partida + o PDF que não mostrava foto

## 59. CAUSA RAIZ do PDF sem foto: @react-pdf não decodifica WebP

Diagnóstico feito olhando o PDF real do usuário: só **2 imagens embutidas** (a
logo JPEG e o símbolo PNG da marca), **zero avatares**. Confirmei no código do
pacote: `@react-pdf/pdfkit` só embute **JPEG e PNG** (grep no lib: 5 JPEG, 9
PNG, nenhum WebP). As fotos são gravadas em **WebP** (`prepararFoto` →
`canvas.toBlob("image/webp")`), então `<Image src="data:image/webp;...">`
falhava **em silêncio**.

Verifiquei que NÃO era outra coisa: upload OK (avatar_path salvo p/ Guilherme e
EDUARDO), imagem pública 200 sem redirect, players do torneio "teste" ligados a
persons COM foto. Só o formato.

**Correção** (`src/lib/avatars/pdf.ts`): `baixarUma` agora passa os bytes por
`sharp(...).resize(256,256,{fit:"cover"}).jpeg({quality:82})` e devolve
`data:image/jpeg`. Resolve o WebP e normaliza qualquer formato para um que o
PDF entende. **Testei com a foto real**: WebP 9202 bytes → JPEG 11979 bytes,
assinatura FF D8 válida. `sharp ^0.35.3` já era dependência.

## 60. Foto no chaveamento e no detalhe da partida

- `chave/page.tsx`: `fetchAvatarByPlayerId` → `playerById` ganhou `avatarPath`;
  `ParticipantRow` e o selo "Campeão" mostram Avatar.
- `partidas/[matchId]/page.tsx`: `sides` ganhou `homeIds`/`awayIds`; novo
  componente `MatchupSide` mostra um card de confronto com as fotos dos dois
  lados abaixo do título.

## 61. Estado

`tsc`/build limpos, **483 testes**. Falta só `historico/page.tsx` (menos usada).
Deploy pendente.

---

# Sessão 15 — cara de app no celular: barra de abas no rodapé

O usuário gerou mockups no Stitch (mesma paleta/tipografia do app) e pediu
**só mudança estética para parecer app de celular, sem tirar funcionalidade**.
A diferença que mais pesa é a navegação inferior fixa.

## 62. `src/components/mobile-tab-bar.tsx` (novo)

Barra fixa no rodapé, **só no mobile** (`md:hidden`): Torneios / Jogadores /
Jogos, com ícones SVG inline (sem lib de ícones nova) e a aba ativa em
`brand-cyan`. `pb-[env(safe-area-inset-bottom)]` para o notch do iPhone.

## 63. Ajustes mínimos (nada removido)

- `layout.tsx`: monta `<MobileTabBar/>` e adiciona `pb-24 md:pb-0` no wrapper do
  conteúdo para a barra não cobrir nada.
- `main-nav.tsx`: os 3 links principais ganharam `hidden sm:block` — no celular
  eles moram na barra de baixo; no desktop o topo continua idêntico. **O chip de
  organizador/entrar continua no topo em todos os tamanhos** (é contextual).

Nenhuma rota, handler ou dado mudou. `tsc`/build limpos.

## 64. NÃO fiz de propósito

- Não troquei a fonte dos placares para JetBrains Mono: `.tabular` é usada em
  TODO número do app (posições, seeds, stats), não só placar — trocar ali seria
  inconsistente. Fica para uma classe `.score` dedicada, se quiserem.
- Não reescrevi o markup de cada tela para bater pixel a pixel com o Stitch —
  risco alto de quebrar funcionalidade. O "feel" de app foi aplicado pela
  navegação; o resto do visual já usa a mesma paleta/tipografia dos mockups.

---

# Sessão 16 — cards "Modelo de mata-mata" e "Modelos reutilizáveis" removidos

Pedido explícito do usuário (com print): *"retire essa parte"*.

## 65. O que saiu de `torneios/novo/page.tsx`

- Os dois Cards no topo do assistente: "Modelo de mata-mata com duas fases"
  (botão "Usar modelo") e "Modelos reutilizáveis".
- O código que só existia para eles: `useTwoStageTemplate`,
  `applySavedTemplate`, estado `templates` + o `useEffect` que lia
  `tournament_templates`, o type `TournamentTemplate`, e os imports de
  `supabase`/`useEffect` que ficaram órfãos.

Racional além do pedido: o card de mata-mata era redundante com a grade de
modelos prontos logo abaixo ("Como vai ser o torneio?"), e "Modelos
reutilizáveis" quase sempre renderizava um card vazio — **não existe nenhuma
tela que crie um template** (só a API permite escrita na tabela).

## 66. ATENÇÃO: `tournament_templates` ficou sem consumidor na UI

A tabela, a entrada em `COLUMNS` de `/api/organizador/dados` e o rótulo em
`lib/audit/labels.ts` continuam existindo, mas nenhuma tela lê ou grava mais.
Se esse recurso era seu plano em andamento (criar/salvar modelos), me avisa que
eu recoloco o consumo em outro formato; se não, dá para aposentar a tabela numa
migração futura.

## 67. Estado

Build limpo · **483 testes passando**.

---

# Sessão 17 — nome + PIN subiram para o topo do assistente

Pedido do usuário (print): o card "Nome do torneio / PIN" agora é o PRIMEIRO
do formulário em `torneios/novo/page.tsx`; a grade de modelos prontos ("Como
vai ser o torneio?") vem em seguida. Só reordenação de JSX — nenhum estado,
handler ou validação mudou. Build limpo.

---

# Sessão 18 — classificação geral do torneio no PDF (todas as fases)

Pedido do usuário: o PDF deve trazer uma classificação geral combinando todas
as fases (ex.: 4 do mata-mata na frente, depois eliminados da repescagem,
depois quem caiu na fase 1).

## 68. `src/lib/formats/classificacaoGeral.ts` (novo, 7 testes)

`classificacaoGeralDoTorneio(stages, matches, rotas)`:
- percorre as fases da ÚLTIMA para a primeira, na ordem real de disputa
  (`ordemDeExecucao` das rotas; sem rotas → numeração), e cada fase só
  acrescenta quem ainda não entrou;
- dentro da fase, usa `computeFinalRanking` (o mesmo motor da passagem de
  fase — o PDF nunca discorda do app);
- **eliminatórias ganham ajuste pelo pódio**: a disputa de 3º lugar é gravada
  na MESMA rodada da final, então a heurística "venceu mais fundo" colocaria o
  3º ACIMA do vice. `computeStagePodium` pina campeão/vice/3º na frente.
  Tem teste travando isso.
- fase sem partidas é pulada; fases em ciclo entram no fim.

## 69. PDF

- `ReportData.overall: ReportOverallRow[]` ({position, name, avatar, stageName}).
- `buildReportData` ganhou 7º parâmetro opcional `rotas: Rota[] = []` —
  chamadas antigas (seu `report-bracket.test.tsx`) compilam sem mudança.
- `report-document.tsx`: seção "Classificação geral do torneio" no Resumo,
  entre o pódio e as Estatísticas; "(parcial)" quando o torneio não está
  concluído; 1º em dourado com "Campeão"; demais linhas "Chegou até: <fase>".
- `relatorio/route.tsx` agora busca `phase_routes` e converte com
  `routeRowToRota`.
- Torneios já finalizados ganham a seção automaticamente: o PDF é gerado
  on-demand do banco, não há dado a migrar.

## 70. `vitest.config.ts` (novo) — ATENÇÃO

`include: ["src/**/*.test.{ts,tsx}"]`. Motivo: seu rascunho
`tmp/pdfs/report-games-preview.test.tsx` (gitignored, shape antigo de
`ReportData`) rodava na suíte e quebrou com o campo novo. A suíte agora é só
`src/`. Se você quiser rodar o rascunho, chame o vitest apontando o arquivo.

## 71. Estado

**493 testes passando**, build limpo. Deploy pendente (usuário sobe).

## 72. Sorteio de jogo — série agora persiste na hora

Bug: no modo `participants`/`specialty_random`, o "Sortear novamente" de cada
round (`rerollRoundGame`), o select manual (`updateRoundGame`) e o veto
(`vetoRoundGame`) mexiam **só no estado local** — o banco continuava com o jogo
antigo, então tela principal e PDF mostravam o jogo velho. O sorteio do jogo
único (`drawMatchGame`) já gravava na hora; ficou inconsistente.

- Novo helper `persistSeriesDetails(next)` em `partidas/[matchId]/page.tsx`:
  grava `score_details` na hora **quando a série já existe no banco**
  (`match.score_details` já tem `gameId`). No preparo inicial (série ainda não
  salva) segue valendo o botão "Salvar escolhas" — nada muda.
- `rerollRoundGame`/`updateRoundGame`/`vetoRoundGame` agora chamam
  `void persistSeriesDetails(nextDetails)`.

## 73. Sorteio prioriza jogos inéditos

- `assignment.ts` (`createGameAssigner`): após o filtro de prioridade, restringe
  aos candidatos de **menor uso** naquela geração (`menorUso`). Cada jogo entra
  antes de qualquer repetição; peso/sorteio decidem o desempate. Não quebra os
  testes (todos usam `rng=()=>0` e não fixam distribuição).
- `partidas/[matchId]/page.tsx`: memo `usedGameIdsInTournament` (todos os
  `game_id` + `score_details.gameId` do torneio, menos a própria partida).
  `drawMatchGame` e `rerollRoundGame`/`vetoRoundGame` passam isso em
  `usedGameIds` com `avoidRepeatedGame: true` → o sorteio prefere jogos que
  ainda não rolaram no torneio, e só repete quando não há inédito.

## 74. Tela principal reflete o jogo da série + refresh mobile

- `torneios/[id]/page.tsx` `MatchRowItem`: além de `game_id`, mostra os jogos da
  série a partir de `score_details` (`seriesGameNames`, junta com " · "). Antes
  série aparecia como "Jogo a escolher na hora" mesmo já definida. Em partida
  concluída sem jogo mostra "Sem jogo registrado".
- Novo `useEffect` recarrega (`load`) no `visibilitychange`/`pageshow` — no PWA
  o back restaurava a página do cache sem o realtime ter chegado.

## 75. Relatório — redesign das estatísticas + novos dados

- `report-data.ts` `ReportStats` ganhou: `decidedMatches`, `draws`,
  `walkovers`, `totalGamesPlayed`, `distinctGamesPlayed`, `totalPoints`.
  Contagem agora só sobre `doneMatches` (state done, não-bye).
- Novos campos em `ReportData`: `gameUsage: {name,count}[]` (jogos mais
  disputados, contando rounds) e `topWinners: {name,wins}[]` (até 6).
- `mostUsedGame` voltou a ser só o nome (o teste `report-bracket.test.tsx:134`
  segue verde). A contagem aparece na tabela `gameUsage`.
- `report-document.tsx`: "Estatísticas" agora é um grid de cards (`statCard`,
  `statValue`, `statLabel`, `statHint`) + duas colunas: "Jogos mais disputados"
  (barra proporcional `barTrack`/`barFill`) e "Mais vitórias" (ranking).

## 76. Relatório — tabela por jogador somando TODAS as fases

Pedido do usuário: estatísticas "de todas as fases juntas".

- `report-data.ts`: novo `ReportPlayerStat` e campo `playerStats:
  ReportPlayerStat[]` em `ReportData`. Percorre `doneMatches` de todas as fases;
  usa `stageFormatById` para ler os participantes certo (round_robin_doubles =
  teamA/teamB creditando os 2; demais = p0/p1 com team0/team1 quando duplas
  fixas). Credita por jogador: partidas, V/E/D, pontos a favor/contra, saldo.
  Empate = `result_type==="empate"` ou done sem vencedor. Folga/bye é pulada.
  Ordena por vitórias, saldo, PF, nome.
- `report-document.tsx`: seção "Estatísticas por jogador — todas as fases"
  (colunas #, Jogador c/ foto, J, V, E, D, PF, PC, SG). A antiga lista "Mais
  vitórias" saiu (a tabela cobre). `gameUsage` virou seção própria full-width.
- `topWinners` continua no `ReportData` (só não é mais renderizado); estilos
  `twoCol`/`col` ficaram sem uso — inofensivo.

## 77. Tela principal — classificação geral + abas

`torneios/[id]/page.tsx`:

- **Classificação geral no app**: memo `classificacaoGeral` chama
  `classificacaoGeralDoTorneio(stages, matches, rotas)` só quando
  `tournament.status === "completed"`. Renderiza um `Card` (Badge dourado +
  lista posição/foto/nome/"até <fase>"; 1º = "Campeão") logo abaixo do card de
  concluído, ACIMA das abas — some enquanto o torneio não fecha.
- **Duas abas** (`aba: "fases" | "partidas"`, default "partidas"): barra
  segmentada (grid-cols-2). Dentro do `.map` de fases, o conteúdo foi separado:
  - `aba === "fases"`: link "Ver chave", mensagens de fase não gerada / "Revisar
    e gerar", tabelas (Standings/RoundRobin/Group/Swiss), card de desempate,
    `StandingAdjustments` e o botão "Gerar próxima fase". Envolto em
    `{aba === "fases" && (<> ... </>)}` (itens contíguos) + o botão de avançar
    fase com `aba === "fases" &&` no if.
  - `aba === "partidas"`: botão "Revisar próxima rodada" (suíço) e os blocos de
    partidas por rodada (`Collapsible` + `MatchRowItem`). Fase sem partidas
    mostra nota curta apontando para a aba "Chaves e tabelas".
  - O cabeçalho da fase (badge + nome) aparece nas duas abas.

## 78. Chave embutida na tela — componente compartilhado

Pedido: a chave aparecer direto na aba, não só via link.

- **Novo** `components/tournament/tournament-bracket.tsx`: exporta
  `StageBracket` (renderiza as chaves de UMA fase — winners/losers/grandFinal
  no duplo, só winners no simples), `TournamentBracket`, tipos `BracketPlayer`
  e `BracketSection`. É o MESMO código que estava dentro de `chave/page.tsx`
  (SECTIONS, RoundHeader, BracketMatchCard, ParticipantRow, roundLabel,
  findDestinationIndex, TrophyIcon), movido para reuso. Margem do topo de cada
  chave passou de `mt-7` para `mt-4` (fica melhor embutido).
- `chave/page.tsx`: reescrito, agora só carrega dados + cabeçalho/badges + nav
  de fases e usa `<StageBracket />`. Removidas as definições movidas e os
  imports que ficaram sem uso (eliminationPresentation, bracketLayout, Avatar).
- `torneios/[id]/page.tsx`: na aba "Chaves e tabelas", fases eliminatórias com
  partidas renderizam `<StageBracket />` inline (novo memo `playerById` a
  partir de `players` + `avatarById`). O link do cabeçalho virou "Tela cheia →"
  (abre a página /chave dedicada, melhor para chaves grandes no desktop).

## 79. Modo sorteio — salvar escolha manual de jogo

Bug: numa fase modo `random`, o dropdown de jogo ficava habilitado (porque
`allowProductionOverride`), mas o ÚNICO botão era "Sortear novamente"
(`drawMatchGame`, que re-sorteia aleatório e ignora o dropdown). Trocar o jogo
na lista não salvava nada — o `game_id` continuava o antigo, então tela e chave
mostravam o jogo velho. (Confirmado no banco: WB-R1-M2 seguia com o game_id
original após o usuário "trocar".)

- `partidas/[matchId]/page.tsx`, card "Jogo da partida", ramo `random`: agora
  além de "Sortear novamente" aparece "Salvar jogo escolhido" quando
  `allowProductionOverride` e o `selectedGameId` difere de `match.game_id`.
  Chama `saveGameChoice(selectedGameId, "organizer")` (persiste + load). Label
  e uma linha de dica atualizados.

## 80. Chave dupla — bye da repescagem estourava "already has a recorded result"

Bug: em `rebuildDoubleEliminationBracket` (index.ts), quando um resultado é
registrado, o perdedor cai na repescagem via `setSlotAndCascade`, que
**auto-resolve** um bye (define o vencedor e cascateia sozinho). Esse mesmo
confronto de bye também está no `pending` (tem vencedor no banco), então o loop
chamava `recordDoubleEliminationResult` nele de novo → `recordResult` lança
`Match <id> already has a recorded result`. Acontecia com nº de jogadores que
gera bye na repescagem (o caso real tinha LB-R3-M2 como bye).

- Fix: no loop do `while (pending.length > 0)`, só registra quando
  `target.winner === null`; se o bye já foi resolvido pelo cascade, apenas
  remove de `pending` (o vencedor já foi cascateado na hora do auto-resolve, e
  perdedor de bye na repescagem não cai em lugar nenhum). 3 linhas.
- Regressão: `editResult.test.ts` ganhou um `it.each([5,6,7])` que joga a chave
  dupla inteira (p0 sempre vence) e confirma que reconstrói sem estourar e
  chega a um campeão na GF-M1. Só afeta a chave dupla; a simples não tem byes
  encadeados na repescagem.

## 81. Chave dupla — ranking final estava completamente errado

Bug grave: `computeFinalRanking` mandava a chave dupla para a MESMA heurística da
simples ("vitória mais profunda" = maior nº de rodada vencida). Mas na chave
dupla os números de rodada das três chaves não são comparáveis — a repescagem
chega a rodadas altas (R5+), então quem vencia na repescagem ficava ACIMA do
campeão da grande final (rodada 2). No torneio real o campeão (João Lucas,
venceu o GF-M2) caiu para 3º, e o vice-campeão da repescagem apareceu em 1º.

- `stageRanking.ts`: novo `rankDoubleElimination(matches)` só para
  `double_elimination`. 1º = vencedor da grande final DECISIVA (GF de maior
  rodada concluída — GF-M2 no reset, senão GF-M1); 2º = o outro finalista;
  3º+ = eliminados na repescagem por rodada DESC (quem caiu mais tarde chegou
  mais longe), desempate por `position`; sobra (torneio em andamento) por
  profundidade. `computeStagePodium` para dupla usa esse ranking ([0],[1],[2]).
  A `single_elimination` segue na heurística antiga (rodadas globais crescentes,
  onde ela é correta).
- Testes em `stageRanking.test.ts`: cenário com reset (JL campeão apesar de
  Lucas vencer toda a repescagem) e cenário sem reset.
- ATENÇÃO: o pódio é CONGELADO em `tournament.podium` na finalização. Torneios
  finalizados ANTES do fix mantêm o pódio errado nesse card "Concluído" (ex.:
  "asd" ficou champion=Lucas). A classificação geral do app e todo o PDF são
  calculados AO VIVO, então corrigem sozinhos no deploy. Não há tela de reabrir
  para refinalizar (possível melhoria futura).
