import { siteLogoForUrl } from '@cocochef/shared/import/sites'
import { Image } from 'expo-image'
import { View } from 'react-native'

import { Text } from '~/components/ui'
import { serverUrl } from '~/lib/server'

// The small logo of the site a recipe came from, or nothing when we have none.
export function SiteIcon({ url }: { url: string | undefined }) {
	const logo = siteLogoForUrl(url)

	return logo ? (
		<Image
			source={`${serverUrl}${logo}`}
			style={{ width: 16, height: 16 }}
			contentFit="contain"
			accessible={false}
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
		<View className="flex-row items-center gap-1.5">
			<SiteIcon url={url ?? undefined} />
			<Text numberOfLines={1} className="shrink text-xs font-semibold">
				{name}
			</Text>
		</View>
	)
}
