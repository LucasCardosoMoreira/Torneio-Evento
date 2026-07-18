import { NextResponse } from "next/server";
import { destroyTournamentOrganizerSession } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  await destroyTournamentOrganizerSession(id);
  return NextResponse.json({ ok: true });
}
