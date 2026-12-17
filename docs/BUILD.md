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

## Note

This sandbox cannot produce an ISO (no root, no live-build). The scripts are provided for a capable build host.
