/** @typedef {{ turn: number, travel?: number, remainder?: number }} OrbitSelection */

/** The nearest detent for a selected planet, without wrapping the dial itself.
 * @param {number} turn @param {number} index @param {number} count */
export function nearestOrbitTurn(turn, index, count) {
  const delta = (((index - turn) % count) + count) % count;
  return turn + (delta > count / 2 ? delta - count : delta);
}

/** Keep the dial and its signed travel in the same commit.
 * @param {OrbitSelection} selection @param {number} turn @param {number} count
 * @param {number} [dragPosition] Last angle painted under the pointer, in detents.
 * @returns {OrbitSelection} */
export function commitOrbitTurn(selection, turn, count, dragPosition) {
  const delta = turn - selection.turn;
  if (delta === 0) return selection;
  // A full turn changes the dial's angle without showing a different list.
  if (delta % count === 0) return { ...selection, turn };
  // The list follows the overall direction. On release the trace travels
  // only the remaining distance, even if the finger passed the chosen slot.
  if (dragPosition !== undefined) return { turn, travel: delta, remainder: turn - dragPosition };
  return { turn, travel: delta };
}
