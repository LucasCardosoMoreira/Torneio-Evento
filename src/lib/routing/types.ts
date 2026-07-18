/**
 * Rotas de saída: para onde vai cada posição ao fim de uma fase.
 *
 * Substitui o modelo antigo (`advance_count`: "os N melhores vão para a fase
 * seguinte"), que não sabia expressar repescagem, eliminação explícita nem
 * ramificação. Aqui cada fase declara uma tabela de direcionamento e o
 * torneio deixa de ser uma linha reta.
 */

export type TipoRota =
  | "faixa_de_posicoes"
  | "posicao_exata"
  | "melhores_gerais"
  | "melhores_por_grupo"
  | "melhores_terceiros"
  | "melhores_quartos"
  | "melhores_nao_classificados"
  | "campeao_da_fase"
  | "vice_da_fase"
  | "perdedores_semifinais"
  | "vencedores_da_rodada"
  | "perdedores_da_rodada"
  | "selecao_manual"
  | "todos_os_ativos"
  | "eliminacao";

export type SituacaoRota =
  | "classificacao_direta"
  | "classificado"
  | "repescagem"
  | "eliminado"
  | "campeao"
  | "vice_campeao"
  | "terceiro_lugar"
  | "aguardando";

export const SITUACAO_LABEL: Record<SituacaoRota, string> = {
  classificacao_direta: "Classificação direta",
  classificado: "Classificado",
  repescagem: "Repescagem",
  eliminado: "Eliminado",
  campeao: "Campeão",
  vice_campeao: "Vice-campeão",
  terceiro_lugar: "Terceiro lugar",
  aguardando: "Aguardando",
};

export interface Rota {
  id: string;
  /** Fase de onde os participantes saem. */
  faseOrigemId: string;
  /** Fase de destino. `null` = ninguém avança (eliminação/pódio). */
  faseDestinoId: string | null;
  nome: string;
  tipo: TipoRota;
  /** 1-based, inclusivo. Usado por faixa_de_posicoes e posicao_exata. */
  posicaoInicial: number | null;
  /** 1-based, inclusivo. `null` em faixa aberta ("10º em diante"). */
  posicaoFinal: number | null;
  situacao: SituacaoRota;
  /** Teto de participantes que esta rota entrega. */
  maximo: number | null;
  /** Rotas de prioridade menor são aplicadas antes e "reservam" o participante. */
  prioridade: number;
  /** Quantos por grupo, para melhores_por_grupo/melhores_terceiros. */
  porGrupo: number | null;
  automatic?: boolean;
  preserveSeed?: boolean;
  participantIds?: string[];
}

export interface FaseDoFluxo {
  id: string;
  nome: string;
  ordem: number;
  formato: string;
  /** Quantidade de grupos, usada para estimar rotas por grupo. */
  grupos?: number | null;
}

export interface ContextoResolucaoRotas {
  /** Cada grupo já ordenado do 1º ao último. */
  grupos?: string[][];
  semifinalLosers?: string[];
  roundWinners?: Record<number, string[]>;
  roundLosers?: Record<number, string[]>;
}

/** Resultado da aplicação das rotas sobre a classificação de uma fase. */
export interface DestinoResolvido {
  faseDestinoId: string | null;
  situacao: SituacaoRota;
  rotaId: string;
  rotaNome: string;
  /** Ids na ordem de entrada (vira a ordem de cabeça de chave do destino). */
  participantes: string[];
}

export interface ResolucaoRotas {
  destinos: DestinoResolvido[];
  /** Quem a classificação tinha mas nenhuma rota pegou. */
  semRota: string[];
}

export interface ProblemaValidacao {
  gravidade: "erro" | "alerta";
  mensagem: string;
  faseId?: string;
}
