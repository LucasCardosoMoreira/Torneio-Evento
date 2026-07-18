"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Alert, Badge, Card, Field, PageTitle, inputClass } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { supabase } from "@/lib/supabase/client";

export default function TournamentAccessPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { organizer, loading: sessionLoading, refreshOrganizer } = useOrganizer();
  const [name, setName] = useState("Torneio");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.from("tournaments").select("name").eq("id", id).maybeSingle().then(({ data }) => {
      if (data?.name) setName(data.name);
    });
  }, [id]);

  async function enter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/torneios/${id}/acesso/entrar`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível entrar.");
      sessionStorage.setItem(`evento_modo_${id}`, "organizador");
      await refreshOrganizer();
      router.push(`/torneios/${id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível entrar.");
    } finally {
      setLoading(false);
    }
  }

  async function changePin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!/^\d{4,12}$/.test(pin)) return setError("Use um PIN numérico de 4 a 12 dígitos.");
    if (pin !== confirmPin) return setError("A confirmação do PIN está diferente.");
    setLoading(true);
    try {
      const response = await fetch(`/api/torneios/${id}/acesso/alterar-pin`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível alterar o PIN.");
      setPin("");
      setConfirmPin("");
      setMessage("PIN alterado. Ele vale somente para este torneio.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível alterar o PIN.");
    } finally {
      setLoading(false);
    }
  }

  async function leave() {
    setLoading(true);
    await fetch(`/api/torneios/${id}/acesso/sair`, { method: "POST", credentials: "same-origin" });
    sessionStorage.setItem(`evento_modo_${id}`, "espectador");
    await refreshOrganizer();
    setLoading(false);
    router.push(`/torneios/${id}`);
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-8 sm:px-6">
      <PageTitle subtitle={name}>Modo de acesso</PageTitle>
      <Card className="mt-6">
        {sessionLoading ? <p className="text-sm text-text-muted">Verificando acesso…</p> : organizer ? <>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-bold text-text-primary">Acesso de organizador ativo</h2>
            <Badge tone="success">Organizador</Badge>
          </div>
          <p className="mt-2 text-sm text-text-secondary">Você pode editar somente este torneio.</p>
          <form onSubmit={changePin} className="mt-6 space-y-4">
            <Field label="Novo PIN" hint="Use de 4 a 12 números.">
              <input required type="password" inputMode="numeric" autoComplete="new-password" value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 12))} className={inputClass} />
            </Field>
            <Field label="Confirmar novo PIN">
              <input required type="password" inputMode="numeric" autoComplete="new-password" value={confirmPin}
                onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 12))} className={inputClass} />
            </Field>
            {message && <Alert>{message}</Alert>}
            {error && <Alert>{error}</Alert>}
            <Button type="submit" loading={loading}>Alterar PIN deste torneio</Button>
          </form>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button type="button" variant="secondary" onClick={leave} loading={loading}>Sair do modo organizador</Button>
            <Link href={`/torneios/${id}`} className="inline-flex min-h-11 items-center text-sm font-bold text-brand-cyan hover:underline">Voltar ao torneio</Link>
          </div>
        </> : <>
          <h2 className="font-display font-bold text-text-primary">Entrar como organizador</h2>
          <p className="mt-2 text-sm text-text-secondary">Informe o PIN definido quando este torneio foi criado.</p>
          <form onSubmit={enter} className="mt-6 space-y-4">
            <Field label="PIN do torneio">
              <input required type="password" inputMode="numeric" autoComplete="current-password" minLength={4} maxLength={12}
                value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 12))} className={inputClass} autoFocus />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" className="w-full" loading={loading}>Entrar como organizador</Button>
          </form>
          <Link href={`/torneios/${id}`} onClick={() => sessionStorage.setItem(`evento_modo_${id}`, "espectador")}
            className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-brand-cyan hover:underline">
            Continuar como espectador
          </Link>
        </>}
      </Card>
    </main>
  );
}
