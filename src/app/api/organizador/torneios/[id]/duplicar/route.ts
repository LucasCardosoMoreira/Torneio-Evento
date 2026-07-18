import { NextResponse } from "next/server";
import { createTournamentOrganizerSession, isTournamentOrganizer } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

function remapJson(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === "string") return ids.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => remapJson(item, ids));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, remapJson(item, ids)])
    );
  }
  return value;
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!(await isTournamentOrganizer(id))) {
    return NextResponse.json({ error: "Entre no modo organizador para duplicar o torneio." }, { status: 401 });
  }
  const admin = getSupabaseAdmin();
  let createdTournamentId: string | null = null;
  try {
    const [tournamentResult, stagesResult, playersResult, gamesResult, reservesResult, routesResult, teamsResult, accessResult] = await Promise.all([
      admin.from("tournaments").select("*").eq("id", id).single(),
      admin.from("stages").select("*").eq("tournament_id", id).order("position"),
      admin.from("players").select("*").eq("tournament_id", id).order("created_at"),
      admin.from("game_pool").select("*").eq("tournament_id", id),
      admin.from("tournament_reserves").select("*").eq("tournament_id", id),
      admin.from("phase_routes").select("*").eq("tournament_id", id).order("priority"),
      admin.from("teams").select("*").eq("tournament_id", id),
      admin.from("tournament_organizer_pins").select("pin_hash").eq("tournament_id", id).maybeSingle(),
    ]);
    if (tournamentResult.error || !tournamentResult.data) throw new Error("Torneio de origem não encontrado.");
    const source = tournamentResult.data;
    const { data: tournament, error: tournamentError } = await admin.from("tournaments").insert({
      name: `Cópia de ${source.name}`.slice(0, 80),
      format_type: source.format_type,
      format_config: source.format_config,
      status: "draft",
    }).select("*").single();
    if (tournamentError || !tournament) throw tournamentError ?? new Error("Falha ao criar a cópia.");
    createdTournamentId = tournament.id;
    if (!accessResult.data?.pin_hash) throw new Error("Defina o PIN deste torneio antes de duplicá-lo.");
    const { error: pinCopyError } = await admin.from("tournament_organizer_pins").insert({
      tournament_id: tournament.id,
      pin_hash: accessResult.data.pin_hash,
    });
    if (pinCopyError) throw pinCopyError;

    const idMap = new Map<string, string>();
    const sourcePlayers = playersResult.data ?? [];
    if (sourcePlayers.length > 0) {
      const { data: copiedPlayers, error } = await admin.from("players").insert(sourcePlayers.map((player) => ({
        tournament_id: tournament.id,
        person_id: player.person_id,
        name: player.name,
        seed: player.seed,
      }))).select("*");
      if (error) throw error;
      sourcePlayers.forEach((player, index) => idMap.set(player.id, copiedPlayers?.[index]?.id));
    }

    const sourceStages = stagesResult.data ?? [];
    if (sourceStages.length > 0) {
      const { data: copiedStages, error } = await admin.from("stages").insert(sourceStages.map((stage) => ({
        tournament_id: tournament.id,
        position: stage.position,
        name: stage.name,
        format_type: stage.format_type,
        format_config: remapJson(stage.format_config, idMap),
        status: "pending",
        advance_count: stage.advance_count,
        generated_data: null,
      }))).select("*");
      if (error) throw error;
      sourceStages.forEach((stage, index) => idMap.set(stage.id, copiedStages?.[index]?.id));
    }

    const copyRows = async (table: string, rows: Record<string, unknown>[]) => {
      if (rows.length === 0) return [];
      const { data, error } = await admin.from(table).insert(rows).select("*");
      if (error) throw error;
      return data ?? [];
    };
    await copyRows("game_pool", (gamesResult.data ?? []).map((game) => ({
      tournament_id: tournament.id, game_ref_id: game.game_ref_id, name: game.name,
      category: game.category, mode_config: game.mode_config,
    })));
    await copyRows("tournament_reserves", (reservesResult.data ?? []).map((reserve) => ({
      tournament_id: tournament.id, person_id: reserve.person_id,
      name_snapshot: reserve.name_snapshot, notes: reserve.notes,
    })));
    await copyRows("phase_routes", (routesResult.data ?? []).map((route) => ({
      tournament_id: tournament.id,
      source_phase_id: idMap.get(route.source_phase_id),
      destination_phase_id: route.destination_phase_id ? idMap.get(route.destination_phase_id) : null,
      route_name: route.route_name, selection_type: route.selection_type,
      position_start: route.position_start, position_end: route.position_end,
      per_group: route.per_group, status_result: route.status_result,
      max_participants: route.max_participants, priority: route.priority,
      automatic: route.automatic, preserve_seed: route.preserve_seed, config: remapJson(route.config, idMap),
    })));

    const sourceTeams = teamsResult.data ?? [];
    for (const team of sourceTeams) {
      const { data: copiedTeam, error } = await admin.from("teams").insert({
        tournament_id: tournament.id,
        stage_id: idMap.get(team.stage_id),
        name: team.name,
        seed: team.seed,
      }).select("*").single();
      if (error || !copiedTeam) throw error ?? new Error("Falha ao copiar dupla.");
      const { data: members, error: memberReadError } = await admin.from("team_members").select("*").eq("team_id", team.id);
      if (memberReadError) throw memberReadError;
      await copyRows("team_members", (members ?? []).map((member) => ({
        team_id: copiedTeam.id,
        player_id: idMap.get(member.player_id),
        role: member.role,
      })));
    }

    await admin.from("audit_events").insert({
      tournament_id: tournament.id,
      entity_type: "tournaments",
      entity_id: tournament.id,
      action: "duplicado",
      before_data: { source_tournament_id: id },
      after_data: { copied_tournament_id: tournament.id },
      justification: "Duplicação integral da configuração, inscrições, jogos, rotas e duplas",
    });
    await createTournamentOrganizerSession(tournament.id);
    return NextResponse.json({ id: tournament.id });
  } catch (error) {
    if (createdTournamentId) await admin.from("tournaments").delete().eq("id", createdTournamentId);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível duplicar o torneio." },
      { status: 400 }
    );
  }
}
