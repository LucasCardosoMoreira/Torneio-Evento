import type { Rota } from "./types";

/**
 * A ordem em que as rotas de uma fase devem ser aplicadas, deduzida do que
 * cada uma seleciona — o organizador não numera mais nada.
 *
 * A prioridade existe porque um participante só pode entrar numa rota: a
 * primeira que o pega o reserva. Mas a ordem certa é quase sempre óbvia a
 * partir da própria rota, e pedir o número deixava responder errado:
 *
 * 1. Seleção manual primeiro — nomeia pessoas específicas (vaga direta), e
 *    elas precisam ser reservadas antes de qualquer faixa engoli-las.
 * 2. Posições, da mais alta para a mais baixa — campeão, vice, "1º ao 4º",
 *    "5º ao 8º"… Faixa fechada vem antes de faixa aberta que começa no mesmo
 *    lugar, porque a aberta é "o resto a partir daqui".
 * 3. Seleções coletivas (melhores gerais, melhores por grupo, perdedores das
 *    semifinais…) depois das posicionais: elas disputam quem sobrou.
 * 4. Eliminação por último — fica com quem nenhuma rota levou.
 *
 * Empates preservam a ordem que o organizador cadastrou (prioridade antiga e,
 * por fim, posição na lista), então quem já tinha um arranjo não o perde.
 */
export function ordemNaturalDasRotas(rotas: Rota[]): Rota[] {
  const indice = new Map(rotas.map((rota, i) => [rota.id, i]));
  return [...rotas].sort((a, b) =>
    grupoDaRota(a) - grupoDaRota(b) ||
    posicaoDaRota(a) - posicaoDaRota(b) ||
    a.prioridade - b.prioridade ||
    (indice.get(a.id) ?? 0) - (indice.get(b.id) ?? 0)
  );
}

/** Prioridades 1..n na ordem natural, por id de rota. */
export function derivarPrioridades(rotas: Rota[]): Map<string, number> {
  return new Map(ordemNaturalDasRotas(rotas).map((rota, i) => [rota.id, i + 1]));
}

function grupoDaRota(rota: Rota): number {
  if (rota.tipo === "selecao_manual") return 0;
  if (rota.tipo === "eliminacao") return 4;
  if (
    rota.tipo === "campeao_da_fase" ||
    rota.tipo === "vice_da_fase" ||
    rota.tipo === "posicao_exata" ||
    (rota.tipo === "faixa_de_posicoes" && rota.posicaoFinal !== null)
  ) {
    return 1;
  }
  if (rota.tipo === "faixa_de_posicoes") return 2; // aberta: "Nº em diante"
  return 3; // coletivas: melhores_*, perdedores_semifinais, rodadas, todos_os_ativos
}

function posicaoDaRota(rota: Rota): number {
  if (rota.tipo === "campeao_da_fase") return 1;
  if (rota.tipo === "vice_da_fase") return 2;
  return rota.posicaoInicial ?? Number.POSITIVE_INFINITY;
}
