/**
 * Central UnoSim Configuration
 *
 * Single source of truth for all server-side tunable parameters.
 * Values are read from environment variables with sensible defaults.
 * Import this module instead of reading process.env directly.
 *
 * One profile controls the complete runtime topology:
 *   • "local":  server and simulations run on the development host
 *   • "docker": server runs in Docker and simulations use Docker sandboxes
 */
import { enabledBoards, getBoard } from "../shared/boards";
import { isIP } from "node:net";
import os from "node:os";
import path from "node:path";
import { parseTrustConfig } from "./security/access-control";
import { parseRuntimeSettings } from "./runtime-settings";
import { examplesRefSchema } from "@shared/examples";
import { DEFAULT_TUTOR_PROVIDER } from "@shared/tutor-providers";
import { parseTutorAutoModels } from "./services/tutor/model-preference";
import { parseTutorBaseUrl, parseTutorProviders } from "./services/tutor/provider-settings";
import { TEST_RUN_ID_PATTERN } from "@shared/input-limits";
import { normalizeRepositoryInput } from "./services/examples/source-selection";

// ── Mode Types ──────────────────────────────────────────────────────

/** Where the UnoSim server itself runs */
export type ServerMode = "local" | "docker";

export interface RuntimeProfile {
  nodeEnv: string;
  serverMode: ServerMode;
  dockerTestBypassGateway: boolean;
}

const removedRuntimeVariables = [
  "UNOSIM_SIMULATION_MODE",
  "UNOSIM_TRUST_MODE",
  "FORCE_DOCKER",
  "UNOSIM_ALLOW_INSECURE_PRODUCTION_LOCAL",
  "SANDBOX_POOL_MIN_RUNNERS",
  "SANDBOX_POOL_MAX_RUNNERS",
  "DOCKER_COMPILE_CONCURRENT",
  "ALLOW_EMBED_ORIGINS",
] as const;

const obsoleteTutorCurriculumVariables = [
  "UNOSIM_TUTOR_CURRICULUM_SOURCE",
  "UNOSIM_TUTOR_CURRICULUM_COMMIT",
  "UNOSIM_TUTOR_CURRICULUM_ALLOWED_HOSTS",
  "UNOSIM_TUTOR_CURRICULUM_REFRESH_MS",
  "UNOSIM_TUTOR_CURRICULUM_TIMEOUT_MS",
  "UNOSIM_TUTOR_CURRICULUM_MAX_MANIFEST_BYTES",
  "UNOSIM_TUTOR_CURRICULUM_MAX_TOPIC_BYTES",
  "UNOSIM_TUTOR_CURRICULUM_MAX_TOTAL_BYTES",
] as const;

function rejectRemovedRuntimeVariables(env: NodeJS.ProcessEnv): void {
  for (const key of removedRuntimeVariables) {
    if (env[key] !== undefined) {
      throw new Error(`${key} is no longer supported`);
    }
  }
}

export function rejectObsoleteTutorCurriculumEnv(env: NodeJS.ProcessEnv): void {
  for (const key of obsoleteTutorCurriculumVariables) {
    if (env[key] !== undefined) {
      throw new Error(`${key} is no longer supported; configure the unified Course Content source instead`);
    }
  }
}

function parseNodeEnvironment(env: NodeJS.ProcessEnv): string {
  const nodeEnv = env.NODE_ENV ?? "development";
  if (!(["development", "production", "test"] as const).includes(nodeEnv as "development" | "production" | "test")) {
    throw new Error(
      `Invalid NODE_ENV: expected development, production, or test, received "${nodeEnv}"`,
    );
  }
  return nodeEnv;
}

function parseServerMode(env: NodeJS.ProcessEnv, nodeEnv: string): ServerMode {
  const fallbackMode: ServerMode = nodeEnv === "production" ? "docker" : "local";
  const rawMode = env.UNOSIM_SERVER_MODE ?? fallbackMode;
  if (rawMode !== "local" && rawMode !== "docker") {
    throw new Error(
      `Invalid UNOSIM_SERVER_MODE: expected one of local, docker, received "${rawMode}"`,
    );
  }
  if (nodeEnv === "production" && rawMode !== "docker") {
    throw new Error("NODE_ENV=production requires UNOSIM_SERVER_MODE=docker");
  }
  if (nodeEnv === "development" && rawMode !== "local") {
    throw new Error("NODE_ENV=development requires UNOSIM_SERVER_MODE=local");
  }
  return rawMode;
}

function parseDockerTestBypass(
  env: NodeJS.ProcessEnv,
  nodeEnv: string,
  serverMode: ServerMode,
): boolean {
  const rawBypass = env.UNOSIM_DOCKER_TEST_BYPASS_GATEWAY;
  if (rawBypass !== undefined && rawBypass !== "1") {
    throw new Error("UNOSIM_DOCKER_TEST_BYPASS_GATEWAY must be 1 when enabled");
  }
  const dockerTestBypassGateway = rawBypass === "1";
  if (dockerTestBypassGateway && nodeEnv !== "test") {
    throw new Error("UNOSIM_DOCKER_TEST_BYPASS_GATEWAY is allowed only with NODE_ENV=test");
  }
  if (dockerTestBypassGateway && serverMode !== "docker") {
    throw new Error("UNOSIM_DOCKER_TEST_BYPASS_GATEWAY is allowed only in docker mode");
  }
  return dockerTestBypassGateway;
}

