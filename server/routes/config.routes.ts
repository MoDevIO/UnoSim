import { tutorUmlRenderer } from "../services/tutor/uml/service";
import { TUTOR_UML_PROFILE } from "@shared/tutor-uml-profile";
import type { Express } from "express";
import { getClientConfig } from "../config";
import { offeredTutorProviders, tutorProviderInfo } from "../services/tutor/provider-definitions";

export function registerConfigRoutes(app: Express): void {
  // Read once at the start, so a list without any offered provider stops it.
  const tutorProviders = offeredTutorProviders().map(tutorProviderInfo);
  app.get("/api/config", async (_req, res) => {
    const available = await tutorUmlRenderer.available().catch(() => false);
    res.json({ ...getClientConfig(), tutorProviders, tutorGraphics: { profiles: [TUTOR_UML_PROFILE], available } });
  });
}
