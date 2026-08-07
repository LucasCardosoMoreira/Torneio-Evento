"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge, EmptyState, inputClass } from "@/components/ui";
import type { PersonRow } from "@/lib/supabase/types";

export function PlayerSelector({
  people,
  selectedIds,
  onChange,
  loading = false,
}: {
  people: PersonRow[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
}) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const filtered = useMemo(() => {
    const query = deferredSearch.trim().toLocaleLowerCase("pt-BR");
    if (!query) return people;
    return people.filter((person) =>
      [person.name, person.nickname ?? ""].some((value) =>
        value.toLocaleLowerCase("pt-BR").includes(query)
      )
    );
  }, [deferredSearch, people]);

  function toggle(id: string) {
    onChange(selected.has(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  }

  if (loading) {
    return (
      <div className="space-y-2" role="status" aria-label="Carregando jogadores">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-16 animate-pulse rounded-xl bg-surface-secondary" />
        ))}
      </div>
    );
  }

  if (people.length === 0) {
    return (
      <EmptyState
        title="Nenhum jogador disponível"
        description="Cadastre jogadores no catálogo e volte para montar o torneio."
      />
    );
  }

  return (
    <div>
      <div className="sticky top-[73px] z-10 -mx-1 rounded-xl border border-border-default bg-background-primary/95 p-3 backdrop-blur sm:top-[65px]">
        <label className="sr-only" htmlFor="buscar-jogador-do-torneio">
          Buscar jogador
        </label>
        <input
          id="buscar-jogador-do-torneio"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar jogador"
          className={inputClass}
          autoComplete="off"
        />
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-text-primary">
            {selectedIds.length} {selectedIds.length === 1 ? "participante selecionado" : "participantes selecionados"}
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
        {filtered.map((person) => {
          const checked = selected.has(person.id);
          return (
            <li key={person.id} className="[content-visibility:auto] [contain-intrinsic-size:64px]">
              <label
                className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition ${
                  checked
                    ? "border-brand-cyan bg-brand-cyan/10"
                    : "border-border-default bg-surface-primary active:bg-surface-secondary"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(person.id)}
                  className="h-5 w-5 shrink-0 accent-brand-cyan"
                />
                <Avatar name={person.name} avatarPath={person.avatar_path} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-text-primary">
                    {person.name}
                  </span>
                  {person.nickname && (
                    <span className="block truncate text-xs text-text-muted">“{person.nickname}”</span>
                  )}
                </span>
                {checked && <Badge tone="cyan">Selecionado</Badge>}
              </label>
            </li>
          );
        })}
      </ul>

      {filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-text-muted">
          Nenhum jogador encontrado para “{search}”.
        </p>
      )}
    </div>
  );
}
