import "server-only";

import { cookies } from "next/headers";
import {
  ORGANIZER_COOKIE,
  ORGANIZER_SESSION_SECONDS,
  tournamentOrganizerCookie,
} from "./constants";
import {
  createOrganizerSessionToken,
  createTournamentOrganizerSessionToken,
  verifyOrganizerSessionToken,
  verifyTournamentOrganizerSessionToken,
} from "./crypto";

function sessionSecret(): string | null {
  const secret = process.env.ORGANIZER_SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

function validTournamentId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function organizerAuthConfigured(): boolean {
  return Boolean(
    sessionSecret() &&
      (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.EVENTO_SERVER_DB_SECRET)
  );
}

export async function isTournamentOrganizer(tournamentId: string): Promise<boolean> {
  if (!validTournamentId(tournamentId)) return false;
  const secret = sessionSecret();
  if (!secret) return false;
  const store = await cookies();
  return Boolean(verifyTournamentOrganizerSessionToken(
    store.get(tournamentOrganizerCookie(tournamentId))?.value,
    secret,
    tournamentId
  ));
}

export async function requireTournamentOrganizer(tournamentId: string): Promise<void> {
  if (!(await isTournamentOrganizer(tournamentId))) throw new Error("ORGANIZER_UNAUTHORIZED");
}

export async function createTournamentOrganizerSession(tournamentId: string): Promise<void> {
  if (!validTournamentId(tournamentId)) throw new Error("TOURNAMENT_INVALID");
  const secret = sessionSecret();
  if (!secret) throw new Error("ORGANIZER_NOT_CONFIGURED");
  const now = Math.floor(Date.now() / 1000);
  const store = await cookies();
  store.set(
    tournamentOrganizerCookie(tournamentId),
    createTournamentOrganizerSessionToken(secret, tournamentId, now, ORGANIZER_SESSION_SECONDS),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: ORGANIZER_SESSION_SECONDS,
      priority: "high",
    }
  );
}

export async function destroyTournamentOrganizerSession(tournamentId: string): Promise<void> {
  const store = await cookies();
  store.set(tournamentOrganizerCookie(tournamentId), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}

export async function isOrganizer(): Promise<boolean> {
  const secret = sessionSecret();
  if (!secret) return false;
  const store = await cookies();
  return Boolean(verifyOrganizerSessionToken(store.get(ORGANIZER_COOKIE)?.value, secret));
}

export async function requireOrganizer(): Promise<void> {
  if (!(await isOrganizer())) {
    throw new Error("ORGANIZER_UNAUTHORIZED");
  }
}

export async function createOrganizerSession(): Promise<void> {
  const secret = sessionSecret();
  if (!secret) throw new Error("ORGANIZER_NOT_CONFIGURED");
  const now = Math.floor(Date.now() / 1000);
  const store = await cookies();
  store.set(ORGANIZER_COOKIE, createOrganizerSessionToken(secret, now, ORGANIZER_SESSION_SECONDS), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ORGANIZER_SESSION_SECONDS,
  });
}

export async function destroyOrganizerSession(): Promise<void> {
  const store = await cookies();
  store.set(ORGANIZER_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}
