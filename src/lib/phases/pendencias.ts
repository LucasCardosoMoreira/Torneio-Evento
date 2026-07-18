export interface RascunhoDeTorneio {
  nome: string;
  pin: string;
  confirmacaoDoPin: string;
  nomesDasFases: string[];
}

/**
 * O que ainda falta para o torneio poder ser criado, em português e apontando
 * o campo.
 *
 * Existe porque um botão desabilitado não explica nada: ele apaga e o
 * organizador fica adivinhando qual dos campos o está travando — ainda mais
 * quando o culpado (o PIN) está lá no topo, fora da tela, e ele está olhando
 * para a fase que acabou de configurar.
 *
 * Devolve lista vazia quando está tudo certo.
 */
export function pendenciasDoRascunho(rascunho: RascunhoDeTorneio): string[] {
  const pendencias: string[] = [];

  if (!rascunho.nome.trim()) {
    pendencias.push("Dê um nome ao torneio.");
  }

  if (!/^\d{4,12}$/.test(rascunho.pin)) {
    pendencias.push("Defina o PIN do organizador (de 4 a 12 números).");
  } else if (rascunho.pin !== rascunho.confirmacaoDoPin) {
    pendencias.push("A confirmação do PIN está diferente do PIN.");
  }

  const semNome = rascunho.nomesDasFases
    .map((nome, indice) => ({ nome: nome.trim(), numero: indice + 1 }))
    .filter((fase) => !fase.nome);

  if (semNome.length === 1) {
    pendencias.push(`Dê um nome à fase ${semNome[0].numero}.`);
  } else if (semNome.length > 1) {
    pendencias.push(
      `Dê um nome às fases ${semNome.map((fase) => fase.numero).join(", ")}.`
    );
  }

  return pendencias;
}
