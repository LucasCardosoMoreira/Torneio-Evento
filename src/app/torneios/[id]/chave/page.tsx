"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Badge, PageLoading, PageTitle } from "@/components/ui";
import { compactEliminationRounds, knockoutRoundLabel } from "@/lib/formats/eliminationPresentation";
import { bracketBoardHeight } from "@/lib/formats/bracketLayout";
import { supabase } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui/avatar";
import { fetchAvatarByPlayerId } from "@/lib/avatars/tournament";
import type { GamePoolRow, MatchRow, PlayerRow, StageRow } from "@/lib/supabase/types";

type BracketSection = "winners" | "losers" | "grandFinal";

const SECTIONS: Record<
  BracketSection,
  {
    label: string;
    description: string;
    heading: string;
    line: string;
    border: string;
    glow: string;
    badge: "cyan" | "purple" | "gold";
  }
> = {
  winners: {
    label: "Chave dos vencedores",
    description: "O vencedor de cada confronto segue em direção à decisão.",
    heading: "text-brand-cyan",
    line: "border-brand-cyan/45",
    border: "border-brand-cyan/25",
    glow: "from-brand-cyan/12 via-transparent to-transparent",
    badge: "cyan",
  },
  losers: {
    label: "Chave da repescagem",
    description: "Uma nova oportunidade para chegar à grande final.",
    heading: "text-brand-violet",
    line: "border-brand-violet/45",
    border: "border-brand-violet/25",
    glow: "from-brand-violet/12 via-transparent to-transparent",
    badge: "purple",
  },
  grandFinal: {
    label: "Grande final",
    description: "O confronto que define o campeão do torneio.",
    heading: "text-brand-gold",
    line: "border-brand-gold/55",
    border: "border-brand-gold/35",
    glow: "from-brand-gold/15 via-transparent to-transparent",
    badge: "gold",
  },
};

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

  const playerById = useMemo(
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
  const sections: BracketSection[] =
    stage.format_type === "double_elimination"
      ? ["winners", "losers", "grandFinal"]
      : ["winners"];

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

      {sections.map((section) => {
        const sectionMatches =
          stage.format_type === "double_elimination"
            ? stageMatches.filter(
                (match) =>
                  (match.format_data as { bracketSection?: BracketSection }).bracketSection === section
              )
            : stageMatches;

        if (sectionMatches.length === 0) return null;

        return (
          <TournamentBracket
            key={section}
            section={section}
            matches={sectionMatches}
            tournamentId={id}
            playerById={playerById}
            gameNameById={gameNameById}
            showChampion={
              section === "grandFinal" ||
              (stage.format_type === "single_elimination" && section === "winners")
            }
          />
        );
      })}
    </main>
  );
}

