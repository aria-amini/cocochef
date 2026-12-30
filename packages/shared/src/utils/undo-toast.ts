import { type ExternalToast, toast } from 'sonner'

// A change that can be taken back: said near the thumb, at the bottom, and
// held long enough to reach for. The change itself is already made; undo
// makes it again the other way. There is only ever one, for the last change: a
// run of them would be a stack of undo buttons.
export function undoToast(message: string, onUndo: () => void) {
	let undone = false

	const options: ExternalToast = {
		id: 'undo',
		position: 'bottom-center',
		duration: 6000,
		action: {
			label: 'undo',
			onClick: () => {
				if (undone) return
				undone = true
				onUndo()
			},
		},
	}

	toast(message, options)
}
