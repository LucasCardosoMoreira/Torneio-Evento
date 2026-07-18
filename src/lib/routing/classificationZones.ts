import type { Situation } from "../../components/tournament/classification-table";
import { routeRowToRota, type RouteRow } from "./db";
import { resolverRotas } from "./resolve";
import { SITUACAO_LABEL, type ContextoResolucaoRotas } from "./types";

export interface DestinationZone {
  situation: Situation;
  destination: string;
  zoneLabel: string;
}

export function resolveClassificationZones(
  sourceStageId: string,
  ranking: string[],
  routes: RouteRow[],
  stages: { id: string; name: string }[],
  context: ContextoResolucaoRotas = {}
): Map<string, DestinationZone> {
  const sourceRoutes = routes
    .filter((route) => route.source_phase_id === sourceStageId)
    .map(routeRowToRota);
  const zones = new Map<string, DestinationZone>();
  if (sourceRoutes.length === 0) return zones;

  const resolution = resolverRotas(ranking, sourceRoutes, context);
  for (const resolved of resolution.destinos) {
    const destinationName = resolved.faseDestinoId
      ? stages.find((stage) => stage.id === resolved.faseDestinoId)?.name ?? "Fase de destino"
      : null;
    const situation: Situation = resolved.situacao === "repescagem"
      ? "repescagem"
      : resolved.situacao === "eliminado" || !resolved.faseDestinoId
        ? "eliminado"
        : "classificado";
    const destination = destinationName ?? (situation === "eliminado" ? "Encerrado" : SITUACAO_LABEL[resolved.situacao]);
    /*
     * A faixa precisa nomear o destino, não só a situação: ela é a única
     * coisa que a tabela mostra sobre para onde a pessoa vai, e duas rotas de
     * repescagem para fases diferentes não podem cair na mesma faixa — se
     * caíssem, virariam um bloco só e o organizador não veria a diferença.
     *
     * Quando o nome da fase já diz "repescagem", ele é usado sozinho: prefixar
     * daria "Repescagem · Mata-mata Repescagem".
     */
    const zoneLabel = situation === "repescagem"
      ? destinationName
        ? destinationName.toLocaleLowerCase("pt-BR").includes("repescagem")
          ? destinationName
          : `Repescagem · ${destinationName}`
        : "Repescagem"
      : situation === "eliminado"
        ? "Eliminados"
        : destinationName
          ? `Classificados para ${destinationName}`
          : SITUACAO_LABEL[resolved.situacao];

    for (const participantId of resolved.participantes) {
      zones.set(participantId, { situation, destination, zoneLabel });
    }
  }
  return zones;
}
