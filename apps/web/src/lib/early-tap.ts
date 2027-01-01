// The page shows a second or more before its code has started on a slow phone,
// and a button tapped in between would do nothing. Run from the page's head,
// this presses the last one again once React has started it, which is when it
// holds its props. One that has them as soon as the tap is over was started by
// the tap and has answered. Links work from the start.
export const keepEarlyTap = `(() => {
	let last
	addEventListener('click', (event) => {
		const button = event.target.closest('button')
		const started = () =>
			Object.keys(button).some((key) => key.startsWith('__reactProps'))
		if (!button || started()) return
		const press = () => {
			if (last !== button || !button.isConnected) return
			if (started()) button.click()
			else requestAnimationFrame(press)
		}
		setTimeout(() => {
			if (started() || last === button) return
			last = button
			press()
		})
	}, true)
})()`
