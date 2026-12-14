# Release Runbook

Status: current  
Version: 1.1.0  
Date: 2026-10-24  
Basis: current repository gates, `TESTING_STANDARDS.md` and `INSTALL_SERVER.md`.

---

## Purpose

This runbook defines the binding release gate for UnoSim. It ensures that every release is delivered reproducibly, securely and with quality assurance.

---

## Scope

- **Mandatory gates:** Must pass successfully before every release.
- **Opt-in gates:** Heavy, load and scalability tests that are run on demand or before major releases.
- **Security audit:** A binding part of every release process.

---

## Prerequisites

### Environment Variables

| Variable | Purpose | Example |
| --- | --- | --- |
| `SONAR_TOKEN` | SonarQube analysis | `sqp_...` |
| `DOCKER_HOST` | Docker host (optional) | `unix:///Users/to/.docker/run/docker.sock` |
| `DOCKER_SANDBOX_IMAGE` | Sandbox image (host mock) | `unosim-sandbox:latest` |
| `COMPILE_SANDBOX_IMAGE` | Compile sandbox image | `unosim-compile-sandbox:latest` |
| `RUN_HEAVY_TESTS` | Enable heavy tests | `1` or `true` |
| `REQUIRE_RELEASE_GATE` | Enforce release gates including Docker/E2E/Sonar | `1` |

### System Requirements

- Node.js: `24.20.0` (or as specified in `.nvmrc`)
- Docker: required for a complete release gate run; both
  sandbox images from the release state (`npm run build:sandbox` builds them)
- SonarQube: local (`http://localhost:9000`) or remote

---

## Mandatory Gates (Before Every Release)

### 1. Typecheck

```bash
npm run check
```

**Expectation:** No TypeScript errors.  
**Abort on:** Typecheck errors.

---

### 2. Unit Tests

```bash
npm run test:unit
```

**Expectation:** All tests pass, no flakiness.  
**Abort on:** Failed tests or timeout overruns.

---

### 3. Integration Tests

```bash
npm run test:integration
```

**Expectation:** Toolchain integration works.  
**Abort on:** Failed integration tests.

---

### 4. Docker Tests

```bash
npm run test:docker
```

**Expectation:** Sandbox isolation, cleanup, security contract, contract of the
compile sandbox (`tests/integration/compile-sandbox-contract.test.ts`: no
network, no foreign files, explicit environment, time limit, REST compile of the
Docker profile with artifact). In a normal
developer run this gate can be skipped when Docker is missing; in the
release gate Docker is mandatory.
**Abort on:** Errors or cleanup problems in the executed gate.

---

### 4a. Deployment Tests

```bash
npm run test:deployment            # Production image behind Nginx, pilot configuration of the browser emulation
npm run test:deployment:installer  # Compose and .env of the Ubuntu/VBox installer (Linux)
```

**Expectation:** Both runs build the server, sandbox and compile sandbox images
from the release state (or use the CI images through
`DEPLOYMENT_PREBUILT_*_IMAGE`). The gateway run checks, among other things:
`/api/config` with `browser` as the default, a Nano compile with an artifact from
the compile sandbox, simulations in the host mock, and no leftover
sandbox or compile container.
**Abort on:** Errors; the installer run needs the host network of a
Linux Docker host (under Docker Desktop the Nginx in the host network does not
reach the port); it runs in CI.

---

### 5. E2E Tests

```bash
npm run test:e2e
```

**Expectation:** Smoke tests and relevant flows pass.  
**Abort on:** Critical E2E failures.

---

### 6. Production Build

```bash
npm run build
```

**Expectation:** Build succeeds, bundle budgets are met.  
**Abort on:** Build errors or budget overruns.

---

### 7. SonarQube Analysis

```bash
npm run sonar
```

**Expectation:** The quality gate for project `unosim` is green. With
`REQUIRE_RELEASE_GATE=1`, SonarQube including the quality gate query is
mandatory; without this variable, the local Sonar step depends on the
available Sonar environment and is not the complete release gate.
**Abort on:** A red quality gate or unaccepted critical issues
in the release gate.

---

### 8. Security Audit

```bash
npm audit --omit=dev
```

**Expectation:** No critical, unaccepted security findings.  
**Abort on:** Critical vulnerabilities without acceptance/workaround.

**Manual check:**

- Check dependencies for known vulnerabilities (`npm audit`)
- Check Dockerfile.sandbox for security best practices
- Check the gateway configuration for correct secrets
- Refresh the base images: every `FROM` in `Dockerfile`, `Dockerfile.sandbox`
  and `Dockerfile.compile-sandbox` names a tag and its digest, so a rebuild
  gets the same system. For each, read the current digest of the tag
  (`docker buildx imagetools inspect node:24.20.0-slim --format '{{json .Manifest}}'`,
  field `digest`), replace it, and run the Docker gates (4, 4a) with the
  rebuilt images. The two gateway test compose files in `tests/deployment/`
  pin `nginx:1.27-alpine` the same way; refresh that digest with the same
  command. Change a Debian codename (`trixie`, `bookworm`) only on
  purpose: the run sandbox and the compile sandbox build on different Debian
  releases.

