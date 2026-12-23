import type { Express } from "express";
import { WebSocket } from "ws";
import type { WebSocketServer } from "ws";

import { createServer, type Server } from "node:http";
import { storage } from "./storage";
import { getCompilerWithFallback } from "./services/compiler-with-fallback";
import { SandboxRunner } from "./services/sandbox-runner";
import {
  getCompileRateLimiter,
  getSimulationRateLimiter,
} from "./services/rate-limiter";
import { getSimulationAdmissionController } from "./services/simulation-admission-controller";
import { shouldSendSimulationEndMessage } from "./services/simulation-end";
import {
  getSandboxRunnerPool,
  initializeSandboxRunnerPool,
} from "./services/sandbox-runner-pool";

import { Logger } from "@shared/logger"; // Pfad ggf. anpassen

// modular route registrations
import { registerCompilerRoutes } from "./routes/compiler.routes";
import { registerSimulationWebSocket } from "./routes/simulation.ws";
import { registerStatusRoutes } from "./routes/status.routes";
import { registerConfigRoutes } from "./routes/config.routes";
import { registerTestResetRoute } from "./routes/test-reset.routes";
import { registerExamplesRoutes } from "./routes/examples.routes";
import { registerLibraryRoutes } from "./routes/libraries.routes";
import { BuiltInProvider } from "./services/examples/built-in-provider";
import { registerTutorRoutes } from "./routes/tutor.routes";
import { registerUmlRoutes } from "./routes/uml.routes";
import { registerSketchRoutes } from "./routes/sketches.routes";
import { ExamplesRepository } from "./services/examples/examples-repository";
import { ModelCatalog } from "./services/tutor/model-catalog";
import { OtherTutorProviders } from "./services/tutor/other-tutor-providers";
import { offeredTutorProviders } from "./services/tutor/provider-definitions";
import { ModelCatalogStore } from "./services/tutor/model-catalog-store";
import { ModelCheckStore } from "./services/tutor/model-check-store";
import { CuratedModelSource } from "./services/tutor/curated-model-source";
import { config, offeredBoards } from "./config";
import { createUserAuthorizationMiddleware } from "./security/access-control";
import { apiVersionMiddleware } from "./services/protocol-version";
import { ProcessExecutor } from "./services/process-executor";
import { removeOrphanedSandboxContainers, sandboxOwner } from "./services/sandbox/orphan-sweep";
import { arduinoToolchain, artifactDeliveryAllowed, assertCompileSandboxImage } from "./services/compiler/toolchain";
import { CompilationCache, compileCacheKey } from "./services/compilation-cache";

const WEBSOCKET_CLOSE_GRACE_MS = 250;

async function closeWebSocketClients(wss: WebSocketServer): Promise<void> {
  const clients = [...wss.clients].filter((client) => client.readyState !== WebSocket.CLOSED);
  if (clients.length === 0) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(forceCloseTimer);
      resolve();
    };
    const checkClosed = () => {
      if (clients.every((client) => client.readyState === WebSocket.CLOSED)) finish();
    };
    const forceCloseTimer = setTimeout(() => {
      for (const client of clients) {
        if (client.readyState !== WebSocket.CLOSED) client.terminate();
      }
      finish();
    }, WEBSOCKET_CLOSE_GRACE_MS);

    for (const client of clients) {
      client.once("close", checkClosed);
      client.close(1001, "Server shutdown");
    }
    checkClosed();
  });
}

