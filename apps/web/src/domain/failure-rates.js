// How often each step goes wrong, ready to show: from the API's summary to names and percentages.
import { MISSIONS } from '@despiece/assembly-core';

const MOST = 6;

/**
 * @param {{ mission: string, move: string, attempts: number, failed: number }[]} steps worst first
 * @returns {{ label: string, mission: string, percent: number, share: number, attempts: number }[]}
 *   share is the length of the bar, 0…1 of the longest one
 */
export function failureRates(steps) {
  const known = steps.flatMap(({ mission, move, attempts, failed }) => {
    const label = MISSIONS[mission]?.moves.find(({ id }) => id === move)?.label;
    return label && attempts > 0
      ? [{ label, mission: MISSIONS[mission].title, rate: failed / attempts, attempts }]
      : [];
  });
  const worst = Math.max(...known.map(({ rate }) => rate));
  return known.slice(0, MOST).map(({ rate, ...step }) => ({
    ...step,
    percent: Math.round(rate * 100),
    share: worst > 0 ? rate / worst : 0,
  }));
}
