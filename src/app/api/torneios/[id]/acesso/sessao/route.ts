import { NextResponse } from "next/server";
import { isTournamentOrganizer, organizerAuthConfigured } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return NextResponse.json({
    organizer: await isTournamentOrganizer(id),
    configured: organizerAuthConfigured(),
  });
}
