import { z } from "./zod";
import type { BoardId } from "./boards";
import type { LibraryRequirement } from "./libraries";
import { INPUT_LIMITS } from "./input-limits";

const OWNER_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const REPOSITORY_PATTERN = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

export const repositorySlugSchema = z.string().check(z.minLength(3), z.maxLength(INPUT_LIMITS.examples.maxRepositorySlugChars), z.refine((value) => {
    const segments = value.split("/");
    if (segments.length !== 2) return false;
    const [owner, repository] = segments;
    return Boolean(
      owner
      && repository
      && owner.length <= INPUT_LIMITS.examples.maxRepositoryOwnerChars
      && repository.length <= INPUT_LIMITS.examples.maxRepositoryNameChars
      && OWNER_PATTERN.test(owner)
      && !owner.includes("--")
      && REPOSITORY_PATTERN.test(repository)
      && repository !== "."
      && repository !== ".."
      && !repository.endsWith(".git"),
    );
  }, "Invalid canonical repository slug"));

export const examplesRefSchema = z.string().check(
  z.minLength(1),
  z.maxLength(INPUT_LIMITS.examples.maxRefChars),
  z.regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
);

export const fullCommitShaSchema = z.string().check(z.regex(/^[0-9a-f]{40}$/));

export type RepositorySlug = z.infer<typeof repositorySlugSchema>;
export type ExamplesRef = z.infer<typeof examplesRefSchema>;
export type FullCommitSha = z.infer<typeof fullCommitShaSchema>;

export const browserOverrideSelectionSchema = z.strictObject({
  repository: repositorySlugSchema,
  ref: examplesRefSchema,
});

export const validateExamplesRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  selection: browserOverrideSelectionSchema,
});

export type BrowserOverrideSelection = z.infer<typeof browserOverrideSelectionSchema>;
export type ExamplesRequestSelection =
  | { kind: "default" }
  | ({ kind: "browser-override" } & BrowserOverrideSelection);

export type ExamplesSourceMetadata =
  | {
      selection: "default";
      mode: "builtin";
      repository: null;
      ref: null;
      revision: null;
      status: "builtin";
      stale: false;
      tutor?: TutorCapabilityMetadata;
    }
  | {
      selection: "default" | "browser-override";
      mode: "repository-ref";
      repository: RepositorySlug;
      ref: ExamplesRef;
      revision: FullCommitSha;
      status: "remote" | "cache";
      stale: boolean;
      tutor?: TutorCapabilityMetadata;
    };

export type TutorCapabilityMetadata =
  | { status: "absent" }
  | { status: "valid" }
  | { status: "invalid"; reason: "invalid-tutor-bundle" };

export interface ExampleFile {
  name: string;
  path: string;
  content: string;
}

/** The category of the built-in library examples; the menu shows them in their own folder after the tour. */
export const BUILTIN_LIBRARY_EXAMPLES_CATEGORY = "libraries";

export interface ExampleCatalogItem {
  id: string;
  title: string;
  category: string;
  description?: string;
  /** The board the example is written for; absent for examples that fit every board. */
  board?: BoardId;
  main: string;
  source: "builtin" | "external";
  files: Array<Omit<ExampleFile, "content">>;
  /** Direct library requirements; loading the example makes them the project's selection (SSOT Libraries §8.2). */
  libraries?: LibraryRequirement[];
}

export interface ExamplesCatalogResponse {
  schemaVersion: 1;
  source: ExamplesSourceMetadata;
  examples: ExampleCatalogItem[];
}

export interface ExampleDetailResponse {
  schemaVersion: 1;
  id: string;
  title: string;
  category: string;
  description?: string;
  main: string;
  source: "builtin" | "external";
  revision: FullCommitSha | null;
  files: ExampleFile[];
  libraries?: LibraryRequirement[];
}

export type ExamplesErrorCode =
  | "INVALID_SELECTION"
  | "INVALID_REF"
  | "INVALID_REVISION"
  | "INVALID_SNAPSHOT"
  | "SOURCE_UNAVAILABLE"
  | "EXAMPLE_NOT_FOUND"
  | "RATE_LIMITED"
  | "LOAD_CAPACITY_EXCEEDED";
