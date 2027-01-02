import {
	afterEach,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from 'vite-plus/test'

import { createChangeQueue } from './change-queue'

// A device's storage, which outlives the page.
function makeStore(): Storage {
	const kept = new Map<string, string>()

	return {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => void kept.set(key, value),
		removeItem: (key) => void kept.delete(key),
		clear: () => kept.clear(),
		key: (at) => [...kept.keys()][at] ?? null,
		get length() {
			return kept.size
		},
	}
}

const world = {
	store: makeStore(),
	signal: true,
	sent: new Array<string>(),
	refused: vi.fn(),
}

const startApp = () =>
	createChangeQueue<string, string>({
		name: 'test',
		send: async (change) => {
			if (!world.signal) throw new TypeError('Failed to fetch')

			if (change === 'bad') throw new Error('no such line')
			world.sent.push(change)

			return `did ${change}`
		},
		parse: (kept) => JSON.parse(kept),
		store: () => world.store,
		onRefused: world.refused,
	})

// The app, opened by a cook.
function openApp(owner = 'cook') {
	const queue = startApp()

	queue.open(owner)

	return queue
}

const shown = (queue: ReturnType<typeof openApp>) =>
	queue.read().changes.map(({ change }) => change)

describe('change queue', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		world.store = makeStore()
		world.signal = true
		world.sent = []
		world.refused.mockClear()
	})

	afterEach(() => vi.useRealTimers())

	test('sends in order, and says what came of each', async () => {
		const queue = openApp()
		const landed = vi.fn()

		const outcomes = await Promise.all([
			queue.add('a', landed),
			queue.inTurn(async () => world.sent.push('between')),
			queue.add('b'),
		])

		expect(outcomes).toEqual(['saved', 2, 'saved'])
		expect(world.sent).toEqual(['a', 'between', 'b'])
		expect(landed).toHaveBeenCalledWith('did a')
		expect(queue.landings()).toBe(2)
		expect(world.store).toHaveLength(0)
	})

	test('waits with no signal, and sends by itself once there is one', async () => {
		const queue = openApp()
		const landed = vi.fn()
		const recovered = vi.fn()

		queue.onRecovered(recovered)
		world.signal = false
		expect(await queue.add('a', landed)).toBe('waiting')
		expect(await queue.add('b')).toBe('waiting')
		expect(queue.read().stalled).toBe(true)
		// A page that loads meanwhile isn't held up.
		await queue.settled()

		world.signal = true
		await vi.advanceTimersByTimeAsync(60_000)
		expect(world.sent).toEqual(['a', 'b'])
		expect(landed).toHaveBeenCalledWith('did a')
		expect(queue.read().stalled).toBe(false)
		expect(recovered).toHaveBeenCalledTimes(1)
		expect(world.refused).not.toHaveBeenCalled()
	})

	test('takes up what was left when the app was closed, for that cook only', async () => {
		world.signal = false

		const before = openApp()

		await before.add('a')
		await before.add('b')

		const other = openApp('someone else')

		expect(shown(other)).toEqual([])

		const after = openApp()

		expect(shown(after)).toEqual(['a', 'b'])
		await vi.advanceTimersByTimeAsync(0)
		world.signal = true
		after.retry()
		await after.settled()
		await vi.advanceTimersByTimeAsync(0)
		expect(world.sent).toEqual(['a', 'b'])

		// The first page, still open, finds them sent.
		before.retry()
		await vi.advanceTimersByTimeAsync(0)
		expect(world.sent).toEqual(['a', 'b'])
		expect(before.read().stalled).toBe(false)
	})

	test('the next cook on the same page never sends the last one’s', async () => {
		const queue = openApp()

		world.signal = false
		await queue.add('a')
		queue.leave()
		world.signal = true
		// Before the page knows who signed in.
		await queue.add('b')
		queue.open('someone else')
		await vi.advanceTimersByTimeAsync(60_000)
		expect(world.sent).toEqual(['b'])

		// Still there for the first, once they're back.
		queue.open('cook')
		await queue.settled()
		expect(world.sent).toEqual(['b', 'a'])
	})

	test('drops only what the server refuses', async () => {
		const queue = openApp()

		const outcomes = await Promise.all([queue.add('bad'), queue.add('good')])

		expect(outcomes).toEqual(['refused', 'saved'])
		expect(shown(queue)).toEqual(['good'])
		expect(world.refused).toHaveBeenCalledTimes(1)
		expect(world.store).toHaveLength(0)
	})

	test('work that can’t be kept fails rather than waiting', async () => {
		const queue = openApp()

		world.signal = false
		void queue.add('a')

		await expect(queue.inTurn(async () => 'done')).rejects.toThrow('no signal')
	})

	test('forgets everything at sign-out', async () => {
		const queue = openApp()

		world.signal = false
		await queue.add('a')
		queue.forget()
		world.signal = true
		await vi.advanceTimersByTimeAsync(60_000)

		expect(shown(queue)).toEqual([])
		expect(shown(openApp())).toEqual([])
		expect(world.sent).toEqual([])
	})

	test('finishes a sign-out that was cut short, before anyone else signs in', async () => {
		world.signal = false
		await openApp('me').add('a')
		world.signal = true

		// Opened again with nobody signed in, then by the next cook on this phone,
		// who goes by the same name.
		startApp().forget()

		const next = openApp('me')

		await next.settled()
		expect(world.sent).toEqual([])
	})
})
