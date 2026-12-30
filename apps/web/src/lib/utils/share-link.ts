import { toast } from 'sonner'

// Passes a page of the site on: the phone's share sheet where there is one,
// otherwise its address copied.
export async function shareLink(path: string, title: string) {
	const url = new URL(path, window.location.origin).href

	if (navigator.share) {
		try {
			await navigator.share({ title, url })

			return
		} catch (error) {
			// Closing the share sheet is not a failure.
			if (error instanceof DOMException && error.name === 'AbortError') return
		}
	}

	try {
		await navigator.clipboard.writeText(url)
		toast.success('link copied')
	} catch {
		toast.error("couldn't copy the link — try again")
	}
}
