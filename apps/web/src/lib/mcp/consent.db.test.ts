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
async function letIn(db: Database, userId: string, clientId: string) {
	const now = new Date()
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

		expect(await agentAllowed(cook, clientId, db)).toBe(false)

		await letIn(db, cook, clientId)
		await letIn(db, other, clientId)

		expect(await agentAllowed(cook, clientId, db)).toBe(true)
		expect(await listAgentsForUser(cook, db)).toMatchObject([
			{ clientId, name: 'Test Agent' },
		])

		await dropAgentForUser(cook, clientId, db)

		expect(await agentAllowed(cook, clientId, db)).toBe(false)
		expect(await agentAllowed(other, clientId, db)).toBe(true)

		// The tokens go too, so it can't come back by itself.
		const held = await db.select().from(oauthRefreshToken)

		expect(held.map((token) => token.userId)).toEqual([other])
	})
})
