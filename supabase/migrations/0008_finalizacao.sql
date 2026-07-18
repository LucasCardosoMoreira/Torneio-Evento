-- ============================================================================
-- EVENTO — finalização de torneio (campeão e pódio persistidos).
--
-- Rode DEPOIS de 0007. Seguro rodar mais de uma vez. Aditiva.
--
-- Por que persistir o pódio em vez de recalcular sempre: o pódio é o resultado
-- OFICIAL do torneio, congelado no momento da finalização. Se amanhã alguém
-- corrigir um resultado antigo ou um jogador for renomeado, o campeão
-- registrado não pode mudar sozinho — quem venceu, venceu.
-- ============================================================================

alter table tournaments add column if not exists completed_at timestamptz;

-- {"champion": "<nome>", "runnerUp": "<nome>", "third": "<nome>",
--  "exceptional": false, "reason": null}
-- Guarda NOMES, não ids: o relatório de um torneio de 2026 deve continuar
-- legível mesmo que o cadastro global do jogador seja excluído depois.
alter table tournaments add column if not exists podium jsonb;

-- Finalização excepcional (com pendências) exige justificativa registrada.
alter table tournaments drop constraint if exists tournaments_podium_reason;
alter table tournaments add constraint tournaments_podium_reason check (
  podium is null
  or (podium->>'exceptional')::boolean is not true
  or length(btrim(coalesce(podium->>'reason', ''))) between 1 and 300
);
