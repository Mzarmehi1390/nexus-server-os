# NEXUS SERVER OS — Security Review

## Findings and fixes

1. Command injection in Git routes: fixed by using `execFileSync` with argument arrays.
2. Agent executed shell strings for allowed commands: fixed; now uses `execFileSync` with allowlisted command names and no shell.
3. Timing-unsafe agent token comparison: fixed with `crypto.timingSafeEqual`.
4. Missing rate limiting: added `express-rate-limit` on `/api`.
5. Path traversal in file routes: fixed with `safeJoin` containment check.
6. Missing input validation: added type checks on all route inputs.
7. No TLS: nginx now terminates TLS; first boot generates a self-signed cert.
8. In-memory-only persistence: PostgreSQL backend added with migrations.
9. Open CORS and missing security headers: added basic security headers; restrict CORS origin in production.

## Remaining risks

- Agent now runs as dedicated `nexus-agent` user with least-privilege sudoers (see os/overlay).
- Deployment health checks are real HTTP/TCP probes (see api/src/healthCheck.js).
- CORS origin is restricted in production; wildcard only in dev.
- No secret rotation or mTLS yet; shared secret is a baseline.
- Self-signed certs require replacement with real certs for production.
- Container runtime integration is optional (NEXUS_CONTAINER_RUNTIME=docker) and requires a Docker daemon on the host; covered by tests using a fake Docker binary.

## Hardening applied (latest)

- RBAC roles: admin/operator/viewer; enforced on mutating routes.
- Open registration disabled in production (admin-only); password change + policy added.
- Agent audit log written to /var/log/nexus/agent-audit.log with rotation.
- Agent service runs with NoNewPrivileges, ProtectSystem, PrivateTmp.
- TLS provisioning supports self-signed, Let's Encrypt, custom certs with renewal hook.
- Secret management baseline: env-based with rotation hooks; dev bypass blocked in production.
