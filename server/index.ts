import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { registerRoutes } from "./routes";
import { registerApiNotFound } from "./routes/api-not-found";
import { serveStatic, log } from "./vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import type { Server } from "node:http";
import { getCompilationPool } from "./services/compilation-worker-pool";
import { config } from "./config";
import { INPUT_LIMITS } from "@shared/input-limits";
import { createLocalHostGuard, createLocalSessionMiddleware } from "./security/access-control";
import { guardApiMutations } from "./security/api-request-guard";
import {
  formatStartupLine,
  getStartupConfigurationEntries,
} from "./startup-access";
import { apiRateLimitKey, shouldSkipApiRateLimit } from "./rate-limit-policy";
import { sweepTempArtifacts } from "./services/temp-artifact-sweep";
import {
  safeErrorLogMetadata,
  safeErrorStackFrames,
} from "./services/safe-error-log-metadata";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseAllowedFrameAncestors(): string[] {
  return Array.from(new Set(config.server.allowedFrameAncestors));
}

// Cleanup service: removes abandoned run and compile artifacts (> 5 minutes old)
// from the shared temp directory that sandbox runs and compile workers use.
function startCleanupService(): NodeJS.Timeout {
  const CLEANUP_INTERVAL_MS = 60 * 1000; // Check every minute
  const legacyTempDir = path.join(process.cwd(), "temp");

  return setInterval(async () => {
    const deletedCount = await sweepTempArtifacts({ legacyTempDir });
    if (deletedCount > 0) {
      console.log(`[Cleanup] Deleted ${deletedCount} old temp items`);
    }
  }, CLEANUP_INTERVAL_MS);
}

const app = express();

// Local mode executes sketches natively: refuse LAN and DNS-rebinding hosts first.
app.use(createLocalHostGuard(config.trust));
app.use(createLocalSessionMiddleware(config.trust));

if (config.trust.mode === "gateway") {
  app.set("trust proxy", config.trust.trustedProxy);
}

// Security: Helmet owns the complete CSP, including the embedding policy.
app.use(
  helmet({
    frameguard: false, // Deactivate X-Frame-Options; we use CSP frame-ancestors instead
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "blob:"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", "ws:", "wss:"],
        fontSrc: ["'self'", "data:"],
        workerSrc: ["'self'", "blob:", "data:"],
        childSrc: ["'self'", "blob:"], // Wichtig für ältere Browser/Playwright
        frameAncestors: parseAllowedFrameAncestors(),
        // Helmet adds upgrade-insecure-requests by default. Outside production the server speaks plain HTTP
        // (E2E, local development), and WebKit then upgrades the page's own assets to HTTPS and loads nothing.
        upgradeInsecureRequests: config.nodeEnv === "production" ? [] : null,
      },
    },
  }),
);

