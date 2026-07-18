"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Card } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { useOrganizer } from "./organizer-context";

function choiceKey(tournamentId: string) {
  return `evento_modo_${tournamentId}`;
}

export function TournamentAccessGate({ tournamentId, children }: { tournamentId: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { organizer, loading } = useOrganizer();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (pathname.endsWith("/acesso") || loading || organizer) {
      setShow(false);
      return;
    }
    setShow(sessionStorage.getItem(choiceKey(tournamentId)) === null);
  }, [loading, organizer, pathname, tournamentId]);

  function spectator() {
    sessionStorage.setItem(choiceKey(tournamentId), "espectador");
    setShow(false);
  }

  return <>
    {children}
    {show && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="modo-de-acesso">
        <Card className="w-full max-w-md">
          <h2 id="modo-de-acesso" className="font-display text-xl font-bold text-text-primary">Como você quer entrar?</h2>
          <p className="mt-2 text-sm text-text-secondary">
            O modo espectador permite acompanhar tudo. Para alterar o torneio, use o PIN definido na criação.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Button type="button" onClick={() => router.push(`/torneios/${tournamentId}/acesso`)}>
              Organizador
            </Button>
            <Button type="button" variant="secondary" onClick={spectator}>
              Espectador
            </Button>
          </div>
        </Card>
      </div>
    )}
  </>;
}
