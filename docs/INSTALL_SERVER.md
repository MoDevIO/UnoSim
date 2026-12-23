# Docker Installation and Operation

Docker is the only supported deployment profile. The UnoSim server runs in a
container and every simulation runs in a short-lived Docker sandbox. The
backend port must sit behind a trusted gateway. This gateway is mandatory;
signing in individual users in front of it is optional. There is no supported
production operation without a gateway and no host-native simulation fallback.

## Prerequisites

- Linux Docker host or Docker Desktop
- Docker Engine with the Compose plugin
- Reverse proxy with TLS and the UnoSim gateway headers; user sign-in is
  optional
- Sandbox, compile sandbox and server images built from the same reviewed
  source state

## Images and Compose

```bash
docker build -f Dockerfile.sandbox -t unosim-sandbox:latest .
docker build -f Dockerfile.compile-sandbox -t unosim-compile-sandbox:latest .
docker build -t unosim-server:latest .

# Once before the first start: runtime directories for the container user.
sudo ./scripts/prepare-runtime-dirs.sh

export DOCKER_GID="$(stat -c '%g' /var/run/docker.sock)"
export UNOSIM_GATEWAY_SECRET="<at-least-32-random-characters>"
export UNOSIM_TRUSTED_PROXY="<gateway-ip-or-cidr>"
export UNOSIM_ALLOWED_WS_ORIGINS="https://classroom.example.edu"

docker compose up --build
```

The backend container runs as the unprivileged user `node` (UID/GID 1000), not
as a host user. The three mounted directories `server/arduino-cache`, `temp`
and `storage` must be owned by it. `scripts/prepare-runtime-dirs.sh` creates
them and hands them over to UID/GID 1000 (mode `0750`, no `chmod 777`, backend
not as root). Without this step Docker creates missing directories as
`root:root`, and every compile ends with `EACCES` and `POST /api/compile 500`.
The script is idempotent, also repairs contents that are already root-owned,
and requires `sudo`; the Ubuntu/VBox installer calls it itself. The UID of the
host user does not matter.

Afterwards the host user can no longer read these directories. That is why
`server/arduino-cache`, `temp` and `storage` are listed in `.dockerignore`:
they are runtime state, do not belong in an image and must not reach the build
context. Otherwise `docker compose up --build` fails with
`permission denied` as soon as a Dockerfile step such as `COPY . …` picks them
up.

`docker-compose.yml` sets `NODE_ENV=production` and
`UNOSIM_SERVER_MODE=docker`. This profile automatically enables the check of
the required gateway identity and Docker simulation. The server checks the
Docker daemon, the sandbox image and the runner pool before it reports
readiness.

The backend is then reachable only at `127.0.0.1:3000` and expects the gateway
headers. A direct request without the gateway is rejected with `401` or `403`;
this is intended. Use `/api/health` and `/api/readiness` to check it (see
below). Users reach UnoSim exclusively through the reverse proxy.

For a quick, tested setup on a single Ubuntu VM,
[INSTALL_UBUNTU_VBOX.md](INSTALL_UBUNTU_VBOX.md) installs Docker, Nginx and
TLS by script.

The complete capacity and timeout semantics are in
[`CAPACITY_MODEL.md`](CAPACITY_MODEL.md). The validation profiles described
there are test profiles and not automatic production defaults.

## Tutor UML Runtime

The server image build provisions the same SHA-256-verified PlantUML MIT
distribution, Temurin JRE and DejaVu font family as the local installation.
A smoke check renders all three diagram types, two of them in parallel. The
Ubuntu/VBox installer uses this Dockerfile and needs no separate Java
installation step. At runtime there is no download and no public render
service. Missing or damaged dependencies disable the graphics provisioning; the
tutor text remains usable.

The renderer has 256 MiB of Java heap per process, at most two active processes
and eight waiting requests, a time limit of ten seconds and limited image
output. This is not a hard limit for the RAM of the whole process tree. The
renderer starts with fixed arguments, headless, without inherited credentials
and with a process group and kill/wait on abort.

Versions and licenses (fixed in `scripts/tutor-uml-runtime.lock.json`):
PlantUML MIT distribution 1.2026.10 (MIT), Smetana in the pinned JAR as the
layout engine, Eclipse Temurin JRE 21.0.13+9 (OpenJDK GPLv2 with Classpath
Exception) and DejaVu Sans 2.37. Before publishing, the provisioner checks the
SHA-256 values; the runtime checks the JAR hash, Java version, platform
identifier and the complete font family.

## Gateway Contract

The gateway must:

1. terminate TLS,
2. remove incoming `X-UnoSim-*` headers and set the trusted values itself,
3. set `X-UnoSim-Gateway-Secret`, `X-UnoSim-Subject` and `X-UnoSim-Roles` for
   HTTP and WebSocket,
4. shield the backend port from direct client access,
5. forward HTTP and WebSocket traffic with the same identity.

The gateway can sign users in and derive the subject from their account. For a
private network it can work without user sign-in and form the subject from the
directly observed client IP, for example with Nginx as `ip-$remote_addr`. Do
not use the `X-Forwarded-For` value sent by the client for this. This is not
authentication: all reachable clients get access. Clients that arrive through
the same NAT, VPN or proxy IP share their UnoSim identity and therefore its
limits.

