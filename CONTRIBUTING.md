# Contributing to UnoSim

Thank you for helping. This page tells you how to set up, what a change must
pass and how to submit it. The binding rules for agents and maintainers are in
[ssot/ssot_agent_policy.md](ssot/ssot_agent_policy.md); the test conventions are
in [docs/TESTING_STANDARDS.md](docs/TESTING_STANDARDS.md).

## Setup

Follow "Development setup" in the [README](README.md): Node.js 24.20.0, the
Arduino CLI with the `arduino:avr` core, `npm ci`, then `npm run dev:full`.
Docker is not needed for development.

**Two TypeScript packages.** `npx tsc` is TypeScript 7 (`@typescript/native`, the native
compiler). The package named `typescript` is an alias for TypeScript 6
(`@typescript/typescript6`): TypeScript 7.0 has no programmatic API yet, and typescript-eslint,
dependency-cruiser and similar tools import `typescript`. Move `typescript` to 7 when
typescript-eslint supports it (planned for TypeScript 7.1). Until then `npm ls` ends with
`ELSPROBLEMS`: typescript-eslint names `@typescript/native` as an optional peer for its
experimental tsgo backend and asks for 7.1 or later. Nothing loads that backend unless it is
switched on, so lint is not affected.

## Branches and commits

- Branch from `main`, one topic per branch, named `<type>/<short-topic>`, for
  example `fix/serial-pacing` or `docs/privacy-notes`.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `build`, `ci`, `chore`).
  The header is at most 100 characters. `commitlint` checks it in the
  `commit-msg` hook.
- Add fixes as new commits. Do not amend or force-push a branch that is already
  pushed, and do not rebase it.
- Open a pull request against `main`. Only a maintainer merges it.

## Hooks and gates

The Git hooks run the quality gates: `pre-commit` runs `npm run check` and
`lint-staged`; `pre-push` runs the reachability gate, the unit tests and, when
`SONAR_TOKEN` is set, a SonarQube scan. **Do not bypass them** (`--no-verify` is
forbidden); fix what they report. Do not silence a gate with `@ts-ignore`,
`eslint-disable`, `NOSONAR` or a Knip baseline entry. CI runs the same gates
plus the clean-room, E2E, Docker and deployment jobs.

`npm run lint` rejects production functions with a cyclomatic complexity above
20 (`complexity` in `eslint.config.js`). It counts every branch, `&&`, `||`, `??`,
`?.` and default parameter. Split such a function into named steps, a table or
smaller components; there are no exceptions.

`npm run graphs` draws the dependency graphs into the ignored folder `graphs/`:
the modules that `client/src` reaches (cycles in red), and the architecture and
folder graphs of the four roots of the reachability gate. It needs Graphviz: `dot` in a usual system folder, or its path in `GRAPHVIZ_DOT`. For one module, `npx depcruise --focus <regex>`
is easier to read.

## Tests per kind of change

Run the profiles that match your change before you push:

| Change | Run |
|---|---|
| any code | `npm run check`, `npm run lint`, `npm run test:unit`, `npm run check:reachability`, `./run-tests.sh --knip-gate-only` |
| Markdown | `npm run check:docs`, `npm run test:docs` |
| client | `npm run build` (includes the bundle budget); for UI behaviour build the client and run the matching Playwright spec: `npm run build:client`, `npx playwright test <spec>` |
| server, compile, sandbox | `npm run build`, start the server once and call `/api/health`; with `arduino-cli`: `npm run test:integration` |
| Dockerfile, Compose, sandbox images, CI | `npm run build:sandbox && npm run test:docker`; `npm run test:deployment` for deployment changes |
| larger client changes | `npm run build && npm run test:e2e` (`./run-tests.sh` also runs the Firefox and WebKit smoke tests; `E2E_CROSS_BROWSER=0` leaves them out where a browser does not start; `E2E_SKIP_BUILD=1` reuses `dist/` without checking the sources) |

Add or change tests together with the code. Change an existing test only with a
reason you state in the pull request (the tested code is removed, the test pins
the defect you fix, it is a pure type correction, or it checks UI text you
translate).

## Language

The user interface is English. Only the Tutor is bilingual (German and English)
through its string tables. Code comments, commit messages and pull request texts
are English. Documentation is English as well, with one exception: the SSOTs
in `ssot/` are German. Historical material is exempt and keeps its language:
`docs/proposals/`, `evals/` and the German project report in `docs/`. A file
is written in one language only.

## Pull requests

Use the pull request template: a summary, the commands you ran with their
results, test changes with the reason, and a changelog proposal. Do not edit
`CHANGELOG.md` yourself; the maintainers add the entry from your proposal.
