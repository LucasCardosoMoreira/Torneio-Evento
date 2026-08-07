import {
  MAX_MATCHES_PER_OPPONENT,
  MIN_MATCHES_PER_OPPONENT,
  type RoundRobinPairing,
  type RoundRobinSchedule,
} from "./types";

/** Método do círculo: ninguém disputa duas partidas na mesma rodada. */
export function generateRoundRobinSchedule(
  participantIds: string[],
  cycles = 1
): RoundRobinSchedule {
  if (participantIds.length < 2) throw new Error("Pontos corridos exige ao menos 2 participantes.");
  if (
    !Number.isInteger(cycles) ||
    cycles < MIN_MATCHES_PER_OPPONENT ||
    cycles > MAX_MATCHES_PER_OPPONENT
  ) {
    throw new Error(
      `As partidas contra cada adversário devem ficar entre ${MIN_MATCHES_PER_OPPONENT} e ${MAX_MATCHES_PER_OPPONENT}.`
    );
  }
  if (new Set(participantIds).size !== participantIds.length) {
    throw new Error("Um participante não pode aparecer duas vezes na mesma fase.");
  }

  const base: (string | null)[] = participantIds.length % 2 === 0
    ? [...participantIds]
    : [...participantIds, null];
  const first = base[0];
  let rotating = base.slice(1);
  const roundsPerCycle = base.length - 1;
  const pairings: RoundRobinPairing[] = [];
  const byes: Record<number, string[]> = {};
  let position = 0;

  const cycleRounds: { p0: string; p1: string }[][] = [];
  for (let round = 0; round < roundsPerCycle; round++) {
    const arranged = [first, ...rotating];
    const current: { p0: string; p1: string }[] = [];
    const resting: string[] = [];
    for (let index = 0; index < arranged.length / 2; index++) {
      const left = arranged[index];
      const right = arranged[arranged.length - 1 - index];
      if (left === null || right === null) {
        const present = left ?? right;
        if (present) resting.push(present);
      } else {
        current.push(round % 2 === 0 ? { p0: left, p1: right } : { p0: right, p1: left });
      }
    }
    cycleRounds.push(current);
    byes[round + 1] = resting;
    rotating = [rotating[rotating.length - 1], ...rotating.slice(0, -1)];
  }

  for (let leg = 1; leg <= cycles; leg++) {
    cycleRounds.forEach((roundPairs, index) => {
      const round = (leg - 1) * roundsPerCycle + index + 1;
      byes[round] = [...(byes[index + 1] ?? [])];
      for (const pair of roundPairs) {
        position++;
        pairings.push({
          round,
          position,
          p0: leg % 2 === 1 ? pair.p0 : pair.p1,
          p1: leg % 2 === 1 ? pair.p1 : pair.p0,
          leg,
        });
      }
    });
  }

  return { rounds: roundsPerCycle * cycles, pairings, byes };
}
