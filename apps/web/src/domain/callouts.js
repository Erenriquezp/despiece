// Where the names of the systems go around the bike (Explore, wide screens): two columns, ordered so
// the leader lines cross as little as possible.

/**
 * @param {{ id: string, x: number, y: number }[]} points  screen position of each system, y downwards
 * @returns {{ left: string[], right: string[] }} ids per column, from top to bottom
 */
export function calloutColumns(points) {
  const across = [...points].sort((a, b) => a.x - b.x);
  const half = Math.ceil(across.length / 2);
  /** @param {typeof points} side */
  const downwards = side => [...side].sort((a, b) => a.y - b.y).map(({ id }) => id);
  return { left: downwards(across.slice(0, half)), right: downwards(across.slice(half)) };
}
