"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { supabase } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, EmptyState, PageLoading, PageTitle, inputClass } from "@/components/ui";
import type { PersonRow } from "@/lib/supabase/types";
import { LIMITS } from "@/lib/limits";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { checkPersonDeletion, deletePerson, describeTournaments, type DeletionCheck } from "@/lib/deletion";
import { useOrganizer } from "@/components/organizer/organizer-context";
import { OrganizerRequired } from "@/components/organizer/organizer-required";
import { hasRegistryNameConflict, registryMutationMode } from "@/lib/registries/editing";
import { Avatar } from "@/components/ui/avatar";
import { PhotoPicker } from "@/components/tournament/photo-picker";
import { enviarFoto, removerFoto } from "@/lib/avatars/upload";

export default function GlobalPeoplePage() {
  const { organizer } = useOrganizer();
  const [people, setPeople] = useState<PersonRow[] | null>(null);
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<{ person: PersonRow; check: DeletionCheck | null } | null>(
    null
  );
  const [removing, setRemoving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // A foto escolhida no formulário, ainda não enviada. `remover` distingue
  // "não mexeu" (undefined) de "apagou a foto que existia" (true).
  const [fotoEscolhida, setFotoEscolhida] = useState<File | null>(null);
  const [removerFotoAtual, setRemoverFotoAtual] = useState(false);
  // Muda a cada reset/edição para o PhotoPicker renascer sem a prévia antiga:
  // a prévia é estado interno dele e não some só porque o pai zerou os campos.
  const [fotoKey, setFotoKey] = useState(0);
  const editingPerson = useMemo(
    () => (editingId ? people?.find((p) => p.id === editingId) ?? null : null),
    [editingId, people]
  );

  const load = useCallback(async () => {
    const { data } = await supabase.from("people").select("*").order("name");
    setPeople(data ?? []);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase.channel("global-people").on(
      "postgres_changes", { event: "*", schema: "public", table: "people" }, load
    ).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [load]);

  async function addPerson(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) return;

    // Homônimos são permitidos (IDs diferentes), mas duplicar sem querer não.
    const clash = hasRegistryNameConflict(people, trimmed, editingId);
    const duplicateAction = editingId ? "Salvar mesmo assim?" : "Cadastrar mesmo assim?";
    if (clash && !confirm(`Já existe um jogador chamado "${trimmed}". ${duplicateAction}`)) {
      return;
    }

    const values = {
      name: trimmed,
      nickname: nickname.trim() || null,
      updated_at: new Date().toISOString(),
    };

    setSaving(true);
    setError("");
    try {
      // O id do jogador é preciso para gravar a foto em "<id>/<hash>.webp", por
      // isso o cadastro salva primeiro e envia a foto depois.
      let personId = editingId;
      if (registryMutationMode(editingId) === "update" && editingId) {
        const { data: updatedPerson, error: updateError } = await supabase
          .from("people")
          .update(values)
          .eq("id", editingId)
          .select("id")
          .maybeSingle();
        if (updateError) {
          setError(`Não foi possível atualizar o jogador: ${updateError.message}`);
          return;
        }
        if (!updatedPerson) {
          setError("O jogador original não foi encontrado. Atualize a página e tente novamente.");
          return;
        }
      } else {
        const { data: created, error: insertError } = await supabase
          .from("people")
          .insert(values)
          .select("id")
          .maybeSingle<{ id: string }>();
        if (insertError) {
          setError(`Não foi possível cadastrar o jogador: ${insertError.message}`);
          return;
        }
        personId = created?.id ?? null;
      }

      // O cadastro já valeu; se só a foto falhar, o jogador não se perde.
      let erroDaFoto = "";
      if (personId) {
        if (fotoEscolhida) {
          const { erro } = await enviarFoto(personId, fotoEscolhida);
          if (erro) erroDaFoto = erro;
        } else if (removerFotoAtual) {
          await removerFoto(personId);
        }
      }

      resetForm();
      await load();
      // O aviso vem DEPOIS do resetForm, senão o próprio reset apagava a
      // mensagem e a foto sumia sem explicação nenhuma.
      if (erroDaFoto) setError(`Jogador salvo, mas a foto não subiu: ${erroDaFoto}`);
    } finally {
      setSaving(false);
    }
  }

  function resetForm() {
    setName("");
    setNickname("");
    setEditingId(null);
    setFotoEscolhida(null);
    setRemoverFotoAtual(false);
    setFotoKey((k) => k + 1);
    setError("");
  }

  function startEdit(person: PersonRow) {
    setEditingId(person.id);
    setFotoEscolhida(null);
    setRemoverFotoAtual(false);
    setFotoKey((k) => k + 1);
    setName(person.name);
    setNickname(person.nickname ?? "");
    setError("");
  }

  async function toggleActive(person: PersonRow) {
    const { error: updateError } = await supabase.from("people")
      .update({ is_active: !person.is_active, updated_at: new Date().toISOString() })
      .eq("id", person.id);
    if (updateError) setError(updateError.message);
    else load();
  }

  /** Abre o modal já sabendo o impacto real (quais torneios usam o jogador). */
  async function askDelete(person: PersonRow) {
    setDeleting({ person, check: null });
    const check = await checkPersonDeletion(person.id);
    setDeleting({ person, check });
  }

  async function confirmDelete() {
    if (!deleting?.person) return;
    setRemoving(true);
    setError("");
    try {
      await deletePerson(deleting.person.id);
      setDeleting(null);
      load();
    } catch {
      setError("Não foi possível excluir o jogador. Tente novamente.");
    } finally {
      setRemoving(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!people) return [];
    if (!q) return people;
    return people.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || (p.nickname ?? "").toLowerCase().includes(q)
    );
  }, [people, search]);

  if (people === null) return <PageLoading />;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageTitle subtitle="Cadastre uma vez e reutilize em todos os torneios.">
        Jogadores
      </PageTitle>

      {organizer ? <Card className="mt-6">
        <form onSubmit={addPerson} className="flex flex-col gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={LIMITS.playerName}
            placeholder="Nome"
            aria-label="Nome do jogador"
            className={inputClass}
          />
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={LIMITS.nickname}
            placeholder="Apelido (opcional)"
            aria-label="Apelido do jogador"
            className={inputClass}
          />
          <PhotoPicker
            key={fotoKey}
            name={name}
            avatarPath={removerFotoAtual ? null : editingPerson?.avatar_path}
            disabled={saving}
            onEscolher={(file) => {
              setFotoEscolhida(file);
              if (file) setRemoverFotoAtual(false);
            }}
            onRemover={() => {
              setFotoEscolhida(null);
              setRemoverFotoAtual(true);
            }}
          />
          <Button type="submit" variant="secondary" loading={saving}>
            {editingId ? "Salvar jogador" : "Cadastrar jogador"}
          </Button>
          {editingId && <Button type="button" variant="secondary" disabled={saving} onClick={resetForm}>Cancelar edição</Button>}
        </form>
      </Card> : <OrganizerRequired><span /></OrganizerRequired>}

      {error && (
        <div className="mt-4">
          <Alert>{error}</Alert>
        </div>
      )}

      {people.length > 0 && (
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome ou apelido"
          aria-label="Buscar jogador"
          className={`${inputClass} mt-6`}
        />
      )}

      {people.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="Nenhum jogador cadastrado"
            description="Cadastre os jogadores aqui uma vez — depois é só selecioná-los ao criar cada torneio."
          />
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {filtered.map((p) => (
            <li key={p.id}>
              <Card className="flex items-center justify-between gap-3 py-3">
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={p.name} avatarPath={p.avatar_path} size="md" />
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-text-primary">{p.name}</span>
                    {p.nickname && <span className="text-xs text-text-muted">“{p.nickname}”</span>}
                    <Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? "Ativo" : "Inativo"}</Badge>
                  </span>
                </span>
                {organizer && <span className="flex flex-wrap justify-end gap-3">
                  <button onClick={() => startEdit(p)} className="text-xs font-medium text-brand-cyan hover:underline">Editar</button>
                  <button onClick={() => toggleActive(p)} className="text-xs font-medium text-text-secondary hover:underline">{p.is_active ? "Desativar" : "Ativar"}</button>
                  <button onClick={() => askDelete(p)} className="text-xs font-medium text-danger hover:underline">Excluir</button>
                </span>}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {filtered.length === 0 && people.length > 0 && (
        <p className="mt-4 text-sm text-text-muted">Nenhum jogador encontrado para “{search}”.</p>
      )}

      {organizer && <ConfirmationDialog
        open={Boolean(deleting)}
        title={`Excluir ${deleting?.person.name ?? ""}?`}
        description={
          deleting?.check
            ? describeTournaments(deleting.check.tournaments)
            : "Verificando em quais torneios este jogador está..."
        }
        impact={deleting?.check?.impact}
        confirmLabel="Excluir jogador"
        loading={removing || !deleting?.check}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />}
    </main>
  );
}
