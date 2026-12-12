# UnoSim on Ubuntu Desktop in the LAN

This guide sets up an existing UnoSim working copy as a Docker server on Ubuntu
Desktop. Nginx provides HTTPS and the required UnoSim gateway headers. The
default configuration requires no sign-in: it assigns the UnoSim identity based
on the client IP observed by Nginx.

A gateway remains required in Docker operation; user sign-in at the gateway is
optional. Sign-in is deliberately not enabled in this installation script. The
default configuration is intended for a trusted private LAN and should not be
exposed to the internet unprotected.

## Quick Procedure

1. In VirtualBox, set the network adapter to **Bridged Adapter** and read the
   LAN IPv4 address in Ubuntu with `ip -br address show scope global`.
2. Install Git and clone UnoSim to `/opt/unosim`.
3. In the checkout, run `./scripts/install-ubuntu-vbox.sh --lan-ip <LAN-IP>`.
4. On the client, resolve `unosim.vbox` through router DNS or the hosts file,
   import the certificate `/etc/nginx/unosim-tls/unosim-lan.crt` and open
   `https://unosim.vbox/`.
5. Check readiness with `curl` and run the blink sketch at the end of this
   guide.

The sections below describe the steps in detail. The script sets up the server;
router DNS, client certificate and client firewall remain separate steps.

## Prerequisites

- Ubuntu Desktop with `systemd`, `apt` and an active network connection.
- Administrator rights via `sudo`.

## Preparing Ubuntu and VirtualBox

### Creating the Working Copy under `/opt/unosim`

A bare Ubuntu installation may lack Git. Install it and clone UnoSim to
`/opt/unosim` as a normal user:

```bash
sudo apt update
sudo apt install -y git
sudo install -d -o "$USER" -g "$(id -gn)" -m 755 /opt/unosim
git clone https://github.com/MoDevIO/UnoSim.git /opt/unosim
cd /opt/unosim
```

Do not run `git clone` with `sudo`. This way the working copy and the later
`.env` file belong to the normal Ubuntu user. If you already have a suitable
working copy, change to its directory instead.

### Setting Up the VM's LAN Network

VirtualBox often uses NAT at first. An address such as `10.0.2.15` normally
gives the VM outgoing network access but does not make the UnoSim server
directly reachable for other devices in the LAN. Shut the VM down and, in the
VM settings under **Network**, change the adapter to **Bridged Adapter**. Select
the host's physical Wi-Fi or Ethernet card and enable **Cable Connected**.
Alternatively, you can add a second adapter as a bridged adapter and keep NAT
for internet access.

Restart Ubuntu and show the global IPv4 addresses:

```bash
ip -br address show scope global
```

Choose the IPv4 address from the LAN, for example `192.168.178.82/23`, not the
typical NAT address `10.0.2.15` and not a Docker bridge address. The script
explicitly requires the address but cannot detect whether a normal interface
specified by the user is attached via NAT or a bridge. Then reserve the LAN IP
in the router for the VM's MAC address so that it stays stable.

## Installation

Change to the UnoSim working copy and pass the LAN IP determined earlier.
Example with `/opt/unosim`:

```bash
cd /opt/unosim
./scripts/install-ubuntu-vbox.sh --lan-ip 192.168.178.82
```

Replace `192.168.178.82` with the IPv4 address of your VM. The script checks
that it is configured on this machine. It installs Docker Engine, Compose v2,
Buildx, Nginx, OpenSSL and curl, creates the local configuration files, builds
the sandbox and the compile sandbox, and starts the UnoSim backend service.
If an `.env` file, a UnoSim Nginx site, the gateway secret snippet or a TLS
target already exists, the script aborts so that nothing is overwritten. If
`sites-enabled/default` points to `sites-available/default`, the script
disables only this symlink; the configuration file itself is kept. A
non-standard symlink at this location causes an abort.

The script binds the backend to `127.0.0.1:3000`. LAN clients reach it through
Nginx on TCP port 443. The alternative HTTPS port 8443 also remains active.

