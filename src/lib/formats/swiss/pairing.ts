import { computeSwissStandings, playedPairs } from "./standings";
import type { SwissConfig, SwissEntrant, SwissPairing, SwissResult, SwissStanding } from "./types";

function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

/**
 * Picks who sits out an odd round: the lowest-ranked player who has not had a
 * bye yet. A player never gets a second bye while someone else has had none.
 */
function chooseBye(ordered: SwissStanding[]): SwissStanding {
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (ordered[i].byes === 0) return ordered[i];
  }
  // Everyone already had one (rounds > players): fall back to the lowest ranked
  // among those with the fewest byes.
  return [...ordered].sort((a, b) => a.byes - b.byes || ordered.indexOf(b) - ordered.indexOf(a))[0];
}

/**
 * Pairs an ordered pool, refusing rematches.
 *
 * Players are already sorted by score, so trying opponents nearest in the list
 * first means we pair within a score group before floating anyone down. It
 * backtracks: a greedy pass can strand the last two players on a rematch even
 * when a valid pairing of the whole pool exists.
 *
 * Returns null when no rematch-free pairing of this pool exists at all.
 */
function pairPool(pool: SwissStanding[], played: Set<string>): [string, string][] | null {
  if (pool.length === 0) return [];

  const [first, ...rest] = pool;
  for (let i = 0; i < rest.length; i++) {
    const opponent = rest[i];
    if (played.has(pairKey(first.playerId, opponent.playerId))) continue;

    const remaining = rest.filter((_, j) => j !== i);
    const sub = pairPool(remaining, played);
    if (sub) return [[first.playerId, opponent.playerId], ...sub];
  }

  return null;
}

export type SwissRoundPlan = {
  pairings: SwissPairing[];
  /** True when rematches were unavoidable and had to be allowed. */
  hadToRepeat: boolean;
};

/**
 * Builds the next Swiss round.
 *
 * Round 1 has no scores to pair on, so it uses the standard seeded split: the
 * top half plays the bottom half (1 vs 5, 2 vs 6, …). Later rounds pair by
 * score, closest-ranked first, never repeating a previous encounter.
 */
export function generateSwissRound(
  entrants: SwissEntrant[],
  results: SwissResult[],
  config: SwissConfig,
  rng: () => number = Math.random
): SwissRoundPlan {
  if (entrants.length < 2) {
    throw new Error("O sistema suíço precisa de pelo menos 2 jogadores.");
  }

  const playedRounds = results.length > 0 ? Math.max(...results.map((r) => r.round)) : 0;
  const round = playedRounds + 1;

  if (round > config.rounds) {
    throw new Error(
      `Este sistema suíço foi configurado com ${config.rounds} rodadas e todas já foram geradas.`
    );
  }

  const standings = computeSwissStandings(entrants, results, config);
  const played = playedPairs(results);

  const pairings: SwissPairing[] = [];
  let pool = standings;

  if (pool.length % 2 === 1) {
    const manualByeId = round === 1 && config.firstRound === "manual"
      ? config.manualFirstRound?.find(([, p1]) => p1 === null)?.[0]
      : undefined;
    const bye = pool.find((standing) => standing.playerId === manualByeId) ?? chooseBye(pool);
    pool = pool.filter((s) => s.playerId !== bye.playerId);
    pairings.push({ round, position: 0, p0: bye.playerId, p1: null });
  }

  let pairs: [string, string][] | null;
  let hadToRepeat = false;

  if (round === 1) {
    const bySeed = [...pool].sort((a, b) => a.seed - b.seed);
    const firstRound = config.firstRound ?? "split";
    if (firstRound === "manual") {
      const configured = (config.manualFirstRound ?? []).filter(([, p1]) => p1 !== null);
      const expected = new Set(pool.map((standing) => standing.playerId));
      const used = configured.flatMap(([p0, p1]) => p1 ? [p0, p1] : [p0]);
      if (
        used.length !== pool.length ||
        new Set(used).size !== used.length ||
        used.some((id) => !expected.has(id)) ||
        configured.some(([, p1]) => p1 === null)
      ) {
        throw new Error("O pareamento manual da primeira rodada deve usar cada participante exatamente uma vez.");
      }
      pairs = configured.map(([p0, p1]) => [p0, p1 as string]);
    } else if (firstRound === "random") {
      const shuffled = [...bySeed];
      for (let index = shuffled.length - 1; index > 0; index--) {
        const chosen = Math.floor(rng() * (index + 1));
        [shuffled[index], shuffled[chosen]] = [shuffled[chosen], shuffled[index]];
      }
      pairs = [];
      for (let index = 0; index < shuffled.length; index += 2) {
        pairs.push([shuffled[index].playerId, shuffled[index + 1].playerId]);
      }
    } else if (firstRound === "seeded") {
      pairs = [];
      for (let index = 0; index < bySeed.length; index += 2) {
        pairs.push([bySeed[index].playerId, bySeed[index + 1].playerId]);
      }
    } else {
      // Metade superior contra metade inferior: 1 x 5, 2 x 6 etc.
      const half = bySeed.length / 2;
      pairs = bySeed.slice(0, half).map((p, i) => [p.playerId, bySeed[half + i].playerId]);
    }
  } else {
    pairs = pairPool(pool, played);
    if (!pairs) {
      // Every rematch-free pairing is exhausted (small field, many rounds).
      // Pairing by score anyway beats refusing to run the round — but the
      // caller is told so it can warn the organiser.
      hadToRepeat = true;
      pairs = [];
      for (let i = 0; i + 1 < pool.length; i += 2) {
        pairs.push([pool[i].playerId, pool[i + 1].playerId]);
      }
    }
  }

  pairs.forEach(([p0, p1], i) => {
    pairings.push({ round, position: i + 1, p0, p1 });
  });

  // Renumber so the bye (added first) doesn't keep position 0.
  pairings.forEach((p, i) => {
    p.position = i + 1;
  });

  return { pairings, hadToRepeat };
}

/** True once every round configured has been played out. */
export function isSwissComplete(results: SwissResult[], config: SwissConfig): boolean {
  const playedRounds = results.length > 0 ? Math.max(...results.map((r) => r.round)) : 0;
  if (playedRounds < config.rounds) return false;
  return results.every((r) => r.p1 === null || r.winner !== null || config.allowDraw);
}
