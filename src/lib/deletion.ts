import { supabase } from "./supabase/client";

export interface DeletionCheck {
  /** Pode excluir do catálogo global. */
  allowed: boolean;
  /** Torneios que usam este registro. */
  tournaments: { id: string; name: string; status: string }[];
  /** Frases prontas descrevendo o impacto. */
  impact: string[];
  /** Motivo do bloqueio, quando allowed === false. */
  reason?: string;
}

const STATUS_PT: Record<string, string> = {
  draft: "rascunho",
  in_progress: "em andamento",
  completed: "concluído",
};

/**
 * Descobre o impacto de excluir uma pessoa do catálogo global.
 *
 * Regra (spec §6.1): sem histórico → exclui; só em rascunho → exclui e remove
 * as inscrições; com histórico → o vínculo com o catálogo é desfeito, mas a
 * INSCRIÇÃO permanece, porque `players.name` guarda o nome usado na época e é
 * ele que as partidas, classificações e relatórios exibem. Assim o cadastro
 * global some sem quebrar nada do que já foi disputado.
 */
export async function checkPersonDeletion(personId: string): Promise<DeletionCheck> {
  const { data: enrollments } = await supabase
    .from("players")
    .select("id, tournament_id, tournaments(id, name, status)")
    .eq("person_id", personId);

  const rows = (enrollments ?? []) as unknown as {
    id: string;
    tournaments: { id: string; name: string; status: string } | null;
  }[];

  const tournaments = rows
    .map((r) => r.tournaments)
    .filter((t): t is { id: string; name: string; status: string } => Boolean(t));

  if (tournaments.length === 0) {
    return { allowed: true, tournaments: [], impact: ["O cadastro do jogador"] };
  }

  const withHistory = tournaments.filter((t) => t.status !== "draft");
  const drafts = tournaments.filter((t) => t.status === "draft");

  const impact = ["O cadastro do jogador"];
  if (drafts.length > 0) {
    impact.push(
      `A inscrição em ${drafts.length} ${drafts.length === 1 ? "torneio em rascunho" : "torneios em rascunho"}`
    );
  }
  if (withHistory.length > 0) {
    impact.push(
      `O histórico em ${withHistory.length} ${withHistory.length === 1 ? "torneio" : "torneios"} será PRESERVADO com o nome já registrado`
    );
  }

  return { allowed: true, tournaments, impact };
}

/** Igual ao de pessoas: `game_pool.name` preserva o nome disputado. */
export async function checkGameDeletion(gameId: string): Promise<DeletionCheck> {
  const { data: uses } = await supabase
    .from("game_pool")
    .select("id, tournaments(id, name, status)")
    .eq("game_ref_id", gameId);

  const rows = (uses ?? []) as unknown as {
    id: string;
    tournaments: { id: string; name: string; status: string } | null;
  }[];

  const tournaments = rows
    .map((r) => r.tournaments)
    .filter((t): t is { id: string; name: string; status: string } => Boolean(t));

  if (tournaments.length === 0) {
    return { allowed: true, tournaments: [], impact: ["O cadastro do jogo"] };
  }

  const withHistory = tournaments.filter((t) => t.status !== "draft");
  const drafts = tournaments.filter((t) => t.status === "draft");

  const impact = ["O cadastro do jogo"];
  if (drafts.length > 0) {
    impact.push(
      `A seleção em ${drafts.length} ${drafts.length === 1 ? "torneio em rascunho" : "torneios em rascunho"}`
    );
  }
  if (withHistory.length > 0) {
    impact.push(
      `O histórico em ${withHistory.length} ${withHistory.length === 1 ? "torneio" : "torneios"} será PRESERVADO com o nome já registrado`
    );
  }

  return { allowed: true, tournaments, impact };
}

export function describeTournaments(tournaments: DeletionCheck["tournaments"]): string {
  if (tournaments.length === 0) return "Não está em nenhum torneio.";
  return tournaments
    .map((t) => `${t.name} (${STATUS_PT[t.status] ?? t.status})`)
    .join(" · ");
}

/**
 * Exclui a pessoa do catálogo global.
 *
 * As inscrições em torneios com histórico são desvinculadas (person_id → null)
 * em vez de apagadas: apagá-las quebraria partidas e classificações. As
 * inscrições em rascunho podem sair inteiras, porque nada foi disputado.
 */
export async function deletePerson(personId: string): Promise<void> {
  const { data: enrollments } = await supabase
    .from("players")
    .select("id, tournaments(status)")
    .eq("person_id", personId);

  const rows = (enrollments ?? []) as unknown as {
    id: string;
    tournaments: { status: string } | null;
  }[];

  const draftIds = rows.filter((r) => r.tournaments?.status === "draft").map((r) => r.id);
  const historyIds = rows.filter((r) => r.tournaments?.status !== "draft").map((r) => r.id);

  if (draftIds.length > 0) {
    await supabase.from("players").delete().in("id", draftIds);
  }
  if (historyIds.length > 0) {
    await supabase.from("players").update({ person_id: null }).in("id", historyIds);
  }

  const { error } = await supabase.from("people").delete().eq("id", personId);
  if (error) throw new Error(error.message);
}

/** Mesma estratégia da exclusão de pessoas. */
export async function deleteGame(gameId: string): Promise<void> {
  const { data: uses } = await supabase
    .from("game_pool")
    .select("id, tournaments(status)")
    .eq("game_ref_id", gameId);

  const rows = (uses ?? []) as unknown as {
    id: string;
    tournaments: { status: string } | null;
  }[];

  const draftIds = rows.filter((r) => r.tournaments?.status === "draft").map((r) => r.id);
  const historyIds = rows.filter((r) => r.tournaments?.status !== "draft").map((r) => r.id);

  if (draftIds.length > 0) {
    await supabase.from("game_pool").delete().in("id", draftIds);
  }
  if (historyIds.length > 0) {
    await supabase.from("game_pool").update({ game_ref_id: null }).in("id", historyIds);
  }

  const { error } = await supabase.from("games").delete().eq("id", gameId);
  if (error) throw new Error(error.message);
}

/**
 * Exclui um torneio inteiro. Fases, partidas, inscrições e a lista de jogos
 * saem por ON DELETE CASCADE (definido nas migrations). Os catálogos globais
 * de jogos e jogadores NÃO são tocados — eles existem independentemente.
 */
export async function deleteTournament(tournamentId: string): Promise<void> {
  const { error } = await supabase.from("tournaments").delete().eq("id", tournamentId);
  if (error) throw new Error(error.message);
}
