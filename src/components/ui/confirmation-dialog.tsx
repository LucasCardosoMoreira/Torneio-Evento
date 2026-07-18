"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "./button";
import { Alert, inputClass } from "./index";

/**
 * Diálogo de confirmação para ações destrutivas.
 *
 * `confirmText` liga a trava de digitação: o botão só habilita quando o
 * usuário digita exatamente aquele texto (o nome do torneio, por exemplo).
 * É o que separa "excluir sem querer" de "excluir de propósito".
 */
export function ConfirmationDialog({
  open,
  title,
  description,
  impact,
  confirmText,
  confirmLabel = "Excluir",
  loading = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  /** Lista do que será removido/afetado. */
  impact?: string[];
  /** Quando definido, exige digitar exatamente este texto. */
  confirmText?: string;
  confirmLabel?: string;
  loading?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setTyped("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    document.addEventListener("keydown", onKey);
    // Move o foco para dentro do diálogo ao abrir (navegação por teclado).
    dialogRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const unlocked = !confirmText || typed.trim() === confirmText.trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onClick={() => !loading && onCancel()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dlg-titulo"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border-highlight bg-surface-primary p-5 shadow-2xl outline-none"
      >
        <h2 id="dlg-titulo" className="font-display text-lg font-bold text-text-primary">
          {title}
        </h2>
        <p className="mt-2 text-sm text-text-secondary">{description}</p>

        {impact && impact.length > 0 && (
          <div className="mt-4 rounded-lg border border-danger/40 bg-danger/10 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-danger">
              Isto será removido
            </p>
            <ul className="mt-2 list-inside list-disc space-y-0.5 text-sm text-text-secondary">
              {impact.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {confirmText && (
          <label className="mt-4 block">
            <span className="mb-1.5 block text-sm text-text-secondary">
              Digite <span className="font-bold text-text-primary">{confirmText}</span> para
              confirmar
            </span>
            <input
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className={inputClass}
              aria-label={`Digite ${confirmText} para confirmar`}
            />
          </label>
        )}

        {error && (
          <div className="mt-3">
            <Alert>{error}</Alert>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <Button
            variant="danger"
            onClick={onConfirm}
            loading={loading}
            disabled={!unlocked}
            className="sm:flex-1"
          >
            {confirmLabel}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={loading} className="sm:flex-1">
            Cancelar
          </Button>
        </div>
      </div>
    </div>
  );
}
