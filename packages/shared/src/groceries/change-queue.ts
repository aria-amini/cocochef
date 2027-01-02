// Changes sent to the server one after another, in the order made. One the
// server can't be reached for waits, on this device too, so it outlives the page
// or the app, and is sent once there's a signal. It may be sent twice, when only
// the answer was lost, so sending one again must do nothing more.

// How long one send gets. Bad store wifi often neither answers nor fails.
const deadline = 15_000

const retryAfter = [2_000, 4_000, 8_000, 16_000, 30_000]

// Landed changes kept to show over a list read before them.
const landedKept = 200

export const unreachableStatus = new Set<number | undefined>([
	0, 408, 429, 502, 503, 504,
])

// Whether the server was never reached, rather than said no. A browser's fetch
// fails with a TypeError; what the server throws arrives as a plain Error. The
// phone app's errors say their status, 0 when nothing answered.
export const unreachable = (error: Error & { status?: number }) =>
	error instanceof TypeError ||
	error.name === 'AbortError' ||
	unreachableStatus.has(error.status)

// The cook's session ran out, or someone else signed in from another tab. The
// change is still good, once its own cook is back.
const signedOut = (error: Error & { status?: number }) => error.status === 401

// 'waiting' is kept here until there's a signal, 'signed out' until its cook is
// signed in.
type Held = 'waiting' | 'signed out'

export type Outcome = 'saved' | 'refused' | Held

export type Sent<Change> = {
	change: Change
	// Which landing it was, counted from one; not there until it lands.
	landed?: number
}

type Kept<Change, Result> = {
	change: Change
	// Who made it, when that was known.
	by: string | undefined
	// Where it's kept on the device.
	key: string | undefined
	settle: (outcome: Outcome) => void
	onLanded?: ((result: Result) => void) | undefined
}

// Work only this page can do, such as a recipe's own writes. It takes its turn,
// but can't be kept: with no signal it fails.
type Passing = { run: () => Promise<void>; fail: (error: Error) => void }

type Store = Pick<
	Storage,
	'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'
>

type State<Change> = { changes: readonly Sent<Change>[]; stalled: boolean }