// Security: Rate limiting to prevent DoS attacks
// In test/development mode, use higher limits
const isTestMode = config.isTest || config.server.disableRateLimit;
const apiLimiter = rateLimit({
  windowMs: config.server.apiRateLimitWindowMs, // 15 Minuten
  max: isTestMode ? config.server.apiRateLimitTestMax : config.server.apiRateLimitMax, // 10000 in Test-Modus, 300 in Produktion
  message: { error: "Too many requests, please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => shouldSkipApiRateLimit(req.originalUrl, isTestMode),
  keyGenerator: (req) => apiRateLimitKey(req, config.trust),
});

// Apply rate limiting to API routes
app.use("/api/", apiLimiter);

app.use("/api/", guardApiMutations);
app.use(express.json({ limit: INPUT_LIMITS.rest.maxBodyBytes }));

// Resolve public folder for both dev (repo root) and prod (dist/public)
const publicPathCandidates = [
  path.resolve(__dirname, "..", "public"),
  path.resolve(__dirname, "public"),
];
const publicPath =
  publicPathCandidates.find((candidate) => fs.existsSync(candidate)) ||
  publicPathCandidates[0];
// Examples are served only through the validated /api/examples routes.
app.use("/examples", (_req, res) => {
  res.status(404).json({ error: "Direct example file access is disabled" });
});

// Serve public folder static files FIRST (before API routes)
// public is copied to dist/public during build
app.use(
  express.static(publicPath, {
    index: false,
    dotfiles: "ignore",
  }),
);

app.use((req, res, next) => {
  const start = Date.now();
  const reqPath = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (reqPath.startsWith("/api") && reqPath !== "/api/health") {
      log(`${req.method} ${reqPath} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

// Global error handlers to prevent server crashes
function safeStackSuffix(error: unknown): string {
  const stackFrames = safeErrorStackFrames(error);
  return stackFrames ? "\n" + stackFrames : "";
}

process.on("unhandledRejection", (reason) => {
  console.error("[ERROR] Unhandled Promise Rejection (" + safeErrorLogMetadata(reason) + ")" + safeStackSuffix(reason));
});

process.on("uncaughtException", (error) => {
  console.error("[ERROR] Uncaught Exception (" + safeErrorLogMetadata(error) + ")" + safeStackSuffix(error));
  // In development, keep running; in production may want to restart
  if (config.serverMode === "docker") {
    console.error("Shutting down due to uncaught exception");
    process.exit(1);
  }
});

// Ensure temp/ directory exists before any services try to write into it
fs.mkdirSync(path.join(process.cwd(), "temp"), { recursive: true });

const server = await registerRoutes(app);
let cleanupTimer: NodeJS.Timeout | null = null;

  registerApiNotFound(app);

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    // The response is already on its way; Express closes the connection.
    if (res.headersSent) return next(error);
    const err = (error ?? {}) as { status?: number; statusCode?: number; message?: string };
    const status = err.status || err.statusCode || 500;
    const isProduction = config.serverMode === "docker";

    // In Production: keine Details leaken
    const message =
      isProduction && status === 500
        ? "Internal Server Error"
        : err.message || "Internal Server Error";

    // Logging für Debugging (Server-seitig)
    if (status >= 500) {
      console.error(`[ERROR] ${status} (` + safeErrorLogMetadata(error) + ")" + safeStackSuffix(error));
    }

    res.status(status).json({ message });
  });

  // Development uses the standalone Vite server started by dev:full.
  // Docker and test runs serve the pre-built client on the API server.
  if (app.get("env") !== "development") {
    serveStatic(app);
  }

  // Start the API and application WebSocket listener on the configured backend port.
  const PORT = config.server.port;
  const listenHost = config.server.listenHost;
  const httpServer = server.listen(PORT, listenHost, () => {
    console.log(`\n┌──────────────────────────────────────────────────┐`);
    console.log(`│  UnoSim – Active Configuration                   │`);
    console.log(`├──────────────────────────────────────────────────┤`);
    getStartupConfigurationEntries({
      serverMode: config.serverMode,
      trustMode: config.trust.mode,
      nodeEnv: config.nodeEnv,
      simulationMaxConcurrent: config.capacity.simulationMaxConcurrent,
      admissionMax: config.capacity.admissionMax,
      queueTimeoutMs: config.capacity.queueTimeoutMs,
      sandboxStartMaxConcurrent: config.capacity.sandboxStartMaxConcurrent,
      sandboxStartSlotTimeoutMs: config.capacity.sandboxStartSlotTimeoutMs,
      compileMaxConcurrent: config.compilation.maxConcurrent,
      rateLimitDisabled: config.server.disableRateLimit,
      listenHost,
      port: PORT,
      sandboxMemoryMB: config.sandbox.resources.memoryMB,
      sandboxCpuLimit: config.sandbox.resources.cpuLimit,
      fqbn: config.compilation.fqbn,
    }).forEach(({ label, value }) => {
      console.log(formatStartupLine(label, value));
    });
    console.log(`└──────────────────────────────────────────────────┘\n`);
    console.log(`[express] Server running at http://${listenHost}:${PORT}`);
    console.log(`[startup] Runtime checks complete`);

    // Start cleanup service for old temp files
    cleanupTimer = startCleanupService();
  });

  // Keep-alive tuning: set these AFTER listen() to ensure the values take effect.
  // Node's default keepAliveTimeout is 5 s, which is shorter than many reverse-proxy
  // idle timeouts (e.g. nginx default 75 s, AWS ALB 60 s).  When the proxy closes a
  // connection that Node has already released, the next request on that slot gets a
  // "socket hang up" ECONNRESET.  Setting to 65 s prevents this.
  // headersTimeout must be > keepAliveTimeout to avoid a race on pipelined requests.
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 70_000;

  // Graceful shutdown handler for worker pool and server
  let shuttingDown = false;
  async function gracefulShutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Shutdown] Received ${signal}, starting graceful shutdown...`);

    const shutdownTimeout = setTimeout(() => {
      console.error(`[Shutdown] Force shutdown after 10s timeout`);
      process.exit(1);
    }, 10000);

    try {
      // Close HTTP server (stop accepting new connections)
      httpServer.close((err) => {
        if (err) {
          console.error(`[Shutdown] Server close error:`, err);
        } else {
          console.log(`[Shutdown] HTTP server closed`);
        }
      });

      if (cleanupTimer) {
        clearInterval(cleanupTimer);
        cleanupTimer = null;
      }

      // Compile workers and simulations shut down concurrently, so the
      // sandbox cleanup gets as much of the deadline as possible.
      const shutdownCompilePool = async () => {
        try {
          const pool = getCompilationPool();
          if (pool) {
            console.log(`[Shutdown] Shutting down compilation worker pool...`);
            await pool.shutdown();
            console.log(`[Shutdown] Worker pool shut down complete`);
          }
        } catch (error_) {
          console.error(`[Shutdown] Pool shutdown error:`, error_);
        }
      };
      await Promise.all([
        shutdownCompilePool(),
        (server as Server & { shutdownServices?: () => Promise<void> }).shutdownServices?.(),
      ]);

      clearTimeout(shutdownTimeout);
      console.log(`[Shutdown] Graceful shutdown complete`);
      process.exit(0);
    } catch (err) {
      console.error(`[Shutdown] Unexpected error during shutdown:`, err);
      clearTimeout(shutdownTimeout);
      process.exit(1);
    }
  }

// Handle termination signals
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
