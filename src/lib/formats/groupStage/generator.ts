import {
  groupStageCycles,
  type Group,
  type GroupEntrant,
  type GroupMatch,
  type GroupStageConfig,
  type PotDraw,
} from "./types";
import {
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
} from "../roundRobin/types";

const GROUP_NAMES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function groupName(index: number): string {
  return `Grupo ${GROUP_NAMES[index] ?? index + 1}`;
}

/**
 * Sorteia cada pote separadamente, retirando um nome por vez. Em cada volta,
 * um grupo recebe no máximo um nome daquele pote. Se o pote tiver mais nomes
 * do que grupos, uma nova volta começa pelos grupos que estão menores.
 */
export function drawPotsIntoGroups(
  pots: string[][],
  groupCount: number,
  rng: () => number = Math.random
): { groups: Group[]; draws: PotDraw[] } {
  if (!Number.isInteger(groupCount) || groupCount < 1) {
    throw new Error("A fase de grupos precisa de pelo menos 1 grupo.");
  }
  if (pots.length === 0 || pots.some((pot) => pot.length === 0)) {
    throw new Error("Defina ao menos um participante em cada pote.");
  }

  const groups: Group[] = Array.from({ length: groupCount }, (_, index) => ({
    index,
    name: groupName(index),
    memberIds: [],
  }));
  const draws: PotDraw[] = [];

  pots.forEach((pot, potIndex) => {
    const shuffled = [...pot];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const chosen = Math.floor(rng() * (index + 1));
      [shuffled[index], shuffled[chosen]] = [shuffled[chosen], shuffled[index]];
    }

    let cursor = 0;
    while (cursor < shuffled.length) {
      const cycleOrder = [...groups].sort((a, b) => {
        const sizeDifference = a.memberIds.length - b.memberIds.length;
        if (sizeDifference !== 0) return sizeDifference;
        const rotatedA = (a.index - potIndex + groupCount) % groupCount;
        const rotatedB = (b.index - potIndex + groupCount) % groupCount;
        return rotatedA - rotatedB;
      });

      for (const group of cycleOrder) {
        const participantId = shuffled[cursor];
        if (!participantId) break;
        group.memberIds.push(participantId);
        draws.push({
          potIndex,
          drawNumber: cursor + 1,
          participantId,
          groupIndex: group.index,
        });
        cursor++;
      }
    }
  });

  return { groups, draws };
}

/**
 * Splits entrants into groups.
 *
 * "seeded" uses the snake draw (A,B,C,C,B,A…) so seeding strength is spread
 * evenly — straight dealing would stack the top seeds into group A.
 * "random" shuffles first, then deals the same way.
 */