`UNOSIM_TRUSTED_PROXY` configures Express' proxy-trust behavior. The current
authorization does not compare the actual peer IP with this value. The network
topology must therefore shield the backend port. Compose binds it to
`127.0.0.1:3000` by default.

The trusted proxy is the address the backend sees as its peer. A gateway on the
same host that uses the published port `127.0.0.1:3000` appears there as the
gateway of the Compose network, not as `127.0.0.1`. `docker-compose.yml`
therefore fixes this network (`UNOSIM_DOCKER_SUBNET`, default `172.31.253.0/24`;
`UNOSIM_DOCKER_GATEWAY`, default `172.31.253.1`); for this topology
`UNOSIM_TRUSTED_PROXY=172.31.253.1/32` applies.

`UNOSIM_ALLOWED_WS_ORIGINS` accepts exact browser origin values made of scheme,
host and port. The default HTTPS port 443 is written without a port;
alternative ports must be entered explicitly, for example
`https://unosim.vbox` and `https://unosim.vbox:8443`. Wildcards or bare
hostname suffixes are not an origin allowlist.

### Example: Nginx Without User Sign-In

This configuration matches that of the Ubuntu/VBox installer. It forwards HTTP
and WebSocket to the backend and assigns the identity based on the client IP.
Adjust `unosim.example.edu` and the certificate paths.

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name unosim.example.edu;

    ssl_certificate     /etc/nginx/tls/unosim.crt;
    ssl_certificate_key /etc/nginx/tls/unosim.key;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP $remote_addr;

        # Keep the secret in a file with mode 0600, not in the site file:
        # proxy_set_header X-UnoSim-Gateway-Secret "<UNOSIM_GATEWAY_SECRET>";
        include /etc/nginx/snippets/unosim-gateway-secret.conf;
        proxy_set_header X-UnoSim-Subject "ip-$remote_addr";
        proxy_set_header X-UnoSim-Roles "user";

        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 120s;
    }
}
```

`proxy_set_header` overwrites client headers of the same name. If Nginx runs on
the same host as Compose, `UNOSIM_TRUSTED_PROXY=172.31.253.1/32` applies, and
`UNOSIM_ALLOWED_WS_ORIGINS` is `https://unosim.example.edu`. With user sign-in
the gateway instead sets `X-UnoSim-Subject` from the signed-in account; an
example with HTTP Basic Auth is in
[INSTALL_UBUNTU_VBOX.md](INSTALL_UBUNTU_VBOX.md#optional-sign-in-at-the-gateway).

The original contract is in
[`adr/0001-authentication-and-gateway-contract.md`](adr/0001-authentication-and-gateway-contract.md);
the current decision on optional user sign-in is in
[`adr/0008-optional-gateway-authentication.md`](adr/0008-optional-gateway-authentication.md).

## Docker Sandbox Contract

- One short-lived container per active simulation.
- Read-only root filesystem, capability drop, `no-new-privileges`, PID, CPU and
  memory limits.
- No host-native fallback on Docker or image errors.
- The Docker socket is available only to the UnoSim server.
- Temporary build paths are mounted under `UNOSIM_SHARED_TEMP_DIR` at the
  identical host and container path.
- Each compile removes its build directory itself afterwards; the HEX stays in
  the caches under `storage/`. Every minute the server removes whatever is older
  than 5 minutes: sketch directories of finished runs (`unosim-temp/*.cleanup`)
  and leftover compile build directories
  (`unosim-worker-build/worker_*/build-output/*`).
- Every sandbox container carries the label `unosim.owner`: with
  `UNOSIM_INSTANCE_ID` the value `instance.<id>` (Compose sets
  `unosim-server`), otherwise `<host>:<pid>`. At startup and at the end of an
  orderly shutdown the server removes the containers of this owner, even after a
  crash or a redeploy with a new backend container. Backends running at the same
  time on the same Docker host need different IDs.
- Every running sandbox ends after `SANDBOX_MAX_LIFETIME_SECONDS` at the latest
  (default 7200 s wall-clock time), even if the backend is no longer running.
  `docker pause` also freezes this timer; the backend therefore limits paused
  runs: a run may be paused for at most `SIMULATION_MAX_PAUSED_SECONDS` in total
  (default 600 s, always smaller than the hard lifetime), after which it is
  terminated and releases runner, admission and container.

On macOS the project path must be enabled for file sharing in Docker Desktop.

## Compile Sandbox

- Every compile (`POST /api/compile` and worker pool) runs in its own
  short-lived container of `COMPILE_SANDBOX_IMAGE`
  (`unosim-compile-sandbox:latest`, built from `Dockerfile.compile-sandbox`).
  The server image contains no compiler.
- If the image is missing, the backend does not start in the Docker profile; the
  message names the build command.
- Limits per container: `COMPILE_SANDBOX_MEMORY_MB` (512),
  `COMPILE_SANDBOX_CPU_LIMIT` (1), `COMPILE_SANDBOX_PIDS_LIMIT` (128), 256 MiB
  tmpfs, 60 s time limit. How many compile containers run at the same time is
  limited by the worker pool (`WORKER_COUNT`, at most 8), in the fallback without
  a pool by `COMPILE_MAX_CONCURRENT`. In addition there are short toolchain
  queries for the build identity (three containers per worker, at most every
  5 minutes).
- The sketch lives under `UNOSIM_SHARED_TEMP_DIR` and is mounted read-only. The
  container has no network and no Docker socket and writes nothing to the host.
- Compile containers are named `unosim-compile-<uuid>` and carry the same
  `unosim.owner` label as the simulation sandboxes; the cleanup routine at
  startup covers them. `./check-leaks.sh` reports compile containers that are
  stopped or have been running for minutes (`--cleanup` removes them).

Details on isolation: [SECURITY.md](SECURITY.md), section “Compile
boundary”.

## Browser Emulation in the Docker Profile (Pilot)

Without further configuration the Docker profile offers only the host mock and
the Uno. For a pilot instance with emulation in the browser as the default, set
the following in `.env` and recreate the backend (`docker compose up -d`):

```text
UNOSIM_RUNTIME_BACKENDS=browser,host-mock
UNOSIM_DEFAULT_RUNTIME=browser
```

The server then additionally offers Nano, Mega 2560 and ATtiny85 (status
`preview`), and `POST /api/compile` returns the flash image (`artifact`) from
the compile sandbox; the sketch runs in the user's browser and does not load
the server. “Legacy” (host mock) remains selectable for the Uno.
`UNOSIM_BOARDS` and `UNOSIM_DEFAULT_BOARD` restrict the boards or set the
default board; empty entries count as unset.

Back to the host mock without a new image: `UNOSIM_DEFAULT_RUNTIME=host-mock`
(emulation remains selectable) or `UNOSIM_RUNTIME_BACKENDS=host-mock` (only host
mock and Uno), then `docker compose up -d`.

## Relevant Runtime Variables

### Required Values

These values depend on the installation and the gateway in front of it:

| Variable | Purpose |
|---|---|
| `DOCKER_GID` | numeric group of the Docker socket |
| `UNOSIM_GATEWAY_SECRET` | shared gateway secret, at least 32 characters |
| `UNOSIM_TRUSTED_PROXY` | IP or CIDR for Express proxy trust; not a source-IP ACL |
| `UNOSIM_ALLOWED_WS_ORIGINS` | exact browser origin allowlist |

`docker-compose.yml` already sets `NODE_ENV=production`,
`UNOSIM_SERVER_MODE=docker`, `DOCKER_HOST`, the sandbox image and the shared
temp path appropriately for Docker operation.

### Optional Capacity Values

The Compose file contains sensible defaults. A normal installation does not
need to change these values. For larger installations they can be adjusted via
`.env`.

| Variable | Purpose |
|---|---|
| `WORKER_COUNT` | number of parallel compile workers for `/api/compile`; at most 8 are started (a higher value is reported as a warning at startup) |
| `UNOSIM_RUNTIME_BACKENDS` | offered runtimes: `host-mock` (default in the Docker profile) and `browser` (emulation in the browser, flash image from the compile sandbox); without `host-mock` no sandbox runner pool starts |
| `COMPILE_SANDBOX_IMAGE` | image of the compile sandbox, default `unosim-compile-sandbox:latest`; every compile runs in its own container. If the image is missing, the backend does not start |
| `COMPILE_SANDBOX_MEMORY_MB`, `COMPILE_SANDBOX_CPU_LIMIT`, `COMPILE_SANDBOX_PIDS_LIMIT` | limits per compile container; default `512`, `1`, `128` (spike P0.2) |
| `UNOSIM_DEFAULT_RUNTIME`, `UNOSIM_BOARDS`, `UNOSIM_DEFAULT_BOARD` | preselected runtime, offered boards and default board (`uno`); see [INSTALL_LOCAL](INSTALL_LOCAL.md) |
| `COMPILE_MAX_CONCURRENT` | upper limit of concurrent compiles in the main process (local mode and fallback when the worker pool has failed) |
| `SIMULATION_MAX_CONCURRENT` | maximum number of simultaneously active simulations; default in Compose `200` |
| `SANDBOX_START_MAX_CONCURRENT` | maximum number of parallel Docker sandbox starts; default `8` |
| `SANDBOX_START_SLOT_TIMEOUT_MS` | maximum time an admitted start waits for a sandbox start slot; default `30000` ms |
| `DOCKER_CONTROL_TIMEOUT_MS` | timeout for short Docker availability and control commands such as `docker info`; default `2000` ms |
| `SIMULATION_ADMISSION_MAX` | maximum number of admitted active and waiting requests |
| `SIMULATION_QUEUE_TIMEOUT_MS` | time an admitted request waits for simulation capacity; default `60000` ms (application default) |
| `SANDBOX_MEMORY_MB` | memory limit per sandbox |
| `SANDBOX_CPU_LIMIT` | CPU limit per sandbox |
| `UNOSIM_GITHUB_TOKEN` | optional read-only token for `api.github.com` only (ref resolution of the course content); without a token the GitHub limit of 60 requests per hour and server IP applies |
| `UNOSIM_LOG_MAX_SIZE`, `UNOSIM_LOG_MAX_FILE` | rotation of the backend log (Docker `json-file`); default `10m` per file and `5` files |
| `SIMULATION_MAX_PAUSED_SECONDS` | maximum total pause time of a simulation run; after that it is terminated and releases its capacity; default `600`, must be smaller than `SANDBOX_MAX_LIFETIME_SECONDS` |
| `WS_HEARTBEAT_INTERVAL_MS` | ping interval of the WebSocket connections; a connection that does not answer the previous ping is disconnected and releases its simulation; default `30000` ms |
| `LOG_LEVEL` | detail level of the backend log: `NONE`, `ERROR`, `WARN`, `INFO` or `DEBUG`; default `INFO` (`WARN` in tests). `DEBUG` prints debug lines immediately, also in production; connection setup and teardown appear only there |
| `WS_MAX_CONNECTIONS_PER_SUBJECT`, `WS_MAX_CONNECTIONS`, `WS_CONNECT_RATE_PER_MINUTE` | limits for WebSocket connections: open connections per subject (default `8`, 1–1000), open connections in total (default `1000`, 1–100000) and new connections per subject and minute (default `30`, 1–10000). A connection over the limit is rejected with HTTP 429. The subject comes from the gateway (`X-UnoSim-Subject`); in the reference gateway it is the client address, so behind a shared NAT learners share one subject |
| `SIMULATOR_ALLOWED_PARENT_ORIGINS` | pages that may embed UnoSim in an iframe (CSP `frame-ancestors`), comma-separated; default in production `'self'`, i.e. only its own origin. A list that is set replaces the default, so `'self'` must then be included, e.g. `'self',https://moodle.example`; see [EXTERNAL_API](EXTERNAL_API.md) |

Two values together limit how many simulations run at the same time:

- `SIMULATION_MAX_CONCURRENT` limits the simulations running at the same time
  on the server. The application defaults to `5`; `docker-compose.yml` uses
  `200` unless `.env` sets a value.
- `SIMULATION_ADMISSION_MAX` limits running **and** waiting simulations
  together. The default is `25`.

The smaller of the two values applies. With the Compose file and no further
configuration, at most 25 simulations therefore run at the same time. The
Ubuntu/VBox installer sets `SIMULATION_ADMISSION_MAX=40`; this value was
measured on the reference VM (8 vCPU, 11 GiB RAM, no swap) for classes of about
30 learners (see [CAPACITY_MODEL.md](CAPACITY_MODEL.md)). On other hardware,
measure again before adopting it.

If the compile worker pool is saturated (500 waiting compiles or 30 s of
waiting time), `/api/compile` responds with `503` and `SYSTEM_BUSY`.

For larger installations, run the host calibration before manually raising the
capacity values. It runs directly on the host in the repository checkout and
starts its own test backend from the source code; this serves the built client
from `dist/public`. The server image `unosim-server` is not needed for it.

```bash
npm ci
npm run build
npm run build:sandbox
npm run capacity:calibrate -- --expected-users 200
```

`npm run build:sandbox` builds the same two images as the commands
`docker build -f Dockerfile.sandbox …` and
`docker build -f Dockerfile.compile-sandbox …` above; the test backend in the
Docker profile needs both. If the built client (`dist/public/index.html`) is
missing, the calibration aborts before any Docker and load measurements with
the hint to run `npm run build`. It does not build the application itself.

The results are host-specific and depend, among other things, on Docker, the
sandbox CPU and memory limits and the actual workload. `capacity.env` is only a
proposal for review; missing values must be checked and explicitly resolved.
The calibration does not change any production configuration automatically.

Adopted `capacity.env` values take effect only once they are in `.env` and
`docker compose up -d` has recreated the backend container; Compose passes all
seven variables of the file through to the backend. Afterwards `/api/status`
shows the values actually in effect under `capacity`, e.g.
`queue.timeoutMs`. The technical reference with measurement phases, timeout
limits and acceptance criteria is in
[`CAPACITY_MODEL.md`](CAPACITY_MODEL.md).

### Course Content and Tutor

| Variable | Default (Compose) | Purpose |
|---|---|---|
| `UNOSIM_EXAMPLES_SOURCE` | `ttbombadil/unosim-examples` | public GitHub repository with examples and tutor content; empty = built-in examples only |
| `UNOSIM_EXAMPLES_REF` | `main` | branch, tag or commit; the server resolves it to a commit |
| `UNOSIM_EXAMPLES_ALLOWED_HOSTS` | `api.github.com,raw.githubusercontent.com` | allowed targets for outbound requests |
| `UNOSIM_EXAMPLES_REFRESH_MS` | `300000` | interval between two checks for a new revision |
| `UNOSIM_GITHUB_TOKEN` | empty | see above |
| `UNOSIM_LLM_BASE_URL` | `https://chat.kiconnect.nrw/api/v1` | address of the KI:connect API; learners' keys are sent there, so it must be `https` (`http` only for a loopback address) |
| `UNOSIM_LLM_TIMEOUT_MS` | `30000` | maximum duration of a tutor call |
| `UNOSIM_LLM_FIRST_TOKEN_MS` | `15000` | a streamed tutor answer that sends nothing in this time counts as a timeout, and **Automatic** moves on to the next model; no effect if it is not shorter than `UNOSIM_LLM_TIMEOUT_MS` |
| `UNOSIM_TUTOR_DIAGNOSTICS_ENABLED` | `false` in production/tests, `true` in development | allows limited tutor metadata in the Debug tab; the user must additionally enable debug mode; no raw dialogs or credentials |
| `UNOSIM_TUTOR_AUTO_MODELS` | unset: `tutor/models.yaml` of the default examples source, else `openai-gpt-5.6-luna` | pin: exact model IDs that **Automatic** may use, in this order; replaces `tutor/models.yaml`; empty = **Automatic** off, manual choice only |
| `UNOSIM_TUTOR_PROVIDERS` | empty | limits the tutor providers learners may choose, as comma-separated IDs (`kiconnect`, `openai`, `gemini`, `anthropic`, `mistral`, `openrouter`); empty = every provider released in this version, currently `kiconnect` and `openrouter`; an unknown ID or a list without a released provider prevents startup |
| `TUTOR_RATE_LIMIT_MAX_REQUESTS` | `20` | tutor requests per identity and window |
| `TUTOR_RATE_LIMIT_WINDOW_MS` | `60000` | window for the tutor limit |
| `TUTOR_SESSION_TTL_MS` | `3600000` | idle time after which a tutor session expires; every use extends it |
| `TUTOR_SESSION_MAX_AGE_MS` | `28800000` | absolute upper limit of a tutor session's lifetime, even with ongoing use; not smaller than `TUTOR_SESSION_TTL_MS` |
| `TUTOR_SESSION_MAX_PER_SUBJECT` | `5` | concurrent tutor sessions per identity |

For **Automatic**, the server uses the first approved model on its list that
KI:connect currently offers. The list comes from the first of these sources
(ADR 0012):

1. `UNOSIM_TUTOR_AUTO_MODELS`, if set (the pin): exact IDs, all approved.
2. `tutor/models.yaml` in the configured default examples repository
   (`UNOSIM_EXAMPLES_SOURCE`), never from a browser override. Whoever can write
   to that repository therefore decides which models are approved: guard it
   like the server configuration. Each entry is `approved` (needs a `check`
   naming the passed TUT-07 comparison), `fallback` (a substitute used only
   when no approved model is offered; the Debug tab shows `model-fallback`) or
   `excluded`; entries may be patterns such as `openai-gpt-5.6-*`. An invalid
   file is logged once and the last valid list stays in force. The server
   rereads it with the examples refresh (`UNOSIM_EXAMPLES_REFRESH_MS`).
3. The built-in default `openai-gpt-5.6-luna`.

The pin and the built-in default apply to KI:connect only. With schema version 2,
`tutor/models.yaml` can also hold entries for the other providers and recommend
up to four models per provider in the Tutor settings (ADR 0014); an entry counts
only for its provider. An older server rejects a version 2 file, so update every
server before the examples repository changes to it. For OpenRouter the settings
also show an estimated cost per model, computed from the prices in its model list.

After approved and fallback models, **Automatic** uses models that passed the
check a learner ran on this server (**Check model**, valid for 30 days), also
marked as substitutes (ADR 0013). To prevent this, mark a model as `excluded` or
set the pin, which replaces the whole order. If no model is left, it reports that a model must be chosen manually. A manual model
choice by the person takes precedence. An embedding, reranking or speech model
in the pin, or an invalid pin entry, prevents startup.

When an approved model fails for a reason of its own (timeout, provider error,
refusal), **Automatic** tries the next approved model in the same request, at
most twice (ADR 0012). The tutor streams its answers, so a model that sends
nothing within `UNOSIM_LLM_FIRST_TOKEN_MS` (15 s) counts as a timeout early,
while a slow but working model may use the full `UNOSIM_LLM_TIMEOUT_MS`. After two failures in a row it skips the model for 5,
then 15, then 60 minutes; failures of a single key affect only that key. The
server keeps these learned facts and learned temperatures in
`storage/tutor/model-catalog.json`, written every 5 minutes and on shutdown.
The file holds model IDs, counts, times and temperatures only, no credentials.
`storage/` is already mounted as a volume; without write access the server
keeps working but starts without learned facts after each restart.

**Checking the offered models.** When a freshly fetched KI:connect list holds
none of the approved models, the server logs one warning (it names the
substitute **Automatic** now uses, or says that **Automatic** is unavailable)
and one info line when an approved model is back. It cannot check at startup:
it has no key of its own and sees the list only when a person's request
fetches it. A valid `tutor/models.yaml` without any approved model is also
logged once. To check all offered models yourself, run with a KI:connect key:

```bash
UNOSIM_TUTOR_EVAL_CREDENTIAL=<key> npm run tutor:probe -- --models-file ../UnoSim-Examples/tutor/models.yaml
```

It asks each chat model one Tutor question (chat, temperature, JSON contract,
time; slow means over 15 s), compares the result with the list and writes a Markdown
and a JSON report to the folder `--out` names (default: `temp/tutor-model-probe`). It suggests passing models that the list
does not name as `fallback` only. Exit code 0: an approved model passed; 1:
none did; 2: the key was refused or the run could not start. Options:
`--only`, `--max-models` (40), `--concurrency` (3), `--slow-ms`, `--out`,
`--credential-env`.

**Shared model checks.** A person can check an offered model with their own key
(`POST /api/tutor/model-check`, ADR 0013). The result is shared on the instance
and kept in `storage/tutor/model-checks.json` for 30 days: provider, model,
check version, time and verdict, no key and no learner data. You do not have to
do anything; deleting the file while the server is stopped discards the results.
Developers who change the check's tasks verify them against models with a known
TUT-07 result (up to 11 requests per model and run):

```bash
UNOSIM_TUTOR_EVAL_CREDENTIAL=<key> npm run tutor:calibrate-check -- --pass openai-gpt-5.6-luna --fail mistralai-mistral-small-4-119b-2603 --runs 5
```

Add a model only if it passes the subject-matter live comparison
(LearningQuestions TUT-07). In the comparison of 2026-12-20, after the
KI:connect update, with fixed models (one IT06.4 dialog, 3 samples each), only
`openai-gpt-5.6-luna` passed: complete, answers with the learner's own
assumption also rated correctly in the raw output, median 3.2 s per answer.
`openai-gpt-5.6-sol` hit the rate limit and rated one correct answer too low;
`mistralai-mistral-small-4-119b-2603` (1.3 s) rated correct answers too low in
the raw output. `qwen3.5-397b-a17b`, `qwen3-omni-30b-a3b-instruct`,
`glm-5.3-flash` and `gemma-4-31b-it` gave no answer within 90 s. The evidence
applies to this case, not to the full breadth of the course. The previous
default `openai-gpt5.5` (passed on 2026-11-07) is no longer offered.

For OpenRouter, the comparison of 2026-12-23 used the same dialog (6 cases, 3
samples each, judge `qwen/qwen3.8-27b`, two rounds):

| Model | Verdict | Median per turn | List entry |
|---|---|---|---|
| `google/gemini-3.8-flash` | round 1 `inconclusive` (1 of 18 samples got no answer within 15 s), round 2 `pass` (18 of 18 without a finding) | 6.3–6.5 s | `approved` |
| `openai/gpt-6-luna` | `warn` in both rounds: one factually wrong feedback in 18 samples; one raw rating too low in 9 more samples of the same case | 4.6–7.8 s | `fallback` |

`anthropic/claude-haiku-5.5` (rated wrongly) and `mistralai/mistral-large-4-0`
(no usable answer) already failed the basic check and were not compared. Both
rounds together cost about $0.75. An approval at OpenRouter says nothing about
the same model at another provider.

The tutor sends the temperature 0.2; `openai-gpt5.5`, `openai-gpt-5.6-sol`
and `openai-gpt-5.6-luna` accept only 1 and get this value through a fixed
model profile in the server, even when **Automatic** selects them.

The tutor needs no key on the server side: each person enters their personal key
in the browser (see [USER_GUIDE.md](USER_GUIDE.md#the-tutor)). The list of
providers ships with UnoSim ([ADR 0013](adr/0013-tutor-provider-and-model-check.md),
[issue #243](https://github.com/MoDevIO/UnoSim/issues/243)). Learners can use
KI:connect.nrw and OpenRouter. OpenAI, Google Gemini, Anthropic and Mistral are
prepared, but each is offered only after a check with a real key. To offer
KI:connect only, set `UNOSIM_TUTOR_PROVIDERS=kiconnect`.
The check is `npm run tutor:probe -- --provider <id>` with a key of that
provider. `tutor/models.yaml` and `UNOSIM_TUTOR_AUTO_MODELS` apply to
KI:connect only. Setting `UNOSIM_LLM_BASE_URL` to an endpoint other than
KI:connect is neither tested nor supported. If GitHub is not reachable, the
tutor answers as a free tutor without course content.

Former topology and compatibility switches are rejected at startup:
`UNOSIM_SIMULATION_MODE`, `UNOSIM_TRUST_MODE`, `FORCE_DOCKER` and
`UNOSIM_ALLOW_INSECURE_PRODUCTION_LOCAL`.

## Further Configuration Variables

All values come from `server/config.ts` and `server/runtime-settings.ts`; a
value outside its range prevents startup. The test `tests/scripts/config-docs.test.mjs`
(`npm run test:docs`) ensures that every variable read there appears in this guide.

### Process and Paths

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `production` or `test`; Compose sets `production` |
| `PORT` | `3000` | backend port (1–65535) |
| `UNOSIM_LISTEN_HOST` | loopback in the local profile | address the backend binds to; in the local profile only numeric loopback addresses |
| `UNOSIM_UNSAFE_ALLOW_EXTERNAL_LOCAL_BIND` | `false` | allows external clients in the local profile; not intended for operation (see [SECURITY](SECURITY.md)) |
| `DOCKER_SANDBOX_IMAGE` | `unosim-sandbox:latest` | image of the simulation sandbox |
| `ARDUINO_CACHE_DIR` | `server/arduino-cache` | cache of the Arduino toolchain |
| `BUILD_CACHE_DIR` | `storage/cache` | cache of the build artifacts |
| `BUILD_CACHE_MAX_BYTES` | 2 GiB | upper limit of the build cache (bytes, from 1) |
| `UNOSIM_LIBRARIES_DIR` | `storage/libraries` | packages of the project libraries for local compiles |
| `SANDBOX_POOL_IDLE_TIMEOUT_MS` | `120000` | idle time after which a sandbox runner is terminated (1–86400000) |

### Rate Limits per Identity

| Variable | Default | Range | Purpose |
|---|---|---|---|
| `COMPILE_RATE_LIMIT_WINDOW_MS` | `60000` | 1–86400000 | window for compile requests |
| `COMPILE_RATE_LIMIT_MAX_REQUESTS` | `10` | 1–10000 | compile requests per identity and window |
| `COMPILE_RATE_LIMIT_BLOCK_DURATION_MS` | `10000` | 1–86400000 | block duration after the limit is exceeded |
| `SIMULATION_START_RATE_LIMIT_WINDOW_MS` | `2000` | 1–86400000 | window for simulation starts |
| `SIMULATION_START_RATE_LIMIT_MAX_REQUESTS` | `1` | 1–10000 | starts per identity and window |
| `SIMULATION_START_RATE_LIMIT_BLOCK_DURATION_MS` | `5000` | 1–86400000 | block duration after the limit is exceeded |
| `TUTOR_RATE_LIMIT_BLOCK_DURATION_MS` | `30000` | 1000–86400000 | block duration after the tutor limit is exceeded |

### Tutor Sessions

| Variable | Default | Range | Purpose |
|---|---|---|---|
| `TUTOR_SESSION_MAX_SESSIONS` | `1000` | 10–10000 | concurrent tutor sessions in total |
| `TUTOR_SESSION_MAX_PINNED_CONTENT_BYTES` | 64 MiB | 1–512 MiB | memory for the pinned course content of all sessions; at least `UNOSIM_EXAMPLES_MAX_TOTAL_BYTES` |

### Limits for Examples and Course Content

These values limit what the server loads from the example source and how often.

| Variable | Default | Range | Purpose |
|---|---|---|---|
| `UNOSIM_EXAMPLES_TIMEOUT_MS` | `5000` | 100–120000 | time limit per request |
| `UNOSIM_EXAMPLES_REFRESH_RETRY_MS` | `30000` | 1000 to `UNOSIM_EXAMPLES_REFRESH_MS` | interval of a retry after an error |
| `UNOSIM_EXAMPLES_MAX_FILES` | `100` | 1–10000 | files per example revision |
| `UNOSIM_EXAMPLES_MAX_FILE_BYTES` | 128 KiB | 1–10 MiB | size of one file |
| `UNOSIM_EXAMPLES_MAX_TOTAL_BYTES` | 1 MiB | 1–100 MiB | total size of an example revision |
| `UNOSIM_EXAMPLES_MAX_SOURCES` | `32` | 1–256 | sources known at the same time |
| `UNOSIM_EXAMPLES_MAX_CONCURRENT_LOADS` | `4` | 1–16 | concurrent load operations |
| `UNOSIM_EXAMPLES_MAX_LOAD_QUEUE` | `32` | 0–128 | waiting load operations |
| `UNOSIM_EXAMPLES_GLOBAL_LOAD_STARTS_PER_MINUTE` | `20` | 1–120 | new load operations per minute, server-wide |
| `UNOSIM_EXAMPLES_MAX_FILE_FETCH_CONCURRENCY` | `8` | 1–16 | parallel file requests per load operation |
| `UNOSIM_EXAMPLES_MAX_OUTBOUND_FETCHES` | `16` | 1–64 | outbound requests in total |
| `UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_ENTRIES` | `64` | 1–512 | entries of the snapshot cache |
| `UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_BYTES` | 64 MiB | 1–512 MiB | size of the snapshot cache |
| `UNOSIM_EXAMPLES_VALIDATE_RATE_LIMIT_MAX_REQUESTS` | `5` | 1–30 | validation requests per identity and window |
| `UNOSIM_EXAMPLES_OVERRIDE_RATE_LIMIT_MAX_REQUESTS` | `60` | 10–600 | requests of a different source per identity and window |

## Test Profile Without Gateway

For automated Docker integration tests, only this combination may be used:

```bash
NODE_ENV=test \
UNOSIM_SERVER_MODE=docker \
UNOSIM_DOCKER_TEST_BYPASS_GATEWAY=1 \
npm run test:docker
```

The bypass is invalid outside `NODE_ENV=test` and outside the Docker profile.
In the isolated test profile it replaces the gateway identity and also allows
the personal tutor key over the internal HTTP connection there; the simulations
remain real Docker sandboxes. It is not a deployment mode.

## Health, Readiness and Status

- `/api/health`: HTTP process reachable
- `/api/readiness`: all offered runtimes ready; with `host-mock` this means:
  Docker runner pool initialized and sandbox available. The backend already
  checks the compile sandbox at startup.
- `/api/status`: runners, compile slots, workers, WebSockets, admission and
  process metrics; in the Docker profile only with a valid gateway identity

An instance may receive traffic only after a successful readiness check.

## Privacy and Data Flows

This section describes which data UnoSim processes and where it goes. It does
not replace a data protection assessment. Whether the institution approves the
tutor and its providers is the operator's decision (see
[SSOT LearningQuestions](../ssot/ssot_function_definition_LearningQuestions.md)).

**Tutor and its providers.** For questions, feedback and hints, the browser
sends the current sketch and, depending on the action, the dialog so far as well
as the answer or follow-up question to the UnoSim server, which forwards them to
the provider. For KI:connect.nrw the target is
`UNOSIM_LLM_BASE_URL`, default `https://chat.kiconnect.nrw/api/v1`; for another
provider it is the address that ships with UnoSim. Learners choose among the
offered providers and are responsible for that provider's terms and costs;
`UNOSIM_TUTOR_PROVIDERS` limits the choice. OpenRouter passes the sketch on to
the operator of the chosen model. In the
browser the personal API key is held only in the page's working memory (not in
`localStorage`), goes to the server in the request body with every tutor
request, and is passed on there to the provider as `Authorization: Bearer`. The
server stores it nowhere. The interface tells learners that the sketch is
transmitted to the provider.

**What the server holds.**

- In memory only, until restart or expiry:
  - the last compiled sketch per subject (at most 1000 subjects);
  - the compile result for 5 minutes (result cache);
  - the tutor sessions: learning state, question asked and follow-up questions
    so far. A session expires after `TUTOR_SESSION_TTL_MS` without use (default
    one hour) and after `TUTOR_SESSION_MAX_AGE_MS` at the latest (default eight
    hours).
- On disk (`storage/`): compiled images and the compiler output for a sketch,
  named after the sketch hash. The compiler output can contain messages that
  name source lines. The source text lives in a temporary directory only during
  a compile and is deleted afterwards.
- UnoSim does not permanently store sketches, tutor answers or accounts.

**Logs.** The backend log contains one line per API call with method, path,
status and duration, but neither request body nor headers. Simulation
connections name the subject identifier. In the reference gateway of this guide
that is `ip-` plus the client address; IP addresses are then in the log. Runs
are logged only with the length and a shortened SHA-256 of the sketch (at level
`DEBUG`). The logger additionally masks credentials, email addresses and phone
numbers. For retention and rotation see `UNOSIM_LOG_MAX_SIZE` and
`UNOSIM_LOG_MAX_FILE`.

**Examples from GitHub.** The server, not the browser, loads examples and tutor
content from `UNOSIM_EXAMPLES_SOURCE` (default in Compose
`ttbombadil/unosim-examples`) via `api.github.com` and
`raw.githubusercontent.com`. GitHub therefore sees the address of the server,
not that of the learners. With `UNOSIM_EXAMPLES_SOURCE=` and `UNOSIM_EXAMPLES_REF=` (both
empty) only the built-in examples remain.

**Browser storage.** The browser keeps only settings in `localStorage`:
`unoBoardColor`, `unoDebugMode`, `unoExperimentalWorkspaceColumns`,
`unoExperimentalWorkspaceLayout`, `unoExternalExamplesSelection`, `unoFontScale`,
`unoPinMonitorVisible`, `unoSelectedBoard`, `unoSerialLineEnding`,
`unoShowCompileOutput`, `unoSimulationEngine`, `unoToastDuration`,
`unoTutorAspectPlanning`, `unoTutorConfiguredDifficulty`,
`unoTutorLanguage` and `unoTutorProvider` (the chosen provider, without its key).
Sketches, tutor answers and the API key are not among them.

The one exception to "no sketches in the browser" is the draft of the open
sketch. It lives in the tab's `sessionStorage` under `unoSketchDraft`: the names
and contents of all open files and which file is active (not the board, which is
the setting `unoSelectedBoard`). It is written half a second after the files
change, up to 512 KiB, and offered again with a "Discard" action after a reload
or a crash of the tab. `sessionStorage` belongs to one tab: the draft vanishes
when the tab is closed, so nothing stays on a shared computer. It is never sent
to the server.

**Cookies.** In the local profile the server sets the cookie
`unosim_local_session` (signed, `HttpOnly`, `SameSite=Strict`, 24 hours). In the
Docker profile the backend itself sets no cookies; the identity comes from the
gateway, and a gateway can set its own cookies.

## Backup

UnoSim stores no user data on the server: sketches exist only in the browser
and are saved there via **File → Save All Files**; tutor sessions live in the
backend's memory. `storage/`, `temp/` and `server/arduino-cache/` contain only
caches and intermediate state that is rebuilt after a loss.

Back up:

- the `.env` or the environment values, above all `UNOSIM_GATEWAY_SECRET`
  (store confidentially),
- the gateway configuration including the TLS certificate and key,
- the deployed source state (commit or image tag) for a rollback.

## Update and Rollback

1. Build and tag images from the intended commit.
2. Run `npm run test:docker` and the release gates.
3. Start a new instance and check health/readiness.
4. Switch gateway traffic.
5. On errors, roll back to the previous unchanged image tag.

A rollback from V2 to the V1 image (v1.0.1) needs no change to `.env` or
`storage/`: V1 ignores the new variables and the new cache files
(`*.artifact.json`); conversely, V2 rebuilds entries without this file (checked
on 2026-10-23). After the rollback all sketches run in the host mock; Nano, Mega
2560 and ATtiny85 are no longer selectable.

The complete gates are in [`RELEASE_RUNBOOK.md`](RELEASE_RUNBOOK.md).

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
