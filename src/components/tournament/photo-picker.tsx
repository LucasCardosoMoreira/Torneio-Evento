"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { conferirArquivo } from "@/lib/avatars/imagem";

/**
 * Escolha da foto do jogador.
 *
 * O arquivo NÃO sobe aqui. Quem cadastra um jogador novo ainda não tem id, e a
 * foto é gravada em `<id>/<hash>.webp` — então o componente só guarda a escolha
 * e mostra a prévia; o envio acontece depois que a linha existe. É por isso que
 * ele avisa a escolha para fora (`onEscolher`) em vez de enviar sozinho.
 */
export function PhotoPicker({
  name,
  avatarPath,
  onEscolher,
  onRemover,
  disabled,
}: {
  name: string;
  avatarPath?: string | null;
  onEscolher: (file: File | null) => void;
  onRemover?: () => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  // A prévia é um object URL: sem revogar, cada troca de foto vaza memória.
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa); }, [previa]);

  function escolher(file: File | null) {
    setErro("");
    if (previa) URL.revokeObjectURL(previa);

    if (!file) {
      setPrevia(null);
      onEscolher(null);
      return;
    }

    const problema = conferirArquivo(file);
    if (problema) {
      setErro(problema.mensagem);
      setPrevia(null);
      onEscolher(null);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setPrevia(URL.createObjectURL(file));
    onEscolher(file);
  }

  const temFoto = Boolean(previa || avatarPath);

  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full">
          {previa ? (
            // eslint-disable-next-line @next/next/no-img-element -- object URL local, nada a otimizar
            <img src={previa} alt="" className="h-full w-full rounded-full object-cover" />
          ) : (
            <Avatar name={name || "?"} avatarPath={avatarPath} size="lg" />
          )}
        </span>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="min-h-11 rounded-lg border border-border-default px-3 text-sm font-semibold text-text-secondary disabled:opacity-50"
          >
            {temFoto ? "Trocar foto" : "Escolher foto"}
          </button>
          {temFoto && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                escolher(null);
                if (inputRef.current) inputRef.current.value = "";
                onRemover?.();
              }}
              className="min-h-11 rounded-lg px-3 text-sm font-medium text-danger disabled:opacity-50"
            >
              Remover
            </button>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => escolher(event.target.files?.[0] ?? null)}
        />
      </div>

      {erro ? (
        <p role="alert" className="mt-2 text-xs text-danger">{erro}</p>
      ) : (
        <p className="mt-2 text-xs text-text-muted">
          A foto é recortada em quadrado e reduzida antes de subir — pode mandar a do celular.
        </p>
      )}
    </div>
  );
}
