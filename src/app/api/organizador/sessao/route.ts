import { NextResponse } from "next/server";
import {
  destroyOrganizerSession,
  isOrganizer,
  organizerAuthConfigured,
} from "@/lib/auth/session";

export async function GET() {
  return NextResponse.json({
    configured: organizerAuthConfigured(),
    organizer: await isOrganizer(),
  });
}

export async function DELETE() {
  await destroyOrganizerSession();
  return NextResponse.json({ ok: true });
}

