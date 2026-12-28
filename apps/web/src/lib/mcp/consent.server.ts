import { and, desc, eq, lte } from 'drizzle-orm'

import { type Database, getDb } from '@/db/connection'
import {
	oauthAccessToken,
	oauthClient,
	oauthConsent,
	oauthRefreshToken,
} from '@/db/schema'

// The agents a cook has let in, newest first.
export async function listAgentsForUser(
	userId: string,
	database: Database = getDb(),
) {
	return database
		.select({
			clientId: oauthConsent.clientId,
			name: oauthClient.name,
			redirectUris: oauthClient.redirectUris,
			since: oauthConsent.createdAt,
		})
		.from(oauthConsent)
		.innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
		.where(eq(oauthConsent.userId, userId))
		.orderBy(desc(oauthConsent.createdAt))
}

// Whether the yes a token was issued under still stands. A signed token
// outlives it by up to an hour, so every request asks, and a later yes doesn't
// bring back a token from before it. `issuedAt` is the token's, in seconds.
export async function agentAllowed(
	userId: string,
	clientId: string,
	issuedAt: number,
	database: Database = getDb(),
) {
	const [consent] = await database
		.select({ id: oauthConsent.id })
		.from(oauthConsent)
		.where(
			and(
				eq(oauthConsent.userId, userId),
				eq(oauthConsent.clientId, clientId),
				lte(oauthConsent.createdAt, new Date(issuedAt * 1000)),
			),
		)
		.limit(1)

	return consent !== undefined
}

// Takes the yes back, and the tokens with it.
export async function dropAgentForUser(
	userId: string,
	clientId: string,
	database: Database = getDb(),
) {
	await database.transaction(async (tx) => {
		for (const table of [oauthConsent, oauthAccessToken, oauthRefreshToken])
			await tx
				.delete(table)
				.where(and(eq(table.userId, userId), eq(table.clientId, clientId)))
	})
}