export function parseRuntimeProfile(env: NodeJS.ProcessEnv): RuntimeProfile {
  rejectRemovedRuntimeVariables(env);
  const nodeEnv = parseNodeEnvironment(env);
  const serverMode = parseServerMode(env, nodeEnv);
  return {
    nodeEnv,
    serverMode,
    dockerTestBypassGateway: parseDockerTestBypass(env, nodeEnv, serverMode),
  };
}

export function parseCapacityTestRunId(
  value: string | undefined,
  nodeEnv: string,
): string | undefined {
  if (value === undefined) return undefined;
  if (nodeEnv !== "test") {
    throw new Error("CAPACITY_TEST_RUN_ID is allowed only with NODE_ENV=test");
  }
  if (!TEST_RUN_ID_PATTERN.test(value)) {
    throw new Error("CAPACITY_TEST_RUN_ID must be a URL-safe test run identifier");
  }
  return value;
}

// ── Env-var helpers ─────────────────────────────────────────────────

export function parseEnvInt(key: string, value: string | undefined, fallback: number, options: { min?: number; max?: number } = {}): number {
  if (value === undefined || value.trim() === "") return fallback;
  if (!/^[+-]?\d+$/.test(value.trim())) {
    throw new Error(`Invalid ${key}: expected an integer, received "${value}"`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || (options.min !== undefined && parsed < options.min) || (options.max !== undefined && parsed > options.max)) {
    throw new Error(`Invalid ${key}: value must be between ${options.min ?? "-∞"} and ${options.max ?? "∞"}`);
  }
  return parsed;
}

function envInt(key: string, fallback: number, options?: { min?: number; max?: number }): number {
  return parseEnvInt(key, process.env[key], fallback, options);
}

function envStr(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function stripTrailingSlashes(value: string): string {
  let result = value;
  while (result.endsWith("/")) result = result.slice(0, -1);
  return result;
}

const INSTANCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;

export function parseInstanceId(value: string | undefined): string | undefined {
  const instanceId = value?.trim();
  if (!instanceId) return undefined;
  if (!INSTANCE_ID_PATTERN.test(instanceId)) {
    throw new Error("UNOSIM_INSTANCE_ID must be 1-63 characters of letters, digits, '.', '_' or '-'");
  }
  return instanceId;
}

export function parseListenHost(
  trustMode: "local" | "gateway",
  configuredHost: string | undefined,
  allowUnsafeExternalLocalBind = false,
): string {
  const defaultHost = trustMode === "local" ? "127.0.0.1" : "0.0.0.0";
  const host = configuredHost?.trim();
  const listenHost = host || defaultHost;

  if (trustMode === "local" && !isLoopbackHost(listenHost) && !allowUnsafeExternalLocalBind) {
    throw new Error(
      "External binds in local mode are unsafe; use UNOSIM_UNSAFE_ALLOW_EXTERNAL_LOCAL_BIND=true only when intentional",
    );
  }

  return listenHost;
}

function isLoopbackHost(host: string): boolean {
  const version = isIP(host);
  if (version === 6) return host === "::1";
  return version === 4 && Number(host.split(".", 1)[0]) === 127;
}

/** Server permission for opt-in Tutor metadata; invalid values never echo their input. */
export function parseTutorDiagnosticsEnabled(value: string | undefined, nodeEnv: string): boolean {
  if (value === undefined) return nodeEnv === "development";
  if (value === "1" || value.toLowerCase() === "true") return true;
  if (value === "0" || value.toLowerCase() === "false") return false;
  throw new Error("Invalid UNOSIM_TUTOR_DIAGNOSTICS_ENABLED: expected true/false");
}

function envBool(key: string, fallback: boolean): boolean {
  const v = process.env[key];
  if (v === undefined) return fallback;
  if (v === "1" || v.toLowerCase() === "true") return true;
  if (v === "0" || v.toLowerCase() === "false") return false;
  throw new Error(`Invalid ${key}: expected true/false, received "${v}"`);
}

function envFloat(key: string, fallback: string): string {
  const value = process.env[key];
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${key}: expected a positive number, received "${value}"`);
  }
  return value.trim();
}

/** Rate limits may be switched off only for tests; any other mode keeps them. */
export function parseDisableRateLimit(env: NodeJS.ProcessEnv, nodeEnv: string): boolean {
  const raw = env.DISABLE_RATE_LIMIT;
  if (raw === undefined) return false;
  const value = raw === "1" || raw.toLowerCase() === "true";
  if (!value && raw !== "0" && raw.toLowerCase() !== "false") {
    throw new Error(`Invalid DISABLE_RATE_LIMIT: expected true/false, received "${raw}"`);
  }
  if (value && nodeEnv !== "test") {
    throw new Error("DISABLE_RATE_LIMIT is only supported with NODE_ENV=test");
  }
  return value;
}

/**
 * CSP frame-ancestors origins. Production embeds only from its own origin unless
 * SIMULATOR_ALLOWED_PARENT_ORIGINS lists parents; other modes also allow the local dev origins.
 */
export function parseAllowedFrameAncestors(env: NodeJS.ProcessEnv, nodeEnv: string): string[] {
  const configured = env.SIMULATOR_ALLOWED_PARENT_ORIGINS;
  if (configured !== undefined) {
    return configured.split(",").map((s) => s.trim()).filter(Boolean);
  }
  if (nodeEnv === "production") return ["'self'"];
  return [
    "'self'",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ];
}

function envList(key: string, fallback: string[]): string[] {
  const v = process.env[key];
  if (v === undefined) return fallback;
  return v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// ── Central capacity values ─────────────────────────────────────────

rejectObsoleteTutorCurriculumEnv(process.env);
const runtimeProfile = parseRuntimeProfile(process.env);
// Since P2.4 the Docker profile compiles in the compile sandbox; its image is a startup check (server/routes.ts).
const runtimeSettings = parseRuntimeSettings(process.env, runtimeProfile.serverMode, {
  compileSandboxAvailable: runtimeProfile.serverMode === "docker",
});
const capacityTestRunId = parseCapacityTestRunId(
  process.env.CAPACITY_TEST_RUN_ID,
  runtimeProfile.nodeEnv,
);

/** Operator-facing capacity values. A runner is a logical execution object;
 * only the sandbox-start semaphore controls Docker startup pressure. */
const simulationMaxConcurrent = envInt("SIMULATION_MAX_CONCURRENT", 5, { min: 1, max: 1000 });
const sandboxStartMaxConcurrent = envInt("SANDBOX_START_MAX_CONCURRENT", 8, { min: 1, max: 256 });
const simulationAdmissionMax = envInt("SIMULATION_ADMISSION_MAX", 25, { min: 1, max: 500 });
const simulationQueueTimeoutMs = envInt("SIMULATION_QUEUE_TIMEOUT_MS", 60_000, { min: 1_000, max: 900_000 });
const sandboxStartSlotTimeoutMs = envInt("SANDBOX_START_SLOT_TIMEOUT_MS", 30_000, { min: 1_000, max: 900_000 });

const sandboxMaxLifetimeSeconds = envInt("SANDBOX_MAX_LIFETIME_SECONDS", 7_200, { min: 900, max: 86_400 });
const simulationMaxPausedSeconds = envInt("SIMULATION_MAX_PAUSED_SECONDS", 600, { min: 10, max: 86_400 });

/**
 * A paused run must end before the sandbox's own hard lifetime, which cannot
 * fire while `docker pause` freezes the container.
 */
export function validatePausedBudget(maxPausedSeconds: number, maxLifetimeSeconds: number): void {
  if (maxPausedSeconds >= maxLifetimeSeconds) {
    throw new Error("SIMULATION_MAX_PAUSED_SECONDS must be lower than SANDBOX_MAX_LIFETIME_SECONDS");
  }
}
validatePausedBudget(simulationMaxPausedSeconds, sandboxMaxLifetimeSeconds);

/** Logical warm-object floor. It never pre-creates Docker containers. */
const logicalWarmRunnerFloor = Math.min(5, simulationMaxConcurrent);

export function validateSimulationCapacity(
  minRunners: number,
  maxRunners: number,
  serverMode: ServerMode,
): void {
  if (minRunners > maxRunners) {
    throw new Error("Invalid simulation capacity: warm runner floor (" + minRunners + ") must not exceed simulation max (" + maxRunners + ")");
  }
  if (serverMode === "docker" && maxRunners < 1) {
    throw new Error("Docker mode requires SIMULATION_MAX_CONCURRENT to be at least 1");
  }
}
validateSimulationCapacity(logicalWarmRunnerFloor, simulationMaxConcurrent, runtimeProfile.serverMode);
const cwd = process.cwd();
const cpuCount = os.cpus().length;
const defaultWorkers = Math.min(8, Math.max(2, Math.floor(cpuCount * 0.5)));
const defaultCompileMaxConcurrent = Math.max(1, cpuCount - 1);
const allowUnsafeExternalLocalBind = envBool("UNOSIM_UNSAFE_ALLOW_EXTERNAL_LOCAL_BIND", false);
const trust = parseTrustConfig(process.env, runtimeProfile, allowUnsafeExternalLocalBind);
const localWebSocketOrigins = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

export interface ParsedExamplesConfig {
  mode: "builtin" | "repository-ref";
  source: string;
  ref: string;
  repository: string | null;
  refreshMs: number;
  refreshRetryMs: number;
  timeoutMs: number;
  maxManifestBytes: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  maxFiles: number;
  allowedHosts: string[];
  validateRateLimitMaxRequests: number;
  overrideRateLimitMaxRequests: number;
  globalLoadStartsPerMinute: number;
  maxConcurrentLoads: number;
  maxLoadQueue: number;
  maxFileFetchConcurrency: number;
  maxOutboundFetches: number;
  maxSources: number;
  snapshotCacheMaxEntries: number;
  snapshotCacheMaxBytes: number;
  /** Optional token for api.github.com only; raises the REST quota from 60 to 5000 requests per hour. */
  githubToken?: string;
}

function parseExamplesAllowedHosts(env: NodeJS.ProcessEnv, nodeEnv: string): string[] {
  const defaultAllowedHosts = nodeEnv === "production" ? "" : "api.github.com,raw.githubusercontent.com";
  return (env.UNOSIM_EXAMPLES_ALLOWED_HOSTS ?? defaultAllowedHosts).split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
}

/** The repository and its ref; without a source input only the built-in examples are used. */
function resolveExamplesRepository(sourceInput: string, configuredRef: string): { repository: string | null; ref: string } {
  if (!sourceInput) {
    if (configuredRef) throw new Error("UNOSIM_EXAMPLES_SOURCE is required when UNOSIM_EXAMPLES_REF is configured");
    return { repository: null, ref: "" };
  }
  const repository = normalizeRepositoryInput(sourceInput, { allowRawGithub: true });
  if (!repository) throw new Error("UNOSIM_EXAMPLES_SOURCE must be a public GitHub repository slug or repository URL");
  const ref = configuredRef || "main";
  if (!examplesRefSchema.safeParse(ref).success) throw new Error("UNOSIM_EXAMPLES_REF has an invalid ref syntax");
  return { repository, ref };
}

function resolveExamplesSourceConfig(env: NodeJS.ProcessEnv, nodeEnv: string): Pick<ParsedExamplesConfig, "mode" | "source" | "ref" | "repository" | "allowedHosts"> {
  const sourceInput = (env.UNOSIM_EXAMPLES_SOURCE ?? "ttbombadil/unosim-examples").trim();
  const configuredRef = (env.UNOSIM_EXAMPLES_REF ?? "").trim();
  const allowedHosts = parseExamplesAllowedHosts(env, nodeEnv);
  if (env.UNOSIM_EXAMPLES_CHANNEL !== undefined) throw new Error("UNOSIM_EXAMPLES_CHANNEL is no longer supported; configure UNOSIM_EXAMPLES_REF instead");
  const { repository, ref } = resolveExamplesRepository(sourceInput, configuredRef);
  if (repository && nodeEnv === "production" && allowedHosts.length === 0) throw new Error("UNOSIM_EXAMPLES_ALLOWED_HOSTS is required for external examples in production");
  return { mode: repository ? "repository-ref" : "builtin", source: repository ?? "", ref, repository, allowedHosts };
}

export function parseExamplesConfig(
  env: NodeJS.ProcessEnv,
  nodeEnv = env.NODE_ENV ?? "development",
): ParsedExamplesConfig {
  const source = resolveExamplesSourceConfig(env, nodeEnv);

  const int = (key: string, fallback: number, min: number, max: number) =>
    parseEnvInt(key, env[key], fallback, { min, max });
  const refreshMs = int("UNOSIM_EXAMPLES_REFRESH_MS", 300_000, 1_000, 86_400_000);
  const maxTotalBytes = int("UNOSIM_EXAMPLES_MAX_TOTAL_BYTES", 1_048_576, 1, 100 * 1_048_576);
  const maxConcurrentLoads = int("UNOSIM_EXAMPLES_MAX_CONCURRENT_LOADS", 4, 1, 16);
  const maxFileFetchConcurrency = int("UNOSIM_EXAMPLES_MAX_FILE_FETCH_CONCURRENCY", 8, 1, 16);
  const maxOutboundFetches = int("UNOSIM_EXAMPLES_MAX_OUTBOUND_FETCHES", 16, 1, 64);
  const snapshotCacheMaxBytes = int("UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_BYTES", 64 * 1_048_576, 1_048_576, 512 * 1_048_576);
  if (maxConcurrentLoads > maxOutboundFetches) {
    throw new Error("UNOSIM_EXAMPLES_MAX_CONCURRENT_LOADS must not exceed UNOSIM_EXAMPLES_MAX_OUTBOUND_FETCHES");
  }
  if (maxFileFetchConcurrency > maxOutboundFetches) {
    throw new Error("UNOSIM_EXAMPLES_MAX_FILE_FETCH_CONCURRENCY must not exceed UNOSIM_EXAMPLES_MAX_OUTBOUND_FETCHES");
  }
  if (snapshotCacheMaxBytes < maxTotalBytes) {
    throw new Error("UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_BYTES must cover UNOSIM_EXAMPLES_MAX_TOTAL_BYTES");
  }

  return {
    ...source,
    refreshMs,
    refreshRetryMs: int("UNOSIM_EXAMPLES_REFRESH_RETRY_MS", 30_000, 1_000, refreshMs),
    timeoutMs: int("UNOSIM_EXAMPLES_TIMEOUT_MS", 5_000, 100, 120_000),
    maxManifestBytes: int("UNOSIM_EXAMPLES_MAX_MANIFEST_BYTES", 256 * 1024, 1, 10 * 1_048_576),
    maxFileBytes: int("UNOSIM_EXAMPLES_MAX_FILE_BYTES", 128 * 1024, 1, 10 * 1_048_576),
    maxTotalBytes,
    maxFiles: int("UNOSIM_EXAMPLES_MAX_FILES", 100, 1, 10_000),
    allowedHosts: source.allowedHosts,
    validateRateLimitMaxRequests: int("UNOSIM_EXAMPLES_VALIDATE_RATE_LIMIT_MAX_REQUESTS", 5, 1, 30),
    overrideRateLimitMaxRequests: int("UNOSIM_EXAMPLES_OVERRIDE_RATE_LIMIT_MAX_REQUESTS", 60, 10, 600),
    globalLoadStartsPerMinute: int("UNOSIM_EXAMPLES_GLOBAL_LOAD_STARTS_PER_MINUTE", 20, 1, 120),
    maxConcurrentLoads,
    maxLoadQueue: int("UNOSIM_EXAMPLES_MAX_LOAD_QUEUE", 32, 0, 128),
    maxFileFetchConcurrency,
    maxOutboundFetches,
    maxSources: int("UNOSIM_EXAMPLES_MAX_SOURCES", 32, 1, 256),
    snapshotCacheMaxEntries: int("UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_ENTRIES", 64, 1, 512),
    snapshotCacheMaxBytes,
    ...parseGitHubToken(env.UNOSIM_GITHUB_TOKEN),
  };
}

function parseGitHubToken(value: string | undefined): { githubToken?: string } {
  const token = value?.trim();
  if (!token) return {};
  // Rejects anything that could break out of the Authorization header.
  if (!/^[A-Za-z0-9_.-]{1,255}$/.test(token)) throw new Error("UNOSIM_GITHUB_TOKEN has an invalid format");
  return { githubToken: token };
}

export interface ParsedTutorSessionConfig {
  /** Idle time after which a Course Content session expires; each use renews it. */
  ttlMs: number;
  /** Upper bound of a Course Content session's lifetime since it was created, however often it is used. */
  maxAgeMs: number;
  maxSessions: number;
  maxSessionsPerSubject: number;
  maxPinnedContentBytes: number;
}

/**
 * Bounds for the in-memory Tutor Course Content sessions. A session pins the
 * Tutor data of one immutable revision, so the pinned-content budget must hold
 * at least one complete Course Content snapshot.
 */
export function parseTutorSessionConfig(env: NodeJS.ProcessEnv, examplesMaxTotalBytes: number): ParsedTutorSessionConfig {
  const int = (key: string, fallback: number, min: number, max: number) =>
    parseEnvInt(key, env[key], fallback, { min, max });
  const maxSessions = int("TUTOR_SESSION_MAX_SESSIONS", 1_000, 10, 10_000);
  const maxSessionsPerSubject = int("TUTOR_SESSION_MAX_PER_SUBJECT", 5, 1, 50);
  const maxPinnedContentBytes = int("TUTOR_SESSION_MAX_PINNED_CONTENT_BYTES", 64 * 1_048_576, 1_048_576, 512 * 1_048_576);
  const ttlMs = int("TUTOR_SESSION_TTL_MS", 3_600_000, 60_000, 86_400_000);
  const maxAgeMs = int("TUTOR_SESSION_MAX_AGE_MS", 28_800_000, 60_000, 604_800_000);
  if (maxAgeMs < ttlMs) throw new Error("TUTOR_SESSION_MAX_AGE_MS must not be below TUTOR_SESSION_TTL_MS");
  if (maxSessionsPerSubject > maxSessions) {
    throw new Error("TUTOR_SESSION_MAX_PER_SUBJECT must not exceed TUTOR_SESSION_MAX_SESSIONS");
  }
  if (maxPinnedContentBytes < examplesMaxTotalBytes) {
    throw new Error("TUTOR_SESSION_MAX_PINNED_CONTENT_BYTES must cover UNOSIM_EXAMPLES_MAX_TOTAL_BYTES");
  }
  return {
    ttlMs,
    maxAgeMs,
    maxSessions,
    maxSessionsPerSubject,
    maxPinnedContentBytes,
  };
}

const examplesConfig = parseExamplesConfig(process.env);
const tutorSessionConfig = parseTutorSessionConfig(process.env, examplesConfig.maxTotalBytes);

// ── Config ──────────────────────────────────────────────────────────

export const config = {
  /** Runtime environment name, captured once at startup. */
  nodeEnv: runtimeProfile.nodeEnv,
  /**
   * Server mode: "local" (dev) or "docker" (docker-compose).
   * Set via UNOSIM_SERVER_MODE env var; falls back to NODE_ENV detection.
   */
  serverMode: runtimeProfile.serverMode,

  /** Runtime backends, default runtime, offered boards and default board (plan 4.11). */
  runtime: runtimeSettings,

  /** Test-only gateway bypass for Docker integration tests. */
  dockerTestBypassGateway: runtimeProfile.dockerTestBypassGateway,

  /** Test-only identifier for capacity-run API and Docker resource attribution. */
  capacityTestRunId,

  /** True when running under a test framework */
  isTest: process.env.NODE_ENV === "test",

  /** HTTP and WebSocket authentication boundary. */
  trust,

  // ── Server ──────────────────────────────────────────────────────

  server: {
    /** HTTP and WebSocket listener port. */
    port: envInt("PORT", 3000, { min: 1, max: 65535 }),
    /** Local mode is loopback-only unless the unsafe opt-in is enabled. */
    listenHost: parseListenHost(
      trust.mode,
      process.env.UNOSIM_LISTEN_HOST,
      allowUnsafeExternalLocalBind,
    ),
    /**
     * Register destructive endpoints used for test isolation.
     * NODE_ENV=test is checked separately at the registration site so this
     * flag cannot expose them in production by itself.
     */
    enableTestEndpoints: envBool("ENABLE_TEST_ENDPOINTS", false),
    /** CSP frame-ancestors: origins allowed to embed UnoSim in an iframe */
    allowedFrameAncestors: parseAllowedFrameAncestors(process.env, runtimeProfile.nodeEnv),
    /** Exact browser origins allowed to open the simulation WebSocket. */
    allowedWebSocketOrigins: envList(
      "UNOSIM_ALLOWED_WS_ORIGINS",
      trust.mode === "local" ? localWebSocketOrigins : [],
    ),
    /** Completely bypass rate limiting (for E2E tests) */
    disableRateLimit: parseDisableRateLimit(process.env, runtimeProfile.nodeEnv),
    /** API route rate limit window */
    /** Ping interval; a WebSocket that misses one pong is terminated and its simulation freed */
    /** Open WebSocket connections per subject, per server, and new connections per subject per minute; refused with 429 */
    webSocketMaxConnectionsPerSubject: envInt("WS_MAX_CONNECTIONS_PER_SUBJECT", 8, { min: 1, max: 1_000 }),
    webSocketMaxConnections: envInt("WS_MAX_CONNECTIONS", 1_000, { min: 1, max: 100_000 }),
    webSocketConnectRatePerMinute: envInt("WS_CONNECT_RATE_PER_MINUTE", 30, { min: 1, max: 10_000 }),
    webSocketHeartbeatIntervalMs: envInt("WS_HEARTBEAT_INTERVAL_MS", 30_000, { min: 1_000, max: 600_000 }),
    /** Sustained and burst inbound messages per WebSocket connection; excess messages are dropped */
    webSocketInboundMessagesPerSecond: 500,
    webSocketInboundMessageBurst: 1_000,
    apiRateLimitWindowMs: 15 * 60 * 1000,
    /** API route rate limit in normal operation */
    apiRateLimitMax: 300,
    /** API route rate limit used when tests disable production throttling */
    apiRateLimitTestMax: 10_000,
    /** Dedicated compile request rate-limit window */
    compileRateLimitWindowMs: envInt("COMPILE_RATE_LIMIT_WINDOW_MS", 60_000, {
      min: 1,
      max: 86_400_000,
    }),
    /** Compile requests allowed per trusted identity and window */
    compileRateLimitMaxRequests: envInt("COMPILE_RATE_LIMIT_MAX_REQUESTS", 10, {
      min: 1,
      max: 10_000,
    }),
    /** Block duration after a trusted identity exceeds the compile limit */
    compileRateLimitBlockDurationMs: envInt(
      "COMPILE_RATE_LIMIT_BLOCK_DURATION_MS",
      10_000,
      { min: 1, max: 86_400_000 },
    ),
    /** Simulation start rate limit window */
    simulationRateLimitWindowMs: envInt(
      "SIMULATION_START_RATE_LIMIT_WINDOW_MS",
      2_000,
      { min: 1, max: 86_400_000 },
    ),
    /** Simulation starts allowed per window */
    simulationRateLimitMaxRequests: envInt(
      "SIMULATION_START_RATE_LIMIT_MAX_REQUESTS",
      1,
      { min: 1, max: 10_000 },
    ),
    /** Simulation start block duration after exceeding the limit */
    simulationRateLimitBlockDurationMs: envInt(
      "SIMULATION_START_RATE_LIMIT_BLOCK_DURATION_MS",
      5_000,
      { min: 1, max: 86_400_000 },
    ),
    /** Running plus queued simulation demands admitted by this process */
    simulationAdmissionMax,
    /** Maximum time an admitted demand may wait for a logical simulation slot */
    simulationQueueTimeoutMs,
    /** Cleanup interval for inactive simulation rate-limit entries */
    simulationRateLimitCleanupIntervalMs: 5 * 60 * 1000,
    /** Inactive simulation rate-limit entries are removed after this duration */
    simulationRateLimitInactiveTtlMs: 10 * 60 * 1000,
  },

  // ── Capacity ───────────────────────────────────────────────────

  capacity: {
    simulationMaxConcurrent,
    sandboxStartMaxConcurrent,
    admissionMax: simulationAdmissionMax,
    queueTimeoutMs: simulationQueueTimeoutMs,
    /** Maximum time an admitted simulation may wait for a sandbox-start slot */
    sandboxStartSlotTimeoutMs,
  },

  // ── Sandbox Pool ────────────────────────────────────────────────

  sandbox: {
    pool: {
      /** Logical runner objects kept ready; this does not create Docker containers. */
      minRunners: logicalWarmRunnerFloor,
      /** Maximum simultaneously active logical simulation sessions. */
      maxRunners: simulationMaxConcurrent,
      /** Idle logical runners are removed after this duration */
      idleTimeoutMs: envInt("SANDBOX_POOL_IDLE_TIMEOUT_MS", 120_000, { min: 1, max: 86_400_000 }),
      /** Queue policy for admitted demands waiting for simulation capacity */
      acquireTimeoutMs: simulationQueueTimeoutMs,
      /** Max time to wait while resetting a released runner */
      resetTimeoutMs: 10_000,
      /** Max queued acquire requests before rejecting immediately */
      maxQueueSize: 500,
      /** Runners stopped in parallel during shutdown (each is one docker rm) */
      shutdownConcurrency: 8,
      /** Shutdown stops waiting for one runner after this; a final sweep follows */
      shutdownStopTimeoutMs: 6_000,
    },

    // ── Per-Container Resource Limits ───────────────────────────

    resources: {
      /**
       * Docker --memory (and --memory-swap) limit in MB applied to every sandbox
       * container.  Two very different phases share this budget:
       *
       *   • Compile phase  g++/cc1plus needs 150–300 MB per invocation.
       *     Linux cgroup v2 (GitHub Actions / production) hard-kills the process
       *     the moment it exceeds the limit → must be ≥ 256 MB.
       *
       *   • Runtime phase  The pre-compiled AVR sketch typically uses < 30 MB.
       *     A tighter limit (e.g. 64 MB) would be safe here, but since compile
       *     and run happen in the same container, the compile-phase floor wins.
       *
       * Override with SANDBOX_MEMORY_MB.  docker-compose.yml mirrors this value
       * explicitly so all environments stay in sync.
       */
      memoryMB: envInt("SANDBOX_MEMORY_MB", 256, { min: 64, max: 65_536 }),
      /** Docker --cpus flag. 0.25 = 25% of one core. */
      cpuLimit: envFloat("SANDBOX_CPU_LIMIT", "0.25"),
      /** Max PIDs per container (prevents fork bombs) */
      pidsLimit: 50,
      /** Start timeout: the container is killed when the runtime has not reported RUNTIME_START after this many seconds (docker-manager.ts); it does not limit the run time, which `timeoutSec` of the start request does. */
      maxExecutionTimeSec: 60,
      /** Kill container if stdout/stderr exceeds this (bytes) */
      maxOutputBytes: 100 * 1024 * 1024,
    },

    /** Docker image used for sandbox containers */
    dockerImage: envStr("DOCKER_SANDBOX_IMAGE", "unosim-sandbox:latest"),
    /** Docker daemon socket */
    dockerHost: envStr("DOCKER_HOST", "unix:///var/run/docker.sock"),
    /** Timeout for Docker CLI availability/control probes (not simulation runtime). */
    dockerControlTimeoutMs: envInt("DOCKER_CONTROL_TIMEOUT_MS", 2_000, { min: 100, max: 30_000 }),
    /**
     * Stable identity of this deployment, kept across restarts and redeploys.
     * Owns the sandbox containers for the orphan sweep; without it, ownership
     * falls back to host and PID. Concurrently running backends need distinct IDs.
     */
    instanceId: parseInstanceId(process.env.UNOSIM_INSTANCE_ID),
    /**
     * Absolute wall-clock lifetime of a sandbox container, enforced inside the
     * container so it also ends when the backend dies; far above compile time
     * plus the longest simulation timeout. `docker pause` freezes this clock's
     * process, so a paused container ends on its pause budget instead.
     */
    maxLifetimeSeconds: sandboxMaxLifetimeSeconds,
    /**
     * Total time one run may spend paused. The backend ends a run that exceeds
     * it, which releases its runner, admission and container.
     */
    maxPausedSeconds: simulationMaxPausedSeconds,
  },

  // ── Compilation ─────────────────────────────────────────────────

  compilation: {
    /** Number of parallel compilation worker threads */
    workerCount: envInt("WORKER_COUNT", defaultWorkers, { min: 1, max: 256 }),

    /** Max simultaneous source-code compile operations (gatekeeper) */
    maxConcurrent: envInt(
      "COMPILE_MAX_CONCURRENT",
      defaultCompileMaxConcurrent,
      { min: 1, max: 256 },
    ),
    /** arduino-cli timeout for one REST compile (ms) */
    timeoutMs: 60_000,
    /** Arduino Fully Qualified Board Name */
    fqbn: getBoard(runtimeSettings.defaultBoard).fqbn,
    /** Arduino CLI core/library cache directory */
    cacheDir: envStr(
      "ARDUINO_CACHE_DIR",
      path.join(cwd, "server/arduino-cache"),
    ),
    /** Build artifact cache directory */
    buildCacheDir: envStr("BUILD_CACHE_DIR", path.join(cwd, "storage/cache")),
    /** Library packages of scripts/provision-libraries.mjs for local compiles (SSOT Libraries §10). */
    librariesDir: envStr("UNOSIM_LIBRARIES_DIR", path.join(cwd, "storage/libraries")),
    /** LRU eviction trigger for build cache (bytes) */
    buildCacheMaxBytes: envInt("BUILD_CACHE_MAX_BYTES", 2 * 1024 * 1024 * 1024, { min: 1, max: Number.MAX_SAFE_INTEGER }),
    /** Max entries kept in the compile result cache */
    resultCacheMaxEntries: 100,
    /** Time-to-live for compile result cache entries */
    resultCacheTtlMs: 5 * 60 * 1000,
    /** Subjects whose last compiled code is kept for code-less simulation starts */
    /** Max queued compile requests in the unified gatekeeper */
    gatekeeperMaxQueueSize: 500,
    /**
     * Compile sandbox of the Docker profile (plan P2.4, 4.10): one container per
     * compile. Start values from spike P0.2; P7.1 confirms them on the reference host.
     */
    sandbox: {
      image: envStr("COMPILE_SANDBOX_IMAGE", "unosim-compile-sandbox:latest"),
      memoryMB: envInt("COMPILE_SANDBOX_MEMORY_MB", 512, { min: 256, max: 65_536 }),
      /** Docker --cpus flag. */
      cpuLimit: envFloat("COMPILE_SANDBOX_CPU_LIMIT", "1"),
      pidsLimit: envInt("COMPILE_SANDBOX_PIDS_LIMIT", 128, { min: 32, max: 4_096 }),
      /** tmpfs for the core cache copy, the build and the outputs. */
      tmpfsMB: 256,
    },
  },

  // ── Examples ─────────────────────────────────────────────────────

  examples: {
    ...examplesConfig,
  },

  // ── Tutor / LLM ────────────────────────────────────────────────

  tutor: {
    diagnosticsEnabled: parseTutorDiagnosticsEnabled(process.env.UNOSIM_TUTOR_DIAGNOSTICS_ENABLED, process.env.NODE_ENV ?? "development"),
    /** The provider of a request that names none (ADR 0013). */
    provider: DEFAULT_TUTOR_PROVIDER,
    /** The providers this server may offer; unset = all released ones (`offeredTutorProviders`). */
    providers: parseTutorProviders(process.env.UNOSIM_TUTOR_PROVIDERS),
    /** Base URL of KI:connect's OpenAI-compatible API. */
    baseUrl: parseTutorBaseUrl(stripTrailingSlashes(envStr("UNOSIM_LLM_BASE_URL", "https://chat.kiconnect.nrw/api/v1"))),
    /** Provider request timeout; no provider call may outlive this window. */
    timeoutMs: envInt("UNOSIM_LLM_TIMEOUT_MS", 30_000, { min: 1_000, max: 120_000 }),
    /** A streamed Tutor answer fails as a timeout when no event arrives in this window; the total timeout still applies (ADR 0012, P6). */
    firstTokenMs: envInt("UNOSIM_LLM_FIRST_TOKEN_MS", 15_000, { min: 1_000, max: 120_000 }),
    /** Exact model IDs `Automatic` may use, in order (LearningQuestions 7.3); unset = the curated list or the default, empty = Automatic off. */
    autoModels: parseTutorAutoModels(process.env.UNOSIM_TUTOR_AUTO_MODELS),
    /** Whether the operator pinned the list; a pin replaces `tutor/models.yaml` of the examples source (ADR 0012). */
    autoModelsPinned: process.env.UNOSIM_TUTOR_AUTO_MODELS !== undefined,
    /** Learned model facts kept across restarts (ADR 0012); `storage/` is a mounted volume in Docker. */
    modelCatalogFile: path.join(cwd, "storage/tutor/model-catalog.json"),
    /** Results of model checks, shared on this instance (ADR 0013). */
    modelChecksFile: path.join(cwd, "storage/tutor/model-checks.json"),
    /** Dedicated request-scoped tutor rate limit. */
    rateLimitWindowMs: envInt("TUTOR_RATE_LIMIT_WINDOW_MS", 60_000, { min: 1_000, max: 86_400_000 }),
    rateLimitMaxRequests: envInt("TUTOR_RATE_LIMIT_MAX_REQUESTS", 20, { min: 1, max: 100 }),
    rateLimitBlockDurationMs: envInt("TUTOR_RATE_LIMIT_BLOCK_DURATION_MS", 30_000, { min: 1_000, max: 86_400_000 }),
    /** Bounded, subject-owned Course Content sessions; see parseTutorSessionConfig. */
    sessions: tutorSessionConfig,
  },

  // ── Scattered Timeouts (centralized) ────────────────────────────

  timeouts: {
    /** Max time to wait for normal source compilation capacity */
    compileGatekeeperAcquireMs: 30_000,
    /** Unified gatekeeper distributed-lock TTL */
    gatekeeperLockTTLMs: 60_000,
    /** Interval for the gatekeeper to scan for expired locks */
    gatekeeperLockCheckIntervalMs: 5_000,
    /** Default timeout for generic process execution */
    processExecutionDefaultMs: 20_000,
    /** Default registry collection wait-mode duration */
    registryWaitModeDefaultMs: 1_500,
    /** Registry wait-mode duration applied after sketch start */
    registryWaitModeAfterStartMs: 5_000,
    /** Default tick interval for stream batchers (pin/serial) */
    batcherTickIntervalMs: 50,
  },

  // ── Client Polling (served via GET /api/config) ─────────────────

  client: {
    /** /api/health ping interval */
    healthPollIntervalMs: 15_000,
    /** /api/status fetch interval */
    statusPollIntervalMs: 60_000,
    /** Suppress error toasts during startup */
    startupGraceMs: 5_000,
    /** Abort health/status fetch after this */
    fetchTimeoutMs: 2_000,
  },
};

/** The boards this deployment offers (plan 4.11). */
export function offeredBoards() {
  return enabledBoards(config.runtime.boards, config.runtime.defaultBoard, config.runtime.backends);
}

/** Subset of config safe to expose to the browser via GET /api/config */
export function getClientConfig() {
  return {
    ...config.client,
    serverMode: config.serverMode,
    tutorDiagnosticsAvailable: config.tutor.diagnosticsEnabled,
    tutor: {
      provider: config.tutor.provider,
    },
    boards: offeredBoards().map(({ id, displayName, status, runtimes }) => ({ id, displayName, status, runtimes })),
    defaultBoard: config.runtime.defaultBoard,
    runtime: { backends: [...config.runtime.backends], default: config.runtime.defaultRuntime },
  };
}

/** Read the compile limit for components that support runtime test overrides. */
export function getCompileMaxConcurrent(): number {
  return parseEnvInt("COMPILE_MAX_CONCURRENT", process.env.COMPILE_MAX_CONCURRENT, config.compilation.maxConcurrent, { min: 1, max: 256 });
}
