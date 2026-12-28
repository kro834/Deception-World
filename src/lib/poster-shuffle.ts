// The original Fisher–Yates shuffle chose its result on its first swap.
// Draw that slot directly. The rest of the deck never has to be permuted.
function pick(length: number, random: Pick<Crypto, "getRandomValues"> | undefined) {
  if (length < 2) return 0;
  if (!random?.getRandomValues) return Math.floor(Math.random() * length);
  const value = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / length) * length;
  do {
    random.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % length;
}

/** Each mounted poster rail owns its history. A cancelled request, temporary
 * preview or failed decode must never use up a print in the current round. */
export function drawPoster(count: number, current: number, seen: Set<number>, random: Crypto) {
  const others = Array.from({ length: count }, (_, i) => i).filter((i) => i !== current);
  const unseen = others.filter((i) => !seen.has(i));
  const restart = unseen.length === 0;
  const pool = restart ? others : unseen;
  const index = pool[pick(pool.length, random)] ?? current;
  return {
    index,
    accept() {
      if (restart) seen.clear();
      seen.add(current);
      seen.add(index);
    },
  };
}