export async function registerRoutes(app: Express): Promise<Server> {
  const logger = new Logger("Routes");
  const httpServer = createServer(app);

  if (config.serverMode === "docker") {
    // Before any sandbox of this process exists: remove those a crashed predecessor left running.
    await removeOrphanedSandboxContainers(new ProcessExecutor(), sandboxOwner(), logger);
    await assertCompileSandboxImage(new ProcessExecutor());
  }
  // Only the host mock runs sketches on the server (plan 4.11): without it there is no sandbox runner pool.
  if (config.runtime.backends.includes("host-mock")) await initializeSandboxRunnerPool();

  // All REST endpoints advertise and negotiate the same additive API contract.
  app.use("/api", apiVersionMiddleware);

  // Lightweight health endpoint for backend reachability checks
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const requireUser = createUserAuthorizationMiddleware(config.trust);
  app.use("/api/status", requireUser);
  app.use("/api/compile", requireUser);
  app.use("/api/sketches", requireUser);
  app.use("/api/tutor", requireUser);
  app.use("/api/uml", requireUser);

  // Detailed status endpoint: pool stats + compile semaphore stats
  registerStatusRoutes(app);

  // Client configuration endpoint
  registerConfigRoutes(app);

  // Compilation Cache: Map<codeHash, CompilationResult>
  const compilationCache = new CompilationCache(config.compilation.resultCacheMaxEntries);
  const CACHE_TTL = config.compilation.resultCacheTtlMs; // 5 minutes

  // Placeholder for simulation websocket API (populated when WS module is registered)
  let simulationApi: {
    wss: WebSocketServer;
    stopAllRunnersAndNotify: () => Promise<{
      cleanedUpCount: number;
      cleanedTestRunIds: string[];
    }>;
  } | null = null;

  registerTestResetRoute(app, {
    isTest: config.isTest,
    enabled: config.server.enableTestEndpoints,
    getSimulationApi: () => simulationApi,
    logger,
  });

  // --- Examples API endpoint ---
  const builtInProvider = new BuiltInProvider();
  const examplesRepository = new ExamplesRepository({ builtInProvider });
  registerLibraryRoutes(app, {
    providedLibraries: () => arduinoToolchain().providedLibraries(),
    builtInExampleIds: async () => new Map((await builtInProvider.getExamples()).map((example) => [example.files[0]?.path ?? "", example.id])),
  });
  registerExamplesRoutes(app, examplesRepository, {
    trust: config.trust,
    disableRateLimit: config.server.disableRateLimit,
  });
  // Learned Tutor model facts survive a restart; tests keep them in memory only (ADR 0012).
  const modelCatalog = new ModelCatalog();
  const modelChecks = new ModelCheckStore(config.isTest ? undefined : config.tutor.modelChecksFile, logger);
  await modelChecks.load();
  // The curated model list comes from the default examples source only; tests never reach the network.
  const curatedModels = new CuratedModelSource(config.isTest ? {} : { load: () => examplesRepository.defaultTutorModels(), logger });
  const otherProviders = new OtherTutorProviders(offeredTutorProviders(), modelChecks, (provider) => curatedModels.viewFor(provider));
  const modelCatalogStore = config.isTest ? undefined : new ModelCatalogStore(modelCatalog, config.tutor.modelCatalogFile, logger, otherProviders.facts);
  await modelCatalogStore?.load();
  modelCatalogStore?.start();
  curatedModels.start();
  registerTutorRoutes(app, {
    logger,
    disableRateLimit: config.server.disableRateLimit,
    courseContent: examplesRepository,
    modelCatalog,
    curatedModels,
    otherProviders,
    modelChecks,
  });
  registerUmlRoutes(app, { disableRateLimit: config.server.disableRateLimit, logger });
  registerSketchRoutes(app, storage);

  // --- COMPILATION (moved to modular route) ---
  // Delegate the /api/compile handler to the compiler module and inject
  // the compilation cache so behaviour is unchanged but implementation is modularized.
  //
  // Use CompilerWithFallback which routes work through worker threads for parallelization
  const compiler = getCompilerWithFallback();
  registerCompilerRoutes(app, {
    compiler,
    compilationCache,
    hashCode: compileCacheKey,
    CACHE_TTL,
    logger,
    compileRateLimiter: getCompileRateLimiter(),
    disableRateLimit: config.server.disableRateLimit,
    offeredBoards,
    providedLibraries: () => arduinoToolchain().providedLibraries(),
    // Only images built without access to backend files (compile sandbox) or for the local developer (plan 4.10).
    artifactDelivery: artifactDeliveryAllowed(),
  });

  // --- WebSocket handler (moved to modular WS file) ---
  // Register WS handlers and receive a small API back so other routes
  // (e.g. /api/test-reset) can operate on the same runner state.
  const runnerPool = getSandboxRunnerPool();
  simulationApi = registerSimulationWebSocket(httpServer, {
    SandboxRunner,
    getSimulationRateLimiter,
    getSimulationAdmissionController,
    shouldSendSimulationEndMessage,
    logger,
    runnerPool,
    trust: config.trust,
    allowedWebSocketOrigins: config.server.allowedWebSocketOrigins,
    disableRateLimit: config.server.disableRateLimit,
  });

  (httpServer as Server & { shutdownServices?: () => Promise<void> }).shutdownServices = async () => {
    await simulationApi?.stopAllRunnersAndNotify();
    if (simulationApi) {
      const { wss } = simulationApi;
      const closePromise = new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
      await closeWebSocketClients(wss);
      await closePromise;
    }
    await runnerPool.shutdown();
    await modelCatalogStore?.stop();
    if (config.serverMode === "docker") {
      // Final safety net: anything a stop could not confirm is removed by
      // label; what still survives is removed by the next start's sweep.
      await removeOrphanedSandboxContainers(new ProcessExecutor(), sandboxOwner(), logger, 3_000);
    }
  };

  // (WS implementation moved to server/routes/simulation.ws.ts)

  return httpServer;
}
