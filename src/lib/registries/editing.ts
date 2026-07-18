export interface NamedRegistryRow {
  id: string;
  name: string;
}

function normalizeRegistryName(value: string) {
  return value.trim().toLocaleLowerCase("pt-BR");
}

/**
 * Verifica nomes repetidos sem considerar o próprio registro que está sendo
 * editado. Assim, salvar um nome sem alterá-lo nunca vira um novo cadastro.
 */
export function hasRegistryNameConflict<T extends NamedRegistryRow>(
  rows: readonly T[] | null,
  name: string,
  editingId: string | null
) {
  const normalizedName = normalizeRegistryName(name);
  return Boolean(
    normalizedName &&
      rows?.some(
        (row) => row.id !== editingId && normalizeRegistryName(row.name) === normalizedName
      )
  );
}

export function registryMutationMode(editingId: string | null) {
  return editingId ? "update" : "insert";
}
