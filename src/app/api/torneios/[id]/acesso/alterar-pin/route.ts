import { NextResponse } from "next/server";
import { hashOrganizerPin } from "@/lib/auth/crypto";
import { isTournamentOrganizer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!(await isTournamentOrganizer(id))) {
    return NextResponse.json({ error: "Entre como organizador deste torneio." }, { status: 401 });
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

  const admin = getSupabaseAdmin();
  const { error } = await admin.from("tournament_organizer_pins").upsert({
    tournament_id: id,
    pin_hash: await hashOrganizerPin(pin),
    updated_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: "Não foi possível alterar o PIN." }, { status: 400 });
  await admin.from("audit_events").insert({
    tournament_id: id,
    entity_type: "tournaments",
    entity_id: id,
    action: "pin_alterado",
  });
  return NextResponse.json({ ok: true });
}
