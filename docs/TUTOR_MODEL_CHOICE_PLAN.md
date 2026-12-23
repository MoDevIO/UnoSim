# Plan: Tutor model choice with recommendations

Implementation plan for [ADR 0014](adr/0014-tutor-model-recommendations.md). Non-normative; delete it when
the work is done. As of 2026-12-23. Steps 1 to 5 are implemented; steps 6 and 7 are open.

## Goal

A learner enters a key and starts. Whoever wants to choose sees at most four models with a reason, not several
hundred IDs.

```text
Model
(•) Automatic (recommended)      uses the best compared model · about $0.08 per 100 requests
( ) Model A   compared for the Tutor · fast · about $0.08 per 100 requests
( ) Model B   compared for the Tutor · thorough · about $0.66 per 100 requests
( ) Model C   basic check passed

▸ All models (412) – for experienced users
```

## State before the work

| Part | Before | Consequence |
|---|---|---|
| `curated-models.ts` | Schema version 1, a flat list without provider | Cannot describe OpenRouter |
| `other-tutor-providers.ts` | Uses `NO_CURATED_MODELS` | `Automatic` has only models checked on the instance |
| `POST /api/tutor/models` | IDs, role, health, check result | No name, hint or cost for a recommendation |
| `tutor-settings-view.tsx` | One `<select>`, search from 50 models | The long list is the first thing learners see |
| `tutor-quality-real-provider-eval.ts` | Always KI:connect | No TUT-07 comparison for OpenRouter possible |

## File format, version 2

```yaml
schemaVersion: 2
providers:
  kiconnect:
    - model: openai-gpt-5.6-luna
      tier: approved
      temperature: 1
      check: { date: 2026-12-20, reference: TUT-07 live comparison }
  openrouter:
    - model: vendor/model-a          # placeholder until the comparison has run
      tier: approved
      check: { date: 2027-01-10, reference: TUT-07 live comparison }
      recommend: { name: Model A, hint: fast }
```

Rules on top of version 1:

- Only provider IDs known to UnoSim; at most 64 entries per provider; a model once per provider.
- `recommend` only with an exact ID and the tier `approved` or `fallback`, at most four per provider.
- `name` has 1 to 60 characters without control characters. `hint` is optional. The file names no costs;
  the server estimates them from the prices in the provider's model list.

## Steps

Each step is one commit or a few, with its tests. Steps 1 to 5 go to GitHub as one pull request.

| # | Step | Main files | Done when |
|---|---|---|---|
| 1 | SSOTs: LearningQuestions 7.2, 7.3 and 10.9, CourseContent 7.2 | `ssot/` | The rules of ADR 0014 are stated and `npm run check:docs` passes |
| 2 | Read version 2 and give every provider its own curated view; version 1 behaves as before | `curated-models.ts`, `curated-model-source.ts`, `other-tutor-providers.ts`, `routes.ts` | `Automatic` answers at OpenRouter with an entry of the file, and entries never cross providers |
| 3 | `POST /api/tutor/models` returns `recommended`: at most four listed models with evidence, name and hint; the model status carries the estimated cost | `shared/tutor.ts`, `tutor.routes.ts`, `kiconnect-provider.ts` | Models that the provider no longer lists, that are excluded or that failed the check are left out |
| 4 | Settings: radio group with `Automatic` and the recommendations; full list collapsed, grouped by vendor | `tutor-model-field.tsx`, `tutor-strings.ts` (German and English) | The states below work by keyboard and with a screen reader |
| 5 | `--provider` for the TUT-07 comparison; the probe reads version 2 | `scripts/tutor-quality-real-provider-eval.ts`, `tools/tutor-evaluation/`, `scripts/tutor-model-probe.ts` | A dry run and a run of one case reach the chosen provider |
| 6 | Compare the candidates at OpenRouter (see below) | – | A report per model with a clear pass or fail |
| 7 | Publish version 2 of `tutor/models.yaml` with the results | UnoSim-Examples | `npm run validate:tutor-course-content` passes and a running server shows the recommendations |

Operator documentation (`docs/INSTALL_SERVER.md`) and `CHANGELOG.md` change together with steps 2 to 4.

## States of the settings

| Situation | What learners see |
|---|---|
| No key yet | As today; no model choice before the list is loaded |
| Recommendations exist | `Automatic` selected, up to four models, full list closed |
| `Automatic` has only a substitute | As above, plus today's note about the substitute |
| No model for `Automatic` | "No recommendation for this provider yet", full list open, model check offered |
| Model chosen from the full list | Shown as an additional selected row, with check result and warning |
| Fewer than 50 models (KI:connect) | Today's select field, unchanged |

## Comparison of the candidates (step 6)

Candidates: `openai/gpt-6-luna`, `anthropic/claude-haiku-5.5`, `google/gemini-3.8-flash` and
`mistralai/mistral-large-4-0`. This is a selection to be tested, not a recommendation.

1. Model check for each candidate: at most 11 requests per model. Drop those that fail. **Done on 2026-12-23**, one
   run per model through OpenRouter, about $0.05 together:

   | Model | Result | Requests | Tokens in / out per request | Cost of the run |
   |---|---|---|---|---|
   | `openai/gpt-6-luna` | passed | 7 | 2,873 / 660 | $0.004 |
   | `google/gemini-3.8-flash` | passed | 7 | 2,995 / 707 | $0.034 |
   | `anthropic/claude-haiku-5.5` | failed (rates wrongly) | 8 | 6,005 / 1,701 | $0.012 |
   | `mistralai/mistral-large-4-0` | failed (no usable answer; cause not examined) | 1 | unknown | unknown |

2. TUT-07 comparison for the rest: about 133 calls per model (figure from the runs at KI:connect), including the
   judge. The judge must not come from the same vendor as the model it rates.
3. Before step 2 starts, estimate the cost from the token use of step 1 and OpenRouter's prices. **The owner of the
   key approves the amount; without approval the run does not start.**

A model that fails is not recommended. If none passes, OpenRouter keeps the state "no recommendation yet".

## Tests

- Unit, server: both file versions, every rule above, separation of providers, precedence of the operator pin,
  order and limit of `recommended`.
- Unit, client: every state in the table, change of provider, both languages.
- End-to-end: a mocked OpenRouter list with several hundred models; start without choosing a model; choose from the
  full list; keyboard use.
- Existing tests stay unchanged as far as can be seen now. If one has to change, the reason and the approval come first.

## Risks

| Risk | Measure |
|---|---|
| Old servers reject version 2 | Step 7 only after the server change is merged; nothing is deployed yet |
| A model disappears from the provider | Only listed models are recommended; `Automatic` moves on to the next one |
| The estimated cost is far off | The UI calls it an estimate and names the reason; the basis is in `model-price.ts` |
| Free variants (`:free`) look attractive | Not among the candidates; their limits and data terms differ and would need their own check |
| OpenRouter changes the host behind an ID | Stated in ADR 0014; repeat the comparison when ratings look wrong |

## Decisions needed

1. Acceptance of ADR 0014, before step 1. Accepted on 2026-12-23.
2. The budget for the comparison, before the TUT-07 runs in step 6.
