# Docker-Installation und Betrieb

Docker ist das einzige unterstützte Deployment-Profil. Der UnoSim-Server läuft
in einem Container und jede Simulation in einer kurzlebigen Docker-Sandbox.
Der Backend-Port muss hinter einem vertrauenswürdigen Gateway liegen. Dieses
Gateway ist verpflichtend; eine Anmeldung einzelner Personen davor ist eine
Option. Es gibt keinen unterstützten produktiven Betrieb ohne Gateway und
keinen host-nativen Simulations-Fallback.

## Voraussetzungen

- Linux-Docker-Host oder Docker Desktop
- Docker Engine mit Compose Plugin
- Reverse Proxy mit TLS und UnoSim-Gateway-Headern; Benutzeranmeldung ist
  optional
- Sandbox-, Compile-Sandbox- und Server-Image aus demselben geprüften Source-Stand

## Images und Compose

```bash
docker build -f Dockerfile.sandbox -t unosim-sandbox:latest .
docker build -f Dockerfile.compile-sandbox -t unosim-compile-sandbox:latest .
docker build -t unosim-server:latest .

# Einmalig vor dem ersten Start: Laufzeitverzeichnisse für den Container-User.
sudo ./scripts/prepare-runtime-dirs.sh

export DOCKER_GID="$(stat -c '%g' /var/run/docker.sock)"
export UNOSIM_GATEWAY_SECRET="<mindestens-32-zufaellige-Zeichen>"
export UNOSIM_TRUSTED_PROXY="<gateway-ip-oder-cidr>"
export UNOSIM_ALLOWED_WS_ORIGINS="https://classroom.example.edu"

docker compose up --build
```

Der Backend-Container läuft als unprivilegierter Benutzer `node` (UID/GID
1000), nicht als Benutzer des Hosts. Die drei eingebundenen Verzeichnisse
`server/arduino-cache`, `temp` und `storage` müssen ihm gehören.
`scripts/prepare-runtime-dirs.sh` legt sie an und übergibt sie an UID/GID 1000
(Modus `0750`, kein `chmod 777`, Backend nicht als root). Ohne diesen Schritt
legt Docker fehlende Verzeichnisse als `root:root` an, und jeder Compile endet
mit `EACCES` und `POST /api/compile 500`. Das Skript ist idempotent, repariert
auch bereits root-eigene Inhalte und verlangt `sudo`; der Ubuntu/VBox-Installer
ruft es selbst auf. Die UID des Host-Benutzers spielt keine Rolle.

Danach kann der Host-Benutzer diese Verzeichnisse nicht mehr lesen. Deshalb
stehen `server/arduino-cache`, `temp` und `storage` in der `.dockerignore`: Sie
sind Laufzeitzustand, gehören nicht in ein Image und dürfen den Build-Kontext
nicht erreichen. Sonst scheitert `docker compose up --build` mit
`permission denied`, sobald ein Dockerfile-Schritt wie `COPY . …` sie einsammelt.

`docker-compose.yml` setzt `NODE_ENV=production` und
`UNOSIM_SERVER_MODE=docker`. Das Profil aktiviert die Prüfung der erforderlichen
Gateway-Identität und Docker-Simulation automatisch. Der Server prüft
Docker-Daemon, Sandbox-Image und Runner-Pool vor der Readiness-Freigabe.

Das Backend ist danach nur unter `127.0.0.1:3000` erreichbar und erwartet die
Gateway-Header. Ein direkter Aufruf ohne Gateway wird mit `401` oder `403`
abgelehnt; das ist gewollt. Zum Prüfen dienen `/api/health` und
`/api/readiness` (siehe unten). Nutzer erreichen UnoSim ausschließlich über den
Reverse Proxy.

Für einen schnellen, durchgetesteten Aufbau auf einer einzelnen Ubuntu-VM
installiert [INSTALL_UBUNTU_VBOX.md](INSTALL_UBUNTU_VBOX.md) Docker, Nginx und
TLS per Skript.

Die vollständige Kapazitäts- und Timeout-Semantik steht in
[`CAPACITY_MODEL.md`](CAPACITY_MODEL.md). Die dortigen
Validierungsprofile sind Testprofile und keine automatischen
Produktionsvorgaben.

## Tutor-UML-Laufzeit

Der Server-Imagebuild provisioniert die gleiche SHA-256-geprüfte PlantUML-MIT-
Distribution, Temurin-JRE und DejaVu-Schriftfamilie wie die lokale Installation.
Ein Smokecheck rendert alle drei Diagrammarten, davon zwei parallel. Der
Ubuntu/VBox-Installer verwendet dieses Dockerfile und benötigt keinen getrennten
Java-Installationsschritt. Zur Laufzeit gibt es keinen Download und keinen
öffentlichen Renderdienst. Fehlende/beschädigte Abhängigkeiten deaktivieren die
Grafikbereitstellung; der Tutortext bleibt nutzbar.

Der Renderer hat 256 MiB Java-Heap je Prozess, höchstens zwei aktive Prozesse und
acht Wartende, ein Zeitlimit von zehn Sekunden und begrenzte Bildausgabe. Dies
ist keine harte Grenze für den gesamten Prozessbaum-RAM. Der Renderer startet
mit festen Argumenten, headless, ohne geerbte Zugangsdaten und mit Prozessgruppe
und Kill/Wait bei Abbruch.

Versionen und Lizenzen (festgelegt in `scripts/tutor-uml-runtime.lock.json`):
PlantUML-MIT-Distribution 1.2026.10 (MIT), Smetana im gepinnten JAR als Layout,
Eclipse Temurin JRE 21.0.13+9 (OpenJDK GPLv2 mit Classpath-Ausnahme) und
DejaVu Sans 2.37. Der Provisionierer prüft vor dem Veröffentlichen die
SHA-256-Werte; die Laufzeit prüft JAR-Hash, Java-Version, Plattformkennung und
die vollständige Schriftfamilie.

