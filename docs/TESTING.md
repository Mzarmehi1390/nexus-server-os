# NEXUS SERVER OS — Testing

## API
```
cd api && npm test
```

## Agent
```
cd agent && npm test
```

## Web
```
cd web && npm test && npm run build
```

## Web E2E (Playwright)
Build the web app, start the API on port 8443, then run:
```
cd web && npm run build && npm run test:e2e
```
Playwright starts `vite preview` on port 4173. Set `E2E_BASE_URL` to test a different URL.
In production mode, set `CORS_ORIGIN=http://localhost:4173` for the API.

## ISO/Image
Requires a capable build host. See BUILD.md.

## CI jobs
- `api`, `agent`, `web`: unit tests and web build.
- `build-scripts`: build script tests, `bash -n` syntax checks, `verify-lock.sh`.
- `integration`: API and agent tests against real PostgreSQL and Docker.
- `e2e`: API, agent, web build, and Playwright smoke test.
- `iso-build`: builds the x86_64 ISO and uploads the artifact.
- `iso-boot`: boots the ISO in QEMU and waits for the in-guest smoke test (API health, agent service, dashboard) with `build/scripts/boot-iso.sh`.
- `arm64`: API/agent tests, raw ARM64 image build, and QEMU UEFI boot plus in-guest smoke test on `ubuntu-24.04-arm`.

## Full suite
```
npm test
```
Runs build tests, API tests, and agent tests.
