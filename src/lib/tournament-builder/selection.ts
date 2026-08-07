const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type BuilderSelectionResult =
  | { ok: true; ids: string[] }
  | { ok: false; message: string };

/** Valida e remove duplicados no limite público da criação de torneio. */
export function normalizeBuilderSelection(
  input: unknown,
  options: { singular: string; plural: string; minimum: number; maximum?: number }
): BuilderSelectionResult {
  if (!Array.isArray(input)) {
    return { ok: false, message: `A seleção de ${options.plural} é inválida.` };
  }
  const maximum = options.maximum ?? 512;
  const ids = [...new Set(input)];
  if (ids.length < options.minimum) {
    return {
      ok: false,
      message:
        options.minimum === 1
          ? `Selecione pelo menos 1 ${options.singular}.`
          : `Selecione pelo menos ${options.minimum} ${options.plural}.`,
    };
  }
  if (ids.length > maximum) {
    return { ok: false, message: `Selecione no máximo ${maximum} ${options.plural}.` };
  }
  if (!ids.every((id): id is string => typeof id === "string" && UUID_PATTERN.test(id))) {
    return { ok: false, message: `A seleção de ${options.plural} contém um item inválido.` };
  }
  return { ok: true, ids };
}
