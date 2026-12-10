/**
 * Whether the page may expose test handles (the Monaco editor, the WebSocket manager, test run IDs).
 * True in the dev build and in a browser under automation: Playwright sets `navigator.webdriver`,
 * and a test can set `__PLAYWRIGHT_TEST__` before the app loads. Real users of a production build get none of them.
 */
export function testHooksEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  return globalThis.__PLAYWRIGHT_TEST__ === true || globalThis.navigator?.webdriver === true;
}
