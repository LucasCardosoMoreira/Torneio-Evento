import Link from "next/link";

/* ---------------------------------- Card --------------------------------- */

export function Card({
  children,
  className = "",
  href,
  highlight,
}: {
  children: React.ReactNode;
  className?: string;
  href?: string;
  /** Brand-gradient border: reserved for the current phase / live match. */
  highlight?: boolean;
}) {
  const inner = (
    <div
      className={`rounded-2xl border bg-surface-primary p-4 shadow-sm ${
        highlight ? "border-transparent" : "border-border-default"
      } ${href ? "transition hover:border-border-highlight hover:bg-surface-secondary" : ""} ${className}`}
    >
      {children}
    </div>
  );

  const wrapped = highlight ? (
    <div className="rounded-2xl p-px" style={{ background: "var(--gradient-brand)" }}>
      {inner}
    </div>
  ) : (
    inner
  );

  return href ? (
    <Link href={href} className="block">
      {wrapped}
    </Link>
  ) : (
    wrapped
  );
}

/* --------------------------------- Badge --------------------------------- */

export type BadgeTone =
  | "neutral"
  | "info"
  | "cyan"
  | "purple"
  | "warning"
  | "success"
  | "danger"
  | "gold";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-surface-elevated text-text-secondary border-border-highlight",
  info: "bg-brand-blue/15 text-brand-blue border-brand-blue/40",
  cyan: "bg-brand-cyan/15 text-brand-cyan border-brand-cyan/40",
  purple: "bg-brand-purple/20 text-brand-violet border-brand-purple/40",
  warning: "bg-warning/15 text-warning border-warning/40",
  success: "bg-success/15 text-success border-success/40",
  danger: "bg-danger/15 text-danger border-danger/40",
  gold: "bg-brand-gold/15 text-brand-gold border-brand-gold/50",
};

/** Status is never colour-only — the label always carries the meaning. */
export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeTones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* --------------------------------- Input --------------------------------- */

export const inputClass =
  "w-full min-h-12 rounded-xl border border-border-default bg-background-tertiary px-3 py-2 text-base sm:min-h-11 sm:text-sm " +
  "text-text-primary placeholder:text-text-muted transition focus:border-brand-cyan";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-text-secondary">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-text-muted">{hint}</span>}
    </label>
  );
}

/* ------------------------------- Empty state ------------------------------ */

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="circuit-bg rounded-xl border border-border-default px-6 py-12 text-center">
      <div className="relative z-10">
        <h2 className="font-display text-lg font-bold text-text-primary">{title}</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-text-secondary">{description}</p>
        {action && <div className="mt-6 flex justify-center">{action}</div>}
      </div>
    </div>
  );
}

/* --------------------------------- Alert --------------------------------- */

export function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
    >
      {children}
    </p>
  );
}

/* -------------------------------- Skeleton -------------------------------- */

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-surface-secondary ${className}`}
      aria-hidden="true"
    />
  );
}

export function PageLoading() {
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-6" aria-label="Carregando" role="status">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

/* ------------------------------- Page header ------------------------------ */

export function PageTitle({
  children,
  subtitle,
}: {
  children: React.ReactNode;
  subtitle?: string;
}) {
  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-text-primary sm:text-3xl">
        {children}
      </h1>
      {subtitle && <p className="mt-1 text-sm text-text-secondary">{subtitle}</p>}
    </div>
  );
}
