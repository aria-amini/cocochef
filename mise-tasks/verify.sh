#!/usr/bin/env bash
# Runs what CI runs, all at once, and fails if any of it does:
#
#   vp run verify
#
# Nothing on GitHub stops a red branch from merging to main, so this has to
# pass first. Keep the jobs the same as in .github/workflows/ci.yml.
set -uo pipefail
cd "$(dirname "$0")/.."

# A pass has to mean the commit that merges, on top of today's main.
stop() { echo "$1" >&2; exit 1; }
git fetch --quiet origin main || stop "Couldn't fetch main."
[[ -z $(git status --porcelain) ]] || stop "Commit or remove your changes first: $(git status --short)"
git merge-base --is-ancestor origin/main HEAD || stop "Bring this branch up to date with origin/main first."
commit=$(git rev-parse --short HEAD)
vp i --frozen-lockfile >/dev/null || stop "Couldn't install packages."

logs=$(mktemp -d)
names=()
pids=()

# Each job gets its own process group, so stopping this stops its tests and
# browsers too.
set -m
cleanup() {
	for pid in "${pids[@]}"; do kill -- "-$pid" 2>/dev/null; done
	rm -rf "$logs/phone-export"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# job <name> <directory> <command>: its output is only shown if it fails.
job() {
	(
		cd "$2" || exit 1
		start=$SECONDS
		bash -c "set -e; $3" </dev/null >"$logs/$1" 2>&1
		code=$?
		[[ $code == 0 ]] && result=passed || result=FAILED
		echo "$result  $1 ($((SECONDS - start))s)"
		exit "$code"
	) &
	names+=("$1")
	pids+=($!)
}

job check . 'vp check'
job unit apps/web 'vp test run --project unit'
job server apps/web 'vp test run --project server'
# Chrome drops what it's loading whenever a container starts or stops anywhere on
# the machine, as the server tests' database does, so where Linux allows it the
# browsers get a network of their own, where they can reach only themselves.
private=(unshare --user --map-current-user --keep-caps --net)
alone=
if "${private[@]}" ip link set lo up 2>/dev/null; then
	alone="${private[*]} sh -c 'ip link set lo up && exec \"\$@\"' sh"
else
	echo "The browsers share this machine's network, so a container starting can fail them."
fi
for shard in 1 2 3; do
	job "browser-$shard" apps/web "$alone vp test run --project browser --shard $shard/3"
done
job phone apps/mobile "corepack pnpm install --frozen-lockfile
corepack pnpm run check
corepack pnpm exec expo export --platform ios --output-dir '$logs/phone-export'"

failed=()
for i in "${!pids[@]}"; do
	wait "${pids[$i]}" || failed+=("${names[$i]}")
done

if ((${#failed[@]})); then
	for name in "${failed[@]}"; do
		echo
		echo "== $name, last lines of $logs/$name"
		tail -n 40 "$logs/$name"
	done
	exit 1
fi
rm -rf "$logs"
echo "All passed on $commit in ${SECONDS}s."
