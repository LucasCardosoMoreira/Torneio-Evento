import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlayerRow } from "../supabase/types";

/**
 * A foto de cada jogador de um torneio, indexada pelo id do jogador.
 *
 * A foto mora no cadastro global (`people.avatar_path`); a linha de `players`
 * só guarda o vínculo (`person_id`). Esta função faz a ponte: recebe os
 * jogadores do torneio e devolve `{ [playerId]: avatarPath }`, pronto para as
 * telas passarem ao componente `Avatar`.
 *
 * Quem foi inscrito sem vínculo com o cadastro global simplesmente não tem foto
 * — fica com as iniciais, como antes.
 */
export async function fetchAvatarByPlayerId(
  supabase: SupabaseClient,
  players: PlayerRow[]
): Promise<Record<string, string>> {
  const personIds = [
    ...new Set(players.map((p) => p.person_id).filter((id): id is string => Boolean(id))),
  ];
  if (personIds.length === 0) return {};

  const { data } = await supabase.from("people").select("id, avatar_path").in("id", personIds);
  const pathByPerson = new Map(
    ((data ?? []) as { id: string; avatar_path: string | null }[]).map((r) => [r.id, r.avatar_path])
  );

  const out: Record<string, string> = {};
  for (const player of players) {
    const path = player.person_id ? pathByPerson.get(player.person_id) : null;
    if (path) out[player.id] = path;
  }
  return out;
}
