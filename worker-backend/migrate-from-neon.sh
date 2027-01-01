#!/bin/bash
# Migrate Domex Kids data from Neon (Strapi PostgreSQL) to Cloudflare D1.
# See migrate-from-neon.py for details. Pass --generate-only to skip wrangler import.
set -e
cd "$(dirname "$0")"
exec python3 migrate-from-neon.py "$@"
