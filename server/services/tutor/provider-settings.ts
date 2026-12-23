import { TUTOR_PROVIDER_IDS, type TutorProviderId } from "@shared/tutor-providers";

/** Reads the operator's settings about Tutor providers; `server/config.ts` uses it, so it must not import that file. */

/** `UNOSIM_TUTOR_PROVIDERS`: comma-separated provider IDs; unset or empty limits nothing, an unknown ID stops the start. */
export function parseTutorProviders(value: string | undefined): readonly TutorProviderId[] | undefined {
  const names = (value ?? "").split(",").map((name) => name.trim()).filter((name) => name.length > 0);
  if (names.length === 0) return undefined;
  return names.map((name) => {
    const id = TUTOR_PROVIDER_IDS.find((known) => known === name);
    if (!id) throw new Error(`Invalid UNOSIM_TUTOR_PROVIDERS: ${JSON.stringify(name)} is none of ${TUTOR_PROVIDER_IDS.join(", ")}`);
    return id;
  });
}

const LOOPBACK_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/;

/** `UNOSIM_LLM_BASE_URL`: learners' keys are sent there, so it must be HTTPS; only a loopback address may use HTTP. */
export function parseTutorBaseUrl(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const safe = url?.protocol === "https:" || (url?.protocol === "http:" && LOOPBACK_HOST.test(url.hostname));
  if (!safe) throw new Error("Invalid UNOSIM_LLM_BASE_URL: expected an https URL (http only for a loopback address)");
  return value;
}