---

### 9. Documentation Check (If Documentation Changed)

```bash
npm run check:docs
```

**Expectation:** All Markdown links, `npm run` scripts, files named in code spans
(path in backticks), heading anchors and line links (`#L12-L20`)
exist. Historical documents (archive, reports, plans) and names of generated
outputs are exempted, with a reason, in `scripts/docs-references.mjs`; a
new exception needs a line with a reason there. The rules themselves are checked
by `npm run test:docs`.  
**Abort on:** Documentation errors.

---

## Opt-In Gates (Heavy, Load and Scalability Tests)

### Load Tests (3.4)

```bash
npm run test:load:50
npm run test:load:100
npm run test:load:200
```

**Purpose:** Validate capacity statements.  
**Recommended:** Before major releases or on scaling changes.

---

### Heavy Tests

```bash
RUN_HEAVY_TESTS=1 ./run-tests.sh
```

**Purpose:** Production scenarios with real Docker load.  
**Recommended:** Before major releases or on sandbox changes.

---

### Scalability Tests

```bash
CLIENT_COUNT=40 npx playwright test --config=playwright.scalability.config.ts
```

**Purpose:** Simulate many concurrent clients.  
**Recommended:** On WebSocket/frontend changes.

---

## Complete Pipeline

### Standard Pipeline (Mandatory Gates)

```bash
REQUIRE_RELEASE_GATE=1 ./run-tests.sh
```

**Contains:**

1. Pre-flight checks (Node, Docker, cleanup)
2. Static analysis (`npm run check`)
3. Dead-code check (knip, non-blocking)
4. Unit tests (`npm run test:unit`)
5. Integration tests (`npm run test:integration`)
6. Docker tests (`npm run test:docker`)
7. E2E tests (`npm run test:e2e`)
8. Build (`npm run build`)
9. Bundle budget check
10. Security audit and SonarQube quality gate
11. Summary

---

### Complete Pipeline With Heavy Tests

```bash
RUN_HEAVY_TESTS=1 ./run-tests.sh
```

**Additionally contains:**

- Heavy tests (sandbox isolation, real Docker load)
- Extended cleanup check

---

## Abort Criteria

A release is **not** approved if:

1. **A mandatory gate fails:**
   - Typecheck red
   - Unit/integration/Docker/E2E tests fail
   - Build fails or exceeds budgets
   - SonarQube quality gate red
   - Security audit reports critical, unaccepted findings

2. **Reproducibility is not given:**
   - Gates are not reproducible locally or in CI
   - Required secrets are undocumented
   - Docker sandbox image is missing for Docker gates

3. **Security is compromised:**
   - Sandbox isolation cannot be demonstrated
   - Gateway configuration is insecure (missing secrets, public bindings)
   - Penetration test findings are not accepted

4. **Cleanup problems:**
   - Containers/processes remain after tests
   - Resource leaks in `./check-leaks.sh`

5. **Documentation is inconsistent:**
   - Changed documentation fails `npm run check:docs`
   - API documentation does not match the implementation

---

## Artifacts

The following artifacts must exist for every release:

| Artifact | Location | Purpose |
| --- | --- | --- |
| Test results | `test-results/` | Reproducibility |
| Coverage report | `coverage/` | Test coverage |
| SonarQube report | SonarQube project `unosim` | Quality gate |
| Build artifacts | `dist/` | Deliverable package |
| Images | `unosim-server`, `unosim-sandbox`, `unosim-compile-sandbox` from the same commit | Delivery in the Docker profile |
| Security audit | `npm audit` output | Security status |
| Release notes | `CHANGELOG.md` (if present) | Document changes |

---

## Responsibilities

| Role | Responsibility |
| --- | --- |
| **Release Manager** | Running the gates, collecting artifacts, approval decision |
| **DevOps** | Infrastructure (Docker, SonarQube, CI), pipeline maintenance |
| **Security** | Security audit, penetration tests, sandbox contract |
| **Development** | Fixing gate failures, test coverage |

---

## Release Approval

A release counts as approved only when:

1. All mandatory gates are green
2. All artifacts are present
3. The security audit is completed and accepted
4. Release notes are documented
5. The Release Manager has given explicit approval

**Approval command (example):**

```bash
# After a successful pipeline:
echo "Release vX.Y.Z approved on $(date)" >> RELEASE_LOG.md
git tag -a "vX.Y.Z" -m "Release vX.Y.Z"
git push origin vX.Y.Z
```

---

## Pre-Releases and v2.0.0 (Browser Emulation)

