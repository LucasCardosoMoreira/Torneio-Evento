import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { TournamentReport } from "./report-document";
import { buildReportData } from "./report-data";
import type { GamePoolRow, MatchRow, PlayerRow, StageRow, TournamentRow } from "../supabase/types";

const tournament: TournamentRow = {
  id: "torneio-1",
  name: "Copa EVENTO",
  format_type: "single_elimination",
  format_config: {},
  status: "in_progress",
  created_by: null,
  completed_at: null,
  podium: null,
  created_at: "2026-07-16T00:00:00Z",
};

const stage: StageRow = {
  id: "fase-1",
  tournament_id: tournament.id,
  position: 1,
  name: "Fase final",
  format_type: "single_elimination",
  format_config: { thirdPlace: "match" },
  status: "in_progress",
  advance_count: null,
  generated_data: null,
  created_at: "2026-07-16T00:00:00Z",
};

const players: PlayerRow[] = ["Ana", "Bia", "Caio", "Davi"].map((name, index) => ({
  id: `p${index + 1}`,
  tournament_id: tournament.id,
  person_id: null,
  name,
  seed: index + 1,
  created_at: "2026-07-16T00:00:00Z",
}));

function match(
  id: string,
  round: number,
  position: number,
  p0: string | null,
  p1: string | null,
  winner: string | null,
  formatData: Record<string, unknown> = {}
): MatchRow {
  return {
    id,
    tournament_id: tournament.id,
    stage_id: stage.id,
    external_id: id,
    round,
    position,
    participants: { p0, p1 },
    game_id: null,
    winner,
    score: winner ? "2 x 1" : null,
    score_data: winner ? { home: 2, away: 1, display: "2 x 1" } : null,
    state: winner ? "done" : "pending",
    format_data: formatData,
    created_at: "2026-07-16T00:00:00Z",
  };
}

const matches = [
  match("semi-1", 1, 1, "p1", "p4", "p1"),
  match("semi-2", 1, 2, "p2", "p3", "p3"),
  match("final", 2, 1, "p1", "p3", null),
  match("terceiro", 2, 2, "p4", "p2", null, { thirdPlace: true }),
];

const games: GamePoolRow[] = ["Mortal Kombat 11", "SpeedRunners", "Jogo da produção"].map((name, index) => ({
  id: `g${index + 1}`,
  tournament_id: tournament.id,
  game_ref_id: null,
  name,
  category: null,
  mode_config: {},
}));

describe("relatório com chave eliminatória", () => {
  it("leva para o PDF os confrontos, cabeças de chave e disputa de terceiro", () => {
    const data = buildReportData(tournament, [stage], players, matches, []);
    const reportStage = data.stages[0];

    expect(reportStage.isElimination).toBe(true);
    expect(reportStage.matches[0]).toMatchObject({
      participantA: "Ana",
      participantB: "Davi",
      participantASeed: 1,
      participantBSeed: 4,
      section: "winners",
      scoreHome: 2,
      scoreAway: 1,
    });
    expect(reportStage.matches.find((item) => item.isThirdPlace)).toMatchObject({
      participantA: "Davi",
      participantB: "Bia",
    });
  });

  it("renderiza a chave como um PDF válido", async () => {
    const data = buildReportData(tournament, [stage], players, matches, []);
    const pixel =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const buffer = await renderToBuffer(
      <TournamentReport data={data} logoSrc={pixel} symbolSrc={pixel} />
    );

    expect(buffer.subarray(0, 4).toString()).toBe("%PDF");
    expect(buffer.length).toBeGreaterThan(2_000);
  });

  it("inclui partida única, escolhas dos participantes e desempate", () => {
    const withChosenGames: MatchRow[] = matches.map((item, index) => index === 0
      ? {
          ...item,
          score_details: [
            { label: "Jogo 1", home: 0, away: 3, gameId: "g1", gameSelectionMethod: "home" },
            { label: "Jogo 2", home: 1, away: 2, gameId: "g2", gameSelectionMethod: "away" },
            { label: "Desempate", home: 2, away: 1, gameId: "g3", gameSelectionMethod: "organizer" },
          ],
        }
      : index === 1 ? { ...item, game_id: "g1" } : item);

    const data = buildReportData(tournament, [stage], players, withChosenGames, games);
    expect(data.stages[0].matches[0].game).toBe(
      "Jogo 1: Mortal Kombat 11\nJogo 2: SpeedRunners\nDesempate: Jogo da produção"
    );
    expect(data.stages[0].matches[1].game).toBe("Mortal Kombat 11");
    expect(data.stats.mostUsedGame).toBe("Mortal Kombat 11");
  });
});
