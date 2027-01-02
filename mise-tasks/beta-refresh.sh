#!/usr/bin/env bash
# Replaces the beta site's data with the newest backup of the real site's:
#
#   vp run beta:refresh -i <private key registered with `railway ssh keys add`>
#
# Everything done on beta since the last refresh goes. Uploaded photos aren't in
# the backup, so the ones beta lacks come from the real site's bucket.
set -euo pipefail

[[ ${1:-} != -- ]] || shift

beta=(--project 951d41c1-6b81-4792-af4a-024217a42d63 --environment beta)

copies=("$HOME"/backups/cocochef/*.dump)
copy=${copies[-1]}
[[ -f $copy ]] || { echo "There is no backup to load." >&2; exit 1; }

# Runs on the database's own machine, which has to say it is beta's. Everyone
# has to sign in again, with Google, as passwords don't belong here. Nor does what
# let the real site act for them, whose keys beta couldn't read anyway, or links
# to grocery lists, which a cook may since have stopped there. Agents' apps go
# too, as each is tied to the real site's /mcp. All of it happens or none does.
load='
set -eu
[ "$RAILWAY_ENVIRONMENT_NAME" = beta ] || { echo "This is not beta." >&2; exit 1; }
copy=$(mktemp); trap "rm -f $copy $copy.sql" EXIT
base64 -d >"$copy"
{
	echo "set client_min_messages = warning;"
	echo "drop schema if exists public, drizzle cascade; create schema public;"
	pg_restore --no-owner --no-acl --file=- "$copy"
	echo "truncate public.session, public.verification, public.device_code, public.jwks, public.oauth_client, public.oauth_resource, public.grocery_shares cascade;"
	echo "update public.account set password = null, access_token = null, refresh_token = null, id_token = null;"
} >"$copy.sql"
psql --quiet --single-transaction --set=ON_ERROR_STOP=1 --output=/dev/null \
	--username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --file="$copy.sql"
echo "Loaded into $RAILWAY_ENVIRONMENT_NAME."
'

base64 -w0 "$copy" | railway ssh "$@" "${beta[@]}" --service Postgres -- "$load"

# Deploying again runs the migrations main has and the real site doesn't.
railway redeploy --yes "${beta[@]}" --service cocochef
echo "Beta has the data from ${copy##*/}, and is starting again."

cd "$(dirname "$0")/../apps/web"
node mise-tasks/photos.ts beta "$@"
