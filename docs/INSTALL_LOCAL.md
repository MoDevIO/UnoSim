# Local Installation and Development

Local development is one of two supported runtime profiles. The server, the
Arduino compilation and the simulation all run on the same development machine.
This profile is intended for a single trusted user and listens only on
`127.0.0.1` by default.

## Prerequisites

- Linux or macOS
- Node.js as specified in `.nvmrc`
- `npm`
- Arduino CLI with the `arduino:avr` core and ATTinyCore (for the ATtiny85)

Docker is not required for local development.

## Installation

```bash
git clone https://github.com/MoDevIO/UnoSim.git
cd UnoSim
npm ci
sh scripts/install-arduino-avr-core.sh
sh scripts/install-attinycore.sh
npm run provision:libraries
```

Both scripts install and verify the pinned versions (`scripts/arduino-avr-core-version`,
`scripts/attinycore-version`); they leave a matching installation unchanged.
ATTinyCore does not come through the Board Manager. It is installed as a release
archive with a verified SHA-256 into the sketchbook
(`<directories.user>/hardware/ATTinyCore/avr`, see
`arduino-cli config get directories.user`) and uses the avr-gcc from
`arduino:avr`. A `platform.local.txt` disables the core's post-build hooks
(disassembler list, copy into the sketch folder); the HEX output does not change
as a result. To remove it, delete that folder.

`npm run provision:libraries` provides the project libraries of the catalog
`shared/library-catalog.json` (currently AUnit 1.7.1, ArduinoJson 6.21.6,
CircularBuffer 1.4.0, elapsedMillis 1.0.6 and Time 1.6.1): it downloads the
archive, checks size and SHA-256, and unpacks it into `storage/libraries`
(different location: `UNOSIM_LIBRARIES_DIR`). Compiling never downloads
anything. A compile sees only these packages and the libraries of the cores, not
any library from your own sketchbook
(`ssot/ssot_function_definition_Libraries.md`, §10). Without this step the
Libraries dialog shows the packages as unavailable.

The repository is an npm workspace: `npm ci` in the root directory also
installs the packages under `packages/` (currently the emulation core
`@unosim/avr-emulator`) and links them under `node_modules/@unosim/`. No
separate `npm install` is needed inside `packages/`.

## Local UML Renderer for Tutor Questions

Run once after `npm ci`:

```bash
npm run provision:tutor-uml
npm run check:tutor-uml-runtime
```

The provisioning step downloads SHA-256-verified PlantUML MIT, Temurin JRE and
DejaVu artifacts into `cache/tutor-uml`. Supported platforms are macOS arm64 and
Linux amd64/arm64. A global Java or Graphviz installation is not needed; the
layout uses Smetana from the pinned JAR. On Linux, `fontconfig` and
`libfreetype6` are additionally required. If the runtime is missing, tutor
questions remain usable as text; nothing is installed on the fly when a graphic
is requested.
Versions and licenses (fixed in `scripts/tutor-uml-runtime.lock.json`):
PlantUML MIT distribution 1.2026.10 (MIT), Smetana in the pinned JAR as the
layout engine, Eclipse Temurin JRE 21.0.13+9 (OpenJDK GPLv2 with Classpath
Exception) and DejaVu Sans 2.37. Before publishing, the provisioner checks the
SHA-256 values; the runtime checks the JAR hash, Java version, platform
identifier and the complete font family. The renderer is limited to 256 MiB of
Java heap per process, at most two active processes, eight waiting requests and
a ten-second time limit ([INSTALL_SERVER.md](INSTALL_SERVER.md)).

## Start

Backend and Vite frontend with hot reload:

```bash
npm run dev:full
```

Backend only:

```bash
npm run dev
```

The project scripts set `NODE_ENV=development` and
`UNOSIM_SERVER_MODE=local`. Local mode uses local sessions and runs sketches as
local processes. Docker is neither checked nor used as a fallback.

Because sketches run natively, local mode is reachable only from your own
machine: Vite listens on `127.0.0.1:3001`, the backend on `127.0.0.1:3000`, and
the backend accepts only requests to `localhost` or a loopback address.
Open it via `http://localhost:3001`; LAN addresses and foreign hostnames are
rejected (see [SECURITY.md](SECURITY.md)).

