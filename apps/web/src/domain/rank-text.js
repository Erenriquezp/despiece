/**
 * How a finished run compares, in one line. Nothing while there are too few runs, nor to say it beats none.
 * @param {{ betterThan: number | null } | null} result
 */
export function rankText(result) {
  const share = result?.betterThan;
  if (!share) return '';
  return share === 100 ? 'La mejor partida hasta ahora.' : `Mejor que el ${share}\u00a0% de las partidas.`;
}
