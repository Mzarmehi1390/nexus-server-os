# NEXUS SERVER OS — Reuse Inventory

| Need | Reused project | License | Notes |
|------|----------------|---------|-------|
| OS base | Ubuntu LTS | Various | Package ecosystem and LTS support |
| Init system | systemd | LGPL-2.1 | Standard |
| Kernel | Linux (Ubuntu HWE) | GPL-2.0 | Hardware support |
| Bootloader | GRUB2 | GPL-3.0 | BIOS/UEFI |
| ISO build | live-build, debootstrap | GPL-2.0 | Debian image build |
| SSH/SFTP | OpenSSH | BSD | Remote admin and file transfer |
| Containers | Docker, Podman | Apache-2.0 | Application hosting |
| Web server | nginx | BSD-2 | Reverse proxy and hosting |
| Database | PostgreSQL | PostgreSQL License | Database hosting |
| Web admin base | Cockpit | LGPL-2.1 | Mature host admin; NEXUS extends |
| Desktop | XFCE | GPL/LGPL | Lightweight desktop |
| Firewall | nftables/ufw | GPL-2.0 | Network security |
| Updates | unattended-upgrades | GPL-2.0 | Security patches |
| Git | Git | GPL-2.0 | Version control integration |

Custom code is limited to NEXUS-specific integration: agent, API, dashboard, build orchestration.
