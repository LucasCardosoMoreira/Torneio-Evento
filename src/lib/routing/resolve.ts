import type {
  ContextoResolucaoRotas,
  DestinoResolvido,
  ResolucaoRotas,
  Rota,
} from "./types";

/**
 * As posições (1-based) que uma rota cobre, dada a quantidade de classificados.
 * `posicaoFinal: null` significa faixa aberta ("10º em diante").
 */
function posicoesDaRota(rota: Rota, total: number): number[] {
  switch (rota.tipo) {
    case "posicao_exata":
      return rota.posicaoInicial ? [rota.posicaoInicial] : [];

    case "campeao_da_fase":
      return [1];

    case "vice_da_fase":
      return [2];

    case "melhores_gerais": {
      const n = rota.maximo ?? 0;
      return Array.from({ length: Math.min(n, total) }, (_, i) => i + 1);
    }

    case "todos_os_ativos":
      return Array.from({ length: total }, (_, i) => i + 1);

    case "faixa_de_posicoes":
    case "eliminacao": {
      const inicio = rota.posicaoInicial ?? 1;
      const fim = rota.posicaoFinal ?? total;
      if (inicio > fim) return [];
      const posicoes: number[] = [];
      for (let p = inicio; p <= Math.min(fim, total); p++) posicoes.push(p);
      return posicoes;
    }

    default:
      return [];
  }
}

/**
 * Aplica as rotas de uma fase sobre a sua classificação final.
 *
 * `classificacao` vem ordenada do 1º ao último. As rotas são aplicadas por
 * prioridade e, dentro dela, na ordem em que foram cadastradas.
 *
 * Um participante só entra numa rota: a primeira que o pegar o reserva. É isso
 * que garante que quem já foi classificado direto não apareça também na
 * repescagem quando as faixas se sobrepõem por engano — a validação avisa da
 * sobreposição, mas em tempo de execução ninguém é duplicado.
 */
export function resolverRotas(
  classificacao: string[],
  rotas: Rota[],
  contexto: ContextoResolucaoRotas = {}
): ResolucaoRotas {
  const total = classificacao.length;
  const usados = new Set<string>();
  const destinos: DestinoResolvido[] = [];

  const ordenadas = [...rotas].sort((a, b) => a.prioridade - b.prioridade);

  for (const rota of ordenadas) {
    let candidatos: string[];
    if (rota.tipo === "melhores_por_grupo") {
      const quantidade = rota.porGrupo ?? 0;
      candidatos = Array.from({ length: quantidade }, (_, position) =>
        (contexto.grupos ?? []).map((group) => group[position]).filter(Boolean)
      ).flat();
    } else if (rota.tipo === "melhores_terceiros") {
      const terceiros = new Set(
        (contexto.grupos ?? []).map((group) => group[2]).filter(Boolean)
      );
      candidatos = classificacao
        .filter((participantId) => terceiros.has(participantId))
        .slice(0, rota.maximo ?? total);
    } else if (rota.tipo === "melhores_quartos") {
      const fourths = new Set((contexto.grupos ?? []).map((group) => group[3]).filter(Boolean));
      candidatos = classificacao.filter((participantId) => fourths.has(participantId)).slice(0, rota.maximo ?? total);
    } else if (rota.tipo === "melhores_nao_classificados") {
      candidatos = classificacao.slice(0, rota.maximo ?? total);
    } else if (rota.tipo === "perdedores_semifinais") {
      candidatos = contexto.semifinalLosers ?? [];
    } else if (rota.tipo === "vencedores_da_rodada") {
      candidatos = contexto.roundWinners?.[rota.posicaoInicial ?? 1] ?? [];
    } else if (rota.tipo === "perdedores_da_rodada") {
      candidatos = contexto.roundLosers?.[rota.posicaoInicial ?? 1] ?? [];
    } else if (rota.tipo === "selecao_manual") {
      candidatos = rota.participantIds ?? [];
    } else {
      candidatos = posicoesDaRota(rota, total)
        .map((position) => classificacao[position - 1])
        .filter(Boolean);
    }
    const participantes: string[] = [];

    for (const id of candidatos) {
      if (!id || usados.has(id)) continue;
      if (rota.maximo !== null && participantes.length >= rota.maximo) break;
      participantes.push(id);
      usados.add(id);
    }

    destinos.push({
      faseDestinoId: rota.faseDestinoId,
      situacao: rota.situacao,
      rotaId: rota.id,
      rotaNome: rota.nome,
      participantes,
    });
  }

  return {
    destinos,
    semRota: classificacao.filter((id) => !usados.has(id)),
  };
}

/**
 * Junta tudo que chega numa fase, vindo de várias fases de origem.
 *
 * A ordem importa: ela vira a ordem de cabeça de chave do destino. Rotas de
 * prioridade menor entram primeiro, então "1º ao 6º da Fase 1" fica à frente
 * do "vencedor da Fase 2" — o classificado direto é mais forte que quem veio
 * da repescagem, e a chave deve refletir isso.
 */
export function participantesDaFase(
  faseDestinoId: string,
  resolucoesPorFase: { rotas: Rota[]; resolucao: ResolucaoRotas }[]
): string[] {
  const entradas: { prioridade: number; ids: string[] }[] = [];

  for (const { rotas, resolucao } of resolucoesPorFase) {
    for (const destino of resolucao.destinos) {
      if (destino.faseDestinoId !== faseDestinoId) continue;
      const rota = rotas.find((r) => r.id === destino.rotaId);
      entradas.push({
        prioridade: rota?.prioridade ?? 0,
        ids: destino.participantes,
      });
    }
  }

  entradas.sort((a, b) => a.prioridade - b.prioridade);

  // Uma origem mal configurada pode mandar o mesmo participante duas vezes
  // (ex.: "melhores gerais" e "campeão da fase" apontando para o mesmo lugar).
  // Aqui a última linha de defesa: ninguém entra duas vezes na mesma fase.
  const vistos = new Set<string>();
  const ordenados: string[] = [];
  for (const entrada of entradas) {
    for (const id of entrada.ids) {
      if (vistos.has(id)) continue;
      vistos.add(id);
      ordenados.push(id);
    }
  }
  return ordenados;
}

/**
 * Quantas folgas a chave vai precisar criar.
 *
 * Um mata-mata só fecha com potência de 2: 7 classificados numa chave de 8
 * geram 1 folga. Retorna 0 quando o formato não exige tamanho fixo.
 */
export function folgasNecessarias(participantes: number, exigePotenciaDeDois: boolean): number {
  if (!exigePotenciaDeDois || participantes < 2) return 0;
  let tamanho = 1;
  while (tamanho < participantes) tamanho *= 2;
  return tamanho - participantes;
}
