"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Badge, PageLoading, PageTitle } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { fetchAvatarByPlayerId } from "@/lib/avatars/tournament";
import { StageBracket, type BracketPlayer } from "@/components/tournament/tournament-bracket";
import type { GamePoolRow, MatchRow, PlayerRow, StageRow } from "@/lib/supabase/types";

const ELIMINATION_FORMATS = new Set(["single_elimination", "double_elimination"]);

export default function BracketPage() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const stageId = searchParams.get("fase");

  const [stages, setStages] = useState<StageRow[]>([]);
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [games, setGames] = useState<GamePoolRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [{ data: s }, { data: p }, { data: m }, { data: g }] = await Promise.all([
      supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
      supabase.from("players").select("*").eq("tournament_id", id),
      supabase.from("matches").select("*").eq("tournament_id", id).order("round").order("position"),
      supabase.from("game_pool").select("*").eq("tournament_id", id),
    ]);
    setStages(s ?? []);
    setPlayers(p ?? []);
    setMatches(m ?? []);
    setGames(g ?? []);
    setLoaded(true);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`tournament-${id}-chave`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches", filter: `tournament_id=eq.${id}` },
        () => load()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, load]);

  const [avatarByPlayerId, setAvatarByPlayerId] = useState<Record<string, string>>({});
  useEffect(() => {
    let vivo = true;
    fetchAvatarByPlayerId(supabase, players).then((mapa) => {
      if (vivo) setAvatarByPlayerId(mapa);
    });
    return () => { vivo = false; };
  }, [players]);

  const playerById = useMemo<Record<string, BracketPlayer>>(
    () =>
      Object.fromEntries(
        players.map((player) => [
          player.id,
          { name: player.name, seed: player.seed, avatarPath: avatarByPlayerId[player.id] ?? null },
        ])
      ),
    [players, avatarByPlayerId]
  );
  const gameNameById = useMemo(() => Object.fromEntries(games.map((game) => [game.id, game.name])), [games]);

  if (!loaded) return <PageLoading />;

  const eliminationStages = stages.filter((item) => ELIMINATION_FORMATS.has(item.format_type));
  const stage = eliminationStages.find((item) => item.id === stageId) ?? eliminationStages[0];

  if (!stage) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <p className="text-sm text-text-muted">Este torneio não tem uma fase eliminatória.</p>
      </main>
    );
  }

  const stageMatches = matches.filter((match) => match.stage_id === stage.id);
  const realMatches = stageMatches.filter(
    (match) => !(match.format_data as { isBye?: boolean }).isBye
  );
  const completedMatches = realMatches.filter((match) => match.state === "done").length;
  const pendingMatches = realMatches.filter(
    (match) => match.state === "pending" || match.state === "in_progress"
  ).length;

  return (
    <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <PageTitle subtitle={stage.name}>Chave do torneio</PageTitle>
          <Link
            href={`/torneios/${id}`}
            className="mt-2 inline-flex min-h-10 items-center text-sm font-medium text-brand-cyan hover:underline"
          >
            ← Voltar ao torneio
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">{realMatches.length} partidas</Badge>
          <Badge tone="success">{completedMatches} concluídas</Badge>
          <Badge tone="warning">{pendingMatches} pendentes</Badge>
        </div>
      </div>

      {eliminationStages.length > 1 && (
        <nav aria-label="Fases eliminatórias" className="mt-5 flex gap-2 overflow-x-auto pb-1">
          {eliminationStages.map((item) => (
            <Link
              key={item.id}
              href={`/torneios/${id}/chave?fase=${item.id}`}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                item.id === stage.id
                  ? "border-brand-cyan bg-brand-cyan/15 text-brand-cyan"
                  : "border-border-default bg-surface-primary text-text-secondary hover:border-border-highlight"
              }`}
            >
              {item.name}
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-2">
        <StageBracket
          stage={stage}
          matches={stageMatches}
          tournamentId={id}
          playerById={playerById}
          gameNameById={gameNameById}
        />
      </div>
    </main>
  );
}
