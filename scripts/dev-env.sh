#!/usr/bin/env bash
# Points local scripts at an environment by copying the env vars of its Lambda (DSQL cluster, buckets,
# secret ARNs, Cognito) into packages/api/.env.local. Overwrites it (e.g. a personal `pnpm db:up` setup).
#   pnpm dev:env        dev: also writes dev's SPA config to packages/web/public/config.json (for `pnpm dev`)
#   pnpm dev:env prod   prod: only .env.local, for one-off scripts such as the Protokoll archive import.
#                       Switch back with `pnpm dev:env` right after.
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_PROFILE="${AWS_PROFILE:-C4}"
env="${1:-dev}"
case "$env" in dev | prod) ;; *) echo "Usage: pnpm dev:env [dev|prod]" >&2; exit 1 ;; esac

aws lambda get-function-configuration --function-name "c4-$env-api" --query Environment.Variables --output json |
  python3 -c "import json,sys; print('AWS_REGION=eu-central-1'); [print(f'{k}={v}') for k,v in sorted(json.load(sys.stdin).items())]" \
    >packages/api/.env.local

if [ "$env" = dev ]; then
  mkdir -p packages/web/public
  curl -fsS https://dev.c4-leipzig.de/app/config.json -o packages/web/public/config.json
  echo "Wrote packages/api/.env.local and packages/web/public/config.json (dev). Start with: pnpm dev"
  echo "Careful: 'pnpm db:migrate' now migrates the dev database."
else
  echo "Wrote packages/api/.env.local (PROD). Scripts such as 'pnpm protokolle:archiv' now write to prod."
  echo "Don't run 'pnpm dev' or 'pnpm db:migrate' now. Switch back with: pnpm dev:env"
fi
