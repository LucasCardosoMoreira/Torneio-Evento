import type { RouteRow } from "./db";
import type { SituacaoRota, TipoRota } from "./types";

export interface RouteFormValues {
  nome: string;
  tipo: TipoRota;
  inicio: number;
  fim: number | "";
  porGrupo: number | "";
  maximo: number | "";
  destino: string;
  situacao: SituacaoRota;
  prioridade: number;
  automatico: boolean;
  preservarCabeca: boolean;
  participantIds: string[];
}

export interface RouteWriteFields {
  destination_phase_id: string | null;
  route_name: string;
  selection_type: TipoRota;
  position_start: number | null;
  position_end: number | null;
  per_group: number | null;
  status_result: SituacaoRota;
  max_participants: number | null;
  priority: number;
  automatic: boolean;
  preserve_seed: boolean;
  config: { participantIds: string[] };
}

export type RouteFormResult =
  | { ok: true; fields: RouteWriteFields }
  | { ok: false; message: string };

export function routeRowToFormValues(row: RouteRow): RouteFormValues {
  return {
    nome: row.route_name,
    tipo: row.selection_type,
    inicio: row.position_start ?? 1,
    fim: row.position_end ?? "",
    porGrupo: row.per_group ?? "",
    maximo: row.max_participants ?? "",
    destino: row.destination_phase_id ?? "",
    situacao: row.status_result,
    prioridade: row.priority,
    automatico: row.automatic,
    preservarCabeca: row.preserve_seed,
    participantIds: Array.isArray(row.config?.participantIds)
      ? row.config.participantIds.filter((item): item is string => typeof item === "string")
      : [],
  };
}

export function emptyRouteFormValues(destinationId: string, priority: number): RouteFormValues {
  return {
    nome: "",
    tipo: "faixa_de_posicoes",
    inicio: 1,
    fim: 4,
    porGrupo: "",
    maximo: "",
    destino: destinationId,
    situacao: destinationId ? "classificado" : "eliminado",
    prioridade: priority,
    automatico: true,
    preservarCabeca: true,
    participantIds: [],
  };
}

function nomeAutomatico(values: RouteFormValues): string {
  const fim = values.fim === "" ? null : Number(values.fim);
  const maximo = values.maximo === "" ? null : Number(values.maximo);
  const porGrupo = values.porGrupo === "" ? null : Number(values.porGrupo);

  switch (values.tipo) {
    case "posicao_exata":
      return `${values.inicio}º colocado`;
    case "melhores_gerais":
      return `${maximo ?? 1} melhores da classificação`;
    case "melhores_por_grupo":
      return `${porGrupo ?? 1} melhores de cada grupo`;
    case "melhores_terceiros":
      return `${maximo ?? 1} melhores terceiros`;
    case "melhores_quartos":
      return `${maximo ?? 1} melhores quartos`;
    case "melhores_nao_classificados":
      return `${maximo ?? 1} melhores ainda não classificados`;
    case "campeao_da_fase":
      return "Campeão da fase";
    case "vice_da_fase":
      return "Vice-campeão da fase";
    case "perdedores_semifinais":
      return "Perdedores das semifinais";
    case "vencedores_da_rodada":
      return `Vencedores da rodada ${values.inicio}`;
    case "perdedores_da_rodada":
      return `Perdedores da rodada ${values.inicio}`;
    case "selecao_manual":
      return "Seleção manual";
    case "todos_os_ativos":
      return "Todos os participantes ativos";
    case "faixa_de_posicoes":
    case "eliminacao":
      return fim === null
        ? `${values.inicio}º em diante`
        : values.inicio === fim
          ? `${values.inicio}º colocado`
          : `${values.inicio}º ao ${fim}º`;
  }
}

/**
 * Valida e normaliza o conteúdo usado tanto no cadastro quanto na edição.
 * Manter esta regra fora do componente evita que inclusão e atualização
 * persistam interpretações diferentes para a mesma rota.
 */
export function buildRouteWriteFields(values: RouteFormValues): RouteFormResult {
  const inicio = Math.trunc(Number(values.inicio));
  const fim = values.fim === "" ? null : Math.trunc(Number(values.fim));
  const porGrupo = values.porGrupo === "" ? null : Math.trunc(Number(values.porGrupo));
  const maximo = values.maximo === "" ? null : Math.trunc(Number(values.maximo));
  const prioridade = Math.trunc(Number(values.prioridade));

  const usaFaixa = values.tipo === "faixa_de_posicoes" || values.tipo === "eliminacao";
  const usaPosicao = usaFaixa || values.tipo === "posicao_exata" || values.tipo === "vencedores_da_rodada" || values.tipo === "perdedores_da_rodada";

  if (usaPosicao && (!Number.isFinite(inicio) || inicio < 1)) {
    return { ok: false, message: "Informe uma posição inicial válida." };
  }
  if (usaFaixa && fim !== null && (!Number.isFinite(fim) || fim < inicio)) {
    return { ok: false, message: "A posição final deve ser igual ou maior que a inicial." };
  }
  if (values.tipo === "melhores_por_grupo" && (porGrupo === null || porGrupo < 1)) {
    return { ok: false, message: "Informe quantos participantes avançam por grupo." };
  }
  if (
    (["melhores_gerais", "melhores_terceiros", "melhores_quartos", "melhores_nao_classificados"].includes(values.tipo)) &&
    (maximo === null || maximo < 1 || maximo > 512)
  ) {
    return { ok: false, message: "Informe um limite de participantes entre 1 e 512." };
  }
  if (!Number.isFinite(prioridade) || prioridade < 1) {
    return { ok: false, message: "A prioridade deve ser maior ou igual a 1." };
  }
  if (values.tipo === "selecao_manual" && values.participantIds.length === 0) {
    return { ok: false, message: "Escolha ao menos um participante para a rota manual." };
  }
  if (new Set(values.participantIds).size !== values.participantIds.length) {
    return { ok: false, message: "A seleção manual possui participantes repetidos." };
  }

  const situacaoTerminal = ["eliminado", "campeao", "vice_campeao", "terceiro_lugar"].includes(
    values.situacao
  );
  const semDestino = !values.destino || situacaoTerminal;
  const situacao: SituacaoRota = semDestino
    ? situacaoTerminal
      ? values.situacao
      : "eliminado"
    : values.situacao;
  let tipo = values.tipo;
  if (tipo === "eliminacao" && situacao !== "eliminado") tipo = "faixa_de_posicoes";
  if (tipo === "faixa_de_posicoes" && situacao === "eliminado") tipo = "eliminacao";

  const nome = values.nome.trim() || nomeAutomatico({ ...values, tipo });
  if (nome.length < 1 || nome.length > 60) {
    return { ok: false, message: "O nome da rota deve ter entre 1 e 60 caracteres." };
  }

  return {
    ok: true,
    fields: {
      destination_phase_id: semDestino ? null : values.destino,
      route_name: nome,
      selection_type: tipo,
      position_start: usaPosicao ? inicio : null,
      position_end: usaFaixa ? fim : null,
      per_group: tipo === "melhores_por_grupo" ? porGrupo : null,
      status_result: situacao,
      max_participants:
        ["melhores_gerais", "melhores_terceiros", "melhores_quartos", "melhores_nao_classificados"].includes(tipo) ? maximo : null,
      priority: prioridade,
      automatic: values.automatico,
      preserve_seed: values.preservarCabeca,
      config: { participantIds: tipo === "selecao_manual" ? values.participantIds : [] },
    },
  };
}
