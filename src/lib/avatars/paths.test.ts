import { describe, expect, it } from "vitest";
import {
  caminhoDoAvatar,
  ehCaminhoDeAvatar,
  ehMimeDeAvatar,
  urlPublicaDoAvatar,
} from "./paths";

const PESSOA = "3fa85f64-5717-4562-b3fc-2c963f66afa6";
const SUPABASE = "https://yqkohfompkelunngtfsh.supabase.co";

describe("caminhoDoAvatar", () => {
  it("monta o caminho com a extensão do formato enviado", () => {
    expect(caminhoDoAvatar(PESSOA, "image/webp", "a1b2c3d4")).toBe(`${PESSOA}/a1b2c3d4.webp`);
    expect(caminhoDoAvatar(PESSOA, "image/jpeg", "a1b2c3d4")).toBe(`${PESSOA}/a1b2c3d4.jpg`);
    expect(caminhoDoAvatar(PESSOA, "image/png", "a1b2c3d4")).toBe(`${PESSOA}/a1b2c3d4.png`);
  });

  it("recusa um id de jogador que não é uuid", () => {
    expect(() => caminhoDoAvatar("../../etc/passwd", "image/webp", "a1b2c3d4")).toThrow();
    expect(() => caminhoDoAvatar("", "image/webp", "a1b2c3d4")).toThrow();
  });

  it("recusa sufixo com barra ou ponto, que escaparia da pasta do jogador", () => {
    expect(() => caminhoDoAvatar(PESSOA, "image/webp", "../outro")).toThrow();
    expect(() => caminhoDoAvatar(PESSOA, "image/webp", "a/b")).toThrow();
    expect(() => caminhoDoAvatar(PESSOA, "image/webp", "curto")).toThrow();
  });

  it("gera caminho que o próprio validador aceita", () => {
    expect(ehCaminhoDeAvatar(caminhoDoAvatar(PESSOA, "image/webp", "a1b2c3d4"))).toBe(true);
  });
});

describe("ehCaminhoDeAvatar", () => {
  it("aceita o formato que a aplicação grava", () => {
    expect(ehCaminhoDeAvatar(`${PESSOA}/a1b2c3d4.webp`)).toBe(true);
  });

  it("recusa travessia de diretório", () => {
    expect(ehCaminhoDeAvatar(`${PESSOA}/../../../secreto.webp`)).toBe(false);
    expect(ehCaminhoDeAvatar("../../etc/passwd")).toBe(false);
  });

  it("recusa caminho absoluto e URL disfarçada", () => {
    expect(ehCaminhoDeAvatar(`/${PESSOA}/a1b2c3d4.webp`)).toBe(false);
    expect(ehCaminhoDeAvatar("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(ehCaminhoDeAvatar("https://evil.example/x.webp")).toBe(false);
  });

  it("recusa extensão fora da lista", () => {
    expect(ehCaminhoDeAvatar(`${PESSOA}/a1b2c3d4.svg`)).toBe(false);
    expect(ehCaminhoDeAvatar(`${PESSOA}/a1b2c3d4.html`)).toBe(false);
    expect(ehCaminhoDeAvatar(`${PESSOA}/a1b2c3d4`)).toBe(false);
  });

  it("recusa o que não é texto", () => {
    expect(ehCaminhoDeAvatar(null)).toBe(false);
    expect(ehCaminhoDeAvatar(undefined)).toBe(false);
    expect(ehCaminhoDeAvatar(42)).toBe(false);
  });
});

describe("urlPublicaDoAvatar", () => {
  it("monta a URL no nosso Supabase", () => {
    expect(urlPublicaDoAvatar(`${PESSOA}/a1b2c3d4.webp`, SUPABASE)).toBe(
      `${SUPABASE}/storage/v1/object/public/avatars/${PESSOA}/a1b2c3d4.webp`
    );
  });

  it("usa só a origem, ignorando caminho ou barra sobrando na variável", () => {
    expect(urlPublicaDoAvatar(`${PESSOA}/a1b2c3d4.webp`, `${SUPABASE}/`)).toBe(
      `${SUPABASE}/storage/v1/object/public/avatars/${PESSOA}/a1b2c3d4.webp`
    );
  });

  it("devolve null quando não há foto", () => {
    expect(urlPublicaDoAvatar(null, SUPABASE)).toBeNull();
    expect(urlPublicaDoAvatar(undefined, SUPABASE)).toBeNull();
    expect(urlPublicaDoAvatar("", SUPABASE)).toBeNull();
  });

  it("NUNCA aponta para fora do nosso Supabase, mesmo com lixo no banco", () => {
    // O PDF é montado no servidor e o @react-pdf busca a URL que receber. Um
    // caminho estranho tem de virar "sem foto", nunca uma requisição para um
    // endereço escolhido por quem escreveu na linha.
    const hostis = [
      "http://169.254.169.254/latest/meta-data/iam/security-credentials/",
      "http://localhost:3000/api/organizador/dados",
      "https://evil.example/roubo.webp",
      "//evil.example/x.webp",
      `${PESSOA}/../../../../etc/passwd`,
      "file:///etc/passwd",
    ];
    for (const entrada of hostis) {
      expect(urlPublicaDoAvatar(entrada, SUPABASE)).toBeNull();
    }
  });

  it("devolve null quando o endereço do Supabase não está configurado", () => {
    expect(urlPublicaDoAvatar(`${PESSOA}/a1b2c3d4.webp`, undefined)).toBeNull();
    expect(urlPublicaDoAvatar(`${PESSOA}/a1b2c3d4.webp`, "isto não é uma url")).toBeNull();
  });
});

describe("ehMimeDeAvatar", () => {
  it("aceita só os formatos que o bucket aceita", () => {
    expect(ehMimeDeAvatar("image/webp")).toBe(true);
    expect(ehMimeDeAvatar("image/jpeg")).toBe(true);
    expect(ehMimeDeAvatar("image/png")).toBe(true);
  });

  it("recusa formatos que executam script ou não são imagem", () => {
    // SVG é XML e pode carregar script: fora, mesmo sendo "imagem".
    expect(ehMimeDeAvatar("image/svg+xml")).toBe(false);
    expect(ehMimeDeAvatar("text/html")).toBe(false);
    expect(ehMimeDeAvatar("application/pdf")).toBe(false);
    expect(ehMimeDeAvatar("")).toBe(false);
  });
});
