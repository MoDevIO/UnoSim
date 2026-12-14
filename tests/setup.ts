import { afterEach, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { initializeGlobalErrorHandlers, markTestAsFailed, setLogLevel } from "@shared/logger";
import { recordActWarnings, takeActWarnings } from "./support/act-gate";

// ============ REACT ACT() GATE ============
// An update outside act() makes a test depend on the order of its asynchronous work, so it fails the test
// (afterEach below). The recorder sits below the console spy of this file: it keeps recording after a test
// calls vi.restoreAllMocks().
console.error = recordActWarnings(console.error.bind(console));

// ============ WARNING SUPPRESSION ============
// Suppress Node.js deprecation warnings about localstorage-file
// These warnings come from jsdom and don't impact test results
const originalProcessWarn = process.emitWarning;
process.emitWarning = function(warning: any, ...args: any[]) {
  if (typeof warning === 'string' && warning.includes('localstorage-file')) {
    return; // Suppress this warning
  }
  if (warning?.message?.includes?.('localstorage-file')) {
    return; // Suppress this warning
  }
  // emitWarning is overloaded; forward the arguments unchanged.
  return (originalProcessWarn as (...forwarded: unknown[]) => void).apply(process, [warning, ...args]);
};

// ============ LOCALSTORAGE INITIALIZATION ============
// Initialize in-memory localStorage to prevent jsdom warnings about localstorage-file
// This is safe for tests since we're using jsdom which provides its own storage
try {
  if (globalThis.localStorage === undefined) {
    const memoryStorage: Record<string, string> = {};
    globalThis.localStorage = {
      getItem: (key: string) => memoryStorage[key] ?? null,
      setItem: (key: string, value: string) => { memoryStorage[key] = value; },
      removeItem: (key: string) => { delete memoryStorage[key]; },
      clear: () => { Object.keys(memoryStorage).forEach(key => delete memoryStorage[key]); },
      key: (index: number) => Object.keys(memoryStorage)[index] ?? null,
      length: Object.keys(memoryStorage).length,
    } as any;
  }
} catch (_e) { // NOSONAR S2486
  // localStorage may already be initialized, that's fine  
}

// ============ POLICY: GLOBALE ERROR-HANDLER ============
// Initialisiert Logger mit Flush-on-Failure Mechanismus
initializeGlobalErrorHandlers();

// Setzt CI Standard Log Level (von CI oder lokal)
const logLevel = process.env.LOG_LEVEL || "WARN";
setLogLevel(logLevel as any);

// Kompatibilitätsschicht für alten Code, der noch 'jest' statt 'vi' erwartet
(globalThis as any).jest = vi;

// ============ CONSOLE MOCKING ============
// Verhindert Debug-Buffer Belastung durch Test-Noise
// ERROR und WARN gehen zur Konsole, DEBUG wird gepuffert
let _originalConsoleLog = console.log;
let originalConsoleError = console.error;
let _originalConsoleWarn = console.warn;

vi.spyOn(console, "log").mockImplementation((..._args) => {
  // Log collection removed - use vi.spyOn for assertion if needed
  // Deaktivieren Sie diese Zeile, um CI Logs freizunehmen, falls nötig
  // originalConsoleLog(..._args);
});

vi.spyOn(console, "info").mockImplementation((..._args) => {
  // Info log collection removed
});

vi.spyOn(console, "error").mockImplementation((..._args) => {
  // Error log collected by vi.spyOn
  // Fehler sollten sichtbar sein
  originalConsoleError(..._args);
});

vi.spyOn(console, "warn").mockImplementation((..._args) => {
  // Warn log collection removed
});

afterEach(() => {
  // Clear spies and mocks
  vi.clearAllMocks();
});

// Fails the test during which React reported an update outside act(); the first line of each report is quoted.
// A leak from an earlier test (work that ended after it) fails the test running at that moment.
afterEach(() => {
  const warnings = takeActWarnings();
  if (warnings.length > 0) {
    throw new Error(`React reported ${warnings.length} update(s) outside act():\n${warnings.join("\n")}`);
  }
});

// ============ FLUSH-ON-FAILURE INTEGRATION ============
// Vitest liefert onTestFailed nur innerhalb einer Testausführung. Stattdessen
// nutzen wir einen afterEach-hook, der fehlgeschlagene Tests erkennt und den
// Logger triggert.
afterEach((ctx) => {
  if (ctx?.task.result?.state === 'fail') {
    markTestAsFailed(ctx.task.name);
  }
});
