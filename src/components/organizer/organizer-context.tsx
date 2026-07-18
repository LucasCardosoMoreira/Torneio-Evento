"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

interface OrganizerContextValue {
  organizer: boolean;
  configured: boolean;
  loading: boolean;
  tournamentId: string | null;
  setOrganizer: (value: boolean) => void;
  refreshOrganizer: () => Promise<boolean>;
}

const OrganizerContext = createContext<OrganizerContextValue>({
  organizer: false,
  configured: false,
  loading: false,
  tournamentId: null,
  setOrganizer: () => undefined,
  refreshOrganizer: async () => false,
});

export function OrganizerProvider({
  initialOrganizer,
  configured,
  children,
}: {
  initialOrganizer: boolean;
  configured: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const tournamentId = useMemo(
    () => pathname.match(/^\/torneios\/([0-9a-f-]{36})(?:\/|$)/i)?.[1] ?? null,
    [pathname]
  );
  const publicEditor = pathname === "/jogadores" || pathname === "/jogos" || pathname === "/torneios/novo";
  const [organizer, setOrganizer] = useState(initialOrganizer);
  const [loading, setLoading] = useState(Boolean(tournamentId));

  const refreshOrganizer = useCallback(async () => {
    if (publicEditor) {
      setOrganizer(true);
      setLoading(false);
      return true;
    }
    if (!tournamentId) {
      setOrganizer(false);
      setLoading(false);
      return false;
    }
    setLoading(true);
    try {
      const response = await fetch(`/api/torneios/${tournamentId}/acesso/sessao`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const payload = await response.json() as { organizer?: boolean };
      const active = response.ok && payload.organizer === true;
      setOrganizer(active);
      return active;
    } catch {
      setOrganizer(false);
      return false;
    } finally {
      setLoading(false);
    }
  }, [publicEditor, tournamentId]);

  useEffect(() => { void refreshOrganizer(); }, [refreshOrganizer]);

  return (
    <OrganizerContext.Provider value={{ organizer, configured, loading, tournamentId, setOrganizer, refreshOrganizer }}>
      {children}
    </OrganizerContext.Provider>
  );
}

export function useOrganizer() {
  return useContext(OrganizerContext);
}
