import {
	formatIngredientHeading,
	ingredientHeading,
} from '@cocochef/shared/recipes/ingredient-line'
import { recipeImageUrl } from '@cocochef/shared/recipes/input'
import { z } from 'zod'

import type { RecipeIngredient } from '@/db/schema'

import { parsePageSections } from './page-sections'
import { tidyText } from './text'

export type ImportedRecipe = {
	title: string
	imageUrl?: string | undefined
	ingredients: RecipeIngredient[]
	steps: string[]
	sourceNotes?: string | undefined
	// How long the whole recipe takes, and how much of it is preparing, when
	// the page says.
	totalMinutes?: number | undefined
	prepMinutes?: number | undefined
	// How many it serves, when the page says.
	servings?: number | undefined
	// What its readers said of it, when the page says.
	rating?: { value: number; count: number } | undefined
	commentCount?: number | undefined
	// When the page says it first ran.
	publishedAt?: Date | undefined
}

// ===== Shared =====

const ENTITY_MAP = new Map([
	['amp', '&'],
	['lt', '<'],
	['gt', '>'],
	['quot', '"'],
	['apos', "'"],
	['nbsp', ' '],
	['ndash', '–'],
	['mdash', '—'],
	['rsquo', '’'],
	['lsquo', '‘'],
	['ldquo', '“'],
	['rdquo', '”'],
	['hellip', '…'],
	['deg', '°'],
	['times', '×'],
	// Recipe quantities and the accented names recipes use.
	['frac12', '½'],
	['frac14', '¼'],
	['frac34', '¾'],
	['frac13', '⅓'],
	['frac23', '⅔'],
	['frac15', '⅕'],
	['frac25', '⅖'],
	['frac35', '⅗'],
	['frac45', '⅘'],
	['frac16', '⅙'],
	['frac56', '⅚'],
	['frac18', '⅛'],
	['frac38', '⅜'],
	['frac58', '⅝'],
	['frac78', '⅞'],
	['agrave', 'à'],
	['aacute', 'á'],
	['acirc', 'â'],
	['auml', 'ä'],
	['ccedil', 'ç'],
	['egrave', 'è'],
	['eacute', 'é'],
	['ecirc', 'ê'],
	['iacute', 'í'],
	['icirc', 'î'],
	['ntilde', 'ñ'],
	['oacute', 'ó'],
	['ocirc', 'ô'],
	['ouml', 'ö'],
	['uacute', 'ú'],
	['ucirc', 'û'],
	['uuml', 'ü'],
	['Agrave', 'À'],
	['Aacute', 'Á'],
	['Acirc', 'Â'],
	['Auml', 'Ä'],
	['Ccedil', 'Ç'],
	['Egrave', 'È'],
	['Eacute', 'É'],
	['Ecirc', 'Ê'],
	['Iacute', 'Í'],
	['Icirc', 'Î'],
	['Ntilde', 'Ñ'],
	['Oacute', 'Ó'],
	['Ocirc', 'Ô'],
	['Ouml', 'Ö'],
	['Uacute', 'Ú'],
	['Ucirc', 'Û'],
	['Uuml', 'Ü'],
])

export function decodeEntities(text: string) {
	return text.replaceAll(/&(#x?[\da-f]+|\w+);/gi, (entity, body: string) => {
		if (body.startsWith('#x') || body.startsWith('#X'))
			return decodeCodePoint(Number.parseInt(body.slice(2), 16), entity)

		if (body.startsWith('#'))
			return decodeCodePoint(Number.parseInt(body.slice(1), 10), entity)

		// Letter entity names are case-sensitive: &Eacute; is É, not é.
		return ENTITY_MAP.get(body) ?? ENTITY_MAP.get(body.toLowerCase()) ?? entity
	})
}

function decodeCodePoint(codePoint: number, entity: string) {
	if (Number.isNaN(codePoint) || codePoint < 0 || codePoint > 0x10ffff)
		return entity

	return String.fromCodePoint(codePoint)
}

