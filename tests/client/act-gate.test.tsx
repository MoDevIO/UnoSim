import { act, render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { takeActWarnings } from "../support/act-gate";

/** The gate in tests/setup.ts fails a test when React reports an update outside act(); these cases drain what they provoke on purpose. */

function mountProbe() {
  let setValue!: (value: number) => void;
  function Probe() {
    const [value, set] = useState(0);
    setValue = set;
    return <p>{value}</p>;
  }
  render(<Probe />);
  return (value: number) => setValue(value);
}

describe("the act() gate", () => {
  it("records an update that is not wrapped in act", () => {
    const update = mountProbe();

    update(1);

    expect(takeActWarnings()).toEqual([expect.stringMatching(/^An update to Probe inside a test was not wrapped in act/)]);
  });

  it("still records after a test restored all mocks", () => {
    vi.restoreAllMocks();
    const update = mountProbe();

    update(1);

    expect(takeActWarnings()).toHaveLength(1);
  });

  it("stays quiet for an update inside act", () => {
    const update = mountProbe();

    act(() => update(1));

    expect(takeActWarnings()).toEqual([]);
  });
});
