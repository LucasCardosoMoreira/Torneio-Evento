import Link from "next/link";
import { Card, PageTitle } from "@/components/ui";

export default function OrganizerPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-8 sm:px-6">
      <PageTitle subtitle="O acesso agora é separado por torneio.">Modo organizador</PageTitle>
      <Card className="mt-6">
        <p className="text-sm text-text-secondary">
          Abra um torneio e escolha <strong className="text-text-primary">Organizador</strong> ou <strong className="text-text-primary">Espectador</strong>.
          Cada torneio possui seu próprio PIN, definido no momento da criação.
        </p>
        <Link href="/" className="mt-5 inline-flex min-h-11 items-center text-sm font-bold text-brand-cyan hover:underline">
          Escolher um torneio
        </Link>
      </Card>
    </main>
  );
}
