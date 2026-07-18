import type { FaseDoFluxo, Rota } from "./types";

export interface OrdemDeExecucao {
  /** Fases na ordem em que precisam ser disputadas. */
  ordem: FaseDoFluxo[];
  /** Fases que recebem o plantel do torneio (ninguém as alimenta). */
  fasesIniciais: string[];
  /** Ids que não couberam na ordem porque estão presas num ciclo. */
  emCiclo: string[];
}

/**
 * Descobre sozinho em que ordem as fases precisam acontecer.
 *
 * O organizador declara para onde vai cada posição; a ordem sai disso. Se a
 * Fase 2 recebe o vencedor da Fase 4, então a Fase 4 tem de ser disputada
 * antes — e ninguém deveria precisar dizer isso ao sistema, muito menos
 * numerar as fases na mão até bater.
 *
 * É uma ordenação topológica (algoritmo de Kahn): começa pelas fases que
 * ninguém alimenta e só libera uma fase quando todas as que a abastecem já
 * saíram. Empates de prontidão são desfeitos pela `ordem` que o organizador
 * deu, para a lista ficar estável e previsível entre recarregamentos.
 *
 * Fases presas num ciclo (A alimenta B que alimenta A) não têm ordem possível
 * e voltam em `emCiclo` para a validação acusar.
 */
export function ordemDeExecucao(fases: FaseDoFluxo[], rotas: Rota[]): OrdemDeExecucao {
  const porId = new Map(fases.map((f) => [f.id, f]));

  // Quem alimenta quem. Um Set por destino: duas rotas da mesma fase de origem
  // (ex.: "1º ao 4º" e "5º ao 8º") são UMA dependência, não duas.
  const alimentadoresDe = new Map<string, Set<string>>();
  const destinosDe = new Map<string, Set<string>>();
  for (const fase of fases) {
    alimentadoresDe.set(fase.id, new Set());
    destinosDe.set(fase.id, new Set());
  }
  for (const rota of rotas) {
    if (!rota.faseDestinoId) continue;
    if (!porId.has(rota.faseOrigemId) || !porId.has(rota.faseDestinoId)) continue;
    if (rota.faseDestinoId === rota.faseOrigemId) continue;
    alimentadoresDe.get(rota.faseDestinoId)!.add(rota.faseOrigemId);
    destinosDe.get(rota.faseOrigemId)!.add(rota.faseDestinoId);
  }

  const pendentes = new Map<string, number>(
    fases.map((f) => [f.id, alimentadoresDe.get(f.id)!.size])
  );

  const porOrdemDeclarada = (a: string, b: string) =>
    (porId.get(a)?.ordem ?? 0) - (porId.get(b)?.ordem ?? 0);

  const fasesIniciais = fases
    .filter((f) => pendentes.get(f.id) === 0)
    .map((f) => f.id)
    .sort(porOrdemDeclarada);

  const prontas = [...fasesIniciais];
  const ordem: FaseDoFluxo[] = [];

  while (prontas.length > 0) {
    prontas.sort(porOrdemDeclarada);
    const atual = prontas.shift()!;
    ordem.push(porId.get(atual)!);

    for (const destino of destinosDe.get(atual) ?? []) {
      const restante = (pendentes.get(destino) ?? 0) - 1;
      pendentes.set(destino, restante);
      if (restante === 0) prontas.push(destino);
    }
  }

  const emCiclo = fases.filter((f) => !ordem.includes(f)).map((f) => f.id);

  return { ordem, fasesIniciais, emCiclo };
}

/**
 * A ordem em texto, para a interface mostrar sem o organizador ter que
 * interpretar um grafo: "1º Fase 1 · 2º Fase 4 · 3º Fase 2 · 4º Fase 3".
 */
export function descreverOrdem(ordem: FaseDoFluxo[]): string {
  return ordem.map((fase, i) => `${i + 1}º ${fase.nome}`).join(" · ");
}

/**
 * Por que cada fase acontece quando acontece — a explicação que responde
 * "por que a Fase 4 vem antes da Fase 2?".
 */
export function explicarOrdem(
  fases: FaseDoFluxo[],
  rotas: Rota[]
): { faseId: string; nome: string; posicao: number; porque: string }[] {
  const { ordem } = ordemDeExecucao(fases, rotas);
  const porId = new Map(fases.map((f) => [f.id, f]));

  return ordem.map((fase, i) => {
    const alimentadores = [
      ...new Set(
        rotas
          .filter((r) => r.faseDestinoId === fase.id)
          .map((r) => porId.get(r.faseOrigemId)?.nome)
          .filter((n): n is string => Boolean(n))
      ),
    ];

    return {
      faseId: fase.id,
      nome: fase.nome,
      posicao: i + 1,
      porque:
        alimentadores.length === 0
          ? "Recebe todos os inscritos do torneio."
          : `Depende ${alimentadores.length === 1 ? "de" : "das fases"} ${alimentadores.join(" e ")}, então acontece depois.`,
    };
  });
}

/**
 * A faixa de uma rota em linguagem de gente: "1º ao 4º", "9º e 10º", "5º",
 * "10º em diante". Fica aqui, e não na tela, porque a mesma frase é usada na
 * interface, no relatório e nas mensagens de validação.
 *
 * Numa fase de grupos, passe quantos grupos ela tem: a faixa então fala a
 * língua dos grupos ("Os 2 primeiros de cada grupo") em vez da posição geral
 * ("1º ao 4º"). É a mesma seleção — mas ninguém organiza um torneio de grupos
 * pensando "posições 1 a 4 do geral", e obrigar a fazer essa conta de cabeça
 * era o que deixava a tela confusa.
 */
export function descreverFaixa(rota: Rota, grupos?: number | null): string {
  const { posicaoInicial: ini, posicaoFinal: fim } = rota;
  if (ini === null) return "Todos";

  const porGrupo = emLinguagemDeGrupos(ini, fim, grupos);
  if (porGrupo) return porGrupo;

  if (fim === null) return `${ini}º em diante`;
  if (ini === fim) return `${ini}º`;
  if (fim === ini + 1) return `${ini}º e ${fim}º`;
  return `${ini}º ao ${fim}º`;
}

/**
 * Traduz uma faixa de posições gerais para posições dentro do grupo.
 *
 * A classificação de uma fase de grupos sai em blocos: primeiro os 1ºs de cada
 * grupo, depois os 2ºs, e assim por diante. Então uma faixa que começa e
 * termina nas bordas desses blocos corresponde exatamente a "do Xº ao Yº de
 * cada grupo".
 *
 * Quando a faixa não se alinha aos blocos (10 vagas em 4 grupos, onde entram
 * os melhores terceiros), a tradução seria mentira: devolve `null` e a frase
 * volta a falar em posição geral, que aí é a verdade.
 */
function emLinguagemDeGrupos(
  ini: number,
  fim: number | null,
  grupos?: number | null
): string | null {
  if (!grupos || grupos < 2 || fim === null) return null;
  if ((ini - 1) % grupos !== 0 || fim % grupos !== 0) return null;

  const de = (ini - 1) / grupos + 1;
  const ate = fim / grupos;
  if (de === ate) return de === 1 ? "O 1º de cada grupo" : `O ${de}º de cada grupo`;
  if (de === 1) return `Os ${ate} primeiros de cada grupo`;
  if (ate === de + 1) return `${de}º e ${ate}º de cada grupo`;
  return `Do ${de}º ao ${ate}º de cada grupo`;
}
