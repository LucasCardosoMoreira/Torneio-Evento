"use client";

import { useId, useState } from "react";

/**
 * Bloco recolhível para configuração avançada.
 *
 * O construtor de fases expõe dezenas de ajustes. Mostrar todos de uma vez
 * transforma a criação de um torneio num formulário intimidante — e quase
 * nenhum organizador precisa mexer na maioria deles. Por padrão fica fechado:
 * quem quiser afinar, abre; quem não quiser, cria o torneio sem nunca ver.
 */
export function Collapsible({
  title,
  hint,
  defaultOpen = false,
  children,
}: {
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();

  return (
    <div className="rounded-lg border border-border-default bg-background-tertiary/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
      >
        <span>
          <span className="block text-sm font-semibold text-text-secondary">{title}</span>
          {hint && !open && <span className="block text-xs text-text-muted">{hint}</span>}
        </span>
        <span aria-hidden="true" className="shrink-0 text-text-muted">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-4 border-t border-border-default px-3 py-4">
          {children}
        </div>
      )}
    </div>
  );
}
