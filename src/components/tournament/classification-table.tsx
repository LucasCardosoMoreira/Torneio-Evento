"use client";

import { Fragment, useState } from "react";
import { Badge, type BadgeTone } from "@/components/ui";
import { Avatar } from "@/components/ui/avatar";

export type Situation = "classificado" | "repescagem" | "eliminado" | "neutro";

export interface ClassificationRow {
  playerId: string;
  /** Nome real. NUNCA passe um id aqui — a coluna mostra exatamente isto. */
  name: string;
  nickname?: string | null;
  position: number;
  played?: number;
  wins: number;
  draws?: number;
  losses: number;
  points: number;
  goalDiff?: number;
  scoreFor?: number;
  scoreAgainst?: number;
  winRate?: number;
  partners?: number;
  buchholz?: number;
  situation?: Situation;
  /** Caminho da foto no bucket; sem ele a linha mostra as iniciais. */
  avatarPath?: string | null;
  destination?: string;
  /** Faixa visual exibida entre grupos de posições, como nos jogos de futebol. */
  zoneLabel?: string;
  tiebreakReason?: string;
  adjustmentReason?: string;
}

const SITUATION: Record<Situation, { label: string; tone: BadgeTone }> = {
  classificado: { label: "Classificado", tone: "cyan" },
  repescagem: { label: "Repescagem", tone: "purple" },
  eliminado: { label: "Eliminado", tone: "danger" },
  neutro: { label: "—", tone: "neutral" },
};

/** Dourado/prata/bronze só na borda lateral e no número — nunca a linha toda. */
const PODIUM_ACCENT: Record<number, { bar: string; text: string; icon: string }> = {
  1: { bar: "bg-brand-gold", text: "text-brand-gold", icon: "🏆" },
  2: { bar: "bg-slate-400", text: "text-slate-300", icon: "" },
  3: { bar: "bg-amber-700", text: "text-amber-600", icon: "" },
};

function Diff({ value }: { value: number }) {
  return (
    <span className={value > 0 ? "text-success" : value < 0 ? "text-danger" : "text-text-muted"}>
      {value > 0 ? `+${value}` : value}
    </span>
  );
}

/**
 * Tabela de classificação usada por todos os formatos.
 *
 * As colunas variam conforme o formato (saldo só em grupos, Buchholz só no
 * suíço), então cada uma é opcional e some quando nenhuma linha a traz —
 * evita colunas vazias sem significado.
 */