## Configuration

`UNOSIM_SERVER_MODE` is the only topology switch. For development only `local`
is valid. The following former switches are invalid and cause a startup error:

- `UNOSIM_SIMULATION_MODE`
- `UNOSIM_TRUST_MODE`
- `FORCE_DOCKER`
- `UNOSIM_ALLOW_INSECURE_PRODUCTION_LOCAL`

Commonly used optional values:

| Variable | Default | Purpose |
|---|---:|---|
| `PORT` | `3000` | Backend port |
| `UNOSIM_DEFAULT_BOARD` | `uno` | Default board (`uno`, `nano`, `mega2560`, `attiny85`) |
| `UNOSIM_BOARDS` | all boards with status `preview` or `available`, plus the default board | offered boards |
| `UNOSIM_RUNTIME_BACKENDS` | `browser,host-mock` | offered runtimes (`browser` = emulation, `host-mock` = legacy); without `host-mock` no sandbox runner pool starts |
| `UNOSIM_DEFAULT_RUNTIME` | `browser` (local), `host-mock` (Docker) | preselection in the client; users choose for themselves under File → Settings → “Simulation engine”. If a build lacks the emulation image, the host mock starts, provided it is offered |
| `ARDUINO_FQBN` | – | deprecated, alias for `UNOSIM_DEFAULT_BOARD`: only the FQBN of a catalog board, and only together with a matching `UNOSIM_DEFAULT_BOARD` |
| `ARDUINO_CACHE_DIR` | project-local | Arduino cache |
| `WORKER_COUNT` | CPU-dependent | compile workers |
| `COMPILE_MAX_CONCURRENT` | CPU-dependent | maximum parallel compiles |
| `UNOSIM_EXAMPLES_SOURCE` | `ttbombadil/unosim-examples` | public examples repository |
| `UNOSIM_EXAMPLES_REF` | `main` | examples ref; resolved to a commit on the server |
| `UNOSIM_EXAMPLES_ALLOWED_HOSTS` | GitHub hosts in development | outbound host allowlist |
| `UNOSIM_GITHUB_TOKEN` | empty | optional read-only token for `api.github.com` only; raises the ref quota from 60 to 5000 requests per hour |

Details on external examples are in
[`ssot_function_definition_ExternalExamples.md`](../ssot/ssot_function_definition_ExternalExamples.md).

## Tests

```bash
npm run check
npm run test:unit
npm run test:integration
npm run test:e2e
```

`npm run test:unit` includes the Vitest project `unit-emulator` for
`packages/avr-emulator/tests/`; `npm run check` checks the package with its own,
stricter `tsconfig.json`.

Docker sandbox tests are a separate gate and are described in
[`INSTALL_SERVER.md`](INSTALL_SERVER.md).

## Troubleshooting

- Arduino CLI missing: check `arduino-cli version` and `arduino-cli core list`.
- Port in use: check `lsof -nP -iTCP:3000 -sTCP:LISTEN`. For the E2E tests,
  `E2E_PORT=39311 npm run test:e2e` selects a different port; you do not need to
  stop a foreign server on 3000 for this.
- Docker errors in the local profile indicate a wrong configuration;
  local development does not use Docker.

### Diagnostics: Examples and GitHub Commit Resolution

Ref resolution requests only the commit SHA, using
`Accept: application/vnd.github.sha` (its own response limit: 256 bytes). Large
commit diffs do not affect this request. `UNOSIM_EXAMPLES_MAX_MANIFEST_BYTES`
limits the actual manifest, by default to 262,144 bytes. An increase of this
setting made only because of large commit responses can be removed after this
update; a setting needed for genuinely larger manifests stays in place.
Configuration changes require a server restart or recreating the backend
container. For source errors, check the safe `resolve-ref` diagnostics in the
backend log and the reachability of GitHub.

The diagnostic request `GET /api/examples/builtin/catalog` must succeed whenever
the backend is reachable, even if `/api/examples` fails because of the external
source. It reads `public/examples` and accepts no query parameters.
The menu loads both groups separately and offers **Retry** on errors.
Adding an example repository to the IDE workspace does not switch the source of
the running server; the server configuration and the validated browser override
remain authoritative.