V2 was developed in the integration branch `feature/browser-emulation`, which has been merged into `main`
and deleted. Rollout and fallback are defined in this section and in
[Runtime Fallback in Operation](#runtime-fallback-in-operation).
Until completion, the following applies:

| Version | Branch | Prerequisite | Use |
| --- | --- | --- | --- |
| `v1.0.1` | tag | – | last V1 state, only for returning in an emergency |
| `v2.0.0-beta.N` | `main` | M1, compile sandbox (P2.4), deployment (P7.2), mandatory gates | All instances, browser emulation default (`UNOSIM_DEFAULT_RUNTIME=browser`), “Legacy” selectable |
| `v2.0.0-rc.N` | `main` | all acceptance criteria below, feature freeze for new features | final trial in class, bug fixes only |
| `v2.0.0` | tag on `main` | a release candidate without new findings over at least two weeks of classes | standard operation |

**Procedure for a pre-release** (Release Manager):

1. On `main`, via PR, set `package.json`/`package-lock.json`
   (`npm version <version> --no-git-tag-version`) and `CHANGELOG.md` to the
   version; the CHANGELOG states behavior changes explicitly.
2. Mandatory gates green on the merge commit (CI and `./run-tests.sh`).
3. Set an annotated tag on this commit and push it:
   `git tag -a v2.0.0-beta.3 -m "UnoSim v2.0.0-beta.3" && git push origin v2.0.0-beta.3`.
4. Build the images from the same commit (`unosim-server`, `unosim-sandbox`,
   `unosim-compile-sandbox`) and update all instances to them according to
   [INSTALL_SERVER.md](INSTALL_SERVER.md), with
   `UNOSIM_DEFAULT_RUNTIME=browser`.
5. Findings from classes as issues; fixes as PRs against `main`.

**Acceptance criteria for `v2.0.0`:**

- Corpus: all 51 examples with references of the class `hardware`, exceptions
  listed; probes of all released boards green.
- Browser operation: E2E green; all functions confirmed in the pilot; fallback to
  “Legacy” works.
- Compile sandbox: contract test (Docker gate) green, artifact only with sandbox,
  build identity tested.
- Performance: real-time factor on the reference devices (P0.3), compile latency and
  capacity on the reference host (P7.1) within bounds.
- Release gates: all mandatory gates and the opt-in gates before major releases.
- ADR 0009 and 0010 are accepted; the defaults of the Docker profile
  are set to `browser`.

There is no V1 maintenance: all instances run on V2.

---

## Emergency Plan

### On Gate Failure

1. **Analyze the error:** Check logs in `run-tests_output.log`
2. **Reproduce locally:** Recreate the error on a developer machine
3. **Fix:** Implement and test a fix
4. **Retest:** Repeat only the affected gates
5. **Document:** Record the incident in the release log

### Runtime Fallback in Operation

Without a new image, with a restart of the backend:

1. `UNOSIM_DEFAULT_RUNTIME=host-mock` in `.env`: new runs start in the
   host mock (“Legacy”), the emulation remains selectable.
2. `UNOSIM_RUNTIME_BACKENDS=host-mock` in `.env`: only host mock and Uno remain.
3. Complete return to the V1 image (v1.0.1): without changes to `.env` and
   `storage/` (see [INSTALL_SERVER.md, Update and Rollback](INSTALL_SERVER.md#update-and-rollback)).

Role and limits of the host mock: [ARCHITECTURE.md, Host mock as
fallback](ARCHITECTURE.md#host-mock-as-fallback).

The fallback needs no data migration: the server stores no sketches;
the only new things are the localStorage keys for board and runtime as well as new
variables and new cache keys. The V1 image therefore suffices without changes
to `.env` and `storage/`; the return was explicitly verified once.

#### Criteria for Removing the Host Mock

The host mock is removed only with its own ADR, and only after a
semester without fallback has passed and the corpus is stably green. The removal
covers: Arduino mock, SketchFileBuilder and prototype placement, runner pool,
ExecutionManager with phases, `Dockerfile.sandbox`, the simulation part of the
WebSocket, the timing and pause tests of the mock and the simulation part of the
capacity model.

### On Security Vulnerability

1. **Check severity:** `npm audit --audit-level=critical`
2. **Identify a workaround:** If a patch is not immediately available
3. **Decide on acceptance:** Risk versus operational necessity
4. **Plan the patch:** Fix in the next patch release
5. **Document:** Report the security incident

---

## History

| Version | Date | Changes |
| --- | --- | --- |
| 1.0.0 | 2026-09-06 | Initial normative runbook version; the current implementation state is described in the linked architecture, security and scaling documents. |
| 1.1.0 | 2026-10-24 | Pre-releases from the integration branch, acceptance criteria for v2.0.0, V1 maintenance via `release/v1.x` (browser emulation plan, P7.3). |
| 1.2.0 | 2026-12-05 | The integration branch has been merged into `main`; pre-releases and `v2.0.0` are tagged on `main`. |
| 1.3.0 | 2026-12-07 | All instances are updated to the V2 state; no parallel V1 instance and no V1 maintenance. |

---

## References

- `docs/TESTING_STANDARDS.md` – test standards
- `SECURITY.md` – security controls
- `INSTALL_SERVER.md` – server installation and administration
- `package.json` – scripts and gates
- `run-tests.sh` – complete pipeline
