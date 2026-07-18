import { computeSeedOrder, nextPowerOfTwo } from "../shared/seeding";

export const BYE = "__BYE__";

export interface DEMatch {
  id: string;
  bracketSection: "winners" | "losers" | "grandFinal";
  round: number;
  slot: number;
  participants: [string | null, string | null];
  winner: string | null;
  isBye: boolean;
  winnerNextMatchId: string | null;
  winnerNextSlotIndex: 0 | 1 | null;
  /** Only set on winners-bracket matches whose loser drops into the losers bracket. */
  loserNextMatchId: string | null;
  loserNextSlotIndex: 0 | 1 | null;
}

export interface DoubleEliminationBracket {
  bracketSize: number;
  matches: DEMatch[];
  allowGrandFinalReset: boolean;
}

type Entrant = { kind: "wbLoser" | "lbWinner"; matchId: string };

function findMatch(matches: DEMatch[], id: string): DEMatch {
  const match = matches.find((m) => m.id === id);
  if (!match) throw new Error(`Match ${id} not found`);
  return match;
}

/**
 * Fills a participant slot and, if that leaves the match facing a permanent
 * BYE, auto-resolves the winner and recursively cascades it into whatever
 * comes next (a match can be several bye-hops removed from a real player).
 */
function setSlotAndCascade(
  matches: DEMatch[],
  matchId: string,
  slotIndex: 0 | 1,
  value: string
) {
  const match = findMatch(matches, matchId);
  match.participants[slotIndex] = value;
  const [a, b] = match.participants;
  if (!match.winner && a !== null && b !== null && (a === BYE) !== (b === BYE)) {
    const winner = a === BYE ? b : a;
    match.winner = winner;
    match.isBye = true;
    if (match.winnerNextMatchId) {
      setSlotAndCascade(matches, match.winnerNextMatchId, match.winnerNextSlotIndex!, winner);
    }
  }
}

/** Interleaves two entrant lists 1:1 so sequential pairing lines them up correctly. */
function interleave(a: Entrant[], b: Entrant[]): Entrant[] {
  const out: Entrant[] = [];
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i]) out.push(a[i]);
    if (b[i]) out.push(b[i]);
  }
  return out;
}

/**
 * Generates a double-elimination bracket (winners + losers bracket, Evo
 * style) for N players. Non-power-of-2 N is padded with byes in the winners
 * bracket round 1, same as single elimination; any resulting unevenness in
 * the losers bracket is resolved with the same bye mechanism, round by
 * round, rather than a single hardcoded shape.
 */
