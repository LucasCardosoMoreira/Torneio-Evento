"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOrganizer } from "@/components/organizer/organizer-context";

/**
 * Barra de abas fixa no rodapé — só no celular.
 *
 * É o que faz o EVENTO parecer app nativo em vez de site: as três seções
 * principais ficam sempre ao alcance do polegar. No desktop ela some
 * (`md:hidden`) e a navegação do topo assume. Não substitui nenhuma
 * funcionalidade: é a mesma navegação de sempre, só reposicionada.
 */
const ABAS = [
  {
    href: "/",
    label: "Torneios",
    match: (p: string) => p === "/" || p === "/torneios" || p.startsWith("/torneios/novo"),
    icon: (
      <path d="M6 4h12v3a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V4Zm0 1H3v1a3 3 0 0 0 3 3m12-4h3v1a3 3 0 0 1-3 3M9 15h6m-3-4v4m-2 3h4" />
    ),
  },
  {
    href: "/jogadores",
    label: "Jogadores",
    match: (p: string) => p.startsWith("/jogadores"),
    icon: (
      <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 0a2.5 2.5 0 1 0 0-5m-13 12a5 5 0 0 1 12 0m1-4a5 5 0 0 1 4 4" />
    ),
  },
  {
    href: "/jogos",
    label: "Jogos",
    match: (p: string) => p.startsWith("/jogos"),
    icon: (
      <path d="M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.2 2H8.2A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4Zm-1 5h3m-1.5-1.5v3M15 11h.01M17 13h.01" />
    ),
  },
];

export function MobileTabBar() {
  const pathname = usePathname();
  const { tournamentId } = useOrganizer();
  const items = tournamentId
    ? [
        ABAS[0],
        {
          href: `/torneios/${tournamentId}`,
          label: "Partidas",
          match: (path: string) =>
            path === `/torneios/${tournamentId}` ||
            path.startsWith(`/torneios/${tournamentId}/partidas/`),
          icon: (
            <path d="M8 5h8m-9 4h10M6 13h12m-9 4h6M5 3h14a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2-3-2-3 2V5a2 2 0 0 1 2-2Z" />
          ),
        },
        ...ABAS.slice(1),
      ]
    : ABAS;

  return (
    <nav
      aria-label="Navegação"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border-default bg-background-secondary/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-around">
        {items.map((aba) => {
          const active = aba.match(pathname);
          return (
            <li key={aba.href} className="flex-1">
              <Link
                href={aba.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  active ? "text-brand-cyan" : "text-text-muted"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={active ? 2.2 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  {aba.icon}
                </svg>
                {aba.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
