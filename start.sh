#!/bin/sh
set -eu

usage() {
  printf '%s\n' 'Usage: ./start.sh' 'Start the API and its PostgreSQL database with Docker Compose.'
  printf '%s\n' 'For an existing PostgreSQL server: DATABASE_URL=postgresql://localhost/event_booking ./start.sh [--init-db]'
  printf '%s\n' 'The existing-database mode requires Node.js 22+ and npm. Use --init-db once per fresh database.'
}

if [ "$#" -gt 1 ]; then
  usage >&2
  exit 2
fi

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

cd "$(dirname "$0")"

for manifest in package.json package-lock.json; do
  if [ ! -r "$manifest" ]; then
    printf '%s\n' "Cannot read $manifest from $PWD. Check the checkout's file permissions or clone into a folder owned by your user." >&2
    exit 1
  fi
done

if [ -z "${DATABASE_URL:-}" ]; then
  if [ "${1:-}" = '--init-db' ]; then
    printf '%s\n' '--init-db requires DATABASE_URL. Run ./start.sh to initialize the Docker database automatically.' >&2
    exit 2
  fi
  if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
    printf '%s\n' 'Install and start Docker with Compose, or set DATABASE_URL to use your own PostgreSQL server.' >&2
    exit 1
  fi
  if ! docker info >/dev/null 2>&1; then
    printf '%s\n' 'Docker is installed but unavailable. Start Docker and try again.' >&2
    exit 1
  fi
  exec docker compose up --build
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1 ||
   ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)'; then
  printf '%s\n' 'Install Node.js 22 or newer and npm before running this script.' >&2
  exit 1
fi

npm ci --include=dev
npm run build

if [ "${1:-}" = '--init-db' ]; then
  npm run db:init
fi

exec node dist/src/server.js
