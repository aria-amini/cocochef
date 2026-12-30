import { CaretRightIcon } from '@phosphor-icons/react'
import { Link, type LinkProps } from '@tanstack/react-router'
import { useId } from 'react'

const moreClassName =
	'text-secondary-foreground hover:text-foreground -my-2 flex min-h-11 shrink-0 items-center gap-1 text-base font-semibold transition-colors'

// One part of a page: its name, the way to all of it across from that, and
// what it holds.
export function PageSection({
	title,
	end,
	children,
}: {
	title: string
	end?: React.ReactNode
	children: React.ReactNode
}) {
	const id = useId()

	return (
		<section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
			<div className="flex min-h-7 items-center justify-between gap-3">
				<h2 id={id} className="text-xl">
					{title}
				</h2>
				{end}
			</div>
			{children}
		</section>
	)
}

export function MoreLink({
	children,
	...link
}: LinkProps & { children: React.ReactNode }) {
	return (
		<Link {...link} className={moreClassName}>
			{children}
			<CaretRightIcon size={14} weight="bold" aria-hidden />
		</Link>
	)
}

export function MoreButton({
	children,
	onClick,
}: {
	children: React.ReactNode
	onClick: () => void
}) {
	return (
		<button type="button" onClick={onClick} className={moreClassName}>
			{children}
			<CaretRightIcon size={14} weight="bold" aria-hidden />
		</button>
	)
}