After the installation, the runtime directories `server/arduino-cache`, `temp`
and `storage` belong to the container UID/GID 1000 (`scripts/prepare-runtime-dirs.sh`,
mode `0750`). This is independent of the UID of the installing user; the
backend container does not run as root.

The script adds the user to the `docker` group. The change takes effect after
the next logout and login. Until then the script uses `sudo` for Docker
commands; you do not need to install `newgrp`.

During the build, Docker shows many intermediate steps and package messages; a
long or colored output is not an error in itself. What matters is whether the
build aborts with `ERROR` and the script reports a failure. If the backend build
with cache fails, the script automatically repeats it once with `--no-cache`.
The first build takes a few minutes: in a VBox VM with Ubuntu 26.04.1 LTS on
ARM64, the sandbox build took about 34 seconds and the backend build about
130 seconds; download and VM performance change the duration. After the start,
the script waits for readiness both at the backend and through Nginx before it
reports the installation as successful.

### Rerunning the Backend Build After an Abort

If the automatic build without cache also fails, the `.env` created by the
script is kept. It contains the gateway secret and is required for Docker
Compose. In a VM test, the first build showed a Rollup error with
`Unexpected character '\0'` in a Monaco file. A fresh `npm ci` installation in
a Node container showed no NUL bytes there; a backend build without cache was
successful afterwards. This does not reliably establish the cause, which is why
the script shows the build error and tries the cache-free build once
automatically.

If this retry fails, you can run it manually after fixing the cause shown:

```bash
cd /opt/unosim
sudo docker compose --project-directory /opt/unosim build --no-cache unosim-backend
```

If the build succeeds, move the `.env` created by the failed run to a
root-protected location and start the installation script again. It then
generates a new gateway secret and performs the steps that are still missing:

```bash
sudo mv /opt/unosim/.env /root/unosim.env.failed-attempt.$$
cd /opt/unosim
./scripts/install-ubuntu-vbox.sh --lan-ip 192.168.178.82
```

Replace the IP with your LAN address. Never share the contents of the old or the
new `.env`. Use this repetition only if the abort happened during the backend
build, before the certificate and the Nginx site were created. If TLS or Nginx
files already exist, do not delete or move them; check the existing installation
state first.

## Hostname and URLs

For `unosim.vbox` to point to the VM address, there are two options:

- **Whole LAN:** Create a local DNS entry in the router:
  `unosim.vbox → <LAN-IP-of-the-VM>`.
- **A single client:** On that device, add the line
  `<LAN-IP-of-the-VM> unosim.vbox` to its hosts file. Example for macOS/Linux:

  ```text
  192.168.178.82 unosim.vbox
  ```

On macOS you can add the line like this, for example. Run it only once;
repeated execution creates duplicate entries:

```bash
printf '192.168.178.82 unosim.vbox\n' | sudo tee -a /etc/hosts
```

Then open one of the addresses:

- `https://unosim.vbox/` — default HTTPS port 443
- `https://unosim.vbox:8443/` — alternative HTTPS port

The script configures both ports on loopback as well as on the specified LAN
address. The IP URL is also possible if the certificate has been imported on the
client: `https://192.168.178.82/` or `https://192.168.178.82:8443/`.

## Trusting the Certificate on the Client

The script generates a self-signed certificate with the names `unosim.vbox`,
`localhost`, `127.0.0.1` and the specified LAN IP. The file is located on the VM
at:

```text
/etc/nginx/unosim-tls/unosim-lan.crt
```

Import this certificate on every client that is to use UnoSim without a browser
warning. Import only the certificate (`.crt`), never the private key (`.key`).

If you regenerate the certificate on the VM, for example after a change of the
name or the LAN IP, the previously imported certificate is outdated. Then
transfer and trust the new `.crt` file on every client again; where applicable,
remove the old certificate entry or an old browser exception there.

### macOS

After you have transferred the certificate file to the Mac:

```bash
sudo security add-trusted-cert -d -r trustRoot \
  -k /Library/Keychains/System.keychain \
  ~/Downloads/unosim-lan.crt
```