function stripTags(html: string) {
	return tidyText(
		decodeEntities(
			html
				.replaceAll(/<script\b[\s\S]*?<\/script>/gi, ' ')
				.replaceAll(/<style\b[\s\S]*?<\/style>/gi, ' ')
				.replaceAll(/<[^>]+>/g, ' '),
		),
	)
}

function attrMap(tag: string) {
	const attrs: Record<string, string> = {}

	for (const match of tag.matchAll(
		/([\w-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g,
	))
		attrs[match[1]?.toLowerCase() ?? ''] = decodeEntities(
			match[3] ?? match[4] ?? match[5] ?? '',
		)

	return attrs
}

function* eachTag(html: string, name: string) {
	const pattern = new RegExp(`<${name}\\b[^>]*>`, 'gi')

	for (const match of html.matchAll(pattern)) yield match[0]
}

function metaContent(html: string, key: 'property' | 'name', value: string) {
	for (const tag of eachTag(html, 'meta')) {
		const attrs = attrMap(tag)

		if (attrs[key]?.toLowerCase() === value && attrs['content'])
			return attrs['content']
	}

	return undefined
}

function closingTagStart(html: string, tag: string, from: number) {
	const pattern = new RegExp(`</?${tag}\\b[^>]*>`, 'gi')
	pattern.lastIndex = from
	let depth = 1

	for (const match of html.matchAll(pattern)) {
		if (match[0].startsWith('</')) depth -= 1
		else if (!match[0].endsWith('/>')) depth += 1

		if (depth === 0) return match.index
	}

	return html.length
}

function elementTexts(html: string, attr: string, value: string) {
	const texts: string[] = []

	const pattern = new RegExp(
		`<([a-z]\\w*)\\b[^>]*\\b${attr}\\s*=\\s*("${value}"|'${value}'|${value})[^>]*>`,
		'gi',
	)

	for (const match of html.matchAll(pattern)) {
		if (match[0].endsWith('/>')) continue
		const start = match.index + match[0].length
		const end = closingTagStart(html, match[1] ?? '', start)
		const text = stripTags(html.slice(start, end))

		if (text) texts.push(text)
	}

	return texts
}

// Only recognized recipe-card note containers qualify; article comments and
// unrelated page sections must not become recipe notes.
function recipeCardNotes(html: string) {
	const tags = /<([a-z]\w*)\b[^>]*>/gi

	for (const match of html.matchAll(tags)) {
		const classes = (attrMap(match[0])['class'] ?? '').split(/\s+/)

		if (
			!classes.includes('wprm-recipe-notes') &&
			!classes.includes('tasty-recipes-notes-body')
		)
			continue
		const start = match.index + match[0].length
		const body = html.slice(start, closingTagStart(html, match[1] ?? '', start))

		const paragraphs = body
			.replaceAll(/<br\s*\/?\s*>/gi, '\n')
			.replaceAll(
				/<span\b[^>]*\bstyle\s*=\s*["'][^"']*display\s*:\s*block[^"']*["'][^>]*>/gi,
				'\n$&',
			)
			.replaceAll(/<\/(?:p|li|div)>/gi, '$&\n')
			.split(/\n+/)
			.map(stripTags)
			.filter(Boolean)

		const notes = paragraphs.join('\n\n').trim()

		if (notes) return notes
	}

	return undefined
}

// ===== JSON-LD =====

type Json = z.infer<ReturnType<typeof z.json>>

const jsonLdNode = z.looseObject({
	'@type': z
		.union([z.string().transform((type) => [type]), z.array(z.string())])
		.transform((types) => types.map((type) => type.toLowerCase()))
		.optional(),
	'@graph': z.array(z.json()).optional(),
})

function* candidateNodes(parsed: Json): Generator<z.infer<typeof jsonLdNode>> {
	const queue = [parsed]

	while (queue.length > 0) {
		const value = queue.shift()

		if (Array.isArray(value)) {
			queue.push(...value)
			continue
		}

		const result = jsonLdNode.safeParse(value)

		if (!result.success) continue
		yield result.data

		if (result.data['@graph']) queue.push(...result.data['@graph'])
	}
}

const text = z.string().transform(stripTags)

// Some publishers use named ItemLists instead of Google's flat string list.
const ingredientList: z.ZodType<string[]> = z.lazy(() =>
	z
		.union([
			text.transform((line) => (line ? [line] : [])),
			z.array(ingredientList).transform((lists) => lists.flat()),
			z
				.looseObject({
					name: text.optional(),
					text: text.optional(),
					value: z.union([text, z.number()]).optional(),
					unitText: text.optional(),
					item: ingredientList.optional(),
					itemListElement: ingredientList.optional(),
				})
				.transform((node) => {
					const children = node.itemListElement ?? node.item

					if (children) {
						const heading =
							node.itemListElement &&
							node.name &&
							node.name.toLowerCase() !== 'ingredients'
								? formatIngredientHeading(node.name)
								: undefined

						return heading && children.length
							? [heading, ...children]
							: children
					}

					const line =
						node.value !== undefined
							? [node.value, node.unitText, node.name]
									.filter((part) => part !== undefined && part !== '')
									.join(' ')
							: (node.text ?? node.name)

					return line ? [line] : []
				}),
		])
		.catch([]),
)

// Recover only source-authored sections from recognized recipe-card markup.
// Exact, ordered matching prevents unrelated lists from replacing JSON-LD.
function withHtmlIngredientGroups(html: string, lines: string[]) {
	if (
		!lines.length ||
		lines.some((line) => ingredientHeading(line) !== undefined)
	)
		return lines

	const normalize = (line: string) =>
		line
			.replace(/^[□▢☐]\s*/, '')
			// A card can set the amount apart from the food with no space between.
			.replace(/\s+/g, '')
			.toLowerCase()

	const tags = /<([a-z]\w*)\b[^>]*>/gi

	for (const container of html.matchAll(tags)) {
		const attrs = attrMap(container[0])
		const classes = (attrs['class'] ?? '').split(/\s+/)
		const wprm = classes.includes('wprm-recipe-ingredients-container')

		const tasty =
			classes.includes('tasty-recipes-ingredients') ||
			classes.includes('tasty-recipes-ingredients-body')

		// America's Test Kitchen, Bon Appétit and Epicurious, whose class names carry
		// a hash that changes.
		const publisher =
			attrs['data-testid'] === 'IngredientList' ||
			classes.some((name) =>
				/^\w+_ingredientList$|^PrintRecipeIngredients-/.test(name),
			)

		if (!wprm && !tasty && !publisher) continue
		const start = container.index + container[0].length

		const scope = html.slice(
			start,
			closingTagStart(html, container[1] ?? '', start),
		)

		let index = 0
		let heading: string | undefined
		const grouped: string[] = []
		let mismatch = false

		for (const node of scope.matchAll(/<(h[2-6]|li|div|span)\b[^>]*>/gi)) {
			const nodeClasses = (attrMap(node[0])['class'] ?? '').split(/\s+/)

			const isHeading =
				/^h/i.test(node[1] ?? '') ||
				nodeClasses.includes('wprm-recipe-group-name')

			const isIngredient = wprm
				? nodeClasses.includes('wprm-recipe-ingredient')
				: publisher
					? nodeClasses.some((name) =>
							/^\w+_ingredient$|^PrintRecipeIngredient-|^Description-/.test(
								name,
							),
						)
					: node[1]?.toLowerCase() === 'li'

			if (!isHeading && !isIngredient) continue
			const contentStart = node.index + node[0].length

			const content = stripTags(
				scope.slice(
					contentStart,
					closingTagStart(scope, node[1] ?? '', contentStart),
				),
			)

			if (isHeading) {
				// The card's own title names no section.
				heading = /^ingredients?:?$/i.test(content) ? undefined : content
				continue
			}

			const original = lines[index]

			if (
				original === undefined ||
				normalize(content) !== normalize(original)
			) {
				mismatch = true
				break
			}

			if (heading) {
				grouped.push(formatIngredientHeading(heading))
				heading = undefined
			}

			grouped.push(original)
			index += 1
		}

		if (!mismatch && index === lines.length) return grouped
	}

	return lines
}

const image: z.ZodType<string | undefined> = z.lazy(() =>
	z
		.union([
			z.string(),
			z.looseObject({ url: z.string() }).transform((node) => node.url),
			z.array(image).transform((urls) => urls.find(Boolean)),
		])
		.catch(undefined),
)

const instructionStep: z.ZodType<string[]> = z.lazy(() =>
	z
		.union([
			text.transform((step) => (step ? [step] : [])),
			z
				.looseObject({
					text: text.catch(''),
					itemListElement: z
						.array(instructionStep)
						.transform((groups) => groups.flat())
						.catch([]),
				})
				.transform((step) => (step.text ? [step.text] : step.itemListElement)),
		])
		.catch([]),
)

const instructions = z
	.union([
		z.string().transform((lines) =>
			lines
				.split(/\r?\n/)
				.map((line) => stripTags(line))
				.filter(Boolean),
		),
		z.array(instructionStep).transform((groups) => groups.flat()),
		instructionStep,
	])
	.catch([])

// Minutes in an ISO 8601 duration such as "PT1H30M" or "P0DT45M". Pages
// also write zero ("PT0M") for a time they do not know.
export function durationMinutes(text: string | undefined) {
	const match =
		/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
			text?.trim() ?? '',
		)

	if (!match) return undefined

	const [, days = '0', hours = '0', minutes = '0', seconds = '0'] = match

	const total = Math.round(
		Number(days) * 24 * 60 +
			Number(hours) * 60 +
			Number(minutes) +
			Number(seconds) / 60,
	)

	return total > 0 ? total : undefined
}

// Minutes in a time a page writes out instead ("45 min", "1 hr, 15 min",
// "2 hours"), as some publishers put in their JSON-LD. Only whole times:
// anything else in the text knows nothing.
export function textDurationMinutes(text: string | undefined) {
	const match =
		/^(?:(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?))?[\s,]*(?:(\d+(?:\.\d+)?)\s*(?:m|mins?|minutes?))?$/i.exec(
			text?.trim() ?? '',
		)

	if (!match || (match[1] === undefined && match[2] === undefined))
		return undefined

	const total = Math.round(Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0))

	return total > 0 ? total : undefined
}

// A time a page gives in words we do not read ("1 1/2 hours"); an ISO
// zero ("PT0M") is a page saying it does not know.
const unreadableTime = z
	.string()
	.transform(
		(text) =>
			text.trim() !== '' &&
			!/^P[0.YMWDTHS]*$/i.test(text.trim()) &&
			textDurationMinutes(text) === undefined,
	)
	.catch(false)

const duration = z
	.string()
	.transform((text) => durationMinutes(text) ?? textDurationMinutes(text))
	.optional()
	.catch(undefined)

// A number a page may write as text ("4.94", "1,204"). A blank is no number.
const pageNumber = z
	.union([
		z.number(),
		z
			.string()
			.transform((value) =>
				value.trim() ? Number(value.replace(/,/g, '')) : Number.NaN,
			),
	])
	.pipe(z.number().finite().nonnegative())

// A count that fits the database's integer column.
const pageCount = pageNumber.pipe(z.number().int().max(2_147_483_647))

// The stars a recipe's readers gave it. Publishers name the count either way,
// and a rating nobody gave is no rating.
const aggregateRating = z
	.object({
		ratingValue: pageNumber.pipe(z.number().max(5)),
		ratingCount: pageCount.optional().catch(undefined),
		reviewCount: pageCount.optional().catch(undefined),
		// Ratings out of anything but five stars are not stars.
		bestRating: pageNumber.optional().catch(undefined),
	})
	.transform(({ ratingValue, ratingCount, reviewCount, bestRating }) => {
		const count = Math.max(ratingCount ?? 0, reviewCount ?? 0)

		return count > 0 && (bestRating === undefined || bestRating === 5)
			? { value: ratingValue, count }
			: undefined
	})
	.optional()
	.catch(undefined)

const commentCount = pageCount.optional().catch(undefined)

// A day that isn't on the calendar, as February 30, would be read as the one
// it runs over to.
function onCalendar(text: string) {
	const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})/.exec(text) ?? []

	return (
		!year ||
		new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
			.toISOString()
			.startsWith(`${year}-${month}-${day}`)
	)
}

