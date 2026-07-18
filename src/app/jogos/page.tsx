"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, EmptyState, PageLoading, PageTitle, inputClass } from "@/components/ui";
import type { GameRow } from "@/lib/supabase/types";
import { LIMITS } from "@/lib/limits";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { checkGameDeletion, deleteGame, describeTournaments, type DeletionCheck } from "@/lib/deletion";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { OrganizerRequired } from "@/components/organizer/organizer-required";
import { hasRegistryNameConflict, registryMutationMode } from "@/lib/registries/editing";

export default function GlobalGamesPage() {
  const { organizer } = useOrganizer();
  const [games, setGames] = useState<GameRow[] | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [platform, setPlatform] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<{ game: GameRow; check: DeletionCheck | null } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("games").select("*").order("name");
    setGames(data ?? []);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase.channel("global-games").on(
      "postgres_changes", { event: "*", schema: "public", table: "games" }, load
    ).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  async function addGame(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    if (hasRegistryNameConflict(games, trimmed, editingId)) {
      setError(`"${trimmed}" já está cadastrado.`);
      return;
    }

    const values = {
      name: trimmed,
      category: category.trim() || null,
      platform: platform.trim() || null,
      updated_at: new Date().toISOString(),
    };

    setSaving(true);
    setError("");
    try {
      if (registryMutationMode(editingId) === "update" && editingId) {
        const { data: updatedGame, error: updateError } = await supabase
          .from("games")
          .update(values)
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (updateError) {
          setError(`Não foi possível atualizar o jogo: ${updateError.message}`);
          return;
        }
        if (!updatedGame) {
          setError("O jogo original não foi encontrado. Atualize a página e tente novamente.");
          return;
        }
      } else {
        const { error: insertError } = await supabase.from("games").insert(values);
        if (insertError) {
          setError(`Não foi possível cadastrar o jogo: ${insertError.message}`);
          return;
        }
      }

      resetForm();
      await load();
    } finally {
      setSaving(false);
    }
  }

  function resetForm() {
    setName("");
    setCategory("");
    setPlatform("");
    setEditingId(null);
    setError("");
  }

  function startEdit(game: GameRow) {
    setEditingId(game.id);
    setName(game.name);
    setCategory(game.category ?? "");
    setPlatform(game.platform ?? "");
    setError("");
  }

  async function toggleActive(game: GameRow) {
    const { error: updateError } = await supabase.from("games")
      .update({ is_active: !game.is_active, updated_at: new Date().toISOString() })
      .eq("id", game.id);
    if (updateError) setError(updateError.message);
    else load();
  }

  /** Abre o modal já sabendo o impacto real (quais torneios usam o jogo). */
  async function askDelete(game: GameRow) {
    setDeleting({ game, check: null });
    const check = await checkGameDeletion(game.id);
    setDeleting({ game, check });
  }

  async function confirmDelete() {
    if (!deleting?.game) return;
    setRemoving(true);
    setError("");
    try {
      await deleteGame(deleting.game.id);
      setDeleting(null);
      load();
    } catch {
      setError("Não foi possível excluir o jogo. Tente novamente.");
    } finally {
      setRemoving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!games) return [];
    if (!q) return games;
    return games.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.category ?? "").toLowerCase().includes(q) ||
        (g.platform ?? "").toLowerCase().includes(q)
    );
  }, [games, search]);

  if (games === null) return <PageLoading />;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Cadastre uma vez e reutilize em todos os torneios.">Jogos</PageTitle>

      {organizer ? <Card className="mt-6">
        <form onSubmit={addGame} className="flex flex-col gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.gameName}
            placeholder="Nome do jogo"
            aria-label="Nome do jogo"
            className={inputClass}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              maxLength={LIMITS.category}
              placeholder="Categoria: Luta, Corrida..."
              aria-label="Categoria do jogo"
              className={inputClass}
            />
            <input
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              maxLength={LIMITS.platform}
              placeholder="Plataforma: Switch, PS5..."
              aria-label="Plataforma do jogo"
              className={inputClass}
            />
          </div>
          <p className="text-xs text-text-muted">
            Todo jogo pode ser usado em partidas individuais, duplas, equipes ou qualquer outra formação.
          </p>
          <Button type="submit" variant="secondary" loading={saving}>
            {editingId ? "Salvar jogo" : "Cadastrar jogo"}
          </Button>
          {editingId && <Button type="button" variant="secondary" disabled={saving} onClick={resetForm}>Cancelar edição</Button>}
        </form>
      </Card> : <OrganizerRequired><span /></OrganizerRequired>}

      {error && (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {games.length > 0 && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, categoria ou plataforma"
          aria-label="Buscar jogo"
          className={`${inputClass} mt-6`}
        />
      )}

      {games.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="Nenhum jogo cadastrado"
            description="Cadastre seus jogos aqui uma vez — depois é só selecioná-los ao montar cada torneio."
          />
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {filtered.map((g) => (
            <li key={g.id}>
              <Card className="flex items-center justify-between gap-3 py-3">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-text-primary">{g.name}</span>
                  {g.category && <Badge tone="cyan">{g.category}</Badge>}
                  {g.platform && <Badge tone="neutral">{g.platform}</Badge>}
                  <Badge tone={g.is_active ? "success" : "neutral"}>{g.is_active ? "Ativo" : "Inativo"}</Badge>
                </span>
                {organizer && <span className="flex flex-wrap justify-end gap-3">
                  <button onClick={() => startEdit(g)} className="text-xs font-medium text-brand-cyan hover:underline">Editar</button>
                  <button onClick={() => toggleActive(g)} className="text-xs font-medium text-text-secondary hover:underline">{g.is_active ? "Desativar" : "Ativar"}</button>
                  <button onClick={() => askDelete(g)} className="text-xs font-medium text-danger hover:underline">Excluir</button>
                </span>}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {filtered.length === 0 && games.length > 0 && (
        <p className="mt-4 text-sm text-text-muted">Nenhum jogo encontrado para “{search}”.</p>
      )}

      {organizer && <ConfirmationDialog
        open={Boolean(deleting)}
        title={`Excluir ${deleting?.game.name ?? ""}?`}
        description={
          deleting?.check
            ? describeTournaments(deleting.check.tournaments)
            : "Verificando em quais torneios este jogo está..."
        }
        impact={deleting?.check?.impact}
        confirmLabel="Excluir jogo"
        loading={removing || !deleting?.check}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />}
    </main>
  );
}
