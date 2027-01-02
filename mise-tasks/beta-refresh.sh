#!/usr/bin/env bash
# Replaces the beta site's data with the admin's own account, and the recipes
# everyone can search, from the newest backup of the real site:
#
#   vp run beta:refresh -i <private key registered with `railway ssh keys add`>
#
# Everything done on beta since the last refresh goes. No other cook's data or
# photos leave this machine, and any that beta holds are removed. The admin has
# to sign in again.
set -euo pipefail
umask 077

[[ ${1:-} != -- ]] || shift

web="$(cd "$(dirname "$0")/../apps/web" && pwd)"
project=(--project 951d41c1-6b81-4792-af4a-024217a42d63)
beta=("${project[@]}" --environment beta)

copies=("$HOME"/backups/cocochef/*.dump)
copy=${copies[-1]}
[[ -f $copy ]] || { echo "There is no backup to load." >&2; exit 1; }

admin=$(railway ssh "$@" "${project[@]}" --environment production \
	--service cocochef -- 'printenv ADMIN_USER_ID' | tr -d '\r\n')
[[ $admin =~ ^[A-Za-z0-9_-]+$ ]] || { echo "The real site names no admin." >&2; exit 1; }

# The others are taken out in a database in memory that goes away afterwards.
mine=$(mktemp)
trial="cocochef-beta-copy-$$"
trap 'rm -f "$mine" "$mine.sql"; docker rm -f "$trial" >/dev/null 2>&1 || true' EXIT

docker run --detach --rm --name "$trial" --network none --tmpfs /var/lib/postgresql \
	--env POSTGRES_PASSWORD=trial postgres:18-alpine >/dev/null
for _ in {1..30}; do
	# Over TCP, which only answers once the first-run setup is over.
	docker exec "$trial" pg_isready -q -h 127.0.0.1 -U postgres && break
	sleep 1
done
docker exec -i "$trial" pg_restore --exit-on-error --no-owner --no-acl \
	--username=postgres --dbname=postgres <"$copy"

others=$(docker exec "$trial" psql -U postgres -At -c \
	"select unnest(array[id, email]) from \"user\" where id <> '$admin'")

docker exec -i --env PGOPTIONS="-c cocochef.account=$admin -c client_min_messages=warning" "$trial" \
	psql -U postgres --quiet --single-transaction --set=ON_ERROR_STOP=1 \
	<"$web/src/db/only-mine.sql"

# Whatever the schema grows into, no one else may be in it.
docker exec "$trial" pg_dump -U postgres --format=custom postgres >"$mine"
if [[ -n $others ]]; then
	found=0
	docker exec -i "$trial" pg_restore --file=- <"$mine" >"$mine.sql"
	grep -qFf <(echo "$others") "$mine.sql" || found=$?
	# Only grep finding nothing ends in 1.
	[[ $found == 1 ]] || { echo "Someone else is in the copy for beta." >&2; exit 1; }
fi

# Runs on the database's own machine, which has to say it is beta's. All of it
# happens or none does.
load='
set -eu
[ "$RAILWAY_ENVIRONMENT_NAME" = beta ] || { echo "This is not beta." >&2; exit 1; }
copy=$(mktemp); trap "rm -f $copy $copy.sql" EXIT
base64 -d >"$copy"
{
	echo "set client_min_messages = warning;"
	echo "drop schema if exists public, drizzle cascade; create schema public;"
	pg_restore --no-owner --no-acl --file=- "$copy"
} >"$copy.sql"
psql --quiet --single-transaction --set=ON_ERROR_STOP=1 --output=/dev/null \
	--username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --file="$copy.sql"
echo "Loaded into $RAILWAY_ENVIRONMENT_NAME."
'

base64 -w0 "$mine" | railway ssh "$@" "${beta[@]}" --service Postgres -- "$load"

(cd "$web" && node mise-tasks/photos.ts beta "$@")

# Deploying again runs the migrations main has and the real site doesn't.
railway redeploy --yes "${beta[@]}" --service cocochef
echo "Beta has the admin's data from ${copy##*/}, and is starting again."