// A day a page says it first ran: a real one, and not one to come.
const published = z
	.string()
	.refine(onCalendar)
	.transform((text) => new Date(text))
	.refine((day) => day.getTime() > 0 && day.getTime() <= Date.now())
	.optional()
	.catch(undefined)

// A rating the page gives on its own, outside the recipe, when it gives one:
// only an untyped block, never another thing's (a publisher, a product, or a
// related recipe).
function pageRating(nodes: z.infer<typeof jsonLdNode>[]) {
	for (const node of nodes) {
		if (node['@type']) continue

		const rating = aggregateRating.parse(node['aggregateRating'])

		if (rating) return rating
	}

	return undefined
}

const commentPages = new Set([
	'article',
	'blogposting',
	'newsarticle',
	'webpage',
	'itempage',
])

// The comments a page counts, on the recipe or on the article around it.
function pageCommentCount(
	nodes: z.infer<typeof jsonLdNode>[],
	recipe: z.infer<typeof jsonLdNode>,
) {
	const counts = nodes.flatMap((node) => {
		// The recipe's own count, or the page or article it sits on; never a
		// publisher's, a product's, or another recipe's.
		const types = node['@type'] ?? []

		if (
			node !== recipe &&
			types.length > 0 &&
			!types.some((type) => commentPages.has(type))
		)
			return []

		const count = commentCount.parse(node['commentCount'])

		return count === undefined ? [] : [count]
	})

	return counts.length ? Math.max(...counts) : undefined
}

