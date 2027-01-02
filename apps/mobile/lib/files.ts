import { File, Paths } from 'expo-file-system'
import { Share } from 'react-native'

// Hands a file to iOS's share sheet, to be kept in Files or sent on. Says whether
// it went anywhere.
export async function keepFile(text: string, filename: string) {
	const file = new File(Paths.cache, filename)

	await file.write(text)
	const { action } = await Share.share({ url: file.uri })

	return action !== Share.dismissedAction
}

// A recipe file from iOS's own file picker, or nothing when the cook backs out.
export async function pickRecipeFile() {
	const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] })

	return picked.canceled ? undefined : picked.result
}
