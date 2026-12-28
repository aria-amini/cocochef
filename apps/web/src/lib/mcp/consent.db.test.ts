import {
	describe,
	expect,
	test,
	type Database,
} from '@tests/support/fixtures/db'

import { oauthClient, oauthConsent, oauthRefreshToken, user } from '@/db/schema'

import {
	agentAllowed,
	dropAgentForUser,
	listAgentsForUser,
} from './consent.server'

// Tokens and a cook's yes are both dated in whole seconds.
const at = (seconds: number) => new Date(seconds * 1000)

async function seedCook(db: Database) {
	const id = crypto.randomUUID()
	const now = new Date()

	await db.insert(user).values({
		id,
		name: 'Test Cook',
		email: `${id}@example.com`,
		createdAt: now,
		updatedAt: now,
	})

	return id
}

// The cook says yes to the agent, and it holds a token to keep looking with.
async function letIn(
	db: Database,
	userId: string,
	clientId: string,
	yes: number,
) {
	const now = at(yes)
	const scopes = ['kitchen:read']

	await db.insert(oauthConsent).values({
		id: crypto.randomUUID(),
		clientId,
		userId,
		scopes,
		createdAt: now,
		updatedAt: now,
	})
	await db.insert(oauthRefreshToken).values({
		id: crypto.randomUUID(),
		token: crypto.randomUUID(),
		clientId,
		userId,
		scopes,
		createdAt: now,
		expiresAt: now,
	})
}

describe('agents let into a kitchen', () => {
	test('one cook shutting an agent out leaves it another cook’s', async ({
		db,
	}) => {
		const clientId = crypto.randomUUID()

		await db.insert(oauthClient).values({
			id: crypto.randomUUID(),
			clientId,
			name: 'Test Agent',
			redirectUris: ['http://127.0.0.1/cb'],
		})

		const [cook, other] = [await seedCook(db), await seedCook(db)]

		const first = 1_800_000_000
		const later = first + 60

		expect(await agentAllowed(cook, clientId, first, db)).toBe(false)

		await letIn(db, cook, clientId, first)
		await letIn(db, other, clientId, first)

		expect(await agentAllowed(cook, clientId, first, db)).toBe(true)
		expect(await listAgentsForUser(cook, db)).toMatchObject([
			{ clientId, name: 'Test Agent' },
		])

		await dropAgentForUser(cook, clientId, db)

		expect(await agentAllowed(cook, clientId, first, db)).toBe(false)
		expect(await agentAllowed(other, clientId, first, db)).toBe(true)

		// The tokens go too, so it can't come back by itself.
		const held = await db.select().from(oauthRefreshToken)

		expect(held.map((token) => token.userId)).toEqual([other])

		// Let back in, a token from before the disconnect still doesn't work.
		await letIn(db, cook, clientId, later)

		expect(await agentAllowed(cook, clientId, first, db)).toBe(false)
		expect(await agentAllowed(cook, clientId, later, db)).toBe(true)
	})
})
