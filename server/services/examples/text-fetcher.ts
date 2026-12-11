/** Fetches a bounded text over HTTP; implemented by the examples fetcher, used by the course content loader. */
export interface TextFetchOptions {
  readonly representation?: "github-commit-sha";
}

export interface TextFetcher {
  fetchText(url: URL, maxBytes: number, signal?: AbortSignal, options?: TextFetchOptions): Promise<string>;
}
