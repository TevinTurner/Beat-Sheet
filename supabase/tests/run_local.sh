#!/usr/bin/env bash
# Builds the database from every migration on an empty Postgres, then runs the stranger test on it.
# GitHub runs this on every pull request. Point PGHOST, PGUSER and the rest at a throwaway Postgres;
# it refuses anything but this computer, so it can't touch the real project.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${PGHOST:-}" in
  localhost | 127.0.0.1 | /*) ;;
  *)
    echo "PGHOST must be this computer, not '${PGHOST:-}'." >&2
    exit 1
    ;;
esac
unset PGSERVICE PGHOSTADDR

run() { psql -qX -v ON_ERROR_STOP=1 "$@"; }

run -f tests/local_supabase.sql
for migration in migrations/*.sql; do
  echo "$migration"
  run -1 -f "$migration" >/dev/null
done

# The test always ends in an error, to undo itself: the message says whether it passed.
result=$(psql -qX -v ON_ERROR_STOP=1 -f tests/stranger_is_refused.sql 2>&1 || true)
echo "$result"
grep -q 'ERROR:  ALL CHECKS PASSED$' <<<"$result"
