import { describe, expect, it } from "vitest";
import { expectLinearGrowth } from "../helpers/linear-cost";

/** A simulated clock: the "work" of a run is the number of milliseconds it advances it. */
function simulated(cost: (size: number) => number) {
  let time = 0;
  return {
    now: () => time,
    run: (size: number) => {
      time += cost(size);
    },
  };
}

describe("expectLinearGrowth", () => {
  it("passes for a cost that grows linearly", () => {
    const clock = simulated((size) => size * 0.01);

    expect(() => expectLinearGrowth(clock.run, (size) => size, 1_000, { now: clock.now })).not.toThrow();
  });

  it("fails for a cost that grows quadratically", () => {
    const clock = simulated((size) => size * size * 0.00001);

    expect(() => expectLinearGrowth(clock.run, (size) => size, 1_000, { now: clock.now })).toThrow(/doubling the input from 1000 to 2000/);
  });

  it("passes when one disturbed measurement is followed by an undisturbed one", () => {
    let disturbed = true;
    const clock = simulated((size) => {
      if (disturbed && size === 2_000) return size * 0.1;
      return size * 0.01;
    });
    const run = (size: number) => {
      clock.run(size);
      // The disturbance ends after the first pass over the large input.
      if (size === 2_000) disturbed = false;
    };

    expect(() => expectLinearGrowth(run, (size) => size, 1_000, { now: clock.now })).not.toThrow();
  });
});
