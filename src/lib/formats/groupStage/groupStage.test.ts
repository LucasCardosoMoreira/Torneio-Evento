import { describe, expect, it } from "vitest";
import { distributeIntoGroups, drawPotsIntoGroups, generateGroupMatches, groupName } from "./generator";
import { computeGroupStandings, computeQualified } from "./standings";
import {
  DEFAULT_GROUP_STAGE_CONFIG,
  type GroupEntrant,
  type GroupResult,
  type GroupStageConfig,
} from "./types";

const config: GroupStageConfig = { ...DEFAULT_GROUP_STAGE_CONFIG };

function entrants(n: number): GroupEntrant[] {
  return Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, seed: i + 1 }));
}

describe("distributeIntoGroups", () => {
  it("spreads every player across the requested groups", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    expect(groups).toHaveLength(2);
    const all = groups.flatMap((g) => g.memberIds);
    expect(new Set(all).size).toBe(8);
    expect(groups[0].memberIds).toHaveLength(4);
    expect(groups[1].memberIds).toHaveLength(4);
  });

  it("uses a snake draw so top seeds do not stack in one group", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    // Snake: A gets 1, B gets 2, then B gets 3, A gets 4...
    expect(groups[0].memberIds).toEqual(["P1", "P4", "P5", "P8"]);
    expect(groups[1].memberIds).toEqual(["P2", "P3", "P6", "P7"]);
  });

  it("handles groups of uneven size", () => {
    const groups = distributeIntoGroups(entrants(9), { ...config, groupCount: 2 });
    const sizes = groups.map((g) => g.memberIds.length).sort();
    expect(sizes).toEqual([4, 5]);
    expect(new Set(groups.flatMap((g) => g.memberIds)).size).toBe(9);
  });

  it("keeps every player exactly once when shuffling randomly", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2, distribution: "random" });
    expect(new Set(groups.flatMap((g) => g.memberIds)).size).toBe(8);
  });

  it("rejects a group count the field cannot fill", () => {
    expect(() => distributeIntoGroups(entrants(3), { ...config, groupCount: 2 })).toThrow(
      /insuficientes/
    );
  });

  it("names groups A, B, C…", () => {
    expect(groupName(0)).toBe("Grupo A");
    expect(groupName(2)).toBe("Grupo C");
  });

  it("sorteia vários participantes de cada pote, um por vez", () => {
    const pots = [
      ["P1", "P2", "P3", "P4"],
      ["P5", "P6", "P7", "P8"],
    ];
    const { groups, draws } = drawPotsIntoGroups(pots, 4, () => 0.5);

    expect(draws).toHaveLength(8);
    expect(draws.map((draw) => draw.potIndex)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(groups.every((group) => group.memberIds.length === 2)).toBe(true);
    for (const group of groups) {
      expect(group.memberIds.filter((id) => pots[0].includes(id))).toHaveLength(1);
      expect(group.memberIds.filter((id) => pots[1].includes(id))).toHaveLength(1);
    }
  });

  it("aceita pote maior do que a quantidade de grupos e inicia nova volta", () => {
    const pots = [
      ["P1", "P2", "P3", "P4"],
      ["P5", "P6", "P7", "P8"],
    ];
    const groups = distributeIntoGroups(entrants(8), {
      ...config,
      distribution: "pots",
      groupCount: 2,
      pots,
    }, () => 0.25);

    expect(groups.map((group) => group.memberIds.length)).toEqual([4, 4]);
    expect(new Set(groups.flatMap((group) => group.memberIds)).size).toBe(8);
    expect(groups.every((group) => group.memberIds.filter((id) => pots[0].includes(id)).length === 2)).toBe(true);
  });
});

