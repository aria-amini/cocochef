import {
	closestCenter,
	defaultDropAnimationSideEffects,
	DndContext,
	DragOverlay,
	KeyboardSensor,
	MeasuringStrategy,
	PointerSensor,
	useSensor,
	useSensors,
	type Announcements,
	type DragEndEvent,
	type DragMoveEvent,
	type DragStartEvent,
	type DropAnimation,
	type KeyboardCoordinateGetter,
	type UniqueIdentifier,
	useDndContext,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import {
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { DotsSixVertical } from '@phosphor-icons/react'
import { useEffect, useId, useState } from 'react'

import { cn } from '@/lib/utils/ui'

const screenReaderInstructions = {
	draggable:
		'press space to pick it up, the arrow keys to move it, space to drop it, or escape to put it back',
}

// Rows make way and a dropped row settles on the same quick ease-out, so the
// list reads as one motion rather than rows snapping into place.
const ease = 'cubic-bezier(0.2, 0, 0, 1)'

const rowTransition = { duration: 200, easing: ease }

const dropAnimation: DropAnimation = {
	duration: 220,
	easing: ease,
	sideEffects: defaultDropAnimationSideEffects({
		styles: { active: { opacity: '0' } },
	}),
}

// Placed rows leave the gap to the list.
const stayPut = () => null

const reducedMotion = () =>
	typeof window !== 'undefined' &&
	window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Rows set out in several cards can't shift to make way for one another, since
// a card's name would leave its card. The list opens a gap of its own for them
// instead, and says where it is.
export type Placing = {
	// Whether this row is placed so, or sorts among its neighbors as usual.
	applies: (id: string) => boolean
	// The row in hand is over this height on the screen.
	over: (id: string, middle: number) => void
	// Set down where the gap is.
	drop: (id: string) => void
	// The height that moves the gap one place up or down, for the arrow keys.
	stop: (id: string, by: -1 | 1) => number | undefined
	// Where the gap is, for screen readers ("under garlic").
	says: (id: string) => string
}

// Rows in an order the cook sets, by drag or by keyboard. `describe` names a
// row for screen readers ("ingredient 2, garlic"), never by its id. The row
// being moved is drawn by `overlay`, lifted above the list, while its place in
// the list holds the gap it will drop into. `onPickUp` and `onPutDown` let a
// list change what it shows while a row is carried.
export function SortableList({
	items,
	describe,
	onMove,
	overlay,
	onPickUp,
	onPutDown,
	placing,
	children,
}: {
	items: string[]
	describe: (id: string) => string
	onMove: (from: number, to: number) => void
	overlay: (id: string) => React.ReactNode
	onPickUp?: (id: string) => void
	onPutDown?: () => void
	placing?: Placing
	children: React.ReactNode
}) {
	// A stable id keeps dnd-kit's own ids the same on the server and the client.
	const id = useId()
	const [carried, setCarried] = useState<string>()

	const placed = (target: UniqueIdentifier) =>
		placing?.applies(String(target)) ? placing : undefined

	const coordinateGetter: KeyboardCoordinateGetter = (event, args) => {
		const place = placed(args.active)
		const rect = args.context.collisionRect

		if (!place || !rect) return sortableKeyboardCoordinates(event, args)

		const by =
			event.code === 'ArrowDown' ? 1 : event.code === 'ArrowUp' ? -1 : undefined

		if (!by) return undefined
		event.preventDefault()
		const middle = place.stop(String(args.active), by)

		return middle === undefined
			? undefined
			: { ...args.currentCoordinates, y: middle - rect.height / 2 }
	}

	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter,
		}),
	)

	const name = (target: UniqueIdentifier) => describe(String(target))

	const position = (target: UniqueIdentifier) =>
		`position ${items.indexOf(String(target)) + 1} of ${items.length}`

	const announcements: Announcements = {
		onDragStart: ({ active }) => `picked up ${name(active.id)}`,
		onDragMove: ({ active }) => {
			const place = placed(active.id)

			return place
				? `${name(active.id)}, ${place.says(String(active.id))}`
				: undefined
		},
		onDragOver: ({ active, over }) =>
			over && !placed(active.id)
				? `${name(active.id)} moved to ${position(over.id)}`
				: undefined,
		onDragEnd: ({ active, over }) =>
			placed(active.id)
				? `${name(active.id)} dropped`
				: over
					? `${name(active.id)} dropped at ${position(over.id)}`
					: `${name(active.id)} put back`,
		onDragCancel: ({ active }) => `${name(active.id)} put back`,
	}

	function start({ active }: DragStartEvent) {
		setCarried(String(active.id))
		onPickUp?.(String(active.id))

		// A short tick where the phone supports it: the row is in hand.
		if ('vibrate' in navigator) navigator.vibrate(8)
	}

	function move({ active }: DragMoveEvent) {
		const rect = active.rect.current.translated

		if (rect)
			placed(active.id)?.over(String(active.id), rect.top + rect.height / 2)
	}

	function end({ active, over }: DragEndEvent) {
		setCarried(undefined)
		const place = placed(active.id)

		if (place) place.drop(String(active.id))
		else if (over && active.id !== over.id) {
			const from = items.indexOf(String(active.id))
			const to = items.indexOf(String(over.id))

			if (from >= 0 && to >= 0) onMove(from, to)
		}

		onPutDown?.()
	}

	return (
		<DndContext
			id={id}
			sensors={sensors}
			collisionDetection={closestCenter}
			// A carried section folds the list, so places are measured again.
			measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
			modifiers={[restrictToVerticalAxis]}
			accessibility={{ announcements, screenReaderInstructions }}
			// Opening a gap moves the lifted row's own place, which dnd-kit would
			// otherwise scroll the page to make up for.
			autoScroll={{ layoutShiftCompensation: !(carried && placed(carried)) }}
			onDragStart={start}
			onDragMove={move}
			onDragEnd={end}
			onDragCancel={() => {
				setCarried(undefined)
				onPutDown?.()
			}}
		>
			<SortableContext
				items={items}
				strategy={
					carried && placed(carried) ? stayPut : verticalListSortingStrategy
				}
			>
				{children}
			</SortableContext>
			<MeasureAgain items={items} />
			<DragOverlay dropAnimation={reducedMotion() ? null : dropAnimation}>
				{carried ? (
					<div className="bg-card border-input scale-[1.02] rounded-xl border shadow-md">
						{overlay(carried)}
					</div>
				) : null}
			</DragOverlay>
		</DndContext>
	)
}

