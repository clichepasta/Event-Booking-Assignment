#!/bin/sh
set -eu

usage() {
  printf '%s\n' 'Usage: DATABASE_URL=postgresql://localhost/event_booking ./start.sh [--init-db]'
  printf '%s\n' 'Use --init-db once for a fresh database. Requires Node.js 22+, npm, and PostgreSQL.'
}

case "${1:-}" in
  -h|--help)
    usage
    exit 0
    ;;
  --init-db|'') ;;
  *)
    usage >&2
    exit 2
    ;;
esac

if [ "$#" -gt 1 ] || [ -z "${DATABASE_URL:-}" ]; then
  usage >&2
  exit 2
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1 ||
   ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)'; then
  printf '%s\n' 'Install Node.js 22 or newer and npm before running this script.' >&2
  exit 1
fi

cd "$(dirname "$0")"
npm ci --include=dev
npm run build

if [ "${1:-}" = '--init-db' ]; then
  npm run db:init
fi

exec node dist/src/server.js
