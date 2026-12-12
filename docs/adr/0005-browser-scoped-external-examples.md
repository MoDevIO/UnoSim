# ADR 0005: Browser-scoped External Examples with resolved Git refs

- Status: Accepted (implemented)
- Date: 2026-09-11
- Owners: UnoSim maintainers and platform operators

## Context

External Examples have so far been selected by server-side source and ref
values and loaded into a process-wide snapshot. The planned additional stable
channel via `channels/stable.json` would have introduced a second moving
indirection, a separate publication path, and additional manifest hash
management.

Instructors instead need a simple model: a public Git ref such as `main` may
publish new content without UnoSim being redeployed or restarted. At the same
time, the manifest and the files must not come from different states during one
request. Browsers should be able to override the repository and ref locally
without changing other users or the server default.

## Decision

The channel model is discarded entirely. There is no logical channel, no
`channels/stable.json`, and no separate publishing ref.

Server/deployment configuration provides the default repository and default
ref. The initial External Examples default is `ttbombadil/unosim-examples` plus
`main`. The browser may store the same two non-sensitive values locally and
transmit them request-scoped. Config and settings accept a slug or a normal
GitHub repository URL with an optional `.git`; internally and in the API, only
the canonical lowercase slug applies.

External Examples repositories are public for now. The feature does not address
any confidentiality or private-repository requirement and therefore has no
GitHub login, no credential/token management, no deploy keys, and no browser
secrets. Its security goal is integrity and controlled publication of publicly
readable content.

A ref may be moving. After the TTL expires, UnoSim resolves it server-side
through the controlled GitHub API to a full 40-character commit SHA. The
manifest and Example files are then loaded exclusively from
`raw.githubusercontent.com` at that commit. Only a completely loaded and
validated snapshot is activated atomically for the repository/ref selection.

The caches are separated by effective source:

- source state and LKG: `repository + ref`;
- validated immutable snapshot: `repository + revision`.

An unchanged SHA only extends the source check and reuses the same snapshot. A
new SHA is validated completely. On failure, only the LKG of the same
repository/ref selection stays active. Other sources are never a fallback.
Identical default and override selections may share the cache and singleflight;
the response field `selection` remains request-specific.

The catalog returns the selection kind, repository, ref, full revision, status,
and stale state. Detail requests are bound to exactly that snapshot with the
repository and catalog revision and do not silently switch to the newer ref
state that has appeared in the meantime.

The optional manifest fields `repository` and `ref` remain compatible legacy
metadata. They determine neither the source nor the revision and are not used
to build URLs. New manifests should specify the canonical repository slug and
may omit `ref`; existing manifests remain structurally valid.

For the default repository, `main` is the published state. Protection against
unintended changes lies, organizationally and technically, in the Examples
repository: `main` is protected, and changes are released through review and CI
checks. UnoSim complements this publication boundary by first resolving the ref
to a commit SHA, validating the full snapshot, only then activating it
atomically, and keeping the LKG on failures.

## Authorization and abuse boundary

The browser talks exclusively to UnoSim and cannot set any raw URL, hosts,
allowlists, or network boundaries. UnoSim constructs GitHub API and raw GitHub
targets server-side and keeps its HTTPS, allowlist, DNS/SSRF, redirect,
timeout, path, size, and schema checks.

The default catalog keeps its existing anonymous gateway contract. Validate and
browser overrides require an accepted `user` in gateway mode; local mode uses
the signed local session. Dedicated rate, concurrency, queue, source
cardinality, and cache limits protect the external work.

GitHub accesses are exclusively credential-free read accesses to public
repositories. Rate-limit or availability errors of the public GitHub endpoints
are handled through retry and the source-specific LKG, not by introducing a
secret token.

## Consequences

- Maintainers publish new content by advancing the selected ref, initially
  `main`; an additional channel workflow is no longer needed.
- A protected `main`, reviews, and CI in the Examples repository control
  publication; UnoSim does not have to manage any GitHub secrets.
- Every snapshot actually loaded stays reproducible through the resolved commit
  SHA and is internally immutable.
- Ref resolution additionally needs controlled access to `api.github.com`;
  content access stays limited to `raw.githubusercontent.com`.
- Apply stays transactional, and reset deletes only the browser preference.
- A server restart may lose the process-local LKG; persistent LKG storage stays
  outside this decision.

## Rejected alternatives

- **`channels/stable.json`:** rejected because a second moving indirection and a
  separate publication workflow are unnecessary for the goal.
- **Content via the unresolved ref `main`:** rejected because the manifest and
  files could come from different commits during an update. `main` as the
  published ref remains explicitly accepted.
- **Private repositories with GitHub credentials:** not part of the feature,
  because the goal is publicly readable Examples with integrity protection
  rather than confidentiality protection.
- **Browser loads GitHub directly:** rejected because this bypasses the
  server-side validation and network boundary.
- **Freely editable raw URL:** rejected because host and path control would be
  shifted to untrusted browser input.
- **Server-wide change through settings:** rejected because a local preference
  must not affect other browsers.
- **One global snapshot or a foreign LKG:** rejected because parallel sources
  would then not be isolated.

## Follow-up boundaries

Syntax, API, in-memory limits, cache keys, and concurrency are specified in
detail in the normative
[`External Examples contract`](../../ssot/ssot_function_definition_ExternalExamples.md).
The only separately open item is a possible restart-proof LKG store; it must not
change request isolation or commit binding.

## Addendum 2026-10-23: Independent built-in catalog

`GET /api/examples/builtin/catalog` offers only local examples without any
GitHub dependency. The menu loads this catalog in parallel with the existing
shared catalog and processes the groups separately. The shared catalog, its
controlled errors, as well as source/revision binding, LKG, and transactional
validate/apply keep their contract. An external outage does not activate any
other external snapshot.
