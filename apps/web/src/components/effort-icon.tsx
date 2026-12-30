import type { EffortChoice } from '@cocochef/shared/discover/effort-choices'
import {
	BasketIcon,
	ClockIcon,
	CouchIcon,
	HouseIcon,
	ListChecksIcon,
	SnowflakeIcon,
	TimerIcon,
} from '@phosphor-icons/react'

type Draw = (size: number) => React.ReactNode

const icons: Record<EffortChoice, Draw> = {
	'all home': (size) => <HouseIcon size={size} aria-hidden />,
	'a few to buy': (size) => <BasketIcon size={size} aria-hidden />,
	'30 minutes': (size) => <TimerIcon size={size} aria-hidden />,
	'an hour': (size) => <ClockIcon size={size} aria-hidden />,
	'few ingredients': (size) => <ListChecksIcon size={size} aria-hidden />,
	'hands off': (size) => <CouchIcon size={size} aria-hidden />,
	'freezes well': (size) => <SnowflakeIcon size={size} aria-hidden />,
}

const byName = new Map<string, Draw>(Object.entries(icons))

// A picture for how much a recipe asks.
export function EffortIcon({ name, size }: { name: string; size: number }) {
	return byName.get(name)?.(size)
}
