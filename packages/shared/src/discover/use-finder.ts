import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { popularRecipes, type FoundRecipe } from '@/lib/discover/server'
import { importRecipe, peekRecipes } from '@/lib/import/server'
import { listShelf, removeSavedRecipe, saveRecipe } from '@/lib/recipes/server'

import {
	countParts,
	courseNames,
	coursesOf,
	fitsPicks,
	hasPicks,
	mealTags,
	type MealPicks,
	type MealTags,
	type PartCount,
	temperatureOf,
	temperatures,
} from '../assistant/meal-parts'
import type { RecipeSort } from '../recipes/loved'
import { matchesRecipeQuery } from '../recipes/model'
import { countEfforts, fitsEffort, minutesOf, toBuy } from './effort-choices'
import { asRecipeUrl, useOnlineRecipes } from './use-online-recipes'

type ShelfRecipe = Awaited<ReturnType<typeof listShelf>>['recipes'][number]

export type FinderOption =
	| { kind: 'recipe'; recipe: FoundRecipe }
	// Bring in this link and open it.
	| { kind: 'link'; url: string }
	// Start a recipe of your own with this name.
	| { kind: 'write'; title: string }

const shelfLimit = 5

// More than any recipe has to buy.
const unknownToBuy = 1000

// Enough to choose from, and few enough that writing your own stays in view.
export const foundLimit = 12

// How many result pages go to be read in the background at once.
const peekBatch = 4

// What a highlighted option is, so it stays highlighted when results arrive and
// move it down the list.
export function optionKey(option: FinderOption) {
	switch (option.kind) {
		case 'recipe':
			return `recipe:${option.recipe.recipeId ?? option.recipe.url}`
		case 'link':
			return `link:${option.url}`
		case 'write':
			return 'write'
	}
}

export function hostOf(url: string) {
	try {
		return new URL(url).hostname.replace(/^www\./, '')
	} catch {
		return url
	}
}

function fromShelf(recipe: ShelfRecipe): FoundRecipe {
	const owned = recipe.userId !== null

	return {
		recipeId: recipe.id,
		url: recipe.sourceUrl ?? undefined,
		title: recipe.title,
		imageUrl: recipe.imageUrl ?? undefined,
		// Named only while the source link is still set.
		siteName: recipe.sourceUrl ? hostOf(recipe.sourceUrl) : '',
		saved: true,
		draft: owned && !recipe.finalizedAt,
		ingredientMatches: [],
		rating:
			recipe.ratingValue !== null && recipe.ratingCount
				? { value: recipe.ratingValue, count: recipe.ratingCount }
				: undefined,
	}
}

// The parts of a meal a recipe was tagged with, or what its title names when
// the search sent none (a shelf glance); undefined when it isn't a meal.
function tagsOf(recipe: FoundRecipe): MealTags | undefined {
	return recipe.tags === undefined
		? mealTags(recipe.title)
		: (recipe.tags ?? undefined)
}

// Why a recipe is in the list, in a few words.
export function recipeNote(recipe: FoundRecipe) {
	const parts = [
		recipe.saved && recipe.draft ? 'draft' : '',
		recipe.siteName,
		recipe.ingredientMatches.length
			? `has ${recipe.ingredientMatches.join(', ')}`
			: '',
	]

	return parts.filter(Boolean).join(' · ')
}

// What narrows the finder's lists: the kinds of dish, parts of a meal, and
// sites, any number of each; and how they are ordered.
export type FinderFilters = {
	types?: readonly string[] | undefined
	temps?: readonly string[] | undefined
	efforts?: readonly string[] | undefined
	// The rating sorts ask the server.
	sort?: RecipeSort | undefined
	picks: MealPicks
	sites?: readonly string[] | undefined
}

// Every filter, in the row's order.
export type FilterKey =
	| 'type'
	| 'temp'
	| 'cuisine'
	| 'flavor'
	| 'protein'
	| 'effort'
	| 'site'

