/** localStorage, or undefined when the browser blocks access to it (privacy mode, sandboxed frame). */
export function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
