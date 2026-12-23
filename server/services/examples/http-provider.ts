import dns from "node:dns/promises";
import { isIP } from "node:net";
import type { FullCommitSha, RepositorySlug } from "@shared/examples";
import { config } from "../../config";
import { ExamplesLoadController } from "./examples-load-controller";
import { CourseContentLoader, type LoadedCourseContentSnapshot } from "../course-content/course-content-loader";
import { githubApiBudget } from "./github-api-budget";
import type { TextFetcher, TextFetchOptions } from "./text-fetcher";

export type LoadedRevisionSnapshot = LoadedCourseContentSnapshot;


export class ExamplesResponseTooLargeError extends Error {
  constructor() {
    super("Examples response exceeds size limit");
    this.name = "ExamplesResponseTooLargeError";
  }
}


export class SecureExamplesFetcher implements TextFetcher {
  constructor(private readonly controller?: ExamplesLoadController) {}

  fetchText(url: URL, maxBytes: number, signal?: AbortSignal, options?: TextFetchOptions): Promise<string> {
    const operation = () => fetchText(url, maxBytes, signal, options);
    return this.controller ? this.controller.runOutbound(operation, signal) : operation();
  }
}

export class RevisionProvider {
  private readonly loader: CourseContentLoader;

  constructor(
    fetcher: TextFetcher,
    maxFileFetchConcurrency = config.examples.maxFileFetchConcurrency,
  ) {
    this.loader = new CourseContentLoader(fetcher, maxFileFetchConcurrency);
  }

  async load(
    repository: RepositorySlug,
    revision: FullCommitSha,
    signal?: AbortSignal,
  ): Promise<LoadedRevisionSnapshot> {
    return this.loader.load(repository, revision, signal);
  }
}

export function validateSourceUrl(value: string): URL {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash) throw new Error("Invalid examples source URL");
  if (url.protocol !== "https:") throw new Error("External examples source must use HTTPS");
  if (isIP(url.hostname) !== 0) throw new Error("IP literal examples sources are not allowed");
  if (!config.examples.allowedHosts.includes(url.hostname.toLowerCase())) {
    throw new Error("External examples source host is not allowlisted");
  }
  return url;
}

const GITHUB_API_HOST = "api.github.com";

async function fetchText(url: URL, maxBytes: number, requestSignal?: AbortSignal, options?: TextFetchOptions): Promise<string> {
  requestSignal?.throwIfAborted();
  const validated = validateSourceUrl(url.toString());
  if (options?.representation === "github-commit-sha" && (
    validated.hostname !== GITHUB_API_HOST || !/^\/repos\/[^/]+\/[^/]+\/commits\/[^/]+$/.test(validated.pathname)
  )) throw new Error("SHA representation requires a GitHub commit URL");
  await assertPublicHost(validated.hostname);
  requestSignal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(requestSignal?.reason);
  if (requestSignal?.aborted) abort();
  else requestSignal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), config.examples.timeoutMs);
  try {
    const response = await requestSource(validated, controller.signal, options);
    if (response.status >= 300 && response.status < 400) throw new Error("Redirects are not allowed for examples");
    if (!response.ok) throw new Error(`Examples source returned ${response.status}`);
    const contentLength = response.headers.get("content-length");
    if (contentLength && Number(contentLength) > maxBytes) throw new ExamplesResponseTooLargeError();
    if (!response.body) throw new Error("Examples response has no body");
    return await readLimitedText(response.body, maxBytes);
  } finally {
    clearTimeout(timeout);
    requestSignal?.removeEventListener("abort", abort);
  }
}

async function requestSource(url: URL, signal: AbortSignal, options?: TextFetchOptions): Promise<Response> {
  const isGitHubApi = url.hostname.toLowerCase() === GITHUB_API_HOST;
  // The optional token is sent to the GitHub REST API only, never to raw content hosts.
  const token = isGitHubApi ? config.examples.githubToken : undefined;
  const headers = {
    ...(options?.representation === "github-commit-sha" ? { accept: "application/vnd.github.sha" } : {}),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  const response = await fetch(url, {
    signal,
    redirect: "manual",
    ...(Object.keys(headers).length ? { headers } : {}),
  });
  if (isGitHubApi) githubApiBudget.observe(response.status, response.headers);
  return response;
}

async function readLimitedText(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<string> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ExamplesResponseTooLargeError();
    }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function assertPublicHost(hostname: string): Promise<void> {
  const addresses = await dns.lookup(hostname, { all: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error("Examples source resolves to a private or reserved address");
  }
}

/** Private and reserved IPv4 blocks: the first octet and the range of the second one. */
const PRIVATE_IPV4_BLOCKS: ReadonlyArray<{ readonly first: number; readonly second: readonly [from: number, to: number] }> = [
  { first: 0, second: [0, 255] },
  { first: 10, second: [0, 255] },
  { first: 100, second: [64, 127] },
  { first: 127, second: [0, 255] },
  { first: 169, second: [254, 254] },
  { first: 172, second: [16, 31] },
  { first: 192, second: [168, 168] },
];
const IPV4_MAPPED_PREFIX = "::ffff:";
/** Unspecified address and loopback. */
const RESERVED_IPV6_ADDRESSES: ReadonlySet<string> = new Set(["::", "::1"]);
/** Unique local addresses (fc00::/7) and link-local addresses (fe80::/10). */
const PRIVATE_IPV6_PREFIXES = ["fc", "fd", "fe8", "fe9", "fea", "feb"] as const;

function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  return PRIVATE_IPV4_BLOCKS.some(({ first, second: [from, to] }) => a === first && b >= from && b <= to);
}

function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) return isPrivateIPv4(address);
  const normalized = address.toLowerCase();
  if (normalized.startsWith(IPV4_MAPPED_PREFIX)) return isPrivateAddress(normalized.slice(IPV4_MAPPED_PREFIX.length));
  return RESERVED_IPV6_ADDRESSES.has(normalized) || PRIVATE_IPV6_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