// One kind of filter: its name, what is picked, and what can be.
export type FilterChoices = {
	key: FilterKey
	label: string
	value: readonly string[]
	options: PartCount[]
	onPick: (names: string[]) => void
	// What each top choice of a tree holds, to name its caret.
	within?: string
}

// Finding a recipe: by its name or what's in it, by filters, or by its link.
// What the box holds and what narrows it are the caller's; the lists, what
// each filter would leave, and saving from a row are here.
export function useFinder({
	value,
	filters,
	setFilters,
	shown,
	startsOn,
	leastToBuy = false,
	canWrite,
	onShelfChange,
	onOpen,
}: {
	// What's typed in the box.
	value: string
	filters: FinderFilters
	setFilters: (filters: FinderFilters) => void
	// How far down the main list goes.
	shown: number
	// The list before anything is asked, when the caller already has it.
	startsOn?: Awaited<ReturnType<typeof popularRecipes>> | undefined
	// Whether a list with no words or sort to order it is one list, the
	// recipes the kitchen has most of first, rather than the shelf's apart.
	leastToBuy?: boolean | undefined
	// Whether a search for nothing offers to write it.
	canWrite: boolean
	// The shelf changed: anything the caller keeps of it is old.
	onShelfChange?: (() => Promise<void>) | undefined
	onOpen: (recipeId: string) => void
}) {
	const client = useQueryClient()

	// Recipes saved or taken off from here, by link or id, before the shelf
	// catches up.
	const [savedHere, setSavedHere] = useState<
		ReadonlyMap<string, { saved: boolean; until: number }>
	>(() => new Map())

	// `until` is when the change was made. A shelf read after it knows better.
	const mark = (
		recipe: FoundRecipe,
		saved: boolean,
		until = Number.POSITIVE_INFINITY,
	) =>
		setSavedHere((current) =>
			new Map(current).set(savedKey(recipe), { saved, until }),
		)

	// What a saved or unsaved result is known by, and whether it is saved now:
	// what was done here counts before the search is read again.
	const savedKey = (recipe: FoundRecipe) =>
		recipe.url ?? recipe.recipeId ?? recipe.title

	const isSaved = (recipe: FoundRecipe) => {
		const here = savedHere.get(savedKey(recipe))

		if (!here) return recipe.saved

		if (shelf.dataUpdatedAt <= here.until) return here.saved
		const id = recipe.recipeId ?? (recipe.url && resolved[recipe.url])

		return shelfRecipes.some((kept) => kept.id === id)
	}

	// The option an action is running for, so it can say so.
	const [busy, setBusy] = useState<string>()

	const [error, setError] = useState<string>()

	const { sort, picks } = filters
	const sites = filters.sites ?? []

	const setSort = (next: RecipeSort | undefined) =>
		setFilters({ ...filters, sort: next })

	// A sort by rating searches everything.
	const ratingSort = sort

	const setPicks = (update: (now: MealPicks) => MealPicks) =>
		setFilters({ ...filters, picks: update(filters.picks) })

	const setSites = (next: string[]) => setFilters({ ...filters, sites: next })

	const types = filters.types ?? []
	const setTypes = (next: string[]) => setFilters({ ...filters, types: next })

	const temps = filters.temps ?? []
	const setTemps = (next: string[]) => setFilters({ ...filters, temps: next })

	const efforts = filters.efforts ?? []

	const minutes = minutesOf(efforts)

	const setEfforts = (next: string[]) =>
		setFilters({ ...filters, efforts: next })

	const ofEffort = (recipe: FoundRecipe) => fitsEffort(recipe, efforts)

	const ofTemps = (recipe: FoundRecipe) => {
		const temp = temperatureOf(recipe.title)

		return temps.length === 0 || (temp !== undefined && temps.includes(temp))
	}

	const ofTypes = (recipe: FoundRecipe) =>
		types.length === 0 ||
		coursesOf(recipe.title).some((course) => types.includes(course))

	const onSites = (recipe: FoundRecipe) =>
		sites.length === 0 || sites.includes(recipe.siteName)

	// Site pages brought in for a look, by link, so they keep their recipe.
	const [resolved, setResolved] = useState<Record<string, string>>({})

	// What those pages said once read: their readers' stars, how long they
	// take, and how much of them the kitchen has, for their rows to show.
	const [readPages, setReadPages] = useState<
		Record<
			string,
			Pick<FoundRecipe, 'rating' | 'totalMinutes' | 'stock' | 'effort'>
		>
	>({})

	// Pages already sent to be read in the background, so none goes twice.
	const peeked = useRef(new Set<string>())
	const [lookErrors, setLookErrors] = useState<Record<string, string>>({})
	const trimmed = value.trim()
	const url = asRecipeUrl(trimmed)

	const shelf = useQuery({
		queryKey: ['shelf'],
		queryFn: () => listShelf(),
	})

	const popular = useQuery({
		queryKey: ['popular-recipes'],
		queryFn: () => popularRecipes(),
		initialData: startsOn,
		// What the server drew is not asked for again as the page wakes up.
		staleTime: startsOn ? 30_000 : 0,
		enabled:
			trimmed === '' &&
			ratingSort === undefined &&
			minutes === undefined &&
			!hasPicks(picks),
	})

	// Words, a sort by rating, a time limit or a picked meal part search everything: the
	// server narrows every recipe by the picks, not only those on screen.
	const searching =
		!url &&
		(trimmed !== '' ||
			ratingSort !== undefined ||
			minutes !== undefined ||
			hasPicks(picks))

	const online = useOnlineRecipes(
		searching ? trimmed : undefined,
		ratingSort,
		picks,
		minutes,
	)

	const shelfRecipes = shelf.data?.recipes ?? []

	const options: FinderOption[] = []
	const sections: { label: string; from: number; to: number }[] = []

	function section(label: string, added: FinderOption[]) {
		if (added.length === 0) return
		sections.push({
			label,
			from: options.length,
			to: options.length + added.length,
		})
		options.push(...added)
	}

	// A site page's row takes the rating its page gave, once it is read.
	const rated = (recipe: FoundRecipe): FoundRecipe => {
		const read = recipe.url ? readPages[recipe.url] : undefined

		if (!read) return recipe

		return {
			...recipe,
			rating: recipe.rating ?? read.rating,
			totalMinutes: recipe.totalMinutes ?? read.totalMinutes,
			stock: recipe.stock ?? read.stock,
			effort: recipe.effort ?? read.effort,
		}
	}

	const asOptions = (recipes: FoundRecipe[]) =>
		recipes.map((recipe): FinderOption => ({
			kind: 'recipe',
			recipe: rated(recipe),
		}))

	// Every recipe the lists draw from, before the bubbles narrow them, so
	// each bubble counts what picking it would leave.
	const pool: FoundRecipe[] = []

	const fitsMeal = (recipe: FoundRecipe) => {
		if (!hasPicks(picks)) return true
		const tags = tagsOf(recipe)

		return tags !== undefined && fitsPicks(tags, picks)
	}

	// How many recipes the main list could show once filtered, so "show more"
	// appears only while another click reveals one.
	let listable = 0

	const narrowed = (recipes: FoundRecipe[]) => {
		pool.push(...recipes)

		const kept =
			!hasPicks(picks) &&
			sites.length === 0 &&
			types.length === 0 &&
			temps.length === 0 &&
			efforts.length === 0
				? recipes
				: recipes.filter(
						(recipe) =>
							fitsMeal(recipe) &&
							onSites(recipe) &&
							ofTypes(recipe) &&
							ofTemps(recipe) &&
							ofEffort(recipe),
					)

		return kept
	}

	// Recipes whose shopping isn't known go last.
	const byToBuy = (recipes: FoundRecipe[]) =>
		leastToBuy && trimmed === '' && ratingSort === undefined
			? [...recipes].sort(
					(a, b) => (toBuy(a) ?? unknownToBuy) - (toBuy(b) ?? unknownToBuy),
				)
			: recipes

	if (url) {
		section('', [{ kind: 'link', url }])
	} else if (!searching) {
		// The shelf is already on screen behind the box, so an empty search
		// browses what others cook.
		section(
			'popular',
			asOptions(
				(() => {
					const kept = byToBuy(narrowed(popular.data?.results ?? []))
					listable = kept.length

					return kept.slice(0, shown)
				})(),
			),
		)
	} else if (leastToBuy && trimmed === '' && ratingSort === undefined) {
		const kept = byToBuy(narrowed(online.results))
		listable = kept.length
		section('recipes', asOptions(kept.slice(0, shown)))
	} else {
		// Names on the shelf match at once; the server adds ingredients, and
		// knows the ratings.
		const fromServer = online.loading
			? ratingSort === undefined
				? shelfRecipes
						.filter((recipe) => matchesRecipeQuery(recipe.title, trimmed))
						.map(fromShelf)
				: []
			: online.results.filter(isSaved)

		section(
			'on your shelf',
			asOptions(narrowed(fromServer).slice(0, shelfLimit)),
		)
		section(
			'more recipes',
			asOptions(
				(() => {
					const kept = narrowed(
						online.results.filter((recipe) => !isSaved(recipe)),
					)

					listable = kept.length

					return kept.slice(0, shown)
				})(),
			),
		)

		// Nothing exists by that name: writing it is the way on. Recipes hidden
		// by a bubble do exist, so they don't count as nothing.
		if (
			trimmed &&
			canWrite &&
			options.length === 0 &&
			pool.length === 0 &&
			!online.loading &&
			!online.failed
		)
			section('', [{ kind: 'write', title: trimmed }])
	}

	// What all of cocochef holds, as the server counted it, so a part few
	// recipes have is still offered. The server knows nothing of the site,
	// course and temperature filters, which work on the list alone, so its
	// counts ignore them: a part may then leave nothing on the picked site,
	// which the list says. The list holds only what the picks kept, so it
	// can't count the other parts. Until the server answers, the list counts,
	// within the picked site.
	const serverCounts = searching ? online.counts : popular.data?.counts

	const partCounts =
		serverCounts ??
		countParts(
			[
				...new Map(
					pool.flatMap((recipe): [string, FoundRecipe][] =>
						onSites(recipe) &&
						ofTypes(recipe) &&
						ofTemps(recipe) &&
						ofEffort(recipe)
							? [[recipe.recipeId ?? recipe.url ?? recipe.title, recipe]]
							: [],
					),
				).values(),
			].flatMap((recipe) => tagsOf(recipe) ?? []),
			picks,
		)

	// The sites the list holds, with the other picks, most recipes first; the
	// one picked stays offered so it can be taken off.
	const siteLinks = new Map<string, string | undefined>()
	const siteTally = new Map<string, number>()

	for (const recipe of pool)
		if (
			recipe.siteName &&
			fitsMeal(recipe) &&
			ofTypes(recipe) &&
			ofTemps(recipe) &&
			ofEffort(recipe)
		) {
			siteLinks.set(recipe.siteName, recipe.url)
			siteTally.set(recipe.siteName, (siteTally.get(recipe.siteName) ?? 0) + 1)
		}

	for (const site of sites) if (!siteTally.has(site)) siteTally.set(site, 0)

	const siteOptions = [...siteTally]
		.sort((a, b) => b[1] - a[1])
		.map(([name, count]) => ({ name, sprite: '', count }))

	// The kinds of dish the list holds, with the other picks, in a meal's
	// order; one picked stays offered so it can be taken off.
	const typeTally = new Map<string, number>()

	for (const recipe of pool)
		if (
			fitsMeal(recipe) &&
			onSites(recipe) &&
			ofTemps(recipe) &&
			ofEffort(recipe)
		) {
			for (const course of coursesOf(recipe.title))
				typeTally.set(course, (typeTally.get(course) ?? 0) + 1)
		}

	const typeOptions = courseNames.flatMap((name) => {
		const count = typeTally.get(name) ?? 0

		return [{ name, sprite: '', count }]
	})

	// How the list's dishes are eaten, with the other picks.
	const tempTally = new Map<string, number>()

	for (const recipe of pool) {
		const temp = temperatureOf(recipe.title)

		if (
			temp &&
			fitsMeal(recipe) &&
			onSites(recipe) &&
			ofTypes(recipe) &&
			ofEffort(recipe)
		)
			tempTally.set(temp, (tempTally.get(temp) ?? 0) + 1)
	}

	const tempOptions = temperatures.flatMap((name) => {
		const count = tempTally.get(name) ?? 0

		return [{ name, sprite: '', count }]
	})

	// How many of the list's recipes ask no more than each choice.
	const effortOptions = countEfforts(
		pool.filter(
			(recipe) =>
				fitsMeal(recipe) &&
				onSites(recipe) &&
				ofTypes(recipe) &&
				ofTemps(recipe),
		),
	)

	const pick = (key: keyof MealPicks, names: string[]) =>
		setPicks((now) => ({ ...now, [key]: names }))

	// Every kind of filter, in the panel's order.
	const groups: FilterChoices[] = [
		{
			key: 'type',
			label: 'type',
			value: types,
			options: typeOptions,
			onPick: setTypes,
		},
		{
			key: 'temp',
			label: 'temp',
			value: temps,
			options: tempOptions,
			onPick: setTemps,
		},
		{
			key: 'cuisine',
			label: 'country',
			value: picks.cuisine ?? [],
			options: partCounts.cuisines,
			onPick: (names) => pick('cuisine', names),
			within: 'countries',
		},
		{
			key: 'flavor',
			label: 'flavor',
			value: picks.flavor ?? [],
			options: partCounts.flavors,
			onPick: (names) => pick('flavor', names),
		},
		{
			key: 'protein',
			label: 'protein',
			value: picks.protein ?? [],
			options: partCounts.proteins,
			onPick: (names) => pick('protein', names),
			within: 'cuts',
		},
		{
			key: 'effort',
			label: 'effort',
			value: efforts,
			options: effortOptions,
			onPick: setEfforts,
		},
		{
			key: 'site',
			label: 'site',
			value: sites,
			options: siteOptions,
			onPick: setSites,
		},
	]

	// The pages in view are read in the background, a few at a time, so every
	// row shows its stars and opens at once, without waiting for a pointer or
	// a tap to land on it first.
	const unread = options
		.slice(0, foundLimit)
		.flatMap((option) =>
			option.kind === 'recipe' &&
			!option.recipe.recipeId &&
			option.recipe.url &&
			!resolved[option.recipe.url] &&
			!lookErrors[option.recipe.url] &&
			!peeked.current.has(option.recipe.url)
				? [option.recipe.url]
				: [],
		)
		.slice(0, peekBatch)

	const peeking = unread.join(' ')

	useEffect(() => {
		const urls = peeking ? peeking.split(' ') : []

		if (!urls.length) return

		for (const url of urls) peeked.current.add(url)
		void peekRecipes({ data: { urls } })
			.then((read) => {
				setResolved((known) => ({
					...known,
					...Object.fromEntries(read.map((page) => [page.url, page.id])),
				}))

				for (const page of read)
					keepRead(page.url, page, {
						stock: page.stock ?? undefined,
						effort: page.effort ?? undefined,
					})
			})
			// Unread rows still open on a click.
			.catch(() => undefined)
	}, [peeking])

	function keepRead(
		pageUrl: string,
		recipe: {
			ratingValue: number | null
			ratingCount: number | null
			totalMinutes: number | null
		},
		found?: Pick<FoundRecipe, 'stock' | 'effort'>,
	) {
		const rating =
			recipe.ratingValue !== null && recipe.ratingCount
				? { value: recipe.ratingValue, count: recipe.ratingCount }
				: undefined

		setReadPages((known) => ({
			...known,
			[pageUrl]: {
				rating,
				totalMinutes: recipe.totalMinutes ?? undefined,
				stock: found?.stock,
				effort: found?.effort,
			},
		}))
	}

	const idOf = (recipe: FoundRecipe) =>
		recipe.recipeId ?? (recipe.url ? resolved[recipe.url] : undefined)

	// Runs one action at a time, keeping its option marked busy; a failure
	// stays in the box as a message.
	async function run(key: string, action: () => Promise<void>) {
		if (busy) return
		setBusy(key)
		setError(undefined)

		try {
			await action()
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "couldn't do that — try again",
			)
		} finally {
			setBusy(undefined)
		}
	}

	// A site page is brought in, without going on the shelf, to have a recipe.
	async function recipeIdFor(recipe: FoundRecipe) {
		const known = idOf(recipe)

		if (known) return known

		if (!recipe.url) throw new Error("couldn't find that recipe")

		return readPage(recipe.url)
	}

	// Reads a site's page in, without going on the shelf.
	async function readPage(pageUrl: string) {
		const recipe = await importRecipe({ data: { url: pageUrl, keep: false } })

		setResolved((known) => ({ ...known, [pageUrl]: recipe.id }))
		keepRead(pageUrl, recipe)

		return recipe.id
	}

	// Puts a found recipe on the shelf without leaving the search: a site page
	// is brought in and kept in one go.
	const save = (recipe: FoundRecipe) => {
		// Saved at the tap: a page can take a few seconds to bring in, and
		// the row shows it saved meanwhile, unless it fails.
		void run(`${optionKey({ kind: 'recipe', recipe })}:save`, async () => {
			mark(recipe, true)

			const known = idOf(recipe)

			let id = known

			try {
				if (known) await saveRecipe({ data: { id: known } })
				else if (recipe.url)
					id = (await importRecipe({ data: { url: recipe.url, keep: true } }))
						.id
				else throw new Error("couldn't find that recipe")
			} catch (error) {
				mark(recipe, false, Date.now())
				throw error
			}

			// A page brought in to be kept is known by its id from here on, so it
			// can be taken off again even if no background read found it.
			if (id && recipe.url) {
				const { url } = recipe

				setResolved((current) => ({ ...current, [url]: id }))
			}

			await Promise.all([
				onShelfChange?.(),
				client.invalidateQueries({ queryKey: ['shelf'] }),
			])
			mark(recipe, true, Date.now())
			// At the bottom: on phones a toast at the top would cover the bar's
			// way back while the search stays open.
			toast.success('saved to your recipes', {
				position: 'bottom-center',
				action: id ? { label: 'open', onClick: () => onOpen(id) } : undefined,
			})
		})
	}

	// Takes a recipe back off the shelf, from its row.
	const unsave = (recipe: FoundRecipe) => {
		const known = idOf(recipe)

		if (!known) return

		void run(`${optionKey({ kind: 'recipe', recipe })}:save`, async () => {
			mark(recipe, false)

			try {
				await removeSavedRecipe({ data: { id: known } })
			} catch (error) {
				mark(recipe, true, Date.now())
				throw error
			}

			await Promise.all([
				onShelfChange?.(),
				client.invalidateQueries({ queryKey: ['shelf'] }),
			])
			mark(recipe, false, Date.now())
		})
	}

	return {
		trimmed,
		url,
		searching,
		options,
		sections,
		// Whether another page of the main list would show more of it.
		more: listable > shown,
		// How many recipes the main list holds in all.
		found: listable,
		// Whether anything matches before the filters narrow it.
		hidden: options.length === 0 && pool.length > 0,
		loading: searching ? online.loading : popular.isPending,
		status:
			searching && online.results.length === 0
				? online.loading
					? 'looking for recipes…'
					: online.failed
						? "couldn't search recipes — try again"
						: !trimmed
							? hasPicks(picks) || minutes !== undefined
								? 'no recipes with these filters yet'
								: 'no recipes rated that high yet'
							: options.length === 0 || options[0]?.kind === 'write'
								? 'no recipes called that yet'
								: 'no other recipes called that yet'
				: undefined,
		groups,
		// The page each site's recipe is on, for its mark.
		siteLinks,
		sort,
		setSort,
		idOf,
		rated,
		isSaved,
		save,
		unsave,
		busy,
		error,
		setError,
		run,
		recipeIdFor,
		readPage,
		lookErrors,
		setLookErrors,
	}
}
