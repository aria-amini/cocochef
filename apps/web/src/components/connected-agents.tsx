import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import {
	SettingsGroup,
	settingsRowClassName,
} from '@/components/settings-group'
import { Button } from '@/components/ui/button'
import { dropAgent, listAgents } from '@/lib/mcp/server'

const agentsKey = ['connected-agents']

// The agents that can see this kitchen, each with a way to shut it out.
// Nothing until there is one.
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

	if (!agents.data?.length) return null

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
			title="connected agents"
			hint="they can see your recipes, pantry and grocery list."
		>
			{agents.data.map((agent) => (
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
		</SettingsGroup>
	)
}
