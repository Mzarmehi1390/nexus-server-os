#!/bin/bash
set -e
apt-get update
apt-get upgrade -y
apt-get autoremove -y
echo "NEXUS update complete"
