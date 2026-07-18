import { createClient } from "@supabase/supabase-js";
import { organizerDb } from "./protected-client";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const publicClient = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Leituras e atualizações em tempo real continuam usando a chave publicável.
 * Toda mutação é desviada para a rota protegida da Vercel, que valida o cookie
 * HttpOnly do organizador, usa a chave secreta e registra a auditoria.
 *
 * O Proxy preserva a API encadeada já usada pelas telas (`from().update().eq()`)
 * e evita que alguma gravação antiga continue escapando diretamente para o
 * Supabase durante a migração de segurança.
 */
export const supabase = new Proxy(publicClient, {
  get(target, property, receiver) {
    if (property !== "from") {
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    }

    return (table: string) => {
      const publicQuery = target.from(table);
      return new Proxy(publicQuery, {
        get(queryTarget, queryProperty, queryReceiver) {
          if (["insert", "update", "delete", "upsert"].includes(String(queryProperty))) {
            return (...args: unknown[]) => {
              const protectedQuery = organizerDb.from(table) as unknown as Record<
                string,
                (...values: unknown[]) => unknown
              >;
              return protectedQuery[String(queryProperty)](...args);
            };
          }
          const value = Reflect.get(queryTarget, queryProperty, queryReceiver);
          return typeof value === "function" ? value.bind(queryTarget) : value;
        },
      });
    };
  },
});
