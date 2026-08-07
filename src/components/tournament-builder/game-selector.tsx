"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Badge, EmptyState, inputClass } from "@/components/ui";
import type { GameRow } from "@/lib/supabase/types";

export function GameSelector({
  games,
  selectedIds,
  onChange,
  loading = false,
}: {
  games: GameRow[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
}) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [platform, setPlatform] = useState("");
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const platforms = useMemo(
    () => [...new Set(games.map((game) => game.platform).filter((value): value is string => Boolean(value)))].sort(),
    [games]
  );
  const filtered = useMemo(() => {
    const query = deferredSearch.trim().toLocaleLowerCase("pt-BR");
    return games.filter((game) => {
      const matchesQuery =
        !query ||
        [game.name, game.category ?? "", game.platform ?? ""].some((value) =>
          value.toLocaleLowerCase("pt-BR").includes(query)
        );
      return matchesQuery && (!platform || game.platform === platform);
    });
  }, [deferredSearch, games, platform]);

  function toggle(id: string) {
    onChange(selected.has(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  }

  if (loading) {
    return (
      <div className="space-y-2" role="status" aria-label="Carregando jogos">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-20 animate-pulse rounded-xl bg-surface-secondary" />
        ))}
      </div>
    );
  }

  if (games.length === 0) {
    return (
      <EmptyState
        title="Nenhum jogo disponível"
        description="Cadastre jogos no catálogo e volte para montar o torneio."
      />
    );
  }

  return (
    <div>
      <div className="sticky top-[73px] z-10 -mx-1 rounded-xl border border-border-default bg-background-primary/95 p-3 backdrop-blur sm:top-[65px]">
        <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
          <label className="sr-only" htmlFor="buscar-jogo-do-torneio">
            Buscar jogo
          </label>
          <input
            id="buscar-jogo-do-torneio"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar jogo"
            className={inputClass}
            autoComplete="off"
          />
          <label className="sr-only" htmlFor="filtrar-plataforma-do-torneio">
            Filtrar por plataforma
          </label>
          <select
            id="filtrar-plataforma-do-torneio"
            value={platform}
            onChange={(event) => setPlatform(event.target.value)}
            className={inputClass}
          >
            <option value="">Todas as plataformas</option>
            {platforms.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-text-primary">
            {selectedIds.length} {selectedIds.length === 1 ? "jogo selecionado" : "jogos selecionados"}
          </p>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="min-h-11 rounded-lg px-2 text-xs font-semibold text-text-muted"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      <ul className="mt-3 space-y-2">
        {filtered.map((game) => {
          const checked = selected.has(game.id);
          return (
            <li key={game.id} className="[content-visibility:auto] [contain-intrinsic-size:80px]">
              <label
                className={`flex min-h-20 cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition ${
                  checked
                    ? "border-brand-cyan bg-brand-cyan/10"
                    : "border-border-default bg-surface-primary active:bg-surface-secondary"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(game.id)}
                  className="h-5 w-5 shrink-0 accent-brand-cyan"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-text-primary">
                    {game.name}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    {game.platform && <Badge tone="neutral">{game.platform}</Badge>}
                    {game.category && <Badge tone="purple">{game.category}</Badge>}
                    <Badge tone="cyan">
                      {game.min_participants}–{game.max_participants ?? "∞"} jogadores
                    </Badge>
                  </span>
                </span>
                {checked && <span className="text-lg text-brand-cyan" aria-hidden="true">✓</span>}
              </label>
            </li>
          );
        })}
      </ul>

      {filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-text-muted">
          Nenhum jogo encontrado com esses filtros.
        </p>
      )}
    </div>
  );
}
