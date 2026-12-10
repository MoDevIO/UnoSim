import type { ParserMessage, IOPinRecord } from "./schema";
import type { SimulationArtifact } from "./simulation-artifact";

/** One structured compiler diagnostic. */
export interface CompilationError {
  file: string;
  line: number;
  column: number;
  type: 'error' | 'warning';
  message: string;
}

/** The outcome of one compile, as the compiler, the worker protocol and the routes exchange it. */
export interface CompilationResult {
  success: boolean;
  output: string;
  // raw stderr text for backwards compatibility and debugging
  stderr?: string;
  // structured list of errors/warnings from the compiler
  errors: CompilationError[];
  binary?: Buffer;
  arduinoCliStatus: "idle" | "compiling" | "success" | "error";
  // gccStatus removed – it was deprecated and is no longer populated
  parserMessages?: ParserMessage[]; // Parser validation messages
  ioRegistry?: IOPinRecord[]; // I/O Registry for visualization
  /** Flash image of a successful build for a catalog board (plan E5); the route decides whether it is delivered. */
  artifact?: SimulationArtifact;
}
