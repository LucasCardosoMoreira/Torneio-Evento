import { NextResponse } from "next/server";
import { hashOrganizerPin } from "@/lib/auth/crypto";
import { createTournamentOrganizerSession, organizerAuthConfigured } from "@/lib/auth/session";
import { normalizeCreationRoutes } from "@/lib/routing/creation";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { normalizeBuilderSelection } from "@/lib/tournament-builder/selection";

export const runtime = "nodejs";

interface CreateBody {
  requestKey?: unknown;
  name?: unknown;
  phases?: unknown;
  routes?: unknown;
  organizerPin?: unknown;
  participantIds?: unknown;
  gameIds?: unknown;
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
  const participants = normalizeBuilderSelection(body.participantIds, {
    singular: "participante",
    plural: "participantes",
    minimum: 2,
  });
  if (!participants.ok) {
    return NextResponse.json({ error: participants.message }, { status: 400 });
  }
  const games = normalizeBuilderSelection(body.gameIds, {
    singular: "jogo",
    plural: "jogos",
    minimum: 1,
  });
  if (!games.ok) {
    return NextResponse.json({ error: games.message }, { status: 400 });
  }

  try {
    const admin = getSupabaseAdmin();
    const [{ data: people, error: peopleError }, { data: gameRows, error: gamesError }] =
      await Promise.all([
        admin.from("people").select("id,name").in("id", participants.ids).eq("is_active", true),
        admin.from("games").select("id,name,category").in("id", games.ids).eq("is_active", true),
      ]);
    if (peopleError || !people || people.length !== participants.ids.length) {
      throw new Error("Um dos participantes selecionados não está mais disponível.");
    }
    if (gamesError || !gameRows || gameRows.length !== games.ids.length) {
      throw new Error("Um dos jogos selecionados não está mais disponível.");
    }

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

    // A função de criação já é idempotente pela requestKey. As seleções usam
    // o mesmo princípio: em uma repetição após falha de rede, só inserimos o
    // que ainda não existe, sem duplicar inscrição nem jogo.
    const [{ data: currentPlayers, error: currentPlayersError }, { data: currentGames, error: currentGamesError }] =
      await Promise.all([
        admin.from("players").select("person_id").eq("tournament_id", data),
        admin.from("game_pool").select("game_ref_id").eq("tournament_id", data),
      ]);
    if (currentPlayersError || currentGamesError) {
      throw new Error("O torneio foi criado, mas não foi possível confirmar as seleções.");
    }

    const currentPersonIds = new Set((currentPlayers ?? []).map((row) => row.person_id));
    const currentGameIds = new Set((currentGames ?? []).map((row) => row.game_ref_id));
    const peopleById = new Map(people.map((person) => [person.id, person]));
    const gamesById = new Map(gameRows.map((game) => [game.id, game]));
    const playerRows = participants.ids
      .filter((personId) => !currentPersonIds.has(personId))
      .map((personId) => ({
        tournament_id: data,
        person_id: personId,
        name: peopleById.get(personId)!.name,
      }));
    const poolRows = games.ids
      .filter((gameId) => !currentGameIds.has(gameId))
      .map((gameId) => {
        const game = gamesById.get(gameId)!;
        return {
          tournament_id: data,
          game_ref_id: gameId,
          name: game.name,
          category: game.category,
          mode_config: {
            weight: 1,
            priority: 0,
            usageLimit: null,
            fixedForStage: false,
            fixedRounds: [],
            manualExternalIds: [],
            avoidPlayerRepeat: false,
            stageIds: [],
            semifinalOnly: false,
            finalOnly: false,
          },
        };
      });

    const [{ error: playerInsertError }, { error: gameInsertError }] = await Promise.all([
      playerRows.length > 0
        ? admin.from("players").insert(playerRows)
        : Promise.resolve({ error: null }),
      poolRows.length > 0
        ? admin.from("game_pool").insert(poolRows)
        : Promise.resolve({ error: null }),
    ]);
    if (playerInsertError || gameInsertError) {
      throw new Error("O torneio foi criado, mas as seleções não foram concluídas. Tente novamente.");
    }

    await createTournamentOrganizerSession(data);
    return NextResponse.json({ data: { id: data }, error: null });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível criar o torneio.";
    return NextResponse.json({ data: null, error: { message } }, { status: 400 });
  }
}
