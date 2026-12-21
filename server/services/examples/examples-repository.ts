import type {
  BrowserOverrideSelection,
  ExampleDetailResponse,
  ExamplesCatalogResponse,
  ExamplesRef,
  ExamplesRequestSelection,
  ExamplesSourceMetadata,
  FullCommitSha,
  RepositorySlug,
  TutorCapabilityMetadata,
} from "@shared/examples";
import { config, type ParsedExamplesConfig } from "../../config";
import { BuiltInProvider } from "./built-in-provider";
import { ExamplesCache, type RevisionCacheEntry, toSourceCacheKey } from "./examples-cache";
import type { TutorCapability } from "../course-content/course-content-loader";
import type { TutorModelsCapability } from "../tutor/curated-models";
import { ExamplesError } from "./examples-error";
import { GitHubRevisionResolver } from "./github-revision-resolver";
import { ExamplesLoadController } from "./examples-load-controller";
import { RevisionProvider, SecureExamplesFetcher } from "./http-provider";
import type { ExampleRecord } from "./examples-schema";
import { SourceProvider, type RequestContext } from "./source-provider";
import { resolveExamplesSelection } from "./source-selection";
import type {
  ResolvedTutorCourseContent,
  TutorCourseContentRequest,
  TutorCourseContentResolver,
} from "../course-content/course-content-session";

export interface ExamplesRepositoryOptions {
  examplesConfig?: ParsedExamplesConfig;
  builtInProvider?: Pick<BuiltInProvider, "getExamples">;
  sourceProvider?: Pick<SourceProvider, "resolve" | "getRevision">;
  cache?: ExamplesCache;
  loadController?: ExamplesLoadController;
}

export class ExamplesRepository implements TutorCourseContentResolver {
  private readonly examplesConfig: ParsedExamplesConfig;
  private readonly builtInProvider: Pick<BuiltInProvider, "getExamples">;
  private readonly sourceProvider: Pick<SourceProvider, "resolve" | "getRevision">;

  constructor(options: ExamplesRepositoryOptions = {}) {
    this.examplesConfig = options.examplesConfig ?? config.examples;
    this.builtInProvider = options.builtInProvider ?? new BuiltInProvider();
    const loads = options.loadController ?? new ExamplesLoadController({
      maxConcurrentLoads: this.examplesConfig.maxConcurrentLoads,
      maxLoadQueue: this.examplesConfig.maxLoadQueue,
      maxOutboundFetches: this.examplesConfig.maxOutboundFetches,
      globalLoadStartsPerMinute: this.examplesConfig.globalLoadStartsPerMinute,
    });
    const fetcher = new SecureExamplesFetcher(loads);
    const cache = options.cache ?? new ExamplesCache({
      maxSources: this.examplesConfig.maxSources,
      maxSnapshots: this.examplesConfig.snapshotCacheMaxEntries,
      maxSnapshotBytes: this.examplesConfig.snapshotCacheMaxBytes,
      protectedSourceKeys: this.examplesConfig.mode === "repository-ref" && this.examplesConfig.repository
        ? [toSourceCacheKey(this.examplesConfig.repository, this.examplesConfig.ref)]
        : [],
    });
    this.sourceProvider = options.sourceProvider ?? new SourceProvider(
      new GitHubRevisionResolver(fetcher),
      new RevisionProvider(fetcher, this.examplesConfig.maxFileFetchConcurrency),
      cache,
      loads,
      { refreshMs: this.examplesConfig.refreshMs, refreshRetryMs: this.examplesConfig.refreshRetryMs },
    );
  }