describe("generateGroupMatches", () => {
  it("has every pair inside a group meet exactly once", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    const matches = generateGroupMatches(groups, config);
    // 2 groups of 4 -> C(4,2) = 6 matches each.
    expect(matches).toHaveLength(12);

    for (const group of groups) {
      const inGroup = matches.filter((m) => m.groupIndex === group.index);
      const keys = inGroup.map((m) => [m.p0, m.p1].sort().join("|"));
      expect(new Set(keys).size).toBe(6);
    }
  });

  it("never pairs players from different groups", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    const matches = generateGroupMatches(groups, config);
    for (const m of matches) {
      const members = groups[m.groupIndex].memberIds;
      expect(members).toContain(m.p0);
      expect(members).toContain(m.p1);
    }
  });

  it("doubles the fixtures for ida e volta, with sides swapped", () => {
    const groups = distributeIntoGroups(entrants(4), { ...config, groupCount: 1 });
    const single = generateGroupMatches(groups, config);
    const double = generateGroupMatches(groups, { ...config, doubleRound: true });
    expect(double).toHaveLength(single.length * 2);

    const first = double.find((m) => m.round === 1)!;
    const reverse = double.find((m) => m.p0 === first.p1 && m.p1 === first.p0);
    expect(reverse).toBeDefined();
  });

  it("permite três encontros entre cada par dentro do grupo", () => {
    const groups = distributeIntoGroups(entrants(4), { ...config, groupCount: 1 });
    const matches = generateGroupMatches(groups, { ...config, cycles: 3 });
    expect(matches).toHaveLength(18);
    expect(new Set(matches.map((match) => match.round))).toEqual(
      new Set([1, 2, 3, 4, 5, 6, 7, 8, 9])
    );

    const meetings = new Map<string, number>();
    for (const match of matches) {
      const key = [match.p0, match.p1].sort().join("|");
      meetings.set(key, (meetings.get(key) ?? 0) + 1);
    }
    expect([...meetings.values()]).toEqual(Array(6).fill(3));
    expect(new Set(matches.map((match) => match.cycle))).toEqual(new Set([1, 2, 3]));
  });

  it("handles an odd group by giving a bye instead of an invalid match", () => {
    const groups = distributeIntoGroups(entrants(5), { ...config, groupCount: 1 });
    const matches = generateGroupMatches(groups, config);
    // C(5,2) = 10 real matches, nobody paired with the bye placeholder.
    expect(matches).toHaveLength(10);
    expect(matches.some((m) => m.p0 === "__BYE__" || m.p1 === "__BYE__")).toBe(false);
  });

  it("never fields a player twice in the same round", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    const matches = generateGroupMatches(groups, config);
    const rounds = new Set(matches.map((m) => m.round));
    for (const round of rounds) {
      for (const group of groups) {
        const inRound = matches.filter((m) => m.round === round && m.groupIndex === group.index);
        const seen = inRound.flatMap((m) => [m.p0, m.p1]);
        expect(new Set(seen).size).toBe(seen.length);
      }
    }
  });
});

describe("computeGroupStandings", () => {
  const groups = distributeIntoGroups(entrants(4), { ...config, groupCount: 1 });
  const [group] = groups;
  const [a, b, c, d] = group.memberIds;

  it("ranks by points, then goal difference", () => {
    const results: GroupResult[] = [
      { groupIndex: 0, p0: a, p1: b, winner: a, scoreHome: 5, scoreAway: 0 },
      { groupIndex: 0, p0: c, p1: d, winner: c, scoreHome: 1, scoreAway: 0 },
    ];
    const table = computeGroupStandings(group, results, config);
    // a and c both on 3 points; a has the better difference.
    expect(table[0].playerId).toBe(a);
    expect(table[0].points).toBe(3);
    expect(table[0].goalDiff).toBe(5);
    expect(table[1].playerId).toBe(c);
    expect(table[1].goalDiff).toBe(1);
  });

  it("assigns 1-based positions", () => {
    const table = computeGroupStandings(group, [], config);
    expect(table.map((r) => r.position)).toEqual([1, 2, 3, 4]);
  });

  it("counts draws for both sides when draws are allowed", () => {
    const drawConfig = { ...config, allowDraw: true };
    const results: GroupResult[] = [
      { groupIndex: 0, p0: a, p1: b, winner: null, scoreHome: 2, scoreAway: 2 },
    ];
    const table = computeGroupStandings(group, results, drawConfig);
    const by = Object.fromEntries(table.map((r) => [r.playerId, r]));
    expect(by[a].points).toBe(1);
    expect(by[b].points).toBe(1);
    expect(by[a].draws).toBe(1);
  });

  it("ignores results from other groups", () => {
    const results: GroupResult[] = [
      { groupIndex: 1, p0: a, p1: b, winner: a, scoreHome: 3, scoreAway: 0 },
    ];
    const table = computeGroupStandings(group, results, config);
    expect(table.every((r) => r.points === 0)).toBe(true);
  });

  it("aplica pontuação própria de W.O. e a ordem configurada de desempate", () => {
    const results: GroupResult[] = [
      { groupIndex: 0, p0: a, p1: b, winner: a, scoreHome: 1, scoreAway: 0, resultType: "wo" },
      { groupIndex: 0, p0: c, p1: d, winner: c, scoreHome: 5, scoreAway: 4 },
    ];
    const table = computeGroupStandings(group, results, {
      ...config,
      pointsWo: 3,
      tiebreakers: ["points", "score_against", "score_for"],
    });
    expect(table[0].playerId).toBe(a);
    expect(table[0].points).toBe(3);
    expect(table[0].tiebreakReason).toBe("Pontos sofridos");
  });
});

