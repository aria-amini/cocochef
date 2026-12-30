import { CheckIcon, CopyIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

// How to let an agent look around the kitchen: the address to give it, and
// where Claude takes one.
export function AgentGuide({ address }: { address: string }) {
	const [copied, setCopied] = useState(false)

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(address)
			setCopied(true)
		} catch {
			toast.error("couldn't copy it — select it instead")
		}
	}

	return (
		<>
			<p>
				ask it what to cook tonight, or what you&apos;re out of. it can see your
				recipes, pantry and grocery list, and can&apos;t change anything.
			</p>
			<section aria-labelledby="agent-address" className="flex flex-col gap-2">
				<h2 id="agent-address" className="text-lg">
					your kitchen&apos;s address
				</h2>
				<div className="bg-card border-border flex items-center gap-3 rounded-xl border p-2 pl-4">
					<code className="min-w-0 flex-1 text-sm wrap-anywhere select-all">
						{address}
					</code>
					<Button onClick={() => void copy()}>
						{copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
						{copied ? 'copied' : 'copy'}
					</Button>
				</div>
			</section>
			<section aria-labelledby="agent-claude" className="flex flex-col gap-2">
				<h2 id="agent-claude" className="text-lg">
					in Claude
				</h2>
				<ol className="flex list-decimal flex-col gap-2 pl-5">
					<li>
						open{' '}
						<a
							href="https://claude.ai/customize/connectors"
							target="_blank"
							rel="noreferrer"
							className="text-secondary-foreground font-semibold underline underline-offset-2"
						>
							your connectors
						</a>
					</li>
					<li>pick add, then add custom connector</li>
					<li>paste the address</li>
					<li>come back here to say yes when it asks</li>
				</ol>
			</section>
			<p className="text-muted-foreground text-sm">
				other agents that take an MCP server work the same way.
			</p>
		</>
	)
}
