import { useState, useSyncExternalStore } from 'react'

import { SignInDialog } from '@/components/sign-in-dialog'
import { Button } from '@/components/ui/button'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog'

// Asked for by the editor once the recipe it made is on screen.
let asked = false

const listeners = new Set<() => void>()

function ask(next: boolean) {
	asked = next
	listeners.forEach((listener) => listener())
}

export const warnGuest = () => ask(true)

function subscribe(listener: () => void) {
	listeners.add(listener)

	return () => {
		listeners.delete(listener)
	}
}

// Said when a guest makes a recipe: it's saved, but only this browser can open it
// until they have an account, which everything they've made moves to.
export function KeepRecipeDialog() {
	const [signingUp, setSigningUp] = useState(false)

	const open = useSyncExternalStore(
		subscribe,
		() => asked,
		() => false,
	)

	return (
		<>
			<Dialog open={open} onOpenChange={ask}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>only saved in this browser</DialogTitle>
						<DialogDescription>
							clear its data or switch devices and your recipe is gone. make an
							account to keep it and have it everywhere. what you&apos;ve made
							here comes with you.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => ask(false)}>
							not now
						</Button>
						<Button
							onClick={() => {
								ask(false)
								setSigningUp(true)
							}}
						>
							create an account
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<SignInDialog open={signingUp} onOpenChange={setSigningUp} />
		</>
	)
}
