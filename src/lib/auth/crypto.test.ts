import { describe, expect, it } from "vitest";
import {
  createOrganizerSessionToken,
  createTournamentOrganizerSessionToken,
  hashOrganizerPin,
  organizerFingerprint,
  verifyOrganizerPin,
  verifyOrganizerSessionToken,
  verifyTournamentOrganizerSessionToken,
} from "./crypto";

describe("proteção do modo organizador", () => {
  it("gera um hash scrypt e valida somente o PIN correto", async () => {
    const hash = await hashOrganizerPin("482913");
    expect(hash).toMatch(/^scrypt\$/);
    expect(hash).not.toContain("482913");
    await expect(verifyOrganizerPin("482913", hash)).resolves.toBe(true);
    await expect(verifyOrganizerPin("482914", hash)).resolves.toBe(false);
  });

  it("assina, valida e expira a sessão", () => {
    const secret = "segredo-de-teste-com-mais-de-trinta-e-dois-caracteres";
    const token = createOrganizerSessionToken(secret, 1_000, 300);
    expect(verifyOrganizerSessionToken(token, secret, 1_100)).not.toBeNull();
    expect(verifyOrganizerSessionToken(token, secret, 1_301)).toBeNull();
    expect(verifyOrganizerSessionToken(`${token}x`, secret, 1_100)).toBeNull();
    expect(verifyOrganizerSessionToken(token, `${secret}x`, 1_100)).toBeNull();
  });

  it("não expõe o endereço usado no limitador de tentativas", () => {
    const fingerprint = organizerFingerprint(
      "203.0.113.9",
      "segredo-de-teste-com-mais-de-trinta-e-dois-caracteres"
    );
    expect(fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(fingerprint).not.toContain("203.0.113.9");
  });

  it("vincula a sessão ao torneio correto", () => {
    const secret = "segredo-de-teste-com-mais-de-trinta-e-dois-caracteres";
    const first = "11111111-1111-4111-8111-111111111111";
    const second = "22222222-2222-4222-8222-222222222222";
    const token = createTournamentOrganizerSessionToken(secret, first, 1_000, 300);
    expect(verifyTournamentOrganizerSessionToken(token, secret, first, 1_100)?.tournamentId).toBe(first);
    expect(verifyTournamentOrganizerSessionToken(token, secret, second, 1_100)).toBeNull();
    expect(verifyTournamentOrganizerSessionToken(token, secret, first, 1_301)).toBeNull();
  });
});
