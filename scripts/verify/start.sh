#!/usr/bin/env bash
# CodeRabbit Verify runs this on each pull request's checkout. It serves the
# site on http://127.0.0.1:8787 (web/scripts/verify-serve.ts): the Worker in
# workerd through Alchemy's local runtime, reading core's seeded test
# database. Nothing reaches Cloudflare and no secrets are needed.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
bash .github/scripts/bun-install.sh
cd web
bun run build
exec bun scripts/verify-serve.ts
