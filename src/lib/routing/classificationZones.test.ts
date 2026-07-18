import { describe, expect, it } from "vitest";
import type { RouteRow } from "./db";
import { resolveClassificationZones } from "./classificationZones";

function route(overrides: Partial<RouteRow>): RouteRow {
  return {
    id: crypto.randomUUID(), tournament_id: "t1", source_phase_id: "f1",
    destination_phase_id: "f2", route_name: "Classificados",
    selection_type: "faixa_de_posicoes", position_start: 1, position_end: 2,
    per_group: null, status_result: "classificado", max_participants: null,
    priority: 1, automatic: true, preserve_seed: true, config: {},
    created_at: "", updated_at: "", ...overrides,
  };
}

describe("faixas visuais da classificação", () => {
  it("mostra o nome real da fase, a repescagem e os eliminados", () => {
    const routes = [
      route({ position_start: 1, position_end: 2, destination_phase_id: "f2" }),
      route({ id: "r2", position_start: 3, position_end: 4, destination_phase_id: "f3", status_result: "repescagem", priority: 2 }),
      route({ id: "r3", selection_type: "eliminacao", position_start: 5, position_end: null, destination_phase_id: null, status_result: "eliminado", priority: 3 }),
    ];
    const zones = resolveClassificationZones(
      "f1", ["a", "b", "c", "d", "e"], routes,
      [{ id: "f2", name: "Mata-mata final" }, { id: "f3", name: "Fase 3" }]
    );

    expect(zones.get("a")?.zoneLabel).toBe("Classificados para Mata-mata final");
    expect(zones.get("c")?.zoneLabel).toBe("Repescagem · Fase 3");
    expect(zones.get("e")?.zoneLabel).toBe("Eliminados");
  });
});
