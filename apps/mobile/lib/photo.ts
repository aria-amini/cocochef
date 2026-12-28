import {
	launchCameraAsync,
	launchImageLibraryAsync,
	requestCameraPermissionsAsync,
	UIImagePickerPreferredAssetRepresentationMode,
	type ImagePickerOptions,
} from 'expo-image-picker'

import { toast } from '~/shims/toast'

const options: ImagePickerOptions = {
	mediaTypes: ['images'],
	// A photo straight off an iPhone is several times what any screen shows,
	// in a format browsers can't. This makes it a small enough JPEG.
	quality: 0.7,
	preferredAssetRepresentationMode:
		UIImagePickerPreferredAssetRepresentationMode.Compatible,
}

export type Picked = { uri: string; type: string }

// A photo from the camera or the library, or nothing when the cook backs out.
export async function pickPhoto(
	from: 'camera' | 'library',
	{ square = false } = {},
): Promise<Picked | undefined> {
	if (from === 'camera') {
		const { granted } = await requestCameraPermissionsAsync()

		if (!granted) {
			toast('allow the camera in Settings to take a photo')

			return undefined
		}
	}

	const asked: ImagePickerOptions = square
		? { ...options, allowsEditing: true, aspect: [1, 1] }
		: options

	const { assets } = await (from === 'camera'
		? launchCameraAsync(asked)
		: launchImageLibraryAsync(asked))

	const photo = assets?.[0]

	return photo && { uri: photo.uri, type: photo.mimeType ?? 'image/jpeg' }
}

// Sends it straight to storage, at an address the server signed.
export async function uploadPhoto(photo: Picked, url: string) {
	const file = await (await fetch(photo.uri)).blob()

	const sent = await fetch(url, {
		method: 'PUT',
		credentials: 'omit',
		headers: { 'content-type': photo.type },
		body: file,
	})

	if (!sent.ok) throw new Error(`photo upload failed (${sent.status})`)
}
