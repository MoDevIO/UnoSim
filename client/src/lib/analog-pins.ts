/** The analog pins of the board: those the source reads plus those a run reported, sorted, each once. */
export function mergeAnalogPins(fromSource: readonly number[], fromRun: readonly number[]): number[] {
  return [...new Set([...fromSource, ...fromRun])].sort((a, b) => a - b);
}
