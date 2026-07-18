import type { FaseDoFluxo, ProblemaValidacao, Rota } from "./types";
import { folgasNecessarias } from "./resolve";
import { ordemDeExecucao } from "./ordem";

const EXIGE_POTENCIA_DE_DOIS = new Set(["single_elimination", "double_elimination"]);

/** Uma fase alcança a si mesma seguindo as rotas? (busca em profundidade) */
function temCiclo(fases: FaseDoFluxo[], rotas: Rota[]): string[] {
  const adjacentes = new Map<string, string[]>();
  for (const fase of fases) adjacentes.set(fase.id, []);
  for (const rota of rotas) {
    if (!rota.faseDestinoId) continue;
    adjacentes.get(rota.faseOrigemId)?.push(rota.faseDestinoId);
  }

  const emVisita = new Set<string>();
  const concluidas = new Set<string>();
  const ciclos: string[] = [];

  const visitar = (id: string): boolean => {
    if (emVisita.has(id)) return true;
    if (concluidas.has(id)) return false;
    emVisita.add(id);
    for (const proximo of adjacentes.get(id) ?? []) {
      if (visitar(proximo)) {
        ciclos.push(id);
        return true;
      }
    }
    emVisita.delete(id);
    concluidas.add(id);
    return false;
  };

  for (const fase of fases) visitar(fase.id);
  return ciclos;
}

/**
 * Valida o fluxo inteiro antes de o torneio começar.
 *
 * "erro" impede iniciar; "alerta" é algo que o organizador deve saber mas que
 * o sistema resolve sozinho (folga automática, por exemplo).
 */
export function validarFluxo(
  fases: FaseDoFluxo[],
  rotas: Rota[],
  participantesIniciais: number
): ProblemaValidacao[] {
  const problemas: ProblemaValidacao[] = [];
  const porId = new Map(fases.map((f) => [f.id, f]));
  const ordenadas = [...fases].sort((a, b) => a.ordem - b.ordem);

  // --- Rota apontando para lugar nenhum ou para si mesma ---
  for (const rota of rotas) {
    if (rota.faseDestinoId && !porId.has(rota.faseDestinoId)) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A rota "${rota.nome}" aponta para uma fase que não existe.`,
        faseId: rota.faseOrigemId,
      });
    }
    if (rota.faseDestinoId === rota.faseOrigemId) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A rota "${rota.nome}" manda os participantes de volta para a própria fase.`,
        faseId: rota.faseOrigemId,
      });
    }
    if (
      rota.posicaoInicial !== null &&
      rota.posicaoFinal !== null &&
      rota.posicaoInicial > rota.posicaoFinal
    ) {
      problemas.push({
        gravidade: "erro",
        mensagem: `Na rota "${rota.nome}", a posição inicial (${rota.posicaoInicial}º) é maior que a final (${rota.posicaoFinal}º).`,
        faseId: rota.faseOrigemId,
      });
    }
    if (rota.posicaoInicial !== null && rota.posicaoInicial < 1) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A rota "${rota.nome}" usa uma posição impossível (${rota.posicaoInicial}º).`,
        faseId: rota.faseOrigemId,
      });
    }
    // Eliminado não vai para lugar nenhum — isso é o que "eliminado" significa.
    if (rota.situacao === "eliminado" && rota.faseDestinoId) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A rota "${rota.nome}" marca os participantes como eliminados mas os envia para outra fase.`,
        faseId: rota.faseOrigemId,
      });
    }
  }

  // --- Ciclos ---
  const ciclos = temCiclo(fases, rotas);
  if (ciclos.length > 0) {
    const nomes = [...new Set(ciclos)].map((id) => porId.get(id)?.nome ?? id).join(", ");
    problemas.push({
      gravidade: "erro",
      mensagem: `As fases formam um ciclo e o torneio nunca terminaria: ${nomes}.`,
    });
  }

  // --- Posições em duas rotas da mesma fase ---
  for (const fase of fases) {
    const daFase = rotas.filter((r) => r.faseOrigemId === fase.id);
    const dono = new Map<number, string>();
    const conflitos = new Set<number>();

    for (const rota of daFase) {
      const inicio = rota.posicaoInicial;
      const fim = rota.posicaoFinal ?? rota.posicaoInicial;
      if (inicio === null || fim === null) continue;
      for (let p = inicio; p <= fim; p++) {
        if (dono.has(p) && dono.get(p) !== rota.id) conflitos.add(p);
        else dono.set(p, rota.id);
      }
    }

    if (conflitos.size > 0) {
      const lista = [...conflitos].sort((a, b) => a - b).map((p) => `${p}º`).join(" e ");
      problemas.push({
        gravidade: "erro",
        mensagem: `As posições ${lista} estão configuradas em duas rotas diferentes.`,
        faseId: fase.id,
      });
    }
  }

  // Origem e encerramento são deduzidos pelo grafo, não pela numeração. Ainda
  // exigimos uma única entrada do plantel e permitimos ficar sem rota de saída
  // apenas à última fase da ordem calculada. Assim uma "Fase 4" pode alimentar
  // a "Fase 2" sem ser confundida com a final.
  const execution = ordemDeExecucao(fases, rotas);
  const initialStageId = execution.fasesIniciais
    .map((id) => porId.get(id))
    .filter((fase): fase is FaseDoFluxo => Boolean(fase))
    .sort((a, b) => a.ordem - b.ordem)[0]?.id;
  const finalStageId = execution.ordem.at(-1)?.id;
  for (const fase of fases) {
    const recebe = rotas.some((rota) => rota.faseDestinoId === fase.id);
    const envia = rotas.some((rota) => rota.faseOrigemId === fase.id);
    if (!recebe && fase.id !== initialStageId) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A ${fase.nome} não recebe participantes de nenhuma fase.`,
        faseId: fase.id,
      });
    }
    if (!envia && fase.id !== finalStageId) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A ${fase.nome} não possui nenhuma rota de saída.`,
        faseId: fase.id,
      });
    }
  }

  // --- Quantidade prevista x formato ---
  const previstos = preverParticipantes(fases, rotas, participantesIniciais);
  for (const fase of ordenadas) {
    const quantidade = previstos.get(fase.id) ?? 0;
    if (quantidade === 0) continue;

    if (quantidade === 1) {
      problemas.push({
        gravidade: "erro",
        mensagem: `A ${fase.nome} receberia apenas 1 participante — não há com quem jogar.`,
        faseId: fase.id,
      });
      continue;
    }

    const folgas = folgasNecessarias(quantidade, EXIGE_POTENCIA_DE_DOIS.has(fase.formato));
    if (folgas > 0) {
      problemas.push({
        gravidade: "alerta",
        mensagem: `A ${fase.nome} recebe ${quantidade} participantes, mas a chave exige ${
          quantidade + folgas
        } posições. ${folgas === 1 ? "Será adicionada 1 folga automática." : `Serão adicionadas ${folgas} folgas automáticas.`}`,
        faseId: fase.id,
      });
    }
  }

  return problemas;
}

