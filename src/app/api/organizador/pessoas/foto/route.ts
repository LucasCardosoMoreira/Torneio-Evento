import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import {
  AVATAR_BUCKET,
  AVATAR_MAX_BYTES,
  caminhoDoAvatar,
  ehCaminhoDeAvatar,
  ehMimeDeAvatar,
} from "@/lib/avatars/paths";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Foto do jogador: envio e remoção.
 *
 * NÃO exige sessão de organizador, de propósito: o cadastro global de jogadores
 * (/jogadores) é um "editor público" — qualquer visitante já edita nome e
 * apelido por ali (PUBLIC_EDIT_TABLES em /api/organizador/dados), sem login. A
 * foto segue o mesmo nível de confiança; exigir mais do que a tabela só faria a
 * foto falhar com 401 numa tela que nunca cria essa sessão.
 *
 * A proteção real é o resto: só aceita foto de um jogador que existe, limita
 * formato e tamanho, e grava em caminho preso ao id da pessoa.
 */
export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
  }

  const personId = String(form.get("personId") ?? "").toLowerCase();
  const file = form.get("file");

  if (!UUID.test(personId)) {
    return NextResponse.json({ error: "Jogador inválido." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Escolha um arquivo de imagem." }, { status: 400 });
  }
  if (!ehMimeDeAvatar(file.type)) {
    return NextResponse.json(
      { error: "Formato não aceito. Use JPG, PNG ou WebP." },
      { status: 415 }
    );
  }
  // A tela já reduz a foto antes de enviar; isto barra quem chama a rota na mão.
  if (file.size === 0 || file.size > AVATAR_MAX_BYTES) {
    return NextResponse.json({ error: "A imagem enviada é grande demais." }, { status: 413 });
  }

  const admin = getSupabaseAdmin();

  const { data: pessoa, error: erroPessoa } = await admin
    .from("people")
    .select("id, avatar_path")
    .eq("id", personId)
    .maybeSingle();
  if (erroPessoa) {
    return NextResponse.json({ error: "Não foi possível salvar a foto." }, { status: 500 });
  }
  if (!pessoa) {
    return NextResponse.json({ error: "Jogador não encontrado." }, { status: 404 });
  }

  // Caminho novo a cada troca: a CDN e o navegador guardam a imagem em cache
  // pela URL, então reusar o nome faria a foto antiga continuar aparecendo.
  const caminho = caminhoDoAvatar(personId, file.type, randomBytes(8).toString("hex"));

  const { error: erroUpload } = await admin.storage
    .from(AVATAR_BUCKET)
    .upload(caminho, await file.arrayBuffer(), {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });
  if (erroUpload) {
    return NextResponse.json(
      { error: "Não foi possível enviar a foto. Tente novamente." },
      { status: 502 }
    );
  }

  const { error: erroBanco } = await admin
    .from("people")
    .update({ avatar_path: caminho, updated_at: new Date().toISOString() })
    .eq("id", personId);
  if (erroBanco) {
    // O arquivo subiu mas a linha não aponta para ele: sem isto, cada tentativa
    // frustrada deixaria lixo pago no bucket para sempre.
    await admin.storage.from(AVATAR_BUCKET).remove([caminho]);
    return NextResponse.json({ error: "Não foi possível salvar a foto." }, { status: 500 });
  }

  // A foto anterior só sai depois de a nova estar gravada e apontada.
  if (ehCaminhoDeAvatar(pessoa.avatar_path) && pessoa.avatar_path !== caminho) {
    await admin.storage.from(AVATAR_BUCKET).remove([pessoa.avatar_path]);
  }

  await registrarAuditoria(admin, personId, "foto_enviada", caminho);
  return NextResponse.json({ data: { avatarPath: caminho } });
}

export async function DELETE(request: Request) {
  let body: { personId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Envio inválido." }, { status: 400 });
  }

  const personId = String(body.personId ?? "").toLowerCase();
  if (!UUID.test(personId)) {
    return NextResponse.json({ error: "Jogador inválido." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: pessoa } = await admin
    .from("people")
    .select("id, avatar_path")
    .eq("id", personId)
    .maybeSingle();
  if (!pessoa) {
    return NextResponse.json({ error: "Jogador não encontrado." }, { status: 404 });
  }

  const { error } = await admin
    .from("people")
    .update({ avatar_path: null, updated_at: new Date().toISOString() })
    .eq("id", personId);
  if (error) {
    return NextResponse.json({ error: "Não foi possível remover a foto." }, { status: 500 });
  }

  if (ehCaminhoDeAvatar(pessoa.avatar_path)) {
    await admin.storage.from(AVATAR_BUCKET).remove([pessoa.avatar_path]);
  }

  await registrarAuditoria(admin, personId, "foto_removida", null);
  return NextResponse.json({ data: { avatarPath: null } });
}

async function registrarAuditoria(
  admin: ReturnType<typeof getSupabaseAdmin>,
  personId: string,
  action: string,
  caminho: string | null
) {
  const { error } = await admin.from("audit_events").insert({
    tournament_id: null,
    entity_type: "people",
    entity_id: personId,
    action,
    after_data: [{ id: personId, avatar_path: caminho }],
    actor: "acesso público",
  });
  if (error) console.error("Falha ao registrar auditoria da foto", error.message);
}
