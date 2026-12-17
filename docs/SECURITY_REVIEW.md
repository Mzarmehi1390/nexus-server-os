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

- Agent still runs as root; recommend a dedicated user with sudoers for specific commands.
- Deployment health checks are simulated; integrate real container health probes.
- CORS origin is permissive; set `CORS_ORIGIN` in production.
- No secret rotation or mTLS yet; shared secret is a baseline.
- Self-signed certs require replacement with real certs for production.