  async validate(selection: BrowserOverrideSelection, context: RequestContext): Promise<ExamplesSourceMetadata> {
    const resolved = resolveExamplesSelection({ kind: "browser-override", ...selection }, this.examplesConfig);
    if (resolved.mode !== "repository-ref") {
      throw new ExamplesError("INVALID_SELECTION", "Invalid external examples selection");
    }
    const result = await this.sourceProvider.resolve(resolved.repository, resolved.ref, this.withPriority(context, resolved), true);
    return {
      selection: "browser-override",
      mode: "repository-ref",
      repository: resolved.repository,
      ref: resolved.ref,
      revision: result.revision,
      status: result.status,
      stale: false,
      tutor: tutorMetadata(result.snapshot.tutor),
    };
  }

  async getBuiltInCatalog(): Promise<ExamplesCatalogResponse> {
    return this.catalog({
      selection: "default", mode: "builtin", repository: null, ref: null,
      revision: null, status: "builtin", stale: false, tutor: { status: "absent" },
    }, await this.builtInProvider.getExamples());
  }

  async getCatalog(selection: ExamplesRequestSelection, context: RequestContext): Promise<ExamplesCatalogResponse> {
    const resolved = resolveExamplesSelection(selection, this.examplesConfig);
    if (resolved.mode === "builtin") {
      return this.getBuiltInCatalog();
    }
    const builtins = await this.builtInProvider.getExamples();
    const remote = await this.sourceProvider.resolve(resolved.repository, resolved.ref, this.withPriority(context, resolved), false);
    return this.catalog({
      selection: resolved.selection,
      mode: "repository-ref",
      repository: resolved.repository,
      ref: resolved.ref,
      revision: remote.revision,
      status: remote.status,
      stale: remote.stale,
      tutor: tutorMetadata(remote.snapshot.tutor),
    }, deduplicateExamples([...builtins, ...remote.snapshot.examples]));
  }

  async getExample(
    repository: RepositorySlug | undefined,
    revision: FullCommitSha | undefined,
    id: string,
    context: RequestContext,
  ): Promise<ExampleDetailResponse | null> {
    const builtins = await this.builtInProvider.getExamples();
    const builtin = builtins.find((candidate) => candidate.id === id);
    if (builtin) return toDetail(builtin, null);
    if (!repository && !revision) return null;
    if (!repository || !revision) {
      throw new ExamplesError("INVALID_REVISION", "External example details require repository and revision");
    }
    const snapshot = await this.sourceProvider.getRevision(repository, revision, context);
    const example = snapshot.examples.find((candidate) => candidate.id === id);
    return example ? toDetail(example, revision) : null;
  }

  /**
   * The browser revision is untrusted metadata (Course Content SSOT 5). Without an
   * example, the server pins the selection's current revision. An example stays on
   * the revision it was loaded from while that snapshot is a validated one of the
   * same repository/ref; otherwise only the current revision is accepted.
   */
  async resolveTutorContent(request: TutorCourseContentRequest, context: RequestContext): Promise<ResolvedTutorCourseContent> {
    const prioritized = this.withPriority(context, request);
    const snapshot = request.exampleId === undefined
      ? (await this.sourceProvider.resolve(request.repository, request.ref, prioritized, true)).snapshot
      : await this.exampleSnapshot(request, prioritized);
    this.assertExampleInSnapshot(snapshot.examples, request.exampleId);
    return {
      ...request,
      revision: snapshot.revision,
      tutor: snapshot.tutor ?? { status: "absent" },
      contentBytes: snapshot.contentBytes,
      ...(request.exampleId !== undefined && snapshot.exampleTutorAnnotations?.has(request.exampleId)
        ? annotatedExample(snapshot, request.exampleId)
        : {}),
    };
  }

  /**
   * `tutor/models.yaml` of the configured default source, through the same cache and refresh as its examples.
   * A browser override never contributes: a repository a browser selects cannot approve a model (ADR 0012).
   */
  async defaultTutorModels(): Promise<TutorModelsCapability> {
    const source = resolveExamplesSelection({ kind: "default" }, this.examplesConfig);
    if (source.mode !== "repository-ref") return { status: "absent" };
    const context: RequestContext = { identity: "tutor-model-catalog", requestId: "tutor-model-catalog", sourcePriority: "default" };
    const resolved = await this.sourceProvider.resolve(source.repository, source.ref, context, false);
    return resolved.snapshot.tutorModels ?? { status: "absent" };
  }

