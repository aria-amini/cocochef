import { RobotIcon, XIcon } from '@phosphor-icons/react'
import { Link, useRouterState } from '@tanstack/react-router'
import { useState, useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/button'
import { useAgents } from '@/lib/mcp/use-agents'

const closedKey = 'agent-tip-closed'

// A browser that keeps nothing shows it again next time.
function wasClosed() {
	try {
		return localStorage.getItem(closedKey) !== null
	} catch {
		return false
	}
}

function keepClosed() {
	try {
		localStorage.setItem(closedKey, '1')
	} catch {
		// Closed for now is all there is.
	}
}

const never = () => () => undefined

// On every page until a cook has one or closes this, but where it leads: that an agent can look around this
// kitchen, and the way to let it. In the corner, where nothing on the page moves
// it. Settings has the same way in.
export function AskAgent() {
	const [closed, setClosed] = useState(false)
	// The server can't tell, so it waits for the browser.
	const before = useSyncExternalStore(never, wasClosed, () => true)

	const { data: agents } = useAgents()

	const there = useRouterState({
		select: ({ location }) => location.pathname === '/settings/agent',
	})

	// Until it's known that there are none, it waits.
	if (closed || before || there || agents?.length !== 0) return null

	return (
		<div className="animate-in slide-in-from-bottom-4 fade-in fixed right-6 bottom-6 z-10 hidden duration-500 motion-reduce:animate-none lg:block">
			<Link
				to="/settings/agent"
				className="group bg-frame text-frame-foreground flex min-h-14 items-center gap-3 rounded-xl pr-6 pl-3 text-base font-bold shadow-md transition-transform motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-95"
			>
				{/* It perks up when a mouse comes by. */}
				<span className="bg-kitchen-yolk text-foreground grid size-10 place-items-center rounded-md">
					<RobotIcon
						size={28}
						weight="duotone"
						aria-hidden
						className="transition-transform duration-300 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-12"
					/>
				</span>
				automate with Claude
			</Link>
			<span className="absolute -top-3 -right-2">
				<Button
					variant="outline"
					size="icon-sm"
					docked
					aria-label="hide this tip"
					onClick={() => {
						keepClosed()
						setClosed(true)
					}}
				>
					<XIcon weight="bold" aria-hidden />
				</Button>
			</span>
		</div>
	)
}
