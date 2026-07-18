export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * Standard tournament seeding order (as used in NCAA-style brackets): for a
 * bracket of size `size` (a power of 2), returns the seed number that should
 * occupy each slot, arranged so higher seeds meet later and no two byes
 * (seed numbers beyond the real player count) end up facing each other in
 * round 1, as long as byes are less than half the bracket.
 */
export function computeSeedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length;
    const next: number[] = [];
    for (const s of order) {
      next.push(s, 2 * n + 1 - s);
    }
    order = next;
  }
  return order;
}
