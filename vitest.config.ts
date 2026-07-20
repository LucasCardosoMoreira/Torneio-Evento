import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A suíte é o que está em src/. `tmp/` é rascunho local (gitignored) e
    // não acompanha as mudanças de contrato — rodá-lo só deixa a suíte
    // vermelha por um arquivo que nem faz parte do projeto.
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
