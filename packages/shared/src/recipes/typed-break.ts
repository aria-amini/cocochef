// Return pressed while a phone's keyboard is still working on a word never
// arrives as a key the page may act on: the line break just turns up in the
// text. This finds it, giving the text without it and the caret where it was,
// so the line can be split there all the same. Return adds nothing after the
// break, so new text there is two lines pasted in.
export function typedBreak(was: string, now: string, caret: number) {
	const breaks = (text: string) => text.split('\n').length

	if (breaks(now) !== breaks(was) + 1) return undefined

	// Just before the caret, unless the phone has yet to say it moved past it.
	const at =
		now[caret - 1] === '\n'
			? caret - 1
			: now[caret] === '\n'
				? caret
				: now.lastIndexOf('\n')

	if (!was.endsWith(now.slice(at + 1))) return undefined

	return { text: now.slice(0, at) + now.slice(at + 1), at }
}
