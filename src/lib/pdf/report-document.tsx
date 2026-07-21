import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";
import { compactEliminationRounds, knockoutRoundLabel } from "../formats/eliminationPresentation";
import type { ReportData } from "./report-data";

const C = {
  ink: "#0B111C",
  body: "#334155",
  muted: "#64748B",
  line: "#CBD5E1",
  cyan: "#0E7490",
  purple: "#6B21A8",
  gold: "#8A6516",
  goldBg: "#FDF6E3",
  success: "#047857",
  successBg: "#ECFDF5",
  panel: "#111827",
  panelSoft: "#1F2937",
  zebra: "#F8FAFC",
};

/**
 * Print-oriented palette: the app is dark, but a report gets printed. Solid
 * dark pages would drink toner and read badly on paper, so the cover carries
 * the dark brand and the inner pages invert to dark-on-white while keeping the
 * brand hues for headings and the gold for the champion.
 */
const s = StyleSheet.create({
  page: {
    paddingTop: 42,
    paddingBottom: 52,
    paddingHorizontal: 42,
    fontSize: 9.5,
    color: C.body,
    backgroundColor: "#FFFFFF",
  },
  coverPage: { backgroundColor: C.ink, padding: 0, color: "#FFFFFF" },
  coverInner: { flex: 1, alignItems: "center", justifyContent: "center", padding: 48 },
  coverLogo: { width: 260, height: 260, marginBottom: 28 },
  coverTournament: { fontSize: 26, fontWeight: 700, textAlign: "center", marginBottom: 10 },
  coverMeta: { fontSize: 11, color: "#CBD5E1", marginBottom: 4 },
  gradientBar: { flexDirection: "row", height: 5, width: "100%" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  headerMark: { flexDirection: "row", alignItems: "center" },
  headerSymbol: { width: 16, height: 16, marginRight: 6 },
  headerName: { fontSize: 10, fontWeight: 700, color: C.ink, letterSpacing: 1 },
  headerTournament: { fontSize: 8, color: C.muted },
  headerRule: { height: 2, flexDirection: "row", marginBottom: 16 },

  h1: { fontSize: 15, fontWeight: 700, color: C.ink, marginBottom: 10 },
  h2: { fontSize: 12, fontWeight: 700, color: C.purple, marginTop: 14, marginBottom: 6 },
  h3: { fontSize: 10, fontWeight: 700, color: C.cyan, marginTop: 8, marginBottom: 4 },
  p: { marginBottom: 3, lineHeight: 1.4 },

  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.line, paddingVertical: 4 },
  rowZebra: { backgroundColor: C.zebra },
  headRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: C.ink, paddingBottom: 3 },
  th: { fontSize: 8, fontWeight: 700, color: C.ink, textTransform: "uppercase" },
  cell: { fontSize: 9 },

  podium: {
    borderWidth: 1,
    borderColor: C.gold,
    backgroundColor: C.goldBg,
    borderRadius: 4,
    padding: 12,
    marginBottom: 14,
  },
  championName: { fontSize: 18, fontWeight: 700, color: C.gold },
  // A foto chega quadrada de 256px; o raio a arredonda e o objectFit evita
  // que um recorte diferente estique o rosto.
  championFoto: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginTop: 6,
    marginBottom: 4,
    objectFit: "cover",
  },
  podiumLinha: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 5 },
  podiumFoto: { width: 18, height: 18, borderRadius: 9, objectFit: "cover" },

  participantes: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  participante: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 0.5,
    borderColor: C.line,
    borderRadius: 10,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  participanteFoto: { width: 14, height: 14, borderRadius: 7, objectFit: "cover" },
  geralFoto: { width: 13, height: 13, borderRadius: 6.5, marginRight: 4, objectFit: "cover" },
  participanteNome: { fontSize: 9, color: C.body },

  // Painel de estatísticas: cards com número em destaque, no lugar da antiga
  // tabela corrida de duas colunas — mais fácil de ler no papel e no celular.
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 4 },
  statCard: {
    width: "31.5%",
    borderWidth: 0.7,
    borderColor: C.line,
    borderRadius: 5,
    backgroundColor: C.zebra,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  statValue: { fontSize: 16, fontWeight: 700, color: C.ink },
  statLabel: {
    fontSize: 6.5,
    color: C.muted,
    fontWeight: 700,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  statHint: { fontSize: 6.5, color: C.muted, marginTop: 1 },
  // Duas colunas lado a lado (jogos mais disputados / ranking de vitórias).
  twoCol: { flexDirection: "row", gap: 14, marginTop: 4 },
  col: { flex: 1, minWidth: 0 },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: "#E2E8F0", marginTop: 3 },
  barFill: { height: 4, borderRadius: 2, backgroundColor: C.cyan },

  bracketHero: {
    backgroundColor: C.panel,
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bracketHeroEyebrow: {
    color: "#94A3B8",
    fontSize: 6.5,
    fontWeight: 700,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  bracketHeroTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: 700 },
  bracketHeroMeta: { color: "#CBD5E1", fontSize: 7.5, marginTop: 2 },
  championPill: {
    borderWidth: 0.8,
    borderColor: "#D6A830",
    backgroundColor: "#3A2C0B",
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 120,
  },
  championPillLabel: {
    color: "#F5C451",
    fontSize: 5.8,
    fontWeight: 700,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  championPillName: { color: "#FFFFFF", fontSize: 10, fontWeight: 700, marginTop: 2 },
  bracketBoard: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "#F8FAFC",
    borderWidth: 0.7,
    borderColor: C.line,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
  },
  bracketRound: { flex: 1, minWidth: 0 },
  bracketRoundHeader: {
    height: 24,
    borderBottomWidth: 0.7,
    borderBottomColor: C.line,
    marginBottom: 4,
    justifyContent: "center",
  },
  bracketRoundNumber: { fontSize: 5.5, color: C.muted, marginBottom: 1 },
  bracketRoundTitle: { fontSize: 7, color: C.cyan, fontWeight: 700, textTransform: "uppercase" },
  bracketSlots: { flexDirection: "column", position: "relative" },
  bracketSlot: { flex: 1, justifyContent: "center", position: "relative" },
  bracketCard: {
    position: "relative",
    zIndex: 2,
    borderWidth: 0.7,
    borderColor: "#94A3B8",
    borderRadius: 3,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  bracketCardDecision: { borderColor: "#B88919", borderWidth: 1 },
  bracketMatchMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#EEF2F7",
    borderBottomWidth: 0.4,
    borderBottomColor: C.line,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  bracketMatchNumber: { color: C.muted, fontSize: 5.2, fontWeight: 700, textTransform: "uppercase" },
  bracketMatchState: { color: C.muted, fontSize: 5.2 },
  bracketParticipant: {
    minHeight: 13,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 3,
    paddingVertical: 2,
  },
  bracketParticipantWinner: { backgroundColor: C.successBg },
  bracketSeed: {
    width: 11,
    height: 9,
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    color: C.muted,
    fontSize: 5.2,
    fontWeight: 700,
    textAlign: "center",
    paddingTop: 1.5,
    marginRight: 3,
  },
  bracketSeedWinner: { backgroundColor: C.success, color: "#FFFFFF" },
  bracketParticipantName: { flex: 1, fontSize: 6.5, color: C.body },
  bracketParticipantNameWinner: { color: C.success, fontWeight: 700 },
  bracketScore: {
    minWidth: 12,
    borderRadius: 2,
    backgroundColor: "#E2E8F0",
    color: C.ink,
    fontSize: 6.5,
    fontWeight: 700,
    textAlign: "center",
    paddingHorizontal: 2,
    paddingVertical: 1,
    marginLeft: 3,
  },
  bracketScoreWinner: { backgroundColor: "#D1FAE5", color: C.success },
  bracketParticipantDivider: { height: 0.4, backgroundColor: C.line, marginHorizontal: 3 },
  bracketGame: {
    borderTopWidth: 0.4,
    borderTopColor: C.line,
    backgroundColor: "#F8FAFC",
    color: C.muted,
    fontSize: 5,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  bracketThirdTitle: { color: C.gold, fontSize: 7, fontWeight: 700, marginBottom: 3 },

  footer: {
    position: "absolute",
    bottom: 24,
    left: 42,
    right: 42,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: C.muted,
    borderTopWidth: 0.5,
    borderTopColor: C.line,
    paddingTop: 6,
  },
});

/** The brand gradient, faked as segments — react-pdf has no gradient fill. */
function GradientBar({ height = 3 }: { height?: number }) {
  const stops = ["#13D7F2", "#168BFF", "#5A20C9", "#842FFF", "#9B27F0"];
  return (
    <View style={[s.gradientBar, { height }]} fixed>
      {stops.map((c) => (
        <View key={c} style={{ flex: 1, backgroundColor: c }} />
      ))}
    </View>
  );
}

function PageFrame({
  tournamentName,
  symbolSrc,
  children,
  orientation = "portrait",
}: {
  tournamentName: string;
  symbolSrc: string;
  children: React.ReactNode;
  orientation?: "portrait" | "landscape";
}) {
  return (
    <Page size="A4" orientation={orientation} style={s.page}>
      <View style={s.header} fixed>
        <View style={s.headerMark}>
          <Image src={symbolSrc} style={s.headerSymbol} />
          <Text style={s.headerName}>EVENTO</Text>
        </View>
        <Text style={s.headerTournament}>{tournamentName}</Text>
      </View>
      <View style={s.headerRule} fixed>
        <GradientBar height={2} />
      </View>

      {children}

      <View style={s.footer} fixed>
        <Text>EVENTO - Jogue. Compita. Conquiste.</Text>
        <Text
          render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
        />
      </View>
    </Page>
  );
}

function StandingsTable({ rows }: { rows: ReportData["stages"][0]["tables"][0]["rows"] }) {
  return (
    <View>
      <View style={s.headRow}>
        <Text style={[s.th, { width: "10%" }]}>#</Text>
        <Text style={[s.th, { width: "50%" }]}>Jogador</Text>
        <Text style={[s.th, { width: "13%", textAlign: "right" }]}>Pts</Text>
        <Text style={[s.th, { width: "9%", textAlign: "right" }]}>V</Text>
        <Text style={[s.th, { width: "9%", textAlign: "right" }]}>D</Text>
        <Text style={[s.th, { width: "9%", textAlign: "right" }]} />
      </View>
      {rows.map((r, i) => (
        <View key={`${r.name}-${i}`} style={[s.row, ...(i % 2 ? [s.rowZebra] : [])]} wrap={false}>
          <Text style={[s.cell, { width: "10%", color: r.position === 1 ? C.gold : C.muted, fontWeight: r.position === 1 ? 700 : 400 }]}>
            {r.position}º
          </Text>
          <Text style={[s.cell, { width: "50%" }]}>{r.name}</Text>
          <Text style={[s.cell, { width: "13%", textAlign: "right", fontWeight: 700 }]}>{r.points}</Text>
          <Text style={[s.cell, { width: "9%", textAlign: "right" }]}>{r.wins}</Text>
          <Text style={[s.cell, { width: "9%", textAlign: "right" }]}>{r.losses}</Text>
          <Text style={[s.cell, { width: "9%", textAlign: "right", color: C.muted, fontSize: 7.5 }]}>
            {r.extra ?? ""}
          </Text>
        </View>
      ))}
    </View>
  );
}

type ReportStage = ReportData["stages"][number];
type ReportMatch = ReportStage["matches"][number];
type PdfBracketSection = NonNullable<ReportMatch["section"]>;

const PDF_SECTIONS: Record<
  PdfBracketSection,
  { label: string; description: string; color: string; line: string }
> = {
  winners: {
    label: "Chave dos vencedores",
    description: "O vencedor de cada confronto avança em direção à decisão.",
    color: C.cyan,
    line: "#67C7D8",
  },
  losers: {
    label: "Chave da repescagem",
    description: "O caminho de recuperação até a grande final.",
    color: C.purple,
    line: "#B794D4",
  },
  grandFinal: {
    label: "Grande final",
    description: "A decisão do campeão do torneio.",
    color: C.gold,
    line: "#D6A830",
  },
};

function PdfParticipant({
  name,
  seed,
  score,
  winner,
  compact,
}: {
  name: string;
  seed: number | null;
  score: number | null;
  winner: boolean;
  compact: boolean;
}) {
  return (
    <View
      style={[
        s.bracketParticipant,
        ...(winner ? [s.bracketParticipantWinner] : []),
        ...(compact ? [{ minHeight: 0, paddingVertical: 1 }] : []),
      ]}
    >
      <Text style={[s.bracketSeed, ...(winner ? [s.bracketSeedWinner] : [])]}>
        {winner ? "V" : seed ?? "-"}
      </Text>
      <Text
        style={[
          s.bracketParticipantName,
          ...(winner ? [s.bracketParticipantNameWinner] : []),
          ...(compact ? [{ fontSize: 5.2 }] : []),
        ]}
      >
        {name}
      </Text>
      <Text style={[s.bracketScore, ...(winner ? [s.bracketScoreWinner] : [])]}>
        {score ?? "-"}
      </Text>
    </View>
  );
}

function PdfMatchCard({
  match,
  decision,
  compact,
  displayPosition,
}: {
  match: ReportMatch;
  decision: boolean;
  compact: boolean;
  displayPosition?: number;
}) {
  const stateLabel = match.isBye
    ? "Folga"
    : match.state === "done"
      ? "Concluída"
      : match.state === "cancelled"
        ? "Cancelada"
        : "Pendente";

  return (
    <View
      style={[s.bracketCard, ...(decision ? [s.bracketCardDecision] : [])]}
      wrap={false}
    >
      <View
        style={[
          s.bracketMatchMeta,
          ...(compact ? [{ paddingVertical: 1, paddingHorizontal: 3 }] : []),
        ]}
      >
        <Text style={s.bracketMatchNumber}>Partida {displayPosition ?? match.position}</Text>
        <Text style={s.bracketMatchState}>{stateLabel}</Text>
      </View>
      <PdfParticipant
        name={match.participantA}
        seed={match.participantASeed}
        score={match.scoreHome}
        winner={Boolean(match.winner && match.winner === match.participantA)}
        compact={compact}
      />
      <View style={s.bracketParticipantDivider} />
      <PdfParticipant
        name={match.participantB}
        seed={match.participantBSeed}
        score={match.scoreAway}
        winner={Boolean(match.winner && match.winner === match.participantB)}
        compact={compact}
      />
      {!compact && (
        <Text style={s.bracketGame}>
          {match.isBye ? "Avanço automático" : match.game ?? "Jogo ainda não definido"}
        </Text>
      )}
    </View>
  );
}

function PdfBracketBoard({
  matches,
  section,
}: {
  matches: ReportMatch[];
  section: PdfBracketSection;
}) {
  const visual = PDF_SECTIONS[section];
  const thirdPlace = matches.find((match) => match.isThirdPlace);
  const mainMatches = matches.filter((match) => !match.isThirdPlace);
  const compactRounds = compactEliminationRounds(
    mainMatches,
    (match) => match.isBye
  );
  const rounds = compactRounds.map((round) => round.round);
  const matchesByRound = compactRounds.map((round) => round.matches);
  const largestRound = Math.max(1, ...matchesByRound.map((items) => items.length));
  const compact = largestRound > 8;
  const slotsHeight = 330;

  return (
    <>
      <View style={[s.bracketBoard, { height: slotsHeight + 46 }]} wrap={false}>
        {matchesByRound.map((roundMatches, roundIndex) => {
          const previousRoundMatches = matchesByRound[roundIndex - 1] ?? [];
          const nextRoundMatches = matchesByRound[roundIndex + 1] ?? [];

          return (
            <View
              key={rounds[roundIndex]}
              style={[
                s.bracketRound,
                ...(roundIndex < matchesByRound.length - 1 ? [{ marginRight: 16 }] : []),
              ]}
            >
              <View style={s.bracketRoundHeader}>
                <Text style={s.bracketRoundNumber}>
                  RODADA {roundIndex + 1} - {roundMatches.length} {roundMatches.length === 1 ? "PARTIDA" : "PARTIDAS"}
                </Text>
                <Text style={[s.bracketRoundTitle, { color: visual.color }]}>
                  {pdfRoundLabel(
                    section,
                    roundIndex,
                    rounds.length,
                    compactRounds[roundIndex].isPreliminary
                  )}
                </Text>
              </View>
              <View style={[s.bracketSlots, { height: slotsHeight }]}> 
                {roundMatches.map((match, matchIndex) => {
                  const nextMatchIndex = findPdfDestinationIndex(match, nextRoundMatches);
                  const hasIncomingConnector = previousRoundMatches.some(
                    (feeder) => findPdfDestinationIndex(feeder, roundMatches) === matchIndex
                  );
                  const sourceCenter = ((matchIndex + 0.5) / roundMatches.length) * slotsHeight;
                  const targetCenter = nextMatchIndex >= 0
                    ? ((nextMatchIndex + 0.5) / nextRoundMatches.length) * slotsHeight
                    : sourceCenter;
                  const connectorOffset = targetCenter - sourceCenter;
                  const sourceCenterInsideSlot = slotsHeight / roundMatches.length / 2;

                  return (
                    <View key={`${match.round}-${match.position}`} style={s.bracketSlot}>
                      {roundIndex > 0 && hasIncomingConnector && (
                        <View
                          style={{
                            position: "absolute",
                            left: -8,
                            top: "50%",
                            width: 8,
                            height: 0.7,
                            backgroundColor: visual.line,
                          }}
                        />
                      )}
                      <PdfMatchCard
                        match={match}
                        decision={roundIndex === rounds.length - 1}
                        compact={compact}
                        displayPosition={matchIndex + 1}
                      />
                      {nextMatchIndex >= 0 && (
                        <>
                          <View
                            style={{
                              position: "absolute",
                              right: -8,
                              top: "50%",
                              width: 8,
                              height: 0.7,
                              backgroundColor: visual.line,
                            }}
                          />
                          {Math.abs(connectorOffset) > 0.5 && (
                            <View
                              style={{
                                position: "absolute",
                                right: -8,
                                top: sourceCenterInsideSlot + Math.min(0, connectorOffset),
                                width: 0.7,
                                height: Math.abs(connectorOffset),
                                backgroundColor: visual.line,
                              }}
                            />
                          )}
                        </>
                      )}
                    </View>
                  );
                })}
                {thirdPlace && roundIndex === matchesByRound.length - 1 && (
                  <View
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      borderLeftWidth: 3,
                      borderLeftColor: "#D6A830",
                      paddingLeft: 6,
                    }}
                    wrap={false}
                  >
                    <Text style={s.bracketThirdTitle}>DISPUTA DE TERCEIRO LUGAR</Text>
                    <PdfMatchCard match={thirdPlace} decision compact={false} />
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>

    </>
  );
}

function EliminationStagePages({
  stage,
  stageIndex,
  tournamentName,
  symbolSrc,
}: {
  stage: ReportStage;
  stageIndex: number;
  tournamentName: string;
  symbolSrc: string;
}) {
  const sections = (["winners", "losers", "grandFinal"] as const).filter((section) =>
    stage.matches.some((match) => match.section === section)
  );

  return (
    <>
      {sections.map((section) => {
        const sectionMatches = stage.matches.filter((match) => match.section === section);
        const mainMatches = sectionMatches.filter((match) => !match.isThirdPlace);
        const decisiveMatch = [...mainMatches]
          .sort((a, b) => b.round - a.round || b.position - a.position)
          .find(
            (match) =>
              match.participantA !== "Aguardando definição" &&
              match.participantB !== "Aguardando definição"
          );
        const showChampion = section === "grandFinal" || sections.length === 1;

        return (
          <PageFrame
            key={section}
            tournamentName={tournamentName}
            symbolSrc={symbolSrc}
            orientation="landscape"
          >
            <View style={s.bracketHero} wrap={false}>
              <View>
                <Text style={s.bracketHeroEyebrow}>
                  {stageIndex + 1}ª FASE - {stage.formatLabel} - {stage.status}
                </Text>
                <Text style={s.bracketHeroTitle}>{stage.name}</Text>
                <Text style={s.bracketHeroMeta}>
                  {PDF_SECTIONS[section].label} - {PDF_SECTIONS[section].description}
                </Text>
                <Text style={[s.bracketHeroMeta, { fontSize: 6.3 }]}> 
                  V indica o vencedor; os números indicam os cabeças de chave.
                </Text>
              </View>
              {showChampion && decisiveMatch?.state === "done" && decisiveMatch.winner && (
                <View style={s.championPill}>
                  <Text style={s.championPillLabel}>Campeão</Text>
                  <Text style={s.championPillName}>{decisiveMatch.winner}</Text>
                </View>
              )}
            </View>
            <PdfBracketBoard matches={sectionMatches} section={section} />
          </PageFrame>
        );
      })}
      {stage.matches.some((match) => match.game) && (
        <PageFrame tournamentName={tournamentName} symbolSrc={symbolSrc}>
          <Text style={s.h1}>Jogos das partidas - {stage.name}</Text>
          <Text style={[s.p, { color: C.muted }]}>As escolhas são exibidas na ordem em que foram disputadas.</Text>
          <View style={[s.headRow, { marginTop: 8 }]}>
            <Text style={[s.th, { width: "8%" }]}>Rod.</Text>
            <Text style={[s.th, { width: "38%" }]}>Confronto</Text>
            <Text style={[s.th, { width: "38%" }]}>Jogos escolhidos</Text>
            <Text style={[s.th, { width: "16%" }]}>Placar</Text>
          </View>
          {stage.matches.filter((match) => match.game).map((match, index) => (
            <View
              key={match.externalId}
              style={[s.row, ...(index % 2 ? [s.rowZebra] : [])]}
              wrap={false}
            >
              <Text style={[s.cell, { width: "8%", color: C.muted }]}>{match.round}</Text>
              <Text style={[s.cell, { width: "38%" }]}>{match.label}</Text>
              <Text style={[s.cell, { width: "38%", color: C.muted, lineHeight: 1.3 }]}>
                {match.game}
              </Text>
              <Text style={[s.cell, { width: "16%", fontWeight: 700 }]}>{match.score ?? "-"}</Text>
            </View>
          ))}
        </PageFrame>
      )}
    </>
  );
}

function StandardStagePage({
  stage,
  stageIndex,
  tournamentName,
  symbolSrc,
}: {
  stage: ReportStage;
  stageIndex: number;
  tournamentName: string;
  symbolSrc: string;
}) {
  return (
    <PageFrame tournamentName={tournamentName} symbolSrc={symbolSrc}>
      <Text style={s.h1}>
        {stageIndex + 1}ª fase - {stage.name}
      </Text>
      <Text style={[s.p, { color: C.muted }]}>
        Formato: {stage.formatLabel} - {stage.status}
      </Text>

      {stage.tables.map((table) => (
        <View key={table.title} style={{ marginTop: 10 }}>
          <Text style={s.h3}>{table.title}</Text>
          <StandingsTable rows={table.rows} />
        </View>
      ))}

      <Text style={s.h2}>Partidas</Text>
      <View style={s.headRow}>
        <Text style={[s.th, { width: "8%" }]}>Rod.</Text>
        <Text style={[s.th, { width: "34%" }]}>Confronto</Text>
        <Text style={[s.th, { width: "28%" }]}>Jogos</Text>
        <Text style={[s.th, { width: "10%" }]}>Placar</Text>
        <Text style={[s.th, { width: "20%" }]}>Vencedor</Text>
      </View>
      {stage.matches.map((match, index) => (
        <View key={index} style={[s.row, ...(index % 2 ? [s.rowZebra] : [])]} wrap={false}>
          <Text style={[s.cell, { width: "8%", color: C.muted }]}>{match.round}</Text>
          <Text style={[s.cell, { width: "34%" }]}>
            {match.group ? `[${match.group}] ` : ""}
            {match.label}
          </Text>
          <Text style={[s.cell, { width: "28%", color: C.muted, lineHeight: 1.25 }]}>{match.game ?? "-"}</Text>
          <Text style={[s.cell, { width: "10%", fontWeight: 700 }]}>{match.score ?? "-"}</Text>
          <Text style={[s.cell, { width: "20%", color: match.winner ? C.ink : C.muted }]}>
            {match.winner ?? "pendente"}
          </Text>
        </View>
      ))}
      {stage.matches.length === 0 && <Text style={[s.p, { color: C.muted }]}>Fase ainda não gerada.</Text>}
    </PageFrame>
  );
}

function pdfRoundLabel(
  section: PdfBracketSection,
  index: number,
  total: number,
  isPreliminary: boolean
): string {
  if (section === "grandFinal") return index === 0 ? "Grande final" : "Partida decisiva";
  if (section === "losers") return `Repescagem ${index + 1}`;
  return knockoutRoundLabel(index, total, isPreliminary);
}

function findPdfDestinationIndex(match: ReportMatch, nextRoundMatches: ReportMatch[]): number {
  if (nextRoundMatches.length === 0) return -1;
  if (match.nextMatchId) {
    return nextRoundMatches.findIndex((candidate) => candidate.externalId === match.nextMatchId);
  }
  return nextRoundMatches.findIndex(
    (candidate) => candidate.position === Math.ceil(match.position / 2)
  );
}

export function TournamentReport({
  data,
  logoSrc,
  symbolSrc,
}: {
  data: ReportData;
  logoSrc: string;
  symbolSrc: string;
}) {
  return (
    <Document
      title={`Relatório - ${data.tournamentName}`}
      author="EVENTO"
      subject="Relatório de torneio"
    >
      {/* Cover: the only page that carries the full dark brand lockup. */}
      <Page size="A4" style={s.coverPage}>
        <GradientBar height={5} />
        <View style={s.coverInner}>
          <Image src={logoSrc} style={s.coverLogo} />
          <Text style={s.coverTournament}>{data.tournamentName}</Text>
          <Text style={s.coverMeta}>Relatório do torneio - {data.status}</Text>
          <Text style={s.coverMeta}>Gerado em {data.generatedAt}</Text>
        </View>
        <GradientBar height={5} />
      </Page>

      <PageFrame tournamentName={data.tournamentName} symbolSrc={symbolSrc}>
        <Text style={s.h1}>Resumo</Text>

        {data.champion && (
          <View style={s.podium} wrap={false}>
            <Text style={{ fontSize: 8, color: C.gold, textTransform: "uppercase", fontWeight: 700 }}>
              Campeão
            </Text>
            {data.championAvatar && (
              <Image src={data.championAvatar} style={s.championFoto} />
            )}
            <Text style={s.championName}>{data.champion}</Text>
            {data.runnerUp && (
              <View style={s.podiumLinha}>
                {data.runnerUpAvatar && <Image src={data.runnerUpAvatar} style={s.podiumFoto} />}
                <Text style={{ color: C.body }}>2º lugar: {data.runnerUp}</Text>
              </View>
            )}
            {data.third && (
              <View style={s.podiumLinha}>
                {data.thirdAvatar && <Image src={data.thirdAvatar} style={s.podiumFoto} />}
                <Text style={{ color: C.body }}>3º lugar: {data.third}</Text>
              </View>
            )}
          </View>
        )}

        {data.overall.length > 0 && (
          <>
            <Text style={s.h2}>
              {data.status === "Concluído"
                ? "Classificação geral do torneio"
                : "Classificação geral do torneio (parcial)"}
            </Text>
            <Text style={[s.p, { marginBottom: 6 }]}>
              Combina todas as fases: quem chegou mais longe fica na frente; entre quem parou na
              mesma fase, vale a classificação daquela fase.
            </Text>
            {data.overall.map((linha, i) => (
              <View
                key={linha.position}
                style={[s.row, { alignItems: "center" }, ...(i % 2 ? [s.rowZebra] : [])]}
                wrap={false}
              >
                <Text style={[s.cell, { width: 28, fontWeight: 700, color: i === 0 ? C.gold : C.ink }]}>
                  {linha.position}º
                </Text>
                {linha.avatar && <Image src={linha.avatar} style={s.geralFoto} />}
                <Text style={[s.cell, { flex: 1, fontWeight: i === 0 ? 700 : 400 }]}>
                  {linha.name}
                </Text>
                <Text style={[s.cell, { width: "38%", color: C.muted, textAlign: "right" }]}>
                  {i === 0 && data.status === "Concluído" ? "Campeão" : `Chegou até: ${linha.stageName}`}
                </Text>
              </View>
            ))}
          </>
        )}

        <Text style={s.h2}>Estatísticas</Text>
        <View style={s.statGrid}>
          {[
            { value: String(data.stats.playedMatches), label: "Partidas disputadas", hint: `de ${data.stats.totalMatches} no total` },
            { value: String(data.stats.totalGamesPlayed), label: "Jogos disputados", hint: `${data.stats.distinctGamesPlayed} títulos diferentes` },
            { value: String(data.stats.totalPlayers), label: "Jogadores", hint: `${data.stats.totalStages} ${data.stats.totalStages === 1 ? "fase" : "fases"}` },
            { value: String(data.stats.decidedMatches), label: "Decididas na quadra", hint: "com vencedor definido" },
            { value: String(data.stats.draws), label: "Empates", hint: `${data.stats.walkovers} por W.O.` },
            { value: String(data.stats.totalPoints), label: "Pontos marcados", hint: data.stats.biggestScore ? `maior placar ${data.stats.biggestScore}` : "no torneio" },
          ].map((stat) => (
            <View key={stat.label} style={s.statCard} wrap={false}>
              <Text style={s.statValue}>{stat.value}</Text>
              <Text style={s.statLabel}>{stat.label}</Text>
              <Text style={s.statHint}>{stat.hint}</Text>
            </View>
          ))}
        </View>

        {data.playerStats.length > 0 && (
          <>
            <Text style={s.h2}>Estatísticas por jogador — todas as fases</Text>
            <Text style={[s.p, { marginBottom: 6 }]}>
              Cada jogador somando o que fez em todas as fases do torneio: duplas creditam os dois integrantes.
            </Text>
            <View style={s.headRow}>
              <Text style={[s.th, { width: "7%" }]}>#</Text>
              <Text style={[s.th, { width: "31%" }]}>Jogador</Text>
              <Text style={[s.th, { width: "8%", textAlign: "right" }]}>J</Text>
              <Text style={[s.th, { width: "8%", textAlign: "right" }]}>V</Text>
              <Text style={[s.th, { width: "8%", textAlign: "right" }]}>E</Text>
              <Text style={[s.th, { width: "8%", textAlign: "right" }]}>D</Text>
              <Text style={[s.th, { width: "10%", textAlign: "right" }]}>PF</Text>
              <Text style={[s.th, { width: "10%", textAlign: "right" }]}>PC</Text>
              <Text style={[s.th, { width: "10%", textAlign: "right" }]}>SG</Text>
            </View>
            {data.playerStats.map((row, i) => (
              <View
                key={`${row.name}-${i}`}
                style={[s.row, { alignItems: "center" }, ...(i % 2 ? [s.rowZebra] : [])]}
                wrap={false}
              >
                <Text style={[s.cell, { width: "7%", color: i === 0 ? C.gold : C.muted, fontWeight: i === 0 ? 700 : 400 }]}>
                  {i + 1}º
                </Text>
                <View style={{ width: "31%", flexDirection: "row", alignItems: "center" }}>
                  {row.avatar && <Image src={row.avatar} style={s.geralFoto} />}
                  <Text style={[s.cell, { fontWeight: i === 0 ? 700 : 400 }]}>{row.name}</Text>
                </View>
                <Text style={[s.cell, { width: "8%", textAlign: "right" }]}>{row.matches}</Text>
                <Text style={[s.cell, { width: "8%", textAlign: "right", fontWeight: 700, color: C.success }]}>{row.wins}</Text>
                <Text style={[s.cell, { width: "8%", textAlign: "right", color: C.muted }]}>{row.draws}</Text>
                <Text style={[s.cell, { width: "8%", textAlign: "right", color: C.muted }]}>{row.losses}</Text>
                <Text style={[s.cell, { width: "10%", textAlign: "right" }]}>{row.pointsFor}</Text>
                <Text style={[s.cell, { width: "10%", textAlign: "right" }]}>{row.pointsAgainst}</Text>
                <Text style={[s.cell, { width: "10%", textAlign: "right", fontWeight: 700 }]}>
                  {row.diff > 0 ? "+" : ""}{row.diff}
                </Text>
              </View>
            ))}
            <Text style={[s.statHint, { marginTop: 4 }]}>
              J = jogos · V = vitórias · E = empates · D = derrotas · PF = pontos a favor · PC = pontos contra · SG = saldo
            </Text>
          </>
        )}

        {data.gameUsage.length > 0 && (
          <>
            <Text style={s.h3}>
              Jogos disputados ({data.gameUsage.length}) — {data.stats.totalGamesPlayed} no total
            </Text>
            {data.gameUsage.map((jogo) => {
              const max = data.gameUsage[0]?.count || 1;
              return (
                <View key={jogo.name} style={{ marginBottom: 5 }} wrap={false}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={[s.cell, { flex: 1, marginRight: 6 }]}>{jogo.name}</Text>
                    <Text style={[s.cell, { fontWeight: 700 }]}>
                      {jogo.count}{jogo.count === 1 ? " partida" : " partidas"}
                    </Text>
                  </View>
                  <View style={s.barTrack}>
                    <View style={[s.barFill, { width: `${Math.round((jogo.count / max) * 100)}%` }]} />
                  </View>
                </View>
              );
            })}
          </>
        )}

        <Text style={s.h2}>Participantes ({data.players.length})</Text>
        {data.players.length === 0 ? (
          <Text style={s.p}>-</Text>
        ) : (
          <View style={s.participantes}>
            {data.players.map((player, i) => (
              <View key={`${player.name}-${i}`} style={s.participante} wrap={false}>
                {player.avatar && <Image src={player.avatar} style={s.participanteFoto} />}
                <Text style={s.participanteNome}>{player.name}</Text>
              </View>
            ))}
          </View>
        )}

        <Text style={s.h2}>Jogos ({data.games.length})</Text>
        <Text style={s.p}>{data.games.join(" - ") || "-"}</Text>
      </PageFrame>

      {data.stages.map((stage, index) =>
        stage.isElimination ? (
          <EliminationStagePages
            key={stage.name}
            stage={stage}
            stageIndex={index}
            tournamentName={data.tournamentName}
            symbolSrc={symbolSrc}
          />
        ) : (
          <StandardStagePage
            key={stage.name}
            stage={stage}
            stageIndex={index}
            tournamentName={data.tournamentName}
            symbolSrc={symbolSrc}
          />
        )
      )}
    </Document>
  );
}