export function ClassificationTable({
  title,
  rows,
  status,
  matchesPlayed,
  isFinal,
  loading,
  error,
  onRetry,
  emptyMessage = "A classificação aparecerá depois que os primeiros resultados forem registrados.",
}: {
  title: string;
  rows: ClassificationRow[];
  status?: string;
  matchesPlayed?: number;
  isFinal?: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  emptyMessage?: string;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);

  const showDiff = rows.some((r) => r.goalDiff !== undefined);
  const showBuchholz = rows.some((r) => r.buchholz !== undefined);
  const showScores = rows.some((r) => r.scoreFor !== undefined || r.scoreAgainst !== undefined);
  const showWinRate = rows.some((r) => r.winRate !== undefined);
  const showPartners = rows.some((r) => r.partners !== undefined);
  const showDraws = rows.some((r) => (r.draws ?? 0) > 0);
  /*
   * A coluna "Situação" só aparece quando a faixa não dá conta do recado.
   *
   * A faixa que separa os blocos já diz tudo o que a coluna dizia — e diz
   * melhor: "CLASSIFICADOS PARA MATA-MATA FINAL" carrega a situação E o
   * destino. Repetir "Classificado" e "Destino: Mata-mata Final" em cada linha
   * era a mesma informação três vezes, e era a coluna mais larga: com ela a
   * tabela não cabia na página e nascia uma barra de rolagem permanente.
   *
   * Hoje nenhum chamador cai neste caso (todos passam a faixa junto com a
   * situação), mas a condição fica: se um dia alguém mandar situação sem
   * faixa, a coluna volta sozinha em vez de a informação sumir calada.
   */
  const showSituation = rows.some((r) => r.situation && r.situation !== "neutro" && !r.zoneLabel);
  const totalColumns = 6 + Number(showDraws) + Number(showDiff) +
    (showScores ? 2 : 0) + Number(showWinRate) + Number(showPartners) +
    Number(showBuchholz) + Number(showSituation);

  return (
    <section className="overflow-hidden rounded-xl border border-border-default bg-surface-primary shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default bg-surface-secondary px-4 py-3">
        <div>
          <h3 className="font-display text-sm font-bold text-text-primary">{title}</h3>
          {matchesPlayed !== undefined && (
            <p className="mt-0.5 text-xs text-text-muted">
              Atualizada após {matchesPlayed} {matchesPlayed === 1 ? "partida" : "partidas"}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isFinal !== undefined && (
            <Badge tone={isFinal ? "success" : "purple"}>
              {isFinal ? "Classificação final" : "Classificação parcial"}
            </Badge>
          )}
          {status && <Badge tone="neutral">{status}</Badge>}
        </div>
      </header>

      {error ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm text-text-secondary">Não foi possível carregar a classificação.</p>
          {onRetry && (
            <button
              onClick={onRetry}
              className="mt-3 text-sm font-semibold text-brand-cyan hover:underline"
            >
              Tentar novamente
            </button>
          )}
        </div>
      ) : loading ? (
        <div className="space-y-2 p-4" role="status" aria-label="Carregando classificação">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded bg-surface-secondary" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-text-muted">{emptyMessage}</p>
      ) : (
        <>
          {/*
            Tabela só a partir de `md`. A página é `max-w-3xl`, então a caixa
            da tabela nunca passa de ~736px por mais largo que seja o monitor;
            abaixo disso a lista expansível é mais confortável do que espremer
            uma dezena de colunas. O `overflow-x-auto` fica como rede de
            segurança, não como plano.
          */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="border-b border-border-default bg-background-tertiary text-left text-xs uppercase tracking-wide text-text-secondary">
                  <th scope="col" className="w-14 px-3 py-2.5 font-semibold">Pos.</th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Jogador</th>
                  <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Partidas">P</th>
                  <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Vitórias">V</th>
                  {showDraws && (
                    <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Empates">E</th>
                  )}
                  <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Derrotas">D</th>
                  {showDiff && (
                    <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Saldo de pontos">Saldo</th>
                  )}
                  {showScores && (
                    <>
                      <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Pontos feitos">PF</th>
                      <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Pontos sofridos">PS</th>
                    </>
                  )}
                  {showWinRate && <th scope="col" className="px-1.5 py-2.5 text-right font-semibold">Aprov.</th>}
                  {showPartners && <th scope="col" className="px-1.5 py-2.5 text-right font-semibold" title="Parceiros diferentes">Parc.</th>}
                  {showBuchholz && (
                    <th
                      scope="col"
                      className="px-1.5 py-2.5 text-right font-semibold"
                      title="Buchholz: soma dos pontos dos adversários enfrentados"
                    >
                      BH
                    </th>
                  )}
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Pontos</th>
                  {showSituation && (
                    <th scope="col" className="px-3 py-2.5 font-semibold">Situação</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, index) => {
                  const podium = PODIUM_ACCENT[r.position];
                  const startsZone = Boolean(r.zoneLabel && r.zoneLabel !== rows[index - 1]?.zoneLabel);
                  return (
                    <Fragment key={r.playerId}>
                      {startsZone && (
                        <tr>
                          <td
                            colSpan={totalColumns}
                            className={`border-y px-3 py-1.5 text-center text-[11px] font-extrabold uppercase tracking-[0.16em] ${
                              r.situation === "repescagem"
                                ? "border-brand-purple/30 bg-brand-purple/10 text-brand-purple"
                                : r.situation === "eliminado"
                                  ? "border-danger/25 bg-danger/5 text-danger"
                                  : "border-brand-cyan/25 bg-brand-cyan/5 text-brand-cyan"
                            }`}
                          >
                            {r.zoneLabel}
                          </td>
                        </tr>
                      )}
                      <tr className="relative border-b border-border-default/60 transition hover:bg-surface-secondary">
                      <th scope="row" className="px-3 py-2.5 text-left font-normal">
                        <span className="flex items-center gap-2">
                          {podium && (
                            <span
                              aria-hidden="true"
                              className={`h-5 w-1 rounded-full ${podium.bar}`}
                            />
                          )}
                          <span
                            className={`tabular font-bold ${podium ? podium.text : "text-text-muted"}`}
                          >
                            {r.position}º
                          </span>
                        </span>
                      </th>
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-2">
                          <Avatar name={r.name} avatarPath={r.avatarPath} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-text-primary">
                              {r.name}
                              {r.position === 1 && (
                                <span className="ml-1" title="Líder">
                                  {PODIUM_ACCENT[1].icon}
                                </span>
                              )}
                            </span>
                            {r.nickname && (
                              <span className="block truncate text-xs text-text-muted">
                                {r.nickname}
                              </span>
                            )}
                            {r.adjustmentReason && (
                              <span className="block text-[11px] text-brand-gold">
                                Ajuste: {r.adjustmentReason}
                              </span>
                            )}
                            {/*
                              A faixa acima já nomeia o destino
                              ("Classificados para Mata-mata Final"). O destino
                              só aparece por aqui quando não há faixa alguma.
                            */}
                            {r.destination && !r.zoneLabel && (
                              <span className="block truncate text-[11px] text-text-muted">
                                Destino: {r.destination}
                              </span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">
                        {r.played ?? r.wins + r.losses + (r.draws ?? 0)}
                      </td>
                      <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">{r.wins}</td>
                      {showDraws && (
                        <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">
                          {r.draws ?? 0}
                        </td>
                      )}
                      <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">{r.losses}</td>
                      {showDiff && (
                        <td className="tabular px-1.5 py-2.5 text-right">
                          <Diff value={r.goalDiff ?? 0} />
                        </td>
                      )}
                      {showScores && (
                        <>
                          <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">{r.scoreFor ?? 0}</td>
                          <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">{r.scoreAgainst ?? 0}</td>
                        </>
                      )}
                      {showWinRate && (
                        <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">{(r.winRate ?? 0).toFixed(1)}%</td>
                      )}
                      {showPartners && (
                        <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">{r.partners ?? 0}</td>
                      )}
                      {showBuchholz && (
                        <td className="tabular px-1.5 py-2.5 text-right text-text-secondary">
                          {r.buchholz ?? 0}
                        </td>
                      )}
                      <td className="tabular px-3 py-2.5 text-right text-base font-extrabold text-text-primary">
                        {r.points}
                      </td>
                      {showSituation && (
                        <td className="px-3 py-2.5">
                          {r.situation && r.situation !== "neutro" && (
                            <Badge tone={SITUATION[r.situation].tone}>
                              {SITUATION[r.situation].label}
                            </Badge>
                          )}
                        </td>
                      )}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* ---------------- Celular: posição, nome e pontos; resto expande ---- */}
          <ul className="divide-y divide-border-default/60 md:hidden">
            {rows.map((r, index) => {
              const podium = PODIUM_ACCENT[r.position];
              const open = expanded === r.playerId;
              const startsZone = Boolean(r.zoneLabel && r.zoneLabel !== rows[index - 1]?.zoneLabel);
              return (
                <Fragment key={r.playerId}>
                  {startsZone && (
                    <li className={`px-4 py-2 text-center text-[10px] font-extrabold uppercase tracking-[0.14em] ${
                      r.situation === "repescagem"
                        ? "bg-brand-purple/10 text-brand-purple"
                        : r.situation === "eliminado"
                          ? "bg-danger/5 text-danger"
                          : "bg-brand-cyan/5 text-brand-cyan"
                    }`}>
                      {r.zoneLabel}
                    </li>
                  )}
                  <li>
                  <button
                    onClick={() => setExpanded(open ? null : r.playerId)}
                    aria-expanded={open}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left"
                  >
                    {podium && (
                      <span aria-hidden="true" className={`h-8 w-1 rounded-full ${podium.bar}`} />
                    )}
                    <span
                      className={`tabular w-8 shrink-0 font-bold ${podium ? podium.text : "text-text-muted"}`}
                    >
                      {r.position}º
                    </span>
                    <Avatar name={r.name} avatarPath={r.avatarPath} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-text-primary">{r.name}</span>
                      {/* A faixa logo acima já diz a situação; o selo só entra sem ela. */}
                      {r.situation && r.situation !== "neutro" && !r.zoneLabel && (
                        <span className="mt-1 inline-block">
                          <Badge tone={SITUATION[r.situation].tone}>
                            {SITUATION[r.situation].label}
                          </Badge>
                        </span>
                      )}
                    </span>
                    <span className="tabular shrink-0 text-right">
                      <span className="block text-base font-extrabold text-text-primary">
                        {r.points}
                      </span>
                      <span className="block text-[10px] text-text-muted">pts</span>
                    </span>
                    <span aria-hidden="true" className="text-text-muted">
                      {open ? "▴" : "▾"}
                    </span>
                  </button>
                  {open && (
                    <div className="bg-background-tertiary px-4 py-3 text-xs text-text-secondary">
                      <p className="tabular">
                        {r.played ?? r.wins + r.losses + (r.draws ?? 0)} partidas · {r.wins} vitórias
                        {showDraws && ` · ${r.draws ?? 0} empates`} · {r.losses} derrotas
                      </p>
                      {(showDiff || showBuchholz) && (
                        <p className="tabular mt-1">
                          {showDiff && (
                            <>
                              Saldo: <Diff value={r.goalDiff ?? 0} />
                            </>
                          )}
                          {showDiff && showBuchholz && " · "}
                          {showBuchholz && `Buchholz: ${r.buchholz ?? 0}`}
                        </p>
                      )}
                      {showScores && <p className="tabular mt-1">Pontos feitos: {r.scoreFor ?? 0} · Pontos sofridos: {r.scoreAgainst ?? 0}</p>}
                      {showWinRate && <p className="tabular mt-1">Aproveitamento: {(r.winRate ?? 0).toFixed(1)}%</p>}
                      {showPartners && <p className="tabular mt-1">Parceiros diferentes: {r.partners ?? 0}</p>}
                      {r.destination && !r.zoneLabel && <p className="mt-1">Destino: {r.destination}</p>}
                      {r.tiebreakReason && <p className="mt-1">Critério aplicado: {r.tiebreakReason}</p>}
                      {r.adjustmentReason && <p className="mt-1">Ajuste: {r.adjustmentReason}</p>}
                    </div>
                  )}
                  </li>
                </Fragment>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
