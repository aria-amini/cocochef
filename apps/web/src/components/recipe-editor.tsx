import { Menu } from '@base-ui/react/menu'
import { sizedPhoto } from '@cocochef/shared/photos/sized'
import {
	recipeContentInput,
	recipeNotesMax,
	type IngredientCategories,
	recipeTitleMax,
} from '@cocochef/shared/recipes/model'
import {
	isPastedRecipe,
	parsePastedRecipe,
} from '@cocochef/shared/recipes/paste'
import { parseSourceInput } from '@cocochef/shared/recipes/source'
import {
	ClipboardTextIcon,
	DotsThreeIcon,
	LinkSimpleIcon,
	TrashIcon,
	WarningCircleIcon,
} from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { useBlocker, useNavigate, useRouter } from '@tanstack/react-router'
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react'
import { toast } from 'sonner'

import { DeleteRecipeDialog } from '@/components/delete-recipe-dialog'
import { groceryCountKey } from '@/components/grocery-badge'
import { linkFrom } from '@/components/import-link'
import { IngredientListField } from '@/components/ingredient-list-field'
import { LeaveEditorDialog } from '@/components/leave-editor-dialog'
import { PasteRecipeDialog } from '@/components/paste-recipe-dialog'
import {
	FieldError,
	sectionLabelClassName,
	dockActionClassName,
	dockSaveClassName,
	FormActions,
	RecipeIntro,
	RecipeNameField,
} from '@/components/recipe-form'
import {
	GuestPhotoSlot,
	RecipePhotoField,
} from '@/components/recipe-photo-field'
import { SourceLinkField } from '@/components/source-link-field'
import { FindRecipe, type StartingPoint } from '@/components/start-from'
import { StepsField, stepsFrom } from '@/components/steps-field'
import { buttonVariants } from '@/components/ui/button'
import { fieldClassName, placeholderClassName } from '@/components/ui/input'
import { authClient } from '@/lib/auth/client'
import { createRecipe, deleteRecipe, updateRecipe } from '@/lib/recipes/server'
import { formField } from '@/lib/utils/form'
import { cn } from '@/lib/utils/ui'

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

// Each ingredient row submits its line and its picked category (empty when the
// category is left to the guess) side by side.
function categoriesFrom(data: FormData) {
	const picked = data.getAll('ingredient-category').map(String)

	return Object.fromEntries(
		data
			.getAll('ingredient')
			.map(String)
			.flatMap((line, index) => {
				const text = line.trim()

				return text && picked[index] ? [[text, picked[index]] as const] : []
			}),
	)
}

// What the form would save right now, or nothing while the name is empty.
function contentFrom(form: HTMLFormElement) {
	const data = new FormData(form)

	const parsed = recipeContentInput.safeParse({
		title: formField(data, 'title'),
		// Absent when the photo is untouched; empty when it was removed.
		imageUrl: data.has('imageUrl')
			? formField(data, 'imageUrl') || null
			: undefined,
		notes: formField(data, 'notes'),
		// Empty removes the link; text that is not an address yet leaves it alone.
		sourceUrl: parseSourceInput(formField(data, 'sourceUrl')),
		links: data
			.getAll('link')
			.map(String)
			.flatMap((link) => parseSourceInput(link) ?? []),
		ingredients: data.getAll('ingredient').map(String),
		ingredientCategories: categoriesFrom(data),
		steps: stepsFrom(data),
	})

	return parsed.success ? parsed.data : undefined
}

// Compare the fields as they are written, even while a required value is invalid.
function changeSnapshot(form: HTMLFormElement, hadPhoto: boolean) {
	const data = new FormData(form)

	return {
		name: formField(data, 'title').trim(),
		link: [formField(data, 'sourceUrl'), ...data.getAll('link').map(String)]
			.flatMap((link) => link.trim() || [])
			.join('\n'),
		photo: data.has('imageUrl')
			? formField(data, 'imageUrl') || (hadPhoto ? '' : undefined)
			: undefined,
		ingredients: JSON.stringify([
			data
				.getAll('ingredient')
				.map(String)
				.filter((value) => value.trim()),
			categoriesFrom(data),
		]),
		steps: JSON.stringify(stepsFrom(data)),
		notes: formField(data, 'notes').trim(),
	}
}

type ChangeSnapshot = ReturnType<typeof changeSnapshot>

