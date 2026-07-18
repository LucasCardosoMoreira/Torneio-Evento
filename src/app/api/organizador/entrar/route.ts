import { NextResponse } from "next/server";
import {
  ORGANIZER_ATTEMPT_WINDOW_MINUTES,
  ORGANIZER_BLOCK_MINUTES,
  ORGANIZER_MAX_ATTEMPTS,
} from "@/lib/auth/constants";
import { organizerFingerprint, verifyOrganizerPin } from "@/lib/auth/crypto";
import { createOrganizerSession, organizerAuthConfigured } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

function requestAddress(request: Request): string {
  return (
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "desconhecido"
  );
}

export async function POST(request: Request) {
  if (!organizerAuthConfigured()) {
    return NextResponse.json(
      { error: "O modo organizador ainda não foi configurado na Vercel." },
      { status: 503 }
    );
  }

  let pin = "";
  try {
    const body = (await request.json()) as { pin?: unknown };
    pin = typeof body.pin === "string" ? body.pin : "";
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  if (pin.length < 4 || pin.length > 128) {
    return NextResponse.json({ error: "PIN inválido." }, { status: 400 });
  }

  const secret = process.env.ORGANIZER_SESSION_SECRET!;
  const fingerprint = organizerFingerprint(requestAddress(request), secret);
  const admin = getSupabaseAdmin();
  const { data: attempt } = await admin
    .from("organizer_login_attempts")
    .select("*")
    .eq("fingerprint", fingerprint)
    .maybeSingle();

  const now = Date.now();
  if (attempt?.blocked_until && new Date(attempt.blocked_until).getTime() > now) {
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente." },
      { status: 429, headers: { "Retry-After": String(ORGANIZER_BLOCK_MINUTES * 60) } }
    );
  }

  const valid = await verifyOrganizerPin(pin, process.env.ORGANIZER_PIN_HASH!);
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

  await admin.from("organizer_login_attempts").delete().eq("fingerprint", fingerprint);
  await createOrganizerSession();
  return NextResponse.json({ ok: true });
}

