import Image from "next/image";
import Link from "next/link";

/**
 * The EVENTO mark. `symbol` is the trophy on its own (tight spaces: headers,
 * avatars, loading); `full` is the complete lockup with wordmark and slogan
 * (hero moments: home, PDF cover, share pages).
 *
 * Both render the official artwork — never a re-drawn approximation — and are
 * always given their real aspect ratio so the mark is never distorted.
 */
export function EventoSymbol({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <Image
      src="/brand/evento-symbol.png"
      alt="EVENTO"
      width={size}
      height={size}
      className={`rounded-lg ${className}`}
      priority
    />
  );
}

export function EventoLogoFull({ className = "" }: { className?: string }) {
  return (
    <Image
      src="/brand/evento-logo-full.jpeg"
      alt="EVENTO — Jogue. Compita. Conquiste."
      width={1024}
      height={1024}
      className={`h-auto w-full rounded-2xl ${className}`}
      priority
    />
  );
}

/** Symbol + wordmark, for the app header. */
export function EventoHeaderMark() {
  return (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-3"
      aria-label="EVENTO — início"
    >
      <EventoSymbol size={36} />
      <span className="font-display text-xl font-extrabold tracking-wider text-gradient-brand">
        EVENTO
      </span>
    </Link>
  );
}
