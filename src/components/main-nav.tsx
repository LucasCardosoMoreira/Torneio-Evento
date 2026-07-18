"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOrganizer } from "@/components/organizer/organizer-context";

const ITEMS = [
  { href: "/", label: "Torneios", mobileLabel: "Torneios" },
  { href: "/jogadores", label: "Jogadores", mobileLabel: "Jogadores" },
  { href: "/jogos", label: "Jogos", mobileLabel: "Jogos" },
];

export function MainNav() {
  const pathname = usePathname();
  const { organizer, tournamentId } = useOrganizer();
  const items = ITEMS;

  return (
    <nav aria-label="Navegação principal" className="w-full min-w-0 sm:w-auto">
      <ul className="flex w-full items-center justify-between gap-0.5 sm:w-auto sm:justify-start sm:gap-1">
        {items.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            // No celular, estes três viram a barra de abas do rodapé
            // (MobileTabBar); some do topo só neste tamanho de tela.
            <li key={item.href} className="hidden sm:block">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold transition sm:px-3 sm:text-sm ${
                  active
                    ? "bg-surface-elevated text-text-primary"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                <span className="sm:hidden">{item.mobileLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </Link>
            </li>
          );
        })}
        {tournamentId && <li>
          <Link
            href={`/torneios/${tournamentId}/acesso`}
            aria-current={pathname.endsWith("/acesso") ? "page" : undefined}
            title={organizer ? "Modo organizador ativo" : "Entrar como organizador"}
            className={`inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold transition sm:px-3 sm:text-sm ${
              pathname.endsWith("/acesso")
                ? "bg-surface-elevated text-text-primary"
                : organizer
                  ? "text-success hover:text-text-primary"
                  : "text-text-muted hover:text-text-primary"
            }`}
          >
            <span className="sm:hidden">{organizer ? "Admin" : "Entrar"}</span>
            <span className="hidden sm:inline">{organizer ? "Organizador" : "Entrar"}</span>
          </Link>
        </li>}
      </ul>
    </nav>
  );
}
