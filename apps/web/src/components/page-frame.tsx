import { cn } from '@/lib/utils/ui'

// Every page: on a phone, a band of blue that says where you are, and the page itself, on
// warm paper under it. Wide, where the header has the blue, it is all paper.
export function PageFrame({
	title,
	end,
	head,
	wide = false,
	children,
	className,
	...props
}: Omit<React.ComponentProps<'main'>, 'title'> & {
	// The page's name, with what it offers across from it.
	title?: React.ReactNode
	end?: React.ReactNode
	// What the band holds besides, or in the name's place.
	head?: React.ReactNode
	// As wide as the header, for a page laid out in columns.
	wide?: boolean
}) {
	return (
		<main className="flex min-w-0 flex-1 flex-col" {...props}>
			<header className="bg-frame text-frame-foreground pt-notch md:bg-background md:text-foreground">
				<div
					className={cn(
						'mx-auto flex flex-col px-6 pt-4 pb-5 md:px-10 md:pb-0',
						wide ? 'max-w-6xl md:pt-0' : 'max-w-3xl md:pt-8',
					)}
				>
					{title ? (
						<div className="flex min-h-12 items-center justify-between gap-3">
							<h1 className="min-w-0 truncate text-4xl">{title}</h1>
							{end}
						</div>
					) : null}
					{head}
				</div>
			</header>
			<div className="bg-background flex-1">
				<div
					className={cn(
						'mx-auto flex flex-col gap-6 px-6 pt-6 pb-28 md:px-10 md:pt-8',
						wide ? 'max-w-6xl' : 'max-w-3xl',
						className,
					)}
				>
					{children}
				</div>
			</div>
		</main>
	)
}
