/** Fetches one board SVG; a missing file (404) or a server error is a failure, not an empty board. */
export async function fetchBoardSvg(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Board image ${url} returned ${response.status}`);
  return response.text();
}
