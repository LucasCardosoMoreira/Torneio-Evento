import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // A suíte é o que está em src/. `tmp/` é rascunho local (gitignored) e
    // não acompanha as mudanças de contrato — rodá-lo só deixa a suíte
    // vermelha por um arquivo que nem faz parte do projeto.
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
