import {
	boolean,
	foreignKey,
	index,
	integer,
	jsonb,
	snakeCase,
	text,
	timestamp,
	uniqueIndex,
} from 'drizzle-orm/pg-core'

export const user = snakeCase.table(
	'user',
	{
		id: text().primaryKey().notNull(),
		name: text().notNull(),
		email: text().notNull(),
		emailVerified: boolean().default(false).notNull(),
		image: text(),
		// A guest: a visitor who kept something before making an account.
		isAnonymous: boolean().default(false).notNull(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		updatedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [uniqueIndex('user_email_index').on(table.email)],
)

export const session = snakeCase.table(
	'session',
	{
		id: text().primaryKey().notNull(),
		userId: text().notNull(),
		token: text().notNull(),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		ipAddress: text(),
		userAgent: text(),
		// better-auth admin plugin: set while an admin is impersonating this
		// session's user; cleared by stopImpersonating.
		impersonatedBy: text(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		updatedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [
		uniqueIndex('session_token_index').on(table.token),
		index('session_user_id_index').on(table.userId),
		foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: 'session_user_id_fk',
		}).onDelete('cascade'),
	],
)

export const account = snakeCase.table(
	'account',
	{
		id: text().primaryKey().notNull(),
		userId: text().notNull(),
		accountId: text().notNull(),
		providerId: text().notNull(),
		accessToken: text(),
		refreshToken: text(),
		accessTokenExpiresAt: timestamp({
			withTimezone: true,
		}),
		refreshTokenExpiresAt: timestamp({
			withTimezone: true,
		}),
		scope: text(),
		idToken: text(),
		password: text(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		updatedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [
		index('account_user_id_index').using('btree', table.userId),
		uniqueIndex('account_provider_account_index').on(
			table.providerId,
			table.accountId,
		),
		foreignKey({
			columns: [table.userId],
			foreignColumns: [user.id],
			name: 'account_user_id_fk',
		}).onDelete('cascade'),
	],
)

export const verification = snakeCase.table(
	'verification',
	{
		id: text().primaryKey().notNull(),
		identifier: text().notNull(),
		value: text().notNull(),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		updatedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [index('verification_identifier_index').on(table.identifier)],
)

// A phone asking to be signed in, until the cook approves it in the browser.
export const deviceCode = snakeCase.table(
	'device_code',
	{
		id: text().primaryKey().notNull(),
		deviceCode: text().notNull(),
		userCode: text().notNull(),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		status: text().notNull(),
		lastPolledAt: timestamp({ withTimezone: true }),
		pollingInterval: integer(),
		clientId: text(),
		scope: text(),
	},
	(table) => [
		uniqueIndex('device_code_device_code_index').on(table.deviceCode),
		uniqueIndex('device_code_user_code_index').on(table.userCode),
	],
)

// The keys that sign what an agent signs in with.
export const jwks = snakeCase.table('jwks', {
	id: text().primaryKey().notNull(),
	publicKey: text().notNull(),
	privateKey: text().notNull(),
	createdAt: timestamp({ withTimezone: true }).notNull(),
	expiresAt: timestamp({ withTimezone: true }),
	alg: text(),
	crv: text(),
})

// Signing in agents, as Better Auth's OAuth provider lays it out: an app that
// asks to see kitchens,
export const oauthClient = snakeCase.table(
	'oauth_client',
	{
		id: text().primaryKey().notNull(),
		clientId: text().notNull().unique(),
		clientSecret: text(),
		clientDiscoveryId: text(),
		disabled: boolean(),
		skipConsent: boolean(),
		enableEndSession: boolean(),
		subjectType: text(),
		scopes: text().array(),
		clientCredentialsScopes: text().array(),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		createdAt: timestamp({ withTimezone: true }),
		updatedAt: timestamp({ withTimezone: true }),
		name: text(),
		uri: text(),
		icon: text(),
		contacts: text().array(),
		tos: text(),
		policy: text(),
		softwareId: text(),
		softwareVersion: text(),
		softwareStatement: text(),
		redirectUris: text().array().notNull(),
		postLogoutRedirectUris: text().array(),
		backchannelLogoutUri: text(),
		backchannelLogoutSessionRequired: boolean(),
		tokenEndpointAuthMethod: text(),
		applicationType: text(),
		jwks: text(),
		jwksUri: text(),
		grantTypes: text().array(),
		responseTypes: text().array(),
		requirePKCE: boolean(),
		dpopBoundAccessTokens: boolean(),
		referenceId: text(),
		metadata: jsonb(),
	},
	(table) => [index('oauth_client_user_id_index').on(table.userId)],
)

// what it asks for, which is only /mcp,
export const oauthResource = snakeCase.table('oauth_resource', {
	id: text().primaryKey().notNull(),
	identifier: text().notNull().unique(),
	name: text().notNull(),
	accessTokenTtl: integer(),
	refreshTokenTtl: integer(),
	signingAlgorithm: text(),
	signingKeyId: text(),
	allowedScopes: text().array(),
	customClaims: jsonb(),
	dpopBoundAccessTokensRequired: boolean(),
	disabled: boolean(),
	createdAt: timestamp({ withTimezone: true }),
	updatedAt: timestamp({ withTimezone: true }),
	policyVersion: integer(),
	metadata: jsonb(),
})

export const oauthClientResource = snakeCase.table(
	'oauth_client_resource',
	{
		id: text().primaryKey().notNull(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, {
				onDelete: 'cascade',
			}),
		resourceId: text()
			.notNull()
			.references(() => oauthResource.identifier, {
				onDelete: 'cascade',
			}),
		metadata: jsonb(),
		createdAt: timestamp({ withTimezone: true }),
	},
	(table) => [
		index('oauth_client_resource_client_id_index').on(table.clientId),
		index('oauth_client_resource_resource_id_index').on(table.resourceId),
		uniqueIndex('oauth_client_resource_pair_index').on(
			table.clientId,
			table.resourceId,
		),
	],
)

// the tokens it holds,
export const oauthRefreshToken = snakeCase.table(
	'oauth_refresh_token',
	{
		id: text().primaryKey().notNull(),
		token: text().notNull().unique(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, {
				onDelete: 'cascade',
			}),
		sessionId: text().references(() => session.id, { onDelete: 'set null' }),
		userId: text()
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		referenceId: text(),
		authorizationCodeId: text(),
		resources: text().array(),
		requestedUserInfoClaims: text().array(),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		revoked: timestamp({ withTimezone: true }),
		rotatedAt: timestamp({ withTimezone: true }),
		rotationReplayResponse: text(),
		rotationReplayExpiresAt: timestamp({ withTimezone: true }),
		authTime: timestamp({ withTimezone: true }),
		confirmation: jsonb(),
		scopes: text().array().notNull(),
	},
	(table) => [
		index('oauth_refresh_token_client_id_index').on(table.clientId),
		index('oauth_refresh_token_session_id_index').on(table.sessionId),
		index('oauth_refresh_token_user_id_index').on(table.userId),
		index('oauth_refresh_token_authorization_code_id_index').on(
			table.authorizationCodeId,
		),
	],
)

export const oauthAccessToken = snakeCase.table(
	'oauth_access_token',
	{
		id: text().primaryKey().notNull(),
		token: text().notNull().unique(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, {
				onDelete: 'cascade',
			}),
		sessionId: text().references(() => session.id, { onDelete: 'set null' }),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		referenceId: text(),
		authorizationCodeId: text(),
		resources: text().array(),
		requestedUserInfoClaims: text().array(),
		refreshId: text().references(() => oauthRefreshToken.id, {
			onDelete: 'cascade',
		}),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		revoked: timestamp({ withTimezone: true }),
		confirmation: jsonb(),
		scopes: text().array().notNull(),
	},
	(table) => [
		index('oauth_access_token_client_id_index').on(table.clientId),
		index('oauth_access_token_session_id_index').on(table.sessionId),
		index('oauth_access_token_user_id_index').on(table.userId),
		index('oauth_access_token_authorization_code_id_index').on(
			table.authorizationCodeId,
		),
		index('oauth_access_token_refresh_id_index').on(table.refreshId),
	],
)

// and each cook's yes to it. Taking the yes back shuts the app out at once.
export const oauthConsent = snakeCase.table(
	'oauth_consent',
	{
		id: text().primaryKey().notNull(),
		clientId: text()
			.notNull()
			.references(() => oauthClient.clientId, {
				onDelete: 'cascade',
			}),
		userId: text().references(() => user.id, { onDelete: 'cascade' }),
		referenceId: text(),
		resources: text().array(),
		requestedUserInfoClaims: text().array(),
		scopes: text().array().notNull(),
		createdAt: timestamp({ withTimezone: true }).notNull(),
		updatedAt: timestamp({ withTimezone: true }).notNull(),
	},
	(table) => [
		index('oauth_consent_client_id_index').on(table.clientId),
		index('oauth_consent_user_id_index').on(table.userId),
	],
)

export const oauthClientAssertion = snakeCase.table('oauth_client_assertion', {
	id: text().primaryKey().notNull(),
	expiresAt: timestamp({ withTimezone: true }).notNull(),
})
