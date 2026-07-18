export const AVATAR_BUCKET = "avatars";

/** Lado do quadrado gravado. Rosto em lista e no PDF não precisa de mais. */
export const AVATAR_SIZE = 256;

/** Teto do arquivo enviado. O envio normal (WebP 256px) fica perto de 10 KB. */
export const AVATAR_MAX_BYTES = 192 * 1024;

export const AVATAR_MIME_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number];

const EXTENSAO_POR_MIME: Record<AvatarMimeType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * ESPELHA O CHECK DO BANCO (0024_person_avatars.sql). Mudar aqui sem mudar lá
 * só faz o insert falhar com erro do Postgres.
 */
const CAMINHO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-z]{8,32}\.(webp|jpe?g|png)$/;

export function ehMimeDeAvatar(value: string): value is AvatarMimeType {
  return (AVATAR_MIME_TYPES as readonly string[]).includes(value);
}

export function ehCaminhoDeAvatar(value: unknown): value is string {
  return typeof value === "string" && CAMINHO.test(value);
}

/**
 * O caminho do arquivo dentro do bucket.
 *
 * O sufixo aleatório existe para a troca de foto gerar um caminho novo: o
 * navegador e a CDN do Supabase guardam a imagem em cache pela URL, e reusar o
 * mesmo nome faria o organizador trocar a foto e continuar vendo a antiga.
 */
export function caminhoDoAvatar(
  personId: string,
  mime: AvatarMimeType,
  sufixo: string
): string {
  if (!UUID.test(personId)) throw new Error("Identificador de jogador inválido.");
  if (!/^[0-9a-z]{8,32}$/.test(sufixo)) throw new Error("Sufixo de arquivo inválido.");
  return `${personId}/${sufixo}.${EXTENSAO_POR_MIME[mime]}`;
}

/**
 * A URL pública da foto, montada a partir do endereço do NOSSO Supabase.
 *
 * É de propósito que a origem venha daqui e não do banco. O PDF é montado no
 * servidor e o @react-pdf busca qualquer URL que receba; se o endereço viesse
 * da linha, quem escrevesse na tabela mandaria o servidor buscar o que
 * quisesse (SSRF). Vindo daqui, o destino é nosso por construção.
 *
 * Devolve `null` — em vez de uma URL torta — quando o caminho não tem o
 * formato esperado, para um valor estranho no banco virar "sem foto" e não uma
 * requisição para um lugar imprevisto.
 */
export function urlPublicaDoAvatar(
  caminho: string | null | undefined,
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL
): string | null {
  if (!ehCaminhoDeAvatar(caminho) || !supabaseUrl) return null;
  let origem: string;
  try {
    origem = new URL(supabaseUrl).origin;
  } catch {
    return null;
  }
  return `${origem}/storage/v1/object/public/${AVATAR_BUCKET}/${caminho}`;
}
