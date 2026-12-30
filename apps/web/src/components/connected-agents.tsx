import { CaretRightIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { toast } from 'sonner'

import {
	SettingsGroup,
	settingsActionClassName,
	settingsRowClassName,
} from '@/components/settings-group'
import { Button } from '@/components/ui/button'
import { dropAgent, listAgents } from '@/lib/mcp/server'

const agentsKey = ['connected-agents']

// The agents that can see this kitchen, each with a way to shut it out, and
// how to let one in.
export function ConnectedAgents() {
	const client = useQueryClient()
	const [dropping, setDropping] = useState<string>()

	const agents = useQuery({
		queryKey: agentsKey,
		queryFn: () => listAgents(),
	})

	if (agents.isLoadingError)
		return (
			<SettingsGroup title="connected agents">
				<div role="alert" className={settingsRowClassName}>
					<p className="flex-1">couldn&apos;t load your connected agents.</p>
					<Button variant="outline" onClick={() => void agents.refetch()}>
						try again
					</Button>
				</div>
			</SettingsGroup>
		)

	const count = agents.data?.length ?? 0

	const drop = async (clientId: string) => {
		setDropping(clientId)

		try {
			await dropAgent({ data: { clientId } })
			await client.invalidateQueries({ queryKey: agentsKey })
		} catch {
			toast.error("couldn't disconnect it — try again")
		} finally {
			setDropping(undefined)
		}
	}

	return (
		<SettingsGroup
			title={count ? 'connected agents' : 'agents'}
			hint="an agent can see your recipes, pantry and grocery list."
		>
			{agents.data?.map((agent) => (
				<div key={agent.clientId} className={settingsRowClassName}>
					<span className="flex min-w-0 flex-1 flex-col">
						<span className="truncate font-semibold">{agent.name}</span>
						<span className="text-muted-foreground text-sm wrap-anywhere">
							{agent.goesTo}
						</span>
					</span>
					<Button
						variant="outline"
						disabled={dropping !== undefined}
						onClick={() => void drop(agent.clientId)}
					>
						disconnect
					</Button>
				</div>
			))}
			<Link to="/settings/agent" className={settingsActionClassName}>
				<span className="flex-1">
					{count ? 'connect another' : 'connect Claude or another agent'}
				</span>
				<CaretRightIcon size={16} weight="bold" aria-hidden />
			</Link>
		</SettingsGroup>
	)
}
