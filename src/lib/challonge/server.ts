import "server-only";

import type {
  ChallongeAuthorizationType,
  ChallongeJsonApiCollection,
  ChallongeJsonApiResponse,
  ChallongeMatchResultDocument,
  ChallongeParticipantsDocument,
  ChallongeTournamentDocument,
  ChallongeTournamentState,
} from "./types";
import { CHALLONGE_API_BASE_URL } from "./types";
import { getSupabaseAdmin } from "../supabase/server";

export const CHALLONGE_FREE_EXTERNAL_LIMIT = 500;
export const CHALLONGE_FREE_INTERNAL_LIMIT = 450;

interface ChallongeCredentials {
  authorizationType: ChallongeAuthorizationType;
  token: string;
}

interface ChallongeErrorPayload {
  errors?: Array<{ title?: string; detail?: string; code?: string }>;
}

export class ChallongeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: ChallongeErrorPayload | null
  ) {
    super(message);
    this.name = "ChallongeApiError";
  }
}

export function isChallongeConfigured(): boolean {
  return Boolean(process.env.CHALLONGE_API_TOKEN?.trim());
}

function credentials(): ChallongeCredentials {
  const plan = process.env.CHALLONGE_PLAN?.trim().toLowerCase() || "free";
  if (plan !== "free") {
    throw new Error("O EVENTO permite somente a integração gratuita do Challonge.");
  }
  const token = process.env.CHALLONGE_API_TOKEN?.trim();
  if (!token) {
    throw new Error("A integração Challonge não está configurada no ambiente da Vercel.");
  }

  const authorizationType = process.env.CHALLONGE_AUTHORIZATION_TYPE?.trim() || "v2";
  if (authorizationType !== "v1" && authorizationType !== "v2") {
    throw new Error("CHALLONGE_AUTHORIZATION_TYPE deve ser v1 ou v2.");
  }

  return { authorizationType, token };
}

function safePath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("://")) {
    throw new Error("Caminho inválido para a API Challonge.");
  }
  return path;
}

function identifier(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} externo inválido.`);
  return encodeURIComponent(normalized);
}

async function parseResponse(response: Response): Promise<unknown> {
  const raw = await response.text();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return { raw };
  }
}

async function challongeRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { authorizationType, token } = credentials();
  const configuredLimit = Number(process.env.CHALLONGE_MONTHLY_REQUEST_LIMIT ?? CHALLONGE_FREE_INTERNAL_LIMIT);
  const requestLimit = Number.isInteger(configuredLimit)
    ? Math.min(Math.max(configuredLimit, 1), CHALLONGE_FREE_INTERNAL_LIMIT)
    : CHALLONGE_FREE_INTERNAL_LIMIT;
  const admin = getSupabaseAdmin();
  const { error: budgetError } = await admin.rpc("evento_consume_challonge_budget", {
    request_limit: requestLimit,
  });
  if (budgetError) {
    throw new Error(
      "O limite gratuito mensal do Challonge foi atingido. A sincronização ficará bloqueada até o próximo mês."
    );
  }

  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  headers.set("Content-Type", "application/vnd.api+json");
  headers.set("Authorization-Type", authorizationType);
  headers.set("Authorization", authorizationType === "v2" ? `Bearer ${token}` : token);

  const response = await fetch(`${CHALLONGE_API_BASE_URL}${safePath(path)}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(15_000),
  });
  const payload = await parseResponse(response);

  if (!response.ok) {
    const details = payload && typeof payload === "object" ? (payload as ChallongeErrorPayload) : null;
    const detail = details?.errors?.[0]?.detail ?? details?.errors?.[0]?.title;
    throw new ChallongeApiError(
      detail ? `O Challonge recusou a operação: ${detail}` : `O Challonge recusou a operação (HTTP ${response.status}).`,
      response.status,
      details
    );
  }

  return payload as T;
}

export async function createChallongeTournament(
  document: ChallongeTournamentDocument,
  communityId?: string | null
): Promise<ChallongeJsonApiResponse> {
  const community = communityId?.trim();
  const query = community ? `?community_id=${encodeURIComponent(community)}` : "";
  return challongeRequest(`/tournaments${query}`, {
    method: "POST",
    body: JSON.stringify(document),
  });
}

export async function addChallongeParticipants(
  tournamentId: string,
  document: ChallongeParticipantsDocument
): Promise<ChallongeJsonApiCollection> {
  const tournament = identifier(tournamentId, "Torneio");
  return challongeRequest(`/tournaments/${tournament}/participants/bulk_add`, {
    method: "POST",
    body: JSON.stringify(document),
  });
}

export async function listOpenChallongeMatches(
  tournamentId: string
): Promise<ChallongeJsonApiCollection> {
  const tournament = identifier(tournamentId, "Torneio");
  return challongeRequest(`/tournaments/${tournament}/matches?state=open`);
}

export async function updateChallongeMatch(
  tournamentId: string,
  matchId: string,
  document: ChallongeMatchResultDocument
): Promise<ChallongeJsonApiResponse> {
  const tournament = identifier(tournamentId, "Torneio");
  const match = identifier(matchId, "Partida");
  return challongeRequest(`/tournaments/${tournament}/matches/${match}`, {
    method: "PUT",
    body: JSON.stringify(document),
  });
}

export async function changeChallongeTournamentState(
  tournamentId: string,
  state: ChallongeTournamentState
): Promise<ChallongeJsonApiResponse> {
  const tournament = identifier(tournamentId, "Torneio");
  return challongeRequest(`/tournaments/${tournament}/change_state`, {
    method: "PUT",
    body: JSON.stringify({
      data: { type: "TournamentState", attributes: { state } },
    }),
  });
}
