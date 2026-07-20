import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { renderToBuffer } from "@react-pdf/renderer";
import { TournamentReport } from "@/lib/pdf/report-document";
import { buildReportData } from "@/lib/pdf/report-data";
import { baixarAvataresParaPdf } from "@/lib/avatars/pdf";
import { routeRowToRota, type RouteRow } from "@/lib/routing/db";
import type {
  GamePoolRow,
  MatchRow,
  PlayerRow,
  StageRow,
  TournamentRow,
} from "@/lib/supabase/types";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Guard rails so one request can never render an unbounded document. */
const MAX_MATCHES = 2000;

/** Filename-safe slug of the tournament name (accents folded, no path chars). */
function slugify(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "torneio"
  );
}

/**
 * Images are read from the app's own bundle and embedded as data URIs.
 * react-pdf would happily fetch a URL — passing anything user-supplied here
 * would be an SSRF hole, so the paths are hardcoded constants.
 */
async function brandDataUri(file: string): Promise<string> {
  const filePath = path.join(process.cwd(), "public", "brand", file);
  const buf = await readFile(filePath);
  const mime = file.endsWith(".png") ? "image/png" : "image/jpeg";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

/**
 * A foto de cada jogador do torneio, indexada pelo id do jogador.
 *
 * `players` guarda o vínculo com o cadastro global (`person_id`); a foto mora
 * lá, então é preciso a segunda consulta. Quem foi inscrito sem vínculo com o
 * cadastro global simplesmente não tem foto.
 */
async function avataresDoTorneio(
  supabase: SupabaseClient,
  players: PlayerRow[]
): Promise<Record<string, string>> {
  const personIds = [...new Set(players.map((p) => p.person_id).filter((id): id is string => Boolean(id)))];
  if (personIds.length === 0) return {};

  const { data: people } = await supabase
    .from("people")
    .select("id, avatar_path")
    .in("id", personIds);
  if (!people?.length) return {};

  const caminhoPorPessoa = new Map(
    (people as { id: string; avatar_path: string | null }[]).map((p) => [p.id, p.avatar_path])
  );

  return baixarAvataresParaPdf(
    players
      .filter((player) => player.person_id && caminhoPorPessoa.get(player.person_id))
      .map((player) => ({
        playerId: player.id,
        avatarPath: caminhoPorPessoa.get(player.person_id as string) ?? null,
      }))
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!UUID.test(id)) {
    return new Response("Torneio inválido.", { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const [{ data: tournament }, { data: stages }, { data: players }, { data: matches }, { data: games }, { data: routeRows }] =
    await Promise.all([
      supabase.from("tournaments").select("*").eq("id", id).maybeSingle(),
      supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
      supabase.from("players").select("*").eq("tournament_id", id).order("created_at"),
      supabase.from("matches").select("*").eq("tournament_id", id).limit(MAX_MATCHES + 1),
      supabase.from("game_pool").select("*").eq("tournament_id", id),
      supabase.from("phase_routes").select("*").eq("tournament_id", id).order("priority"),
    ]);

  if (!tournament) {
    return new Response("Torneio não encontrado.", { status: 404 });
  }

  if ((matches?.length ?? 0) > MAX_MATCHES) {
    return new Response(
      "Este torneio tem partidas demais para gerar o relatório automaticamente.",
      { status: 413 }
    );
  }

  /*
   * As fotos são baixadas AQUI e entram no documento como bytes.
   *
   * O @react-pdf buscaria a URL sozinho, do servidor — é o buraco de SSRF que
   * o comentário de brandDataUri já apontava. Como o banco guarda só o caminho
   * dentro do nosso bucket, o endereço é construído pela aplicação e a busca é
   * nossa. Foto que falhar simplesmente não aparece.
   */
  const avatarByPlayerId = await avataresDoTorneio(supabase, (players ?? []) as PlayerRow[]);

  const data = buildReportData(
    tournament as TournamentRow,
    (stages ?? []) as StageRow[],
    (players ?? []) as PlayerRow[],
    (matches ?? []) as MatchRow[],
    (games ?? []) as GamePoolRow[],
    avatarByPlayerId,
    ((routeRows ?? []) as RouteRow[]).map(routeRowToRota)
  );

  const [logoSrc, symbolSrc] = await Promise.all([
    brandDataUri("evento-logo-full.jpeg"),
    brandDataUri("icon-192.png"),
  ]);

  const buffer = await renderToBuffer(
    <TournamentReport data={data} logoSrc={logoSrc} symbolSrc={symbolSrc} />
  );

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="relatorio-torneio-${slugify(tournament.name)}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