function TournamentBracket({
  section,
  matches,
  tournamentId,
  playerById,
  gameNameById,
  showChampion,
}: {
  section: BracketSection;
  matches: MatchRow[];
  tournamentId: string;
  playerById: Record<string, { name: string; seed: number | null; avatarPath?: string | null }>;
  gameNameById: Record<string, string>;
  showChampion: boolean;
}) {
  const visual = SECTIONS[section];
  const thirdPlace = matches.find(
    (match) => (match.format_data as { thirdPlace?: boolean }).thirdPlace
  );
  const structuralMatches = matches.filter((match) => match.id !== thirdPlace?.id);
  const compactRounds = compactEliminationRounds(
    structuralMatches,
    (match) => Boolean((match.format_data as { isBye?: boolean }).isBye)
  );
  const rounds = compactRounds.map((round) => round.round);
  const matchesByRound = compactRounds.map((round) => round.matches);
  const hiddenAutomaticAdvances = compactRounds.reduce(
    (total, round) => total + round.hiddenAutomaticAdvances,
    0
  );
  const entrantCount = new Set(
    structuralMatches.flatMap((match) => {
      const participants = match.participants as { p0: string | null; p1: string | null };
      return [participants.p0, participants.p1].filter((id): id is string => Boolean(id));
    })
  ).size;
  const largestRound = Math.max(1, ...matchesByRound.map((items) => items.length));
  const boardHeight = bracketBoardHeight(largestRound);
  const championMatch = showChampion
    ? section === "grandFinal"
      ? [...structuralMatches]
          .sort((a, b) => b.round - a.round || b.position - a.position)
          .find((match) => {
            const participants = match.participants as { p0: string | null; p1: string | null };
            return Boolean(participants.p0 && participants.p1);
          })
      : structuralMatches.find(
          (match) => match.round === rounds.at(-1) && match.position === 1
        )
    : undefined;
  const champion = championMatch?.state === "done" && championMatch.winner
    ? playerById[championMatch.winner] ?? null
    : null;

  return (
    <section className={`relative mt-7 overflow-hidden rounded-2xl border bg-surface-primary ${visual.border}`}>
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${visual.glow}`} />
      <div className="relative flex flex-col gap-3 border-b border-border-default px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={`font-display text-lg font-extrabold sm:text-xl ${visual.heading}`}>
              {visual.label}
            </h2>
            <Badge tone={visual.badge}>{rounds.length} {rounds.length === 1 ? "rodada" : "rodadas"}</Badge>
          </div>
          <p className="mt-1 text-xs text-text-muted sm:text-sm">{visual.description}</p>
          {hiddenAutomaticAdvances > 0 && section === "winners" && (
            <p className="mt-2 max-w-3xl rounded-lg border border-brand-cyan/20 bg-brand-cyan/5 px-3 py-2 text-xs text-text-secondary">
              Chave ajustada a {entrantCount} participantes: somente confrontos reais aparecem.
              Avanços automáticos não contam como partida nem como vitória.
            </p>
          )}
        </div>
        {champion && (
          <div className="flex items-center gap-3 rounded-xl border border-brand-gold/40 bg-brand-gold/10 px-4 py-2.5">
            <TrophyIcon />
            <Avatar name={champion.name} avatarPath={champion.avatarPath} size="md" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-gold">Campeão</p>
              <p className="font-display text-sm font-extrabold text-text-primary">{champion.name}</p>
            </div>
          </div>
        )}
      </div>

      <div
        className="relative overflow-x-auto px-4 pb-5 pt-4 sm:px-5"
        role="region"
        aria-label={`${visual.label}. Deslize horizontalmente para ver todas as rodadas.`}
        tabIndex={0}
      >
        <div
          className="grid gap-10"
          style={{
            minWidth: `${Math.max(1, rounds.length) * 270}px`,
            gridTemplateColumns: `repeat(${Math.max(1, rounds.length)}, minmax(230px, 1fr))`,
          }}
        >
          {matchesByRound.map((roundMatches, roundIndex) => {
            const previousRoundMatches = matchesByRound[roundIndex - 1] ?? [];
            const nextRoundMatches = matchesByRound[roundIndex + 1] ?? [];

            return (
              <div key={rounds[roundIndex]} className="min-w-0">
                <RoundHeader
                  index={roundIndex}
                  label={roundLabel(
                    section,
                    roundIndex,
                    rounds.length,
                    compactRounds[roundIndex].isPreliminary
                  )}
                  count={roundMatches.length}
                  tone={visual.heading}
                />
                <div className="mt-3 flex flex-col" style={{ height: `${boardHeight}px` }}>
                  {roundMatches.map((match, matchIndex) => {
                    const nextMatchIndex = findDestinationIndex(match, nextRoundMatches);
                    const hasIncomingConnector = previousRoundMatches.some(
                      (feeder) => findDestinationIndex(feeder, roundMatches) === matchIndex
                    );
                    const sourceCenter = ((matchIndex + 0.5) / roundMatches.length) * boardHeight;
                    const targetCenter = nextMatchIndex >= 0
                      ? ((nextMatchIndex + 0.5) / nextRoundMatches.length) * boardHeight
                      : sourceCenter;
                    const connectorOffset = targetCenter - sourceCenter;
                    const sourceCenterInsideSlot = boardHeight / roundMatches.length / 2;

                    return (
                      <div key={match.id} className="relative flex min-h-0 flex-1 items-center py-3">
                        {roundIndex > 0 && hasIncomingConnector && (
                          <span
                            aria-hidden="true"
                            className={`absolute -left-5 top-1/2 z-0 w-5 border-t ${visual.line}`}
                          />
                        )}
                        <BracketMatchCard
                          match={match}
                          tournamentId={tournamentId}
                          playerById={playerById}
                          gameNameById={gameNameById}
                          decision={roundIndex === rounds.length - 1}
                          displayPosition={matchIndex + 1}
                        />
                        {nextMatchIndex >= 0 && (
                          <>
                            <span
                              aria-hidden="true"
                              className={`absolute -right-5 top-1/2 z-0 w-5 border-t ${visual.line}`}
                            />
                            {Math.abs(connectorOffset) > 0.5 && (
                              <span
                                aria-hidden="true"
                                className={`absolute -right-5 z-0 border-r ${visual.line}`}
                                style={{
                                  top: sourceCenterInsideSlot + Math.min(0, connectorOffset),
                                  height: Math.abs(connectorOffset),
                                }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {thirdPlace && (
        <div className="relative border-t border-border-default px-4 py-5 sm:px-5">
          <div className="mb-3 flex items-center gap-2">
            <Badge tone="gold">Disputa de terceiro lugar</Badge>
            <span className="text-xs text-text-muted">Perdedores das semifinais</span>
          </div>
          <div className="max-w-[270px]">
            <BracketMatchCard
              match={thirdPlace}
              tournamentId={tournamentId}
              playerById={playerById}
              gameNameById={gameNameById}
              decision
            />
          </div>
        </div>
      )}
    </section>
  );
}

function RoundHeader({
  index,
  label,
  count,
  tone,
}: {
  index: number;
  label: string;
  count: number;
  tone: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border-default pb-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full border border-border-highlight bg-surface-elevated text-[11px] font-extrabold text-text-primary">
          {index + 1}
        </span>
        <h3 className={`truncate text-xs font-extrabold uppercase tracking-[0.14em] ${tone}`}>{label}</h3>
      </div>
      <span className="shrink-0 text-[11px] text-text-muted">
        {count} {count === 1 ? "partida" : "partidas"}
      </span>
    </div>
  );
}

function BracketMatchCard({
  match,
  tournamentId,
  playerById,
  gameNameById,
  decision,
  displayPosition,
}: {
  match: MatchRow;
  tournamentId: string;
  playerById: Record<string, { name: string; seed: number | null; avatarPath?: string | null }>;
  gameNameById: Record<string, string>;
  decision?: boolean;
  displayPosition?: number;
}) {
  const participants = match.participants as { p0: string | null; p1: string | null };
  const isBye = Boolean((match.format_data as { isBye?: boolean }).isBye);
  const playable = match.state === "pending" && !isBye && participants.p0 && participants.p1;
  const matchHref = `/torneios/${tournamentId}/partidas/${match.id}`;
  const state = isBye
    ? { label: "Folga", tone: "neutral" as const }
    : match.state === "done"
      ? { label: "Concluída", tone: "success" as const }
      : match.state === "in_progress"
        ? { label: "Em andamento", tone: "cyan" as const }
      : match.state === "cancelled"
        ? { label: "Cancelada", tone: "danger" as const }
        : { label: "Pendente", tone: "warning" as const };

  return (
    <article
      className={`relative z-10 w-full overflow-hidden rounded-xl border bg-background-secondary shadow-[0_10px_30px_rgba(0,0,0,0.22)] ${
        decision ? "border-brand-gold/40" : playable ? "border-brand-cyan/50" : "border-border-highlight"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border-default bg-surface-elevated/70 px-3 py-1.5">
        <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-text-muted">
          Partida {displayPosition ?? match.position}
        </p>
        <Badge tone={state.tone} className="px-2 py-0 text-[10px]">{state.label}</Badge>
      </div>

      <ParticipantRow
        participantId={participants.p0}
        playerById={playerById}
        winnerId={match.winner}
        score={match.score_data?.home}
      />
      <div className="mx-3 h-px bg-border-default" />
      <ParticipantRow
        participantId={participants.p1}
        playerById={playerById}
        winnerId={match.winner}
        score={match.score_data?.away}
      />

      <div className="flex min-h-8 items-center justify-between gap-2 border-t border-border-default bg-surface-primary/75 px-3 py-1.5">
        <p className="min-w-0 truncate text-[10px] text-text-muted">
          {match.game_id && gameNameById[match.game_id]
            ? gameNameById[match.game_id]
            : isBye
              ? "Avanço automático"
              : "Jogo ainda não definido"}
        </p>
        {(playable || match.winner) && (
          <Link
            href={matchHref}
            className={`shrink-0 text-[10px] font-extrabold hover:underline ${
              playable ? "text-brand-cyan" : "text-text-secondary"
            }`}
          >
            {playable ? "Registrar" : "Editar"}
          </Link>
        )}
      </div>
    </article>
  );
}

function ParticipantRow({
  participantId,
  playerById,
  winnerId,
  score,
}: {
  participantId: string | null;
  playerById: Record<string, { name: string; seed: number | null; avatarPath?: string | null }>;
  winnerId: string | null;
  score?: number;
}) {
  const player = participantId ? playerById[participantId] : null;
  const isWinner = Boolean(participantId && winnerId === participantId);
  const hasResult = Boolean(winnerId);

  return (
    <div
      className={`flex min-h-10 items-center gap-2 px-3 py-2 ${
        isWinner ? "bg-success/10" : hasResult ? "opacity-65" : ""
      }`}
    >
      <span
        className={`grid size-5 shrink-0 place-items-center rounded text-[10px] font-bold ${
          isWinner
            ? "bg-success text-background-primary"
            : "border border-border-highlight bg-surface-elevated text-text-muted"
        }`}
        title={player?.seed ? `Cabeça de chave ${player.seed}` : undefined}
      >
        {isWinner ? "✓" : player?.seed ?? "-"}
      </span>
      {player && <Avatar name={player.name} avatarPath={player.avatarPath} size="sm" />}
      <span className={`min-w-0 flex-1 truncate text-xs ${isWinner ? "font-extrabold text-success" : "font-semibold text-text-secondary"}`}>
        {player?.name ?? "Aguardando definição"}
      </span>
      <span
        className={`grid min-w-7 place-items-center rounded px-1.5 py-0.5 text-sm font-black tabular-nums ${
          isWinner ? "bg-success/15 text-success" : "bg-surface-elevated text-text-primary"
        }`}
      >
        {score ?? "-"}
      </span>
    </div>
  );
}

function roundLabel(
  section: BracketSection,
  index: number,
  total: number,
  isPreliminary: boolean
): string {
  if (section === "grandFinal") return index === 0 ? "Grande final" : "Partida decisiva";
  if (section === "losers") return `Repescagem ${index + 1}`;
  return knockoutRoundLabel(index, total, isPreliminary);
}

function findDestinationIndex(match: MatchRow, nextRoundMatches: MatchRow[]): number {
  if (nextRoundMatches.length === 0) return -1;

  const data = match.format_data as {
    nextMatchId?: string | null;
    winnerNextMatchId?: string | null;
  };
  const destinationId = data.nextMatchId ?? data.winnerNextMatchId;
  if (destinationId) {
    return nextRoundMatches.findIndex((candidate) => candidate.external_id === destinationId);
  }

  return nextRoundMatches.findIndex(
    (candidate) => candidate.position === Math.ceil(match.position / 2)
  );
}

function TrophyIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7 fill-none stroke-brand-gold" strokeWidth="1.8">
      <path d="M8 4h8v4a4 4 0 0 1-8 0V4Z" />
      <path d="M8 6H5v1a4 4 0 0 0 4 4M16 6h3v1a4 4 0 0 1-4 4M12 12v4M8.5 20h7M10 16h4v4h-4z" />
    </svg>
  );
}
