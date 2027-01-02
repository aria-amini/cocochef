import { usePlanWrites } from '@cocochef/shared/cooking/use-plans'
import { useTicks } from '@cocochef/shared/cooking/use-ticks'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, test, vi } from 'vite-plus/test'
import { render } from 'vitest-browser-react'

type Command = { action: string; item?: string; done?: boolean }

type HeldStart = { start?: Promise<boolean> | undefined }

const server = vi.hoisted(() => {
	const checked: string[] = []
	const sent: string[] = []

	// The first start waits here, then goes through or fails.
	const first: HeldStart = {}

	return { active: false, planned: false, checked, sent, first }
})

vi.mock('@/lib/cooking/server', async (original) => ({
	...(await original<object>()),
	startCook: async () => {
		server.sent.push('cook')

		const { start } = server.first
		server.first.start = undefined

		if (start && !(await start)) throw new Error('offline')

		server.active = true
		server.planned = true
	},
	getCooking: async () => ({
		active: server.active,
		checked: [...server.checked],
	}),
	updateCooking: async ({ data }: { data: Command }) => {
		server.sent.push(data.item ?? data.action)

		if (data.action === 'start') {
			const { start } = server.first
			server.first.start = undefined

			if (start && !(await start)) throw new Error('offline')

			server.active = true
		} else if (!server.active) throw new Error('Start cooking first')
		else if (data.item) {
			server.checked = server.checked.filter((item) => item !== data.item)

			if (data.done) server.checked.push(data.item)
		}
	},
}))

function Ticks({ name }: { name: string }) {
	const { checked, toggle } = useTicks('dal')

	return (
		<fieldset aria-label={name}>
			{['s0', 's1'].map((item) => (
				<button key={item} type="button" onClick={() => toggle(item)}>
					{item} {checked.has(item) ? 'done' : 'to do'}
				</button>
			))}
		</fieldset>
	)
}

function Start() {
	const { start } = usePlanWrites()

	return (
		<button type="button" onClick={() => void start('dal').catch(() => {})}>
			start cooking
		</button>
	)
}

const show = () =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<Ticks name="one" />
			<Ticks name="two" />
			<Start />
		</QueryClientProvider>,
	)

beforeEach(() => {
	server.active = false
	server.planned = false
	server.checked = []
	server.sent = []
	server.first.start = undefined
})

function holdStart() {
	let land = (_works: boolean) => {}

	server.first.start = new Promise((resolve) => {
		land = resolve
	})

	return (works: boolean) => land(works)
}

test('a tick after a start that failed starts cooking itself', async () => {
	const land = holdStart()
	const screen = await show()
	const one = screen.getByRole('group', { name: 'one' })

	await one.getByRole('button', { name: /s0/ }).click()
	await one.getByRole('button', { name: /s1/ }).click()
	land(false)

	await expect.poll(() => server.checked).toEqual(['s1'])
	await expect.element(one.getByText('s0 to do')).toBeVisible()
	await expect.element(one.getByText('s1 done')).toBeVisible()
})

test('the same recipe shown twice agrees on what is ticked', async () => {
	const land = holdStart()
	const screen = await show()
	const one = screen.getByRole('group', { name: 'one' })
	const two = screen.getByRole('group', { name: 'two' })

	await one.getByRole('button', { name: /s0/ }).click()
	await expect.element(two.getByText('s0 done')).toBeVisible()
	await two.getByRole('button', { name: /s1/ }).click()
	land(true)

	await expect.poll(() => server.checked).toEqual(['s0', 's1'])
	await expect.element(one.getByText('s0 done')).toBeVisible()
	await expect.element(one.getByText('s1 done')).toBeVisible()
	expect(server.sent).toEqual(['start', 's0', 's1'])
})

test('a tick made while the cook is still starting is kept when that fails', async () => {
	const land = holdStart()
	const screen = await show()
	const one = screen.getByRole('group', { name: 'one' })

	await screen.getByRole('button', { name: 'start cooking' }).click()
	await expect.poll(() => server.sent).toEqual(['cook'])
	await one.getByRole('button', { name: /s0/ }).click()
	land(false)

	await expect.poll(() => server.checked).toEqual(['s0'])
	expect(server.planned).toBe(true)
	await expect.element(one.getByText('s0 done')).toBeVisible()
})

test('a tick made while the cook is starting does not start it again', async () => {
	const land = holdStart()
	const screen = await show()
	const one = screen.getByRole('group', { name: 'one' })

	await screen.getByRole('button', { name: 'start cooking' }).click()
	await expect.poll(() => server.sent).toEqual(['cook'])
	await one.getByRole('button', { name: /s0/ }).click()
	land(true)

	await expect.poll(() => server.checked).toEqual(['s0'])
	expect(server.sent).toEqual(['cook', 's0'])
})
