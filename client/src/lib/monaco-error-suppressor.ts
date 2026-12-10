/**
 * Global error interceptor to suppress Monaco's hitTest null reference errors
 * This module should be imported once at the application root
 */

// Debug mode
const DEBUG = false; // Disable after testing

import { Logger } from "../../../shared/logger";
const logger = new Logger("MonacoErrorSuppressor");
const log = (msg: string, ...args: unknown[]) => {
  if (DEBUG) {
    logger.debug(`[Monaco Error Suppressor] ${msg}`, ...(args as []));
  }
};

log("Module loaded");

// First, patch the global error handler used by Monaco itself
// This prevents the error from being thrown in the first place
declare global {
  var __MONACO_EDITOR_ERROR_HANDLER__: {
    onUnexpectedError: (error: unknown) => void;
  } | undefined;
}

globalThis.__MONACO_EDITOR_ERROR_HANDLER__ = {
  onUnexpectedError: (error: unknown) => {
    let message = "";
    let stack = "";
    
    if (error instanceof Error) {
      message = error.message;
      stack = error.stack ?? "";
    } else {
      message = String(error);
    }

    if (
      (message.includes("offsetNode") && message.includes("hitResult")) ||
      stack.includes("_doHitTestWithCaretPositionFromPoint")
    ) {
      log(
        "Intercepted Monaco internal error handler - suppressing hitTest error",
      );
      return; // Suppress by not rethrowing
    }

    // Let other errors through
    logger.error(`Monaco error: ${String(error)}`);
  },
};

// Suppress Monaco hitTest errors globally
const isMonacoHitTestError = (args: unknown[]): boolean => {
  if (args.length === 0) return false;
  
  const firstArg = args[0];
  if (!firstArg || typeof firstArg !== 'object') return false;

  let message = "";
  let stack = "";

  if (firstArg instanceof Error) {
    message = firstArg.message;
    stack = firstArg.stack ?? "";
  } else {
    const obj = firstArg as Record<string, unknown>;
    message = typeof obj.message === "string" ? obj.message : JSON.stringify(firstArg);
  }

  const isError =
    (message.includes("offsetNode") && message.includes("hitResult")) ||
    stack.includes("_doHitTestWithCaretPositionFromPoint") ||
    (message.includes("can't access property") &&
      message.includes("hitResult is null"));

  if (isError) {
    log(`Detected Monaco hitTest error: ${message.slice(0, 150)}`);
  }

  return isError;
};

// Intercept uncaught errors at the earliest point
const originalErrorHandler = globalThis.onerror;
globalThis.onerror = function (message, source, lineno, colno, error) {
  const errorMessage = typeof message === "string" ? message : "";
  const errorStack = error?.stack || "";

  if (
    (errorMessage.includes("offsetNode") &&
      errorMessage.includes("hitResult")) ||
    errorStack.includes("_doHitTestWithCaretPositionFromPoint")
  ) {
    log("Suppressed error via window.onerror");
    return true; // Suppress
  }

  if (originalErrorHandler) {
    return originalErrorHandler(message, source, lineno, colno, error);
  }
  return false;
};

// Capture errors before they bubble up
globalThis.addEventListener(
  "error",
  (event: ErrorEvent) => {
    if (isMonacoHitTestError([event.error])) {
      log(
        "Suppressed error via error event listener (stopImmediatePropagation)",
      );
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);

// Handle unhandled promise rejections
globalThis.addEventListener(
  "unhandledrejection",
  (event: PromiseRejectionEvent) => {
    const reason = event.reason;

    if (reason && isMonacoHitTestError([reason])) {
      log("Suppressed rejection via unhandledrejection listener");
      event.preventDefault();
    }
  },
  true,
);
