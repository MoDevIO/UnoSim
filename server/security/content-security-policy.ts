import type { IncomingMessage } from "node:http";

type Directive = ReadonlyArray<string | ((req: IncomingMessage) => string)> | null;

/** A Host header value that is safe to put into a CSP source: a host name or address with an optional port. */
const SAFE_HOST = /^(?:[A-Za-z0-9.-]{1,253}|\[[0-9A-Fa-f:.]{2,45}\])(?::\d{1,5})?$/;

/** `ws://host` or `wss://host` for the host the page was requested from; 'self' (a harmless repeat) when the header is not safe. */
function sameHostWebSocketSource(scheme: "ws" | "wss"): (req: IncomingMessage) => string {
  return (req) => {
    const host = req.headers.host;
    return host !== undefined && SAFE_HOST.test(host) ? `${scheme}://${host}` : "'self'";
  };
}

/**
 * The CSP directives helmet sends.
 *
 * Development keeps inline and eval scripts and any WebSocket host, because the Vite dev server (HMR)
 * and its separate port need them. Every other mode allows scripts only from the page's own origin and
 * blob workers, and connections only to the origin and to the WebSocket of the host that served the page.
 * `client/index.html` has no inline script. If a feature turns out to need another source, allow exactly
 * that source here and say in a comment which feature needs it.
 */
export function contentSecurityPolicyDirectives(nodeEnv: string, frameAncestors: readonly string[]): Record<string, Directive> {
  const development = nodeEnv === "development";
  return {
    defaultSrc: ["'self'"],
    scriptSrc: development ? ["'self'", "'unsafe-inline'", "'unsafe-eval'", "blob:"] : ["'self'", "blob:"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:", "blob:"],
    connectSrc: development ? ["'self'", "ws:", "wss:"] : ["'self'", sameHostWebSocketSource("ws"), sameHostWebSocketSource("wss")],
    fontSrc: ["'self'", "data:"],
    workerSrc: ["'self'", "blob:", "data:"],
    childSrc: ["'self'", "blob:"], // older browsers and Playwright
    frameAncestors: [...frameAncestors],
    // Helmet adds upgrade-insecure-requests by default. Outside production the server speaks plain HTTP
    // (E2E, local development), and WebKit then upgrades the page's own assets to HTTPS and loads nothing.
    upgradeInsecureRequests: nodeEnv === "production" ? [] : null,
  };
}
