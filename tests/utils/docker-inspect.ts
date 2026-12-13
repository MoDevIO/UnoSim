import { execFile } from "node:child_process";

/**
 * `docker inspect <name>` for integration tests that check a container's settings. The backend never
 * inspects containers, so its ProcessExecutor refuses this call; the tests run it directly.
 */
export function dockerInspect(name: string): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve) => {
    execFile("docker", ["inspect", name], { timeout: 5_000 }, (error, stdout) => {
      const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
      resolve({ code, stdout: String(stdout ?? "") });
    });
  });
}