// How many a recipe serves, from what a page writes: 4, "4", "4 servings",
// "Serves 4-6", or a list of those. The first whole number, within reason.
const yieldText = z.union([z.number().transform(String), z.string()])

const recipeYield = z
	.union([yieldText, z.array(yieldText).transform((all) => all[0] ?? '')])
	.transform((text) => {
		const count = Number(/\d+/.exec(text)?.[0])

		return Number.isInteger(count) && count > 0 && count <= 100
			? count
			: undefined
	})
	.optional()
	.catch(undefined)

const recipeFields = z.object({
	name: z
		.string()
		.transform((name) => decodeEntities(name).trim())
		.catch(''),
	image,
	recipeIngredient: ingredientList,
	recipeInstructions: instructions,
	totalTime: duration,
	prepTime: duration,
	cookTime: duration,
	recipeYield,
	aggregateRating,
})

function parseJsonLd(html: string): ImportedRecipe | null {
	const blocks = html.matchAll(
		/<script\b[^>]*\btype\s*=\s*("application\/ld\+json"|'application\/ld\+json')[^>]*>([\s\S]*?)<\/script>/gi,
	)

	// Every node on the page: some publishers put the recipe's rating or the
	// article's comments in a block of their own beside the recipe.
	const nodes = [...blocks].flatMap((block) => {
		try {
			const parsed = z.json().safeParse(JSON.parse(block[2] ?? ''))

			return parsed.success ? [...candidateNodes(parsed.data)] : []
		} catch {
			return []
		}
	})

	for (const node of nodes) {
		if (!node['@type']?.includes('recipe')) continue

		const fields = recipeFields.parse(node)

		if (!fields.name) continue

		return {
			title: fields.name,
			imageUrl: fields.image,
			ingredients: withHtmlIngredientGroups(html, fields.recipeIngredient).map(
				(raw) => ({ raw }),
			),
			steps: fields.recipeInstructions,
			totalMinutes:
				fields.totalTime ??
				// A total the page gives but we cannot read is no reason to
				// believe prep and cook are all of it.
				(!unreadableTime.parse(node['totalTime']) &&
				(fields.prepTime || fields.cookTime)
					? (fields.prepTime ?? 0) + (fields.cookTime ?? 0)
					: undefined),
			prepMinutes: fields.prepTime,
			servings: fields.recipeYield,
			rating: fields.aggregateRating ?? pageRating(nodes),
			commentCount: pageCommentCount(nodes, node),
			publishedAt: published.parse(node['datePublished']),
		}
	}

	return null
}

