import { createRecipe, updateRecipe } from '@/lib/recipes/server'

import { type RecipeContent, recipeContentInput } from './input'
import { type IngredientCategories, recipeNotesMax } from './model'
import type { parsePastedRecipe } from './paste'
import { parseSourceInput } from './source'

// What the editor needs from a saved recipe; a new recipe passes none.
export type EditableRecipe = {
	id: string
	title: string
	imageUrl: string | null
	// The page or video it came from, if any.
	sourceUrl: string | null
	// More pages or videos for it.
	links?: string[] | undefined
	notes: string | null
	ingredients: string[]
	ingredientCategories?: IngredientCategories | undefined
	steps: string[]
	finalizedAt: Date | null
	// Shared recipes are never changed: the first edit makes the user a copy.
	owned: boolean
	saved: boolean
}

// What a recipe found online gives one being written: its lines, and where it
// came from, to credit.
export type StartingPoint = {
	title: string
	sourceUrl: string | undefined
	ingredients: string[]
	steps: string[]
}

// A recipe as it is written in the editor, before any of it is checked.
export type Draft = {
	title: string
	// Undefined when the photo is untouched; empty when it was removed.
	imageUrl: string | undefined
	notes: string
	sourceUrl: string
	links: string[]
	// With headings, as saved; blank rows and all.
	ingredients: string[]
	ingredientCategories: Record<string, string>
	steps: string[]
}

// What the draft would save right now, or nothing while the name is empty.
export function contentOf(draft: Draft): RecipeContent | undefined {
	return recipeContentInput.safeParse({
		...draft,
		imageUrl: draft.imageUrl === undefined ? undefined : draft.imageUrl || null,
		// Empty removes the link; text that is not an address yet leaves it alone.
		sourceUrl: parseSourceInput(draft.sourceUrl),
		links: draft.links.flatMap((link) => parseSourceInput(link) ?? []),
	}).data
}

// The draft by its parts, each as it reads, even while a required one is
// invalid.
function snapshot(draft: Draft, hadPhoto: boolean) {
	return {
		name: draft.title.trim(),
		link: [draft.sourceUrl, ...draft.links]
			.flatMap((link) => link.trim() || [])
			.join('\n'),
		photo: draft.imageUrl || (hadPhoto ? draft.imageUrl : undefined),
		ingredients: JSON.stringify([
			draft.ingredients.filter((line) => line.trim()),
			draft.ingredientCategories,
		]),
		steps: JSON.stringify(draft.steps),
		notes: draft.notes.trim(),
	}
}

const parts = [
	'name',
	'link',
	'photo',
	'ingredients',
	'steps',
	'notes',
] as const

export type EditedPart = (typeof parts)[number]

// Which parts of a draft differ from where it started.
export function changedParts(
	now: Draft,
	started: Draft,
	hadPhoto: boolean,
): EditedPart[] {
	const current = snapshot(now, hadPhoto)
	const initial = snapshot(started, hadPhoto)

	return parts.filter((part) => current[part] !== initial[part])
}

export const blankDraft: Draft = {
	title: '',
	imageUrl: undefined,
	notes: '',
	sourceUrl: '',
	links: [],
	ingredients: [],
	ingredientCategories: {},
	steps: [],
}

// Whether leaving would lose something. A new recipe with only a name has
// nothing worth asking about.
export const worthKeeping = (changes: EditedPart[], saved: boolean) =>
	saved ? changes.length > 0 : changes.some((change) => change !== 'name')

export const notesTooLong = (notes: string) =>
	Array.from(notes.trim()).length > recipeNotesMax

// What a paste was sorted into.
export function sortedLabel({
	ingredients,
	steps,
}: ReturnType<typeof parsePastedRecipe>) {
	const count = (n: number, one: string, many: string) =>
		`${n} ${n === 1 ? one : many}`

	return `sorted into ${count(ingredients.length, 'ingredient', 'ingredients')} and ${count(steps.length, 'step', 'steps')}`
}

// What saving means for a recipe someone else wrote.
export const copyNotice = (saved: boolean) =>
	saved
		? 'saving a change makes this your own copy, in place of the saved one. the original stays as it is.'
		: 'saving a change makes this your own copy, on your shelf. the original stays as it is.'

// Saves the editor's recipe, new or not, and finishes a draft. Answers where
// it was saved and, when there's something worth saying, what to say.
export async function saveEdited(
	recipe: EditableRecipe | undefined,
	content: RecipeContent,
) {
	const draft = !recipe?.finalizedAt

	const saved = recipe
		? await updateRecipe({
				data: { id: recipe.id, ...content, finalize: draft },
			})
		: await createRecipe({
				data: {
					...content,
					imageUrl: content.imageUrl ?? undefined,
					sourceUrl: content.sourceUrl ?? undefined,
					notes: content.notes ?? undefined,
					finalized: true,
				},
			})

	if (!saved) throw new Error('not saved')

	const says = draft
		? `${content.title} is on your shelf`
		: !recipe.owned && saved.id !== recipe.id
			? // A changed shared recipe became the cook's own, in its place.
				recipe.saved
				? `your own ${content.title} replaces the saved one`
				: `your own ${content.title} is on your shelf`
			: undefined

	return { id: saved.id, says }
}