export function generateDoubleEliminationBracket(
  playerIds: string[],
  options?: { allowGrandFinalReset?: boolean }
): DoubleEliminationBracket {
  const n = playerIds.length;
  if (n < 2) {
    throw new Error("Eliminação dupla exige pelo menos 2 participantes.");
  }

  const bracketSize = nextPowerOfTwo(n);
  const k = Math.log2(bracketSize);
  const seedOrder = computeSeedOrder(bracketSize);
  const slots: (string | null)[] = seedOrder.map((seedNum) =>
    seedNum <= n ? playerIds[seedNum - 1] : null
  );

  const matches: DEMatch[] = [];

  function createMatch(m: Omit<DEMatch, "winner" | "isBye">): DEMatch {
    const full: DEMatch = { ...m, winner: null, isBye: false };
    matches.push(full);
    return full;
  }

  // ---- Winners bracket ----
  const wbMatchIdsByRound: string[][] = [];
  let currentSlots = slots;
  for (let round = 1; round <= k; round++) {
    const count = currentSlots.length / 2;
    const roundIds: string[] = [];
    const winnersOut: (string | null)[] = [];

    for (let i = 0; i < count; i++) {
      const slotNum = i + 1;
      const id = `WB-R${round}-M${slotNum}`;
      const a = currentSlots[2 * i];
      const b = currentSlots[2 * i + 1];
      const match = createMatch({
        id,
        bracketSection: "winners",
        round,
        slot: slotNum,
        participants: [a, b],
        winnerNextMatchId: null,
        winnerNextSlotIndex: null,
        loserNextMatchId: null,
        loserNextSlotIndex: null,
      });
      if (round === 1 && (a === null) !== (b === null)) {
        match.winner = a ?? b;
        match.isBye = true;
      }
      roundIds.push(id);
      winnersOut.push(match.winner);
    }

    wbMatchIdsByRound.push(roundIds);
    currentSlots = winnersOut;
  }

  for (let round = 1; round < k; round++) {
    const thisRoundIds = wbMatchIdsByRound[round - 1];
    const nextRoundIds = wbMatchIdsByRound[round];
    thisRoundIds.forEach((id, i) => {
      const match = findMatch(matches, id);
      const nextId = nextRoundIds[Math.floor(i / 2)];
      const nextSlot: 0 | 1 = i % 2 === 0 ? 0 : 1;
      match.winnerNextMatchId = nextId;
      match.winnerNextSlotIndex = nextSlot;
      if (match.winner) {
        setSlotAndCascade(matches, nextId, nextSlot, match.winner);
      }
    });
  }

  // ---- Losers bracket ----
  let lbRoundNum = 0;

  function runLBRound(entrants: Entrant[]): Entrant[] {
    lbRoundNum++;
    const roundNum = lbRoundNum;
    const nextEntrants: Entrant[] = [];
    let slot = 0;

    for (let i = 0; i < entrants.length; i += 2) {
      slot++;
      const id = `LB-R${roundNum}-M${slot}`;
      const a = entrants[i];
      const b = entrants[i + 1];
      createMatch({
        id,
        bracketSection: "losers",
        round: roundNum,
        slot,
        participants: [null, b ? null : BYE],
        winnerNextMatchId: null,
        winnerNextSlotIndex: null,
        loserNextMatchId: null,
        loserNextSlotIndex: null,
      });
      wireEntrant(a, id, 0);
      if (b) wireEntrant(b, id, 1);
      nextEntrants.push({ kind: "lbWinner", matchId: id });
    }

    return nextEntrants;
  }

  function wireEntrant(entrant: Entrant, targetMatchId: string, slotIndex: 0 | 1) {
    const source = findMatch(matches, entrant.matchId);
    if (entrant.kind === "wbLoser") {
      source.loserNextMatchId = targetMatchId;
      source.loserNextSlotIndex = slotIndex;
      // Real WB matches never have a known loser at construction time, so
      // there is nothing to cascade yet.
    } else {
      source.winnerNextMatchId = targetMatchId;
      source.winnerNextSlotIndex = slotIndex;
      if (source.winner) {
        setSlotAndCascade(matches, targetMatchId, slotIndex, source.winner);
      }
    }
  }

  let survivors: Entrant[] = [];
  for (let r = 1; r <= k; r++) {
    const wbRoundIds =
      r === 1
        ? wbMatchIdsByRound[0].filter((id) => !findMatch(matches, id).isBye)
        : wbMatchIdsByRound[r - 1];
    const wbEntrants: Entrant[] = wbRoundIds.map((matchId) => ({ kind: "wbLoser", matchId }));

    if (r === 1) {
      survivors = runLBRound(wbEntrants);
    } else {
      survivors = runLBRound(interleave(survivors, wbEntrants));
      if (r < k) {
        survivors = runLBRound(survivors);
      }
    }
  }

  // ---- Grand final ----
  const gf1Id = "GF-M1";
  createMatch({
    id: gf1Id,
    bracketSection: "grandFinal",
    round: 1,
    slot: 1,
    participants: [null, null],
    winnerNextMatchId: null,
    winnerNextSlotIndex: null,
    loserNextMatchId: null,
    loserNextSlotIndex: null,
  });

  const wbFinal = findMatch(matches, wbMatchIdsByRound[k - 1][0]);
  wbFinal.winnerNextMatchId = gf1Id;
  wbFinal.winnerNextSlotIndex = 0;

  wireEntrant(survivors[0], gf1Id, 1);

  createMatch({
    id: "GF-M2",
    bracketSection: "grandFinal",
    round: 2,
    slot: 1,
    participants: [null, null],
    winnerNextMatchId: null,
    winnerNextSlotIndex: null,
    loserNextMatchId: null,
    loserNextSlotIndex: null,
  });

  return {
    bracketSize,
    matches,
    allowGrandFinalReset: options?.allowGrandFinalReset ?? true,
  };
}

/**
 * Records the winner of a real (playable) match, propagating the winner
 * forward and, for winners-bracket matches, dropping the loser into the
 * losers bracket. Grand-final game 1 is special-cased: if the losers-bracket
 * finalist wins it, a reset match (GF-M2) is activated for the decider.
 */
export function recordResult(
  bracket: DoubleEliminationBracket,
  matchId: string,
  winnerId: string
): DoubleEliminationBracket {
  const match = findMatch(bracket.matches, matchId);
  if (match.winner !== null) {
    throw new Error(`Match ${matchId} already has a recorded result`);
  }
  if (!match.participants.includes(winnerId)) {
    throw new Error(`${winnerId} is not a participant of match ${matchId}`);
  }

  match.winner = winnerId;
  const loserId = match.participants[0] === winnerId ? match.participants[1] : match.participants[0];

  if (matchId === "GF-M1") {
    const wbSideWon = winnerId === match.participants[0];
    if (!wbSideWon && bracket.allowGrandFinalReset) {
      const reset = findMatch(bracket.matches, "GF-M2");
      reset.participants = [...match.participants] as [string, string];
    }
    return bracket;
  }

  if (match.winnerNextMatchId) {
    setSlotAndCascade(bracket.matches, match.winnerNextMatchId, match.winnerNextSlotIndex!, winnerId);
  }
  if (match.loserNextMatchId && loserId) {
    setSlotAndCascade(bracket.matches, match.loserNextMatchId, match.loserNextSlotIndex!, loserId);
  }

  return bracket;
}
