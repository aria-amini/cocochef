import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular'
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold'
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold'
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold'

// The website's font. iOS has a file for each weight.
export const fonts = {
	Figtree_400Regular,
	Figtree_600SemiBold,
	Figtree_700Bold,
	Figtree_800ExtraBold,
}

const weights = {
	normal: 'Figtree_400Regular',
	semibold: 'Figtree_600SemiBold',
	bold: 'Figtree_700Bold',
	extrabold: 'Figtree_800ExtraBold',
} as const

const weightClass = /(?:^|\s)font-(normal|semibold|bold|extrabold)(?=\s|$)/g

// The font for what a class says of its weight, the last one winning. Code stays
// in the phone's own.
export function fontOf(className = '') {
	if (/(?:^|\s)font-mono(?=\s|$)/.test(className)) return undefined
	const said = [...className.matchAll(weightClass)].at(-1)?.[1] ?? 'normal'

	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the pattern names them.
	return { fontFamily: weights[said as keyof typeof weights] }
}
