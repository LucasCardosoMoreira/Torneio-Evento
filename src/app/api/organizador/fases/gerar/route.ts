import { NextResponse } from "next/server";
import { isTournamentOrganizer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { participantsMatchFormat } from "@/lib/formats/participantSchema";
import { MAX_GENERATED_MATCHES_PER_STAGE } from "@/lib/limits";

export const runtime = "nodejs";

interface GenerateBody {
  tournamentId?: unknown;
  stageId?: unknown;
  matches?: unknown;
  generatedData?: unknown;
  sourceStageIds?: unknown;
  routeApplications?: unknown;
  justification?: unknown;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(request: Request) {
  let body: GenerateBody;
  try {
    body = await request.json() as GenerateBody;
  } catch {
    return NextResponse.json({ error: "Configuração de geração inválida." }, { status: 400 });
  }

  if (
    !uuid(body.tournamentId) ||
    !uuid(body.stageId) ||
    !Array.isArray(body.matches) ||
    body.matches.length < 1 ||
    body.matches.length > MAX_GENERATED_MATCHES_PER_STAGE
  ) {
    return NextResponse.json({ error: "Configuração de geração inválida." }, { status: 400 });
  }
  if (!(await isTournamentOrganizer(body.tournamentId))) {
    return NextResponse.json({ error: "Entre como organizador deste torneio para gerar uma fase." }, { status: 401 });
  }
  const admin = getSupabaseAdmin();
  const { data: stage, error: stageError } = await admin
    .from("stages")
    .select("id, tournament_id, format_type")
    .eq("id", body.stageId)
    .eq("tournament_id", body.tournamentId)
    .maybeSingle();
  if (stageError || !stage) {
    return NextResponse.json({ error: "A fase informada não foi encontrada neste torneio." }, { status: 400 });
  }
  const validRows = body.matches.every((candidate) => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
    const row = candidate as Record<string, unknown>;
    return row.tournament_id === body.tournamentId && row.stage_id === body.stageId &&
      typeof row.external_id === "string" && row.external_id.length <= 100 &&
      participantsMatchFormat(stage.format_type, row.participants);
  });
  if (!validRows) {
    const message = stage.format_type === "swiss"
      ? "O Sistema suíço aceita apenas confrontos individuais entre dois jogadores ou uma folga individual."
      : "As partidas não pertencem à fase informada.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const sourceStageIds = Array.isArray(body.sourceStageIds) ? body.sourceStageIds : [];
  if (!sourceStageIds.every(uuid)) return NextResponse.json({ error: "Fases de origem inválidas." }, { status: 400 });
  const routeApplications = Array.isArray(body.routeApplications) ? body.routeApplications : [];
  if (routeApplications.length > 1000) return NextResponse.json({ error: "Há aplicações de rota demais." }, { status: 400 });

  try {
    const { data, error } = await admin.rpc("evento_generate_stage", {
      payload: {
        tournamentId: body.tournamentId,
        stageId: body.stageId,
        matches: body.matches,
        generatedData: body.generatedData ?? null,
        sourceStageIds,
        routeApplications,
        justification: typeof body.justification === "string" ? body.justification.trim().slice(0, 500) : null,
      },
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ data, error: null });
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Não foi possível gerar a fase.";
    return NextResponse.json({ data: null, error: { message } }, { status: 400 });
  }
}