Then test the TLS check on the Mac without `-k`:

```bash
curl --fail --show-error https://unosim.vbox/api/readiness
```

The expected result is `{"status":"ready"}`. Safari uses the macOS system
keychain. Current Firefox versions can also automatically trust installed
system root certificates. In **Settings → Privacy & Security → Certificates**,
check whether the option **“Allow Firefox to automatically trust third-party
root certificates you install”** is enabled. In Firefox, remove an old security
exception for `unosim.vbox` if necessary and restart Firefox completely.
If Firefox keeps warning, additionally import the `.crt` via
**Manage Certificates → Authorities → Import** and allow it to identify
websites. Never import the private key. Mozilla describes the system setting in
the
[Firefox help](https://support.mozilla.org/en-US/kb/automatically-trust-third-party-certificates).

### Transferring the Certificate File Temporarily via SSH (Optional)

The installation script neither installs nor enables an SSH server. If you do
not copy the file by another secure route, you can install SSH temporarily and
switch it off again afterwards:

1. On the VM:

   ```bash
   sudo apt install -y openssh-server
   sudo systemctl enable --now ssh.socket
   sudo install -o "$USER" -g "$(id -gn)" -m 644 \
     /etc/nginx/unosim-tls/unosim-lan.crt "$HOME/unosim-lan.crt"
   ```

2. On the client (example macOS):

   ```bash
   scp user@192.168.178.82:/home/user/unosim-lan.crt \
     ~/Downloads/unosim-lan.crt
   ```

   Replace `user`, the IP address and the path with your values.

3. Once the transfer has finished, on the VM:

   ```bash
   sudo systemctl disable --now ssh.socket
   rm "$HOME/unosim-lan.crt"
   ```

   Afterwards you can import the certificate on the client as described above.
   If a password dialog for the SSH key or the user account appears, that is the
   SSH login, not UnoSim.

## Optional: Sign-In at the Gateway

The installation runs Nginx without user sign-in. If you want to put a password
prompt in front of access, you can add HTTP Basic Auth to Nginx afterwards. This
still requires HTTPS:

```bash
sudo apt install apache2-utils
if sudo test -e /etc/nginx/unosim.htpasswd; then
  sudo htpasswd -B /etc/nginx/unosim.htpasswd vbox
else
  sudo htpasswd -cB /etc/nginx/unosim.htpasswd vbox
fi
sudo chmod 600 /etc/nginx/unosim.htpasswd
```

Add the following directives inside the `server` block in
`/etc/nginx/sites-available/unosim`:

```nginx
auth_basic "UnoSim";
auth_basic_user_file /etc/nginx/unosim.htpasswd;
```

Check and reload the configuration:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

HTTP Basic Auth restricts access to accounts with a password. The UnoSim
identity set by the default configuration nevertheless remains the client IP;
sign-ins from the same IP still share their limits. If you also need a separate
UnoSim identity per account, the proxy subject must be derived from the
authenticated identity and restricted to the permitted subject format.

## Checking the Firewall and Function

The script does not change any UFW or other firewall rules. Check whether a
firewall is active on the VM:

```bash
sudo ufw status verbose
```

If UFW is active, allow HTTPS in the private network. Port 8443 is optional:

```bash
sudo ufw allow from <LAN-CIDR> to any port 443 proto tcp
sudo ufw allow from <LAN-CIDR> to any port 8443 proto tcp
```

Replace `<LAN-CIDR>` with the local network, for example `192.168.178.0/23`. If
a different firewall is active, set up corresponding LAN rules there.

On the VM, check that Compose has started the backend service and that Nginx
delivers readiness. Adjust the checkout path if you do not use `/opt/unosim`:

```bash
cd /opt/unosim
sudo docker compose ps
curl -k --fail --show-error https://localhost/api/readiness
```

The expected result is `{"status":"ready"}`. In this VM-internal test, `-k`
only ignores the self-signed certificate that has not been imported yet. It does
not belong in normal browser operation.

Then test hostname, LAN connection and proxy on the client. Before the
certificate import, `-k` only confirms reachability:

```bash
curl -k --fail --show-error https://unosim.vbox/api/readiness
```

After the certificate import, the same test must work without `-k`:

```bash
curl --fail --show-error https://unosim.vbox/api/readiness
```

Then open `https://unosim.vbox/` in the browser. For a visible simulation test,
replace the editor content with this sketch and click **Start**. The built-in
LED should blink; this checks compilation, WebSocket connection and simulation
together:

```cpp
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
```

The test with `curl` checks the service and the gateway; the blink sketch
additionally checks the browser WebSocket and the simulation. In the tested
macOS configuration, `curl`, Safari and the simulation worked. If readiness and
Safari work but Firefox does not start, there is a separate Firefox problem;
the Firefox certificate notes above concern only the trust of the certificate.

If Docker still reports `permission denied` after the user has been added to the
`docker` group, log out and back in once. Until then you can run Docker commands
with `sudo`. Membership in the `docker` group grants far-reaching rights on the
host.

## Enabling Browser Emulation (Pilot)

The installer sets up the Docker profile with the host mock. For a pilot
instance with emulation in the browser, add the two lines to
`/opt/unosim/.env` and recreate the service:

```bash
cd /opt/unosim
printf '%s\n' 'UNOSIM_RUNTIME_BACKENDS=browser,host-mock' 'UNOSIM_DEFAULT_RUNTIME=browser' | sudo tee -a .env >/dev/null
sudo docker compose up -d
```

The installer has already built the compile sandbox image. To revert: remove the
two lines and run `sudo docker compose up -d`. Details:
[INSTALL_SERVER.md](INSTALL_SERVER.md#browser-emulation-in-the-docker-profile-pilot).

## Identity and Limits

The gateway secret, the role `user`, the subject and the exact WebSocket origin
allowlist remain required for Docker operation. Nginx sets these headers itself
even when it does not sign in any browser user. `UNOSIM_TRUSTED_PROXY`
configures Express proxy trust and is not a source-IP access list of the
gateway authorization. The loopback binding of the backend keeps direct LAN
access to the backend port closed.

Nginx reaches the backend through the host port `127.0.0.1:3000`. Docker
forwards this connection from the gateway of the Compose network; the backend
therefore sees not `127.0.0.1` but this gateway as its peer. The script fixes
the network (`UNOSIM_DOCKER_SUBNET=172.31.253.0/24`,
`UNOSIM_DOCKER_GATEWAY=172.31.253.1`) and sets
`UNOSIM_TRUSTED_PROXY=172.31.253.1/32`. Only this way is the
`X-Forwarded-Proto: https` set by Nginx honored and are personal tutor keys
accepted. Change the three values only together, for example when the subnet
collides with another Docker network. An older installation with
`UNOSIM_TRUSTED_PROXY=127.0.0.1/32` takes the three values into its `.env` and
recreates the service with `docker compose down` and `docker compose up -d`.

In the IP variant, Nginx sets the subject from the directly observed source IP
(`$remote_addr`), not from the `X-Forwarded-For` header sent by the client.
Devices that arrive with the same source IP therefore share their UnoSim
identity, rate limits and simulation admissions. With NAT, VPN or an upstream
proxy this can affect several people. The exact number of simultaneously
admitted simulations per identity depends on the UnoSim source state in use and
its configuration; the documentation guarantees no single fixed value for it.

The script writes these exact HTTPS origins into `.env` (for `<LAN-IP>` the
address given at the call is inserted):

```text
https://unosim.vbox
https://unosim.vbox:8443
https://<LAN-IP>
https://<LAN-IP>:8443
https://localhost
https://localhost:8443
https://127.0.0.1
https://127.0.0.1:8443
```

Further details are in [INSTALL_SERVER.md](INSTALL_SERVER.md),
[SECURITY.md](SECURITY.md) and
[ADR 0008](adr/0008-optional-gateway-authentication.md).
