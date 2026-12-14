import { expect } from "vitest";

/** The largest ratio of the time for input size 2n to the one for n that still counts as linear (linear ≈ 2, quadratic ≈ 4). */
export const MAX_LINEAR_GROWTH_RATIO = 3;

const RUNS_PER_SIZE = 3;
const ATTEMPTS = 3;

export interface GrowthOptions {
  /** The clock in milliseconds; tests of this helper replace it by a simulated one. */
  now?: () => number;
}

function fastestOf(run: () => void, now: () => number): number {
  let fastest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < RUNS_PER_SIZE; index++) {
    const started = now();
    run();
    fastest = Math.min(fastest, now() - started);
  }
  return fastest;
}

/**
 * Measures the growth of a cost instead of its wall-clock time: the fastest of three runs for the size `n`
 * and for `2n`, and their ratio. A load that slows both alike leaves the ratio alone. A load that comes and
 * goes between the two sizes can still skew it, so a ratio over the limit is measured again (up to three
 * attempts, the lowest ratio counts). An algorithm that does more than twice the work for twice the input
 * stays over the limit in every attempt.
 */
export function measureGrowth<T>(
  run: (input: T) => unknown,
  makeInput: (size: number) => T,
  size: number,
  options: GrowthOptions = {},
): { small: number; large: number; ratio: number } {
  const now = options.now ?? (() => performance.now());
  const smallInput = makeInput(size);
  const largeInput = makeInput(size * 2);
  let best = { small: 0, large: 0, ratio: Number.POSITIVE_INFINITY };
  for (let attempt = 0; attempt < ATTEMPTS && best.ratio > MAX_LINEAR_GROWTH_RATIO; attempt++) {
    const small = fastestOf(() => run(smallInput), now);
    const large = fastestOf(() => run(largeInput), now);
    const ratio = large / Math.max(small, 0.01);
    if (ratio < best.ratio) best = { small, large, ratio };
  }
  return best;
}

/** Fails when doubling the input size makes `run` take more than three times as long. */
export function expectLinearGrowth<T>(run: (input: T) => unknown, makeInput: (size: number) => T, size: number, options: GrowthOptions = {}): void {
  const { small, large, ratio } = measureGrowth(run, makeInput, size, options);
  expect(
    ratio,
    `doubling the input from ${size} to ${size * 2} took ${large.toFixed(1)} ms instead of ${small.toFixed(1)} ms (x${ratio.toFixed(1)})`,
  ).toBeLessThanOrEqual(MAX_LINEAR_GROWTH_RATIO);
}

/**
 * For a cost that must stay low: `limitMs` is a pre-filter. A run under it passes at once. A run over it is
 * either a loaded machine or a cost that grew with the input, so only then the growth decides
 * (`expectLinearGrowth` with `size` and `2 * size`). The limit itself is never raised.
 */
export function expectFastOrLinear<T>(run: (input: T) => unknown, makeInput: (size: number) => T, size: number, limitMs: number): void {
  const input = makeInput(size * 2);
  const started = performance.now();
  run(input);
  if (performance.now() - started < limitMs) return;
  expectLinearGrowth(run, makeInput, size);
}

/** `expectFastOrLinear` for an asynchronous `run`. */
export async function expectFastOrLinearAsync<T>(run: (input: T) => Promise<unknown>, makeInput: (size: number) => T, size: number, limitMs: number): Promise<void> {
  const time = async (input: T): Promise<number> => {
    const started = performance.now();
    await run(input);
    return performance.now() - started;
  };
  const input = makeInput(size * 2);
  if ((await time(input)) < limitMs) return;
  const fastest = async (given: T) => Math.min(await time(given), await time(given), await time(given));
  const small = await fastest(makeInput(size));
  const large = await fastest(input);
  expect(
    large / Math.max(small, 0.01),
    `doubling the input from ${size} to ${size * 2} took ${large.toFixed(1)} ms instead of ${small.toFixed(1)} ms`,
  ).toBeLessThanOrEqual(MAX_LINEAR_GROWTH_RATIO);
}
