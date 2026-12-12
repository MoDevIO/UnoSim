# Tutor Review: Export Format and Review Checklist

The Tutor review is the local recording of a Tutor test run ([LearningQuestions §12.7](../ssot/ssot_function_definition_LearningQuestions.md)). While debug mode is active, the browser captures every Tutor request with the code actually sent and the response actually delivered. The server adds the model draft and decisions, provided its diagnostics are enabled. **Copy Tutor review** in the Debug tab (category *Tutor*) copies a recording completely, independent of the message filter and the debug buffer.

An [example export](examples/tutor-review-example.txt) comes from a controlled browser run with nine responses and one code change.

## Structure

The export is UTF-8 text in a fixed order. The log and legend are in German (the quoted section markers below are the literal export strings).

1. **Header** (`=== UnoSim Tutor-Review · Format unosim-tutor-review v1 ===`): recording ID, time span, capture state, completeness with reasons, scope, size in KiB, app revision, displayed rating average with count and reference window.
2. **Log** (`== Protokoll ==`): one section `[n]` per step in local order. It contains the context reference (`K1`, `K2` …), the question answered, the answer, classification, rating, feedback, follow-up question, graphic, model, prompt revision, and the server data (draft, decisions, sketch facts).
3. **Code contexts** (`== Codekontexte (so gesendet) ==`): every distinct code state sent, once, with board, entry file, and headers, untruncated.
4. **Legend** (`== Legende ==`): rating rubric and difficulty bands from the same texts the Tutor uses, plus the meaning of all codes.
5. **JSON** (`== JSON ==`): the same content in machine-readable form.
6. **End marker** `=== ENDE UnoSim Tutor-Review v1 · runId … ===`. If it is missing or the JSON cannot be read, the copy is truncated and incomplete.

Every content line in the log and in the code contexts begins with `| `, so that no content can imitate a section heading. Control characters appear as `⟦U+XXXX⟧`; in the JSON they stand unchanged, escaped according to JSON rules. An access key found in the text is replaced by `[REDACTED-CREDENTIAL]` before storage, regardless of its length and also in course identifiers; the count is in the header. A short test key can thereby also hide an identical word. Only free content is sanitized: questions, answers, feedback, explanations, code, file names and header contents, graphic texts, sample answers, rule texts, model and course identifiers, server error codes, and dynamic learning identifiers (`topicId`, `conceptId`, `questionId`, `indicatorId`, `strategyId`, `contentRevision`). Fixed public codes are first checked against their enumeration and then taken over unchanged; unknown values are dropped, as are counters outside their range (support counters, focus areas), because the recording captures the response before it is checked against the learning schema: `responseStyle`, `learnerInput`, `questionStatus`, `questionKind`, `strategySource`, `learningPhase`, support `outcome`, focus `state`, reference `status`/`reason`, `board`, server `kind`, `trigger`, `followUpSource`, `graphic`, `omitted`, and replay `reason`. If a key happens to match such a code, the code still stands there: it comes from the fixed enumeration, not from a content field, and reveals as little as the public marker. This does not permit storing access fields, headers, or raw responses. Sanitizing leaves existing markers untouched; a second pass (server, then browser) therefore changes nothing. If a key would be visible across the edge of a marker, the whole text becomes one marker. Sanitized texts are never truncated: every replaced spelling has at least one character and becomes a marker of 21 characters, so the same field limit of original limit times 21 applies in the server collector, transport, store, and export. Learning identifiers are free text in the export instead of slugs.

## JSON fields

| Field | Meaning |
| --- | --- |
| `format`, `formatVersion`, `runId` | `unosim-tutor-review`, version `1`, random recording ID. |
| `capture` | `status` (`recording`, `stopped`, `finished`), `complete`, `incompleteReasons`, `stoppedReason`, `sanitizedTexts`, `notCapturedActions`, `openSteps`, `requestAttempts`. |
| `legend` | Rule state of the client `guidanceRevision` with `ratingRubric` and `difficultyGuidance`; `confirmation` (`confirmed-by-server`: every server block named the same revision with the same texts; `differs-from-server`; `client-only`: no server block); `serverSets[]`: differing rule sets reported by the server with `guidanceRevision` and their (sanitized) texts, at most 16; `missingServerSets[]`: revisions whose texts were no longer captured at this boundary (at most as many as requests, so complete) (the recording is then incomplete with `capture-limit`, the step says "Regeltexte nicht erfasst"). A step names its rule set under `server.guidanceRevision`; without server data, its rules are unknown. |
| `contexts[]` | `contextId`, `board`, `entryFile`, `code`, `headers[]` with `name` and `content`: the state that requests actually sent. |
| `importedHistory[]` | Verbatim preserved dialog entries sent along, with `importId` and `reason`: `before-capture` (created before the recording began) or `ambiguous` (several captured steps contain exactly this turn, none stands for it unambiguously). |
| `steps[]` | Steps in order, see below. |

A step has `stepId`, `sequence`, `at` (browser time), `kind`, `status`, and optionally:

