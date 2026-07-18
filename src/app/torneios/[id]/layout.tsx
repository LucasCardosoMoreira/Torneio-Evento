import { TournamentAccessGate } from "@/components/organizer/tournament-access-gate";

export default async function TournamentLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TournamentAccessGate tournamentId={id}>{children}</TournamentAccessGate>;
}
