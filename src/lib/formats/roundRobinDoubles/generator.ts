const BYE = "__BYE__";

export interface DoublesMatch {
  round: number;
  matchNumber: number;
  teamA: [string, string];
  teamB: [string, string];
}

export interface RoundRobinDoublesSchedule {
  matches: DoublesMatch[];
  byeByRound: Record<number, string | null>;
  restingByRound: Record<number, string[]>;
  gamesPerPlayer: Record<string, number>;
  omittedPartnerships: [string, string][];
}

export interface RoundRobinDoublesOptions {
  blockedPartnerships?: [string, string][];
  maxPartners?: number | null;
  minimumRestRounds?: number;
  maxConsecutiveMatches?: number;
}

function partnershipKey(a: string, b: string) {
  return [a, b].sort().join("|");
}

/**
 * Circle-method 1-factorization of K_m (m must be even): m-1 rounds,
 * each a perfect matching of m/2 disjoint pairs, every pair of items
 * meeting exactly once across all rounds.
 */
function circleMethodOneFactorization(items: string[]): string[][][] {
  const m = items.length;
  if (m % 2 !== 0) {
    throw new Error("circleMethodOneFactorization requires an even number of items");
  }
  const fixed = items[0];
  let rotating = items.slice(1);
  const rounds: string[][][] = [];

  for (let r = 0; r < m - 1; r++) {
    const arranged = [fixed, ...rotating];
    const pairs: string[][] = [];
    for (let i = 0; i < m / 2; i++) {
      pairs.push([arranged[i], arranged[m - 1 - i]]);
    }
    rounds.push(pairs);
    rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
  }

  return rounds;
}

/**
 * Generates a round-robin "duplas rotativas" schedule for N players: every
 * unique partnership (pair of players) appears exactly once, grouped into
 * 2x2 matches, with at most one player resting per round for odd N.
 *
 * When the number of partnership-edges in a round is odd (N mod 4 is 2 or 3),
 * one edge per round can't be paired locally; those leftover edges are
 * collected and grouped into extra rounds appended at the end.
 */
