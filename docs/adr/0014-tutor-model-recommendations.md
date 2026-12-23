# ADR 0014: Curated Tutor model recommendations per provider

- Status: Proposed
- Date: 2026-12-23
- Owners: UnoSim maintainers and platform operators
- Amends: ADR 0013, decision points 6 and 10; ADR 0012, decision point 2
- Related: [implementation plan](../TUTOR_MODEL_CHOICE_PLAN.md),
  [issue #243](https://github.com/MoDevIO/UnoSim/issues/243),
  `ssot/ssot_function_definition_LearningQuestions.md` (7.2, 7.3, 10.9),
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
   exact ID may carry a display name, one of the fixed hints `fast` or
   `thorough`, and one of the fixed cost levels `low`, `medium` or `high`. Hints
   and levels are codes, which the UI translates; the file supplies no other
   text for the UI. At most four models per provider are recommended.

4. **An approval holds for one provider.** `approved` needs a passed TUT-07
   comparison through that same provider. An approval at KI:connect says nothing
   about the same model at OpenRouter.

5. **The settings lead with the recommendation.** For a provider with a long
   list, learners first see `Automatic` and at most four models, each with its
   evidence: compared for the Tutor, substitute without comparison, or basic
   check passed. The curated recommendations come first; models that passed the
   check on this instance fill the remaining places.

6. **All models remain available.** The full list is collapsed, grouped by
   vendor and searchable. It says that the Tutor may rate answers wrongly with a
   model that has not been compared, and offers the model check of ADR 0013.

7. **Without a recommendation, the UI says so.** If `Automatic` has no model, the
   settings state this and open the full list. UnoSim does not guess from model
   names, popularity or price.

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
- **Live prices instead of cost levels.** Exact, but only some providers report
  them, and a price per million tokens means little to learners.
- **A separate file for recommendations.** Two files could contradict each other
  about the same model.

## Consequences

- Learners can enter a key and start without choosing a model, once a provider
  has at least one curated entry.
- Whoever merges into the examples repository now also influences what learners
  spend. Cost levels are maintained by hand and can become outdated.
- Each approval costs a TUT-07 run with a key of that provider. The comparison
  scripts must be able to address every provider.
- OpenRouter may serve one model ID from different hosts, so an approval is
  weaker evidence there than at a direct provider.
- A server from before this change rejects a version 2 file and keeps its last
  valid list. Servers therefore need the update before the examples repository
  changes to version 2.
