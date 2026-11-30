import { z } from "@shared/zod";
import { boardIdSchema } from "@shared/boards";
import type { ExampleTutorAnnotation } from "../course-content/embedded-tutor-annotation";
import { boundedArray } from "@shared/bounded-array";
import type { LibraryRequirement } from "@shared/libraries";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const SAFE_FILE_NAME = /^[A-Z0-9][A-Z0-9_.-]{0,127}\.(?:ino|h)$/i;

export const manifestFileSchema = z.object({
  name: z.string().check(z.minLength(1), z.maxLength(128), z.regex(SAFE_FILE_NAME)),
  path: z.string().check(z.minLength(1), z.maxLength(512)),
});

export const manifestExampleSchema = z.object({
  id: z.string().check(z.regex(SAFE_ID)),
  title: z.string().check(z.minLength(1), z.maxLength(160)),
  category: z.string().check(z.minLength(1), z.maxLength(100)),
  description: z.optional(z.string().check(z.maxLength(500))),
  /** The board the example is written for (plan P4.6); optional, and an id this version does not know counts as none. */
  board: z.catch(z.optional(boardIdSchema), undefined),
  files: boundedArray(manifestFileSchema, 100, 1),
  main: z.string().check(z.regex(SAFE_FILE_NAME)),
});

export const examplesManifestSchema = z.object({
  schemaVersion: z.literal(1),
  repository: z.optional(z.string().check(z.maxLength(256))),
  ref: z.optional(z.string().check(z.maxLength(128))),
  examples: boundedArray(manifestExampleSchema, 1000),
});

export type ManifestFile = z.infer<typeof manifestFileSchema>;
/** A v2 entry may name direct library requirements (SSOT Libraries §8.3); a built-in one gets them from the catalog. */
export type ManifestExample = z.infer<typeof manifestExampleSchema> & { libraries?: LibraryRequirement[] };
export type ExamplesManifest = z.infer<typeof examplesManifestSchema>;
export type ExamplesManifestCore = Omit<ExamplesManifest, "schemaVersion" | "examples"> & { schemaVersion: 1 | 2; examples: ManifestExample[] };

export type ExampleFile = ManifestFile & {
  content: string;
};

export type ExampleRecord = Omit<ManifestExample, "files"> & {
  files: ExampleFile[];
  source: "builtin" | "external";
  tutorAnnotation?: ExampleTutorAnnotation;
};

export function validateManifestReferences(manifest: Pick<ExamplesManifest, "examples">): void {
  const ids = new Set<string>();

  for (const example of manifest.examples) {
    if (ids.has(example.id)) {
      throw new Error(`Duplicate example id: ${example.id}`);
    }
    ids.add(example.id);
    validateExampleReferences(example);
  }
}

function validateExampleReferences(example: ManifestExample): void {
  const names = new Set<string>();
  const paths = new Set<string>();
  let mainCount = 0;

  for (const file of example.files) {
    validateExampleFile(file, names, paths);
    if (file.path.toLowerCase().endsWith(".ino") && file.name === example.main) {
      mainCount++;
    }
  }

  if (mainCount !== 1 || !names.has(example.main)) {
    throw new Error(`Invalid main file for example: ${example.id}`);
  }
}

function validateExampleFile(
  file: ManifestFile,
  names: Set<string>,
  paths: Set<string>,
): void {
  if (names.has(file.name)) throw new Error(`Duplicate file name: ${file.name}`);
  if (paths.has(file.path)) throw new Error(`Duplicate file path: ${file.path}`);
  names.add(file.name);
  paths.add(file.path);

  if (!isSafeRelativePath(file.path)) {
    throw new Error(`Invalid example path: ${file.path}`);
  }
  if (file.path.toLowerCase().endsWith(".ino") !== file.name.toLowerCase().endsWith(".ino")) {
    throw new Error(`File name/path extension mismatch: ${file.name}`);
  }
}

export function isSafeRelativePath(value: string): boolean {
  if (!value || value.includes("\\") || value.includes("\0")) return false;
  if (value.startsWith("/") || value.startsWith("//")) return false;
  const segments = value.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) return false;
  return /\.(?:ino|h)$/i.test(value);
}