- `kind`: `question` (new question), `answer` (answer in the dialog), `support` (learning aid: `request.action` = `clarify`, `hint`, `reveal`, `skip`), `models` (model list), `held` (next question held back until "Weiter"), `displayed` (shown after "Weiter"), `reset` (new learning round or context change), `rating-summary` (displayed average).
- `status`: `open` (not yet answered), `completed`, `failed`, `aborted`, `recorded` (local step).
- `traceId`, `requestId`, `attempt`, `relatesTo`: A repetition of the same action has the same `traceId`, `attempt` > 1, and `relatesTo` pointing to the first attempt. Local steps point to their request with `relatesTo`.
- `contextId`: the code context that was sent.
- `request`: `endpoint`, `action`, `askedQuestion` (the question answered), `answer`, `difficulty`, `requestedModel`, `graphicsProfile` (optionally `uml1-classic-v1`), `courseContent` (identifiers only), `continuesCourseSession`, `history[]`. A history entry points with `{ stepId }` to the single completed answer step with the same question, answer, feedback, and rating, in history order; otherwise with `{ importId }` to its verbatim entry.
- `response`: what was delivered, that is `question` (for `answer`, the follow-up question), `feedback`, `answerRating`, `responseStyle`, `learnerInput`, `questionStatus`, `topic`, `difficulty`, `mermaid`, `diagram` (profile, kind, contribution, normalized proposal as `proposalJson`, renderer revision), `graphicStatus` (`provided`/`unavailable`/`not-useful`), `model`, `explanation`, `reference` (only a shown sample answer), `next` (after a skip, the next question with `question`, `feedback`, `topic`, `difficulty`, `mermaid`, `graphicStatus`, `learning`, `focusProgress`), `completed`, `learning` (topic, question, and strategy identifiers, course revision), `support` (counters without handles), `focusProgress`.
- `server`: `status` (`received`, `unavailable`, `invalid`, `disabled`), `promptRevision` (`id`, `templateDigest`), `guidanceRevision`, `dropped` (entries discarded by the server at its boundary), `entries[]`. A block over 128 KiB, with a wrong schema or a foreign trace/request ID counts as `invalid`:
  - `draft`: normalized model draft per attempt (question, feedback, rating, response style, topic, difficulty, Mermaid). Overlong or wrongly typed graphic fields are missing; the technical events then name the reason.
  - `decision`: `trigger` with `before` and `after`, set at the actual decision point.
  - `outcome`: result source (`provider`, `planner`, `application-fallback`), `retained`, `withoutProvider`, final question, graphic `kept`, `discarded`, or `none`.
  - `classification`: the server's classification of the input.
  - `facts`: the deterministic sketch facts of the prompt as JSON text.
  - `replay`: a repeated stored result without a new model call.
- `failure`: `httpStatus`, fixed `code`.
- `events[]`: the technical diagnostic events of this request (model, duration, graphic stations up to `renderer: rendered`).

## Completeness and limits

A recording is complete for its captured time span or names fixed reasons: `capture-started-late`, `capture-disabled`, `capture-limit` (also for lost technical events, rule sets no longer captured, and files sent beyond the request limits whose context is not recorded), `server-review-unavailable`, `review-invalid`, `server-review-truncated` (server discarded entries or omitted sketch facts), `request-aborted`. The limits are at most 3 recordings, 8 MiB of export per recording and 24 MiB in total, 100 requests and 16 context states per recording, and 2 MiB per context. The capture computes every content with an upper bound of its rendered size (markers, line prefixes, and JSON escapes included) and ends visibly at a limit; actions not captured afterwards are counted. An export over 8 MiB is never output, not even truncated; the copy action then reports an error. Not captured are access keys, headers, handles, idempotency keys, sample solutions not shown, complete prompts, raw provider responses, and SVG.

Breaking format changes increase `formatVersion`. Compatible additions add optional fields.

## Review checklist

- **Question reference:** Can every question be evidenced from the code context of that time (`K…`) and is it unambiguous? Does it name the variable or place meant?
- **Rating:** Does `n/5` match the rubric and the *answered* question, not the follow-up question?
- **Follow-up questions:** Was a clarifying question or an objection classified and rated as `answer`, although `clarification` or `help` would be correct?
- **Repetition:** Does the same question come again after a good rating? Which `decision` is recorded for it?
- **Factual statements:** Do feedback and questions match the code, for example claimed `Serial` outputs?
- **Context change:** Do steps after a code change refer to the new context?
- **Graphics:** Does a delivered graphic match the question? Why was a draft discarded (`decision`, `outcome: discarded`)? Would a graphic have helped with a flow or state question?
- **Completeness:** Which gaps does the header name, and do they affect the place under review?

## Classic UML profile

The negotiated profile `uml1-classic-v1` records the checked proposal together
with code references as JSON text, as well as the kind, concrete contribution,
and the renderer revision. This also applies to the next question after a skip.
Server entries `kind: uml` name the status, final question,
prompt revision, renderer revision, and fixed rejection reason. An accepted
profile confirms the technical contract and known evidence rules; it does not
confirm general factual quality.

SVG, blob URLs, and private artifact/support references are never recorded.
Free UML texts go through the same idempotent credential sanitizing as all
other content. The proposal limit is 16 KiB before sanitizing; the permitted
field length afterwards follows unchanged from the factor 21. The existing
128 KiB server block and 8 MiB export limits are not raised. Blocks that are
too large or lost entries mark the recording incomplete.
