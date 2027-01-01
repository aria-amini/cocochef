import { expect, test } from 'vite-plus/test'

import { isAdmin } from './access'

test('only the named account is the admin', () => {
	expect(isAdmin('aria', 'aria')).toBe(true)
	expect(isAdmin('friend', 'aria')).toBe(false)
	expect(isAdmin(undefined, 'aria')).toBe(false)
})

test('no one is where none is named', () => {
	expect(isAdmin(undefined, undefined)).toBe(false)
	expect(isAdmin('', '')).toBe(false)
})
