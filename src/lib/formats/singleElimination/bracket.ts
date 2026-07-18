import { computeSeedOrder, nextPowerOfTwo } from "../shared/seeding";

export interface BracketMatch {
  id: string;
  round: number;
  slot: number;
  participants: [string | null, string | null];
  winner: string | null;
  isBye: boolean;
  nextMatchId: string | null;
  loserNextMatchId: string | null;
}

export interface SingleEliminationBracket {
  bracketSize: number;
  rounds: number;
  matches: BracketMatch[];
}

export interface SingleEliminationOptions {
  thirdPlaceMatch?: boolean;
}

function matchId(round: number, slot: number): string {
  return `R${round}-M${slot}`;
}

/**
 * Generates a single-elimination bracket for N players. When N is not a
 * power of 2, the bracket is padded with byes (assigned to the top seeds per
 * standard seeding convention) and bye matches auto-resolve their winner.
 */
export function generateSingleEliminationBracket(
  playerIds: string[],
  options: SingleEliminationOptions = {}
): SingleEliminationBracket {
  const n = playerIds.length;
  if (n < 2) {
    throw new Error("Eliminação simples exige pelo menos 2 participantes.");
  }

  const bracketSize = nextPowerOfTwo(n);
  const seedOrder = computeSeedOrder(bracketSize);
  const slots: (string | null)[] = seedOrder.map((seedNum) =>
    seedNum <= n ? playerIds[seedNum - 1] : null
  );

  const rounds = Math.log2(bracketSize);
  const matches: BracketMatch[] = [];

  let currentRoundSlots = slots;
  for (let round = 1; round <= rounds; round++) {
    const matchesInRound = currentRoundSlots.length / 2;
    const winners: (string | null)[] = [];

    for (let i = 0; i < matchesInRound; i++) {
      const slot = i + 1;
      const a = currentRoundSlots[2 * i];
      const b = currentRoundSlots[2 * i + 1];
      // Structural byes (padding for a non-power-of-2 player count) only
      // ever occur in round 1. From round 2 onward a null slot means "not
      // yet decided by its feeder match", not a bye — must stay unresolved.
      const isBye = round === 1 && (a === null) !== (b === null);
      const winner = isBye ? (a ?? b) : null;

      const nextRound = round + 1;
      const nextMatchIdValue =
        nextRound <= rounds ? matchId(nextRound, Math.ceil(slot / 2)) : null;

      matches.push({
        id: matchId(round, slot),
        round,
        slot,
        participants: [a, b],
        winner,
        isBye,
        nextMatchId: nextMatchIdValue,
        loserNextMatchId: null,
      });

      winners.push(winner);
    }

    currentRoundSlots = winners;
  }

  if (options.thirdPlaceMatch && n >= 4 && rounds >= 2) {
    const thirdPlaceId = "TERCEIRO-LUGAR";
    for (const semifinal of matches.filter((match) => match.round === rounds - 1)) {
      semifinal.loserNextMatchId = thirdPlaceId;
    }
    matches.push({
      id: thirdPlaceId,
      round: rounds,
      slot: 2,
      participants: [null, null],
      winner: null,
      isBye: false,
      nextMatchId: null,
      loserNextMatchId: null,
    });
  }

  return { bracketSize, rounds, matches };
}

/**
 * Records the winner of a match and propagates it into the next match's
 * participant slot. Mutates and returns the same bracket instance.
 */
export function recordResult(
  bracket: SingleEliminationBracket,
  matchIdToRecord: string,
  winnerId: string
): SingleEliminationBracket {
  const match = bracket.matches.find((m) => m.id === matchIdToRecord);
  if (!match) {
    throw new Error(`Match ${matchIdToRecord} not found`);
  }
  if (!match.participants.includes(winnerId)) {
    throw new Error(`${winnerId} is not a participant of match ${matchIdToRecord}`);
  }

  match.winner = winnerId;

  if (match.loserNextMatchId) {
    const loserId = match.participants.find((participant) => participant && participant !== winnerId) ?? null;
    if (loserId) {
      const thirdPlace = bracket.matches.find((candidate) => candidate.id === match.loserNextMatchId);
      if (thirdPlace) thirdPlace.participants[match.slot % 2 === 1 ? 0 : 1] = loserId;
    }
  }

  if (match.nextMatchId) {
    // A null slot here means "not yet decided by its own feeder match", not
    // a structural bye — real byes are only ever assigned at generation time
    // (round 1), so we must not auto-resolve later rounds from a null slot.
    const nextMatch = bracket.matches.find((m) => m.id === match.nextMatchId)!;
    const slotIndex = match.slot % 2 === 1 ? 0 : 1;
    nextMatch.participants[slotIndex] = winnerId;
  }

  return bracket;
}
