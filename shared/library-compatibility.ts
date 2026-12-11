/** How far a library package is known to work on a board (ssot_function_definition_Libraries.md §3). */
export const COMPATIBILITY_STATUSES = ["verified", "untested", "unsupported"] as const;
export type CompatibilityStatus = (typeof COMPATIBILITY_STATUSES)[number];

export interface CompatibilityStatement {
  readonly status: CompatibilityStatus;
  readonly reason?: string;
}
