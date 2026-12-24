# ADR 0014: Curated Tutor model recommendations per provider

- Status: Accepted
- Date: 2026-12-23, points 5 to 8 amended 2026-12-24 (settings overview)
- Owners: UnoSim maintainers and platform operators
- Amends: ADR 0013, decision points 6 and 10; ADR 0012, decision point 2
- Related: [comparison results](../INSTALL_SERVER.md),
  [issue #243](https://github.com/MoDevIO/UnoSim/issues/243),
  `ssot/ssot_function_definition_LearningQuestions.md` (7.2, 7.3, 10.8, 10.9),
  `ssot/ssot_function_definition_CourseContent.md` (7.2)

## Context

Since ADR 0013 learners can use OpenRouter, which lists several hundred models.
The settings show them as one long list of technical IDs with a search field.
A search field helps only someone who already knows what to look for. Learners
cannot tell which model suits the Tutor, and the choice affects whether their
answers are rated correctly and what they pay.

`Automatic` was meant to spare learners this choice. For OpenRouter it does not:
`tutor/models.yaml` applies to KI:connect only, so `Automatic` has a model there
only after somebody on the same instance has run a model check.

## Decision

1. **`tutor/models.yaml` can name models for every provider.** Schema version 2
   groups the entries by provider ID. Version 1 stays valid and means
   KI:connect. Everything else about the file stays as it is: a reviewed change
   in the default examples source, the tiers `approved`, `fallback` and
   `excluded`, and the last valid revision when a new one is invalid.
   `UNOSIM_TUTOR_AUTO_MODELS` and the built-in default still apply to KI:connect
   only.

   The file names models, never addresses. Where keys and sketches go remains
   fixed in the UnoSim release (ADR 0013, point 2).

2. **`Automatic` uses these entries for the chosen provider**, in the order of
   ADR 0013, point 10: `approved`, `fallback`, then models that passed the check
   on this instance.

3. **A person can recommend a model.** An `approved` or `fallback` entry with an
   exact ID may carry a display name and one of the fixed hints `fast` or
   `thorough`. Hints are codes, which the UI translates; the file supplies no
   other text for the UI. At most four models per provider are recommended.

4. **An approval holds for one provider.** `approved` needs a passed TUT-07
   comparison through that same provider. An approval at KI:connect says nothing
   about the same model at OpenRouter.

5. **The settings show what applies; the choice opens on demand.** An overview
   names the current model with its evidence and estimated cost. **Change** opens
   the model view, which leads with the recommendation: for a provider with a long
   list, learners first see `Automatic` and at most four models, each with its
   evidence: compared for the Tutor, substitute without comparison, or basic
   check passed. The curated recommendations come first; models that passed the
   check on this instance fill the remaining places.

6. **All models remain available.** The full list is collapsed, searchable and
   grouped: first the free models, then the others by vendor. Its label
   gives the number of all and of free models. Once a learner selects a model that
   has not been compared, the view says once that the Tutor may rate answers
   wrongly with it, and offers the model check of ADR 0013.

7. **Without a recommendation, the UI says so.** If `Automatic` has no model, the
   model view opens right after the key is entered, with the full list open. If no model of the provider has been checked either, a
   notice above the list says so and that learners can pick a model themselves as
   an experiment. UnoSim does not guess from model names, popularity or price.

8. **The settings show an estimated cost** for every model whose price the
   provider's model list names in a known unit; today that is OpenRouter. The
   server computes US dollars for 100 typical Tutor requests (3,000 tokens in,
   1,000 out) from the list prices. The overview explains under
   **Privacy, costs and terms** that it is an estimate and that models that think
   for long can cost much more. Without a price it shows none.
   A cost never influences `Automatic` or the recommendations.

## Alternatives considered

- **Better search and filters only.** Still expects learners to know what makes
  a model suitable.
- **Ranking by price, context length or popularity from the provider's data.**
  Available without effort, but none of it shows that a model rates answers
  correctly.
- **Hiding all other models.** Simplest, but takes away the free choice of ADR
  0013 and blocks learners whenever the recommended models are unavailable.
- **Recommendations in the UnoSim release.** Needs a release for every change of
  the market, which ADR 0012 set out to avoid.
- **Cost levels maintained by hand** (`low`, `medium`, `high`). Work for every
  provider, but become outdated and cover only the recommended models. The
  provider's prices, converted to 100 requests, cover the whole list.
- **A separate file for recommendations.** Two files could contradict each other
  about the same model.

## Consequences

- Learners can enter a key and start without choosing a model, once a provider
  has at least one curated entry.
- Whoever merges into the examples repository now also influences what learners
  spend.
- The cost estimate can be off by several times, because the number of tokens
  depends on the model, the sketch and the length of the dialog. The basis was
  measured with the basic check at OpenRouter on 2026-12-23: 2,900 to 6,000
  tokens in and 660 to 1,700 out per request.
- Each approval costs a TUT-07 run with a key of that provider. The comparison
  scripts must be able to address every provider.
- OpenRouter may serve one model ID from different hosts, so an approval is
  weaker evidence there than at a direct provider.
- A server from before this change rejects a version 2 file and keeps its last
  valid list. Servers therefore need the update before the examples repository
  changes to version 2.
