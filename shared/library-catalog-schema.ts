import { z } from "./zod";
import { boundedArray } from "./bounded-array";
import { boardIdSchema, RUNTIME_KINDS } from "./boards";
import { INPUT_LIMITS } from "./input-limits";
import { COMPATIBILITY_STATUSES } from "./library-compatibility";
import { libraryNameSchema, libraryRequirementSchema, libraryVersionSchema } from "./library-requirements";

/**
 * Schemas of the curated library packages and of `GET /api/libraries`
 * (ssot/ssot_function_definition_Libraries.md §3, §5). Apart from
 * shared/libraries.ts so the client loads them only with the catalog.
 */

const HEADER_NAME = /^\w[\w./+-]*\.(?:h|hpp)$/;
const HEX_64 = /^[0-9a-f]{64}$/;

const statementFields = { status: z.enum(COMPATIBILITY_STATUSES), reason: z.optional(z.string().check(z.minLength(1), z.maxLength(300))) };

export const libraryPackageSchema = z.strictObject({
  name: libraryNameSchema,
  version: libraryVersionSchema,
  description: z.string().check(z.minLength(1), z.maxLength(500)),
  author: z.string().check(z.minLength(1), z.maxLength(200)),
  license: z.string().check(z.minLength(1), z.maxLength(100)),
  documentationUrl: z.url().check(z.maxLength(500)),
  /** Public headers: a written `#include` of one of them belongs to this package. */
  headers: boundedArray(z.string().check(z.regex(HEADER_NAME)), 50, 1),
  /** The includes "Include" inserts. */
  includes: boundedArray(z.string().check(z.regex(HEADER_NAME)), 10, 1),
  dependencies: boundedArray(libraryRequirementSchema, INPUT_LIMITS.compile.maxLibraries),
  /** SHA-256 of the immutable package archive. */
  sha256: z.string().check(z.regex(HEX_64)),
  examples: boundedArray(z.strictObject({
    title: z.string().check(z.minLength(1), z.maxLength(160)),
    path: z.string().check(z.minLength(1), z.maxLength(512)),
    /** The id of the built-in example at `path`, filled in by the server. */
    exampleId: z.optional(z.string().check(z.minLength(1), z.maxLength(128))),
  }), 20),
  compatibility: z.strictObject({
    compile: z.array(z.strictObject({ board: boardIdSchema, ...statementFields })),
    runtime: z.array(z.strictObject({ board: boardIdSchema, runtime: z.enum(RUNTIME_KINDS), ...statementFields })),
  }),
});
export type LibraryPackage = z.infer<typeof libraryPackageSchema>;

/** `GET /api/libraries`: the offered packages and whether this deployment provides each one. */
export const libraryCatalogResponseSchema = z.strictObject({
  schemaVersion: z.literal(1),
  packages: z.array(z.strictObject({ ...libraryPackageSchema.shape, available: z.boolean(),
    unavailableReason: z.optional(z.string().check(z.maxLength(300))) })),
});
export type LibraryCatalogResponse = z.infer<typeof libraryCatalogResponseSchema>;
export type OfferedLibraryPackage = LibraryCatalogResponse["packages"][number];
