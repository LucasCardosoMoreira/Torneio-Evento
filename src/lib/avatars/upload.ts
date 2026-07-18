import { prepararFoto } from "./imagem";

export interface ResultadoDeFoto {
  avatarPath: string | null;
  erro?: string;
}

/**
 * Reduz a foto no navegador e envia para a rota do organizador.
 *
 * O recorte e a compressão acontecem AQUI, antes de subir: o arquivo sai em
 * ~10 KB em vez dos vários MB da foto original. A rota ainda confere tudo de
 * novo — nunca confiando no cliente — mas isto poupa banda e faz o envio ser
 * quase instantâneo.
 */
export async function enviarFoto(personId: string, file: File): Promise<ResultadoDeFoto> {
  let blob: Blob;
  try {
    blob = await prepararFoto(file);
  } catch (erro) {
    return { avatarPath: null, erro: erro instanceof Error ? erro.message : "Não foi possível preparar a imagem." };
  }

  const form = new FormData();
  form.append("personId", personId);
  form.append("file", blob, "foto.webp");

  try {
    const resposta = await fetch("/api/organizador/pessoas/foto", {
      method: "POST",
      credentials: "same-origin",
      body: form,
    });
    const payload = (await resposta.json()) as { data?: { avatarPath?: string }; error?: string };
    if (!resposta.ok) {
      return { avatarPath: null, erro: payload.error ?? "Não foi possível enviar a foto." };
    }
    return { avatarPath: payload.data?.avatarPath ?? null };
  } catch {
    return { avatarPath: null, erro: "Não foi possível enviar a foto. Verifique a conexão." };
  }
}

export async function removerFoto(personId: string): Promise<ResultadoDeFoto> {
  try {
    const resposta = await fetch("/api/organizador/pessoas/foto", {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ personId }),
    });
    const payload = (await resposta.json()) as { error?: string };
    if (!resposta.ok) {
      return { avatarPath: null, erro: payload.error ?? "Não foi possível remover a foto." };
    }
    return { avatarPath: null };
  } catch {
    return { avatarPath: null, erro: "Não foi possível remover a foto. Verifique a conexão." };
  }
}
