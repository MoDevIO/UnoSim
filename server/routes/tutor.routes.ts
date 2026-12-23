import {
  enterTutorUmlArtifacts,
  serializeTutorDiagram,
  tutorUmlSupportLifecycle,
} from "../services/tutor/uml/service";
import type { RequestIdentity } from "../security/access-control";
import { tutorDiagnosticMiddleware } from "./tutor-diagnostics";
import { withTutorLanguage } from "../services/tutor/tutor-language";
import { isTutorLanguage } from "@shared/tutor-language";
import type { Express } from "express";
import {
  tutorDialogRequestSchema,
  tutorModelsRequestSchema,
  tutorQuestionRequestSchema,
  tutorStartAspectsRequestSchema,
} from "@shared/tutor-requests";
import { DEFAULT_TUTOR_PROVIDER } from "@shared/tutor-providers";
import { Logger } from "@shared/logger";
import { getTutorAspectsRateLimiter, getTutorModelCheckRateLimiter, getTutorRateLimiter } from "../services/rate-limiter";
import { KiconnectProvider } from "../services/tutor/kiconnect-provider";
import type { ModelCatalog } from "../services/tutor/model-catalog";
import { ModelCheckStore } from "../services/tutor/model-check-store";
import { OtherTutorProviders } from "../services/tutor/other-tutor-providers";
import { offeredTutorProviders } from "../services/tutor/provider-definitions";
import { CuratedModelSource } from "../services/tutor/curated-model-source";
import { withCheckedModels } from "../services/tutor/curated-models";
import { TutorProviderError } from "../services/tutor/llm-provider";
import type { TutorService } from "../services/tutor/tutor-service";
import { createTutorService } from "../services/tutor/tutor-service-factory";
import {
  TutorCourseContentSessionStore,
  type TutorCourseContentResolver,
} from "../services/course-content/course-content-session";
import { TutorSupportStore } from "../services/tutor/learning-support-store";
import {
  bindRequestAbortSignal,
  commitTutorSession,
  answeringModel,
  enforceTutorRateLimit,
  mapProviderError,
  planningContent,
  requireOfferedProvider,
  requireRequestCredential,
  resolveTutorContent, rememberAspectFocus,
  responseError,
  tutorSource,
  type ChooseTutorProvider,
} from "./tutor-route-helpers";
import {
  handleSupportedDialog,
  openSupportSession,
  registerTutorSupportRoute,
} from "./tutor-support.routes";
import { registerTutorModelCheckRoute } from "./tutor-model-check.routes";

type TutorRouteDeps = {
  readonly service?: TutorService;
  readonly logger?: Pick<Logger, "warn" | "error">;
  readonly rateLimiter?: {
    checkLimit: (
      identity: string,
    ) => { allowed: true } | { allowed: false; retryAfter: number };
  };
  /** The allowance of the start screen's aspect lookup; it asks no provider. */
  readonly aspectsRateLimiter?: NonNullable<TutorRouteDeps["rateLimiter"]>;
  /** The allowance of the model check, which sends many provider requests. */
  readonly modelCheckRateLimiter?: NonNullable<TutorRouteDeps["rateLimiter"]>;
  readonly disableRateLimit?: boolean;
  readonly courseContent?: TutorCourseContentResolver;
  readonly sessionStore?: TutorCourseContentSessionStore;
  readonly supportStore?: TutorSupportStore;
  /** The shared, persisted model catalog (ADR 0012); without it the provider learns on its own. */
  readonly modelCatalog?: ModelCatalog;
  readonly curatedModels?: CuratedModelSource;
  /** The offered providers besides KI:connect (ADR 0013). */
  readonly otherProviders?: OtherTutorProviders;
  /** The shared results of model checks (ADR 0013); without it they live in memory. */
  readonly modelChecks?: ModelCheckStore;
};

type GraphicsRequest = Parameters<typeof tutorSource>[0] & {
  graphicsProfile?: NonNullable<
    Parameters<TutorService["generateQuestion"]>[7]
  >;
};
function questionOptions(
  data: GraphicsRequest,
): [
  source?: Parameters<TutorService["generateQuestion"]>[6],
  graphicsProfile?: GraphicsRequest["graphicsProfile"],
] {
  const source = tutorSource(data);
  return data.graphicsProfile === undefined
    ? source
    : [source[0], data.graphicsProfile];
}
function dialogOptions(
  data: GraphicsRequest,
): [
  source?: Parameters<TutorService["generateDialogResponse"]>[9],
  support?: undefined,
  graphicsProfile?: GraphicsRequest["graphicsProfile"],
] {
  const source = tutorSource(data);
  return data.graphicsProfile === undefined
    ? source
    : [source[0], undefined, data.graphicsProfile];
}