// ===== Microdata =====

function recipeScope(html: string) {
	const pattern = /<([a-z]\w*)\b[^>]*\bitemscope\b[^>]*>/gi

	for (const match of html.matchAll(pattern)) {
		const attrs = attrMap(match[0])

		if (!attrs['itemtype']?.toLowerCase().endsWith('/recipe')) continue

		if (match[0].endsWith('/>')) return match[0]
		const start = match.index + match[0].length

		return html.slice(start, closingTagStart(html, match[1] ?? '', start))
	}

	return null
}

function parseMicrodata(html: string): ImportedRecipe | null {
	const scope = recipeScope(html)

	if (!scope) return null

	const ingredients = [
		...elementTexts(scope, 'itemprop', 'recipeIngredient'),
		...elementTexts(scope, 'itemprop', 'ingredients'),
	].map((raw) => ({ raw }))

	const steps = elementTexts(scope, 'itemprop', 'recipeInstructions')
	let title = elementTexts(scope, 'itemprop', 'name')[0]
	let image: string | undefined

	for (const tag of eachTag(scope, 'meta')) {
		const attrs = attrMap(tag)

		if (attrs['itemprop'] === 'name' && attrs['content'])
			title ??= attrs['content']

		if (attrs['itemprop'] === 'image' && attrs['content'])
			image ??= attrs['content']
	}

	for (const tag of eachTag(scope, 'img')) {
		const attrs = attrMap(tag)

		if (attrs['itemprop'] === 'image' && attrs['src']) image ??= attrs['src']
	}

	if (!title) return null

	return {
		title,
		imageUrl: image,
		ingredients,
		steps,
	}
}

