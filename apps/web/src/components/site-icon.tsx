import { siteLogoForUrl } from '@cocochef/shared/import/sites'

import { cn } from '@/lib/utils/ui'

// The small logo of the site a recipe came from, or nothing when we have none.
export function SiteIcon({
	url,
	className,
}: {
	url: string | undefined
	className?: string
}) {
	const logo = siteLogoForUrl(url)

	return logo ? (
		<img
			src={logo}
			alt=""
			className={cn('size-4 shrink-0 object-contain', className)}
		/>
	) : null
}

// Who a recipe is from, so a cook knows whether to trust it: the site's logo
// and name. Nothing for one written here.
export function SiteName({
	url,
	name,
}: {
	url: string | null | undefined
	name: string | undefined
}) {
	if (!name) return null

	return (
		<span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
			<SiteIcon url={url ?? undefined} />
			<span className="truncate">{name}</span>
		</span>
	)
}
