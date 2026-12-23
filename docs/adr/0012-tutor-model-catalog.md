# ADR 0012: Server-side Tutor model catalog

- Status: Accepted
- Date: 2026-12-21
- Owners: UnoSim maintainers and platform operators
- Amended by: ADR 0013 (learner-chosen provider and shared model check)
- Related: `ssot/ssot_function_definition_LearningQuestions.md` (7.3 model
  choice, TUT-07 live comparison), `ssot/ssot_function_definition_ExternalExamples.md`,
  `ssot/ssot_function_definition_CourseContent.md`, ADR 0003 (single stateful
  node), ADR 0005 (browser-scoped external examples), ADR 0006 (course content)

## Context

On 2026-12-20 KI:connect.nrw changed its model list behind a new gateway.
`openai-gpt5.5`, the only model approved for `Automatic`, disappeared. Every
`Automatic` request then failed with "no approved model", although usable models
were offered. Other failures showed up on the same day:

- The GPT-5.6 models refuse temperature 0.2 with HTTP 400 and accept only 1.
- Embedding models are listed next to the chat models and answer chat requests
  with HTTP 400.
- Four listed models did not send response headers within 90–120 s.

PRs #565–#568 fixed the immediate cases: a new default model, a non-chat filter,
a clear error for refused requests, and a temperature learned from the refusal
text. The cause remains. UnoSim depends on exact model IDs and model properties
that are fixed in code or in deployment variables, while the provider changes
them without notice. Fixing this needs a release or a change at every
deployment, and between the provider change and the fix learners get no Tutor.

UnoSim runs as one stateful node per deployment (ADR 0003). It already loads
curated content from the public examples repository and refreshes it every
5 minutes without a restart (ADR 0005, ADR 0006).

## Decision

1. **One catalog on the server.** All knowledge about Tutor models lives in
   one server-side catalog with three layers:
   - *curated base data*: which models are approved and with which known
     properties, decided by people;
   - *learned technical facts*: what this instance has observed;
   - *derived view*: the `Automatic` ranking and the status of each model, both
     computed from the two layers above.

   The server decides which model is used. Clients only show the derived view;
   they neither rank models nor keep their own model state.

2. **Curated base data comes from three sources, in this order of precedence:**
   1. `UNOSIM_TUTOR_AUTO_MODELS`, if set, replaces the approval list completely
      (operator pin, unchanged behaviour);
   2. otherwise `tutor/models.yaml` from the server's *configured default*
      examples source (`UNOSIM_EXAMPLES_SOURCE` / `UNOSIM_EXAMPLES_REF`),
      refreshed with the existing examples refresh;
   3. otherwise the built-in defaults in code.

   A browser override of the examples source (ADR 0005) never contributes model
   data. A repository that a browser selects cannot approve a model for anyone.

   `tutor/models.yaml` is referenced from `tutor/manifest.yaml` with a SHA-256
   digest, like topics and strategies. It is checked against a schema with size
   and entry limits. It holds, per model: the ID or a pattern (see E2), the
   approval tier (`approved`, `fallback`, `excluded`; see E1), an optional
   temperature, and the date and reference of the TUT-07 check that
   justifies the approval. If the file is missing or invalid, the last valid
   revision stays in use, and without one the built-in defaults apply. An
   invalid models file does not invalidate the rest of the Tutor content; it is
   logged and shown in the server diagnostics.

3. **Learned technical facts (per instance).** The catalog records for every
   model:
   - whether the provider currently lists it, and since when;
   - outcome counts of Tutor requests in a sliding 24-hour window: success,
     timeout, provider error (5xx), invalid response, refused request (400/422);
   - the latency of successful requests;
   - a temperature the provider named in a refusal (moved here from the D3 map
     in `model-profile.ts`).

   Not counted, because they say something about the key or the learner, not
   about the model: invalid or missing credentials (401/403), rate limits (429),
   budget limits, and requests the client aborted.

4. **Health and cool-down.** After two counted failures in a row a model enters
   a cool-down of 5 minutes, then 15, then 60 on repeated failure. When the
   cool-down ends, one live request may test the model (half-open); a success
   resets it to healthy. A model the provider no longer lists is `gone` until it
   is listed again.