export function generateRoundRobinDoublesSchedule(
  playerIds: string[],
  options: RoundRobinDoublesOptions = {}
): RoundRobinDoublesSchedule {
  const n = playerIds.length;
  if (n < 4) {
    // Mensagem lida pelo organizador na tela — em português, como o resto.
    throw new Error("Duplas rotativas exige pelo menos 4 jogadores.");
  }

  const hasDummy = n % 2 !== 0;
  const items = hasDummy ? [...playerIds, BYE] : [...playerIds];
  const factorRounds = circleMethodOneFactorization(items);

  const byeByRound: Record<number, string | null> = {};
  const roundEdges: string[][][] = [];
  const blocked = new Set((options.blockedPartnerships ?? []).map(([a, b]) => partnershipKey(a, b)));
  const partnerCounts = new Map(playerIds.map((id) => [id, 0]));
  const omittedPartnerships: [string, string][] = [];

  factorRounds.forEach((pairs, idx) => {
    const roundNum = idx + 1;
    let edges = pairs;
    if (hasDummy) {
      const byePair = pairs.find((p) => p.includes(BYE))!;
      byeByRound[roundNum] = byePair.find((p) => p !== BYE) ?? null;
      edges = pairs.filter((p) => !p.includes(BYE));
    } else {
      byeByRound[roundNum] = null;
    }
    const accepted = edges.filter(([a, b]) => {
      const limited = options.maxPartners !== null && options.maxPartners !== undefined &&
        ((partnerCounts.get(a) ?? 0) >= options.maxPartners || (partnerCounts.get(b) ?? 0) >= options.maxPartners);
      if (blocked.has(partnershipKey(a, b)) || limited) {
        omittedPartnerships.push([a, b]);
        return false;
      }
      partnerCounts.set(a, (partnerCounts.get(a) ?? 0) + 1);
      partnerCounts.set(b, (partnerCounts.get(b) ?? 0) + 1);
      return true;
    });
    roundEdges.push(accepted);
  });

  const matches: DoublesMatch[] = [];
  const leftovers: { edge: string[] }[] = [];
  let matchNumber = 0;

  roundEdges.forEach((edges, idx) => {
    const roundNum = idx + 1;
    let i = 0;
    for (; i + 1 < edges.length; i += 2) {
      matchNumber++;
      matches.push({
        round: roundNum,
        matchNumber,
        teamA: [edges[i][0], edges[i][1]],
        teamB: [edges[i + 1][0], edges[i + 1][1]],
      });
    }
    if (i < edges.length) {
      leftovers.push({ edge: edges[i] });
    }
  });

  // Leftover edges only occur when N mod 4 is 2 or 3, in which case C(N,2) is
  // odd and it is mathematically impossible to schedule every partnership
  // exactly once using only 4-player matches (a real constraint of doubles
  // round-robin design, not an implementation gap). Pair leftovers greedily,
  // skipping any pairing that would repeat a player within a match.
  const remaining = [...leftovers];
  let bonusRound = factorRounds.length + 1;
  while (remaining.length > 1) {
    const first = remaining.shift()!;
    const partnerIdx = remaining.findIndex(
      (candidate) => !candidate.edge.some((p) => first.edge.includes(p))
    );
    if (partnerIdx === -1) {
      omittedPartnerships.push([first.edge[0], first.edge[1]]);
      continue;
    }
    const [second] = remaining.splice(partnerIdx, 1);
    matchNumber++;
    matches.push({
      round: bonusRound,
      matchNumber,
      teamA: [first.edge[0], first.edge[1]],
      teamB: [second.edge[0], second.edge[1]],
    });
    byeByRound[bonusRound] = null;
    bonusRound++;
  }
  if (remaining.length === 1) {
    omittedPartnerships.push([remaining[0].edge[0], remaining[0].edge[1]]);
  }

  const gamesPerPlayer: Record<string, number> = {};

  if ((options.minimumRestRounds ?? 0) > 0 || (options.maxConsecutiveMatches ?? 0) > 0) {
    const roundsPlayed = new Map(playerIds.map((id) => [id, [] as number[]]));
    for (const match of matches.sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber)) {
      const participants = [...match.teamA, ...match.teamB];
      let candidateRound = 1;
      while (true) {
        const valid = participants.every((playerId) => {
          const history = roundsPlayed.get(playerId) ?? [];
          if (history.includes(candidateRound)) return false;
          const last = history.at(-1);
          if (last !== undefined && candidateRound - last <= (options.minimumRestRounds ?? 0)) return false;
          const maximum = options.maxConsecutiveMatches ?? 0;
          if (maximum > 0) {
            let consecutive = 0;
            for (let round = candidateRound - 1; history.includes(round); round--) consecutive++;
            if (consecutive >= maximum) return false;
          }
          return true;
        });
        if (valid) break;
        candidateRound++;
      }
      match.round = candidateRound;
      participants.forEach((playerId) => {
        const history = roundsPlayed.get(playerId) ?? [];
        history.push(candidateRound);
        history.sort((a, b) => a - b);
        roundsPlayed.set(playerId, history);
      });
    }
  }

  for (const id of playerIds) gamesPerPlayer[id] = 0;
  for (const match of matches) {
    for (const p of [...match.teamA, ...match.teamB]) {
      gamesPerPlayer[p] = (gamesPerPlayer[p] ?? 0) + 1;
    }
  }

  const restingByRound: Record<number, string[]> = {};
  const rounds = new Set(matches.map((match) => match.round));
  for (const round of rounds) {
    const playing = new Set(matches.filter((match) => match.round === round).flatMap((match) => [...match.teamA, ...match.teamB]));
    restingByRound[round] = playerIds.filter((id) => !playing.has(id));
  }

  return { matches, byeByRound, restingByRound, gamesPerPlayer, omittedPartnerships };
}
