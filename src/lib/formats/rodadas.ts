import { compactEliminationRounds, knockoutRoundLabel } from "./eliminationPresentation";
import { isTiebreakMatch } from "./tiebreakMatches";
import type { FormatType, MatchRow } from "../supabase/types";

export interface BlocoDeRodada {
  chave: string;
  titulo: string;
  partidas: MatchRow[];
}

const SECAO_LABEL: Record<string, string> = {
  winners: "Chave dos vencedores",
  losers: "Chave da repescagem",
  grandFinal: "Grande final",
};

/**
 * Agrupa as partidas de uma fase em blocos de rodada, na ordem de disputa.
 *
 * Uma fase com muitos participantes vira uma lista de dezenas de partidas; o
 * organizador que só quer marcar o resultado da rodada atual tinha que rolar
 * por todas. Os blocos deixam cada rodada abrir e fechar sozinha.
 *
 * - Mata-mata usa os nomes de verdade ("Quartas de final", "Semifinais",
 *   "Final") e esconde folgas estruturais, como a chave já faz.
 * - Eliminação dupla separa por chave (vencedores → repescagem → grande
 *   final), porque as numerações de rodada das chaves não se comparam.
 * - A disputa de 3º lugar vem antes da final, que é a ordem em que se joga.
 * - Partidas de desempate de classificação ficam num bloco próprio no fim:
 *   não pertencem a rodada nenhuma.
 */
export function agruparPartidasPorRodada(
  formatType: FormatType,
  matches: MatchRow[]
): BlocoDeRodada[] {
  const desempates = matches.filter(isTiebreakMatch);
  const comuns = matches.filter((match) => !isTiebreakMatch(match));

  const blocos = formatType === "single_elimination"
    ? blocosDeEliminacaoSimples(comuns)
    : formatType === "double_elimination"
      ? blocosDeEliminacaoDupla(comuns)
      : blocosPorNumeroDeRodada(comuns);

  if (desempates.length > 0) {
    blocos.push({
      chave: "desempates",
      titulo: "Partidas de desempate",
      partidas: ordenar(desempates),
    });
  }
  return blocos;
}

function blocosPorNumeroDeRodada(matches: MatchRow[]): BlocoDeRodada[] {
  const rodadas = [...new Set(matches.map((match) => match.round))].sort((a, b) => a - b);
  return rodadas.map((rodada) => ({
    chave: `rodada-${rodada}`,
    titulo: `Rodada ${rodada}`,
    partidas: ordenar(matches.filter((match) => match.round === rodada)),
  }));
}

function blocosDeEliminacaoSimples(matches: MatchRow[]): BlocoDeRodada[] {
  const terceiroLugar = matches.filter((match) => match.external_id === "TERCEIRO-LUGAR");
  const principais = matches.filter((match) => match.external_id !== "TERCEIRO-LUGAR");

  const rodadas = compactEliminationRounds(principais, ehFolgaEstrutural);
  const blocos: BlocoDeRodada[] = rodadas.map((rodada, i) => ({
    chave: `rodada-${rodada.round}`,
    titulo: knockoutRoundLabel(i, rodadas.length, rodada.isPreliminary),
    partidas: rodada.matches,
  }));

  if (terceiroLugar.length > 0) {
    // Joga-se antes da final; entra na lista nessa posição.
    blocos.splice(Math.max(0, blocos.length - 1), 0, {
      chave: "terceiro-lugar",
      titulo: "Disputa de 3º lugar",
      partidas: terceiroLugar,
    });
  }
  return blocos;
}

function blocosDeEliminacaoDupla(matches: MatchRow[]): BlocoDeRodada[] {
  const secoes: Array<"winners" | "losers" | "grandFinal"> = ["winners", "losers", "grandFinal"];

  return secoes.flatMap((secao) => {
    const daSecao = matches.filter(
      (match) => (match.format_data as { bracketSection?: string }).bracketSection === secao
    );
    if (daSecao.length === 0) return [];

    if (secao === "grandFinal") {
      return [{
        chave: "grande-final",
        titulo: SECAO_LABEL.grandFinal,
        partidas: ordenar(daSecao),
      }];
    }

    const rodadas = compactEliminationRounds(daSecao, ehFolgaEstrutural);
    return rodadas.map((rodada) => ({
      chave: `${secao}-rodada-${rodada.round}`,
      titulo: rodadas.length === 1
        ? SECAO_LABEL[secao]
        : `${SECAO_LABEL[secao]} — Rodada ${rodada.round}`,
      partidas: rodada.matches,
    }));
  });
}

function ehFolgaEstrutural(match: MatchRow): boolean {
  return Boolean((match.format_data as { isBye?: boolean } | null)?.isBye);
}

function ordenar(matches: MatchRow[]): MatchRow[] {
  return [...matches].sort((a, b) => a.round - b.round || a.position - b.position);
}

/** O resumo que o bloco fechado mostra: dá para saber o estado sem abrir. */
export function resumoDoBloco(partidas: MatchRow[]): string {
  const total = partidas.length;
  const encerradas = partidas.filter((match) => match.state === "done").length;
  if (encerradas === total) return total === 1 ? "Encerrada" : `${total} partidas · todas encerradas`;
  if (encerradas === 0) return total === 1 ? "1 partida" : `${total} partidas`;
  return `${total} partidas · ${encerradas} encerrada${encerradas === 1 ? "" : "s"}`;
}

/** Quem descansa na rodada, para duplas rotativas — vale um lugar no título. */
export function folgaDaRodada(
  partidas: MatchRow[],
  nameById: Record<string, string>
): string | null {
  const descansando = (partidas[0]?.format_data as { restingPlayers?: string[] } | null)
    ?.restingPlayers ?? [];
  if (descansando.length === 0) return null;
  return descansando.map((id) => nameById[id] ?? "?").join(", ");
}