export function distributeIntoGroups(
  entrants: GroupEntrant[],
  config: GroupStageConfig,
  rng: () => number = Math.random
): Group[] {
  const { groupCount } = config;
  if (groupCount < 1) throw new Error("A fase de grupos precisa de pelo menos 1 grupo.");
  if (entrants.length < groupCount * 2) {
    throw new Error(
      `Jogadores insuficientes: ${groupCount} grupos precisam de pelo menos ${groupCount * 2} jogadores.`
    );
  }

  let ordered = [...entrants].sort((a, b) => a.seed - b.seed);

  if (config.distribution === "manual") {
    const manual = config.manualGroups ?? [];
    if (manual.length !== groupCount) {
      throw new Error("A distribuição manual precisa definir todos os grupos.");
    }
    const validIds = new Set(entrants.map((entrant) => entrant.id));
    const used = manual.flatMap((group) => group.memberIds);
    if (used.length !== entrants.length || new Set(used).size !== used.length || used.some((id) => !validIds.has(id))) {
      throw new Error("A distribuição manual deve usar cada participante exatamente uma vez.");
    }
    return manual.map((group, index) => ({
      index,
      name: group.name?.trim() || groupName(index),
      memberIds: [...group.memberIds],
    }));
  }

  if (config.distribution === "pots") {
    const pots = config.pots ?? [];
    const validIds = new Set(entrants.map((entrant) => entrant.id));
    const used = pots.flat();
    if (used.length !== entrants.length || new Set(used).size !== used.length || used.some((id) => !validIds.has(id))) {
      throw new Error("Os potes devem usar cada participante exatamente uma vez.");
    }
    return drawPotsIntoGroups(pots, groupCount, rng).groups;
  }

  if (config.distribution === "random") {
    ordered = [...ordered];
    for (let i = ordered.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    }
  }

  const groups: Group[] = Array.from({ length: groupCount }, (_, index) => ({
    index,
    name: groupName(index),
    memberIds: [],
  }));

  const requestedSizes = config.groupSizes;
  if (requestedSizes?.length) {
    if (
      requestedSizes.length !== groupCount ||
      requestedSizes.some((size) => !Number.isInteger(size) || size < 2) ||
      requestedSizes.reduce((sum, size) => sum + size, 0) !== entrants.length
    ) {
      throw new Error("Os tamanhos informados para os grupos são inválidos.");
    }
    let cursor = 0;
    requestedSizes.forEach((size, groupIndex) => {
      groups[groupIndex].memberIds = ordered.slice(cursor, cursor + size).map((entrant) => entrant.id);
      cursor += size;
    });
    return groups;
  }

  ordered.forEach((entrant, i) => {
    const row = Math.floor(i / groupCount);
    const col = i % groupCount;
    // Snake: every other row is dealt right-to-left.
    const groupIndex = config.distribution === "serpentine" || config.distribution === "seeded"
      ? (row % 2 === 0 ? col : groupCount - 1 - col)
      : col;
    groups[groupIndex].memberIds.push(entrant.id);
  });

  return groups;
}

/**
 * Round-robin inside each group via the circle method, so each round is a set
 * of simultaneous matches rather than an arbitrary list. Odd groups get a bye
 * (the round simply has one fewer match).
 */
export function generateGroupMatches(
  groups: Group[],
  config: GroupStageConfig
): GroupMatch[] {
  const matches: GroupMatch[] = [];
  const cycles = groupStageCycles(config);
  if (
    !Number.isInteger(cycles) ||
    cycles < MIN_MATCHES_PER_OPPONENT ||
    cycles > MAX_MATCHES_PER_OPPONENT
  ) {
    throw new Error(
      `As partidas contra cada adversário devem ficar entre ${MIN_MATCHES_PER_OPPONENT} e ${MAX_MATCHES_PER_OPPONENT}.`
    );
  }

  for (const group of groups) {
    const members = [...group.memberIds];
    const hasBye = members.length % 2 === 1;
    if (hasBye) members.push("__BYE__");

    const n = members.length;
    const roundsCount = n - 1;
    let rotating = members.slice(1);
    const fixed = members[0];
    let position = 0;

    const cycleRounds: Array<Array<{ p0: string; p1: string }>> = [];
    for (let round = 1; round <= roundsCount; round++) {
      const arranged = [fixed, ...rotating];
      const roundPairs: Array<{ p0: string; p1: string }> = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arranged[i];
        const b = arranged[n - 1 - i];
        if (a === "__BYE__" || b === "__BYE__") continue;
        roundPairs.push({ p0: a, p1: b });
      }
      cycleRounds.push(roundPairs);
      rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
    }

    for (let cycle = 1; cycle <= cycles; cycle++) {
      cycleRounds.forEach((roundPairs, roundIndex) => {
        const round = (cycle - 1) * roundsCount + roundIndex + 1;
        for (const pair of roundPairs) {
          position++;
          matches.push({
            groupIndex: group.index,
            round,
            position,
            p0: cycle % 2 === 1 ? pair.p0 : pair.p1,
            p1: cycle % 2 === 1 ? pair.p1 : pair.p0,
            cycle,
          });
        }
      });
    }
  }

  return matches;
}
