import { plansSettled } from '@cocochef/shared/cooking/use-plans'
import { groceryChanges } from '@cocochef/shared/groceries/in-turn'

import { authClient } from './client'

// Before anyone signs in: what a guest changed has to have reached the server to
// move to their account, as the guest it was kept for is then gone. Throws if some
// of it can't be sent.
export async function guestSaved() {
	const { data, error } = await authClient.getSession({
		fetchOptions: { timeout: 10_000 },
	})

	if (error) throw new Error(error.message)

	// What a cook left unsent when their session ran out waits for them instead.
	if (data ? !data.user.isAnonymous : groceryChanges.waitsForCook()) return

	// The sign-in pages don't take up what an earlier page left unsent.
	if (data) groceryChanges.open(data.user.id)

	const [sent] = await Promise.all([groceryChanges.drain(), plansSettled()])

	if (!sent) throw new Error('some changes are not saved yet')
}