export function createChangeQueue<Change, Result>({
	name,
	send,
	parse,
	store,
	onRefused,
}: {
	name: string
	// `by` is the cook who made it: it must not be sent as anyone else's.
	send: (
		change: Change,
		signal: AbortSignal,
		by: string | undefined,
	) => Promise<Result>
	// A change as it was kept, or undefined if it can't be read.
	parse: (kept: string) => Change | undefined
	store: () => Store
	onRefused: () => void
}) {
	const none: State<Change> = { changes: [], stalled: false }
	let state = none
	let line: (Kept<Change, Result> | Passing)[] = []
	let owner: string | undefined
	let landings = 0
	let sending = false
	// The one on its way, which a sign-in may have taken off the line.
	let running: (typeof line)[number] | undefined
	let failures = 0
	// Something was kept from before, or waited: pages that showed without it
	// are to read again once all is sent.
	let behind = false
	let timer: ReturnType<typeof setTimeout> | undefined
	let lastStamp = 0

	const redraws = new Set<() => void>()
	const recoveries = new Set<() => void>()
	let idle: (() => void)[] = []

	function show(next: Partial<State<Change>>) {
		state = { ...state, ...next }
		redraws.forEach((redraw) => redraw())
	}

	const prefix = (of: string) => `${name}:${of}:`

	// Each under a key of its own, in order, so two tabs never write over
	// each other's.
	function keep(change: Change) {
		if (!owner) return undefined

		lastStamp = Math.max(Date.now(), lastStamp + 1)

		const key = `${prefix(owner)}${lastStamp}:${Math.random().toString(36).slice(2)}`

		try {
			store().setItem(key, JSON.stringify(change))

			return key
		} catch {
			// No room, or no storage: it lasts as long as the page.
			return undefined
		}
	}

	// Null when it's gone, undefined when the storage can't say.
	function stored(key: string) {
		try {
			return store().getItem(key)
		} catch {
			return undefined
		}
	}

	function unkeep(key: string | undefined) {
		if (!key) return

		try {
			store().removeItem(key)
		} catch {
			// No storage.
		}
	}

	function keysUnder(start: string) {
		try {
			const kept = store()

			return Array.from({ length: kept.length }, (_, at) => kept.key(at))
				.filter((key) => key !== null)
				.filter((key) => key.startsWith(start))
				.sort()
		} catch {
			return []
		}
	}

	function settleIdle() {
		idle.forEach((done) => done())
		idle = []
	}

	function land(item: Kept<Change, Result>) {
		landings++
		unkeep(item.key)

		const changes = state.changes.map((each) =>
			each.change === item.change ? { ...each, landed: landings } : each,
		)

		show({
			stalled: false,
			changes: changes.filter(
				({ landed }) => landed === undefined || landed > landings - landedKept,
			),
		})
	}

	function stall(why: Held) {
		behind = true

		const passing = line.filter((item) => 'run' in item)

		line = line.filter((item) => !('run' in item))
		show({ stalled: true })

		for (const item of line) if ('settle' in item) item.settle(why)

		for (const item of passing) item.fail(new TypeError('no signal'))

		settleIdle()

		// Asking again won't sign them in: that's tried when they're next here.
		if (why === 'signed out') return

		timer = setTimeout(
			retry,
			retryAfter[Math.min(failures, retryAfter.length - 1)],
		)
		failures++
	}

	async function sendOne(item: Kept<Change, Result>) {
		const giveUp = new AbortController()
		const late = setTimeout(() => giveUp.abort(), deadline)

		try {
			return await send(item.change, giveUp.signal, item.by)
		} finally {
			clearTimeout(late)
		}
	}

	// Whether it was sent, or the server said no; or what it's held for. One
	// forgotten on its way changes nothing.
	async function deliver(item: Kept<Change, Result>): Promise<boolean | Held> {
		// Another tab sent it.
		if (item.key && stored(item.key) === null) {
			land(item)
			item.settle('saved')

			return true
		}

		let result: Result

		try {
			result = await sendOne(item)
		} catch (error) {
			if (line[0] !== item) return false

			if (error instanceof Error && unreachable(error)) return 'waiting'

			// One nobody is known to have made can't wait for its cook.
			if (item.by && error instanceof Error && signedOut(error))
				return 'signed out'

			unkeep(item.key)
			show({
				changes: state.changes.filter((each) => each.change !== item.change),
			})
			onRefused()
			item.settle('refused')

			return false
		}

		if (line[0] !== item) {
			unkeep(item.key)

			return true
		}

		failures = 0
		land(item)
		item.onLanded?.(result)
		item.settle('saved')

		return true
	}

	// Sends until there's nothing left or no signal.
	async function pump() {
		if (sending) return

		sending = true
		clearTimeout(timer)

		for (let item = line[0]; item; item = line[0]) {
			running = item

			const went = 'run' in item ? await item.run() : await deliver(item)

			if (went === 'waiting' || went === 'signed out') {
				running = undefined
				sending = false
				stall(went)

				return
			}

			// Forgotten meanwhile, the line is another one.
			if (line[0] === item) line.shift()
		}

		running = undefined
		sending = false
		show({ stalled: false })
		settleIdle()

		if (!behind) return

		behind = false
		recoveries.forEach((recovered) => recovered())
	}

	function retry() {
		if (line.length) void pump()
	}

	// Someone else may be signing in here, as when a session ran out. What's kept
	// on the device waits for its own cook.
	function leave() {
		owner = undefined
		clearTimeout(timer)

		for (const item of line) {
			if ('settle' in item) item.settle('refused')
			// One running already will say how it went.
			else if (item !== running) item.fail(new Error('signed out'))
		}

		line = []
		failures = 0
		behind = false
		state = none
		show({})
		settleIdle()
	}

	return {
		subscribe: (redraw: () => void) => {
			redraws.add(redraw)

			return () => {
				redraws.delete(redraw)
			}
		},
		read: () => state,
		// What a server draws, which has nobody's changes.
		readNone: () => none,
		// How many have landed, to say which a read begun now will have.
		landings: () => landings,

		// Shown at once. Settles once it's sent, or is waiting for a signal;
		// `onLanded` hears what came of it, however late, while the page is open.
		add: (change: Change, onLanded?: (result: Result) => void) =>
			new Promise<Outcome>((settle) => {
				line.push({
					change,
					by: owner,
					settle,
					onLanded,
					key: keep(change),
				})
				show({ changes: [...state.changes, { change }] })
				void pump()
			}),

		// Runs in turn with the changes, and isn't kept.
		inTurn: <T>(work: () => Promise<T>) =>
			new Promise<T>((resolve, reject) => {
				line.push({
					run: async () => {
						try {
							resolve(await work())
						} catch (error) {
							reject(error)
						}
					},
					fail: reject,
				})
				void pump()
			}),

		// Once every change so far is sent, or is waiting for a signal.
		settled: () =>
			new Promise<void>((done) => {
				if (!line.length || state.stalled) done()
				else idle.push(done)
			}),

		// Tries everything now, without waiting out a retry. Whether it all went.
		drain: async () => {
			if (line.length) {
				const done = new Promise<void>((resolve) => idle.push(resolve))

				void pump()
				await done
			}

			return !line.length
		},

		// Hears when changes that waited have all been sent.
		onRecovered: (recovered: () => void) => {
			recoveries.add(recovered)

			return () => {
				recoveries.delete(recovered)
			}
		},

		retry,

		// Takes up what this cook left unsent here.
		open: (next: string) => {
			if (owner === next) {
				// Signed in again, maybe from another tab.
				retry()

				return
			}

			if (owner) leave()

			owner = next

			const found = keysUnder(prefix(next)).flatMap((key) => {
				const kept = stored(key)
				const change = parse(kept ?? '')

				// One that can't be read now may be later.
				if (!change && kept !== undefined) unkeep(key)

				return change
					? [{ key, change, by: next, settle: () => undefined }]
					: []
			})

			if (!found.length) return

			behind = true
			// One being sent keeps its place; the rest were made later than these.
			const at = running && line[0] === running ? 1 : 0

			line.splice(at, 0, ...found)
			show({
				changes: [...found.map(({ change }) => ({ change })), ...state.changes],
			})
			void pump()
		},

		// Whether changes here are a cook's who has to sign in again to send them.
		waitsForCook: () => owner !== undefined || keysUnder(`${name}:`).length > 0,

		leave,

		// Signed out: the next cook here mustn't send this one's.
		forget: () => {
			// Whoever's they are: a sign-out cut short is finished when the app is
			// next opened, before it knows whose.
			keysUnder(`${name}:`).forEach(unkeep)
			leave()
		},
	}
}
