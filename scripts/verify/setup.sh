#!/usr/bin/env bash
# CodeRabbit Verify runs this once to build the environment's snapshot.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
bash .github/scripts/bun-install.sh
cd web
bun run build