## Gateway-Vertrag

Das Gateway muss:

1. TLS terminieren,
2. eingehende `X-UnoSim-*`-Header entfernen und die vertrauenswürdigen Werte
   selbst setzen,
3. `X-UnoSim-Gateway-Secret`, `X-UnoSim-Subject` und `X-UnoSim-Roles` für HTTP
   und WebSocket setzen,
4. den Backend-Port gegen direkten Clientzugriff abschirmen,
5. HTTP- und WebSocket-Traffic mit derselben Identität weiterleiten.

Das Gateway kann Personen anmelden und den Subject aus ihrem Konto ableiten.
Für ein privates Netz kann es ohne Benutzeranmeldung arbeiten und den Subject
aus der direkt beobachteten Client-IP bilden, beispielsweise mit Nginx als
`ip-$remote_addr`. Verwende dafür nicht den vom Client gesendeten
`X-Forwarded-For`-Wert. Dies ist keine Authentifizierung: Alle erreichbaren
Clients erhalten Zugriff. Clients, die über dieselbe NAT-, VPN- oder Proxy-IP
ankommen, teilen ihre UnoSim-Identität und damit deren Limits.

`UNOSIM_TRUSTED_PROXY` konfiguriert Express' Proxy-Trust-Verhalten. Die aktuelle
Autorisierung vergleicht die tatsächliche Gegenstellen-IP nicht mit diesem
Wert. Deshalb muss die Netzwerktopologie den Backend-Port abschirmen. Compose
bindet ihn standardmäßig an `127.0.0.1:3000`.

Trusted Proxy ist die Adresse, die das Backend als Gegenstelle sieht. Ein
Gateway auf demselben Host, das den veröffentlichten Port `127.0.0.1:3000`
nutzt, erscheint dort als Gateway des Compose-Netzes, nicht als `127.0.0.1`.
`docker-compose.yml` legt dieses Netz deshalb fest
(`UNOSIM_DOCKER_SUBNET`, Standard `172.31.253.0/24`; `UNOSIM_DOCKER_GATEWAY`,
Standard `172.31.253.1`); für diese Topologie gilt
`UNOSIM_TRUSTED_PROXY=172.31.253.1/32`.

`UNOSIM_ALLOWED_WS_ORIGINS` akzeptiert exakte Browser-Origin-Werte aus Schema,
Host und Port. Der Standard-HTTPS-Port 443 wird ohne Port geschrieben;
alternative Ports müssen explizit eingetragen werden, zum Beispiel
`https://unosim.vbox` und `https://unosim.vbox:8443`. Wildcards oder bloße
Hostname-Suffixe sind keine Origin-Allowlist.

### Beispiel: Nginx ohne Benutzeranmeldung

Diese Konfiguration entspricht der des Ubuntu/VBox-Installers. Sie leitet
HTTP und WebSocket an das Backend weiter und vergibt die Identität anhand der
Client-IP. `unosim.example.edu` und die Zertifikatspfade sind anzupassen.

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

        # Secret in einer Datei mit Rechten 0600 halten, nicht im Site-File:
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

