/// <reference types="vite/client" />

// Optional switches that Playwright sets on globalThis before the app loads.
declare var __DISABLE_TOASTS: boolean | undefined;
declare var __PLAYWRIGHT_TEST__: boolean | undefined;
// Debug handles the app exposes for E2E tests and the browser console.
declare var __SIM_DEBUG__: unknown;
declare var __wsManager: unknown;
// Older Safari releases only offer the prefixed constructor.
declare var webkitAudioContext: typeof AudioContext | undefined;

// Vite worker imports
declare module "*?worker" {
  const workerConstructor: {
    new (): Worker;
  };
  export default workerConstructor;
}
