import { describe, expect, it } from "vitest";
import { conferirArquivo, ladoFinal, recorteQuadrado } from "./imagem";

describe("recorteQuadrado", () => {
  it("não corta nada quando a foto já é quadrada", () => {
    expect(recorteQuadrado(500, 500)).toEqual({ sx: 0, sy: 0, lado: 500 });
  });

  it("corta as laterais de uma paisagem, pelo centro", () => {
    // 800x600 → quadrado de 600, sobrando 100 de cada lado.
    expect(recorteQuadrado(800, 600)).toEqual({ sx: 100, sy: 0, lado: 600 });
  });

  it("corta topo e base de um retrato, pelo centro", () => {
    // Foto de celular 3:4 — o caso mais comum.
    expect(recorteQuadrado(1080, 1440)).toEqual({ sx: 0, sy: 180, lado: 1080 });
  });

  it("arredonda sem estourar a imagem quando a sobra é ímpar", () => {
    const { sx, lado } = recorteQuadrado(101, 100);
    expect(lado).toBe(100);
    expect(sx + lado).toBeLessThanOrEqual(101);
  });

  it("aguenta uma imagem de um pixel", () => {
    expect(recorteQuadrado(1, 1)).toEqual({ sx: 0, sy: 0, lado: 1 });
  });
});

describe("ladoFinal", () => {
  it("reduz uma foto grande ao limite", () => {
    expect(ladoFinal(1080)).toBe(256);
  });

  it("não estica foto pequena: esticar não cria detalhe, só peso", () => {
    expect(ladoFinal(80)).toBe(80);
  });

  it("mantém quem já está no tamanho", () => {
    expect(ladoFinal(256)).toBe(256);
  });

  it("nunca devolve zero", () => {
    expect(ladoFinal(0)).toBe(1);
    expect(ladoFinal(0.2)).toBe(1);
  });
});

describe("conferirArquivo", () => {
  const arquivo = (type: string, size = 1024) => ({ type, size });

  it("aceita os formatos comuns de foto", () => {
    expect(conferirArquivo(arquivo("image/jpeg"))).toBeNull();
    expect(conferirArquivo(arquivo("image/png"))).toBeNull();
    expect(conferirArquivo(arquivo("image/webp"))).toBeNull();
    expect(conferirArquivo(arquivo("image/heic"))).toBeNull();
  });

  it("recusa SVG, que é XML e pode carregar script", () => {
    expect(conferirArquivo(arquivo("image/svg+xml"))?.mensagem).toContain("não é aceito");
  });

  it("recusa o que não é imagem, em português", () => {
    expect(conferirArquivo(arquivo("application/pdf"))?.mensagem).toBe("Escolha um arquivo de imagem.");
    expect(conferirArquivo(arquivo(""))?.mensagem).toBe("Escolha um arquivo de imagem.");
  });

  it("barra o arquivo absurdo antes de o navegador travar tentando abrir", () => {
    expect(conferirArquivo(arquivo("image/jpeg", 80 * 1024 * 1024))?.mensagem).toContain("25 MB");
  });

  it("aceita uma foto grande de celular, que será reduzida", () => {
    expect(conferirArquivo(arquivo("image/jpeg", 8 * 1024 * 1024))).toBeNull();
  });
});