// One row of an arranged list; `children` receives the drag handle to place in
// the row. The handle shows `grip`, or six dots. While the row is carried its
// place stays open as a faint slot.
export function SortableRow({
	id,
	label,
	grip,
	className,
	handleClassName,
	lifted,
	children,
}: {
	id: string
	label: string
	grip?: React.ReactNode
	className?: string
	handleClassName?: string
	// The height the row gives up while carried, for the gap the list opens. It
	// stays in the page, unseen where it was, since a phone ends a touch whose
	// row is gone and dnd-kit measures the drag from it.
	lifted?: number | undefined
	children: (handle: React.ReactNode) => React.ReactNode
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id, transition: rowTransition })

	return (
		<li
			ref={setNodeRef}
			style={{
				// dnd-kit computes the offset and its timing at runtime.
				// oxlint-disable-next-line shadcn/no-inline-styles
				transform: CSS.Translate.toString(transform),
				// oxlint-disable-next-line shadcn/no-inline-styles
				transition,
				// oxlint-disable-next-line shadcn/no-inline-styles
				marginBottom: lifted === undefined ? undefined : -lifted,
			}}
			data-dragging={isDragging}
			data-sortable-id={id}
			className={cn(
				'group flex items-center',
				isDragging && 'bg-kitchen-eggplant/5 *:opacity-0',
				className,
				lifted !== undefined && 'pointer-events-none opacity-0',
			)}
		>
			{children(
				<DragHandle
					label={label}
					grip={grip}
					className={handleClassName}
					activator={setActivatorNodeRef}
					attributes={attributes}
					listeners={listeners}
				/>,
			)}
		</li>
	)
}

function DragHandle({
	label,
	grip,
	className,
	activator,
	attributes,
	listeners,
}: {
	label: string
	grip: React.ReactNode
	className?: string | undefined
	activator: (node: HTMLElement | null) => void
	attributes: ReturnType<typeof useSortable>['attributes']
	listeners: ReturnType<typeof useSortable>['listeners']
}) {
	return (
		<button
			type="button"
			ref={activator}
			{...attributes}
			{...listeners}
			// Pressing the handle neither focuses it nor selects text: a focused
			// row opens for editing, and the row being carried is not being
			// written. Whatever was being written lets go.
			onMouseDown={(event) => {
				event.preventDefault()

				if (document.activeElement instanceof HTMLElement)
					document.activeElement.blur()
			}}
			aria-label={label}
			className={cn(
				'text-muted-foreground hover:text-foreground grid size-11 shrink-0 cursor-grab touch-none place-items-center active:cursor-grabbing',
				className,
			)}
		>
			{grip ?? <DotsSixVertical size={18} weight="bold" aria-hidden />}
		</button>
	)
}

// A list that changes what it shows as a row is picked up, such as sections
// folding to their names, has its places measured again once the change is on
// screen: dnd-kit measures while rendering, before the change lands.
function MeasureAgain({ items }: { items: string[] }) {
	// A plain function from dnd-kit's context, not a method of it.
	// oxlint-disable-next-line typescript/unbound-method
	const { active, measureDroppableContainers } = useDndContext()
	const shown = items.join('\n')
	const carrying = active !== null

	useEffect(() => {
		if (carrying) measureDroppableContainers(shown.split('\n'))
	}, [shown, carrying, measureDroppableContainers])

	return null
}
