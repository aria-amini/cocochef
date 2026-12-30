import type { PantryLevel } from './model'

type Amount = { level: PantryLevel; quantity?: number | null | undefined }

// How much there was before the cook said a food is home, for undo: the count
// that write found, which another device may have changed since this one read
// it. Only a count of none is lost by saying there's plenty.
export function beforeKept(read: Amount, now: Amount, leveled: boolean) {
	return {
		level: leveled ? read.level : now.level,
		quantity: now.quantity ?? (leveled && read.quantity === 0 ? 0 : null),
	}
}