/**
 * Quantos participantes cada fase deve receber, seguindo as rotas.
 *
 * Estimativa estática (feita antes de qualquer partida), usada pela prévia:
 * conta quantas posições cada rota cobre, respeitando o teto.
 */
export function preverParticipantes(
  fases: FaseDoFluxo[],
  rotas: Rota[],
  participantesIniciais: number
): Map<string, number> {
  // A previsão TEM de seguir a ordem real de disputa, não a numeração das
  // fases. Se a Fase 2 recebe o vencedor da Fase 4, processar a Fase 2 antes
  // (só porque tem número menor) a contabiliza sem esse vencedor e sub-estima
  // quantos entram nela.
  const { ordem, emCiclo } = ordemDeExecucao(fases, rotas);
  const porId = new Map(fases.map((f) => [f.id, f]));
  // Fases em ciclo não têm ordem possível; entram no fim só para não sumirem
  // do resultado (a validação já acusa o ciclo em separado).
  const ordenadas = [...ordem, ...emCiclo.map((id) => porId.get(id)!).filter(Boolean)];

  const previsto = new Map<string, number>();
  const iniciais = new Set(ordemDeExecucao(fases, rotas).fasesIniciais);
  for (const fase of fases) {
    previsto.set(fase.id, iniciais.has(fase.id) ? participantesIniciais : 0);
  }

  for (const fase of ordenadas) {
    const naFase = previsto.get(fase.id) ?? 0;
    if (naFase === 0) continue;

    for (const rota of rotas.filter((r) => r.faseOrigemId === fase.id)) {
      if (!rota.faseDestinoId) continue;

      let quantidade: number;
      if (rota.tipo === "posicao_exata" || rota.tipo === "campeao_da_fase" || rota.tipo === "vice_da_fase") {
        quantidade = 1;
      } else if (["melhores_gerais", "melhores_quartos", "melhores_nao_classificados"].includes(rota.tipo)) {
        quantidade = Math.min(rota.maximo ?? 0, naFase);
      } else if (rota.tipo === "melhores_por_grupo") {
        quantidade = Math.min((rota.porGrupo ?? 0) * (fase.grupos ?? 0), naFase);
      } else if (rota.tipo === "melhores_terceiros") {
        quantidade = Math.min(rota.maximo ?? 0, fase.grupos ?? naFase, naFase);
      } else if (rota.tipo === "perdedores_semifinais") {
        quantidade = Math.min(2, naFase);
      } else if (rota.tipo === "vencedores_da_rodada" || rota.tipo === "perdedores_da_rodada") {
        quantidade = Math.min(Math.ceil(naFase / 2), rota.maximo ?? naFase);
      } else if (rota.tipo === "selecao_manual") {
        quantidade = Math.min(rota.participantIds?.length ?? rota.maximo ?? 0, participantesIniciais);
      } else if (rota.tipo === "todos_os_ativos") {
        quantidade = naFase;
      } else {
        const inicio = rota.posicaoInicial ?? 1;
        const fim = Math.min(rota.posicaoFinal ?? naFase, naFase);
        quantidade = Math.max(0, fim - inicio + 1);
      }

      if (rota.maximo !== null) quantidade = Math.min(quantidade, rota.maximo);

      previsto.set(rota.faseDestinoId, (previsto.get(rota.faseDestinoId) ?? 0) + quantidade);
    }
  }

  return previsto;
}
