# NEXUS SERVER OS — Architecture

## Base

- Base distribution: Ubuntu LTS (Debian family) for package availability and long-term support.
- Init: systemd.
- Kernel: distribution kernel with hardware enablement.
- Architectures: x86_64 and ARM64.

## Layers

1. Boot layer: GRUB2, initramfs.
2. OS core: systemd, networking (systemd-networkd/NetworkManager), firewall (nftables/ufw).
3. Services: OpenSSH, Docker, Podman, nginx, PostgreSQL, Cockpit.
4. NEXUS layer: `nexus-agent` on host, `nexus-api` (management API), `nexus-web` (dashboard).
5. Desktop: lightweight XFCE-based session (optional install profile).
6. Build: live-build for ISO; image scripts for ARM64/x86_64.

## Components reused (not rewritten)

- Kernel, systemd, OpenSSH, Docker, Podman, nginx, PostgreSQL, Cockpit, live-build, debootstrap.

## Custom components
- `api/src/stores/`: in-memory and PostgreSQL backends behind a common interface.
- `api/src/routes/backup.js`: backup and restore.
- `api/src/routes/monitoring.js`: metrics and alerts.
- `api/src/agentClient.js`: authenticated calls to the host agent.
- TLS termination via nginx with self-signed cert generation on first boot.

- `agent/`: host-side service that executes privileged operations requested by the API.
- `api/`: REST API for server management, auth, deployment orchestration.
- `web/`: React dashboard consuming the API.
- `build/`: NEXUS-specific build orchestration and configuration.

## Security

- SSH key-based auth by default; password auth disabled.
- Firewall enabled by default; only 22/80/443 open.
- Unprivileged dashboard; privileged ops go through agent with audit log.
- Automatic security updates via unattended-upgrades.