function sortedLabel(ingredients: number, steps: number) {
	const count = (n: number, one: string, many: string) =>
		`${n} ${n === 1 ? one : many}`

	return `sorted into ${count(ingredients, 'ingredient', 'ingredients')} and ${count(steps, 'step', 'steps')}`
}

// The recipe written where it will be read: the name as its heading, then
// ingredients, steps and notes. It saves as you go; done finishes a draft.
// Pasting a whole recipe into an empty one sorts it into its parts; so does a
// recipe pasted into the one box, which arrives as `pasted`.
export function RecipeEditor({
	recipe,
	defaultTitle = '',
	pasted,
	onImportLink,
	onDone,
}: {
	recipe?: EditableRecipe | undefined
	// A new recipe's name, carried over from a search.
	defaultTitle?: string
	// A whole recipe pasted elsewhere, to sort into this new one.
	pasted?: string | undefined
	onImportLink?: (url?: string) => void
	onDone: (recipeId: string) => void
}) {
	const router = useRouter()
	const navigate = useNavigate()
	const client = useQueryClient()
	const form = useRef<HTMLFormElement>(null)
	const recipeId = useRef(recipe?.id)
	const savedId = recipe?.id
	const [pending, setPending] = useState(false)
	const [error, setError] = useState<string>()
	const [unnamed, setUnnamed] = useState(false)
	// Sections with lines and no name, and whether saving has pointed at them.
	const [unnamedSections, setUnnamedSections] = useState(0)
	const [flagSections, setFlagSections] = useState(false)
	const [confirmingDelete, setConfirmingDelete] = useState(false)
	const [photoBusy, setPhotoBusy] = useState(false)
	const [changes, setChanges] = useState<string[]>([])
	const baseline = useRef<ChangeSnapshot | undefined>(undefined)
	// The recipe the baseline was taken from, by content: the route can load
	// the same recipe again (going back and staying, say), and that must not
	// make edits already typed look like where the recipe started.
	const baselineOf = useRef<string | undefined>(undefined)

	const updateChanges = useCallback(() => {
		if (!form.current || !baseline.current) return
		const current = changeSnapshot(form.current, !!recipe?.imageUrl)
		const initial = baseline.current

		const keys: Array<keyof ChangeSnapshot> = [
			'name',
			'link',
			'photo',
			'ingredients',
			'steps',
			'notes',
		]

		const changed = keys.filter((key) => current[key] !== initial[key])
		setChanges((previous) =>
			previous.join('|') === changed.join('|') ? previous : changed,
		)
	}, [recipe?.imageUrl])

	const scheduleChanges = useCallback(() => {
		window.setTimeout(updateChanges, 0)
	}, [updateChanges])

	useLayoutEffect(() => {
		if (!form.current) return
		const source = JSON.stringify(recipe ?? null)
		const initial = changeSnapshot(form.current, !!recipe?.imageUrl)

		if (source !== baselineOf.current || !baseline.current) {
			baselineOf.current = source
			baseline.current = recipe
				? initial
				: {
						name: '',
						link: '',
						photo: undefined,
						ingredients: JSON.stringify([[], {}]),
						steps: JSON.stringify([]),
						notes: '',
					}
		}

		updateChanges()
		const observer = new MutationObserver(scheduleChanges)
		observer.observe(form.current, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['value'],
		})

		return () => observer.disconnect()
	}, [recipe, scheduleChanges, updateChanges])

	// Finishing keeps the draft, so a paste's undo toast must not take it back.
	const sortedToast = useRef<string | number>(undefined)
	const finishing = useRef(false)
	// Set on the way out once nothing is left to lose: deleted, or discarded.
	const leaving = useRef(false)
	const [confirmingCancel, setConfirmingCancel] = useState(false)
	const [pasting, setPasting] = useState(false)

	// A recipe pasted into the one box starts the page already sorted.
	const [arrived] = useState(() =>
		!recipe && pasted ? parsePastedRecipe(pasted) : undefined,
	)

	const [name, setName] = useState(
		recipe?.title ?? arrived?.title ?? defaultTitle,
	)

	const session = authClient.useSession()
	const user = session.data?.user
	// Uploads need a real account, same as avatars.
	const canAddPhoto = Boolean(user)
	const isDraft = !recipe?.finalizedAt
	const shared = recipe ? !recipe.owned : false

	// A pasted recipe replaces the empty fields, so they start over from it.
	const [seed, setSeed] = useState<{
		version: number
		title: string
		ingredients: string[]
		ingredientCategories?: IngredientCategories | undefined
		steps: string[]
		notes?: string | undefined
	}>({
		version: 0,
		title: recipe?.title ?? arrived?.title ?? defaultTitle,
		ingredients: recipe?.ingredients ?? arrived?.ingredients ?? [],
		ingredientCategories: recipe?.ingredientCategories,
		steps: recipe?.steps ?? arrived?.steps ?? [],
		notes: recipe?.notes ?? arrived?.notes ?? '',
	})

	const [source, setSource] = useState(recipe?.sourceUrl ?? '')
	const [links, setLinks] = useState(recipe?.links ?? [])

	// The steps as written, which the ingredients regroup by.
	const [steps, setSteps] = useState(seed.steps)
	// How much is written, so the ways to import stay until something is.
	const [ingredientCount, setIngredientCount] = useState(0)
	const [stepCount, setStepCount] = useState(0)

	const keepSteps = useCallback(
		(next: string[]) =>
			setSteps((current) =>
				current.length === next.length &&
				current.every((step, index) => step === next[index])
					? current
					: next,
			),
		[],
	)

	const [notesTooLong, setNotesTooLong] = useState(
		() =>
			Array.from((recipe?.notes ?? arrived?.notes ?? '').trim()).length >
			recipeNotesMax,
	)

	// Read from the fields, not from `contentFrom`, which gives up without a name
	// and would call a form with typed rows empty.
	const empty = (node: HTMLFormElement) => {
		const data = new FormData(node)

		const filled = (key: string) =>
			data
				.getAll(key)
				.map(String)
				.some((value) => value.trim() !== '')

		return !filled('ingredient') && !filled('step')
	}

	// A new recipe starts at its name; a named draft picks up at what comes next.
	useEffect(() => {
		const target = !recipe
			? '#edit-title'
			: isDraft && !recipe.ingredients.length
				? '#recipe-ingredients input:not([type=hidden])'
				: undefined

		if (target) form.current?.querySelector<HTMLElement>(target)?.focus()
	}, [recipe, isDraft])

	const announceSorted = useCallback(
		(
			sorted: ReturnType<typeof parsePastedRecipe>,
			before: { name: string; draft: string | undefined; notes: string },
		) => {
			sortedToast.current = toast(
				sortedLabel(sorted.ingredients.length, sorted.steps.length),
				{
					action: {
						label: 'undo',
						onClick: () => {
							if (finishing.current) return

							setName(before.name)
							setNotesTooLong(
								Array.from(before.notes.trim()).length > recipeNotesMax,
							)
							setSeed((current) => ({
								version: current.version + 1,
								title: before.name,
								ingredients: [],
								steps: [],
								notes: before.notes,
							}))
						},
					},
				},
			)
		},
		[],
	)

	const announcedArrival = useRef(false)
	useEffect(() => {
		if (!arrived || announcedArrival.current) return
		announcedArrival.current = true
		announceSorted(arrived, { name: defaultTitle, draft: undefined, notes: '' })
	}, [arrived, defaultTitle, announceSorted])

	// A recipe found online fills the empty one being written, keeping its name
	// and crediting the original, with a way back to the empty page.
	const startFrom = (start: StartingPoint) => {
		const before = {
			name,
			source,
			notes: form.current ? formField(new FormData(form.current), 'notes') : '',
		}

		const empty = (version: number) => ({
			version,
			title: before.name,
			ingredients: [],
			steps: [],
			notes: before.notes,
		})

		setSource(start.sourceUrl ?? '')
		setSeed((current) => ({
			...empty(current.version + 1),
			ingredients: start.ingredients,
			steps: start.steps,
		}))
		toast(`started from ${start.title}`, {
			action: {
				label: 'undo',
				onClick: () => {
					if (finishing.current) return
					setName(before.name)
					setSource(before.source)
					setSeed((current) => empty(current.version + 1))
				},
			},
		})
	}

	// A pasted recipe is sorted at once, with a way back to the empty page.
	const sortPasted = useCallback(
		(text: string) => {
			const sorted = parsePastedRecipe(text)

			const before = {
				name,
				draft: recipeId.current,
				notes: form.current
					? formField(new FormData(form.current), 'notes')
					: '',
			}

			const mergedNotes = [before.notes, sorted.notes]
				.filter(Boolean)
				.join('\n\n')

			setName(sorted.title)
			setUnnamed(false)
			setNotesTooLong(Array.from(mergedNotes.trim()).length > recipeNotesMax)
			setSeed((current) => ({
				version: current.version + 1,
				...sorted,
				notes: mergedNotes,
			}))

			announceSorted(sorted, before)
		},
		[name, announceSorted],
	)

	// Router state can deliver a paste while this uncontrolled form stays mounted.
	const receivedPaste = useRef(pasted)
	useEffect(() => {
		if (receivedPaste.current === pasted) return
		receivedPaste.current = pasted

		if (recipe || !pasted || !form.current) return

		if (!empty(form.current) || name.trim()) {
			toast('start with an empty recipe to paste text')

			return
		}

		// Synchronize an external navigation payload with the mounted form.
		// oxlint-disable-next-line react/set-state-in-effect
		sortPasted(pasted)
	}, [pasted, recipe, name, sortPasted])

	const done = async () => {
		if (photoBusy || pending) return

		if (parseSourceInput(source) === undefined) {
			form.current?.querySelector<HTMLElement>('#edit-source')?.focus()

			return
		}

		const badLink = links.findIndex(
			(link) => parseSourceInput(link) === undefined,
		)

		if (badLink >= 0) {
			form.current?.querySelector<HTMLElement>(`#edit-link-${badLink}`)?.focus()

			return
		}

		if (notesTooLong) {
			form.current?.querySelector<HTMLElement>('#edit-notes')?.focus()

			return
		}

		// A section with lines needs its name before the recipe saves.
		const nameless =
			form.current?.querySelector<HTMLElement>('[data-needs-name]')

		if (nameless) {
			setFlagSections(true)
			nameless.focus()

			return
		}

		const content = form.current ? contentFrom(form.current) : undefined

		if (!content) {
			setUnnamed(true)
			form.current?.querySelector<HTMLElement>('#edit-title')?.focus()

			return
		}

		setPending(true)
		setError(undefined)
		finishing.current = true

		if (sortedToast.current !== undefined) toast.dismiss(sortedToast.current)

		try {
			const saved = recipeId.current
				? await updateRecipe({
						data: { id: recipeId.current, ...content, finalize: isDraft },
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
			const id = saved.id
			const latest = content

			await router.invalidate()

			// Finishing a recipe puts it on the shelf for real; that is worth saying.
			if (isDraft) toast.success(`${latest.title} is on your shelf`)
			// A changed shared recipe became the cook's own, in its place.
			else if (shared && id !== recipe?.id)
				toast.success(
					recipe?.saved
						? `your own ${latest.title} replaces the saved one`
						: `your own ${latest.title} is on your shelf`,
				)
			// Saved, so leaving loses nothing.
			leaving.current = true
			onDone(id)
		} catch {
			finishing.current = false
			setError("couldn't save that — try again")
		} finally {
			setPending(false)
		}
	}

	const remove = async (groceries: boolean) => {
		setPending(true)

		try {
			if (recipeId.current) {
				await deleteRecipe({ data: { id: recipeId.current, groceries } })
				// The list and what's in progress may have changed with it.
				void Promise.all([
					client.invalidateQueries({ queryKey: ['groceries'] }),
					client.invalidateQueries({ queryKey: groceryCountKey }),
					client.invalidateQueries({ queryKey: ['plans'] }),
				])
				toast.success(`${name || 'that recipe'} is off your shelf`)
			}

			// Only once it is gone: until then, leaving still asks.
			leaving.current = true
			await navigate({ to: '/recipes' })
		} catch {
			// Still here, so edits still have to be saved.
			leaving.current = false
			setError("couldn't delete that — try again")
			setPending(false)
		}
	}

	// Once an edit to a shared recipe saves, the user is editing their own copy.
	const onShared = shared && savedId === recipe?.id

	// Changes only save with save, so leaving any other way asks first: back,
	// a tab, a link, and (with the browser's own prompt) a reload or a closed
	// tab. Saving and deleting leave on purpose, and a move within this page,
	// like a paste settling into its address, is not leaving.
	// A new recipe with only a name has nothing worth asking about, so bringing
	// one in from a link instead just goes.
	const worthKeeping = recipe
		? changes.length > 0
		: changes.some((change) => change !== 'name')

	// A save still in flight is not saved yet: only a finished one lets go.
	const unsaved = () => worthKeeping && !leaving.current

	const blocker = useBlocker({
		shouldBlockFn: ({ current, next }) =>
			unsaved() && current.pathname !== next.pathname,
		enableBeforeUnload: unsaved,
		withResolver: true,
	})

	const cancel = () => {
		if (recipe) onDone(recipe.id)
		else void navigate({ to: '/recipes' })
	}

	return (
		// Events from child controls and drag handles update the change summary.
		// oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
		<form
			ref={form}
			className="flex flex-col gap-10"
			onInput={scheduleChanges}
			onChange={scheduleChanges}
			onClick={scheduleChanges}
			onPointerUp={scheduleChanges}
			onKeyUp={scheduleChanges}
			onSubmit={(event) => {
				event.preventDefault()
				void done()
			}}
		>
			{shared ? (
				<p className="bg-kitchen-eggplant/10 border-border rounded-xl border px-4 py-3 text-sm font-semibold">
					{onShared
						? recipe?.saved
							? 'saving a change makes this your own copy, in place of the saved one. the original stays as it is.'
							: 'saving a change makes this your own copy, on your shelf. the original stays as it is.'
						: 'editing your own copy now. the shared one stays as it was.'}
				</p>
			) : null}
			<div className="flex flex-col gap-3">
				<RecipeIntro
					photo={
						canAddPhoto ? (
							<RecipePhotoField
								current={recipe?.imageUrl}
								onBusyChange={setPhotoBusy}
							/>
						) : recipe?.imageUrl ? (
							<img
								src={sizedPhoto(recipe.imageUrl, 400)}
								alt=""
								className="border-border size-24 shrink-0 rounded-xl border object-cover"
							/>
						) : session.isPending ? (
							// Holds the slot until we know whether this account adds photos.
							<span
								aria-hidden
								className="border-input size-20 shrink-0 rounded-xl border border-dashed md:size-24"
							/>
						) : (
							<GuestPhotoSlot />
						)
					}
					links={
						<SourceLinkField
							value={source}
							onChange={setSource}
							links={links}
							onLinksChange={setLinks}
						/>
					}
				>
					<RecipeNameField
						key={seed.version}
						id="edit-title"
						label="name"
						maxLength={recipeTitleMax}
						defaultValue={seed.title}
						placeholder="name it"
						errorId={unnamed && !name.trim() ? 'edit-title-error' : undefined}
						onEnter={() =>
							form.current
								?.querySelector<HTMLElement>('#recipe-ingredients textarea')
								?.focus()
						}
						onChange={(value) => {
							setName(value)
							setUnnamed(false)
						}}
						onPaste={(event) => {
							const text = event.clipboardData.getData('text').trim()

							if (!form.current || !empty(form.current)) return

							// A link pasted into an empty recipe brings that recipe in.
							if (/^https?:\/\/\S+$/i.test(text) && onImportLink) {
								event.preventDefault()
								onImportLink(text)

								return
							}

							if (!isPastedRecipe(text)) return
							event.preventDefault()
							sortPasted(text)
						}}
					/>
				</RecipeIntro>
				{/* Bringing a recipe in fills an empty one, so the ways to do it
				    stay until ingredients or steps are written: a link, pasted
				    text, or a recipe found by the name typed. Pasting either
				    straight into the name works too. */}
				{(!recipe || isDraft) && !ingredientCount && !stepCount ? (
					<div className="flex flex-wrap items-center gap-2">
						{onImportLink ? (
							<button
								type="button"
								className={buttonVariants({ variant: 'outline' })}
								onClick={() => onImportLink()}
							>
								<LinkSimpleIcon aria-hidden />
								import from a link
							</button>
						) : null}
						<button
							type="button"
							className={buttonVariants({ variant: 'outline' })}
							onClick={() => setPasting(true)}
						>
							<ClipboardTextIcon aria-hidden />
							paste a recipe
						</button>
						{name.trim() ? (
							<FindRecipe name={name} onStart={startFrom} />
						) : null}
					</div>
				) : null}
				<PasteRecipeDialog
					open={pasting}
					onOpenChange={setPasting}
					onAdd={(text) => {
						const link = linkFrom(text)

						if (link && onImportLink) onImportLink(link)
						else sortPasted(text)
					}}
				/>
				{unnamed && !name.trim() ? (
					<FieldError id="edit-title-error">
						give the recipe a name to finish it
					</FieldError>
				) : null}
			</div>
			<div id="recipe-ingredients">
				<IngredientListField
					key={seed.version}
					defaultValue={seed.ingredients}
					defaultCategories={seed.ingredientCategories}
					title={name}
					steps={steps}
					onCountChange={setIngredientCount}
					onUnnamedChange={setUnnamedSections}
					flagUnnamed={flagSections}
				/>
			</div>
			<StepsField
				key={seed.version}
				defaultValue={seed.steps}
				onStepsChange={keepSteps}
				onCountChange={setStepCount}
			/>
			<div className="flex flex-col gap-2">
				<label className={sectionLabelClassName} htmlFor="edit-notes">
					notes
				</label>
				<textarea
					key={seed.version}
					id="edit-notes"
					name="notes"
					defaultValue={seed.notes ?? ''}
					onChange={(event) =>
						setNotesTooLong(
							Array.from(event.target.value.trim()).length > recipeNotesMax,
						)
					}
					aria-invalid={notesTooLong || undefined}
					aria-describedby={notesTooLong ? 'notes-too-long' : undefined}
					rows={3}
					placeholder="less salt next time"
					className={cn(fieldClassName, 'resize-y', placeholderClassName)}
				/>
				{notesTooLong ? (
					<FieldError id="notes-too-long">
						notes are too long to save — shorten them to 2,000 characters
					</FieldError>
				) : null}
			</div>
			{error ? <FieldError>{error}</FieldError> : null}
			<FormActions
				status={
					// What keeps it from saving comes first, in the same place.
					flagSections && unnamedSections ? (
						<p
							role="alert"
							className="flex min-w-0 items-center gap-1.5 font-semibold"
						>
							<WarningCircleIcon
								size={18}
								weight="fill"
								aria-hidden
								className="text-kitchen-tomato shrink-0"
							/>
							<span className="truncate">
								{unnamedSections === 1
									? 'name the marked section to save'
									: `name the ${unnamedSections} marked sections to save`}
							</span>
						</p>
					) : changes.length ? (
						<p aria-live="polite" className="truncate">
							not saved yet: {changes.join(', ')}
						</p>
					) : null
				}
			>
				{/* Deleting is rare and final, so it waits behind "more". */}
				{onShared && !recipe?.saved ? null : (
					<Menu.Root>
						<Menu.Trigger
							aria-label="more"
							disabled={pending}
							className={buttonVariants({
								variant: 'ghost',
								size: 'icon',
								docked: true,
							})}
						>
							<DotsThreeIcon size={20} weight="bold" aria-hidden />
						</Menu.Trigger>
						<Menu.Portal>
							<Menu.Positioner
								className="z-50"
								side="top"
								align="start"
								sideOffset={8}
							>
								<Menu.Popup className="floating bg-background overflow-hidden py-1 outline-none">
									<Menu.Item
										onClick={() =>
											savedId ? setConfirmingDelete(true) : void remove(false)
										}
										className="data-highlighted:bg-destructive/10 flex cursor-default items-center gap-2.5 px-3 py-2.5 text-sm font-semibold outline-none select-none"
									>
										<TrashIcon
											size={16}
											className="text-destructive"
											aria-hidden
										/>
										{onShared || savedId ? 'delete recipe' : 'discard recipe'}
									</Menu.Item>
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
				)}
				<button
					type="button"
					className={dockActionClassName}
					onClick={() => {
						// Leaving throws the changes away, so it asks first.
						if (worthKeeping) setConfirmingCancel(true)
						else cancel()
					}}
				>
					cancel
				</button>
				<button
					type="submit"
					disabled={
						pending || photoBusy || (!changes.length && !(recipe && isDraft))
					}
					className={dockSaveClassName}
				>
					{pending ? 'saving…' : 'save'}
				</button>
			</FormActions>
			<LeaveEditorDialog
				open={confirmingCancel || blocker.status === 'blocked'}
				onStay={() => {
					setConfirmingCancel(false)
					blocker.reset?.()
				}}
				onLeave={() => {
					leaving.current = true
					setConfirmingCancel(false)

					if (blocker.status === 'blocked') blocker.proceed()
					else cancel()
				}}
			/>
			<DeleteRecipeDialog
				open={confirmingDelete}
				onOpenChange={setConfirmingDelete}
				recipeId={savedId}
				title={name}
				shared={onShared}
				pending={pending}
				onConfirm={(groceries) => void remove(groceries)}
			/>
		</form>
	)
}
