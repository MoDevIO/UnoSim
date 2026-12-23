import dns from "node:dns/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SecureExamplesFetcher, validateSourceUrl } from "../../../server/services/examples/http-provider";

vi.mock("node:dns/promises", () => ({
  default: { lookup: vi.fn().mockResolvedValue([{ address: "140.82.121.3" }]) },
}));

describe("secure external examples fetcher", () => {
  beforeEach(() => {
    vi.mocked(dns.lookup).mockResolvedValue([{ address: "140.82.121.3", family: 4 }] as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("allows only HTTPS allowlisted hosts without credentials", () => {
    expect(validateSourceUrl("https://api.github.com/repos/owner/repo/commits/main").hostname).toBe("api.github.com");
    expect(() => validateSourceUrl("http://api.github.com/repos/owner/repo")).toThrow(/HTTPS/);
    expect(() => validateSourceUrl("https://user:secret@api.github.com/repos/owner/repo")).toThrow(/Invalid/);
    expect(() => validateSourceUrl("https://example.test/owner/repo")).toThrow(/allowlisted/);
    expect(() => validateSourceUrl("https://127.0.0.1/owner/repo")).toThrow(/IP literal/);
  });

  it("rejects redirects and private DNS targets", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 302 }));
    vi.stubGlobal("fetch", fetchMock);
    const fetcher = new SecureExamplesFetcher();
    await expect(fetcher.fetchText(new URL("https://api.github.com/test"), 100)).rejects.toThrow(/Redirects/);
    expect(fetchMock).toHaveBeenCalledWith(expect.any(URL), expect.not.objectContaining({ headers: expect.anything() }));
    vi.mocked(dns.lookup).mockResolvedValue([{ address: "127.0.0.1", family: 4 }] as never);
    await expect(fetcher.fetchText(new URL("https://api.github.com/test"), 100)).rejects.toThrow(/private or reserved/);
  });

  it.each([
    "0.0.0.0", "10.0.0.1", "10.255.255.255", "100.64.0.1", "100.127.255.254", "127.0.0.1", "169.254.169.254",
    "172.16.0.1", "172.31.255.254", "192.168.0.1", "::", "::1", "::ffff:10.0.0.1", "::FFFF:192.168.1.1",
    "fc00::1", "fd12:3456::1", "fe80::1", "FE9F::1", "fea0::1", "febf::1",
  ])("does not contact a source that resolves to the private or reserved address %s", async (address) => {
    const fetchMock = vi.fn(async () => new Response("content"));
    vi.stubGlobal("fetch", fetchMock);
    // One public address does not make the private one acceptable.
    vi.mocked(dns.lookup).mockResolvedValue([{ address: "140.82.121.3" }, { address }] as never);
    await expect(new SecureExamplesFetcher().fetchText(new URL("https://api.github.com/test"), 100)).rejects.toThrow(/private or reserved/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "1.1.1.1", "11.0.0.1", "100.63.255.255", "100.128.0.1", "126.255.255.255", "128.0.0.1", "169.253.0.1", "169.255.0.1",
    "172.15.255.255", "172.32.0.1", "192.167.255.255", "192.169.0.1", "::ffff:140.82.121.3", "2606:50c0:8000::153", "fec0::1",
  ])("contacts a source that resolves to %s, just outside the private blocks", async (address) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("content")));
    vi.mocked(dns.lookup).mockResolvedValue([{ address }] as never);
    await expect(new SecureExamplesFetcher().fetchText(new URL("https://api.github.com/test"), 100)).resolves.toBe("content");
  });

  it("enforces declared and streamed response size limits", async () => {
    const fetcher = new SecureExamplesFetcher();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("small", { headers: { "content-length": "101" } })));
    await expect(fetcher.fetchText(new URL("https://api.github.com/test"), 100)).rejects.toThrow(/size limit/);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x".repeat(101))));
    await expect(fetcher.fetchText(new URL("https://api.github.com/test"), 100)).rejects.toThrow(/size limit/);
  });

  it("aborts an outbound request at the configured timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_url: URL, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })));
    const pending = new SecureExamplesFetcher().fetchText(new URL("https://api.github.com/test"), 100);
    const rejection = expect(pending).rejects.toThrow(/Aborted/);
    await vi.advanceTimersByTimeAsync(5_001);
    await rejection;
  });

  it("does not begin a Course Content fetch for an already-aborted request", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(new SecureExamplesFetcher().fetchText(
      new URL("https://api.github.com/test"),
      100,
      controller.signal,
    )).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
