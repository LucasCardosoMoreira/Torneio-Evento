import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // This React Compiler readiness rule flags the standard
      // fetch-then-setState-in-effect pattern (with a subscription-driven
      // refetch) used throughout this app's Supabase data loading — the
      // same pattern documented at react.dev for effects that sync with an
      // external system. The project isn't opted into React Compiler /
      // cacheComponents. Estes efeitos sincronizam consultas e inscrições do
      // Supabase; o resultado assíncrono é que atualiza o estado.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  {
    files: ["src/lib/pdf/**/*.tsx"],
    rules: {
      // `Image` neste diretório pertence ao @react-pdf/renderer, não é um
      // elemento HTML e não expõe a propriedade `alt`.
      "jsx-a11y/alt-text": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