  /** The operator default keeps a GitHub quota reserve that browser overrides cannot spend. */
  private withPriority(context: RequestContext, source: { repository: RepositorySlug; ref: ExamplesRef }): RequestContext {
    const isDefault = this.examplesConfig.mode === "repository-ref"
      && source.repository === this.examplesConfig.repository
      && source.ref === this.examplesConfig.ref;
    return { ...context, sourcePriority: isDefault ? "default" : "override" };
  }

  private async exampleSnapshot(request: TutorCourseContentRequest, context: RequestContext): Promise<RevisionCacheEntry> {
    try {
      return await this.sourceProvider.getRevision(request.repository, request.revision, context, request.ref);
    } catch (error) {
      if (!(error instanceof ExamplesError) || error.code !== "INVALID_REVISION") throw error;
    }
    const resolved = await this.sourceProvider.resolve(request.repository, request.ref, context, true);
    if (resolved.revision !== request.revision) {
      throw new ExamplesError("INVALID_REVISION", "Course Content example revision is no longer available");
    }
    return resolved.snapshot;
  }

  private assertExampleInSnapshot(examples: readonly ExampleRecord[], exampleId: string | undefined): void {
    if (exampleId !== undefined && !examples.some(({ id }) => id === exampleId)) {
      throw new ExamplesError("EXAMPLE_NOT_FOUND", "Course Content example is not in the selected revision");
    }
  }

  private catalog(source: ExamplesSourceMetadata, examples: ExampleRecord[]): ExamplesCatalogResponse {
    return {
      schemaVersion: 1,
      source,
      examples: examples.map(({ files, tutorAnnotation: _tutorAnnotation, ...example }) => ({
        ...example,
        files: files.map(({ content: _content, ...file }) => file),
      })),
    };
  }
}

function tutorMetadata(value: TutorCapability | undefined): TutorCapabilityMetadata {
  if (!value || value.status === "absent") return { status: "absent" };
  return value.status === "valid"
    ? { status: "valid" }
    : { status: "invalid", reason: "invalid-tutor-bundle" };
}

function toDetail(example: ExampleRecord, revision: FullCommitSha | null): ExampleDetailResponse {
  const main = example.files.find((file) => file.name === example.main);
  const remaining = example.files.filter((file) => file !== main);
  return {
    schemaVersion: 1,
    id: example.id,
    title: example.title,
    category: example.category,
    ...(example.description === undefined ? {} : { description: example.description }),
    main: example.main,
    source: example.source,
    revision,
    files: main ? [main, ...remaining] : example.files,
    ...(example.libraries ? { libraries: example.libraries } : {}),
  };
}

function deduplicateExamples(examples: ExampleRecord[]): ExampleRecord[] {
  const ids = new Set<string>();
  return examples.filter((example) => {
    if (ids.has(example.id)) return false;
    ids.add(example.id);
    return true;
  });
}

/** The annotation of an Example with the program its reference answers were reviewed for (review N1). */
function annotatedExample(snapshot: RevisionCacheEntry, exampleId: string): Pick<ResolvedTutorCourseContent, "exampleTutorAnnotation" | "exampleProgram"> {
  const example = snapshot.examples.find((candidate) => candidate.id === exampleId);
  const main = example?.files.find((file) => file.name === example.main);
  return {
    exampleTutorAnnotation: snapshot.exampleTutorAnnotations?.get(exampleId),
    ...(example && main
      ? {
        exampleProgram: {
          code: main.content,
          headers: example.files.filter((file) => file !== main).map(({ name, content }) => ({ name, content })),
          ...(example.board ? { board: example.board } : {}),
        },
      }
      : {}),
  };
}
