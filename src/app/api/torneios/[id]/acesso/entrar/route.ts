import { NextResponse } from "next/server";
import {
  ORGANIZER_ATTEMPT_WINDOW_MINUTES,
  ORGANIZER_BLOCK_MINUTES,
  ORGANIZER_MAX_ATTEMPTS,
} from "@/lib/auth/constants";
import { hashOrganizerPin, organizerFingerprint, verifyOrganizerPin } from "@/lib/auth/crypto";
import { createTournamentOrganizerSession, organizerAuthConfigured } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

function requestAddress(request: Request): string {
  return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "desconhecido";
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!organizerAuthConfigured()) {
    return NextResponse.json({ error: "O acesso de organizador não está configurado na Vercel." }, { status: 503 });
  }

  let pin = "";
  try {
    const body = await request.json() as { pin?: unknown };
    pin = typeof body.pin === "string" ? body.pin.trim() : "";
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  if (!/^\d{4,12}$/.test(pin)) {
    return NextResponse.json({ error: "Use um PIN numérico de 4 a 12 dígitos." }, { status: 400 });
  }

  const secret = process.env.ORGANIZER_SESSION_SECRET!;
  const fingerprint = organizerFingerprint(`${id}:${requestAddress(request)}`, secret);
  const admin = getSupabaseAdmin();
  const [{ data: tournament }, { data: attempt }, { data: access }] = await Promise.all([
    admin.from("tournaments").select("id").eq("id", id).maybeSingle(),
    admin.from("organizer_login_attempts").select("*").eq("fingerprint", fingerprint).maybeSingle(),
    admin.from("tournament_organizer_pins").select("pin_hash").eq("tournament_id", id).maybeSingle(),
  ]);
  if (!tournament) return NextResponse.json({ error: "Torneio não encontrado." }, { status: 404 });

  const now = Date.now();
  if (attempt?.blocked_until && new Date(attempt.blocked_until).getTime() > now) {
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente." },
      { status: 429, headers: { "Retry-After": String(ORGANIZER_BLOCK_MINUTES * 60) } }
    );
  }

  // Compatibilidade: torneios criados antes desta mudança aceitam o antigo PIN
  // global uma vez. No primeiro acesso, ganham seu próprio hash individual.
  const encoded = typeof access?.pin_hash === "string" ? access.pin_hash : process.env.ORGANIZER_PIN_HASH;
  const valid = encoded ? await verifyOrganizerPin(pin, encoded) : false;
  if (!valid) {
    const windowMs = ORGANIZER_ATTEMPT_WINDOW_MINUTES * 60_000;
    const insideWindow = attempt && now - new Date(attempt.first_failed_at).getTime() < windowMs;
    const failedCount = insideWindow ? Number(attempt.failed_count) + 1 : 1;
    const blockedUntil = failedCount >= ORGANIZER_MAX_ATTEMPTS
      ? new Date(now + ORGANIZER_BLOCK_MINUTES * 60_000).toISOString()
      : null;
    await admin.from("organizer_login_attempts").upsert({
      fingerprint,
      failed_count: failedCount,
      first_failed_at: insideWindow ? attempt.first_failed_at : new Date(now).toISOString(),
      blocked_until: blockedUntil,
      updated_at: new Date(now).toISOString(),
    });
    return NextResponse.json(
      { error: blockedUntil ? "Limite de tentativas atingido. Aguarde 15 minutos." : "PIN incorreto." },
      { status: blockedUntil ? 429 : 401 }
    );
  }

  if (!access) {
    await admin.from("tournament_organizer_pins").insert({ tournament_id: id, pin_hash: await hashOrganizerPin(pin) });
  }
  await admin.from("organizer_login_attempts").delete().eq("fingerprint", fingerprint);
  await createTournamentOrganizerSession(id);
  await admin.from("audit_events").insert({
    tournament_id: id,
    entity_type: "tournaments",
    entity_id: id,
    action: "acesso_organizador",
  });
  return NextResponse.json({ ok: true });
}
