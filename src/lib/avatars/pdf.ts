import "server-only";

import sharp from "sharp";
import { AVATAR_MAX_BYTES, urlPublicaDoAvatar } from "./paths";

/** Nenhuma foto pode segurar o relatório: quem não responder, sai sem foto. */
const TEMPO_LIMITE_MS = 4000;

/** Teto de fotos baixadas por relatório, para um torneio grande não virar DoS. */
const MAX_FOTOS = 128;

/**
 * Baixa as fotos e devolve data URIs, prontas para o PDF.
 *
 * Existe porque o `@react-pdf` busca sozinho qualquer URL que receba em
 * `<Image src>`, do servidor — o próprio route.tsx do relatório já avisava que
 * passar endereço vindo do usuário ali seria um buraco de SSRF. Então quem
 * busca somos nós, e só de endereços que nós construímos: o banco guarda o
 * caminho dentro do bucket, e `urlPublicaDoAvatar` monta a URL a partir do
 * NEXT_PUBLIC_SUPABASE_URL. Um caminho estranho na linha vira `null` e some,
 * em vez de virar uma requisição para onde o atacante quiser.
 *
 * Falha de uma foto nunca derruba o relatório: o PDF sai com as iniciais.
 */
export async function baixarAvataresParaPdf(
  porJogador: { playerId: string; avatarPath: string | null }[]
): Promise<Record<string, string>> {
  const alvos = porJogador
    .map(({ playerId, avatarPath }) => ({ playerId, url: urlPublicaDoAvatar(avatarPath) }))
    .filter((alvo): alvo is { playerId: string; url: string } => alvo.url !== null)
    .slice(0, MAX_FOTOS);

  const baixadas = await Promise.all(
    alvos.map(async ({ playerId, url }) => {
      const dataUri = await baixarUma(url);
      return dataUri ? ([playerId, dataUri] as const) : null;
    })
  );

  return Object.fromEntries(baixadas.filter((item): item is readonly [string, string] => item !== null));
}

async function baixarUma(url: string): Promise<string | null> {
  try {
    const resposta = await fetch(url, {
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      // O bucket é público: mandar credencial aqui não ajudaria e vazaria chave.
      cache: "no-store",
      redirect: "error",
    });
    if (!resposta.ok) return null;

    const tipo = resposta.headers.get("content-type") ?? "";
    if (!/^image\/(webp|jpeg|png)$/.test(tipo)) return null;

    const bytes = new Uint8Array(await resposta.arrayBuffer());
    // O bucket já limita o tamanho, mas conferir aqui é barato e protege o
    // relatório de um arquivo trocado por fora.
    if (bytes.byteLength === 0 || bytes.byteLength > AVATAR_MAX_BYTES) return null;

    // O @react-pdf só embute JPEG e PNG — WebP ele ignora em silêncio, e a foto
    // é gravada em WebP. Então converte-se para JPEG aqui, sempre: além de
    // resolver o WebP, normaliza qualquer formato num só que o PDF entende.
    const jpeg = await sharp(Buffer.from(bytes))
      .resize(256, 256, { fit: "cover" })
      .jpeg({ quality: 82 })
      .toBuffer();

    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    // Rede fora, tempo esgotado, formato ilegível: o relatório sai sem a foto.
    return null;
  }
}
