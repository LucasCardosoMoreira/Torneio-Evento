"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import { Button, ButtonLink } from "@/components/ui/button";
import { Alert, Badge, Card, PageLoading, PageTitle, inputClass } from "@/components/ui";
import type { GamePoolRow, GameRow, StageRow, TournamentRow } from "@/lib/supabase/types";
import { LIMITS } from "@/lib/limits";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { OrganizerRequired } from "@/components/organizer/organizer-required";

export default function TournamentGamesPage() {
  const { id } = useParams<{ id: string }>();
  const { organizer } = useOrganizer();

  const [tournament, setTournament] = useState<TournamentRow | null>(null);
  const [allGames, setAllGames] = useState<GameRow[]>([]);
  const [selected, setSelected] = useState<GamePoolRow[]>([]);
  const [stages, setStages] = useState<StageRow[]>([]);
  const [search, setSearch] = useState("");
  const [quickName, setQuickName] = useState("");
  const [error, setError] = useState("");
  const [bulkSelectionBusy, setBulkSelectionBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ data: t }, { data: g }, { data: pool }, { data: stageRows }] = await Promise.all([
      supabase.from("tournaments").select("*").eq("id", id).single(),
      supabase.from("games").select("*").eq("is_active", true).order("name"),
      supabase.from("game_pool").select("*").eq("tournament_id", id),
      supabase.from("stages").select("*").eq("tournament_id", id).order("position"),
    ]);
    setTournament(t);
    setAllGames(g ?? []);
    setSelected(pool ?? []);
    setStages(stageRows ?? []);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`jogos-torneio-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_pool", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "stages", filter: `tournament_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "games" }, load)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load]);

  const selectedRefIds = useMemo(
    () => new Set(selected.map((s) => s.game_ref_id).filter(Boolean)),
    [selected]
  );

  async function toggleGame(game: GameRow) {
    if (!organizer) return;
    const existing = selected.find((s) => s.game_ref_id === game.id);
    if (existing) {
      await supabase.from("game_pool").delete().eq("id", existing.id);
    } else {
      // O nome/categoria são copiados para o torneio: se o jogo global for
      // renomeado depois, o histórico deste torneio continua fiel ao que foi
      // realmente disputado.
      const { error: insertError } = await supabase.from("game_pool").insert({
        tournament_id: id,
        game_ref_id: game.id,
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
      });
      if (insertError) {
        setError("Não foi possível adicionar o jogo. Tente novamente.");
        return;
      }
    }
    load();
  }

  async function setAllGamesSelection(shouldSelect: boolean) {
    if (!organizer || bulkSelectionBusy) return;
    setBulkSelectionBusy(true);
    setError("");
    try {
      if (shouldSelect) {
        const { data: currentRows, error: lookupError } = await supabase
          .from("game_pool")
          .select("game_ref_id")
          .eq("tournament_id", id);
        if (lookupError) throw lookupError;

        const currentGameIds = new Set(
          (currentRows ?? []).map((row) => row.game_ref_id).filter(Boolean)
        );
        const rows = allGames
          .filter((game) => !currentGameIds.has(game.id))
          .map((game) => ({
            tournament_id: id,
            game_ref_id: game.id,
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
          }));
        if (rows.length > 0) {
          const { error: insertError } = await supabase.from("game_pool").insert(rows);
          if (insertError) throw insertError;
        }
      } else {
        const { error: deleteError } = await supabase
          .from("game_pool")
          .delete()
          .eq("tournament_id", id);
        if (deleteError) throw deleteError;
      }
      await load();
    } catch {
      setError(shouldSelect
        ? "Não foi possível selecionar todos os jogos. Tente novamente."
        : "Não foi possível desmarcar todos os jogos. Tente novamente.");
    } finally {
      setBulkSelectionBusy(false);
    }
  }

  async function updatePoolConfig(pool: GamePoolRow, patch: Record<string, unknown>) {
    if (!organizer) return;
    const { error: updateError } = await supabase.from("game_pool").update({
      mode_config: { ...(pool.mode_config ?? {}), ...patch },
    }).eq("id", pool.id);
    if (updateError) setError(updateError.message);
    else load();
  }

  /** Cadastra no catálogo global e já seleciona para este torneio. */
  async function quickCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;

    const existing = allGames.find((g) => g.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setError(`"${trimmed}" já está no catálogo — é só marcar na lista.`);
      setQuickName("");
      return;
    }

    const { data: created, error: createError } = await supabase
      .from("games")
      .insert({ name: trimmed })
      .select()
      .single();
    if (createError || !created) {
      setError("Não foi possível cadastrar o jogo. Tente novamente.");
      return;
    }
    await supabase
      .from("game_pool")
      .insert({
        tournament_id: id,
        game_ref_id: created.id,
        name: created.name,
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
      });
    setQuickName("");
    setError("");
    load();
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allGames;
    return allGames.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.category ?? "").toLowerCase().includes(q) ||
        (g.platform ?? "").toLowerCase().includes(q)
    );
  }, [allGames, search]);

  if (!tournament) return <PageLoading />;

  const locked = tournament.status !== "draft";

  if (locked) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <PageTitle subtitle="Jogos do torneio">{tournament.name}</PageTitle>
        <div className="mt-6">
          <Card>
            <p className="text-sm text-text-secondary">
              O sorteio já foi gerado — a lista de jogos deste torneio está fechada.
            </p>
            <Link
              href={`/torneios/${id}`}
              className="mt-3 inline-block text-sm font-medium text-brand-cyan hover:underline"
            >
              Ver torneio →
            </Link>
          </Card>
        </div>
      </main>
    );
  }

  if (!organizer) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <PageTitle subtitle="Jogos já selecionados">{tournament.name}</PageTitle>
        <Card className="mt-6">
          {selected.length ? selected.map((game) => (
            <p key={game.id} className="py-1 text-sm font-semibold text-text-primary">{game.name}</p>
          )) : <p className="text-sm text-text-muted">Ainda não há jogos selecionados.</p>}
        </Card>
        <OrganizerRequired><span /></OrganizerRequired>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Marque os jogos que poderão ser sorteados ou escolhidos nas partidas deste torneio.">
        {tournament.name}
      </PageTitle>

      <Card className="mt-6">
        <form onSubmit={quickCreate} className="flex gap-2">
          <input
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            maxLength={LIMITS.gameName}
            placeholder="Cadastrar um jogo novo"
            aria-label="Cadastrar um jogo novo"
            className={inputClass}
          />
          <Button type="submit" variant="secondary" disabled={bulkSelectionBusy}>
            Cadastrar
          </Button>
        </form>
        <p className="mt-2 text-xs text-text-muted">
          Jogos cadastrados entram no seu catálogo e ficam disponíveis para os próximos torneios.
        </p>
      </Card>

      {error && (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {allGames.length > 3 && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar jogo"
          aria-label="Buscar jogo"
          className={`${inputClass} mt-6`}
        />
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-text-secondary">
            {selectedRefIds.size} {selectedRefIds.size === 1 ? "jogo selecionado" : "jogos selecionados"}
          </p>
          {search.trim() && (
            <p className="mt-1 text-xs text-text-muted">Os botões aplicam a ação ao catálogo inteiro.</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            variant="primary"
            loading={bulkSelectionBusy}
            disabled={allGames.length === 0 || allGames.every((game) => selectedRefIds.has(game.id))}
            onClick={() => setAllGamesSelection(true)}
          >
            Selecionar todos
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={bulkSelectionBusy || selected.length === 0}
            onClick={() => setAllGamesSelection(false)}
          >
            Desmarcar todos
          </Button>
        </div>
      </div>

      {allGames.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">
          Seu catálogo está vazio. Cadastre um jogo acima, ou vá em{" "}
          <Link href="/jogos" className="font-medium text-brand-cyan hover:underline">
            Jogos
          </Link>{" "}
          para montar a lista.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {filtered.map((g) => {
            const checked = selectedRefIds.has(g.id);
            const pool = selected.find((item) => item.game_ref_id === g.id);
            const mode = (pool?.mode_config ?? {}) as Record<string, unknown>;
            return (
              <li key={g.id}>
                <Card className="py-0">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 py-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleGame(g)}
                      disabled={bulkSelectionBusy}
                      className="h-4 w-4"
                    />
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-text-primary">{g.name}</span>
                      {g.category && <Badge tone="cyan">{g.category}</Badge>}
                      {g.platform && <Badge tone="neutral">{g.platform}</Badge>}
                    </span>
                  </label>
                  {checked && pool && (
                    <div className="border-t border-border-subtle pb-4 pt-3">
                      <p className="text-xs text-text-muted">
                        Disponível para qualquer quantidade e formação de participantes.
                      </p>
                      <div className="mt-3 grid grid-cols-3 gap-3">
                        <label className="text-xs font-semibold text-text-secondary">
                          Peso do sorteio
                          <input
                            type="number"
                            min={0.1}
                            step={0.1}
                            defaultValue={typeof mode.weight === "number" ? mode.weight : 1}
                            onBlur={(event) => updatePoolConfig(pool, { weight: Number(event.target.value) || 1 })}
                            className={`${inputClass} mt-1`}
                          />
                        </label>
                        <label className="text-xs font-semibold text-text-secondary">
                          Prioridade
                          <input
                            type="number"
                            min={0}
                            defaultValue={typeof mode.priority === "number" ? mode.priority : 0}
                            onBlur={(event) => updatePoolConfig(pool, { priority: Number(event.target.value) || 0 })}
                            className={`${inputClass} mt-1`}
                          />
                        </label>
                        <label className="text-xs font-semibold text-text-secondary">
                          Limite de uso
                          <input
                            type="number"
                            min={1}
                            placeholder="Sem limite"
                            defaultValue={typeof mode.usageLimit === "number" ? mode.usageLimit : ""}
                            onBlur={(event) => updatePoolConfig(pool, {
                              usageLimit: event.target.value ? Math.max(1, Number(event.target.value)) : null,
                            })}
                            className={`${inputClass} mt-1`}
                          />
                        </label>
                      </div>
                      <label className="mt-3 block text-xs font-semibold text-text-secondary">
                        Rodadas fixas
                        <input
                          placeholder="Ex.: 1, 3, 5"
                          defaultValue={Array.isArray(mode.fixedRounds) ? mode.fixedRounds.join(", ") : ""}
                          onBlur={(event) => updatePoolConfig(pool, {
                            fixedRounds: event.target.value.split(",")
                              .map((value) => Number(value.trim()))
                              .filter((value) => Number.isInteger(value) && value > 0),
                          })}
                          className={`${inputClass} mt-1`}
                        />
                      </label>
                      <label className="mt-3 block text-xs font-semibold text-text-secondary">
                        Partidas escolhidas manualmente
                        <input
                          placeholder="Códigos separados por vírgula"
                          defaultValue={Array.isArray(mode.manualExternalIds) ? mode.manualExternalIds.join(", ") : ""}
                          onBlur={(event) => updatePoolConfig(pool, {
                            manualExternalIds: event.target.value.split(",").map((value) => value.trim()).filter(Boolean),
                          })}
                          className={`${inputClass} mt-1`}
                        />
                      </label>
                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-text-secondary">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={mode.fixedForStage === true}
                            onChange={(event) => updatePoolConfig(pool, { fixedForStage: event.target.checked })} />
                          Jogo fixo da fase
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={mode.avoidPlayerRepeat === true}
                            onChange={(event) => updatePoolConfig(pool, { avoidPlayerRepeat: event.target.checked })} />
                          Evitar repetição por participante
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={mode.semifinalOnly === true}
                            onChange={(event) => updatePoolConfig(pool, {
                              semifinalOnly: event.target.checked,
                              finalOnly: event.target.checked ? false : mode.finalOnly === true,
                            })} />
                          Exclusivo das semifinais
                        </label>
                        <label className="flex items-center gap-2">
                          <input type="checkbox" checked={mode.finalOnly === true}
                            onChange={(event) => updatePoolConfig(pool, {
                              finalOnly: event.target.checked,
                              semifinalOnly: event.target.checked ? false : mode.semifinalOnly === true,
                            })} />
                          Exclusivo da final
                        </label>
                      </div>
                      {stages.length > 0 && (
                        <fieldset className="mt-4 rounded-lg border border-border-default p-3">
                          <legend className="px-1 text-xs font-semibold text-text-secondary">Fases em que este jogo pode ser usado</legend>
                          <p className="mb-2 text-xs text-text-muted">Sem nenhuma fase marcada, o jogo fica disponível em todas.</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {stages.map((stage) => {
                              const stageIds = Array.isArray(mode.stageIds)
                                ? mode.stageIds.filter((value): value is string => typeof value === "string")
                                : [];
                              return (
                                <label key={stage.id} className="flex items-center gap-2 text-xs text-text-secondary">
                                  <input type="checkbox" checked={stageIds.includes(stage.id)} onChange={(event) => {
                                    const next = event.target.checked
                                      ? [...new Set([...stageIds, stage.id])]
                                      : stageIds.filter((value) => value !== stage.id);
                                    updatePoolConfig(pool, { stageIds: next });
                                  }} />
                                  {stage.position}. {stage.name}
                                </label>
                              );
                            })}
                          </div>
                        </fieldset>
                      )}
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-8">
        <ButtonLink href={`/torneios/${id}/jogadores`} className="w-full">
          Continuar para jogadores
        </ButtonLink>
      </div>
    </main>
  );
}
