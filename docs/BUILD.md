# NEXUS SERVER OS — Build Guide

## Requirements (build host)

- Ubuntu 22.04/24.04 x86_64 (for x86_64 ISO) or ARM64 host for ARM64 images.
- Packages: `live-build`, `debootstrap`, `xorriso`, `grub-pc-bin`, `grub-efi-amd64-bin`, `squashfs-tools`, `qemu-utils`.
- Root/sudo access and ~20 GB free disk.

## Build ISO (x86_64)

```
sudo ./build/scripts/build-iso.sh x86_64
```

Output: `build/out/nexus-server-os-<version>-amd64.iso`

## Build ARM64 image

```
sudo ./build/scripts/build-image.sh arm64
```

Output: `build/out/nexus-server-os-<version>-arm64.img`

Boot check for raw images:

```
./build/scripts/boot-image.sh arm64 build/out/nexus-server-os-<version>-arm64.img
```

## What the images contain

- Ubuntu 24.04 base with server packages and the XFCE desktop profile.
- Node.js 20 runtime (verified with SHASUMS256.txt).
- API and agent with their production `node_modules` under `/opt/nexus`.
- Built dashboard under `/var/www/nexus` served by nginx behind TLS.
- `nexus-firstboot.service` creates service users, secrets, the PostgreSQL role and database, and starts `nexus-api`, `nexus-agent`, nginx and timers.
- `nexus-smoke-test.service` runs after first boot and checks API health, the agent service and the dashboard inside the VM.

## Reproducibility

- Run `./build/scripts/generate-lock.sh` on a build host to pin package versions into `os/packages/versions.lock`.
- Set `SOURCE_DATE_EPOCH` for deterministic timestamps.

## TLS

- Nginx terminates TLS using `/etc/nexus/tls/server.crt` and `server.key`.
- First boot generates a self-signed certificate if none exists.

## ARM64

- CI runs on `ubuntu-24.04-arm` to catch regressions on the stated target architecture.

- Package versions pinned in `os/packages/*.list`.
- Build scripts use `SOURCE_DATE_EPOCH` when set.
- CI workflow in `.github/workflows/`.

## ISO boot check

```
./build/scripts/boot-iso.sh x86_64 build/out/nexus-server-os-<version>-amd64.iso
```

Boots the ISO in QEMU and waits for the in-guest smoke test. The smoke test (`nexus-smoke-test.service`) runs `curl` inside the VM and checks API health, the agent service and the dashboard page. Set `NEXUS_BOOT_TIMEOUT` to change the 420 second timeout.

## Lock verification

```
./build/scripts/verify-lock.sh
```

Fails if any line in `os/packages/versions.lock` lacks a pinned version.

## OS overlay features

- `/usr/local/bin/nexus-secrets.sh`: secret setup and rotation baseline.
- `/usr/local/bin/nexus-rollback.sh`: rollback helper.
- `nexus-tls-renew.timer`: schedules TLS certificate renewal.
- `rsyslog` and `journald` configs: centralized and persistent logging.

## Note

This sandbox cannot produce an ISO (no root, no live-build). The scripts are provided for a capable build host.
