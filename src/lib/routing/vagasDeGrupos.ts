import type { Rota } from "./types";

export interface DistribuicaoDeVagas {
  /** Quantos de cada grupo passam direto. */
  qualifyPerGroup: number;
  /** Vagas restantes, preenchidas pelos melhores que ficaram de fora. */
  bestRemaining: number;
}

/**
 * Quantas vagas as rotas de uma fase entregam para as fases seguintes.
 *
 * Só conta rota que leva a algum lugar: eliminação não ocupa vaga. Faixa
 * aberta ("9º em diante") também não entra — ela não tem tamanho conhecido
 * antes de existir a classificação, e ninguém monta chave com um número de
 * vagas que só se descobre no fim.
 */
export function vagasQueAvancam(rotas: Rota[]): number {
  return rotas
    .filter((rota) => rota.faseDestinoId !== null && rota.posicaoFinal !== null)
    .reduce((total, rota) => {
      const inicio = rota.posicaoInicial ?? 1;
      const fim = rota.posicaoFinal as number;
      return total + Math.max(0, fim - inicio + 1);
    }, 0);
}

/**
 * Traduz "quantos passam" para a mecânica da fase de grupos.
 *
 * O organizador declara a intenção uma vez ("1º ao 8º vão para o mata-mata") e
 * isto deduz o resto, em vez de pedir a mesma informação de novo em dois
 * campos que podiam se contradizer: 8 vagas em 4 grupos são 2 de cada grupo;
 * 16 vagas em 6 grupos são 2 de cada grupo mais os 4 melhores terceiros.
 *
 * Quando há menos vagas do que grupos (2 vagas em 4 grupos), ninguém passa
 * direto: as vagas vão todas para os melhores colocados no geral — que é o que
 * `qualifyPerGroup: 0` significa para o motor da fase de grupos.
 */
export function distribuicaoDeVagas(vagas: number, grupos: number): DistribuicaoDeVagas {
  if (grupos < 1 || vagas < 1) return { qualifyPerGroup: 0, bestRemaining: Math.max(0, vagas) };
  const qualifyPerGroup = Math.floor(vagas / grupos);
  return { qualifyPerGroup, bestRemaining: vagas - qualifyPerGroup * grupos };
}

/** A frase que a tela mostra no lugar dos dois campos que sumiram. */
export function descreverVagasDeGrupos(vagas: number, grupos: number): string {
  const { qualifyPerGroup, bestRemaining } = distribuicaoDeVagas(vagas, grupos);
  if (vagas < 1) return "Nenhuma rota manda gente para a frente ainda.";

  const partes: string[] = [];
  if (qualifyPerGroup > 0) {
    partes.push(
      `${qualifyPerGroup === 1 ? "o 1º" : `os ${qualifyPerGroup} primeiros`} de cada grupo`
    );
  }
  if (bestRemaining > 0) {
    partes.push(
      qualifyPerGroup > 0
        ? `${bestRemaining === 1 ? "o melhor" : `os ${bestRemaining} melhores`} entre os ${ordinal(qualifyPerGroup + 1)} colocados`
        : `${bestRemaining === 1 ? "o melhor" : `os ${bestRemaining} melhores`} no geral`
    );
  }
  return `Passam ${partes.join(" e ")} — ${vagas} ${vagas === 1 ? "vaga" : "vagas"} em ${grupos} ${grupos === 1 ? "grupo" : "grupos"}.`;
}

function ordinal(n: number): string {
  return `${n}º`;
}
