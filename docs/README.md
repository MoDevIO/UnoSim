# UnoSim Documentation

The documents linked here describe the supported current architecture. Other
files in this directory are marked as historical or non-normative (header
line); they document analyses, plans, and measurement runs, not a contract.

## Usage

- [USER_GUIDE.md](USER_GUIDE.md) – using UnoSim in the browser: sketches,
  simulation, examples, and the Tutor.
- [UnoSim-Examples](https://github.com/ttbombadil/UnoSim-Examples#course-content-and-tutor-authoring)
  – creating your own examples and Tutor content.

## Installation and operation

For a first classroom setup,
[INSTALL_UBUNTU_VBOX.md](INSTALL_UBUNTU_VBOX.md) is the shortest path; for your
own reverse proxy, see [INSTALL_SERVER.md](INSTALL_SERVER.md).


- [INSTALL_LOCAL.md](INSTALL_LOCAL.md) – local development with local
  compilation and simulation.
- [INSTALL_SERVER.md](INSTALL_SERVER.md) – Docker deployment with the required
  gateway, optional user login, and Docker sandboxes.
- [INSTALL_UBUNTU_VBOX.md](INSTALL_UBUNTU_VBOX.md) – Ubuntu desktop setup in VirtualBox
  with Docker, Nginx, TLS, and optional user login.
- [SECURITY.md](SECURITY.md) – security and isolation contract.
- [RELEASE_RUNBOOK.md](RELEASE_RUNBOOK.md) – release gates and operational controls.

## Architecture, APIs, and tests

- [ARCHITECTURE.md](ARCHITECTURE.md) – components, data flows, and the two
  runtime profiles.
- [EXTERNAL_API.md](EXTERNAL_API.md) – versioned iframe/postMessage contract.
- [TESTING_STANDARDS.md](TESTING_STANDARDS.md) – test classes and quality gates.

## Capacity

- [CAPACITY_MODEL.md](CAPACITY_MODEL.md) – authoritative
  capacity model (browser emulation and host mock), timeout limits,
  calibration, and measured reference results.
- [CAPACITY_VALIDATION_QUICKSTART.md](CAPACITY_VALIDATION_QUICKSTART.md) –
  validation procedure on the staging host.
- [CAPACITY_MIXED_LOAD_TESTING.md](CAPACITY_MIXED_LOAD_TESTING.md) – mixed
  measurement of REST compiles, simulation starts, and running simulations.
- [capacity-results/](capacity-results/README.md) – raw results of real
  measurements, for comparing runs.
- [Historical capacity measurement from phase 3.4](https://github.com/MoDevIO/UnoSim/blob/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/CAPACITY_HISTORICAL_PHASE_3_4.md)
  (Git history, non-normative).

## Decisions and domain contracts

- [adr/](adr/) – accepted architecture decisions, including
  [ADR 0009](adr/0009-browser-emulation-runtime.md) (browser emulation as the
  runtime) and [ADR 0010](adr/0010-compile-sandbox-and-flash-artifact.md)
  (compile sandbox and flash image).
- [../ssot/](../ssot/) – domain single sources of truth for UI and behavior,
  for browser emulation mainly
  [Boards](../ssot/ssot_function_definition_Boards.md) (catalog, pin mapping,
  release status) and
  [SimulationRuntime](../ssot/ssot_function_definition_SimulationRuntime.md)
  (runtime interface, worker protocol, time and memory model).
- [../packages/avr-emulator/README.md](../packages/avr-emulator/README.md) –
  API, boards, corrections to avr8js, and limits of the emulation core.
- [Library management](../ssot/ssot_function_definition_Libraries.md) –
  domain contract for the curated catalog, project-specific versions, AUnit, and
  four packages without additional hardware; first stage implemented.

When making changes, update the responsible normative source first.

## Open points and reports (non-normative)

- [OPEN_POINTS.md](OPEN_POINTS.md) – the one list for everything open:
  prioritized order, tasks for humans, decisions, ideas, and
  maintenance.
- [QUALITY_AUDIT.md](QUALITY_AUDIT.md) – quality audit according to ISO/IEC 25010
  with a documentation and repository review (as of `2026-12-10`) and a
  work plan that an agent session can work through on its own.
- [COMPLEXITY_PLAN.md](COMPLEXITY_PLAN.md) – targets, steps, and the remaining
  functions for reducing the cyclomatic complexity.
- [PROJEKTBERICHT.md](PROJEKTBERICHT.md) – compact report on development,
  effort, product features, and quality metrics.
- [PROJEKTBERICHT_GLIEDERUNG.md](PROJEKTBERICHT_GLIEDERUNG.md) – fillable
  outline for an overall report on UnoSim.

## Ongoing implementation (non-normative)

- [proposals/browser-emulation-plan.md](proposals/browser-emulation-plan.md) –
  implementation plan for browser emulation, with the
  [proposal](proposals/browser-emulation.md) and the
  [implementation status](proposals/browser-emulation-status.md); deleted once
  complete. What only a human can do is described, with instructions, in
  [proposals/human-tests.md](proposals/human-tests.md).

## Archive

- [Refactoring](https://github.com/MoDevIO/UnoSim/tree/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/refactoring) – architecture and
  health report (as of `54cc2950`) and the completed refactoring series
  derived from it.
- [Tutor quality](https://github.com/MoDevIO/UnoSim/tree/b10d509f562ab0f508aea6b3680a394b704b7a82/docs/archive/tutor-quality) – completed plans and
  measurement reports on Tutor quality. The normative source remains
  [../ssot/ssot_function_definition_TutorQualityEvaluation.md](../ssot/ssot_function_definition_TutorQualityEvaluation.md).

Completed implementation plans are deleted, not archived; they remain in the
Git history.

## Naming convention

Files in the root directory are named `<TOPIC>_<CONTENT>.md` in capital letters. The
prefix groups related documents (`INSTALL_`, `CAPACITY_`). ADRs live under
`adr/` as `NNNN-<title>.md`. Domain SSOTs under `../ssot/` are named
`ssot_function_definition_<Topic>.md` with `<Topic>` in PascalCase; only the
agent policy is named `ssot_agent_policy.md`.
