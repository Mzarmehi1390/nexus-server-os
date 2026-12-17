# NEXUS SERVER OS — Scope Review

## Missing for production

- Real container runtime integration (Docker/Podman) instead of simulated deploys.
- Real health probes against deployed services.
- User management UI and password change flow.
- Automated backup scheduling and off-site storage.
- Centralized logging and alert delivery (email/webhook).
- Secure secret storage (vault) instead of env vars.
- Multi-node/cluster support.

## Unnecessary or risky

- Web dashboard depends on a live API; offline mode not supported.
- Agent runs as root; high blast radius if compromised.
- Self-signed TLS by default; users must replace certs.
- In-memory fallback hides missing database configuration.
- Simulated health checks give false confidence.

## Applied improvements

- Added graceful shutdown to the API.
- CORS origin configurable via `CORS_ORIGIN`.
- Added `.env.example`.
- Added security headers middleware.

## Recommended next steps

- Replace simulated deploy/health logic with real container orchestration.
- Add a dedicated agent user with least-privilege sudoers.
- Add real TLS cert provisioning (Let's Encrypt) flow.
- Add end-to-end tests against a running stack.
