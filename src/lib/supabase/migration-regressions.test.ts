import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("migrações de regressão", () => {
  it("não deixa a variável do PIN colidir com a coluna tournament_id", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase", "migrations", "0022_fix_tournament_pin_ambiguity.sql"),
      "utf8"
    );

    expect(sql).toContain("created_tournament_id uuid");
    expect(sql).toContain("on conflict on constraint tournament_organizer_pins_pkey do nothing");
    expect(sql).not.toMatch(/declare\s+tournament_id\s+uuid/i);
    expect(sql).not.toContain("agora $$");
  });

  it("converte participantes das rotas para uuid[] na geração atômica", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase", "migrations", "0018_atomic_stage_generation.sql"),
      "utf8"
    );

    expect(sql).toContain("select participant_id::uuid");
    expect(sql).toContain("'{}'::uuid[]");
    expect(sql).not.toContain("'{}'::text[]");
  });
});
