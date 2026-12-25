# Remote Codex — Security baseline

## Purpose and security boundary

Remote Codex exposes a real operating-system shell through a browser. This is a high-impact administrative capability, not a sandbox. Anyone who authenticates can run commands with the permissions of the OS account that runs the service and can access files and resources available to that account.

## Controls in the repository
- Bind is restricted to loopback or a locally configured Tailscale IPv4 address.
- PUBLIC_URL requires HTTPS on a private Tailscale .ts.net hostname.
- Host allowlist and same-origin checks protect HTTP login/logout and WebSocket upgrades.
- Login uses bcrypt; sessions use random tokens stored by SHA-256 digest, HttpOnly cookies and SameSite=Strict.
- Login/API rate limits and bounded WebSocket messages/sessions.
- WebSocket requires a valid session and matching origin; heartbeat closes expired sessions.
- The terminal process now inherits only a minimal operating-system environment allowlist instead of the entire Node.js process environment.
- Security events are recorded locally with only event type, timestamp and limited counters.
- Optional ntfy push alerts publish minimal event metadata only; no terminal output, commands, file paths or secrets.

## Recommended deployment posture
- Run under a dedicated standard OS user with no local administrator/root privileges.
- Keep the service bound to loopback or a Tailscale interface; use Tailscale Serve and ACLs restricted to the owner's devices.
- Do not add internet port forwarding or a public reverse proxy.
- Restrict the dedicated account's filesystem permissions to only required project folders.
- Protect the .env and data directory with OS file permissions/ACLs.
- Review Tailscale device authorizations regularly; revoke lost or unrecognized devices.

## Optional mobile alerts
Set NTFY_BASE_URL, NTFY_TOPIC and NTFY_TOKEN in the server-side .env file only. Subscribe to the same private topic in the phone's ntfy client. All three values are required; otherwise push is disabled. Use a long random topic and a private/self-hosted server where practical.

## Known limitations
- This application is not an OS sandbox. The shell still has all permissions of its service account.
- Sessions are in memory and are invalidated on server restart; there is no durable device registry.
- MFA and trusted-device enrollment are not implemented.
- The audit log is local and rotatable, not tamper-proof or centrally monitored.
- Push delivery depends on external ntfy configuration and has not been verified on a real phone.
- Event alerts are signals for review, not proof of an intrusion.
