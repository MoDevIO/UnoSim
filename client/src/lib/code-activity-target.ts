import type { CodeActivityTarget } from "@shared/code-activity";

/** Whether two targets are the same: the sketch, or the same function (file, line and name). */
export function sameCodeActivityTarget(left: CodeActivityTarget, right: CodeActivityTarget): boolean {
  if (left.kind === "sketch") return right.kind === "sketch";
  return right.kind === "function" && left.file === right.file && left.line === right.line && left.name === right.name;
}
