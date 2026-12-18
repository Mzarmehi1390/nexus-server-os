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

Boots the ISO in QEMU and checks the boot log for a login or systemd prompt. Set `NEXUS_BOOT_TIMEOUT` to change the 240 second timeout.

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