// ===== Page sections =====

// Only a page that says it holds a recipe, in JSON-LD or microdata, is read
// for one in its text: any page may have a "Steps" heading.
function fillFromPage(html: string, recipe: ImportedRecipe | null) {
	if (!recipe || (recipe.ingredients.length && recipe.steps.length))
		return recipe

	const page = parsePageSections(html)

	return {
		...recipe,
		ingredients: recipe.ingredients.length
			? recipe.ingredients
			: page.ingredients.map((raw) => ({ raw })),
		steps: recipe.steps.length ? recipe.steps : page.steps,
		sourceNotes: page.notes,
	}
}

// ===== OpenGraph =====

function fillFromOpenGraph(html: string, recipe: ImportedRecipe | null) {
	const title = metaContent(html, 'property', 'og:title')
	const image = metaContent(html, 'property', 'og:image')

	if (recipe)
		return {
			...recipe,
			imageUrl: recipe.imageUrl ?? image,
		}

	if (!title) return null

	return { title, imageUrl: image, ingredients: [], steps: [] }
}

// ===== Entry =====

function resolveImageUrl(
	value: string | undefined,
	baseUrl: string | undefined,
) {
	if (!value) return undefined

	try {
		return recipeImageUrl.safeParse(new URL(value, baseUrl).toString()).data
	} catch {
		return undefined
	}
}

export function parseRecipe(
	html: string,
	baseUrl?: string,
): ImportedRecipe | null {
	const recipe = fillFromOpenGraph(
		html,
		fillFromPage(html, parseJsonLd(html) ?? parseMicrodata(html)),
	)

	if (!recipe) return null

	if (recipe.ingredients.length === 0 && recipe.steps.length === 0) return null

	return {
		...recipe,
		sourceNotes: recipeCardNotes(html) ?? recipe.sourceNotes,
		ingredients: withHtmlIngredientGroups(
			html,
			recipe.ingredients.map(({ raw }) => raw),
		).map((raw) => ({ raw })),
		imageUrl: resolveImageUrl(recipe.imageUrl, baseUrl),
	}
}
