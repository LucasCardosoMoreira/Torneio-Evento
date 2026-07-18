import { NextResponse } from "next/server";
import { hashOrganizerPin } from "@/lib/auth/crypto";
import { createTournamentOrganizerSession, organizerAuthConfigured } from "@/lib/auth/session";
import { normalizeCreationRoutes } from "@/lib/routing/creation";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

interface CreateBody {
  requestKey?: unknown;
  name?: unknown;
  phases?: unknown;
  routes?: unknown;
  organizerPin?: unknown;
}

export async function POST(request: Request) {
  if (!organizerAuthConfigured()) {
    return NextResponse.json({ error: "A criação de torneios não está configurada na Vercel." }, { status: 503 });
  }

  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "Configuração inválida." }, { status: 400 });
  }
  if (typeof body.requestKey !== "string" || typeof body.name !== "string" || !Array.isArray(body.phases)) {
    return NextResponse.json({ error: "Configuração inválida." }, { status: 400 });
  }
  const organizerPin = typeof body.organizerPin === "string" ? body.organizerPin.trim() : "";
  if (!/^\d{4,12}$/.test(organizerPin)) {
    return NextResponse.json({ error: "Defina um PIN numérico de 4 a 12 dígitos para este torneio." }, { status: 400 });
  }
  const normalizedRoutes = normalizeCreationRoutes(body.routes, body.phases.length);
  if (!normalizedRoutes.ok) {
    return NextResponse.json({ error: normalizedRoutes.message }, { status: 400 });
  }

  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.rpc("evento_create_tournament_with_pin", {
      payload: {
        requestKey: body.requestKey,
        name: body.name,
        phases: body.phases,
        routes: normalizedRoutes.routes,
      },
      organizer_pin_hash: await hashOrganizerPin(organizerPin),
    });
    if (error || typeof data !== "string") throw new Error(error?.message ?? "Criação não confirmada.");
    await createTournamentOrganizerSession(data);
    return NextResponse.json({ data: { id: data }, error: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível criar o torneio.";
    return NextResponse.json({ data: null, error: { message } }, { status: 400 });
  }
}
