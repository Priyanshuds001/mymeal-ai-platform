#!/usr/bin/env bash
# Runs every db/tests/*.test.sql against a throwaway Postgres built from all the migrations. Needs Docker.
# Usage, from anywhere:  bash db/tools/run_tests.sh
set -u
cd "$(dirname "$0")/.."
box="mymeal-dbtest-$$"
# Supabase's own Postgres, started as an empty database: it has the scheduler and the block on "update without where" that live has.
docker run -d --rm --name "$box" --user postgres --entrypoint sh public.ecr.aws/supabase/postgres:17.12.0.012 -c '
  PATH=/usr/lib/postgresql/bin:$PATH
  initdb -D /tmp/db -U postgres -A trust --locale=C.UTF-8 >/dev/null && exec postgres -D /tmp/db -c shared_preload_libraries=pg_cron' >/dev/null || exit 1
# KEEP=1 leaves the database running, to look into a failure
[ "${KEEP:-}" ] && echo "keeping $box" || trap 'docker rm -f "$box" >/dev/null 2>&1' EXIT

run() { docker exec -i "$box" psql -X -q -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -f - < "$1" 2>&1; }

for _ in $(seq 60); do
  docker exec "$box" psql -h 127.0.0.1 -U postgres -c 'select 1' >/dev/null 2>&1 && break
  sleep 1
done

for f in tools/supabase_shim.sql migrations/*.sql; do
  out=$(run "$f") || { printf 'SETUP FAILED in %s\n%s\n' "$f" "$out"; exit 1; }
done

passed=0
failed=0
for f in tests/*.test.sql; do
  out=$(run "$f")
  # every test ends by raising PASSED, which rolls its data back
  if grep -q 'ERROR:  PASSED' <<<"$out"; then
    passed=$((passed + 1))
    printf 'ok    %s  %s\n' "$f" "$(grep -o 'PASSED.*' <<<"$out" | head -1)"
  else
    failed=$((failed + 1))
    printf 'FAIL  %s\n%s\n' "$f" "$(grep -E 'ERROR|FAIL' <<<"$out" | head -4)"
  fi
done
echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
