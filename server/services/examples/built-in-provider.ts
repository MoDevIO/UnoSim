import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePathWithinRoot } from "../../security/safe-paths";
import type { ExampleRecord } from "./examples-schema";
import { attachCatalogLibraries } from "../libraries/library-service";
import { BUILTIN_LIBRARY_EXAMPLES_CATEGORY } from "@shared/examples";
import { BOARD_CATALOG, type BoardId } from "@shared/boards";

/** The folder of the library examples below public/examples; its subfolders are packages, not examples. */
const LIBRARY_EXAMPLES_DIRECTORY = "libraries";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** A general example names itself in the first line of its leading block comment, e.g. "01 Blink". */
function headerTitle(content: string): string | undefined {
  const title = /^\/\*[ \t]*\r?\n[ \t]*\*[ \t]+([^\r\n]+)/.exec(content)?.[1]?.trim();
  return title || undefined;
}

/**
 * The board a general example is written for: a `Board:` line in its leading block comment names it by its
 * display name (`* Board:   Arduino Mega 2560`); without one it is the Uno, whose pins and rates the tour uses.
 */
function headerBoard(content: string): BoardId {
  const header = content.startsWith("/*") ? content.slice(0, content.indexOf("*/") + 1) : "";
  const BOARD_LINE = "* Board:";
  const line = header.split("\n").map((text) => text.trim()).find((text) => text.startsWith(BOARD_LINE));
  if (line === undefined) return "uno";
  const name = line.slice(BOARD_LINE.length).trim();
  const board = BOARD_CATALOG.find(({ displayName }) => displayName === name);
  if (!board) throw new Error(`Built-in example names an unknown board: ${name}`);
  return board.id;
}

export class BuiltInProvider {
  private snapshotPromise: Promise<ExampleRecord[]> | null = null;

  getExamples(): Promise<ExampleRecord[]> {
    this.snapshotPromise ??= this.loadExamples();
    return this.snapshotPromise;
  }

  private async loadExamples(): Promise<ExampleRecord[]> {
    const publicCandidates = [
      path.resolve(__dirname, "../../../public"),
      path.resolve(__dirname, "public"),
      path.resolve(__dirname, "../../public"),
    ];
    let publicDir = publicCandidates[0];
    for (const candidate of publicCandidates) {
      try {
        await stat(candidate);
        publicDir = candidate;
        break;
      } catch {
        // Try the next runtime layout.
      }
    }

    const examplesRoot = path.resolve(publicDir, "examples");
    const files: string[] = [];
    await this.collectFiles(examplesRoot, examplesRoot, files);
    files.sort((a, b) => a.localeCompare(b));
    const sketches = files.filter((file) => file.toLowerCase().endsWith(".ino"));

    const examples = await Promise.all(sketches.map(async (relativePath) => {
      const relativeDirectory = path.dirname(relativePath);
      const relatedHeaders = files.filter(
        (file) => path.dirname(file) === relativeDirectory && file.toLowerCase().endsWith(".h"),
      );
      const exampleFiles = [relativePath, ...relatedHeaders];
      const loadedFiles = await Promise.all(exampleFiles.map(async (file) => ({
        name: path.basename(file),
        path: file.replaceAll(path.sep, "/"),
        content: await readFile(resolvePathWithinRoot(examplesRoot, file), "utf8"),
      })));
      const name = path.basename(relativePath);
      // A general example is a single sketch or a sketch folder of its own; only `libraries/` holds library examples.
      const general = relativePath.split(path.sep)[0] !== LIBRARY_EXAMPLES_DIRECTORY;
      const category = general ? "Built-in" : BUILTIN_LIBRARY_EXAMPLES_CATEGORY;
      return {
        id: `builtin-${relativePath.replaceAll(path.sep, "-").replaceAll(/[^A-Za-z0-9_-]/g, "-").replaceAll(/-+/g, "-").replaceAll(/(?:^-|-$)/g, "")}`,
        title: headerTitle(loadedFiles[0].content) ?? name.replaceAll(/\.(?:ino|h)$/gi, "").replaceAll(/[-_]+/g, " "),
        category,
        files: loadedFiles,
        main: name,
        source: "builtin" as const,
        // A general sketch names its board in its header (default Uno); a library example states its boards in the catalog.
        ...(general ? { board: headerBoard(loadedFiles[0].content) } : {}),
      };
    }));
    return attachCatalogLibraries(examples);
  }

  private async collectFiles(root: string, current: string, output: string[]): Promise<void> {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const relative = path.relative(root, path.join(current, entry.name));
      if (entry.isDirectory()) {
        await this.collectFiles(root, path.join(current, entry.name), output);
      } else if (/\.(?:ino|h)$/i.test(entry.name)) {
        output.push(relative);
      }
    }
  }
}
