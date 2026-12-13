/**
 * Central logger of client, server and shared code.
 *
 * - Levels NONE, ERROR, WARN, INFO and DEBUG. `LOG_LEVEL` sets the level at
 *   start; without it the level is WARN under `NODE_ENV=test` and INFO
 *   otherwise (WARN in the browser, which has no `process`).
 * - Every instance names its context, which prefixes each line.
 * - Messages are sanitized: line breaks are escaped, and tokens, API keys,
 *   passwords, session IDs, e-mail addresses and phone, social security and
 *   card numbers are masked.
 * - Under `NODE_ENV=test`, DEBUG lines go to an in-memory ring buffer (200
 *   entries) that is printed only when a test or the process fails; every
 *   other line is written to the console at once.
 */

type LogLevel = "NONE" | "ERROR" | "WARN" | "INFO" | "DEBUG";

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  context: string;
  message: string;
}

class RingBuffer {
  private buffer: LogEntry[] = [];
  private readonly maxSize: number = 200;
  private writeIndex: number = 0;

  /** Stores an entry in O(1); when the buffer is full, it overwrites the oldest one. */
  push(entry: LogEntry): void {
    if (this.buffer.length < this.maxSize) {
      this.buffer.push(entry);
    } else {
      this.buffer[this.writeIndex] = entry;
    }
    this.writeIndex = (this.writeIndex + 1) % this.maxSize;
  }

  /** All entries, oldest first. */
  getAll(): LogEntry[] {
    if (this.buffer.length < this.maxSize) {
      return [...this.buffer];
    }
    // Full: the oldest entry is at the write index.
    return [
      ...this.buffer.slice(this.writeIndex),
      ...this.buffer.slice(0, this.writeIndex),
    ];
  }

  clear(): void {
    this.buffer = [];
    this.writeIndex = 0;
  }

  size(): number {
    return this.buffer.length;
  }
}

// ============ GLOBAL LOGGER STATE ============
let globalLogLevel: LogLevel = determineLogLevel();
const debugBuffer = new RingBuffer();

function determineLogLevel(): LogLevel {
  if (globalThis.process === undefined) return "WARN";
  
  const env = globalThis.process.env;
  const level = env.LOG_LEVEL || (env.NODE_ENV === "test" ? "WARN" : "INFO");
  
  if (!["NONE", "ERROR", "WARN", "INFO", "DEBUG"].includes(level)) {
    return "WARN";
  }
  return level as LogLevel;
}

function isTestEnvironment(): boolean {
  return globalThis.process?.env?.NODE_ENV === "test";
}

function shouldLog(level: LogLevel): boolean {
  const levels: Record<LogLevel, number> = {
    NONE: 0,
    ERROR: 1,
    WARN: 2,
    INFO: 3,
    DEBUG: 4,
  };
  return levels[level] <= levels[globalLogLevel];
}

/** Masks sensitive data in a log message: tokens, API keys, passwords, session cookies, PII and card numbers. */
function sanitize(message: string): string {
  return message
    // One entry stays one line: attacker-controlled values cannot forge further entries
    .replaceAll("\r", String.raw`\r`)
    .replaceAll("\n", String.raw`\n`)
    // Tokens and API keys (JWT, bearer, API key parameters)
    .replaceAll(/bearer\s+[-\w.~+/]+=*/gi, "bearer [REDACTED_TOKEN]")
    .replaceAll(/(?:api[-_]?)?key[=:]\s*[-\w.~+/]+=*/gi, "key=[REDACTED_KEY]")
    // Passwords (the replacement omits the key name to avoid an S2068 false positive)
    .replaceAll(/password[=:]\s*[^\s,}\]"]*/gi, "[REDACTED]")
    .replaceAll(/pwd[=:]\s*[^\s,}\]"]*/gi, "[REDACTED]")
    // Session cookies
    .replaceAll(/session[-_]?id[=:]\s*[-\w.~+/]+=*/gi, "session_id=[REDACTED]")
    // E-mail addresses and phone numbers (PII); S5852: the literal @ split avoids ReDoS
    .replaceAll(/[^\s@"']{1,64}@[^\s@"'.]{1,64}\.[^\s@"'.]{2,10}/g, "[EMAIL_REDACTED]")
    .replaceAll(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, "[PHONE_REDACTED]")
    // US social security numbers (three, two and four digits)
    .replaceAll(/\b\d{3}-\d{2}-\d{4}\b/g, "[SSN_REDACTED]")
    // Card numbers
    .replaceAll(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[CARD_REDACTED]")
    // Sensitive fields of JSON objects
    .replaceAll(/"(password|token|secret|apiKey|secret_key)"[^}]*:\s*"[^"]*"/gi, '$1:"[REDACTED]"');
}