`proxy_set_header` überschreibt gleichnamige Header des Clients. Läuft Nginx auf
demselben Host wie Compose, gilt `UNOSIM_TRUSTED_PROXY=172.31.253.1/32`, und
`UNOSIM_ALLOWED_WS_ORIGINS` ist `https://unosim.example.edu`. Mit
Benutzeranmeldung setzt das Gateway `X-UnoSim-Subject` stattdessen aus dem
angemeldeten Konto; ein Beispiel mit HTTP Basic Auth steht in
[INSTALL_UBUNTU_VBOX.md](INSTALL_UBUNTU_VBOX.md#optional-anmeldung-am-gateway).

Der ursprüngliche Vertrag steht in
[`adr/0001-authentication-and-gateway-contract.md`](adr/0001-authentication-and-gateway-contract.md);
die aktuelle Entscheidung zur optionalen Benutzeranmeldung steht in
[`adr/0008-optional-gateway-authentication.md`](adr/0008-optional-gateway-authentication.md).

## Docker-Sandbox-Vertrag

- Ein kurzlebiger Container pro aktiver Simulation.
- Read-only Root-Filesystem, Capability-Drop, `no-new-privileges`, PID-, CPU-
  und Memory-Limits.
- Kein host-nativer Fallback bei Docker- oder Imagefehlern.
- Der Docker-Socket ist nur für den UnoSim-Server verfügbar.
- Temporäre Build-Pfade werden unter `UNOSIM_SHARED_TEMP_DIR` am identischen
  Host- und Containerpfad gemountet.
- Jeder Compile entfernt sein Build-Verzeichnis danach selbst; das HEX bleibt
  in den Caches unter `storage/`. Der Server entfernt minütlich, was älter als
  5 Minuten ist: Sketch-Verzeichnisse beendeter Läufe (`unosim-temp/*.cleanup`)
  und liegengebliebene Compile-Build-Verzeichnisse
  (`unosim-worker-build/worker_*/build-output/*`).
- Jeder Sandbox-Container trägt das Label `unosim.owner`: mit
  `UNOSIM_INSTANCE_ID` den Wert `instance.<id>` (Compose setzt
  `unosim-server`), sonst `<host>:<pid>`. Beim Start und am Ende eines
  geordneten Shutdowns entfernt der Server die Container dieses Owners, auch
  nach Absturz oder Redeploy mit neuem Backend-Container. Gleichzeitig laufende
  Backends auf demselben Docker-Host brauchen verschiedene IDs.
- Jede laufende Sandbox endet spätestens nach `SANDBOX_MAX_LIFETIME_SECONDS`
  (Standard 7200 s Wanduhrzeit), auch wenn das Backend nicht mehr läuft.
  `docker pause` friert auch diesen Timer ein; pausierte Läufe begrenzt
  deshalb das Backend: Ein Lauf darf insgesamt höchstens
  `SIMULATION_MAX_PAUSED_SECONDS` (Standard 600 s, stets kleiner als die harte
  Lebensdauer) pausiert sein, danach wird er beendet und gibt Runner, Admission
  und Container frei.

Auf macOS muss der Projektpfad in Docker Desktop für File Sharing freigegeben
sein.

## Compile-Sandbox

- Jeder Compile (`POST /api/compile` und Worker-Pool) läuft in einem eigenen,
  kurzlebigen Container von `COMPILE_SANDBOX_IMAGE`
  (`unosim-compile-sandbox:latest`, gebaut aus `Dockerfile.compile-sandbox`).
  Das Server-Image enthält keinen Compiler.
- Fehlt das Image, startet das Backend im Docker-Profil nicht; die Meldung
  nennt den Build-Befehl.
- Grenzen je Container: `COMPILE_SANDBOX_MEMORY_MB` (512),
  `COMPILE_SANDBOX_CPU_LIMIT` (1), `COMPILE_SANDBOX_PIDS_LIMIT` (128), 256 MiB
  tmpfs, 60 s Zeitlimit. Wie viele Compile-Container gleichzeitig laufen,
  begrenzt der Worker-Pool (`WORKER_COUNT`, höchstens 8), im Fallback ohne
  Pool `COMPILE_MAX_CONCURRENT`. Dazu kommen kurze Toolchain-Abfragen für die
  Build-Identität (drei Container je Worker, höchstens alle 5 Minuten).
- Der Sketch liegt unter `UNOSIM_SHARED_TEMP_DIR` und wird read-only
  eingehängt. Der Container hat kein Netz und keinen Docker-Socket und schreibt
  nichts auf den Host.
- Compile-Container heißen `unosim-compile-<uuid>` und tragen dasselbe
  `unosim.owner`-Label wie die Simulations-Sandboxes; die Aufräumroutine beim
  Start erfasst sie. `./check-leaks.sh` meldet Compile-Container, die gestoppt
  sind oder seit Minuten laufen (`--cleanup` entfernt sie).

Einzelheiten zur Isolation: [SECURITY.md](SECURITY.md), Abschnitt „Compile
boundary“.

## Browser-Emulation im Docker-Profil (Pilot)

Ohne weitere Einstellung bietet das Docker-Profil nur den Host-Mock und den
Uno an. Für eine Pilot-Instanz mit Emulation im Browser als Standard in `.env`
setzen und das Backend neu erstellen (`docker compose up -d`):

```text
UNOSIM_RUNTIME_BACKENDS=browser,host-mock
UNOSIM_DEFAULT_RUNTIME=browser
```

Dann bietet der Server zusätzlich Nano, Mega 2560 und ATtiny85 an (Status `preview`),
und `POST /api/compile` liefert das Flash-Abbild (`artifact`) aus der
Compile-Sandbox; der Sketch läuft im Browser des Nutzers und belastet den
Server nicht. „Legacy“ (Host-Mock) bleibt für den Uno wählbar.
`UNOSIM_BOARDS` und `UNOSIM_DEFAULT_BOARD` schränken die Boards ein bzw. legen
das Standard-Board fest; leere Einträge gelten als nicht gesetzt.

Zurück zum Host-Mock ohne neues Image: `UNOSIM_DEFAULT_RUNTIME=host-mock`
(Emulation bleibt wählbar) oder `UNOSIM_RUNTIME_BACKENDS=host-mock` (nur
Host-Mock und Uno), dann `docker compose up -d`.

## Relevante Runtime-Variablen

### Pflichtwerte

Diese Werte hängen von der Installation und dem vorgeschalteten Gateway ab:

| Variable | Zweck |
|---|---|
| `DOCKER_GID` | numerische Gruppe des Docker-Sockets |
| `UNOSIM_GATEWAY_SECRET` | gemeinsames Gateway-Secret, mindestens 32 Zeichen |
| `UNOSIM_TRUSTED_PROXY` | IP oder CIDR für Express-Proxy-Trust; keine Quell-IP-ACL |
| `UNOSIM_ALLOWED_WS_ORIGINS` | exakte Browser-Origin-Allowlist |

`docker-compose.yml` setzt `NODE_ENV=production`,
`UNOSIM_SERVER_MODE=docker`, `DOCKER_HOST`, das Sandbox-Image und den
gemeinsamen Temp-Pfad bereits passend für den Docker-Betrieb.

### Optionale Kapazitätswerte

Die Compose-Datei enthält sinnvolle Standardwerte. Eine normale Installation
muss diese Werte nicht ändern. Für größere Installationen können sie über
`.env` angepasst werden.

| Variable | Zweck |
|---|---|
| `WORKER_COUNT` | Anzahl paralleler Compile-Worker für `/api/compile`; höchstens 8 werden gestartet (ein höherer Wert wird beim Start als Warnung gemeldet) |
| `UNOSIM_RUNTIME_BACKENDS` | angebotene Laufzeiten: `host-mock` (Standard im Docker-Profil) und `browser` (Emulation im Browser, Flash-Abbild aus der Compile-Sandbox); ohne `host-mock` startet kein Sandbox-Runner-Pool |
| `COMPILE_SANDBOX_IMAGE` | Image der Compile-Sandbox, Standard `unosim-compile-sandbox:latest`; jeder Compile läuft in einem eigenen Container. Fehlt das Image, startet das Backend nicht |
| `COMPILE_SANDBOX_MEMORY_MB`, `COMPILE_SANDBOX_CPU_LIMIT`, `COMPILE_SANDBOX_PIDS_LIMIT` | Grenzen je Compile-Container; Standard `512`, `1`, `128` (Spike P0.2) |
| `UNOSIM_DEFAULT_RUNTIME`, `UNOSIM_BOARDS`, `UNOSIM_DEFAULT_BOARD` | Vorauswahl der Laufzeit, angebotene Boards und Standard-Board (`uno`); siehe [INSTALL_LOCAL](INSTALL_LOCAL.md) |
| `COMPILE_MAX_CONCURRENT` | Obergrenze gleichzeitiger Compiles im Hauptprozess (lokaler Modus und Fallback bei ausgefallenem Worker-Pool) |
| `SIMULATION_MAX_CONCURRENT` | maximale Zahl gleichzeitig aktiver Simulationen; Standard in Compose `200` |
| `SANDBOX_START_MAX_CONCURRENT` | maximale Zahl paralleler Docker-Sandbox-Starts; Standard `8` |
| `SANDBOX_START_SLOT_TIMEOUT_MS` | maximale Wartezeit eines zugelassenen Starts auf einen Sandbox-Startplatz; Standard `30000` ms |
| `DOCKER_CONTROL_TIMEOUT_MS` | Timeout für kurze Docker-Verfügbarkeits- und Steuerbefehle wie `docker info`; Standard `2000` ms |
| `SIMULATION_ADMISSION_MAX` | maximale Zahl zugelassener aktiver und wartender Anforderungen |
| `SIMULATION_QUEUE_TIMEOUT_MS` | Wartezeit einer zugelassenen Anforderung auf eine Simulationskapazität; Standard `60000` ms (Anwendungsstandard) |
| `SANDBOX_MEMORY_MB` | Memory-Limit pro Sandbox |
| `SANDBOX_CPU_LIMIT` | CPU-Limit pro Sandbox |
| `UNOSIM_GITHUB_TOKEN` | optionaler Read-only-Token nur für `api.github.com` (Ref-Auflösung der Kursinhalte); ohne Token gilt das GitHub-Limit von 60 Abfragen pro Stunde und Server-IP |
| `UNOSIM_LOG_MAX_SIZE`, `UNOSIM_LOG_MAX_FILE` | Rotation des Backend-Logs (Docker `json-file`); Standard `10m` je Datei und `5` Dateien |
| `SIMULATION_MAX_PAUSED_SECONDS` | maximale Gesamtpausenzeit eines Simulationslaufs; danach wird er beendet und gibt seine Kapazität frei; Standard `600`, muss kleiner als `SANDBOX_MAX_LIFETIME_SECONDS` sein |
| `WS_HEARTBEAT_INTERVAL_MS` | Ping-Intervall der WebSocket-Verbindungen; eine Verbindung ohne Antwort auf den vorherigen Ping wird getrennt und gibt ihre Simulation frei; Standard `30000` ms |
| `LOG_LEVEL` | Detailgrad des Backend-Logs: `NONE`, `ERROR`, `WARN`, `INFO` oder `DEBUG`; Standard `INFO` (im Test `WARN`). `DEBUG` gibt Debug-Zeilen sofort aus, auch in Produktion; Verbindungsauf- und -abbau erscheinen nur dort |
| `WS_MAX_CONNECTIONS_PER_SUBJECT`, `WS_MAX_CONNECTIONS`, `WS_CONNECT_RATE_PER_MINUTE` | Grenzen für WebSocket-Verbindungen: offene Verbindungen je Subjekt (Standard `8`, 1–1000), offene Verbindungen insgesamt (Standard `1000`, 1–100000) und neue Verbindungen je Subjekt und Minute (Standard `30`, 1–10000). Eine Verbindung über der Grenze wird mit HTTP 429 abgelehnt. Das Subjekt kommt vom Gateway (`X-UnoSim-Subject`); im Referenz-Gateway ist es die Client-Adresse, hinter einem gemeinsamen NAT teilen sich Lernende also ein Subjekt |
| `SIMULATOR_ALLOWED_PARENT_ORIGINS` | Seiten, die UnoSim in einem iframe einbetten dürfen (CSP `frame-ancestors`), kommagetrennt; Standard in Produktion `'self'`, d. h. nur die eigene Origin. Eine gesetzte Liste ersetzt den Standard, `'self'` muss dann mit aufgeführt werden, z. B. `'self',https://moodle.example`; siehe [EXTERNAL_API](EXTERNAL_API.md) |

Wie viele Simulationen gleichzeitig laufen, begrenzen zwei Werte gemeinsam:

- `SIMULATION_MAX_CONCURRENT` begrenzt die gleichzeitig laufenden Simulationen
  auf dem Server. Die Anwendung setzt standardmäßig `5`; `docker-compose.yml`
  verwendet `200`, sofern `.env` keinen Wert setzt.
- `SIMULATION_ADMISSION_MAX` begrenzt laufende **und** wartende Simulationen
  zusammen. Der Standard ist `25`.

Es gilt der kleinere der beiden Werte. Mit der Compose-Datei laufen ohne
weitere Einstellung also höchstens 25 Simulationen gleichzeitig. Der
Ubuntu/VBox-Installer setzt `SIMULATION_ADMISSION_MAX=40`; dieser Wert ist auf
der Referenz-VM (8 vCPU, 11 GiB RAM, kein Swap) für Klassen mit etwa 30
Lernenden gemessen (siehe [CAPACITY_MODEL.md](CAPACITY_MODEL.md)). Auf anderer
Hardware vor einer Übernahme neu messen.

Ist der Compile-Worker-Pool ausgelastet (500 wartende Compiles oder 30 s
Wartezeit), antwortet `/api/compile` mit `503` und `SYSTEM_BUSY`.

Für größere Installationen sollte vor einer manuellen Erhöhung der
Kapazitätswerte die Host-Kalibrierung ausgeführt werden. Sie läuft direkt auf
dem Host im Repository-Checkout und startet ein eigenes Test-Backend aus dem
Quellcode; dieses liefert den gebauten Client aus `dist/public` aus. Das
Server-Image `unosim-server` wird dafür nicht benötigt.

```bash
npm ci
npm run build
npm run build:sandbox
npm run capacity:calibrate -- --expected-users 200
```

`npm run build:sandbox` baut dieselben beiden Images wie die Befehle
`docker build -f Dockerfile.sandbox …` und
`docker build -f Dockerfile.compile-sandbox …` oben; das Test-Backend im
Docker-Profil braucht beide. Fehlt der
gebaute Client (`dist/public/index.html`), bricht die Kalibrierung vor allen
Docker- und Lastmessungen mit dem Hinweis ab, `npm run build` auszuführen. Sie
baut die Anwendung nicht selbst.

Die Ergebnisse sind host-spezifisch und hängen unter anderem von Docker,
Sandbox-CPU-/Memory-Limits und dem tatsächlichen Workload ab. `capacity.env`
ist nur ein Review-Vorschlag; fehlende Werte müssen geprüft und ausdrücklich
aufgelöst werden. Die Kalibrierung ändert keine Produktionskonfiguration
automatisch.

Übernommene `capacity.env`-Werte wirken erst, wenn sie in `.env` stehen und
`docker compose up -d` den Backend-Container neu erzeugt hat; Compose reicht
alle sieben Variablen der Datei an das Backend durch. Danach zeigt
`/api/status` unter `capacity` die tatsächlich wirksamen Werte, z. B.
`queue.timeoutMs`. Die technische Referenz mit Messphasen, Timeout-Grenzen und
Akzeptanzkriterien steht in
[`CAPACITY_MODEL.md`](CAPACITY_MODEL.md).

### Kursinhalte und Tutor

| Variable | Standard (Compose) | Zweck |
|---|---|---|
| `UNOSIM_EXAMPLES_SOURCE` | `ttbombadil/unosim-examples` | öffentliches GitHub-Repository mit Beispielen und Tutor-Inhalten; leer = nur eingebaute Beispiele |
| `UNOSIM_EXAMPLES_REF` | `main` | Branch, Tag oder Commit; der Server löst ihn zu einem Commit auf |
| `UNOSIM_EXAMPLES_ALLOWED_HOSTS` | `api.github.com,raw.githubusercontent.com` | erlaubte Ziele für ausgehende Abrufe |
| `UNOSIM_EXAMPLES_REFRESH_MS` | `300000` | Abstand zwischen zwei Prüfungen auf einen neuen Stand |
| `UNOSIM_GITHUB_TOKEN` | leer | siehe oben |
| `UNOSIM_LLM_BASE_URL` | `https://chat.kiconnect.nrw/api/v1` | OpenAI-kompatibler Endpunkt für den Tutor |
| `UNOSIM_LLM_TIMEOUT_MS` | `30000` | maximale Dauer eines Tutor-Aufrufs |
| `UNOSIM_TUTOR_DIAGNOSTICS_ENABLED` | `false` in Produktion/Tests, `true` in Entwicklung | erlaubt begrenzte Tutor-Metadaten im Debug-Tab; zusätzlich muss der Nutzer den Debug-Modus aktivieren; keine Rohdialoge oder Zugangsdaten |
| `UNOSIM_TUTOR_AUTO_MODELS` | `openai-gpt5.5` | exakte Modell-IDs, die **Automatic** verwenden darf, in dieser Reihenfolge; leer = **Automatic** aus, nur manuelle Wahl |
| `TUTOR_RATE_LIMIT_MAX_REQUESTS` | `20` | Tutor-Anfragen pro Identität und Fenster |
| `TUTOR_RATE_LIMIT_WINDOW_MS` | `60000` | Fenster für das Tutor-Limit |
| `TUTOR_SESSION_TTL_MS` | `3600000` | Leerlaufzeit, nach der eine Tutor-Sitzung abläuft; jede Nutzung verlängert sie |
| `TUTOR_SESSION_MAX_AGE_MS` | `28800000` | absolute Obergrenze der Lebensdauer einer Tutor-Sitzung, auch bei laufender Nutzung; nicht kleiner als `TUTOR_SESSION_TTL_MS` |
| `TUTOR_SESSION_MAX_PER_SUBJECT` | `5` | gleichzeitige Tutor-Sitzungen pro Identität |

Für **Automatic** nimmt der Server das erste Modell aus
`UNOSIM_TUTOR_AUTO_MODELS`, das KI:connect gerade anbietet, und nur Modelle
aus dieser Liste: Fehlen alle, fällt **Automatic** nicht auf ein anderes Modell
zurück, sondern meldet, dass ein Modell manuell zu wählen ist. Eine manuelle
Modellwahl der Person hat Vorrang. Ein Embedding-, Reranking- oder
Sprachmodell in der Liste oder ein ungültiger Eintrag verhindert den Start.

Nehmen Sie ein Modell nur auf, wenn es den fachlichen Live-Vergleich besteht
(LearningQuestions TUT-07). Im Vergleich vom 07.11.2026 mit festen Modellen
(ein IT06.4-Verlauf, je 3 Stichproben) bestand nur `openai-gpt5.5`:
vollständig, auch Fragen mit eigener Annahme roh richtig bewertet, im Median
5,6 s je Antwort. `openai-gpt5.4-mini` (1,5 s) und
`mistralai-mistral-small-4-119b-2603` (1,0 s) bewerteten solche Fragen roh
falsch; richtig bewertet wurde nur dank einer hinterlegten Musterantwort.
`openai-gpt-oss-120b` brach öfter ab. Der Nachweis gilt für diesen Fall, nicht
für die ganze Breite des Kurses.

Der Tutor sendet die Temperatur 0,2; `openai-gpt5.5` akzeptiert nur 1 und
erhält über ein festes Modellprofil im Server diesen Wert, auch wenn
**Automatic** es wählt.

Der Tutor unterstützt derzeit nur KI:connect.nrw. Er braucht serverseitig
keinen Schlüssel: Jede Person trägt ihren persönlichen KI:connect-Key im
Browser ein (siehe [USER_GUIDE.md](USER_GUIDE.md#der-tutor)). Ein
serverseitiger Schlüssel oder ein anderer Anbieter ist nicht vorgesehen;
`UNOSIM_LLM_BASE_URL` auf einen anderen OpenAI-kompatiblen Endpunkt zu setzen
ist weder getestet noch unterstützt. Die Verallgemeinerung ist
[Issue #243](https://github.com/MoDevIO/UnoSim/issues/243). Ist GitHub nicht erreichbar,
antwortet der Tutor ohne Kursinhalt als freier Tutor.

Frühere Topologie- und Kompatibilitätsschalter werden beim Start abgelehnt:
`UNOSIM_SIMULATION_MODE`, `UNOSIM_TRUST_MODE`, `FORCE_DOCKER` und
`UNOSIM_ALLOW_INSECURE_PRODUCTION_LOCAL`.

## Weitere Konfigurationsvariablen

Alle Werte stammen aus `server/config.ts` und `server/runtime-settings.ts`; ein Wert
außerhalb des Bereichs verhindert den Start. Der Test `tests/scripts/config-docs.test.mjs`
(`npm run test:docs`) stellt sicher, dass jede dort gelesene Variable in dieser Anleitung steht.

### Prozess und Pfade

| Variable | Standard | Zweck |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `production` oder `test`; Compose setzt `production` |
| `PORT` | `3000` | Port des Backends (1–65535) |
| `UNOSIM_LISTEN_HOST` | Loopback im lokalen Profil | Adresse, an die das Backend bindet; im lokalen Profil nur numerische Loopback-Adressen |
| `UNOSIM_UNSAFE_ALLOW_EXTERNAL_LOCAL_BIND` | `false` | erlaubt im lokalen Profil externe Clients; nicht für Betrieb gedacht (siehe [SECURITY](SECURITY.md)) |
| `DOCKER_SANDBOX_IMAGE` | `unosim-sandbox:latest` | Image der Simulations-Sandbox |
| `ARDUINO_CACHE_DIR` | `server/arduino-cache` | Cache der Arduino-Toolchain |
| `BUILD_CACHE_DIR` | `storage/cache` | Cache der Build-Artefakte |
| `BUILD_CACHE_MAX_BYTES` | 2 GiB | Obergrenze des Build-Caches (Byte, ab 1) |
| `UNOSIM_LIBRARIES_DIR` | `storage/libraries` | Pakete der Projektbibliotheken für lokale Compiles |
| `SANDBOX_POOL_IDLE_TIMEOUT_MS` | `120000` | Leerlaufzeit, nach der ein Sandbox-Runner beendet wird (1–86400000) |

### Rate-Limits je Identität

| Variable | Standard | Bereich | Zweck |
|---|---|---|---|
| `COMPILE_RATE_LIMIT_WINDOW_MS` | `60000` | 1–86400000 | Fenster für Compile-Anfragen |
| `COMPILE_RATE_LIMIT_MAX_REQUESTS` | `10` | 1–10000 | Compile-Anfragen je Identität und Fenster |
| `COMPILE_RATE_LIMIT_BLOCK_DURATION_MS` | `10000` | 1–86400000 | Sperrdauer nach Überschreitung |
| `SIMULATION_START_RATE_LIMIT_WINDOW_MS` | `2000` | 1–86400000 | Fenster für Simulationsstarts |
| `SIMULATION_START_RATE_LIMIT_MAX_REQUESTS` | `1` | 1–10000 | Starts je Identität und Fenster |
| `SIMULATION_START_RATE_LIMIT_BLOCK_DURATION_MS` | `5000` | 1–86400000 | Sperrdauer nach Überschreitung |
| `TUTOR_RATE_LIMIT_BLOCK_DURATION_MS` | `30000` | 1000–86400000 | Sperrdauer nach Überschreitung des Tutor-Limits |

### Tutor-Sitzungen

| Variable | Standard | Bereich | Zweck |
|---|---|---|---|
| `TUTOR_SESSION_MAX_SESSIONS` | `1000` | 10–10000 | gleichzeitige Tutor-Sitzungen insgesamt |
| `TUTOR_SESSION_MAX_PINNED_CONTENT_BYTES` | 64 MiB | 1–512 MiB | Speicher für die festgehaltenen Kursinhalte aller Sitzungen; mindestens `UNOSIM_EXAMPLES_MAX_TOTAL_BYTES` |

### Grenzen für Beispiele und Kursinhalte

Diese Werte begrenzen, was der Server von der Beispiel-Quelle lädt und wie oft.

| Variable | Standard | Bereich | Zweck |
|---|---|---|---|
| `UNOSIM_EXAMPLES_TIMEOUT_MS` | `5000` | 100–120000 | Zeitlimit je Abruf |
| `UNOSIM_EXAMPLES_REFRESH_RETRY_MS` | `30000` | 1000 bis `UNOSIM_EXAMPLES_REFRESH_MS` | Abstand eines erneuten Versuchs nach einem Fehler |
| `UNOSIM_EXAMPLES_MAX_FILES` | `100` | 1–10000 | Dateien je Beispielstand |
| `UNOSIM_EXAMPLES_MAX_FILE_BYTES` | 128 KiB | 1–10 MiB | Größe einer Datei |
| `UNOSIM_EXAMPLES_MAX_TOTAL_BYTES` | 1 MiB | 1–100 MiB | Gesamtgröße eines Beispielstands |
| `UNOSIM_EXAMPLES_MAX_SOURCES` | `32` | 1–256 | gleichzeitig bekannte Quellen |
| `UNOSIM_EXAMPLES_MAX_CONCURRENT_LOADS` | `4` | 1–16 | gleichzeitige Ladevorgänge |
| `UNOSIM_EXAMPLES_MAX_LOAD_QUEUE` | `32` | 0–128 | wartende Ladevorgänge |
| `UNOSIM_EXAMPLES_GLOBAL_LOAD_STARTS_PER_MINUTE` | `20` | 1–120 | neue Ladevorgänge je Minute, serverweit |
| `UNOSIM_EXAMPLES_MAX_FILE_FETCH_CONCURRENCY` | `8` | 1–16 | parallele Dateiabrufe je Ladevorgang |
| `UNOSIM_EXAMPLES_MAX_OUTBOUND_FETCHES` | `16` | 1–64 | ausgehende Abrufe insgesamt |
| `UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_ENTRIES` | `64` | 1–512 | Einträge des Snapshot-Caches |
| `UNOSIM_EXAMPLES_SNAPSHOT_CACHE_MAX_BYTES` | 64 MiB | 1–512 MiB | Größe des Snapshot-Caches |
| `UNOSIM_EXAMPLES_VALIDATE_RATE_LIMIT_MAX_REQUESTS` | `5` | 1–30 | Prüfanfragen je Identität und Fenster |
| `UNOSIM_EXAMPLES_OVERRIDE_RATE_LIMIT_MAX_REQUESTS` | `60` | 10–600 | Anfragen einer abweichenden Quelle je Identität und Fenster |

## Testprofil ohne Gateway

Für automatisierte Docker-Integrationstests darf ausschließlich diese
Kombination verwendet werden:

```bash
NODE_ENV=test \
UNOSIM_SERVER_MODE=docker \
UNOSIM_DOCKER_TEST_BYPASS_GATEWAY=1 \
npm run test:docker
```

Der Bypass ist außerhalb von `NODE_ENV=test` und außerhalb des Docker-Profils
ungültig. Er ersetzt im isolierten Testprofil die Gateway-Identität und erlaubt
dort den persönlichen Tutor-Key auch über die interne HTTP-Verbindung; die
Simulationen bleiben echte Docker-Sandboxen. Er ist kein Deploymentmodus.

## Health, Readiness und Status

- `/api/health`: HTTP-Prozess erreichbar
- `/api/readiness`: alle angebotenen Laufzeiten bereit; mit `host-mock` heißt
  das: Docker-Runner-Pool initialisiert und Sandbox verfügbar. Die
  Compile-Sandbox prüft das Backend schon beim Start.
- `/api/status`: Runner, Compile-Slots, Worker, WebSockets, Admission und
  Prozessmetriken; im Docker-Profil nur mit gültiger Gateway-Identität

Eine Instanz darf erst nach erfolgreicher Readiness Traffic erhalten.

## Datenschutz und Datenflüsse

Dieser Abschnitt beschreibt, welche Daten UnoSim verarbeitet und wohin sie
gehen. Er ersetzt keine datenschutzrechtliche Bewertung. Ob die Einrichtung den
Tutor und KI:connect.nrw freigibt, entscheidet der Betreiber (siehe
[SSOT LearningQuestions](../ssot/ssot_function_definition_LearningQuestions.md)).

**Tutor und KI:connect.nrw.** Für Fragen, Rückmeldungen und Hilfen sendet der
Browser den aktuellen Sketch und, je nach Aktion, den bisherigen Dialog sowie die
Antwort oder Nachfrage an den UnoSim-Server, der sie an den Anbieter weiterreicht. Das Ziel ist
`UNOSIM_LLM_BASE_URL`, Standard `https://chat.kiconnect.nrw/api/v1`. Der
persönliche API-Key liegt im Browser nur im Arbeitsspeicher der Seite (nicht im
`localStorage`), geht mit jeder Tutor-Anfrage im Anfragekörper an den Server und
wird dort als `Authorization: Bearer` an den Anbieter weitergegeben. Der Server
legt ihn in keinem Speicher ab. Die Oberfläche weist die Lernenden darauf hin,
dass der Sketch an den Anbieter übertragen wird.

**Was der Server hält.**

- Nur im Arbeitsspeicher, bis zum Neustart oder zum Ablauf:
  - der zuletzt kompilierte Sketch je Subject (höchstens 1000 Subjects);
  - das Compile-Ergebnis für 5 Minuten (Ergebnis-Cache);
  - die Tutor-Sitzungen: Lernstand, gestellte Frage und bisherige Nachfragen.
    Eine Sitzung läuft ohne Nutzung nach `TUTOR_SESSION_TTL_MS` ab (Standard
    eine Stunde) und spätestens nach `TUTOR_SESSION_MAX_AGE_MS` (Standard acht
    Stunden).
- Auf der Platte (`storage/`): kompilierte Abbilder und die Compiler-Ausgabe zu
  einem Sketch, benannt nach dem Sketch-Hash. Die Compiler-Ausgabe kann
  Meldungen enthalten, die Quelltextzeilen nennen. Der Quelltext liegt nur
  während eines Compiles in einem temporären Verzeichnis und wird danach
  gelöscht.
- UnoSim speichert keine Sketches, Tutor-Antworten oder Konten dauerhaft.

**Logs.** Das Backend-Log enthält je API-Aufruf eine Zeile mit Methode, Pfad,
Status und Dauer, aber weder Anfragekörper noch Header. Verbindungen der
Simulation nennen den Subject-Bezeichner. Im Referenz-Gateway dieser Anleitung
ist das `ip-` plus die Client-Adresse; dann stehen IP-Adressen im Log. Läufe
werden nur mit Länge und gekürztem SHA-256 des Sketches protokolliert (auf Stufe
`DEBUG`). Der Logger maskiert zusätzlich Zugangsdaten, E-Mail-Adressen und
Telefonnummern. Aufbewahrung und Rotation siehe `UNOSIM_LOG_MAX_SIZE` und
`UNOSIM_LOG_MAX_FILE`.

**Beispiele von GitHub.** Der Server, nicht der Browser, lädt Beispiele und
Tutor-Inhalte von `UNOSIM_EXAMPLES_SOURCE` (Standard in Compose
`ttbombadil/unosim-examples`) über `api.github.com` und
`raw.githubusercontent.com`. GitHub sieht daher die Adresse des Servers, nicht
die der Lernenden. Mit `UNOSIM_EXAMPLES_SOURCE=` und `UNOSIM_EXAMPLES_REF=` (beide
leer) bleiben nur die eingebauten Beispiele.

**Browser-Speicher.** Der Browser hält im `localStorage` nur Einstellungen:
`unoBoardColor`, `unoDebugMode`, `unoExperimentalWorkspaceColumns`,
`unoExperimentalWorkspaceLayout`, `unoExternalExamplesSelection`, `unoFontScale`,
`unoPinMonitorVisible`, `unoSelectedBoard`, `unoSerialLineEnding`,
`unoShowCompileOutput`, `unoSimulationEngine`, `unoToastDuration`,
`unoTutorAspectPlanning`, `unoTutorConfiguredDifficulty` und `unoTutorLanguage`.
Sketches, Tutor-Antworten und der API-Key stehen nicht darunter.

**Cookies.** Im lokalen Profil setzt der Server das Cookie
`unosim_local_session` (signiert, `HttpOnly`, `SameSite=Strict`, 24 Stunden). Im
Docker-Profil setzt das Backend selbst keine Cookies; die Identität kommt vom
Gateway, und ein Gateway kann eigene Cookies setzen.

## Datensicherung

UnoSim speichert keine Nutzerdaten auf dem Server: Sketches existieren nur im Browser
und werden dort über **File → Save All Files** gesichert, Tutor-Sitzungen
liegen im Arbeitsspeicher des Backends. `storage/`, `temp/` und
`server/arduino-cache/` enthalten nur Caches und Zwischenstände, die nach einem
Verlust neu entstehen.

Zu sichern sind:

- die `.env` bzw. die Umgebungswerte, vor allem `UNOSIM_GATEWAY_SECRET`
  (vertraulich ablegen),
- die Gateway-Konfiguration samt TLS-Zertifikat und -Schlüssel,
- der eingesetzte Source-Stand (Commit oder Image-Tag) für ein Rollback.

## Update und Rollback

1. Images aus dem vorgesehenen Commit bauen und taggen.
2. `npm run test:docker` und die Release-Gates ausführen.
3. Neue Instanz starten und Health/Readiness prüfen.
4. Gateway-Traffic umschalten.
5. Bei Fehlern auf das vorherige unveränderte Image-Tag zurückrollen.

Ein Rollback von V2 auf das V1-Image (v1.0.1) braucht keine Änderung an
`.env` oder `storage/`: V1 ignoriert die neuen Variablen und die neuen
Cache-Dateien (`*.artifact.json`); umgekehrt baut V2 Einträge ohne diese
Datei neu (geprüft am 23.10.2026). Nach dem Rollback laufen alle Sketches im
Host-Mock, Nano, Mega 2560 und ATtiny85 sind nicht mehr wählbar.

Die vollständigen Gates stehen in [`RELEASE_RUNBOOK.md`](RELEASE_RUNBOOK.md).

### Diagnose: Beispiele und GitHub-Commit-Auflösung

Die Ref-Auflösung fordert mit `Accept: application/vnd.github.sha` nur den
Commit-SHA an (eigenes Antwortlimit: 256 Bytes). Große Commit-Diffs beeinflussen
diesen Abruf nicht. `UNOSIM_EXAMPLES_MAX_MANIFEST_BYTES` begrenzt das eigentliche
Manifest, standardmäßig auf 262.144 Bytes. Eine nur wegen großer Commit-Antworten
gesetzte Erhöhung dieser Einstellung kann nach diesem Update entfernt werden;
eine für tatsächlich größere Manifeste benötigte Einstellung bleibt bestehen.
Konfigurationsänderungen erfordern einen Serverneustart bzw. die Neuerzeugung
des Backend-Containers. Bei Quellfehlern die sichere `resolve-ref`-Diagnose im
Backend-Log und die Erreichbarkeit von GitHub prüfen.

Der Diagnoseabruf `GET /api/examples/builtin/catalog` muss bei erreichbarem
Backend auch dann erfolgreich sein, wenn `/api/examples` wegen der externen
Quelle fehlschlägt. Er liest `public/examples` und akzeptiert keine Query-Parameter.
Das Menü lädt beide Gruppen getrennt und bietet bei Fehlern **Retry** an.
Das Hinzufügen eines Beispiel-Repositories zum IDE-Workspace stellt die Quelle
des laufenden Servers nicht um; maßgeblich bleiben Serverkonfiguration und
validierter Browser-Override.
