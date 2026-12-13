import { format } from "node:util";

/**
 * React reports a state update that happens outside `act()` as a console error ("An update to X inside a test
 * was not wrapped in act(...)", "A suspended resource finished loading inside a test, but the event was not
 * wrapped in act(...)"). Such an update makes a test depend on the order of its asynchronous work.
 * `tests/setup.ts` installs this recorder around `console.error` and fails the test in `afterEach`.
 */
const ACT_WARNING = /not wrapped in act\(/;
const recorded: string[] = [];

/** Wraps a `console.error` function so every act() warning is recorded before it is passed on. */
export function recordActWarnings(passOn: (...args: unknown[]) => void): (...args: unknown[]) => void {
  return (...args) => {
    const message = format(...args);
    if (ACT_WARNING.test(message)) recorded.push(message.split("\n")[0] ?? message);
    passOn(...args);
  };
}

/** Returns and forgets the act() warnings recorded since the last call. */
export function takeActWarnings(): string[] {
  return recorded.splice(0);
}
