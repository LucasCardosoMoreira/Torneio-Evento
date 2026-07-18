import { AVATAR_MAX_BYTES, AVATAR_SIZE } from "./paths";

export interface RecorteQuadrado {
  sx: number;
  sy: number;
  lado: number;
}

/**
 * O recorte quadrado centrado de uma imagem de qualquer proporção.
 *
 * Foto de celular vem em retrato (3:4) ou paisagem; a lista e o PDF mostram um
 * círculo. Cortar pelo centro é o que aproxima o rosto na maioria das fotos —
 * e cortar aqui, antes de enviar, é o que faz o arquivo sair em ~10 KB em vez
 * de vários megabytes.
 */
export function recorteQuadrado(largura: number, altura: number): RecorteQuadrado {
  const lado = Math.min(largura, altura);
  return {
    sx: Math.max(0, Math.round((largura - lado) / 2)),
    sy: Math.max(0, Math.round((altura - lado) / 2)),
    lado,
  };
}

/**
 * O lado final: nunca aumenta uma foto pequena.
 *
 * Esticar 80px para 256px não cria detalhe nenhum — só gera um arquivo maior e
 * borrado. Melhor gravar os 80px que existem.
 */
export function ladoFinal(ladoOriginal: number, maximo: number = AVATAR_SIZE): number {
  return Math.max(1, Math.min(maximo, Math.round(ladoOriginal)));
}

export interface ProblemaNoArquivo {
  mensagem: string;
}

/**
 * O que o organizador escolheu serve? Roda antes de qualquer processamento,
 * para o erro chegar em português e na hora, em vez de o envio falhar depois.
 */
export function conferirArquivo(file: { type: string; size: number }): ProblemaNoArquivo | null {
  if (!file.type.startsWith("image/")) {
    return { mensagem: "Escolha um arquivo de imagem." };
  }
  // SVG é XML e pode carregar script: fica de fora mesmo sendo "imagem".
  if (file.type === "image/svg+xml") {
    return { mensagem: "Esse formato não é aceito. Use JPG, PNG ou WebP." };
  }
  // Teto generoso do arquivo ORIGINAL: a foto é reduzida antes de subir, então
  // isto só barra o caso absurdo (um RAW de 80 MB travando o navegador).
  if (file.size > 25 * 1024 * 1024) {
    return { mensagem: "Essa imagem é grande demais. Use uma foto de até 25 MB." };
  }
  return null;
}

/**
 * Reduz a foto a um quadrado de no máximo 256px e devolve o WebP pronto.
 *
 * Precisa do navegador (canvas), então não tem teste de unidade: o que dá para
 * testar — o recorte e o lado final — está nas funções puras acima.
 *
 * O WebP cai para ~10 KB. Se o navegador não souber gerar WebP, `toBlob`
 * devolve PNG e o bucket também aceita.
 */
export async function prepararFoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const { sx, sy, lado } = recorteQuadrado(bitmap.width, bitmap.height);
    const destino = ladoFinal(lado);

    const canvas = document.createElement("canvas");
    canvas.width = destino;
    canvas.height = destino;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível processar a imagem neste navegador.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, sx, sy, lado, lado, 0, 0, destino, destino);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82)
    );
    if (!blob) throw new Error("Não foi possível processar a imagem neste navegador.");
    if (blob.size > AVATAR_MAX_BYTES) {
      throw new Error("Não foi possível reduzir a imagem o suficiente. Tente outra foto.");
    }
    return blob;
  } finally {
    bitmap.close();
  }
}
