"use client";

import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { useOrganizer } from "./organizer-context";

export function OrganizerRequired({ children }: { children: React.ReactNode }) {
  const { organizer, configured, tournamentId } = useOrganizer();
  if (organizer) return <>{children}</>;
  return (
    <Card className="mt-6">
      <Alert>
        {configured
          ? "Entre no modo organizador para criar, editar ou excluir dados."
          : "O modo organizador precisa ser configurado nos segredos da Vercel antes de liberar alterações."}
      </Alert>
      {configured && (
        <Link href={tournamentId ? `/torneios/${tournamentId}/acesso` : "/"} className="mt-4 inline-flex text-sm font-bold text-brand-cyan hover:underline">
          Entrar como organizador
        </Link>
      )}
    </Card>
  );
}
