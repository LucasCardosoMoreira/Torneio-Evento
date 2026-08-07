import { urlPublicaDoAvatar } from "@/lib/avatars/paths";

export function iniciaisDe(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((parte) => parte[0]?.toUpperCase())
      .join("") || "?"
  );
}

const TAMANHO = {
  sm: "h-7 w-7 text-[10px]",
  md: "h-9 w-9 text-xs",
  lg: "h-12 w-12 text-sm",
} as const;

/**
 * O rosto do jogador, com as iniciais como reserva.
 *
 * A foto é decorativa: o nome está sempre escrito ao lado, então o `alt` fica
 * vazio e o leitor de tela não repete o mesmo nome duas vezes.
 *
 * `onError` derruba para as iniciais quando o arquivo sumiu do bucket — sem
 * isso a lista mostraria um ícone de imagem quebrada no lugar da pessoa.
 */
export function Avatar({
  name,
  avatarPath,
  size = "sm",
}: {
  name: string;
  avatarPath?: string | null;
  size?: keyof typeof TAMANHO;
}) {
  const url = urlPublicaDoAvatar(avatarPath);

  /*
   * As iniciais ficam SEMPRE no fundo e a foto por cima. Assim, se o arquivo
   * sumir do bucket, o `onError` esconde a imagem e as iniciais reaparecem
   * sozinhas — sem estado, sem "use client", e sem o ícone de imagem quebrada
   * no lugar da pessoa.
   */
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-elevated font-bold text-text-secondary ${TAMANHO[size]}`}
    >
      {iniciaisDe(name)}
      {url && (
        // exigiria liberar o host do Supabase em next.config e otimizar no
        // servidor; a foto já sai do navegador em 256px e ~10 KB.
        // eslint-disable-next-line @next/next/no-img-element -- URL dinâmica do bucket; arquivo já otimizado em 256 px.
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      )}
    </span>
  );
}
