import type { Rota } from "./types";

const DRAFT_PHASE_PREFIX = "fase-previa-";
const MAX_CREATION_ROUTES = 144;

export interface CreationRoutePayload {
  sourcePhaseIndex: number;
  destinationPhaseIndex: number | null;
  name: string;
  type: "faixa_de_posicoes" | "eliminacao";
  positionStart: number;
  positionEnd: number | null;
  situation: "classificacao_direta" | "classificado" | "repescagem" | "eliminado";
  priority: number;
  automatic: boolean;
  preserveSeed: boolean;
}

export type NormalizeCreationRoutesResult =
  | { ok: true; routes: CreationRoutePayload[] }
  | { ok: false; message: string };

export function draftPhaseId(index: number): string {
  return `${DRAFT_PHASE_PREFIX}${index + 1}`;
}

function draftPhaseIndex(id: string): number {
  const value = Number(id.slice(DRAFT_PHASE_PREFIX.length)) - 1;
  return id.startsWith(DRAFT_PHASE_PREFIX) && Number.isInteger(value) ? value : -1;
}

/** Rotas iniciais do assistente: classificados seguem e os demais são eliminados. */
export function defaultCreationRoutes(advanceCounts: number[]): Rota[] {
  return advanceCounts.slice(0, -1).flatMap((_, sourceIndex) => {
    const destinationIndex = sourceIndex + 1;
    const quantity = Math.min(512, Math.max(2, Math.trunc(advanceCounts[destinationIndex] || 4)));
    const sourceId = draftPhaseId(sourceIndex);
    const destinationId = draftPhaseId(destinationIndex);

    return [
      {
        id: `rota-previa-${sourceIndex + 1}-classificados`,
        faseOrigemId: sourceId,
        faseDestinoId: destinationId,
        nome: `1º ao ${quantity}º`,
        tipo: "faixa_de_posicoes",
        posicaoInicial: 1,
        posicaoFinal: quantity,
        situacao: "classificado",
        maximo: null,
        prioridade: 1,
        porGrupo: null,
        automatic: true,
        preserveSeed: true,
      },
      {
        id: `rota-previa-${sourceIndex + 1}-eliminados`,
        faseOrigemId: sourceId,
        faseDestinoId: null,
        nome: `${quantity + 1}º em diante`,
        tipo: "eliminacao",
        posicaoInicial: quantity + 1,
        posicaoFinal: null,
        situacao: "eliminado",
        maximo: null,
        prioridade: 2,
        porGrupo: null,
        automatic: true,
        preserveSeed: true,
      },
    ];
  });
}

export function routeToCreationPayload(route: Rota): CreationRoutePayload {
  const sourcePhaseIndex = draftPhaseIndex(route.faseOrigemId);
  const destinationPhaseIndex = route.faseDestinoId === null
    ? null
    : draftPhaseIndex(route.faseDestinoId);
  if (sourcePhaseIndex < 0 || (route.faseDestinoId !== null && destinationPhaseIndex! < 0)) {
    throw new Error(`A rota "${route.nome}" aponta para uma fase inválida.`);
  }

  return {
    sourcePhaseIndex,
    destinationPhaseIndex,
    name: route.nome,
    type: route.tipo === "eliminacao" ? "eliminacao" : "faixa_de_posicoes",
    positionStart: route.posicaoInicial ?? 1,
    positionEnd: route.posicaoFinal,
    situation: route.situacao === "repescagem"
      ? "repescagem"
      : route.situacao === "classificacao_direta"
        ? "classificacao_direta"
        : route.situacao === "eliminado"
          ? "eliminado"
          : "classificado",
    priority: route.prioridade,
    automatic: route.automatic !== false,
    preserveSeed: route.preserveSeed !== false,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Validação no limite da API antes de repassar o JSON para o Postgres. */
export function normalizeCreationRoutes(
  input: unknown,
  phaseCount: number
): NormalizeCreationRoutesResult {
  if (!Array.isArray(input) || input.length > MAX_CREATION_ROUTES) {
    return { ok: false, message: "As rotas entre as fases são inválidas." };
  }

  const routes: CreationRoutePayload[] = [];
  for (const item of input) {
    if (!isRecord(item)) return { ok: false, message: "Uma rota entre fases é inválida." };

    const sourcePhaseIndex = Number(item.sourcePhaseIndex);
    const destinationPhaseIndex = item.destinationPhaseIndex === null
      ? null
      : Number(item.destinationPhaseIndex);
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const type = item.type;
    const positionStart = Number(item.positionStart);
    const positionEnd = item.positionEnd === null ? null : Number(item.positionEnd);
    const situation = item.situation;
    const priority = Number(item.priority);

    if (!Number.isInteger(sourcePhaseIndex) || sourcePhaseIndex < 0 || sourcePhaseIndex >= phaseCount) {
      return { ok: false, message: "Uma rota possui fase de origem inválida." };
    }
    if (
      destinationPhaseIndex !== null &&
      (!Number.isInteger(destinationPhaseIndex) || destinationPhaseIndex < 0 ||
        destinationPhaseIndex >= phaseCount || destinationPhaseIndex === sourcePhaseIndex)
    ) {
      return { ok: false, message: "Uma rota possui fase de destino inválida." };
    }
    if (name.length < 1 || name.length > 60) {
      return { ok: false, message: "O nome de uma rota deve ter entre 1 e 60 caracteres." };
    }
    if (type !== "faixa_de_posicoes" && type !== "eliminacao") {
      return { ok: false, message: "A forma de seleção de uma rota é inválida." };
    }
    if (!Number.isInteger(positionStart) || positionStart < 1 || positionStart > 512) {
      return { ok: false, message: "Uma rota possui posição inicial inválida." };
    }
    if (positionEnd !== null && (!Number.isInteger(positionEnd) || positionEnd < positionStart || positionEnd > 512)) {
      return { ok: false, message: "Uma rota possui posição final inválida." };
    }
    if (!["classificacao_direta", "classificado", "repescagem", "eliminado"].includes(String(situation))) {
      return { ok: false, message: "Uma rota possui situação inválida." };
    }
    if ((situation === "eliminado") !== (destinationPhaseIndex === null)) {
      return { ok: false, message: "Eliminados não podem ser enviados para outra fase." };
    }
    if (!Number.isInteger(priority) || priority < 1 || priority > MAX_CREATION_ROUTES) {
      return { ok: false, message: "Uma rota possui prioridade inválida." };
    }

    routes.push({
      sourcePhaseIndex,
      destinationPhaseIndex,
      name,
      type,
      positionStart,
      positionEnd,
      situation: situation as CreationRoutePayload["situation"],
      priority,
      automatic: item.automatic !== false,
      preserveSeed: item.preserveSeed !== false,
    });
  }

  return { ok: true, routes };
}
