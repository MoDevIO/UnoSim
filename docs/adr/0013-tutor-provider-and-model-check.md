# ADR 0013: Learner-chosen Tutor provider and shared model check

- Status: Accepted
- Date: 2026-12-23
- Owners: UnoSim maintainers and platform operators
- Amends: ADR 0012, decision points 2, 3, 6 and 8, and E1
- Proposed amendment: ADR 0014 (curated model recommendations per provider)
- Related: [issue #243](https://github.com/MoDevIO/UnoSim/issues/243),
  `ssot/ssot_function_definition_LearningQuestions.md` (5, 6, 7, 10.9, 18),
  `ssot/ssot_function_definition_TutorQualityEvaluation.md`,
  ADR 0003 (single stateful node), ADR 0008 (optional gateway authentication)

## Context

The Tutor works only with KI:connect.nrw and a personal KI:connect key. This
limits it in practice to schools and universities in NRW.

The client in `kiconnect-provider.ts` already speaks the OpenAI chat API:
`GET /models` and a streamed `POST /chat/completions` with a bearer key. The
coupling lies elsewhere: the provider ID is a constant, the UI derives the
provider's name from it, and approved models and learned model facts are
identified by model ID only.

Opening the Tutor to other providers raises a second question: who says that a
model is good enough? ADR 0012 leaves this to people. The TUT-07 comparison
behind an approval takes effort, and nobody will run it for every model of every
provider. Operators should not have to do anything for learners to use another
provider.

## Decision

### Provider

1. **The learner chooses the provider.** The Tutor settings offer a list of
   providers, and the learner enters a personal key for the chosen one. The
   operator does not need to configure anything. KI:connect.nrw remains the
   default.

2. **The list ships with UnoSim.** Each entry has an ID, a display name and a
   base URL. A request names a provider ID, which the server checks against the
   list. Neither the browser nor the examples repository can supply a URL,
   because the list decides where keys and sketches are sent. An operator may
   restrict the list with `UNOSIM_TUTOR_PROVIDERS`; `UNOSIM_LLM_BASE_URL` stays
   an override for KI:connect only.

3. **The first list is KI:connect.nrw, OpenAI, Anthropic, Google Gemini,
   Mistral and OpenRouter.** All entries are prepared together. Learners see a
   provider only after it has been released: it offers bearer authentication,
   `GET /models` and `POST /chat/completions`, and `npm run tutor:probe` has
   passed against it with a real key. Whether a learner has access, and on what
   terms, is a matter between the learner and the provider. The UI links to the
   provider's terms and says that a chat subscription may not include API access.

   All providers share one client. An entry may state small differences as data.
   The known one is temperature: Anthropic documents that its current models
   reject values below 1, so the client omits the temperature there. The client
   also reads all pages of a model list.

   OpenRouter is a broker: one key reaches models of many vendors. Its model
   list is public, so a loaded list does not prove that the key is valid, and it
   is longer than the 256 models the API allows today. Requests can reach
   different hosts for the same model ID, so a shared check result says less
   there. The UI must say that OpenRouter passes the sketch on to a further host.

4. **A key goes only to the provider it was entered for.** Changing the provider
   clears the key. Provider URLs use HTTPS; plain HTTP is accepted for loopback
   addresses only. The server does not follow redirects from a provider. As
   before, keys stay in browser memory, are request-scoped on the server, and
   are never stored or logged.

5. **Learners see the actual provider.** The transparency note and the API
   responses name the provider of the request.

6. **Everything known about a model belongs to provider and model.** This covers
   model lists, health, cool-downs, learned temperatures and check results.
   Existing snapshot entries without a provider count as KI:connect.
   `tutor/models.yaml`, the built-in default and `UNOSIM_TUTOR_AUTO_MODELS` apply
   to KI:connect only.

### Model check

7. **A learner can have the server check a model.** The check starts only when
   the learner presses a button. The UI first says how many requests it sends
   with the learner's key. It has two parts:
   - *technical*: the model answers a Tutor question in time and in the required
     JSON format;
   - *subject*: a few fixed tasks with known answers. Correct answers must be
     rated 4 or 5, wrong answers 1 or 2. A few missed tasks are repeated,
     because good models vary too.

   The server runs the tasks and evaluates them, so a browser cannot report a
   result of its own. Learners' sketches are not used.

8. **The result is shared on the instance.** The server stores provider, model,
   check version, date and result in `storage/tutor/`. It stores no key, no hash
   of a key, no person and no model answers. Everyone on the instance sees the
   result. It expires after 30 days, or earlier when the check version changes.
   A newer complete check replaces an older one.

9. **Only complete checks count.** An invalid key, a rate limit, a provider
   outage or an abort leaves the stored result unchanged. One learner's key
   problem therefore cannot mark a model as failed for everyone.

10. **A passed check makes a model a substitute, never an approved model.**
    `Automatic` uses models in this order: `approved`, curated `fallback`, then
    models that passed the check. Models from the last two groups are marked as
    substitutes. The UI says "basic check passed", not that the model is good.
    A model curated as `excluded` stays excluded, and an operator pin still
    replaces the whole order for KI:connect.

    This changes ADR 0012, which allowed only people to add substitutes.
    `approved` remains a human decision backed by TUT-07.

## Responsibility

A learner who selects an unchecked model or another provider accepts that the
Tutor may rate answers wrongly, and is responsible for their own contract, costs
and data settings with that provider. The UI says so at the point of choice.

This does not settle data protection. The operator's server still receives the
sketch and the key and forwards both, so the operator's privacy assessment must
cover the providers on offer. An operator who does not want this can restrict
the list.

## Alternatives considered

- **One provider per deployment, chosen by the operator.** The first version of
  this ADR. It needs action from every operator and ties all learners on an
  instance to one provider.
- **A free URL field.** Lets any browser make the server send requests to any
  address, and a mistyped URL would disclose the key.
- **Provider list in the examples repository.** Faster to update, but write
  access there would then decide where keys are sent.
- **Check results as information only.** Safer, but `Automatic` would then never
  work for a provider without curated models.
- **Sharing results between instances.** Needs a central service, which ADR 0012
  rejected. Results can still inform a reviewed change to `tutor/models.yaml`.
- **Adapters for each provider, or a required gateway such as LiteLLM.** More to
  build or operate, with no current need.

## Not decided here

A server key managed by the institution. It would need its own ADR on access,
quotas and secret handling. Nothing is prepared for it in code.

## Consequences

- Existing deployments keep their behaviour, except that `Automatic` can use a
  checked model when no approved or curated fallback model is available.
- A passed check is weak evidence. A handful of tasks can miss poor questions or
  wrong ratings, and the provider can change a model behind the same ID. The
  marking and the expiry limit this risk but do not remove it.
- The thresholds and tasks need calibration against models whose TUT-07 result
  is known before the check is released.
- The check uses the learner's quota and needs its own rate limit.
- Adding a provider requires a UnoSim release.
- Anthropic and Google describe their OpenAI-compatible interfaces as not
  production-ready and beta respectively. They may change or break; if one does,
  a native adapter for that provider has to be reconsidered.
