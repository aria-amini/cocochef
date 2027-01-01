// Where no admin is set, no one is one, a visitor without an account included.
export function isAdmin(viewerId: string | undefined, adminId = '') {
	return adminId !== '' && viewerId === adminId
}