describe("computeQualified", () => {
  it("advances the top N of each group, winners seeded first", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    const [g0, g1] = groups;
    const results: GroupResult[] = [
      { groupIndex: 0, p0: g0.memberIds[0], p1: g0.memberIds[1], winner: g0.memberIds[0], scoreHome: 1, scoreAway: 0 },
      { groupIndex: 1, p0: g1.memberIds[0], p1: g1.memberIds[1], winner: g1.memberIds[0], scoreHome: 1, scoreAway: 0 },
    ];
    const qualified = computeQualified(groups, results, { ...config, qualifyPerGroup: 2 });
    expect(qualified).toHaveLength(4);
    // The two group winners come first, so they are kept apart when seeded
    // into the next phase's bracket.
    expect(qualified.slice(0, 2)).toEqual(
      expect.arrayContaining([g0.memberIds[0], g1.memberIds[0]])
    );
  });

  it("adds the best remaining players when configured", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    const qualified = computeQualified(groups, [], {
      ...config,
      qualifyPerGroup: 2,
      bestRemaining: 1,
    });
    // 2 per group + 1 best third = 5.
    expect(qualified).toHaveLength(5);
    expect(new Set(qualified).size).toBe(5);
  });

  it("only compares best-remaining players at the same position", () => {
    const groups = distributeIntoGroups(entrants(8), { ...config, groupCount: 2 });
    const qualified = computeQualified(groups, [], {
      ...config,
      qualifyPerGroup: 2,
      bestRemaining: 2,
    });
    // The two 3rd places qualify; the 4th places never jump ahead of them.
    const thirds = groups.map((g) => g.memberIds[2]);
    const fourths = groups.map((g) => g.memberIds[3]);
    const extras = qualified.slice(4);
    expect(extras.every((id) => thirds.includes(id))).toBe(true);
    expect(extras.some((id) => fourths.includes(id))).toBe(false);
  });

  it("can ignore results against the last place of the larger group", () => {
    const groups = [
      { index: 0, name: "Grupo A", memberIds: ["A", "B", "C", "D"] },
      { index: 1, name: "Grupo B", memberIds: ["E", "F", "G"] },
    ];
    const results: GroupResult[] = [
      { groupIndex: 0, p0: "A", p1: "B", winner: "A", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 0, p0: "A", p1: "D", winner: "A", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 0, p0: "A", p1: "C", winner: "A", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 0, p0: "B", p1: "D", winner: "B", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 0, p0: "B", p1: "C", winner: "B", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 0, p0: "C", p1: "D", winner: "C", scoreHome: 5, scoreAway: 0 },
      { groupIndex: 1, p0: "E", p1: "F", winner: "E", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 1, p0: "E", p1: "G", winner: "E", scoreHome: 1, scoreAway: 0 },
      { groupIndex: 1, p0: "F", p1: "G", winner: null, scoreHome: 0, scoreAway: 0 },
    ];
    const qualified = computeQualified(groups, results, {
      ...config,
      allowDraw: true,
      qualifyPerGroup: 2,
      bestRemaining: 1,
      unequalComparison: "ignore_last",
    });
    expect(qualified.at(-1)).toBe("G");
  });
});
