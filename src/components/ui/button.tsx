import Link from "next/link";

type Variant = "primary" | "secondary" | "gold" | "danger";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold " +
  "transition disabled:cursor-not-allowed disabled:opacity-40 " +
  // 48px no celular: confortável para uso com uma mão durante o evento.
  "min-h-12 sm:min-h-11";

const variants: Record<Variant, string> = {
  primary: "text-white shadow-lg shadow-brand-purple/20 hover:brightness-110",
  secondary:
    "border border-border-highlight bg-surface-secondary text-text-primary hover:bg-surface-elevated",
  gold: "font-bold text-background-primary hover:brightness-110",
  danger: "bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25",
};

const gradientStyle: Partial<Record<Variant, React.CSSProperties>> = {
  primary: { background: "var(--gradient-brand)" },
  gold: { background: "var(--gradient-gold)" },
};

type Props = {
  variant?: Variant;
  loading?: boolean;
  children: React.ReactNode;
  className?: string;
};

export function Button({
  variant = "primary",
  loading = false,
  children,
  className = "",
  disabled,
  ...rest
}: Props & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      style={gradientStyle[variant]}
      className={`${base} ${variants[variant]} ${className}`}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  href,
  children,
  className = "",
}: Props & { href: string }) {
  return (
    <Link
      href={href}
      style={gradientStyle[variant]}
      className={`${base} ${variants[variant]} ${className}`}
    >
      {children}
    </Link>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Carregando"
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  );
}
