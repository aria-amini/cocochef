import { TrashIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { toast } from 'sonner'

import {
	SettingsGroup,
	settingsActionClassName,
} from '@/components/settings-group'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'
import { authClient } from '@/lib/auth/client'

// The way out for good: the account, and everything in it, with no undo.
// Better Auth asks a session older than a day to sign in again first, so the
// person deleting is the person who owns it.
export function DeleteAccount() {
	const [open, setOpen] = useState(false)
	const [deleting, setDeleting] = useState(false)

	const deleteAccount = async () => {
		setDeleting(true)

		try {
			const { error } = await authClient.deleteUser()

			if (error?.code === 'SESSION_EXPIRED') {
				const signedOut = await authClient.signOut()

				if (signedOut.error) throw new Error(signedOut.error.message)
				toast.error('sign in again, then delete your account')
				window.location.assign('/auth/login')

				return
			}

			if (error) throw new Error(error.message)
			// A full load, as on signing out: the caches were read for this account.
			window.location.assign('/')
		} catch {
			toast.error("couldn't delete your account — try again")
			setDeleting(false)
		}
	}

	return (
		<>
			<SettingsGroup>
				<button
					type="button"
					onClick={() => setOpen(true)}
					className={settingsActionClassName}
				>
					<span className="flex-1">delete account</span>
					<TrashIcon size={16} weight="bold" aria-hidden />
				</button>
			</SettingsGroup>
			<Dialog open={open} onOpenChange={deleting ? undefined : setOpen}>
				<DialogContent showCloseButton={false}>
					<DialogHeader>
						<DialogTitle>delete your account?</DialogTitle>
						<DialogDescription>
							this deletes your account, your recipes, pantry, grocery list,
							notes and photos for good, and stops the links to your profile,
							recipes and grocery list. anyone who saved one of your public
							recipes or has it in progress keeps a copy. there is no undo.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={deleting}
							onClick={() => setOpen(false)}
						>
							keep it
						</Button>
						<Button
							variant="destructive"
							disabled={deleting}
							onClick={() => void deleteAccount()}
						>
							{deleting ? 'deleting…' : 'delete account'}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
