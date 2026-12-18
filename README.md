# NEXUS SERVER OS

NEXUS SERVER OS is a professional, lightweight, secure and highly stable Linux-based operating system for servers and modern desktops.

## Goals

- Server and networking infrastructure.
- Modern lightweight desktop environment.
- Web-based administration dashboard.
- Application hosting and deployment.
- GitHub and Git integration.
- USB, SSH, SFTP and local network file transfers.
- Docker and Podman support.
- Database and web server hosting.
- x86_64 and ARM64 support.
- Automated installation and ISO generation.

## Repository layout

- `docs/` - architecture, reuse inventory, build and test guides.
- `build/` - ISO and image build pipelines and scripts.
- `os/` - rootfs overlay and package lists.
- `api/` - NEXUS management API (Node.js).
- `web/` - Web administration dashboard (React).
- `agent/` - On-host NEXUS agent.
- `docker/` - Container definitions and compose files.
- `.github/workflows/` - CI/CD.

## Reuse first

NEXUS reuses established Linux components. See `docs/REUSE_INVENTORY.md`. Custom code is limited to NEXUS-specific integration.

## Status

First bootable version in progress. See `docs/BUILD.md`.

## Quick start (API)

```
cd api && npm ci && npm test
npm start
```

Default admin credentials: `admin` / `nexus` (change in production).

## Quick start (Web dashboard)

```
cd web && npm ci && npm run build
```

## Full test suite

```
npm test
```

## Web E2E test

```
cd web && npm ci && npm run build && npm run test:e2e
```

See `docs/TESTING.md` for details.

## Build ISO/image

Requires a capable Ubuntu build host. See `docs/BUILD.md`.

## License

MIT. See `LICENSE`.