export function registerTutorRoutes(
  app: Express,
  deps: TutorRouteDeps = {},
): void {
  const logger = deps.logger ?? new Logger("TutorRoutes");
  const modelChecks = deps.modelChecks ?? new ModelCheckStore();
  const kiconnectModels = withCheckedModels(
    deps.curatedModels ?? new CuratedModelSource(),
    (model) => modelChecks.hasPassed(DEFAULT_TUTOR_PROVIDER, model),
  );
  const service = deps.service ?? createTutorService(new KiconnectProvider(deps.modelCatalog, kiconnectModels, logger));
  const otherProviders = deps.otherProviders ?? new OtherTutorProviders(offeredTutorProviders(), modelChecks);
  const offersDefault = offeredTutorProviders().some(({ id }) => id === DEFAULT_TUTOR_PROVIDER);
  /** The service of the provider a request names; undefined when this server does not offer it. */
  const chooseProvider: ChooseTutorProvider = (id = DEFAULT_TUTOR_PROVIDER) => {
    const chosen = id === DEFAULT_TUTOR_PROVIDER && offersDefault ? service : otherProviders.serviceFor(id);
    return chosen && { provider: id, service: chosen };
  };
  const rateLimiter =
    deps.rateLimiter ??
    (deps.disableRateLimit ? undefined : getTutorRateLimiter());
  const aspectsRateLimiter =
    deps.aspectsRateLimiter ??
    (deps.disableRateLimit ? undefined : getTutorAspectsRateLimiter());
  const sessionStore =
    deps.sessionStore ?? new TutorCourseContentSessionStore();
  const supportStore =
    deps.supportStore ??
    new TutorSupportStore(undefined, undefined, tutorUmlSupportLifecycle);
  const supportContext = {
    sessionStore,
    supportStore,
    courseContent: deps.courseContent,
    logger,
  };

  app.use("/api/tutor", (req, res, next) => {
    const owner = (res.locals.unosimIdentity as RequestIdentity | undefined)
      ?.subject;
    const json = res.json.bind(res);
    res.json = (body: unknown) => json(serializeTutorDiagram(body, owner));
    const release = enterTutorUmlArtifacts(
      owner,
      typeof req.body?.supportSession === "string"
        ? req.body.supportSession
        : undefined,
      next,
    );
    res.once("finish", release);
    res.once("close", release);
  });
  app.use("/api/tutor", tutorDiagnosticMiddleware);
  // The learner's Tutor language for everything this request generates or words itself; German when not sent.
  app.use("/api/tutor", (req, _res, next) => {
    const language: unknown = req.body?.language;
    withTutorLanguage(isTutorLanguage(language) ? language : undefined, next);
  });

  app.post("/api/tutor/question", async (req, res) => {
    const signal = bindRequestAbortSignal(req, res);
    if (!enforceTutorRateLimit(res, { ...deps, rateLimiter })) return;

    const parsed = tutorQuestionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      responseError(
        res,
        400,
        "INVALID_REQUEST",
        "Sketch, Zugang und Modellangaben sind ungültig.",
      );
      return;
    }
    if (!requireRequestCredential(req, res, parsed.data.credential)) return;
    const chosen = requireOfferedProvider(res, chooseProvider, parsed.data.provider);
    if (!chosen) return;

    try {
      const content = await resolveTutorContent(
        req,
        res,
        parsed.data.courseContent,
        parsed.data.courseContentSession,
        deps.courseContent,
        sessionStore,
        signal,
      );
      rememberAspectFocus(content, parsed.data.aspectFocus);
      if (signal.aborted) return;
      if (res.headersSent) return;
      const options = questionOptions(parsed.data);
      const generated = await chosen.service.generateQuestion(
        parsed.data.code,
        parsed.data.credential,
        parsed.data.model,
        parsed.data.difficulty,
        planningContent(content, parsed.data.aspectPlanning),
        signal,
        ...options,
      );
      if (signal.aborted) return;
      const session = commitTutorSession(content, sessionStore);
      const support = parsed.data.learningSupport
        ? openSupportSession(
            res,
            supportStore,
            generated.result.question,
            parsed.data,
            content?.content,
            session,
            {
              graphic: generated.result,
              diagramArtifact: generated._diagramArtifact,
            },
          )
        : undefined;
      res.json({
        ...generated.result,
        ...(generated._diagramArtifact
          ? { _diagramArtifact: generated._diagramArtifact }
          : {}),
        provider: chosen.provider,
        ...answeringModel(generated),
        ...(session ? { courseContentSession: session } : {}),
        ...(support ? { support } : {}),
      });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof TutorProviderError) {
        mapProviderError(res, error);
        return;
      }
      logger.error("Tutor request failed without exposing provider details");
      responseError(
        res,
        500,
        "PROVIDER_UNAVAILABLE",
        "Die Tutor-Anfrage ist fehlgeschlagen.",
      );
    }
  });

  // The aspects a new learning round can start with: no provider, no credential, no session (a new round
  // starts a fresh one), so the learner can choose before the first question.
  app.post("/api/tutor/aspects", async (req, res) => {
    const signal = bindRequestAbortSignal(req, res);
    if (!enforceTutorRateLimit(res, { ...deps, rateLimiter: aspectsRateLimiter }))
      return;

    const parsed = tutorStartAspectsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      responseError(res, 400, "INVALID_REQUEST", "Der Sketch ist ungültig.");
      return;
    }

    try {
      const content = await resolveTutorContent(
        req,
        res,
        parsed.data.courseContent,
        undefined,
        deps.courseContent,
        sessionStore,
        signal,
      );
      if (signal.aborted || res.headersSent) return;
      const [source] = tutorSource(parsed.data);
      const aspects = await service.startAspects({
        code: parsed.data.code,
        source,
        courseContent: planningContent(content, parsed.data.aspectPlanning),
        graphicsProfile: parsed.data.graphicsProfile,
      });
      if (signal.aborted) return;
      res.json(aspects);
    } catch {
      if (signal.aborted) return;
      logger.error("Tutor aspect lookup failed");
      responseError(
        res,
        500,
        "PROVIDER_UNAVAILABLE",
        "Die Aspekte des Sketches konnten nicht ermittelt werden.",
      );
    }
  });

  app.post("/api/tutor/models", async (req, res) => {
    const signal = bindRequestAbortSignal(req, res);
    if (!enforceTutorRateLimit(res, { ...deps, rateLimiter })) return;

    const parsed = tutorModelsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      responseError(
        res,
        400,
        "INVALID_REQUEST",
        "Der Tutor-Zugang ist ungültig.",
      );
      return;
    }
    if (!requireRequestCredential(req, res, parsed.data.credential)) return;
    const chosen = requireOfferedProvider(res, chooseProvider, parsed.data.provider);
    if (!chosen) return;

    try {
      const models = await chosen.service.getAvailableModels(
        parsed.data.credential,
        signal,
      );
      // Without a model catalog the provider has no status, and the response carries the list alone.
      const status = await chosen.service.getModelStatus(parsed.data.credential, signal);
      if (signal.aborted) return;
      res.json({
        models,
        ...(status ? { modelStatus: modelChecks.withResults(chosen.provider, status.models), automatic: status.automatic } : {}),
      });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof TutorProviderError) {
        mapProviderError(res, error);
        return;
      }
      logger.error(
        "Tutor model discovery failed without exposing provider details",
      );
      responseError(
        res,
        500,
        "PROVIDER_UNAVAILABLE",
        "Die Tutor-Modelle konnten nicht geladen werden.",
      );
    }
  });

  app.post("/api/tutor/dialog", async (req, res) => {
    const signal = bindRequestAbortSignal(req, res);
    if (!enforceTutorRateLimit(res, { ...deps, rateLimiter })) return;

    const parsed = tutorDialogRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      responseError(
        res,
        400,
        "INVALID_REQUEST",
        "Dialogverlauf, Antwort, Sketch oder Modellangaben sind ungültig.",
      );
      return;
    }
    if (!requireRequestCredential(req, res, parsed.data.credential)) return;
    const chosen = requireOfferedProvider(res, chooseProvider, parsed.data.provider);
    if (!chosen) return;
    if (parsed.data.supportSession !== undefined) {
      await handleSupportedDialog(
        req,
        res,
        { ...parsed.data, supportSession: parsed.data.supportSession },
        signal,
        { ...supportContext, ...chosen },
      );
      return;
    }

    try {
      const content = await resolveTutorContent(
        req,
        res,
        parsed.data.courseContent,
        parsed.data.courseContentSession,
        deps.courseContent,
        sessionStore,
        signal,
      );
      rememberAspectFocus(content, parsed.data.aspectFocus);
      if (signal.aborted) return;
      if (res.headersSent) return;
      const options = dialogOptions(parsed.data);
      const generated = await chosen.service.generateDialogResponse(
        parsed.data.code,
        parsed.data.history,
        parsed.data.question,
        parsed.data.answer,
        parsed.data.credential,
        parsed.data.model,
        parsed.data.difficulty,
        planningContent(content, parsed.data.aspectPlanning),
        signal,
        ...options,
      );
      if (signal.aborted) return;
      // A provider-free fallback verified no credential: it may use an existing session but not create one.
      const session = generated.withoutProvider
        ? content?.session
        : commitTutorSession(content, sessionStore);
      res.json({
        ...generated.result,
        ...(generated._diagramArtifact
          ? { _diagramArtifact: generated._diagramArtifact }
          : {}),
        provider: chosen.provider,
        ...answeringModel(generated),
        ...(session ? { courseContentSession: session } : {}),
      });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof TutorProviderError) {
        mapProviderError(res, error);
        return;
      }
      logger.error(
        "Tutor dialog request failed without exposing provider details",
      );
      responseError(
        res,
        500,
        "PROVIDER_UNAVAILABLE",
        "Die Tutor-Anfrage ist fehlgeschlagen.",
      );
    }
  });

  registerTutorModelCheckRoute(app, {
    chooseProvider,
    store: modelChecks,
    logger,
    rateLimiter: deps.modelCheckRateLimiter ?? (deps.disableRateLimit ? undefined : getTutorModelCheckRateLimiter()),
    disableRateLimit: deps.disableRateLimit,
  });
  registerTutorSupportRoute(app, {
    ...supportContext,
    chooseProvider,
    rateLimiter,
    disableRateLimit: deps.disableRateLimit,
  });
}
