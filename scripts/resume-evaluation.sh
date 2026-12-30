#!/usr/bin/env bash
set -euo pipefail

# Idempotent resume script for completing any unrecorded evaluation calls
# after the Cloudflare Workers AI daily free allocation (10,000 neurons) resets at 00:00 UTC.
# Existing recordings in data/inference-cache/ are preserved and reused automatically.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== 1. Completing remaining broker-reply recordings (6 submissions) ==="
for ref in SUB-10485 SUB-10480 SUB-10475 SUB-10472 SUB-10470 SUB-10466; do
  echo "--- Running $ref --reply (reusing cached calls) ---"
  npx tsx scripts/try-pipeline.ts "$ref" --reply
done

echo "=== 2. Running full evaluation across authored, after_reply, unseen, and adversarial sets ==="
npm run evaluate

echo "=== 3. Rebuilding seed data from verified cache ==="
npm run seed -- --replay

echo "=== 4. Uploading updated recordings to Cloudflare D1 and deploying ==="
npm run db:recordings
npm run deploy

echo "=== 5. Running public Playwright live verification suite ==="
BASE_URL="https://tarnfield-underwriting.premdoshi1234.workers.dev" npx playwright test --project public

echo "=== Resume complete ==="