5. **Protection against one bad key.** A cool-down applies at once to the
   identity that caused it, so that identity's next `Automatic` request moves
   on. It applies to all learners only when failures come from at least two
   distinct identities in the window. Identities are told apart by an in-memory,
   salted hash of the credential. The hash is never written to disk, logged or
   sent anywhere.

6. **Persistence.** The learned facts are written to
   `storage/tutor/model-catalog.json` (already a mounted volume) every
   5 minutes and on shutdown, by writing a temporary file and renaming it. The
   snapshot holds only model IDs, counts, timestamps, latencies, temperatures
   and cool-down end times. It holds no credentials or credential hashes, no
   prompts and no learner data. On start, entries older than the window are
   dropped, and a cool-down from the snapshot is kept only if it has not
   expired. Learned temperatures are kept for 30 days unless observed again. A
   missing or unreadable snapshot means an empty start, not an error.

7. **Failover only for `Automatic`.** When an `Automatic` request fails with a
   counted failure, the server tries the next candidate of the derived ranking.
   It switches at most twice per request and only while the request's time
   budget allows another attempt. It does not switch on credential, rate-limit
   or budget errors, or when the client aborted. The answer names the model that
   actually answered, and the diagnostics record each switch and its reason.

   A manually chosen model is never switched silently. Its error offers
   "Retry with Automatic" as the way out.

8. **Only technical facts are learned.** Whether a model asks good learning
   questions is never learned from traffic. Approval stays a human decision,
   backed by the TUT-07 live comparison and published through the curated base
   data. The catalog can demote a model (cool-down, `gone`). It can never promote
   a model to `approved`.

9. **No central service for now.** A shared service that collects experience
   from all deployments (option C) is not built. Curated base data in the
   examples repository is how experience reaches other deployments. Option C
   should be reconsidered only when several deployments need shared learned
   facts faster than a reviewed change to `tutor/models.yaml` can provide.

## Decisions on the approval rule

These two points change the approval rule in LearningQuestions 7.3. They were
decided on 2026-12-21:

- **E1 – Fallback when no approved model is available: curated fallback tier.**
  When no `approved` model is available, `Automatic` uses models of the curated
  `fallback` tier, in their curated order. The answer and the UI mark the model
  as a substitute. Models that are neither `approved` nor `fallback` are never
  chosen automatically. Rejected: keeping no fallback (no Tutor during a
  provider change), and using any listed healthy chat model (no human decision).
- **E2 – Patterns in the approval list: allowed in `tutor/models.yaml` only.**
  An entry may name a pattern such as `openai-gpt-5.6-*` (`*` matches any
  characters, nothing else is special). An exact ID wins over a pattern. A
  pattern never matches a non-chat model. `UNOSIM_TUTOR_AUTO_MODELS` keeps exact
  IDs.

## Consequences

- When the provider removes or breaks a model, `Automatic` moves on without a
  release, a deployment change or a restart, within the approved models and then
  the curated fallback models.
- Approving a new model becomes a reviewed change to `tutor/models.yaml` in the
  examples repository. It reaches every deployment that uses the default
  examples source and does not pin `UNOSIM_TUTOR_AUTO_MODELS`, within one
  refresh interval. **Write access to the examples repository therefore governs
  Tutor model approval for those deployments.** `docs/INSTALL_SERVER.md` must
  say so, and must explain the pin.
- LearningQuestions 7.3 must be rewritten for the precedence of point 2, the
  failover of point 7, the fallback tier (E1) and patterns (E2). The ExternalExamples and
  CourseContent SSOTs must describe `tutor/models.yaml`.
- The diagnostics vocabulary gains reasons for a model switch and a cool-down.
  The model list API gains a status for each model.
- Each deployment learns on its own. A new deployment starts with no learned
  facts and may spend a few failed requests per broken model before the
  cool-down applies; failover hides most of that from learners.
- The server needs write access to `storage/tutor/`. Deployments without it
  keep working, but they learn again from scratch after each restart.
