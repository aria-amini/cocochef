import { siteNameFor } from '@/lib/discover/sites'
import { resolveStoredImage } from '@/lib/s3'

import {
	listCookedForUser,
	listInProgressForUser,
	listMyDishesForUser,
} from './plans'

// Uploaded photos are stored as keys, and need a fetchable address; one that
// can't be signed is left off. Each says the site it is from, if any.
const withPhotos = <
	Dish extends { imageUrl: string | null; sourceUrl: string | null },
>(
	dishes: Dish[],
) =>
	Promise.all(
		dishes.map(async (dish) => ({
			...dish,
			siteName: siteNameFor(dish.sourceUrl),
			imageUrl: dish.imageUrl
				? await resolveStoredImage(dish.imageUrl).catch(() => null)
				: null,
		})),
	)

// The recipes in progress, ready to draw.
export const inProgressWithPhotos = async (userId: string) =>
	withPhotos(await listInProgressForUser(userId))

// The last meals cooked, ready to draw.
export const cookedWithPhotos = async (userId: string) =>
	withPhotos(await listCookedForUser(userId))

// The cook's own dishes for home, ready to draw.
export const myDishesWithPhotos = async (userId: string, limit: number) =>
	withPhotos(await listMyDishesForUser(userId, limit))