/** Prints and clears the debug buffer; the test setup and the global error handlers call it. */
function flushDebugOnFailure(reason?: string): void {
  if (debugBuffer.size() === 0) return;

  const entries = debugBuffer.getAll();
  if (entries.length === 0) return;

  console.error("\n" + "=".repeat(80));
  console.error("DEBUG BUFFER FLUSH (Test/Process Failure)");
  if (reason) console.error(`Reason: ${String(reason)}`);
  console.error("=".repeat(80));

  entries.forEach((entry) => {
    console.error(
      `[${entry.timestamp}][${entry.level}][${entry.context}] ${entry.message}`
    );
  });

  console.error("=".repeat(80) + "\n");
  debugBuffer.clear();
}

// ============ LOGGER CLASS ============
export class Logger {
  private readonly context: string;

  /** Every instance needs a context; it prefixes each line, so a line can be traced to its source. */
  constructor(context: string) {
    if (!context || typeof context !== "string") {
      throw new Error(
        "Logger requires a mandatory context string for Policy compliance (Traceability)"
      );
    }
    this.context = context;
  }

  /** Writes one entry, or buffers it (DEBUG under test). */
  private log(level: LogLevel, message: string): void {
    if (!shouldLog(level)) return;

    const sanitizedMessage = sanitize(String(message));
    const timestamp = new Date().toISOString();
    const fullMessage = `[${timestamp}][${level}][${this.context}] ${sanitizedMessage}`;

    const entry: LogEntry = {
      timestamp,
      level,
      context: this.context,
      message: sanitizedMessage,
    };

    // Under test, DEBUG goes to the ring buffer, which is printed only on a failure. Outside tests,
    // DEBUG was asked for explicitly (LOG_LEVEL=DEBUG) and is written at once.
    if (level === "DEBUG" && isTestEnvironment()) {
      debugBuffer.push(entry);
    } else {
      // ERROR, WARN and INFO go to the console at once.
      try {
        if (level === "ERROR") {
          console.error(fullMessage);
        } else {
          console.log(fullMessage);
        }
      } catch (err) {
        // A closed stream must not break the caller.
        if (globalThis.process !== undefined && globalThis.process.env?.NODE_ENV !== "test") {
          console.error("Logger error:", err);
        }
      }
    }
  }

  error(message: string): void {
    this.log("ERROR", message);
  }

  warn(message: string): void {
    this.log("WARN", message);
  }

  info(message: string): void {
    this.log("INFO", message);
  }

  debug(message: string): void {
    this.log("DEBUG", message);
  }
}

// ============ GLOBAL ERROR HANDLING ============
/**
 * Registers handlers that print the debug buffer when the process fails (test setup).
 * @internal
 */
export function initializeGlobalErrorHandlers(): void {
  if (globalThis.process === undefined) return;

  process.on("uncaughtException", (error: Error) => {
    flushDebugOnFailure(`Uncaught Exception (${error.name})`);
  });

  process.on("unhandledRejection", (reason: unknown) => {
    const reasonType = reason instanceof Error ? reason.name : typeof reason;
    flushDebugOnFailure(`Unhandled Rejection (${reasonType})`);
  });
}

/**
 * Prints the debug buffer for a failed test (test setup).
 * @internal
 */
export function markTestAsFailed(testName?: string): void {
  flushDebugOnFailure(testName ? `Test failed: ${testName}` : "Test failed");
}

/**
 * Sets the log level at runtime; in the product, `LOG_LEVEL` sets it at start.
 * @internal
 */
export function setLogLevel(level: LogLevel): void {
  globalLogLevel = level;
}
